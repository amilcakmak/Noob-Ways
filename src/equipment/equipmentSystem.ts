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
  LOOT_RARITY_WEIGHTS_LATE,
  RELIC_POOL,
  SLOT_NOUNS,
  SLOT_PREFIXES,
  SLOT_PRIMARY_STATS,
} from '../config/equipment';
import {SeededRng} from '../core/rng';
import type {
  CubeState,
  EquipSlot,
  EquipmentItem,
  HeroState,
  Rarity,
  RuneItem,
  StatBlock,
} from '../core/types';
import {createUid} from '../core/utils';
import {getHeroClassEquipmentScore} from '../heroes/heroSystem';
import {isItemProtected} from '../inventory/inventorySystem';

export const SYNTHESIS_CUBE_CRAFT_LEVEL = 2;
export const SYNTHESIS_9X_DOUBLE_TIER_CHANCE = 0.15;

export function createInitialCubeState(): CubeState {
  return {
    level: 1,
    xp: 0,
    totalSmelted: 0,
    totalSynthesized: 0,
  };
}

export function getCubeXpForNextLevel(level: number): number {
  return Math.round(50 * Math.pow(1.45, Math.max(0, level - 1)));
}

export function addCubeXp(
  cube: CubeState | undefined,
  xpGain: number,
  opts?: {smelted?: number; synthesized?: number},
): {cube: CubeState; leveledUp: boolean} {
  const base: CubeState = cube ? {...cube} : createInitialCubeState();
  let level = Math.max(1, Math.floor(base.level || 1));
  let xp = Math.max(0, Math.floor(base.xp || 0)) + Math.max(0, Math.floor(xpGain));
  let leveledUp = false;
  while (level < 50 && xp >= getCubeXpForNextLevel(level)) {
    xp -= getCubeXpForNextLevel(level);
    level += 1;
    leveledUp = true;
  }
  return {
    cube: {
      level,
      xp,
      totalSmelted: base.totalSmelted + (opts?.smelted ?? 0),
      totalSynthesized: base.totalSynthesized + (opts?.synthesized ?? 0),
    },
    leveledUp,
  };
}

export function getFurnaceCubeXp(item: EquipmentItem): number {
  const rIdx = RARITY_ORDER.indexOf(item.rarity) + 1;
  return 6 + rIdx * 4 + item.upgradeLevel * 2;
}

export function getCubeCraftCost(floor: number): {gold: number; runeStones: number} {
  const f = Math.max(1, floor);
  return {
    gold: 280 + f * 30,
    runeStones: 10 + Math.floor(f / 12) * 3,
  };
}

export type SynthesisMode = 3 | 9;

export interface SynthesisPreview {
  ok: boolean;
  mode: SynthesisMode;
  sourceRarity: Rarity;
  targetRarity: Rarity | null;
  bonusRarity: Rarity | null;
  chanceTwoTiers: number;
  requiredCount: number;
  availableCount: number;
  consumedItems: EquipmentItem[];
  avgLevel: number;
  cubeXpGain: number;
}

export function buildSynthesisPreview(
  allItems: EquipmentItem[],
  equippedIds: Set<string>,
  rarity: Rarity,
  mode: SynthesisMode,
): SynthesisPreview {
  const targetRarity = getNextRarity(rarity);
  const bonusRarity = mode === 9 && targetRarity ? getNextRarity(targetRarity) : null;
  const rIdx = RARITY_ORDER.indexOf(rarity) + 1;
  const eligible = allItems.filter(
    (i) => !equippedIds.has(i.id) && !isItemProtected(i) && i.rarity === rarity,
  );
  const requiredCount = mode;
  const ok = Boolean(targetRarity) && eligible.length >= requiredCount;
  const consumedItems = eligible.slice(0, requiredCount);
  const avgLevel = consumedItems.length > 0
    ? Math.max(1, Math.round(consumedItems.reduce((s, c) => s + c.level, 0) / consumedItems.length))
    : 1;
  const cubeXpGain = mode === 9 ? 42 + rIdx * 18 : 12 + rIdx * 6;

  return {
    ok,
    mode,
    sourceRarity: rarity,
    targetRarity,
    bonusRarity,
    chanceTwoTiers: bonusRarity ? SYNTHESIS_9X_DOUBLE_TIER_CHANCE : 0,
    requiredCount,
    availableCount: eligible.length,
    consumedItems,
    avgLevel,
    cubeXpGain,
  };
}

export function executeSynthesisFromPreview(
  allItems: EquipmentItem[],
  equippedIds: Set<string>,
  rarity: Rarity,
  mode: SynthesisMode,
  rng: SeededRng,
): {
  ok: boolean;
  nextItems: EquipmentItem[];
  crafted?: EquipmentItem;
  consumedIds: string[];
  cubeXpGain: number;
  jumpedTwoTiers: boolean;
} {
  const preview = buildSynthesisPreview(allItems, equippedIds, rarity, mode);
  if (!preview.ok || !preview.targetRarity) {
    return {ok: false, nextItems: allItems, consumedIds: [], cubeXpGain: 0, jumpedTwoTiers: false};
  }
  const consumedIds = preview.consumedItems.map((c) => c.id);
  const consumedSet = new Set(consumedIds);
  const jumpedTwoTiers =
    Boolean(preview.bonusRarity) && rng.chance(preview.chanceTwoTiers);
  const outRarity = jumpedTwoTiers && preview.bonusRarity ? preview.bonusRarity : preview.targetRarity;
  const outLevel = mode === 9 ? preview.avgLevel + 1 : preview.avgLevel;
  const crafted = generateEquipment(rng, outLevel, outRarity);
  const nextItems = [...allItems.filter((i) => !consumedSet.has(i.id)), crafted];

  return {
    ok: true,
    nextItems,
    crafted,
    consumedIds,
    cubeXpGain: preview.cubeXpGain,
    jumpedTwoTiers,
  };
}

export type LootBossTier = 'normal' | 'boss' | 'majorBoss';

export function rollEquipmentRarity(
  rng: SeededRng,
  floor: number,
  bossTier: boolean | LootBossTier = false,
): Rarity {
  const tier: LootBossTier =
    bossTier === true ? 'boss' : bossTier === false ? 'normal' : bossTier;
  const t = Math.min(1, Math.max(0, (Math.max(1, floor) - 1) / 149));

  const weights: Record<Rarity, number> = {
    common: LOOT_RARITY_WEIGHTS_BASE.common + (LOOT_RARITY_WEIGHTS_LATE.common - LOOT_RARITY_WEIGHTS_BASE.common) * t,
    uncommon: LOOT_RARITY_WEIGHTS_BASE.uncommon + (LOOT_RARITY_WEIGHTS_LATE.uncommon - LOOT_RARITY_WEIGHTS_BASE.uncommon) * t,
    rare: LOOT_RARITY_WEIGHTS_BASE.rare + (LOOT_RARITY_WEIGHTS_LATE.rare - LOOT_RARITY_WEIGHTS_BASE.rare) * t,
    epic: LOOT_RARITY_WEIGHTS_BASE.epic + (LOOT_RARITY_WEIGHTS_LATE.epic - LOOT_RARITY_WEIGHTS_BASE.epic) * t,
    legendary: LOOT_RARITY_WEIGHTS_BASE.legendary + (LOOT_RARITY_WEIGHTS_LATE.legendary - LOOT_RARITY_WEIGHTS_BASE.legendary) * t,
    mythic: LOOT_RARITY_WEIGHTS_BASE.mythic + (LOOT_RARITY_WEIGHTS_LATE.mythic - LOOT_RARITY_WEIGHTS_BASE.mythic) * t,
    divine: LOOT_RARITY_WEIGHTS_BASE.divine + (LOOT_RARITY_WEIGHTS_LATE.divine - LOOT_RARITY_WEIGHTS_BASE.divine) * t,
    relic: LOOT_RARITY_WEIGHTS_BASE.relic + (LOOT_RARITY_WEIGHTS_LATE.relic - LOOT_RARITY_WEIGHTS_BASE.relic) * t,
  };

  if (tier === 'boss') {
    weights.common *= 0.78;
    weights.uncommon *= 0.88;
    weights.epic *= 1.25;
    weights.legendary *= 1.5;
    weights.mythic *= 1.8;
    weights.divine *= 2.0;
    weights.relic *= 2.0;
  } else if (tier === 'majorBoss') {
    // Major boss guarantees at least Rare gear with stronger high-tier weighting
    weights.common = 0;
    weights.uncommon = 0;
    weights.epic *= 1.6;
    weights.legendary *= 2.5;
    weights.mythic *= 3.0;
    weights.divine *= 3.5;
    weights.relic *= 4.0;
  }

  const total = RARITY_ORDER.reduce((s, r) => s + weights[r], 0);
  let roll = rng.next() * total;
  for (const r of RARITY_ORDER) {
    if (weights[r] <= 0) continue;
    roll -= weights[r];
    if (roll <= 0) return r;
  }
  return tier === 'majorBoss' ? 'rare' : 'common';
}

export function generateEquipment(
  rng: SeededRng,
  floor: number,
  forcedRarity?: Rarity,
  forcedSlot?: EquipSlot,
  bossTier: boolean | LootBossTier = false,
): EquipmentItem {
  const level = Math.max(1, floor);
  const rarity = forcedRarity ?? rollEquipmentRarity(rng, level, bossTier);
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
