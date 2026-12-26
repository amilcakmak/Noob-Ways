import {describe, expect, it} from 'vitest';
import {createCombatState, runCombatToCompletion} from '../combat/combatEngine';
import {SeededRng} from '../core/rng';
import {formatHpValue} from '../core/utils';
import {generateEquipment} from '../equipment/equipmentSystem';
import {createPvPAdventure, createPvPStageCombat} from '../progression/pvpAdventure';
import {
  applyPvPDynamicScaling,
  computePrestigeDifficultyMultiplier,
  createPvPDifficultySnapshot,
  defForTargetMitigation,
} from '../progression/pvpDifficulty';
import {createDefaultSave} from '../storage/saveService';
import type {GameSaveData} from '../core/types';

function makeStrongSave(): GameSaveData {
  const save = createDefaultSave(1000);
  const rng = new SeededRng(4242);
  save.heroes.kael.unlocked = true;
  save.party = ['demirkan', 'alin', 'kael'];
  for (const id of save.party) {
    const h = save.heroes[id];
    h.level = 55;
    h.stars = 5;
    h.skillLevels = {};
    const weapon = generateEquipment(rng, 55, 'legendary', 'weapon');
    const chest = generateEquipment(rng, 55, 'epic', 'chest');
    weapon.upgradeLevel = 8;
    chest.upgradeLevel = 6;
    save.inventory.items.push(weapon, chest);
    h.equipment.weapon = weapon.id;
    h.equipment.chest = chest.id;
  }
  return save;
}

describe('PvP Dynamic Difficulty & Scaling System', () => {
  it('scales cleanly for low-power and high-power parties without one-shotting', () => {
    const low = createDefaultSave(1000);
    const high = makeStrongSave();

    const lowSnap = createPvPDifficultySnapshot(low, 1, 1);
    const highSnap = createPvPDifficultySnapshot(high, 1, 1);

    expect(highSnap.totalHeroPower).toBeGreaterThan(lowSnap.totalHeroPower * 4);

    const lowStage1 = createPvPStageCombat(low, 1, 1, 1, 101, undefined, lowSnap);
    const highStage1 = createPvPStageCombat(high, 1, 1, 1, 101, undefined, highSnap);

    const lowEnemyAvgHp = lowStage1.units.filter((u) => !u.isHero).reduce((s, u) => s + u.stats.maxHp, 0) / 3;
    const highEnemyAvgHp = highStage1.units.filter((u) => !u.isHero).reduce((s, u) => s + u.stats.maxHp, 0) / 3;

    expect(highEnemyAvgHp).toBeGreaterThan(lowEnemyAvgHp * 4);

    // Confirm Stage 1 enemies take more than 1 turn to clear for both low & high parties
    const lowSim = runCombatToCompletion(createPvPStageCombat(low, 1, 1, 1, 101, undefined, lowSnap));
    const highSim = runCombatToCompletion(createPvPStageCombat(high, 1, 1, 1, 101, undefined, highSnap));

    expect(lowSim.phase).toBe('victory');
    expect(highSim.phase).toBe('victory');
    expect(lowSim.turn).toBeGreaterThanOrEqual(2);
    expect(highSim.turn).toBeGreaterThanOrEqual(2);
  });

  it('dampens incoming pressure when one carry hero vastly outgears the rest', () => {
    const balanced = createDefaultSave(1000);
    balanced.heroes.kael.unlocked = true;
    balanced.party = ['demirkan', 'alin', 'kael'];
    for (const id of balanced.party) {
      balanced.heroes[id].level = 15;
      balanced.heroes[id].stars = 2;
    }

    const carry = createDefaultSave(1000);
    carry.heroes.kael.unlocked = true;
    carry.party = ['demirkan', 'alin', 'kael'];
    carry.heroes.demirkan.level = 60;
    carry.heroes.demirkan.stars = 6;
    const rng = new SeededRng(99);
    const relicWep = generateEquipment(rng, 60, 'relic', 'weapon');
    relicWep.upgradeLevel = 10;
    carry.inventory.items.push(relicWep);
    carry.heroes.demirkan.equipment.weapon = relicWep.id;

    const balSnap = createPvPDifficultySnapshot(balanced, 1, 1);
    const carrySnap = createPvPDifficultySnapshot(carry, 1, 1);

    expect(balSnap.carryDampener).toBeGreaterThan(carrySnap.carryDampener);
    expect(carrySnap.teamDispersion).toBeGreaterThan(1.8);
    expect(carrySnap.carryDampener).toBeGreaterThanOrEqual(0.76);
  });

  it('applies bounded, gradual Prestige scaling (0 -> 1 -> 2 -> high -> capped)', () => {
    const p0 = computePrestigeDifficultyMultiplier(0);
    const p1 = computePrestigeDifficultyMultiplier(1);
    const p2 = computePrestigeDifficultyMultiplier(2);
    const p5 = computePrestigeDifficultyMultiplier(5);
    const p10 = computePrestigeDifficultyMultiplier(10);
    const p50 = computePrestigeDifficultyMultiplier(50);

    expect(p0).toBe(1);
    expect(p1).toBeGreaterThan(p0);
    expect(p1).toBeLessThan(1.15);
    expect(p2).toBeGreaterThan(p1);
    expect(p5).toBeGreaterThan(p2);
    expect(p10).toBeGreaterThan(p5);
    expect(p50).toBeLessThanOrEqual(1.65);
    expect(p50).toBe(1.65);

    // High prestige produces stronger enemies for the same hero roster
    const save0 = makeStrongSave();
    save0.prestige.level = 0;
    save0.prestige.totalResets = 0;
    const save10 = makeStrongSave();
    save10.prestige.level = 10;
    save10.prestige.totalResets = 10;

    const c0 = createPvPStageCombat(save0, 2, 1, 3, 555);
    const c10 = createPvPStageCombat(save10, 2, 1, 3, 555);

    const hp0 = c0.units.filter((u) => !u.isHero).reduce((s, u) => s + u.stats.maxHp, 0);
    const hp10 = c10.units.filter((u) => !u.isHero).reduce((s, u) => s + u.stats.maxHp, 0);
    expect(hp10).toBeGreaterThan(hp0);
    // Keep scaling reasonable (not exploding 10x)
    expect(hp10 / hp0).toBeLessThan(3.5);
  });

  it('increases enemy strength monotonically across stages 1 to 5 and makes boss a true finale', () => {
    const save = makeStrongSave();
    const snap = createPvPDifficultySnapshot(save, 1, 1);

    const avgEnemyHp: number[] = [];
    const avgEnemyAtk: number[] = [];
    const avgEnemyDef: number[] = [];

    for (let s = 1; s <= 5; s++) {
      const c = createPvPStageCombat(save, 1, 1, s, 777 + s, undefined, snap);
      const enemies = c.units.filter((u) => !u.isHero);
      expect(enemies.length).toBe(3);
      avgEnemyHp.push(enemies.reduce((sum, e) => sum + e.stats.maxHp, 0) / 3);
      avgEnemyAtk.push(enemies.reduce((sum, e) => sum + Math.max(e.stats.patk, e.stats.matk), 0) / 3);
      avgEnemyDef.push(enemies.reduce((sum, e) => sum + e.stats.def, 0) / 3);
    }

    for (let i = 1; i < 5; i++) {
      expect(avgEnemyHp[i]).toBeGreaterThan(avgEnemyHp[i - 1]);
      expect(avgEnemyAtk[i]).toBeGreaterThan(avgEnemyAtk[i - 1]);
      expect(avgEnemyDef[i]).toBeGreaterThanOrEqual(avgEnemyDef[i - 1]);
    }

    // Stage 5 Boss clearly stronger than helpers
    const stage5 = createPvPStageCombat(save, 1, 1, 5, 782, undefined, snap);
    const boss = stage5.units.find((u) => !u.isHero && u.isBoss)!;
    const helpers = stage5.units.filter((u) => !u.isHero && !u.isBoss);
    const avgHelperHp = helpers.reduce((s, h) => s + h.stats.maxHp, 0) / helpers.length;
    expect(boss.stats.maxHp).toBeGreaterThan(avgHelperHp * 2.5);
    expect(boss.level).toBeGreaterThan(helpers[0].level!);

    // Compare combat duration: Stage 5 lasts significantly longer than Stage 1
    const s1Sim = runCombatToCompletion(createPvPStageCombat(save, 1, 1, 1, 900, undefined, snap));
    const s5Sim = runCombatToCompletion(createPvPStageCombat(save, 1, 1, 5, 904, undefined, snap));
    expect(s5Sim.turn).toBeGreaterThan(s1Sim.turn);
    expect(s1Sim.turn).toBeGreaterThanOrEqual(2);
    expect(s5Sim.turn).toBeGreaterThanOrEqual(4);
    expect(s5Sim.turn).toBeLessThan(80); // never turns into infinite sponge
  });

  it('freezes difficulty snapshot at PvP run start across all 5 stages', () => {
    const save = makeStrongSave();
    const adv = createPvPAdventure(save, 1, 1, 5000);
    expect(adv.difficultySnapshot).toBeDefined();
    const frozen = adv.difficultySnapshot!;

    // Mutate hero stats mid-run; stage 3 using frozen snapshot MUST match original stats
    const mutated = makeStrongSave();
    mutated.heroes.demirkan.level = 120;
    const withFrozen = createPvPStageCombat(mutated, 1, 1, 3, adv.seed, undefined, frozen);
    const withFresh = createPvPStageCombat(mutated, 1, 1, 3, adv.seed);

    const frozenHp = withFrozen.units.filter((u) => !u.isHero).reduce((s, u) => s + u.stats.maxHp, 0);
    const freshHp = withFresh.units.filter((u) => !u.isHero).reduce((s, u) => s + u.stats.maxHp, 0);
    expect(freshHp).toBeGreaterThan(frozenHp);
  });

  it('keeps normal dungeon combat scaling completely untouched and enemy DEF balanced', () => {
    const save = createDefaultSave(1000);
    const f1 = createCombatState(save, 'dungeon', {floor: 1, seed: 42});
    const f10 = createCombatState(save, 'dungeon', {floor: 10, seed: 42});

    expect(f1.bossEncounter).toBe(false);
    expect(f1.units.filter((u) => !u.isHero && u.isBoss).length).toBe(0);
    expect(f10.bossEncounter).toBe(true);
    const f10Boss = f10.units.find((u) => !u.isHero && u.isBoss)!;
    expect(f10Boss.level).toBe(10);

    // Mitigation math check: never turns enemies invincible
    expect(defForTargetMitigation(0.80)).toBeGreaterThan(0);
    expect(defForTargetMitigation(0.35)).toBeLessThan(150);

    const dummySnap = createPvPDifficultySnapshot(save, 1, 1);
    const scaled = applyPvPDynamicScaling(f10.units.filter((u) => !u.isHero), 5, dummySnap);
    for (const u of scaled) {
      const mit = 100 / (100 + u.stats.def * 1.45);
      expect(mit).toBeGreaterThanOrEqual(0.35);
      expect(mit).toBeLessThanOrEqual(0.85);
    }
  });

  it('formats numeric HP readouts cleanly for TR/EN and huge values', () => {
    expect(formatHpValue(850, 'tr')).toBe('850');
    expect(formatHpValue(1200, 'tr')).toBe('1.200');
    expect(formatHpValue(18750, 'tr')).toBe('18.750');
    expect(formatHpValue(1200, 'en')).toBe('1,200');
    expect(formatHpValue(18750, 'en')).toBe('18,750');
    expect(formatHpValue(250000, 'tr')).toBe('250K');
    expect(formatHpValue(2450000, 'en')).toBe('2.45M');
  });
});
