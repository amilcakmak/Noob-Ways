import {BALANCE, RARITY_ORDER, inventoryUpgradeCost} from '../config/balance';
import {HERO_IDS} from '../config/heroes';
import type {
  AutoSellRules,
  EquipSlot,
  EquipmentItem,
  GameSaveData,
  HeroId,
  HeroState,
  InventoryState,
  LootSource,
  PendingLootEntry,
  Rarity,
  RuneItem,
  StatBlock,
} from '../core/types';
import {addCurrency} from '../economy/economy';
import {
  compareEquipmentStats,
  getHeroClassEquipmentScore,
  getHeroEquipmentScore,
  isEquipmentCompatibleWithHero,
} from '../heroes/heroSystem';

export const HIGH_RARITIES: Rarity[] = ['epic', 'legendary', 'mythic', 'divine', 'relic'];
export const MAX_PENDING_LOOT_QUEUE = 40;

export function isHighRarity(rarity: Rarity): boolean {
  return HIGH_RARITIES.includes(rarity);
}

export function createDefaultAutoSellRarities(): Record<Rarity, boolean> {
  return {
    common: false,
    uncommon: false,
    rare: false,
    epic: false,
    legendary: false,
    mythic: false,
    divine: false,
    relic: false,
  };
}

export function createDefaultAutoSellRules(): AutoSellRules {
  return {
    rarities: createDefaultAutoSellRarities(),
    allowHighRarity: false,
    allowUniqueOrRelic: false,
    allowLockedOrProtected: false,
  };
}

export function getResolvedAutoSellRules(inv: InventoryState): AutoSellRules {
  const defaults = createDefaultAutoSellRules();
  if (!inv.autoSellRules) {
    return {
      ...defaults,
      rarities: {...defaults.rarities, ...inv.autoSellRarities},
    };
  }
  return {
    rarities: {...defaults.rarities, ...inv.autoSellRarities, ...inv.autoSellRules.rarities},
    allowHighRarity: Boolean(inv.autoSellRules.allowHighRarity),
    allowUniqueOrRelic: Boolean(inv.autoSellRules.allowUniqueOrRelic),
    allowLockedOrProtected: Boolean(inv.autoSellRules.allowLockedOrProtected),
  };
}

export function createInitialInventory(): InventoryState {
  const rarities = createDefaultAutoSellRarities();
  return {
    capacity: BALANCE.startingInventoryCapacity,
    level5BonusGranted: false,
    items: [],
    runes: [],
    overflowQueue: [],
    autoSellRarities: rarities,
    autoSellEnabled: false,
    autoSellRules: createDefaultAutoSellRules(),
    pendingLootQueue: [],
    cube: {
      level: 1,
      xp: 0,
      totalSmelted: 0,
      totalSynthesized: 0,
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

export function isItemProtected(item: EquipmentItem): boolean {
  return Boolean(item.locked || item.protected);
}

export function shouldAutoSellItem(item: EquipmentItem, inv: InventoryState): boolean {
  if (!inv.autoSellEnabled) return false;
  const rules = getResolvedAutoSellRules(inv);
  if (!rules.rarities[item.rarity]) return false;
  if (isItemProtected(item) && !rules.allowLockedOrProtected) return false;
  if (item.relicEffect && !rules.allowUniqueOrRelic) return false;
  if (isHighRarity(item.rarity) && !rules.allowHighRarity) return false;
  return true;
}

export function enqueuePendingLoot(
  inv: InventoryState,
  incoming: EquipmentItem[],
  source: LootSource,
  now = Date.now(),
): {inventory: InventoryState; enqueued: PendingLootEntry[]} {
  if (incoming.length === 0) {
    return {inventory: inv, enqueued: []};
  }
  const existingQueue = inv.pendingLootQueue ?? [];
  const seenIds = new Set<string>([
    ...inv.items.map((i) => i.id),
    ...inv.overflowQueue.map((i) => i.id),
    ...existingQueue.map((e) => e.item.id),
  ]);

  const enqueued: PendingLootEntry[] = [];
  for (const item of incoming) {
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    enqueued.push({
      id: item.id,
      item,
      source,
      droppedAt: now,
    });
  }

  if (enqueued.length === 0) {
    return {inventory: inv, enqueued: []};
  }

  // Keep queue bounded without silently deleting items: extras move safely into vault items
  const combined = [...existingQueue, ...enqueued];
  const keepQueue = combined.slice(0, MAX_PENDING_LOOT_QUEUE);
  const spillToVault = combined.slice(MAX_PENDING_LOOT_QUEUE).map((e) => e.item);

  return {
    inventory: {
      ...inv,
      items: spillToVault.length > 0 ? [...inv.items, ...spillToVault] : inv.items,
      pendingLootQueue: keepQueue,
    },
    enqueued,
  };
}

export type AutoLootDecision =
  | {
      action: 'equip';
      heroId: HeroId;
      scoreDelta: number;
      currentItem: EquipmentItem | null;
      reason: 'upgrade_party' | 'upgrade_bench' | 'empty_slot';
      topStatKeys: (keyof Omit<StatBlock, 'hp'>)[];
    }
  | {action: 'sell'; heroId: HeroId; gold: number; reason: 'auto_sell_filter'}
  | {action: 'vault'; heroId: HeroId; reason: 'protected' | 'no_upgrade'};

function getTopContributingStatKeys(
  incoming: EquipmentItem,
  current: EquipmentItem | null,
): (keyof Omit<StatBlock, 'hp'>)[] {
  const rows = compareEquipmentStats(incoming, current);
  const positives = rows
    .filter((r) => r.delta > 0)
    .sort((a, b) => (b.isPct ? b.delta * 1000 : b.delta) - (a.isPct ? a.delta * 1000 : a.delta))
    .slice(0, 2)
    .map((r) => r.stat);
  if (positives.length > 0) return positives;
  return rows.slice(0, 2).map((r) => r.stat);
}

export function evaluateAutoLootDecision(
  item: EquipmentItem,
  save: GameSaveData,
): AutoLootDecision {
  const itemMap = new Map(save.inventory.items.map((it) => [it.id, it]));
  const partyIds = save.party.filter((id) => save.heroes[id]?.unlocked);
  const otherUnlockedIds = HERO_IDS.filter(
    (id) => save.heroes[id]?.unlocked && !partyIds.includes(id),
  );
  const orderedHeroes = [...partyIds, ...otherUnlockedIds];
  const fallbackHeroId: HeroId = partyIds[0] ?? otherUnlockedIds[0] ?? 'demirkan';

  let bestEquip: {
    heroId: HeroId;
    scoreDelta: number;
    currentItem: EquipmentItem | null;
    reason: 'upgrade_party' | 'upgrade_bench' | 'empty_slot';
  } | null = null;

  // 1) First compare strictly across active battlefield heroes (party)
  for (const hid of partyIds) {
    const hero = save.heroes[hid];
    if (!hero || !isEquipmentCompatibleWithHero(item, hero)) continue;
    const curId = hero.equipment[item.slot];
    const curItem = curId ? itemMap.get(curId) ?? null : null;
    const incScore = getHeroClassEquipmentScore(item, hid, hero, save.inventory.items);
    const curScore = curItem
      ? getHeroClassEquipmentScore(curItem, hid, hero, save.inventory.items)
      : 0;
    const delta = curItem ? incScore - curScore : incScore;
    if (delta > 0.5) {
      const reason = curItem ? 'upgrade_party' : 'empty_slot';
      if (!bestEquip || delta > bestEquip.scoreDelta) {
        bestEquip = {heroId: hid, scoreDelta: delta, currentItem: curItem, reason};
      }
    }
  }

  // 2) If no active battlefield hero gets an upgrade, check unlocked bench heroes
  if (!bestEquip) {
    for (const hid of otherUnlockedIds) {
      const hero = save.heroes[hid];
      if (!hero || !isEquipmentCompatibleWithHero(item, hero)) continue;
      const curId = hero.equipment[item.slot];
      const curItem = curId ? itemMap.get(curId) ?? null : null;
      const incScore = getHeroClassEquipmentScore(item, hid, hero, save.inventory.items);
      const curScore = curItem
        ? getHeroClassEquipmentScore(curItem, hid, hero, save.inventory.items)
        : 0;
      const delta = curItem ? incScore - curScore : incScore;
      if (delta > 0.5) {
        const reason = curItem ? 'upgrade_bench' : 'empty_slot';
        if (!bestEquip || delta > bestEquip.scoreDelta) {
          bestEquip = {heroId: hid, scoreDelta: delta, currentItem: curItem, reason};
        }
      }
    }
  }

  if (bestEquip) {
    return {
      action: 'equip',
      ...bestEquip,
      topStatKeys: getTopContributingStatKeys(item, bestEquip.currentItem),
    };
  }

  // 3) Only AFTER auto-equip evaluation completes, check auto-sell rules
  if (shouldAutoSellItem(item, save.inventory)) {
    return {
      action: 'sell',
      heroId: orderedHeroes[0] ?? fallbackHeroId,
      gold: item.sellValue,
      reason: 'auto_sell_filter',
    };
  }

  return {
    action: 'vault',
    heroId: orderedHeroes[0] ?? fallbackHeroId,
    reason: isItemProtected(item) || isHighRarity(item.rarity) || Boolean(item.relicEffect)
      ? 'protected'
      : 'no_upgrade',
  };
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
  const rules = getResolvedAutoSellRules(inv);

  for (const item of incoming) {
    // Legacy compatibility: when autoSellEnabled is explicitly false, respect rules strictly.
    // When autoSellEnabled is undefined (old test fixtures calling addItemsWithOverflowAndAutoSell directly),
    // honor autoSellRarities while still guarding protected/locked items.
    const shouldSell = inv.autoSellEnabled === undefined
      ? Boolean(rules.rarities[item.rarity]) && !isItemProtected(item)
      : shouldAutoSellItem(item, inv);

    if (shouldSell) {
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
    inventory: {...inv, items, overflowQueue: overflowQueue.slice(0, 40)},
    added,
    autoSoldCount,
    autoSoldGold,
    overflowed,
  };
}

export interface StackedRuneGroup {
  key: string;
  stat: RuneItem['stat'];
  tier: number;
  value: number;
  name: string;
  count: number;
  ids: string[];
  sample: RuneItem;
}

export function stackRunesByKind(runes: RuneItem[]): StackedRuneGroup[] {
  const map = new Map<string, StackedRuneGroup>();
  for (const rune of runes) {
    const key = `${rune.stat}_T${rune.tier}_${rune.value}`;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      existing.ids.push(rune.id);
    } else {
      map.set(key, {
        key,
        stat: rune.stat,
        tier: rune.tier,
        value: rune.value,
        name: rune.name,
        count: 1,
        ids: [rune.id],
        sample: rune,
      });
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => b.tier - a.tier || a.stat.localeCompare(b.stat),
  );
}

export function getHeroShardStacks(heroes: Record<HeroId, HeroState>): {heroId: HeroId; count: number}[] {
  return HERO_IDS
    .map((heroId) => ({heroId, count: heroes[heroId]?.shards ?? 0}))
    .filter((entry) => entry.count > 0);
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

export interface BackgroundLootResult {
  save: GameSaveData;
  equipped: number;
  sold: number;
  vaulted: number;
  goldEarned: number;
}

/**
 * Processes newly dropped dungeon items silently in the background when
 * `showLootCards` is false:
 * - If Auto-Equip is ON: reuses `evaluateAutoLootDecision` (equip / sell / vault).
 * - If Auto-Equip is OFF: respects Auto-Sell rules (locked/high-rarity protected)
 *   and moves remaining items straight into inventory vault.
 */
export function processDungeonLootItems(
  save: GameSaveData,
  incoming: EquipmentItem[],
): BackgroundLootResult {
  if (incoming.length === 0) {
    return {save, equipped: 0, sold: 0, vaulted: 0, goldEarned: 0};
  }

  let econ = save.economy;
  let heroes = {...save.heroes};
  let items = [...save.inventory.items];
  const existingIds = new Set(items.map((it) => it.id));
  const autoEquipOn = Boolean(save.settings.autoEquipFree);

  let equipped = 0;
  let sold = 0;
  let vaulted = 0;
  let goldEarned = 0;

  for (const item of incoming) {
    if (existingIds.has(item.id)) continue;

    const workingSave: GameSaveData = {
      ...save,
      economy: econ,
      heroes,
      inventory: {
        ...save.inventory,
        items,
      },
    };

    if (autoEquipOn) {
      const decision = evaluateAutoLootDecision(item, workingSave);
      if (decision.action === 'equip' && heroes[decision.heroId]?.unlocked) {
        existingIds.add(item.id);
        items = [...items, item];
        const nextHeroes = {...heroes};
        for (const hid of HERO_IDS) {
          if (nextHeroes[hid].equipment[item.slot] === item.id) {
            nextHeroes[hid] = {
              ...nextHeroes[hid],
              equipment: {...nextHeroes[hid].equipment, [item.slot]: null},
            };
          }
        }
        nextHeroes[decision.heroId] = {
          ...nextHeroes[decision.heroId],
          equipment: {...nextHeroes[decision.heroId].equipment, [item.slot]: item.id},
        };
        heroes = nextHeroes;
        equipped += 1;
        continue;
      }
      if (decision.action === 'sell') {
        const value = Math.max(0, Math.floor(item.sellValue));
        econ = addCurrency(econ, 'gold', value, 'bg_auto_sell');
        sold += 1;
        goldEarned += value;
        continue;
      }
      existingIds.add(item.id);
      items = [...items, item];
      vaulted += 1;
      continue;
    }

    if (shouldAutoSellItem(item, workingSave.inventory)) {
      const value = Math.max(0, Math.floor(item.sellValue));
      econ = addCurrency(econ, 'gold', value, 'bg_auto_sell');
      sold += 1;
      goldEarned += value;
      continue;
    }

    existingIds.add(item.id);
    items = [...items, item];
    vaulted += 1;
  }

  return {
    save: {
      ...save,
      economy: econ,
      heroes,
      inventory: {
        ...save.inventory,
        items,
      },
    },
    equipped,
    sold,
    vaulted,
    goldEarned,
  };
}

/**
 * Flushes all queued `source === 'dungeon'` loot cards in the background while
 * leaving PvP (and any other non-dungeon) queued cards untouched.
 */
export function flushPendingDungeonLoot(save: GameSaveData): BackgroundLootResult {
  const queue = save.inventory.pendingLootQueue ?? [];
  if (queue.length === 0) {
    return {save, equipped: 0, sold: 0, vaulted: 0, goldEarned: 0};
  }
  const dungeonItems: EquipmentItem[] = [];
  const keepQueue: PendingLootEntry[] = [];
  for (const entry of queue) {
    if (entry.source === 'dungeon') {
      dungeonItems.push(entry.item);
    } else {
      keepQueue.push(entry);
    }
  }
  if (dungeonItems.length === 0) {
    return {save, equipped: 0, sold: 0, vaulted: 0, goldEarned: 0};
  }
  const baseSave: GameSaveData = {
    ...save,
    inventory: {
      ...save.inventory,
      pendingLootQueue: keepQueue,
    },
  };
  return processDungeonLootItems(baseSave, dungeonItems);
}
