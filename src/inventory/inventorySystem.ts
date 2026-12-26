import {BALANCE, RARITY_ORDER, inventoryUpgradeCost} from '../config/balance';
import type {
  EquipSlot,
  EquipmentItem,
  HeroId,
  HeroState,
  InventoryState,
  Rarity,
} from '../core/types';
import {getHeroEquipmentScore} from '../heroes/heroSystem';

export function createInitialInventory(): InventoryState {
  return {
    capacity: BALANCE.startingInventoryCapacity,
    level5BonusGranted: false,
    items: [],
    runes: [],
    overflowQueue: [],
    autoSellRarities: {
      common: false,
      uncommon: false,
      rare: false,
      epic: false,
      legendary: false,
      mythic: false,
      divine: false,
      relic: false,
    },
  };
}

export function getEquippedItemIds(heroes: Record<HeroId, HeroState>): Set<string> {
  const set = new Set<string>();
  for (const h of Object.values(heroes)) {
    for (const id of Object.values(h.equipment)) {
      if (id) set.add(id);
    }
  }
  return set;
}

export function getUnequippedItems(inv: InventoryState, heroes: Record<HeroId, HeroState>): EquipmentItem[] {
  const eq = getEquippedItemIds(heroes);
  return inv.items.filter((it) => !eq.has(it.id));
}

export function addItemsWithOverflowAndAutoSell(
  inv: InventoryState,
  heroes: Record<HeroId, HeroState>,
  incoming: EquipmentItem[],
): {
  inventory: InventoryState;
  added: EquipmentItem[];
  autoSoldCount: number;
  autoSoldGold: number;
  overflowed: EquipmentItem[];
} {
  const items = [...inv.items];
  const overflowQueue = [...inv.overflowQueue];
  const added: EquipmentItem[] = [];
  const overflowed: EquipmentItem[] = [];
  let autoSoldCount = 0;
  let autoSoldGold = 0;

  const equippedIds = getEquippedItemIds(heroes);
  const bagCount = () => items.filter((i) => !equippedIds.has(i.id)).length;

  for (const item of incoming) {
    if (inv.autoSellRarities[item.rarity]) {
      autoSoldCount += 1;
      autoSoldGold += item.sellValue;
      continue;
    }
    if (bagCount() < inv.capacity) {
      items.push(item);
      added.push(item);
    } else {
      // Never silently delete valuable items — park safely in overflow mail
      overflowQueue.push(item);
      overflowed.push(item);
    }
  }

  return {
    inventory: {...inv, items, overflowQueue},
    added,
    autoSoldCount,
    autoSoldGold,
    overflowed,
  };
}

export function grantLevel5CapacityIfEligible(inv: InventoryState, profileLevel: number): InventoryState {
  if (inv.level5BonusGranted || profileLevel < 5) return inv;
  return {
    ...inv,
    level5BonusGranted: true,
    capacity: Math.min(BALANCE.maxInventoryCapacity, inv.capacity + BALANCE.level5BonusSlots),
  };
}

export function getNextInventoryUpgrade(inv: InventoryState): {canUpgrade: boolean; cost: number; nextCap: number} {
  const canUpgrade = inv.capacity < BALANCE.maxInventoryCapacity;
  return {
    canUpgrade,
    cost: inventoryUpgradeCost(inv.capacity),
    nextCap: Math.min(BALANCE.maxInventoryCapacity, inv.capacity + BALANCE.inventoryUpgradeStep),
  };
}

export function filterAndSortInventory(
  items: EquipmentItem[],
  opts: {
    slot: EquipSlot | 'all';
    rarity: Rarity | 'all';
    sort: 'score' | 'rarity' | 'level';
  },
): EquipmentItem[] {
  const filtered = items.filter((it) => {
    if (opts.slot !== 'all' && it.slot !== opts.slot) return false;
    if (opts.rarity !== 'all' && it.rarity !== opts.rarity) return false;
    return true;
  });
  return filtered.sort((a, b) => {
    if (opts.sort === 'rarity') {
      return RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity) || b.level - a.level;
    }
    if (opts.sort === 'level') {
      return b.level - a.level || RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity);
    }
    return getHeroEquipmentScore(b) - getHeroEquipmentScore(a);
  });
}

/** Resolve new loot before applying automatic sale filters. */
export function routeLoot(save: import('../core/types').GameSaveData, incoming: EquipmentItem[]) {
  const seen = new Set([...save.inventory.items, ...save.inventory.overflowQueue, ...(save.inventory.pendingLoot ?? [])].map(i => i.id));
  const fresh = incoming.filter(i => { if (seen.has(i.id)) return false; seen.add(i.id); return true; });
  if (!save.settings.autoEquipFree) {
    return {save: {...save, inventory: {...save.inventory, pendingLoot: [...(save.inventory.pendingLoot ?? []), ...fresh]}}, autoSoldGold: 0, autoSoldCount: 0};
  }
  const heroes = {...save.heroes};
  const pool = [...save.inventory.items, ...fresh];
  for (const hid of save.party) {
    if (!heroes[hid]?.unlocked) continue;
    const occupied = getEquippedItemIds(heroes);
    const equipment = {...heroes[hid].equipment};
    for (const item of fresh) {
      if (occupied.has(item.id)) continue;
      const current = pool.find(i => i.id === equipment[item.slot]);
      if (!current || getHeroEquipmentScore(item) > getHeroEquipmentScore(current)) {
        if (equipment[item.slot]) occupied.delete(equipment[item.slot]!);
        equipment[item.slot] = item.id;
        occupied.add(item.id);
      }
    }
    heroes[hid] = {...heroes[hid], equipment};
  }
  const equipped = getEquippedItemIds(heroes);
  const worn = fresh.filter(i => equipped.has(i.id));
  const remaining = fresh.filter(i => !equipped.has(i.id));
  const result = addItemsWithOverflowAndAutoSell({...save.inventory, items: [...save.inventory.items, ...worn]}, heroes, remaining);
  return {save: {...save, heroes, inventory: result.inventory}, autoSoldGold: result.autoSoldGold, autoSoldCount: result.autoSoldCount};
}
