import type {PetDefinition} from '../core/types';

export const PET_DEFINITIONS: PetDefinition[] = [
  {
    id: 'wisp',
    nameKey: 'pet_wisp',
    rarity: 'common',
    color: '#93c5fd',
    accent: '#e0f2fe',
    bonuses: {goldPct: 0.08, xpPct: 0.06},
    baseCost: 220,
    unlockCostGems: 0,
  },
  {
    id: 'amber_fox',
    nameKey: 'pet_fox',
    rarity: 'rare',
    color: '#d97706',
    accent: '#fde68a',
    bonuses: {atkPct: 0.07, goldPct: 0.1},
    baseCost: 420,
    unlockCostGems: 100,
    unlockGoal: {enemyType: 'goblin', targetKills: 30},
  },
  {
    id: 'quartz_owl',
    nameKey: 'pet_owl',
    rarity: 'epic',
    color: '#e7e0d2',
    accent: '#9d5cff',
    bonuses: {defPct: 0.1, offlinePct: 0.15},
    baseCost: 700,
    unlockCostGems: 220,
    unlockGoal: {enemyType: 'skeleton', targetKills: 45},
  },
  {
    id: 'void_raven',
    nameKey: 'pet_raven',
    rarity: 'legendary',
    color: '#3b1d66',
    accent: '#d4af37',
    bonuses: {atkPct: 0.12, xpPct: 0.14, goldPct: 0.12},
    baseCost: 1100,
    unlockCostGems: 380,
    unlockGoal: {enemyType: 'dark_mage', targetKills: 35},
  },
  {
    id: 'sun_drake',
    nameKey: 'pet_drake',
    rarity: 'mythic',
    color: '#f59e0b',
    accent: '#fef08a',
    bonuses: {atkPct: 0.16, hpPct: 0.16, offlinePct: 0.2},
    baseCost: 1650,
    unlockCostGems: 620,
    unlockGoal: {enemyType: 'boss', targetKills: 12},
  },
];

export function petBonusScale(level: number): number {
  return 1 + Math.max(0, level - 1) * 0.12;
}

export function petUpgradeCost(baseCost: number, level: number): number {
  return Math.floor(baseCost * Math.pow(1.48, Math.max(0, level - 1)));
}
