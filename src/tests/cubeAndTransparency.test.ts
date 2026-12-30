import {describe, expect, it} from 'vitest';
import {SeededRng} from '../core/rng';
import type {EquipmentItem} from '../core/types';
import {
  SYNTHESIS_9X_DOUBLE_TIER_CHANCE,
  addCubeXp,
  buildSynthesisPreview,
  executeSynthesisFromPreview,
  getCubeCraftCost,
  getCubeXpForNextLevel,
  getFurnaceCubeXp,
} from '../equipment/equipmentSystem';
import {evaluateAutoLootDecision} from '../inventory/inventorySystem';
import {createDefaultSave, migrateSave} from '../storage/saveService';

function makeItem(overrides: Partial<EquipmentItem> = {}): EquipmentItem {
  return {
    id: overrides.id ?? 'item_1',
    name: overrides.name ?? 'Test Blade',
    description: overrides.description ?? 'Test item',
    slot: overrides.slot ?? 'weapon',
    rarity: overrides.rarity ?? 'common',
    level: overrides.level ?? 10,
    upgradeLevel: overrides.upgradeLevel ?? 0,
    baseStats: overrides.baseStats ?? {patk: 50},
    affixes: overrides.affixes ?? [],
    relicEffect: overrides.relicEffect,
    rune: overrides.rune ?? null,
    sellValue: overrides.sellValue ?? 120,
    createdAt: overrides.createdAt ?? 1000,
    locked: overrides.locked,
    protected: overrides.protected,
  };
}

describe('Phase 1 — Cube Synthesis, Furnace XP & Transparency', () => {
  it('excludes equipped, locked, and protected items from synthesis previews', () => {
    const items: EquipmentItem[] = [
      makeItem({id: 'eq_equipped', rarity: 'common', level: 10}),
      makeItem({id: 'eq_locked', rarity: 'common', level: 10, locked: true}),
      makeItem({id: 'eq_protected', rarity: 'common', level: 10, protected: true}),
      makeItem({id: 'eq_free_1', rarity: 'common', level: 12}),
      makeItem({id: 'eq_free_2', rarity: 'common', level: 14}),
    ];
    const equippedIds = new Set(['eq_equipped']);

    const preview = buildSynthesisPreview(items, equippedIds, 'common', 3);
    expect(preview.ok).toBe(false);
    expect(preview.availableCount).toBe(2);
    expect(preview.consumedItems.map((i) => i.id)).toEqual(['eq_free_1', 'eq_free_2']);

    const exec = executeSynthesisFromPreview(items, equippedIds, 'common', 3, new SeededRng(42));
    expect(exec.ok).toBe(false);
    expect(exec.consumedIds).toEqual([]);
    expect(exec.nextItems).toHaveLength(items.length);
  });

  it('performs 3→1 synthesis with guaranteed next tier and zero double-tier chance', () => {
    const items: EquipmentItem[] = [
      makeItem({id: 'c1', rarity: 'common', level: 10}),
      makeItem({id: 'c2', rarity: 'common', level: 12}),
      makeItem({id: 'c3', rarity: 'common', level: 14}),
    ];
    const preview = buildSynthesisPreview(items, new Set(), 'common', 3);
    expect(preview.ok).toBe(true);
    expect(preview.targetRarity).toBe('uncommon');
    expect(preview.bonusRarity).toBeNull();
    expect(preview.chanceTwoTiers).toBe(0);
    expect(preview.avgLevel).toBe(12);

    const result = executeSynthesisFromPreview(items, new Set(), 'common', 3, new SeededRng(7));
    expect(result.ok).toBe(true);
    expect(result.jumpedTwoTiers).toBe(false);
    expect(result.consumedIds).toEqual(['c1', 'c2', 'c3']);
    expect(result.crafted?.rarity).toBe('uncommon');
    expect(result.crafted?.level).toBe(12);
    expect(result.nextItems).toHaveLength(1);
    expect(result.cubeXpGain).toBe(preview.cubeXpGain);
  });

  it('performs 9→1 synthesis with +1 level, higher Cube XP, and 15% double-tier jump', () => {
    const items: EquipmentItem[] = Array.from({length: 9}, (_, idx) =>
      makeItem({id: `c_${idx}`, rarity: 'common', level: 10}),
    );

    const preview3 = buildSynthesisPreview(items, new Set(), 'common', 3);
    const preview9 = buildSynthesisPreview(items, new Set(), 'common', 9);
    expect(preview9.ok).toBe(true);
    expect(preview9.targetRarity).toBe('uncommon');
    expect(preview9.bonusRarity).toBe('rare');
    expect(preview9.chanceTwoTiers).toBe(SYNTHESIS_9X_DOUBLE_TIER_CHANCE);
    expect(preview9.cubeXpGain).toBeGreaterThan(preview3.cubeXpGain);

    // Search deterministic seeds to verify both normal (+1 tier) and bonus (+2 tier) outcomes occur
    let sawDoubleJump = false;
    let sawSingleJump = false;
    for (let seed = 1; seed <= 50; seed++) {
      const res = executeSynthesisFromPreview(items, new Set(), 'common', 9, new SeededRng(seed));
      expect(res.ok).toBe(true);
      expect(res.crafted?.level).toBe(11);
      expect(res.consumedIds).toHaveLength(9);
      if (res.jumpedTwoTiers) {
        expect(res.crafted?.rarity).toBe('rare');
        sawDoubleJump = true;
      } else {
        expect(res.crafted?.rarity).toBe('uncommon');
        sawSingleJump = true;
      }
      if (sawDoubleJump && sawSingleJump) break;
    }
    expect(sawDoubleJump).toBe(true);
    expect(sawSingleJump).toBe(true);
  });

  it('levels up Cube XP accurately and calculates furnace XP and craft cost', () => {
    const need1 = getCubeXpForNextLevel(1);
    const res1 = addCubeXp(undefined, need1 - 1, {smelted: 2});
    expect(res1.leveledUp).toBe(false);
    expect(res1.cube.level).toBe(1);
    expect(res1.cube.xp).toBe(need1 - 1);
    expect(res1.cube.totalSmelted).toBe(2);

    const res2 = addCubeXp(res1.cube, 15, {synthesized: 1});
    expect(res2.leveledUp).toBe(true);
    expect(res2.cube.level).toBe(2);
    expect(res2.cube.xp).toBe(14);
    expect(res2.cube.totalSmelted).toBe(2);
    expect(res2.cube.totalSynthesized).toBe(1);

    const commonItem = makeItem({rarity: 'common', upgradeLevel: 0});
    const rareUpgraded = makeItem({rarity: 'rare', upgradeLevel: 3});
    expect(getFurnaceCubeXp(rareUpgraded)).toBeGreaterThan(getFurnaceCubeXp(commonItem));

    const lowFloorCost = getCubeCraftCost(1);
    const highFloorCost = getCubeCraftCost(30);
    expect(highFloorCost.gold).toBeGreaterThan(lowFloorCost.gold);
    expect(highFloorCost.runeStones).toBeGreaterThan(lowFloorCost.runeStones);
  });

  it('populates topStatKeys and scoreDelta in auto-equip explanations', () => {
    const save = createDefaultSave(1100);
    save.party = ['demirkan'];
    save.heroes.demirkan.equipment.ring = null;

    const ring = makeItem({
      id: 'ring_exp',
      slot: 'ring',
      baseStats: {patk: 80, critChance: 0.12},
    });
    const decision = evaluateAutoLootDecision(ring, save);
    expect(decision.action).toBe('equip');
    if (decision.action === 'equip') {
      expect(decision.scoreDelta).toBeGreaterThan(0);
      expect(decision.topStatKeys.length).toBeGreaterThan(0);
      expect(decision.topStatKeys.length).toBeLessThanOrEqual(2);
      expect(decision.topStatKeys).toContain('patk');
    }
  });

  it('initializes and normalizes inventory.cube safely when migrating legacy saves', () => {
    const base = createDefaultSave(1200);
    const legacyRaw = {
      ...base,
      inventory: {
        capacity: base.inventory.capacity,
        level5BonusGranted: base.inventory.level5BonusGranted,
        items: base.inventory.items,
        runes: base.inventory.runes,
        overflowQueue: base.inventory.overflowQueue,
        autoSellRarities: base.inventory.autoSellRarities,
      },
    };
    const migrated = migrateSave(legacyRaw);
    expect(migrated.inventory.items.length).toBe(base.inventory.items.length);
    expect(migrated.inventory.cube).toEqual({
      level: 1,
      xp: 0,
      totalSmelted: 0,
      totalSynthesized: 0,
    });

    const malformed = migrateSave({
      ...base,
      inventory: {
        ...base.inventory,
        cube: {level: 999, xp: -50, totalSmelted: -2, totalSynthesized: 7.9},
      },
    });
    expect(malformed.inventory.cube).toEqual({
      level: 50,
      xp: 0,
      totalSmelted: 0,
      totalSynthesized: 7,
    });
  });
});
