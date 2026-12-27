import {describe, expect, it} from 'vitest';
import {RARITY_ORDER} from '../config/balance';
import type {EquipmentItem, RuneItem} from '../core/types';
import {
  compareEquipmentStats,
  getHeroClassEquipmentScore,
  isEquipmentCompatibleWithHero,
} from '../heroes/heroSystem';
import {
  MAX_PENDING_LOOT_QUEUE,
  createDefaultAutoSellRules,
  enqueuePendingLoot,
  evaluateAutoLootDecision,
  getHeroShardStacks,
  isItemProtected,
  shouldAutoSellItem,
  stackRunesByKind,
} from '../inventory/inventorySystem';
import {
  claimPvPAdventureRewardsOnce,
  generatePvPChestRewards,
} from '../progression/pvpRewardService';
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

describe('Loot, Auto-Equip, Auto-Sell & Streamlined Inventory', () => {
  it('defaults auto-sell to disabled with all 8 rarities unchecked and protections on', () => {
    const save = createDefaultSave(1000);
    expect(save.inventory.autoSellEnabled).toBe(false);
    const rules = save.inventory.autoSellRules ?? createDefaultAutoSellRules();
    for (const r of RARITY_ORDER) {
      expect(rules.rarities[r]).toBe(false);
      expect(save.inventory.autoSellRarities[r]).toBe(false);
    }
    expect(rules.allowHighRarity).toBe(false);
    expect(rules.allowUniqueOrRelic).toBe(false);
    expect(rules.allowLockedOrProtected).toBe(false);
  });

  it('enqueues multiple drops in FIFO deck order and deduplicates by item id', () => {
    const save = createDefaultSave(2000);
    const a = makeItem({id: 'drop_a', name: 'Drop A'});
    const b = makeItem({id: 'drop_b', name: 'Drop B'});
    const dup = makeItem({id: 'drop_a', name: 'Drop A Dup'});

    const res1 = enqueuePendingLoot(save.inventory, [a, b, dup], 'dungeon', 100);
    expect(res1.enqueued).toHaveLength(2);
    expect(res1.inventory.pendingLootQueue?.map((e) => e.id)).toEqual(['drop_a', 'drop_b']);

    // Existing vault item should also be deduplicated
    const existing = save.inventory.items[0];
    if (existing) {
      const res2 = enqueuePendingLoot(res1.inventory, [existing], 'dungeon', 120);
      expect(res2.enqueued).toHaveLength(0);
    }
  });

  it('spills overflow pending loot safely into vault items instead of deleting', () => {
    const save = createDefaultSave(3000);
    const drops = Array.from({length: MAX_PENDING_LOOT_QUEUE + 5}, (_, i) =>
      makeItem({id: `bulk_${i}`, name: `Bulk ${i}`}),
    );
    const baseCount = save.inventory.items.length;
    const res = enqueuePendingLoot(save.inventory, drops, 'offline', 500);
    expect(res.inventory.pendingLootQueue).toHaveLength(MAX_PENDING_LOOT_QUEUE);
    expect(res.inventory.items.length).toBe(baseCount + 5);
  });

  it('compares same-slot stats accurately for empty slots and equipped upgrades', () => {
    const incoming = makeItem({id: 'w_new', baseStats: {patk: 125, def: 10, maxHp: 100}});
    const current = makeItem({id: 'w_old', baseStats: {patk: 100, def: 15, maxHp: 100}});

    const vsEmpty = compareEquipmentStats(incoming, null);
    expect(vsEmpty.find((r) => r.stat === 'patk')).toMatchObject({current: 0, incoming: 125, delta: 125});

    const vsOld = compareEquipmentStats(incoming, current);
    expect(vsOld.find((r) => r.stat === 'patk')?.delta).toBe(25);
    expect(vsOld.find((r) => r.stat === 'def')?.delta).toBe(-5);
    expect(vsOld.find((r) => r.stat === 'maxHp')?.delta).toBe(0);
  });

  it('keeps equipment unrestricted across heroes while scoring strictly by class weights', () => {
    const save = createDefaultSave(4000);
    save.heroes.lina.unlocked = true;
    save.heroes.boran.unlocked = true;

    const mageStaff = makeItem({id: 'staff_1', baseStats: {matk: 120, critDmg: 0.25}});
    const tankPlate = makeItem({id: 'plate_1', slot: 'chest', baseStats: {maxHp: 500, def: 80, blockChance: 0.15}});

    expect(isEquipmentCompatibleWithHero(mageStaff, save.heroes.boran)).toBe(true);
    expect(getHeroClassEquipmentScore(mageStaff, 'lina')).toBeGreaterThan(
      getHeroClassEquipmentScore(mageStaff, 'boran'),
    );
    expect(getHeroClassEquipmentScore(tankPlate, 'boran')).toBeGreaterThan(
      getHeroClassEquipmentScore(tankPlate, 'lina'),
    );
  });

  it('prioritizes active battlefield party heroes over bench heroes in auto-equip', () => {
    const save = createDefaultSave(5000);
    save.heroes.lina.unlocked = true;
    save.party = ['demirkan', 'alin'];
    // Clear ring slots so both party & bench have empty ring slots
    save.heroes.demirkan.equipment.ring = null;
    save.heroes.alin.equipment.ring = null;
    save.heroes.lina.equipment.ring = null;

    const matkRing = makeItem({id: 'ring_matk', slot: 'ring', baseStats: {matk: 45, healPower: 0.12}});
    const decision = evaluateAutoLootDecision(matkRing, save);
    expect(decision.action).toBe('equip');
    if (decision.action === 'equip') {
      expect(save.party).toContain(decision.heroId);
      expect(decision.heroId).toBe('alin');
    }
  });

  it('runs auto-sell ONLY after auto-equip fails, respecting default protections and overrides', () => {
    const save = createDefaultSave(6000);
    save.inventory.autoSellEnabled = true;
    save.inventory.autoSellRarities.common = true;
    save.inventory.autoSellRules = {
      rarities: {
        common: true,
        uncommon: false,
        rare: false,
        epic: true,
        legendary: false,
        mythic: false,
        divine: false,
        relic: true,
      },
      allowHighRarity: false,
      allowUniqueOrRelic: false,
      allowLockedOrProtected: false,
    };

    // Fill Demirkan and Alin weapon slots with superior weapons so auto-equip fails
    const strongA = makeItem({id: 'strong_a', slot: 'weapon', rarity: 'mythic', baseStats: {patk: 500}});
    const strongB = makeItem({id: 'strong_b', slot: 'weapon', rarity: 'mythic', baseStats: {matk: 500, healPower: 1.5}});
    save.inventory.items.push(strongA, strongB);
    save.heroes.demirkan.equipment.weapon = strongA.id;
    save.heroes.alin.equipment.weapon = strongB.id;

    const weakCommon = makeItem({id: 'weak_c', slot: 'weapon', rarity: 'common', baseStats: {patk: 5}, sellValue: 55});
    const decisionCommon = evaluateAutoLootDecision(weakCommon, save);
    expect(decisionCommon.action).toBe('sell');

    // Epic is high rarity -> protected by default even when rarity toggle is checked
    const weakEpic = makeItem({id: 'weak_e', slot: 'weapon', rarity: 'epic', baseStats: {patk: 5}});
    expect(shouldAutoSellItem(weakEpic, save.inventory)).toBe(false);
    expect(evaluateAutoLootDecision(weakEpic, save).action).toBe('vault');

    // Enabling allowHighRarity permits auto-selling epic
    save.inventory.autoSellRules.allowHighRarity = true;
    expect(shouldAutoSellItem(weakEpic, save.inventory)).toBe(true);

    // Relic/unique protected unless allowUniqueOrRelic is enabled
    const relicWeapon = makeItem({
      id: 'weak_r',
      slot: 'weapon',
      rarity: 'relic',
      baseStats: {patk: 5},
      relicEffect: {id: 'boss_slayer', value: 0.25, labelKey: 'relic_boss_slayer'},
    });
    expect(shouldAutoSellItem(relicWeapon, save.inventory)).toBe(false);
    save.inventory.autoSellRules.allowUniqueOrRelic = true;
    expect(shouldAutoSellItem(relicWeapon, save.inventory)).toBe(true);

    // Locked or protected items guarded unless allowLockedOrProtected is enabled
    const lockedCommon = makeItem({id: 'locked_c', slot: 'weapon', rarity: 'common', locked: true, baseStats: {patk: 5}});
    expect(isItemProtected(lockedCommon)).toBe(true);
    expect(shouldAutoSellItem(lockedCommon, save.inventory)).toBe(false);
    save.inventory.autoSellRules.allowLockedOrProtected = true;
    expect(shouldAutoSellItem(lockedCommon, save.inventory)).toBe(true);
  });

  it('never triggers auto-sell when item is an upgrade for an active hero', () => {
    const save = createDefaultSave(7000);
    save.inventory.autoSellEnabled = true;
    save.inventory.autoSellRarities.common = true;
    save.inventory.autoSellRules = {
      ...createDefaultAutoSellRules(),
      rarities: {...createDefaultAutoSellRules().rarities, common: true},
    };
    save.heroes.demirkan.equipment.necklace = null;

    const commonNeck = makeItem({id: 'neck_1', slot: 'necklace', rarity: 'common', baseStats: {patk: 12}});
    const decision = evaluateAutoLootDecision(commonNeck, save);
    expect(decision.action).toBe('equip');
  });

  it('stacks identical runes and lists non-zero hero shard stacks cleanly', () => {
    const runes: RuneItem[] = [
      {id: 'r1', name: 'Rune of Might T1', stat: 'patk', value: 12, tier: 1},
      {id: 'r2', name: 'Rune of Might T1', stat: 'patk', value: 12, tier: 1},
      {id: 'r3', name: 'Rune of Guard T2', stat: 'def', value: 24, tier: 2},
    ];
    const stacked = stackRunesByKind(runes);
    expect(stacked).toHaveLength(2);
    expect(stacked[0]).toMatchObject({tier: 2, stat: 'def', count: 1});
    expect(stacked[1]).toMatchObject({tier: 1, stat: 'patk', count: 2});

    const save = createDefaultSave(8000);
    save.heroes.demirkan.shards = 15;
    save.heroes.alin.shards = 4;
    save.heroes.boran.shards = 0;
    const shardStacks = getHeroShardStacks(save.heroes);
    expect(shardStacks).toEqual([
      {heroId: 'demirkan', count: 15},
      {heroId: 'alin', count: 4},
    ]);
  });

  it('migrates legacy saves cleanly without losing items and routes PvP gear to loot deck once', () => {
    const legacy = createDefaultSave(9000);
    const legacyRaw = {
      ...legacy,
      inventory: {
        capacity: legacy.inventory.capacity,
        level5BonusGranted: legacy.inventory.level5BonusGranted,
        items: legacy.inventory.items,
        runes: legacy.inventory.runes,
        overflowQueue: legacy.inventory.overflowQueue,
        autoSellRarities: {common: false, uncommon: false, rare: false, epic: false},
      },
    };
    const migrated = migrateSave(legacyRaw);
    expect(migrated.inventory.items.length).toBe(legacy.inventory.items.length);
    expect(migrated.inventory.autoSellEnabled).toBe(false);
    expect(migrated.inventory.pendingLootQueue).toEqual([]);
    expect(migrated.inventory.autoSellRules?.allowHighRarity).toBe(false);

    // PvP reward routing via routeToLootDeck stays strictly idempotent
    const cards = Array.from({length: 30}, (_, i) => generatePvPChestRewards(1, 1, 9000 + i, migrated))
      .find((list) => list.some((c) => c.kind === 'equipment'));
    expect(cards).toBeDefined();
    if (cards) {
      const equipCount = cards.filter((c) => c.kind === 'equipment').length;
      const first = claimPvPAdventureRewardsOnce(
        migrated,
        'run_deck_1',
        1,
        1,
        cards,
        15,
        {routeToLootDeck: true},
      );
      expect(first.alreadyClaimed).toBe(false);
      expect(first.save.inventory.pendingLootQueue?.length).toBe(equipCount);

      const second = claimPvPAdventureRewardsOnce(
        first.save,
        'run_deck_1',
        1,
        1,
        cards,
        15,
        {routeToLootDeck: true},
      );
      expect(second.alreadyClaimed).toBe(true);
      expect(second.save.inventory.pendingLootQueue?.length).toBe(equipCount);
    }
  });
});
