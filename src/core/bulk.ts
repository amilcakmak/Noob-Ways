import {BALANCE, heroGoldRequired, heroXpRequired} from '../config/balance';
import {petUpgradeCost} from '../config/pets';
import type {BulkMultiplier, HeroState, Language} from './types';

export const BULK_MULTIPLIERS: readonly BulkMultiplier[] = [1, 5, 10, 100, 'max'];
export const QUICK_OPEN_BOX_COUNTS = [5, 10, 15, 20] as const;
export const MAX_BULK_ITERATIONS = 10_000;

export function sanitizeBulkMultiplier(raw: unknown): BulkMultiplier {
  if (raw === 5 || raw === 10 || raw === 100 || raw === 'max') return raw;
  return 1;
}

export function nextBulkMultiplier(current: BulkMultiplier): BulkMultiplier {
  const idx = BULK_MULTIPLIERS.indexOf(current);
  return BULK_MULTIPLIERS[(idx + 1) % BULK_MULTIPLIERS.length];
}

export function formatBulkMultiplier(mult: BulkMultiplier, lang: Language): string {
  if (mult === 'max') return lang === 'tr' ? 'Tümü' : 'Max';
  return `${mult}x`;
}

function getTargetLimit(mult: BulkMultiplier, fallbackMax: number): number {
  return mult === 'max' ? Math.min(MAX_BULK_ITERATIONS, fallbackMax) : Math.min(mult, fallbackMax);
}

export interface HeroLevelUpBatch {
  count: number;
  totalGold: number;
  xpSpent: number;
  nextLevel: number;
  nextXp: number;
  nextGoldCost: number;
  nextXpCost: number;
}

export function computeHeroLevelUpBatch(
  hero: HeroState,
  availableGold: number,
  multiplier: BulkMultiplier,
): HeroLevelUpBatch {
  let lvl = hero.level;
  let xp = hero.xp;
  let goldLeft = Math.max(0, availableGold);
  let totalGold = 0;
  let xpSpent = 0;
  let count = 0;

  if (!hero.unlocked || lvl >= BALANCE.maxHeroLevel) {
    return {
      count: 0,
      totalGold: 0,
      xpSpent: 0,
      nextLevel: lvl,
      nextXp: xp,
      nextGoldCost: heroGoldRequired(lvl),
      nextXpCost: heroXpRequired(lvl),
    };
  }

  const limit = getTargetLimit(multiplier, Math.max(0, BALANCE.maxHeroLevel - lvl));
  while (count < limit && lvl < BALANCE.maxHeroLevel) {
    const xpCost = heroXpRequired(lvl);
    const goldCost = heroGoldRequired(lvl);
    if (xp < xpCost || goldLeft < goldCost) break;
    xp -= xpCost;
    xpSpent += xpCost;
    goldLeft -= goldCost;
    totalGold += goldCost;
    lvl += 1;
    count += 1;
  }

  return {
    count,
    totalGold,
    xpSpent,
    nextLevel: lvl,
    nextXp: xp,
    nextGoldCost: heroGoldRequired(lvl),
    nextXpCost: heroXpRequired(lvl),
  };
}

export interface BoxBuyBatch {
  count: number;
  totalGems: number;
  unitCost: number;
}

export function computeBoxBuyBatch(
  availableGems: number,
  multiplier: BulkMultiplier,
): BoxBuyBatch {
  const unitCost = BALANCE.heroBoxGemCost;
  const maxAffordable = Math.floor(Math.max(0, availableGems) / Math.max(1, unitCost));
  const limit = getTargetLimit(multiplier, MAX_BULK_ITERATIONS);
  const count = Math.max(0, Math.min(maxAffordable, limit));
  return {
    count,
    totalGems: count * unitCost,
    unitCost,
  };
}

export function computeBoxOpenCount(
  ownedBoxes: number,
  multiplier: BulkMultiplier,
): number {
  const safeOwned = Math.max(0, Math.floor(ownedBoxes));
  const limit = getTargetLimit(multiplier, MAX_BULK_ITERATIONS);
  return Math.max(0, Math.min(safeOwned, limit));
}

export interface PetUpgradeBatch {
  count: number;
  totalGold: number;
  nextLevel: number;
  nextCost: number;
}

export function computePetUpgradeBatch(
  baseCost: number,
  currentLevel: number,
  availableGold: number,
  multiplier: BulkMultiplier,
): PetUpgradeBatch {
  let lvl = Math.max(1, Math.floor(currentLevel));
  let goldLeft = Math.max(0, availableGold);
  let totalGold = 0;
  let count = 0;
  const limit = getTargetLimit(multiplier, MAX_BULK_ITERATIONS);

  while (count < limit) {
    const cost = petUpgradeCost(baseCost, lvl);
    if (!Number.isFinite(cost) || cost <= 0 || goldLeft < cost) break;
    goldLeft -= cost;
    totalGold += cost;
    lvl += 1;
    count += 1;
  }

  return {
    count,
    totalGold,
    nextLevel: lvl,
    nextCost: petUpgradeCost(baseCost, lvl),
  };
}
