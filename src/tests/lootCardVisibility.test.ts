import {describe, expect, it} from 'vitest';
import type {EquipmentItem} from '../core/types';
import {
  enqueuePendingLoot,
  flushPendingDungeonLoot,
  processDungeonLootItems,
} from '../inventory/inventorySystem';
import {createDefaultSave, migrateSave} from '../storage/saveService';

function makeItem(overrides: Partial<EquipmentItem> = {}): EquipmentItem {
  return {
    id: overrides.id ?? 'itm-test',
    name: overrides.name ?? 'Test Blade',
    description: overrides.description ?? 'Test item',
    slot: overrides.slot ?? 'weapon',
    rarity: overrides.rarity ?? 'common',
    level: overrides.level ?? 1,
    upgradeLevel: overrides.upgradeLevel ?? 0,
    baseStats: overrides.baseStats ?? {patk: 25},
    affixes: overrides.affixes ?? [],
    relicEffect: overrides.relicEffect,
    rune: overrides.rune ?? null,
    sellValue: overrides.sellValue ?? 100,
    createdAt: overrides.createdAt ?? 1000,
    locked: overrides.locked,
    protected: overrides.protected,
  };
}

describe('Dungeon loot card visibility & background processing', () => {
  it('defaults showLootCards to true on new and legacy saves', () => {
    const fresh = createDefaultSave();
    expect(fresh.settings.showLootCards).toBe(true);

    const legacy = createDefaultSave();
    legacy.settings = {...legacy.settings, showLootCards: undefined};
    expect(migrateSave(legacy).settings.showLootCards).toBe(true);

    const hidden = createDefaultSave();
    hidden.settings = {...hidden.settings, showLootCards: false};
    expect(migrateSave(hidden).settings.showLootCards).toBe(false);
  });

  it('auto-equips upgrades and respects auto-sell when Auto-Equip is ON in background', () => {
    const save = createDefaultSave();
    save.settings.autoEquipFree = true;
    save.settings.showLootCards = false;
    save.inventory.autoSellEnabled = true;
    save.inventory.autoSellRarities.common = true;
    save.inventory.autoSellRules = {
      rarities: {...save.inventory.autoSellRarities},
      allowHighRarity: false,
      allowUniqueOrRelic: false,
      allowLockedOrProtected: false,
    };

    const strongWeapon = makeItem({
      id: 'w-strong',
      name: 'Strong Sword',
      slot: 'weapon',
      rarity: 'rare',
      baseStats: {patk: 90, maxHp: 40},
      sellValue: 250,
    });
    const weakCommon = makeItem({
      id: 'w-weak-common',
      name: 'Rusty Dagger',
      slot: 'weapon',
      rarity: 'common',
      baseStats: {patk: 1},
      sellValue: 45,
    });
    const protectedWeak = makeItem({
      id: 'w-protected',
      name: 'Locked Charm',
      slot: 'weapon',
      rarity: 'common',
      baseStats: {patk: 1},
      sellValue: 45,
      locked: true,
    });

    const startGold = save.economy.currencies.gold;
    const res = processDungeonLootItems(save, [strongWeapon, weakCommon, protectedWeak]);

    expect(res.equipped).toBe(1);
    expect(res.sold).toBe(1);
    expect(res.vaulted).toBe(1);
    expect(res.goldEarned).toBe(45);
    expect(res.save.economy.currencies.gold).toBe(startGold + 45);
    expect(
      res.save.heroes.demirkan.equipment.weapon === 'w-strong' ||
        res.save.heroes.alin.equipment.weapon === 'w-strong',
    ).toBe(true);
    expect(res.save.inventory.items.some((i) => i.id === 'w-protected')).toBe(true);
    expect(res.save.inventory.items.some((i) => i.id === 'w-weak-common')).toBe(false);
  });

  it('moves items straight to vault (or auto-sells if allowed) when Auto-Equip is OFF', () => {
    const save = createDefaultSave();
    save.settings.autoEquipFree = false;
    save.settings.showLootCards = false;
    save.inventory.autoSellEnabled = false;

    const blade = makeItem({id: 'w-vault', slot: 'weapon', rarity: 'rare', baseStats: {patk: 120}});
    const res = processDungeonLootItems(save, [blade]);

    expect(res.equipped).toBe(0);
    expect(res.sold).toBe(0);
    expect(res.vaulted).toBe(1);
    expect(res.save.inventory.items.some((i) => i.id === 'w-vault')).toBe(true);
  });

  it('flushes only dungeon queued cards and leaves PvP queued cards untouched', () => {
    const save = createDefaultSave();
    save.settings.autoEquipFree = false;
    const dItem = makeItem({id: 'd-1', slot: 'chest', rarity: 'uncommon', baseStats: {def: 20}});
    const pItem = makeItem({id: 'p-1', slot: 'helmet', rarity: 'epic', baseStats: {def: 60}});

    save.inventory = enqueuePendingLoot(save.inventory, [dItem], 'dungeon').inventory;
    save.inventory = enqueuePendingLoot(save.inventory, [pItem], 'pvp').inventory;

    const flushed = flushPendingDungeonLoot(save);
    expect(flushed.vaulted).toBe(1);
    expect(flushed.save.inventory.items.some((i) => i.id === 'd-1')).toBe(true);
    expect(flushed.save.inventory.pendingLootQueue?.map((e) => e.id)).toEqual(['p-1']);
  });
});
