import {describe, expect, it} from 'vitest';
import {PET_DEFINITIONS} from '../config/pets';
import {computeHeroStats, getActivePetBonuses} from '../heroes/heroSystem';
import {calculateOfflineRewards} from '../progression/offlineSystem';
import {
  getAllUnlockedPetBonuses,
  getPetKillProgress,
  recordOnlineEnemyKills,
  sanitizeOnlineEnemyKills,
} from '../progression/petSystem';
import {performPrestige} from '../progression/prestigeSystem';
import {createDefaultSave, migrateSave} from '../storage/saveService';

describe('Phase 3 — Permanent Passive Pets & Online Kill Unlocks', () => {
  it('stacks permanent passive bonuses from ALL unlocked pets regardless of activePetId', () => {
    const save = createDefaultSave(1000);
    save.pets.wisp = {id: 'wisp', unlocked: true, level: 1}; // +8% gold, +6% xp
    save.pets.amber_fox = {id: 'amber_fox', unlocked: true, level: 1}; // +7% atk, +10% gold
    save.pets.quartz_owl = {id: 'quartz_owl', unlocked: true, level: 1}; // +10% def, +15% offline
    save.activePetId = 'wisp';

    const total = getAllUnlockedPetBonuses(save.pets);
    expect(total.goldPct).toBeCloseTo(0.18, 4);
    expect(total.xpPct).toBeCloseTo(0.06, 4);
    expect(total.atkPct).toBeCloseTo(0.07, 4);
    expect(total.defPct).toBeCloseTo(0.1, 4);
    expect(total.offlinePct).toBeCloseTo(0.15, 4);

    // Changing cosmetic companion to null must NOT remove unlocked passive bonuses
    const noCompanionSave = {...save, activePetId: null};
    expect(getActivePetBonuses(noCompanionSave)).toEqual(total);

    const onlyWisp = createDefaultSave(1000);
    const baseStats = computeHeroStats(onlyWisp.heroes.demirkan, onlyWisp).stats;
    const stackedStats = computeHeroStats(noCompanionSave.heroes.demirkan, noCompanionSave).stats;
    expect(stackedStats.patk).toBeGreaterThan(baseStats.patk);
    expect(stackedStats.def).toBeGreaterThan(baseStats.def);
  });

  it('tracks online enemy & boss kills and automatically unlocks pets at target counts', () => {
    const save = createDefaultSave(2000);
    expect(save.pets.amber_fox.unlocked).toBe(false);
    expect(save.pets.sun_drake.unlocked).toBe(false);

    // 29 goblins -> still locked (29/30)
    const goblins29 = Array.from({length: 29}, () => 'goblin' as const);
    const step1 = recordOnlineEnemyKills(save.onlineEnemyKills, save.pets, goblins29, 0);
    expect(step1.newlyUnlockedPetIds).toEqual([]);
    expect(step1.nextPets.amber_fox.unlocked).toBe(false);
    const foxDef = PET_DEFINITIONS.find((p) => p.id === 'amber_fox')!;
    expect(getPetKillProgress(foxDef, step1.nextKills)).toMatchObject({
      current: 29,
      target: 30,
      ready: false,
    });

    // +1 goblin -> auto-unlocks amber_fox; +12 boss kills -> auto-unlocks sun_drake
    const step2 = recordOnlineEnemyKills(step1.nextKills, step1.nextPets, ['goblin'], 12);
    expect(step2.newlyUnlockedPetIds).toContain('amber_fox');
    expect(step2.newlyUnlockedPetIds).toContain('sun_drake');
    expect(step2.nextPets.amber_fox.unlocked).toBe(true);
    expect(step2.nextPets.sun_drake.unlocked).toBe(true);
    expect(step2.nextKills.any).toBe(30);
    expect(step2.nextKills.boss).toBe(12);
  });

  it('never advances pet kill goals via offline rewards', () => {
    const save = createDefaultSave(3000);
    save.onlineEnemyKills = {goblin: 10};
    const off = calculateOfflineRewards(save, 9_000_000, 3600);
    expect(off).not.toBeNull();
    expect(save.onlineEnemyKills.goblin).toBe(10);
    expect(save.pets.amber_fox.unlocked).toBe(false);
  });

  it('sanitizes legacy/malformed kill maps and preserves pets and kills across Prestige', () => {
    const legacy = createDefaultSave(4000);
    delete (legacy as {onlineEnemyKills?: unknown}).onlineEnemyKills;
    const migrated = migrateSave(legacy);
    expect(migrated.onlineEnemyKills).toEqual({});

    const sanitized = sanitizeOnlineEnemyKills({
      goblin: 15.8,
      boss: -4,
      unknown_enemy: 999,
      skeleton: 12,
    });
    expect(sanitized).toEqual({goblin: 15, skeleton: 12});

    const ready = createDefaultSave(5000);
    ready.pets.amber_fox = {id: 'amber_fox', unlocked: true, level: 3};
    ready.onlineEnemyKills = {goblin: 40, boss: 5};
    ready.pvp.completedSections = Array.from({length: 20}, (_, i) => i + 1);
    const res = performPrestige(ready, 6000);
    expect(res.ok).toBe(true);
    expect(res.save.pets.amber_fox).toEqual({id: 'amber_fox', unlocked: true, level: 3});
    expect(res.save.onlineEnemyKills).toEqual({goblin: 40, boss: 5});
  });
});
