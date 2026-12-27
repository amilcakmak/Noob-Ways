import type {Rarity} from '../core/types';

export const BALANCE = {
  maxHeroLevel: 1000,
  maxPartySize: 3,
  maxStars: 10,

  // Inventory
  startingInventoryCapacity: 8,
  level5BonusSlots: 15,
  maxInventoryCapacity: 64,
  inventoryUpgradeStep: 4,
  inventoryUpgradeBaseCost: 350,
  inventoryUpgradeCostScale: 1.65,

  // Retreat & defeat
  normalRetreatFloors: 3,
  heavyRetreatThreshold: 6,
  heavyRetreatFloors: 8,

  // Boss cadence & centralized dungeon enemy counts
  bossEveryFloors: 10,
  majorBossEveryFloors: 100,
  normalEnemyMin: 1,
  normalEnemyMax: 4,
  bossHelperCount: 4,
  bossTotalEnemies: 5,

  // Offline progression
  offlineDurations: [1, 3, 5, 8] as const,
  offlineUpgradeCosts: {
    3: 150, // gems
    5: 320,
    8: 600,
  } as Record<3 | 5 | 8, number>,
  offlineGoldRateMult: 0.82,
  offlineXpRateMult: 0.78,
  offlineMinSeconds: 60,
  offlineKillsPerMinuteBase: 2.2,

  // PvP
  pvpSections: 20,
  pvpEncountersPerSection: 3,
  pvpMaxAttempts: 5,
  pvpRegenMs: 3 * 60 * 60 * 1000, // 3 hours per attempt
  pvpChestCycleMax: 5,
  pvpChestCooldownMs: 3 * 60 * 60 * 1000, // 3 hours after all 5 chests are opened
  pvpChestMaxAdReductions: 3,
  pvpChestAdReductionMs: 58 * 60 * 1000, // -58 minutes per rewarded ad (3x = 174 min)
  pvpDifficultyMultiplierAboveBaseline: 1.05,

  // Prestige
  prestigeAttackBonusPerLevel: 0.1, // +10% additive
  prestigeGoldBonusPerLevel: 0.1, // +10% additive

  // Ads
  interstitialMinIntervalMs: 90 * 1000,
  interstitialPvPBattleCadence: 3,
  interstitialDungeonBattleCadence: 4,
  milestoneAdEveryFloors: 10,

  // Hero Box
  heroBoxGemCost: 120,
  heroBoxDuplicateShards: 20,

  // Equipment & Runes
  equipmentUpgradeBaseCost: 80,
  equipmentUpgradeCostScale: 1.38,
  equipmentUpgradeStatScale: 0.14, // +14% per upgrade level
  combineCountRequired: 3,
  furnaceRuneStoneBase: 2,
  runeRemoveGoldCost: 100,

  // Skill Tree reset
  skillResetGoldPerPoint: 60,
  skillResetGemCost: 40,
  autoSkillGemCost: 25,

  // Combat pacing (base 1x speed in ms)
  exploreDurationMs: 1450,
  turnIntervalMs: 820,
  victoryDelayMs: 3800,
  defeatDelayMs: 1650,
  maxCombatTurns: 120,
} as const;

export const RARITY_ORDER: Rarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
  'mythic',
  'divine',
  'relic',
];

export const RARITY_STAT_MULT: Record<Rarity, number> = {
  common: 1.0,
  uncommon: 1.28,
  rare: 1.65,
  epic: 2.2,
  legendary: 3.0,
  mythic: 4.15,
  divine: 5.7,
  relic: 7.4,
};

export const RARITY_SELL_MULT: Record<Rarity, number> = {
  common: 18,
  uncommon: 42,
  rare: 95,
  epic: 220,
  legendary: 520,
  mythic: 1200,
  divine: 2800,
  relic: 5500,
};

export function heroXpRequired(level: number): number {
  const l = Math.max(1, level);
  return Math.floor(45 * Math.pow(l, 1.48) + 25 * l);
}

export function heroGoldRequired(level: number): number {
  const l = Math.max(1, level);
  return Math.floor(30 * Math.pow(l, 1.42) + 20 * l);
}

export function profileXpRequired(level: number): number {
  const l = Math.max(1, level);
  return Math.floor(120 * Math.pow(l, 1.5));
}

export function starUpgradeCost(currentStars: number): {shards: number; gold: number} {
  const s = Math.max(1, currentStars);
  return {
    shards: 10 + s * 10,
    gold: Math.floor(500 * Math.pow(2.05, s - 1)),
  };
}

export function starStatMultiplier(stars: number): number {
  return 1 + Math.max(0, stars - 1) * 0.18;
}

export function dungeonScaleFactor(floor: number): number {
  const f = Math.max(1, floor);
  // Fast fun early progression, steady steeper climb after floor 20
  return Math.pow(1.085, f - 1) * (1 + Math.floor((f - 1) / 25) * 0.22);
}

export function floorBaseGold(floor: number): number {
  return Math.floor((28 + floor * 12) * Math.pow(1.06, Math.max(0, floor - 1)));
}

export function floorBaseXp(floor: number): number {
  return Math.floor((24 + floor * 10) * Math.pow(1.055, Math.max(0, floor - 1)));
}

export function skillNodeUpgradeCost(baseCost: number, costScale: number, currentLevel: number): number {
  return Math.floor(baseCost * Math.pow(costScale, currentLevel));
}

export function equipmentUpgradeCost(itemLevel: number, rarity: Rarity, upgradeLevel: number): number {
  const rIdx = RARITY_ORDER.indexOf(rarity) + 1;
  return Math.floor(
    BALANCE.equipmentUpgradeBaseCost *
      (1 + itemLevel * 0.18) *
      (0.75 + rIdx * 0.35) *
      Math.pow(BALANCE.equipmentUpgradeCostScale, upgradeLevel),
  );
}

export function inventoryUpgradeCost(currentCapacity: number): number {
  const steps = Math.max(
    0,
    Math.floor((currentCapacity - BALANCE.startingInventoryCapacity) / BALANCE.inventoryUpgradeStep),
  );
  return Math.floor(BALANCE.inventoryUpgradeBaseCost * Math.pow(BALANCE.inventoryUpgradeCostScale, steps));
}

export function pvpSectionPowerFloor(section: number, encounter: number): number {
  // Smoothly maps 20 sections (60 encounters) onto escalating dungeon floor equivalents
  return Math.round(
    (section * 3.5 + encounter * 1.1) * BALANCE.pvpDifficultyMultiplierAboveBaseline,
  );
}

export function prestigeBonusPercent(prestigeLevel: number): number {
  return Math.max(0, prestigeLevel) * BALANCE.prestigeAttackBonusPerLevel * 100;
}
