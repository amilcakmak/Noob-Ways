export type Language = 'en' | 'tr';
export type BulkMultiplier = 1 | 5 | 10 | 100 | 'max';
export type ThemeId = 'royal' | 'quartz';
export type CameraMode = 'auto' | 'first_person' | 'third_person' | 'isometric';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type HeroId =
  | 'demirkan'
  | 'alin'
  | 'kael'
  | 'lina'
  | 'boran'
  | 'veyra'
  | 'aurel'
  | 'morvane';

export type HeroClass =
  | 'warrior'
  | 'healer'
  | 'archer'
  | 'mage'
  | 'tank'
  | 'assassin'
  | 'paladin'
  | 'necromancer';

export type HeroRole = 'dps' | 'healer' | 'tank' | 'support';

export type Rarity =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'mythic'
  | 'divine'
  | 'relic';

export type EquipSlot =
  | 'weapon'
  | 'helmet'
  | 'chest'
  | 'gloves'
  | 'boots'
  | 'ring'
  | 'necklace';

export type CurrencyKey = 'gold' | 'gems' | 'runeStones' | 'heroShards' | 'pvpTokens';

export type StatusType =
  | 'poison'
  | 'burn'
  | 'freeze'
  | 'stun'
  | 'taunt'
  | 'shield'
  | 'atk_up'
  | 'def_up'
  | 'atk_down'
  | 'def_down'
  | 'spd_up'
  | 'regen';

export type StatBlock = {
  hp: number;
  maxHp: number;
  patk: number;
  matk: number;
  def: number;
  spd: number;
  critChance: number;   // 0..1
  critDmg: number;      // e.g. 1.5 = 150%
  dodgeChance: number;  // 0..1
  blockChance: number;  // 0..1
  healPower: number;    // multiplier e.g. 1.0
  effectRes: number;    // 0..1
};

export type SkillTarget =
  | 'single_enemy'
  | 'all_enemies'
  | 'lowest_ally'
  | 'all_allies'
  | 'self';

export type SkillKind = 'basic' | 'active' | 'ultimate' | 'passive';

export interface SkillStatusApply {
  type: StatusType;
  chance: number; // 0..1
  duration: number; // turns
  power: number; // relative multiplier or flat value depending on status
}

export interface SkillDefinition {
  id: string;
  heroId: HeroId;
  nameKey: string;
  descKey: string;
  kind: SkillKind;
  damageType: 'physical' | 'magical' | 'heal' | 'support';
  target: SkillTarget;
  multiplier: number;
  cooldownTurns: number;
  hits?: number;
  lifeSteal?: number;
  shieldMultiplier?: number;
  bonusCrit?: number;
  statuses?: SkillStatusApply[];
  chargePerAttack?: number;
  chargePerKill?: number;
  passiveBonus?: Partial<StatBlock>;
  color: string;
}

export type SkillTreeNodeStat =
  | 'patk_pct'
  | 'matk_pct'
  | 'hp_pct'
  | 'def_pct'
  | 'spd_flat'
  | 'crit_chance'
  | 'crit_dmg'
  | 'heal_power'
  | 'cdr'
  | 'status_power'
  | 'ult_power';

export interface SkillTreeNodeDef {
  id: string;
  nameKey: string;
  stat: SkillTreeNodeStat;
  perLevel: number;
  maxLevel: number;
  baseCost: number;
  costScale: number;
  requires?: string[];
  row: number;
  col: number;
}

export interface HeroDefinition {
  id: HeroId;
  name: string;
  classKey: HeroClass;
  role: HeroRole;
  rarity: Rarity;
  starterUnlocked: boolean;
  unlockShards: number;
  descKey: string;
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    weapon: string;
    skin: string;
    glow: string;
  };
  baseStats: Omit<StatBlock, 'hp'>;
  growthPerLevel: {
    maxHp: number;
    patk: number;
    matk: number;
    def: number;
    spd: number;
  };
  skills: SkillDefinition[];
  skillTree: SkillTreeNodeDef[];
}

export interface HeroState {
  id: HeroId;
  unlocked: boolean;
  level: number;
  xp: number;
  stars: number; // 1..10
  shards: number;
  skillLevels: Record<string, number>;
  equipment: Record<EquipSlot, string | null>; // item IDs
}

export interface RelicEffect {
  id:
    | 'extra_attack'
    | 'crit_heal'
    | 'boss_slayer'
    | 'kill_shield'
    | 'poison_extend'
    | 'first_strike';
  value: number;
  labelKey: string;
}

export interface RuneItem {
  id: string;
  stat: keyof Pick<StatBlock, 'patk' | 'matk' | 'maxHp' | 'def' | 'spd' | 'critChance' | 'healPower'>;
  value: number;
  tier: number;
  name: string;
}

export interface EquipmentItem {
  id: string;
  name: string;
  description: string;
  slot: EquipSlot;
  rarity: Rarity;
  level: number;
  upgradeLevel: number;
  baseStats: Partial<Omit<StatBlock, 'hp'>>;
  affixes: {stat: keyof Omit<StatBlock, 'hp'>; value: number}[];
  relicEffect?: RelicEffect;
  rune: RuneItem | null;
  sellValue: number;
  createdAt: number;
  locked?: boolean;
  protected?: boolean;
}

export interface PetDefinition {
  id: string;
  nameKey: string;
  rarity: Rarity;
  color: string;
  accent: string;
  bonuses: {
    atkPct?: number;
    defPct?: number;
    hpPct?: number;
    goldPct?: number;
    xpPct?: number;
    offlinePct?: number;
  };
  baseCost: number;
  unlockCostGems: number;
  unlockGoal?: {
    enemyType: EnemyType | 'any' | 'boss';
    targetKills: number;
  };
}

export interface PetState {
  id: string;
  unlocked: boolean;
  level: number;
}

export type EnemyType =
  | 'goblin'
  | 'skeleton'
  | 'orc'
  | 'slime'
  | 'dark_mage'
  | 'undead_warrior'
  | 'dungeon_beast'
  | 'elite';

export interface EnemyDefinition {
  type: EnemyType;
  nameKey: string;
  role: 'skirmisher' | 'tank' | 'caster' | 'brute' | 'elite';
  primary: string;
  accent: string;
  baseHp: number;
  basePatk: number;
  baseMatk: number;
  baseDef: number;
  baseSpd: number;
  goldMult: number;
  xpMult: number;
  scale: number;
}

export interface StatusInstance {
  type: StatusType;
  turns: number;
  power: number;
  sourceId: string;
}

export interface CombatUnit {
  uid: string;
  defId: string;
  name: string;
  isHero: boolean;
  isBoss: boolean;
  isMajorBoss: boolean;
  role: HeroRole | EnemyDefinition['role'];
  color: string;
  accent: string;
  slotIndex: number;
  stats: StatBlock;
  shield: number;
  alive: boolean;
  cooldowns: Record<string, number>;
  ultCharge: number; // 0..100
  statuses: StatusInstance[];
  skills: SkillDefinition[];
  relicEffects: RelicEffect[];
  scale: number;
  level?: number;
  heroId?: HeroId;
  enemyType?: EnemyType;
}

export interface CombatEvent {
  id: number;
  turn: number;
  type:
    | 'attack'
    | 'skill'
    | 'heal'
    | 'dot'
    | 'hot'
    | 'shield'
    | 'status'
    | 'dodge'
    | 'block'
    | 'death'
    | 'victory'
    | 'defeat'
    | 'spawn';
  actorUid?: string;
  targetUid?: string;
  skillName?: string;
  skillColor?: string;
  value?: number;
  isCrit?: boolean;
  isArea?: boolean;
  statusType?: StatusType;
  message: string;
  timestamp: number;
}

export interface CombatRewards {
  gold: number;
  xp: number;
  gems: number;
  runeStones: number;
  shards: number;
  heroShardDrops: {heroId: HeroId; count: number}[];
  items: EquipmentItem[];
  autoSoldCount: number;
  autoSoldGold: number;
  overflowItems: EquipmentItem[];
  heroBoxDropped: number;
}

export interface CombatState {
  mode: 'dungeon' | 'pvp' | 'clan_boss';
  floor: number;
  pvpSection?: number;
  pvpEncounter?: number;
  turn: number;
  phase: 'exploring' | 'fighting' | 'victory' | 'defeat';
  phaseTimer: number; // ms remaining before next automatic step
  turnQueue: string[];
  activeUnitUid: string | null;
  units: CombatUnit[];
  events: CombatEvent[];
  lastRewards: CombatRewards | null;
  lastActionActorUid: string | null;
  lastActionTargetUids: string[];
  lastActionSkillColor: string | null;
  lastActionSkillId?: string | null;
  lastActionDamageType?: 'physical' | 'magical' | 'heal' | 'support' | null;
  lastActionIsUltimate?: boolean;
  lastActionType: 'attack' | 'skill' | 'heal' | 'buff' | 'none';
  lastActionSeq: number;
  seed: number;
  rngState: number;
  bossEncounter: boolean;
  majorBossEncounter: boolean;
}

export interface FloorFarmRecord {
  floor: number;
  clears: number;
  avgClearSec: number;
  avgGold: number;
  avgXp: number;
  avgKills: number;
  lastClearedAt: number;
}

export interface DungeonProgress {
  currentFloor: number;
  highestFloor: number;
  lastSuccessFloor: number;
  consecutiveDefeats: number;
  totalVictories: number;
  totalDefeats: number;
  recentHistory: {floor: number; won: boolean; timestamp: number}[];
  milestoneClaimedFloors: number[];
}

export interface EconomyState {
  currencies: Record<CurrencyKey, number>;
  transactions: {
    id: string;
    currency: CurrencyKey;
    delta: number;
    reason: string;
    timestamp: number;
  }[];
  totalGoldEarned: number;
}

export interface AutoSellRules {
  rarities: Record<Rarity, boolean>;
  allowHighRarity: boolean; // epic+ protected by default
  allowUniqueOrRelic: boolean; // relicEffect items protected by default
  allowLockedOrProtected: boolean; // locked/protected items protected by default
}

export type LootSource = 'dungeon' | 'pvp' | 'offline' | 'debug';

export interface PendingLootEntry {
  id: string;
  item: EquipmentItem;
  source: LootSource;
  droppedAt: number;
}

export interface CubeState {
  level: number;
  xp: number;
  totalSmelted: number;
  totalSynthesized: number;
}

export interface InventoryState {
  capacity: number; // starts 8, +15 at profile lvl 5, upgrades up to 64
  level5BonusGranted: boolean;
  items: EquipmentItem[];
  runes: RuneItem[];
  overflowQueue: EquipmentItem[];
  autoSellRarities: Record<Rarity, boolean>;
  autoSellEnabled?: boolean;
  autoSellRules?: AutoSellRules;
  pendingLootQueue?: PendingLootEntry[];
  cube?: CubeState;
}

export interface PvPState {
  currentSection: number; // 1..20
  currentEncounter: number; // 1..3
  completedSections: number[]; // 1..20
  completedEncounters: number; // 0..60
  attempts: number; // 0..5
  maxAttempts: number;
  lastAttemptRegenAt: number;
  totalWins: number;
  totalLosses: number;
  battlesSinceAd: number;
  autoOpenRewardCards?: boolean;
  claimedRunIds?: string[];
  cycleChestsEarned?: number; // 0..5 unlocked by clearing numbered PvP sections
  cycleChestsOpened?: number; // 0..5 opened from bottom chest bar
  chestCooldownEndsAt?: number; // Unix ms when 3h lock ends (starts when 5th chest opens)
  chestAdReductionsUsed?: number; // 0..3 rewarded ad reductions (-58m each)
}

export interface PvPChestOpenState {
  runId: string;
  slotIndex: number; // 0..4
  section: number;
  phase: 'opening' | 'cards';
  cards: PvPRewardCard[];
  committed: boolean;
  autoSoldGold: number;
}

export type PvPBiomeId = 'meadow' | 'forest' | 'crystal' | 'lava' | 'temple';

export type PvPAdventurePhase =
  | 'teleport_in'
  | 'fighting'
  | 'stage_portal'
  | 'stage_warp'
  | 'boss_intro'
  | 'victory_chest'
  | 'reward_cards'
  | 'defeat';

export interface PvPRewardCard {
  id: string;
  kind: 'pvpTokens' | 'gold' | 'gems' | 'runeStones' | 'heroShards' | 'equipment';
  amount: number;
  rarity: Rarity;
  labelKey: string;
  item?: EquipmentItem;
  revealed: boolean;
}

export interface PvPDifficultySnapshot {
  partyCount: number;
  totalHeroPower: number;
  avgHeroPower: number;
  maxHeroPower: number;
  teamDispersion: number;
  carryDampener: number;
  effectiveTeamOffense: number;
  avgHeroOffense: number;
  avgHeroHp: number;
  avgHeroDef: number;
  avgHeroSpd: number;
  avgHeroLevel: number;
  avgHeroStars: number;
  avgSkillMult: number;
  prestigeLevel: number;
  prestigeResets: number;
  prestigeMult: number;
  section: number;
  encounter: number;
  sectionFactor: number;
  baseEnemyLevel: number;
}

export interface PvPAdventureState {
  runId: string;
  section: number;
  encounter: number;
  stage: number; // 1..5
  totalStages: 5;
  biome: PvPBiomeId;
  phase: PvPAdventurePhase;
  phaseTimer: number;
  phaseDuration: number;
  combat: CombatState;
  chestTimer: number;
  cards: PvPRewardCard[];
  rewardsCommitted: boolean;
  autoSoldGold: number;
  totalEnemiesDefeated: number;
  seed: number;
  difficultySnapshot?: PvPDifficultySnapshot;
}

export interface PrestigeState {
  level: number;
  totalResets: number;
  history: {level: number; timestamp: number; bonusPct: number}[];
}

export interface ClanMemberSim {
  id: string;
  name: string;
  power: number;
  contribution: number;
  isPlayer?: boolean;
}

export interface ClanState {
  inClan: boolean;
  id: string | null;
  name: string;
  description: string;
  level: number;
  xp: number;
  xpToNext: number;
  donationsToday: number;
  lastDonationDay: string;
  bossHp: number;
  bossMaxHp: number;
  bossLevel: number;
  bossAttemptsToday: number;
  warScore: number;
  enemyWarScore: number;
  warOpponentName: string;
  warWins: number;
  members: ClanMemberSim[];
  shopPurchases: Record<string, number>;
}

export type QuestCategory = 'main' | 'daily' | 'achievement' | 'event';

export interface QuestDefinition {
  id: string;
  category: QuestCategory;
  nameKey: string;
  descKey: string;
  metric:
    | 'enemies_defeated'
    | 'bosses_defeated'
    | 'highest_floor'
    | 'gold_earned'
    | 'hero_level_max'
    | 'upgrades_done'
    | 'skills_upgraded'
    | 'pvp_wins'
    | 'prestige_level'
    | 'heroes_unlocked';
  target: number;
  rewards: {
    gold?: number;
    gems?: number;
    runeStones?: number;
    shards?: number;
    pvpTokens?: number;
    heroBoxes?: number;
  };
}

export interface QuestState {
  claimedIds: string[];
  dailyDayKey: string;
  dailyCounters: Record<string, number>;
  stats: {
    enemiesDefeated: number;
    bossesDefeated: number;
    equipmentUpgrades: number;
    skillsUpgraded: number;
    itemsCombined: number;
    itemsFurnaced: number;
  };
}

export interface OfflineState {
  maxHours: 1 | 3 | 5 | 8;
  lastSavedAt: number;
  lastClaimedAt: number;
  pending: PendingOfflineReward | null;
}

export interface PendingOfflineReward {
  id: string;
  elapsedSeconds: number;
  effectiveSeconds: number;
  floorBasis: number;
  gold: number;
  xp: number;
  runeStones: number;
  heroShards: number;
  items: EquipmentItem[];
  doubled: boolean;
  claimed: boolean;
  generatedAt: number;
}

export interface ProfileState {
  username: string;
  level: number;
  xp: number;
  totalPlaySeconds: number;
  createdAt: number;
  tutorialCompleted: boolean;
  tutorialStep: number;
  onboardingCompleted?: boolean;
}

export interface SettingsState {
  language: Language;
  theme: ThemeId;
  cameraMode: CameraMode;
  autoCameraTransition: boolean;
  cameraZoom: number; // 0.65..1.65
  cameraDefaultV2Applied?: boolean;
  quality: GraphicsQuality;
  particlesEnabled: boolean;
  showDamageNumbers: boolean;
  showUnitHealthBars?: boolean;
  dungeonWorldMode?: 'voxel' | 'classic';
  showCombatLog: boolean;
  gameSpeed: number;
  gameSpeedEnabled?: boolean;
  gameSpeedTarget?: number;
  autoEquipFree: boolean;
  showLootCards?: boolean;
  bulkMultiplier?: BulkMultiplier;
  soundEnabled: boolean;
  musicEnabled: boolean;
}

export interface AdState {
  lastInterstitialAt: number;
  adsWatchedTotal: number;
  dungeonBattlesSinceAd: number;
}

export interface GameSaveData {
  version: number;
  savedAt: number;
  checksum: string;
  accountMode: 'guest' | 'cloud';
  userId: string | null;
  profile: ProfileState;
  settings: SettingsState;
  economy: EconomyState;
  dungeon: DungeonProgress;
  party: HeroId[]; // max 3 unique
  heroes: Record<HeroId, HeroState>;
  heroBoxes: number;
  inventory: InventoryState;
  runeTree?: Record<string, number>;
  pets: Record<string, PetState>;
  activePetId: string | null;
  onlineEnemyKills?: Partial<Record<EnemyType | 'any' | 'boss', number>>;
  farmStats?: Record<string, FloorFarmRecord>;
  pvp: PvPState;
  prestige: PrestigeState;
  clan: ClanState;
  quests: QuestState;
  offline: OfflineState;
  ads: AdState;
}
