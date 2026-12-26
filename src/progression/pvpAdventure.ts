import {BALANCE, pvpSectionPowerFloor} from '../config/balance';
import {createEnemyUnits, createHeroUnit, computeTurnOrder} from '../combat/combatEngine';
import {SeededRng, hashString} from '../core/rng';
import type {
  CombatState,
  CombatUnit,
  EnemyType,
  GameSaveData,
  PvPAdventureState,
  PvPBiomeId,
  PvPDifficultySnapshot,
} from '../core/types';
import {applyPvPDynamicScaling, createPvPDifficultySnapshot} from './pvpDifficulty';

export interface PvPStageDef {
  stage: number; // 1..5
  biome: PvPBiomeId;
  nameKey: string;
  isBossStage: boolean;
  enemyTypes: [EnemyType, EnemyType, EnemyType]; // ALWAYS exact 3 enemies
  powerScale: number;
  portalColor: string;
  portalAccent: string;
  bossTitle?: string;
}

export const PVP_TOTAL_STAGES = 5;
export const PVP_ENEMIES_PER_STAGE = 3;
export const PVP_TELEPORT_IN_MS = 1350;
export const PVP_PORTAL_WALK_MS = BALANCE.victoryDelayMs; // ~3800ms at 1x speed
export const PVP_WARP_TRANSITION_MS = 950;
export const PVP_BOSS_INTRO_MS = 1650;
export const PVP_CHEST_OPEN_MS = 3050;

export const PVP_STAGE_DEFS: readonly PvPStageDef[] = [
  {
    stage: 1,
    biome: 'meadow',
    nameKey: 'pvp_biome_meadow',
    isBossStage: false,
    enemyTypes: ['goblin', 'slime', 'goblin'],
    powerScale: 0.78,
    portalColor: '#34d399',
    portalAccent: '#fde047',
  },
  {
    stage: 2,
    biome: 'forest',
    nameKey: 'pvp_biome_forest',
    isBossStage: false,
    enemyTypes: ['orc', 'dark_mage', 'goblin'],
    powerScale: 0.86,
    portalColor: '#22d3ee',
    portalAccent: '#a7f3d0',
  },
  {
    stage: 3,
    biome: 'crystal',
    nameKey: 'pvp_biome_crystal',
    isBossStage: false,
    enemyTypes: ['dark_mage', 'slime', 'undead_warrior'],
    powerScale: 0.94,
    portalColor: '#c084fc',
    portalAccent: '#60a5fa',
  },
  {
    stage: 4,
    biome: 'lava',
    nameKey: 'pvp_biome_lava',
    isBossStage: false,
    enemyTypes: ['dungeon_beast', 'orc', 'undead_warrior'],
    powerScale: 1.02,
    portalColor: '#f97316',
    portalAccent: '#fde047',
  },
  {
    stage: 5,
    biome: 'temple',
    nameKey: 'pvp_biome_temple',
    isBossStage: true,
    // Strictly 1 main boss + 2 helpers = 3 enemies
    enemyTypes: ['elite', 'dark_mage', 'undead_warrior'],
    powerScale: 1.12,
    portalColor: '#9d5cff',
    portalAccent: '#facc15',
    bossTitle: 'Temple Sovereign',
  },
] as const;

export function getPvPStageDef(stage: number): PvPStageDef {
  const idx = Math.max(0, Math.min(PVP_STAGE_DEFS.length - 1, Math.floor(stage) - 1));
  return PVP_STAGE_DEFS[idx];
}

export function createPvPRunId(section: number, encounter: number, now = Date.now()): string {
  const rand = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
  return `pvp_${section}_${encounter}_${now}_${rand}`;
}

/**
 * Builds an isolated 3-enemy PvP stage combat state without touching dungeon progress.
 * Optionally carries hero HP forward with a modest inter-stage recovery.
 */
export function createPvPStageCombat(
  save: GameSaveData,
  section: number,
  encounter: number,
  stage: number,
  seed: number,
  prevHeroes?: CombatUnit[],
  difficultySnapshot?: PvPDifficultySnapshot,
): CombatState {
  const def = getPvPStageDef(stage);
  const snapshot = difficultySnapshot ?? createPvPDifficultySnapshot(save, section, encounter);
  const baseFloor = Math.max(1, pvpSectionPowerFloor(section, encounter));
  const scaledFloor = Math.max(1, Math.round(baseFloor * def.powerScale));
  const stageSeed = (seed ^ hashString(`pvp_stage_${stage}_${section}_${encounter}`)) >>> 0;
  const rng = new SeededRng(stageSeed);

  const heroUnits = save.party
    .filter((id) => save.heroes[id]?.unlocked)
    .slice(0, BALANCE.maxPartySize)
    .map((id, idx) => {
      const fresh = createHeroUnit(id, save, idx);
      const prev = prevHeroes?.find((u) => u.heroId === id);
      if (prev) {
        if (!prev.alive) {
          fresh.stats.hp = Math.max(1, Math.round(fresh.stats.maxHp * 0.38));
        } else {
          const recovered = prev.stats.hp + Math.round(fresh.stats.maxHp * 0.3);
          fresh.stats.hp = Math.min(fresh.stats.maxHp, Math.max(1, recovered));
        }
        fresh.ultCharge = Math.min(100, Math.round(prev.ultCharge * 0.65 + 20));
      }
      return fresh;
    });

  // Defensive exact 3-enemy enforcement for all PvP stages
  const types = def.enemyTypes.slice(0, PVP_ENEMIES_PER_STAGE);
  const rawEnemies = createEnemyUnits(scaledFloor, types, rng, def.isBossStage, false, 'pvp');

  if (def.isBossStage && rawEnemies[0]) {
    rawEnemies[0].isBoss = true;
    rawEnemies[0].name = def.bossTitle ?? rawEnemies[0].name;
    rawEnemies[0].scale = 1.62;
    rawEnemies[0].color = '#5b21b6';
    rawEnemies[0].accent = '#fbbf24';
  }

  // Scale real enemy combat stats from the immutable run-start snapshot (PvP only)
  const enemyUnits = applyPvPDynamicScaling(rawEnemies, stage, snapshot);

  const units = [...heroUnits, ...enemyUnits];

  return {
    mode: 'pvp',
    floor: Math.max(1, snapshot.baseEnemyLevel + (stage - 1)),
    pvpSection: section,
    pvpEncounter: encounter,
    turn: 1,
    phase: 'fighting',
    phaseTimer: 480,
    turnQueue: computeTurnOrder(units),
    activeUnitUid: null,
    units,
    events: [
      {
        id: stage * 1000 + 1,
        turn: 0,
        type: 'spawn',
        message: def.isBossStage ? `Boss 5/5 · ${enemyUnits[0]?.name ?? 'Boss'}` : `PvP ${stage}/5`,
        timestamp: Date.now(),
      },
    ],
    lastRewards: null,
    lastActionActorUid: null,
    lastActionTargetUids: [],
    lastActionSkillColor: null,
    lastActionSkillId: null,
    lastActionDamageType: null,
    lastActionIsUltimate: false,
    lastActionType: 'none',
    lastActionSeq: 0,
    seed: stageSeed,
    rngState: rng.state,
    bossEncounter: def.isBossStage,
    majorBossEncounter: false,
  };
}

export function createPvPAdventure(
  save: GameSaveData,
  section: number,
  encounter: number,
  now = Date.now(),
): PvPAdventureState {
  const runId = createPvPRunId(section, encounter, now);
  const seed = hashString(`${runId}_${save.pvp.totalWins}_${save.prestige.level}`);
  const stageDef = getPvPStageDef(1);
  // Freeze difficulty at run start so enemies remain consistent across all 5 stages
  const difficultySnapshot = createPvPDifficultySnapshot(save, section, encounter);
  return {
    runId,
    section,
    encounter,
    stage: 1,
    totalStages: PVP_TOTAL_STAGES,
    biome: stageDef.biome,
    phase: 'teleport_in',
    phaseTimer: PVP_TELEPORT_IN_MS,
    phaseDuration: PVP_TELEPORT_IN_MS,
    combat: createPvPStageCombat(save, section, encounter, 1, seed, undefined, difficultySnapshot),
    chestTimer: 0,
    cards: [],
    rewardsCommitted: false,
    autoSoldGold: 0,
    totalEnemiesDefeated: 0,
    seed,
    difficultySnapshot,
  };
}
