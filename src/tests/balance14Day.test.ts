import {describe, expect, it} from 'vitest';
import {BALANCE, RARITY_ORDER} from '../config/balance';
import {LOOT_RARITY_WEIGHTS_BASE, LOOT_RARITY_WEIGHTS_LATE} from '../config/equipment';
import {createCombatState, resolveCombatRewards} from '../combat/combatEngine';
import {SeededRng} from '../core/rng';
import {
  SYNTHESIS_9X_DOUBLE_TIER_CHANCE,
  getCubeCraftCost,
  rollEquipmentRarity,
} from '../equipment/equipmentSystem';
import {calculateOfflineRewards} from '../progression/offlineSystem';
import {createDefaultSave} from '../storage/saveService';

describe('14-day (1x speed) progression & loot balance', () => {
  it('defines base and late-game rarity weights summing strictly to 100', () => {
    const baseSum = RARITY_ORDER.reduce((s, r) => s + LOOT_RARITY_WEIGHTS_BASE[r], 0);
    const lateSum = RARITY_ORDER.reduce((s, r) => s + LOOT_RARITY_WEIGHTS_LATE[r], 0);
    expect(baseSum).toBeCloseTo(100, 6);
    expect(lateSum).toBeCloseTo(100, 6);
    expect(LOOT_RARITY_WEIGHTS_LATE.relic).toBeLessThanOrEqual(0.03);
  });

  it('guarantees at least Rare from majorBoss and yields higher average rarity than normal floors', () => {
    const normalRng = new SeededRng(1001);
    const bossRng = new SeededRng(1001);
    const majorRng = new SeededRng(1001);

    let normalScore = 0;
    let bossScore = 0;
    let majorScore = 0;
    const samples = 4000;

    for (let i = 0; i < samples; i++) {
      normalScore += RARITY_ORDER.indexOf(rollEquipmentRarity(normalRng, 150, 'normal'));
      bossScore += RARITY_ORDER.indexOf(rollEquipmentRarity(bossRng, 150, 'boss'));
      const maj = rollEquipmentRarity(majorRng, 150, 'majorBoss');
      expect(RARITY_ORDER.indexOf(maj)).toBeGreaterThanOrEqual(RARITY_ORDER.indexOf('rare'));
      majorScore += RARITY_ORDER.indexOf(maj);
    }

    expect(bossScore / samples).toBeGreaterThan(normalScore / samples);
    expect(majorScore / samples).toBeGreaterThan(bossScore / samples);
  });

  it('uses calibrated 1/2 guaranteed drops on boss/majorBoss floors and ~12% on normal floors', () => {
    const save = createDefaultSave(2000);
    const bossCombat = createCombatState(save, 'dungeon', {floor: 10, seed: 77});
    bossCombat.bossEncounter = true;
    bossCombat.majorBossEncounter = false;
    expect(resolveCombatRewards(bossCombat, save).items).toHaveLength(1);

    const majorCombat = createCombatState(save, 'dungeon', {floor: 100, seed: 88});
    majorCombat.bossEncounter = true;
    majorCombat.majorBossEncounter = true;
    expect(resolveCombatRewards(majorCombat, save).items).toHaveLength(2);

    let drops = 0;
    for (let i = 1; i <= 2000; i++) {
      const c = createCombatState(save, 'dungeon', {floor: 11, seed: i * 17});
      c.bossEncounter = false;
      c.majorBossEncounter = false;
      drops += resolveCombatRewards(c, save).items.length;
    }
    const rate = drops / 2000;
    expect(rate).toBeGreaterThan(0.09);
    expect(rate).toBeLessThan(0.16);
  });

  it('balances 9->1 synthesis, cube craft cost, and offline Gold/XP-only rewards', () => {
    expect(SYNTHESIS_9X_DOUBLE_TIER_CHANCE).toBe(0.15);
    expect(BALANCE.furnaceRuneStoneBase).toBe(2);
    expect(getCubeCraftCost(1).runeStones).toBe(10);

    const save = createDefaultSave(3000);
    save.dungeon.lastSuccessFloor = 25;
    const off = calculateOfflineRewards(save, 9_000_000, 3600)!;
    expect(off.gold).toBeGreaterThan(0);
    expect(off.xp).toBeGreaterThan(0);
    expect(off.runeStones).toBe(0);
    expect(off.heroShards).toBe(0);
    expect(off.items).toHaveLength(0);
  });
});
