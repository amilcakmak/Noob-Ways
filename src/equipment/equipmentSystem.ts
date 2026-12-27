import {
  BALANCE,
  RARITY_ORDER,
  RARITY_SELL_MULT,
  RARITY_STAT_MULT,
  equipmentUpgradeCost,
} from '../config/balance';
import {
  AFFIX_POOL,
  EQUIP_SLOTS,
  LOOT_RARITY_WEIGHTS_BASE,
  RELIC_POOL,
  SLOT_NOUNS,
  SLOT_PREFIXES,
  SLOT_PRIMARY_STATS,
} from '../config/equipment';
import {SeededRng} from '../core/rng';
import type {
  EquipSlot,
  EquipmentItem,
  HeroState,
  Rarity,
  RuneItem,
  StatBlock,
} from '../core/types';
import {createUid} from '../core/utils';
import {getHeroClassEquipmentScore} from '../heroes/heroSystem';

export function rollEquipmentRarity(rng: SeededRng, floor: number, isBoss = false): Rarity {
  const boost = Math.min(3.5, Math.floor(floor / 10) * 0.28 + (isBoss ? 1.1 : 0));
  const weights: Record<Rarity, number> = {
    common: Math.max(8, LOOT_RARITY_WEIGHTS_BASE.common - boost * 9),
    uncommon: Math.max(12, LOOT_RARITY_WEIGHTS_BASE.uncommon - boost * 3.5),
    rare: LOOT_RARITY_WEIGHTS_BASE.rare + boost * 4.0,
    epic: LOOT_RARITY_WEIGHTS_BASE.epic + boost * 3.4,
    legendary: LOOT_RARITY_WEIGHTS_BASE.legendary + boost * 2.1,
    mythic: LOOT_RARITY_WEIGHTS_BASE.mythic + boost * 1.1,
    divine: LOOT_RARITY_WEIGHTS_BASE.divine + boost * 0.5,
    relic: LOOT_RARITY_WEIGHTS_BASE.relic + boost * 0.28 + (isBoss ? 0.8 : 0),
  };
  const total = RARITY_ORDER.reduce((s, r) => s + weights[r], 0);
  let roll = rng.next() * total;
  for (const r of RARITY_ORDER) {
    roll -= weights[r];
    if (roll <= 0) return r;
  }
  return 'common';
}

export function generateEquipment(
  rng: SeededRng,
  floor: number,
  forcedRarity?: Rarity,
  forcedSlot?: EquipSlot,
): EquipmentItem {
  const level = Math.max(1, floor);
  const rarity = forcedRarity ?? rollEquipmentRarity(rng, level);
  const slot = forcedSlot ?? rng.pick(EQUIP_SLOTS);
  const rIdx = RARITY_ORDER.indexOf(rarity);
  const mult = RARITY_STAT_MULT[rarity] * (1 + (level - 1) * 0.14);

  const baseStats: Partial<Omit<StatBlock, 'hp'>> = {};
  const primaries = SLOT_PRIMARY_STATS[slot];
  for (const stat of primaries) {
    if (stat === 'maxHp') baseStats.maxHp = Math.round(52 * mult);
    else if (stat === 'patk') baseStats.patk = Math.round(8 * mult);
    else if (stat === 'matk') baseStats.matk = Math.round(8 * mult);
    else if (stat === 'def') baseStats.def = Math.round(5 * mult);
    else if (stat === 'spd') baseStats.spd = Math.round(2 + rIdx * 1.4 + level * 0.08);
    else if (stat === 'critChance') baseStats.critChance = Number((0.02 + rIdx * 0.012).toFixed(3));
    else if (stat === 'critDmg') baseStats.critDmg = Number((0.08 + rIdx * 0.045).toFixed(3));
    else if (stat === 'dodgeChance') baseStats.dodgeChance = Number((0.015 + rIdx * 0.01).toFixed(3));
    else if (stat === 'healPower') baseStats.healPower = Number((0.06 + rIdx * 0.035).toFixed(3));
    else if (stat === 'effectRes') baseStats.effectRes = Number((0.03 + rIdx * 0.018).toFixed(3));
  }

  const affixCount = Math.min(4, Math.max(1, Math.floor((rIdx + 1) / 2) + (rng.chance(0.45) ? 1 : 0)));
  const used = new Set<string>();
  const affixes: {stat: keyof Omit<StatBlock, 'hp'>; value: number}[] = [];
  for (let i = 0; i < affixCount; i++) {
    const pick = rng.pick(AFFIX_POOL);
    if (used.has(pick.stat)) continue;
    used.add(pick.stat);
    const raw = (pick.base + pick.perLevel * (level - 1)) * RARITY_STAT_MULT[rarity] * rng.range(0.85, 1.2);
    affixes.push({
      stat: pick.stat,
      value: pick.isPct ? Number(Math.min(0.45, raw).toFixed(3)) : Math.max(1, Math.round(raw)),
    });
  }

  const relicEffect = rarity === 'relic' ? {...rng.pick(RELIC_POOL)} : undefined;
  const prefix = rng.pick(SLOT_PREFIXES[rarity]);
  const noun = rng.pick(SLOT_NOUNS[slot]);
  const sellValue = Math.round(RARITY_SELL_MULT[rarity] * (1 + level * 0.16));

  return {
    id: createUid('eq'),
    name: `${prefix} ${noun}`,
    description: relicEffect
      ? `Relic-tier ${slot} imbued with ancient dungeon power.`
      : `Tier-${rIdx + 1} ${slot} recovered from Floor ${level}.`,
    slot,
    rarity,
    level,
    upgradeLevel: 0,
    baseStats,
    affixes,
    relicEffect,
    rune: null,
    sellValue,
    createdAt: Date.now(),
  };
}

export function generateRune(rng: SeededRng, tier = 1): RuneItem {
  const stats: RuneItem['stat'][] = ['patk', 'matk', 'maxHp', 'def', 'spd', 'critChance', 'healPower'];
  const stat = rng.pick(stats);
  const clampedTier = Math.max(1, Math.min(8, tier));
  const valueMap: Record<RuneItem['stat'], number> = {
    patk: Math.round(7 * Math.pow(1.45, clampedTier - 1)),
    matk: Math.round(7 * Math.pow(1.45, clampedTier - 1)),
    maxHp: Math.round(48 * Math.pow(1.5, clampedTier - 1)),
    def: Math.round(5 * Math.pow(1.42, clampedTier - 1)),
    spd: Math.round(2 + clampedTier * 1.1),
    critChance: Number((0.02 * clampedTier).toFixed(3)),
    healPower: Number((0.05 * clampedTier).toFixed(3)),
  };
  const labelMap: Record<RuneItem['stat'], string> = {
    patk: 'Might',
    matk: 'Arcana',
    maxHp: 'Vitality',
    def: 'Bastion',
    spd: 'Swiftness',
    critChance: 'Precision',
    healPower: 'Grace',
  };
  return {
    id: createUid('rune'),
    stat,
    value: valueMap[stat],
    tier: clampedTier,
    name: `T${clampedTier} Rune of ${labelMap[stat]}`,
  };
}

export function getUpgradeCost(item: EquipmentItem): number {
  return equipmentUpgradeCost(item.level, item.rarity, item.upgradeLevel);
}

export function upgradeEquipment(item: EquipmentItem): EquipmentItem {
  // Guaranteed success per spec
  return {
    ...item,
    upgradeLevel: item.upgradeLevel + 1,
    sellValue: Math.round(item.sellValue * 1.12),
  };
}

export function getNextRarity(rarity: Rarity): Rarity | null {
  const idx = RARITY_ORDER.indexOf(rarity);
  if (idx < 0 || idx >= RARITY_ORDER.length - 1) return null;
  return RARITY_ORDER[idx + 1];
}

export function furnaceYield(item: EquipmentItem): {gold: number; runeStones: number} {
  const rIdx = RARITY_ORDER.indexOf(item.rarity) + 1;
  return {
    gold: Math.round(item.sellValue * 0.65),
    runeStones: BALANCE.furnaceRuneStoneBase + rIdx * 2 + item.upgradeLevel,
  };
}

export function findBestAutoEquipForHero(
  hero: HeroState,
  allItems: EquipmentItem[],
  equippedByOthers: Set<string>,
): Record<EquipSlot, string | null> {
  const next = {...hero.equipment};
  for (const slot of EQUIP_SLOTS) {
    const candidates = allItems.filter(
      (it) => it.slot === slot && !equippedByOthers.has(it.id),
    );
    if (candidates.length === 0) continue;
    let best = candidates[0];
    let bestScore = getHeroClassEquipmentScore(best, hero.id, hero, allItems);
    for (let i = 1; i < candidates.length; i++) {
      const sc = getHeroClassEquipmentScore(candidates[i], hero.id, hero, allItems);
      if (sc > bestScore) {
        best = candidates[i];
        bestScore = sc;
      }
    }
    const curItem = next[slot] ? allItems.find((i) => i.id === next[slot]) : null;
    const curScore = curItem ? getHeroClassEquipmentScore(curItem, hero.id, hero, allItems) : -1;
    if (bestScore > curScore) {
      next[slot] = best.id;
    }
  }
  return next;
}
