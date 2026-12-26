import {describe, expect, it} from 'vitest';
import {BALANCE} from '../config/balance';
import {HERO_DEFINITIONS, HERO_IDS} from '../config/heroes';
import {QUEST_DEFINITIONS} from '../config/quests';
import {
  computeTurnOrder,
  createCombatState,
  runCombatToCompletion,
  stepCombatTurn,
} from '../combat/combatEngine';
import {SeededRng} from '../core/rng';
import {generateDungeonLayout, isBossFloor, isMajorBossFloor} from '../dungeon/dungeonGenerator';
import {applyFloorDefeat, applyFloorVictory} from '../dungeon/dungeonSystem';
import {addCurrency, createInitialEconomy, spendCurrency} from '../economy/economy';
import {
  findBestAutoEquipForHero,
  furnaceYield,
  generateEquipment,
  getUpgradeCost,
  upgradeEquipment,
} from '../equipment/equipmentSystem';
import {
  canLevelUpHero,
  canUpgradeStar,
  computeHeroStats,
  rollHeroBox,
} from '../heroes/heroSystem';
import {
  addItemsWithOverflowAndAutoSell,
  grantLevel5CapacityIfEligible,
} from '../inventory/inventorySystem';
import {t} from '../localization';
import {calculateOfflineRewards} from '../progression/offlineSystem';
import {performPrestige} from '../progression/prestigeSystem';
import {advancePvPOnVictory, canPrestigeFromPvP, regeneratePvPAttempts} from '../progression/pvpSystem';
import {getQuestProgress} from '../progression/questSystem';
import {createDefaultSave, exportSaveToJson, importSaveFromJson, migrateSave} from '../storage/saveService';
import {canShowBanner, canShowInterstitial, createInitialAdState} from '../ads/adService';

describe('Noobs-Ways Core Systems', () => {
  it('starts with exactly Demirkan and Alin unlocked among 8 unique heroes', () => {
    const save = createDefaultSave(1000);
    expect(HERO_IDS).toHaveLength(8);
    const unlocked = HERO_IDS.filter((id) => save.heroes[id].unlocked);
    expect(unlocked.sort()).toEqual(['alin', 'demirkan']);
    for (const id of HERO_IDS) {
      expect(HERO_DEFINITIONS[id].skills).toHaveLength(7); // 1 basic, 3 active, 1 ult, 2 passive
    }
  });

  it('prevents negative balances and tracks resource transactions', () => {
    let econ = createInitialEconomy();
    econ = addCurrency(econ, 'gold', 500, 'test_gain');
    expect(econ.currencies.gold).toBe(920);
    const fail = spendCurrency(econ, 'gold', 99999, 'too_expensive');
    expect(fail.ok).toBe(false);
    expect(fail.economy.currencies.gold).toBe(920);
    const ok = spendCurrency(econ, 'gold', 200, 'valid_spend');
    expect(ok.ok).toBe(true);
    expect(ok.economy.currencies.gold).toBe(720);
  });

  it('computes deterministic dungeon layouts, boss every 10 floors, major boss every 100', () => {
    const a = generateDungeonLayout(7);
    const b = generateDungeonLayout(7);
    expect(a.seed).toBe(b.seed);
    expect(a.enemyTypes).toEqual(b.enemyTypes);
    expect(isBossFloor(10)).toBe(true);
    expect(isBossFloor(9)).toBe(false);
    expect(isMajorBossFloor(100)).toBe(true);
    expect(isMajorBossFloor(50)).toBe(false);
  });

  it('strictly limits normal dungeon floors to 1-4 enemies and boss/major boss floors to 1 boss + 4 helpers (5 total)', () => {
    const save = createDefaultSave(1000);
    for (let floor = 1; floor <= 200; floor++) {
      const layout = generateDungeonLayout(floor);
      const state = createCombatState(save, 'dungeon', {floor, seed: 1000 + floor});
      const enemies = state.units.filter((u) => !u.isHero);

      if (isBossFloor(floor) || isMajorBossFloor(floor)) {
        expect(layout.enemyCount).toBe(5);
        expect(layout.enemyTypes.length).toBe(5);
        expect(enemies.length).toBe(5);
        const bosses = enemies.filter((u) => u.isBoss);
        const helpers = enemies.filter((u) => !u.isBoss);
        expect(bosses.length).toBe(1);
        expect(helpers.length).toBe(4);
        if (isMajorBossFloor(floor)) {
          expect(bosses[0].isMajorBoss).toBe(true);
        }
        for (const h of helpers) {
          expect(h.isBoss).toBe(false);
          expect(h.isMajorBoss).toBe(false);
          expect(h.enemyType).not.toBe('elite');
        }
      } else {
        expect(layout.enemyCount).toBeGreaterThanOrEqual(BALANCE.normalEnemyMin);
        expect(layout.enemyCount).toBeLessThanOrEqual(BALANCE.normalEnemyMax);
        expect(enemies.length).toBeGreaterThanOrEqual(1);
        expect(enemies.length).toBeLessThanOrEqual(4);
        expect(enemies.every((u) => !u.isBoss && !u.isMajorBoss)).toBe(true);
      }
    }

    // Floor transition creates completely fresh enemy UIDs with zero carry-over from previous floor
    const f10 = createCombatState(save, 'dungeon', {floor: 10, seed: 500});
    const f11 = createCombatState(save, 'dungeon', {floor: 11, seed: 501});
    expect(f10.units.filter((u) => !u.isHero).length).toBe(5);
    expect(f11.units.filter((u) => !u.isHero).length).toBeLessThanOrEqual(4);
    expect(f11.units.some((u) => u.isBoss)).toBe(false);
  });

  it('sorts combat turn order by speed and executes automated combat to completion', () => {
    const save = createDefaultSave(1000);
    const state = createCombatState(save, 'dungeon', {floor: 1, seed: 42});
    const order = computeTurnOrder(state.units);
    expect(order.length).toBe(state.units.length);
    const first = state.units.find((u) => u.uid === order[0])!;
    const last = state.units.find((u) => u.uid === order[order.length - 1])!;
    expect(first.stats.spd).toBeGreaterThanOrEqual(last.stats.spd);

    const stepped = stepCombatTurn({...state, phase: 'fighting'});
    expect(stepped.events.length).toBeGreaterThan(1);

    const finished = runCombatToCompletion(createCombatState(save, 'dungeon', {floor: 1, seed: 42}));
    expect(['victory', 'defeat']).toContain(finished.phase);
    expect(finished.phase).toBe('victory'); // early floor 1 is beatable
  });

  it('handles defeat retreat (3 floors normally, stronger after 6 consecutive, never below floor 1)', () => {
    const save = createDefaultSave(1000);
    let p = {...save.dungeon, currentFloor: 15, highestFloor: 15};
    let r = applyFloorDefeat(p);
    expect(r.retreatedTo).toBe(12);
    expect(r.heavyRetreat).toBe(false);

    // Build up 5 consecutive defeats then trigger 6th
    p = {...p, currentFloor: 20, consecutiveDefeats: 5};
    r = applyFloorDefeat(p);
    expect(r.heavyRetreat).toBe(true);
    expect(r.retreatedTo).toBe(20 - BALANCE.heavyRetreatFloors);

    // Floor 1 clamp
    p = {...p, currentFloor: 2, consecutiveDefeats: 0};
    r = applyFloorDefeat(p);
    expect(r.retreatedTo).toBe(1);

    const win = applyFloorVictory(p);
    expect(win.currentFloor).toBe(3);
    expect(win.consecutiveDefeats).toBe(0);
  });

  it('validates hero leveling, star upgrades, and hero box rolls', () => {
    const save = createDefaultSave(1000);
    save.heroes.demirkan.xp = 10_000;
    save.economy.currencies.gold = 10_000;
    expect(canLevelUpHero(save.heroes.demirkan, save.economy.currencies.gold).ok).toBe(true);

    save.heroes.demirkan.shards = 30;
    expect(canUpgradeStar(save.heroes.demirkan, save.economy.currencies.gold).ok).toBe(true);

    const stats1 = computeHeroStats(save.heroes.demirkan, save).stats;
    save.heroes.demirkan.stars = 3;
    const stats3 = computeHeroStats(save.heroes.demirkan, save).stats;
    expect(stats3.maxHp).toBeGreaterThan(stats1.maxHp);

    const rolled = rollHeroBox(new SeededRng(99));
    expect(HERO_IDS).toContain(rolled.heroId);
  });

  it('generates equipment, guarantees upgrades, runs auto-equip, and expands inventory at profile lvl 5', () => {
    const rng = new SeededRng(1234);
    const eq = generateEquipment(rng, 10, 'epic', 'weapon');
    expect(eq.slot).toBe('weapon');
    expect(eq.rarity).toBe('epic');
    const up = upgradeEquipment(eq);
    expect(up.upgradeLevel).toBe(1);
    expect(getUpgradeCost(up)).toBeGreaterThan(getUpgradeCost(eq));
    expect(furnaceYield(eq).runeStones).toBeGreaterThan(0);

    const save = createDefaultSave(1000);
    expect(save.inventory.capacity).toBe(8);
    const upgradedInv = grantLevel5CapacityIfEligible(save.inventory, 5);
    expect(upgradedInv.capacity).toBe(23);

    const loot = Array.from({length: 12}, () => generateEquipment(rng, 5));
    const added = addItemsWithOverflowAndAutoSell(save.inventory, save.heroes, loot);
    expect(added.added.length).toBe(8);
    expect(added.overflowed.length).toBe(4);

    const equipped = findBestAutoEquipForHero(save.heroes.demirkan, added.inventory.items, new Set());
    expect(Object.values(equipped).some((id) => id !== null)).toBe(true);
  });

  it('calculates offline rewards safely, caps duration, and blocks negative/duplicate claims', () => {
    const save = createDefaultSave(1_000_000);
    save.dungeon.lastSuccessFloor = 12;

    // Negative time rejected
    expect(calculateOfflineRewards(save, 1_000_000, -500)).toBeNull();

    // 5 hours away with 1h base cap clamps to 3600s
    const reward = calculateOfflineRewards(save, 1_000_000 + 5 * 3600_000);
    expect(reward).not.toBeNull();
    expect(reward!.effectiveSeconds).toBe(3600);
    expect(reward!.floorBasis).toBe(12);

    // Duplicate prevention: returns same unclaimed pending object
    save.offline.pending = reward;
    const second = calculateOfflineRewards(save, 2_000_000);
    expect(second?.id).toBe(reward?.id);
  });

  it('handles PvP 20x3 progression, attempt regen, and Prestige reset rules', () => {
    const start = 10_000_000;
    const save = createDefaultSave(start);
    save.pvp.attempts = 2;
    save.pvp.lastAttemptRegenAt = start;

    const regened = regeneratePvPAttempts(save.pvp, start + 3 * 3600_000);
    expect(regened.attempts).toBe(3);

    let pvp = save.pvp;
    for (let s = 1; s <= 20; s++) {
      for (let e = 1; e <= 3; e++) {
        pvp = advancePvPOnVictory(pvp, s, e);
      }
    }
    expect(pvp.completedSections.length).toBe(20);
    expect(canPrestigeFromPvP(pvp)).toBe(true);

    save.pvp = pvp;
    save.dungeon.currentFloor = 42;
    save.heroes.demirkan.level = 25;
    const pres = performPrestige(save, start + 1000);
    expect(pres.ok).toBe(true);
    expect(pres.save.prestige.level).toBe(1);
    expect(pres.save.pvp.completedSections.length).toBe(0);
    expect(pres.save.dungeon.currentFloor).toBe(42);
    expect(pres.save.heroes.demirkan.level).toBe(25);
  });

  it('supports save export/import, migration, quest tracking, ad gates, and EN/TR localization', () => {
    const save = createDefaultSave(1000);
    save.quests.stats.enemiesDefeated = 12;
    const firstQ = QUEST_DEFINITIONS.find((q) => q.id === 'm_kills_10')!;
    expect(getQuestProgress(firstQ, save)).toBeGreaterThanOrEqual(10);

    const json = exportSaveToJson(save);
    const imported = importSaveFromJson(json);
    expect(imported.ok).toBe(true);
    expect(imported.save?.version).toBe(1);

    const migrated = migrateSave({corrupt: true});
    expect(migrated.party.length).toBeGreaterThan(0);

    expect(canShowBanner('equipment')).toBe(true);
    expect(canShowBanner('pvp_entry')).toBe(true);
    expect(canShowBanner('dungeon')).toBe(false);

    const ads = createInitialAdState();
    expect(canShowInterstitial({...ads, dungeonBattlesSinceAd: 4}, 'dungeon', 0, 200_000)).toBe(true);
    expect(canShowInterstitial({...ads, lastInterstitialAt: 190_000, dungeonBattlesSinceAd: 4}, 'dungeon', 0, 200_000)).toBe(false);

    expect(t('en', 'nav_dungeon')).toBe('Dungeon');
    expect(t('tr', 'nav_dungeon')).toBe('Zindan');
  });
});
