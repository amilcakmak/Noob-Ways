import {BALANCE} from '../config/balance';
import {ENEMY_DEFINITIONS} from '../config/enemies';
import type {
  CombatUnit,
  EnemyType,
  GameSaveData,
  PvPDifficultySnapshot,
} from '../core/types';
import {clamp} from '../core/utils';
import {computeHeroStats, getHeroPower} from '../heroes/heroSystem';

export interface PvPStageTuning {
  stage: number;
  labelKey: string;
  normalHitsToKill: number;
  bossHitsToKill: number;
  helperHitsToKill: number;
  normalHpMult: number;
  normalTargetHeroHpFrac: number;
  helperTargetHeroHpFrac: number;
  bossTargetHeroHpFrac: number;
  normalTargetMitigation: number;
  bossTargetMitigation: number;
  spdOffset: number;
  bossSkillMult: number;
}

/**
 * 5-stage PvP difficulty progression curve.
 * Stage 1 stays balanced & readable; Stage 5 is a genuine climactic boss encounter.
 */
export const PVP_STAGE_TUNING: readonly PvPStageTuning[] = [
  {
    stage: 1,
    labelKey: 'pvp_diff_s1',
    normalHitsToKill: 2.35,
    bossHitsToKill: 0,
    helperHitsToKill: 0,
    normalHpMult: 1.0,
    normalTargetHeroHpFrac: 0.105,
    helperTargetHeroHpFrac: 0,
    bossTargetHeroHpFrac: 0,
    normalTargetMitigation: 0.80,
    bossTargetMitigation: 0.80,
    spdOffset: -2,
    bossSkillMult: 1.0,
  },
  {
    stage: 2,
    labelKey: 'pvp_diff_s2',
    normalHitsToKill: 2.85,
    bossHitsToKill: 0,
    helperHitsToKill: 0,
    normalHpMult: 1.06,
    normalTargetHeroHpFrac: 0.125,
    helperTargetHeroHpFrac: 0,
    bossTargetHeroHpFrac: 0,
    normalTargetMitigation: 0.74,
    bossTargetMitigation: 0.74,
    spdOffset: -1,
    bossSkillMult: 1.0,
  },
  {
    stage: 3,
    labelKey: 'pvp_diff_s3',
    normalHitsToKill: 3.4,
    bossHitsToKill: 0,
    helperHitsToKill: 0,
    normalHpMult: 1.12,
    normalTargetHeroHpFrac: 0.15,
    helperTargetHeroHpFrac: 0,
    bossTargetHeroHpFrac: 0,
    normalTargetMitigation: 0.68,
    bossTargetMitigation: 0.68,
    spdOffset: 0,
    bossSkillMult: 1.0,
  },
  {
    stage: 4,
    labelKey: 'pvp_diff_s4',
    normalHitsToKill: 4.05,
    bossHitsToKill: 0,
    helperHitsToKill: 0,
    normalHpMult: 1.18,
    normalTargetHeroHpFrac: 0.175,
    helperTargetHeroHpFrac: 0,
    bossTargetHeroHpFrac: 0,
    normalTargetMitigation: 0.62,
    bossTargetMitigation: 0.62,
    spdOffset: 1,
    bossSkillMult: 1.0,
  },
  {
    stage: 5,
    labelKey: 'pvp_diff_s5',
    normalHitsToKill: 3.4,
    bossHitsToKill: 14.5,
    helperHitsToKill: 3.4,
    normalHpMult: 1.05,
    normalTargetHeroHpFrac: 0.16,
    helperTargetHeroHpFrac: 0.16,
    bossTargetHeroHpFrac: 0.285,
    normalTargetMitigation: 0.59,
    bossTargetMitigation: 0.49,
    spdOffset: 2,
    bossSkillMult: 1.16,
  },
] as const;

export function getPvPStageTuning(stage: number): PvPStageTuning {
  const idx = Math.max(0, Math.min(PVP_STAGE_TUNING.length - 1, Math.floor(stage) - 1));
  return PVP_STAGE_TUNING[idx];
}

/**
 * Computes a bounded, logarithmic Prestige difficulty multiplier for PvP only.
 * - Prestige 0 -> 1.00 (baseline)
 * - Prestige 1 -> ~1.11
 * - Prestige 2 -> ~1.18
 * - Prestige 5 -> ~1.32
 * - Prestige 10 -> ~1.48
 * - Hard cap at 1.65 so high Prestige stays challenging without exploding.
 */
export function computePrestigeDifficultyMultiplier(
  prestigeLevel: number,
  totalResets = 0,
): number {
  const p = Math.max(0, Number.isFinite(prestigeLevel) ? prestigeLevel : 0, Number.isFinite(totalResets) ? totalResets : 0);
  if (p === 0) return 1;
  const bonus = 0.14 * Math.log(1 + p * 0.95) + p * 0.015;
  return Number((1 + Math.min(0.65, bonus)).toFixed(4));
}

/**
 * Subtle section/encounter progression bonus inside a PvP cycle (capped at +32%).
 */
export function computeSectionDifficultyFactor(section: number, encounter: number): number {
  const s = Math.max(1, section);
  const e = Math.max(1, encounter);
  return Number((1 + Math.min(0.32, (s - 1) * 0.014 + (e - 1) * 0.035)).toFixed(4));
}

/**
 * Converts a target damage-pass-through mitigation ratio M into DEF matching combatEngine's
 * mitigation formula: M = 100 / (100 + def * 1.45).
 */
export function defForTargetMitigation(targetMitigation: number): number {
  const m = clamp(targetMitigation, 0.35, 0.92);
  return Math.max(3, Math.round((100 * (1 - m)) / (1.45 * m)));
}

/**
 * Captures the active party's REAL effective combat strength ONCE at the start of a PvP run.
 *
 * Non-double-counting guarantee:
 * `computeHeroStats` already incorporates hero level, star rank, passives, equipped gear
 * (base stats, upgrade levels, affixes, runes), skill tree stat nodes, active pet bonuses,
 * and the Prestige ATK bonus. Only non-stat skill tree power (ultPower, statusPower, cdr)
 * is layered on lightly here, plus a bounded separate Prestige difficulty factor.
 */
export function createPvPDifficultySnapshot(
  save: GameSaveData,
  section: number,
  encounter: number,
): PvPDifficultySnapshot {
  const partyIds = save.party
    .filter((id) => save.heroes[id]?.unlocked)
    .slice(0, BALANCE.maxPartySize);

  const count = Math.max(1, partyIds.length);
  let totalHeroPower = 0;
  let maxHeroPower = 0;
  let sumOffense = 0;
  let sumHp = 0;
  let sumDef = 0;
  let sumSpd = 0;
  let sumLevel = 0;
  let sumStars = 0;
  let sumSkillMult = 0;

  for (const id of partyIds) {
    const heroState = save.heroes[id];
    const {stats, cdr, statusPower, ultPower} = computeHeroStats(heroState, save);
    const power = getHeroPower(heroState, save);
    const critExpected = 1 + stats.critChance * (stats.critDmg - 1) * 0.65;
    // Only non-stat skill tree bonuses (CDR, ult, status) are added here to avoid double-counting.
    const skillMult = clamp(1 + (ultPower - 1) * 0.25 + (statusPower - 1) * 0.15 + cdr * 0.35, 1, 1.85);
    const primaryAtk = Math.max(stats.patk, stats.matk, 1);

    totalHeroPower += power;
    maxHeroPower = Math.max(maxHeroPower, power);
    sumOffense += primaryAtk * critExpected * skillMult;
    sumHp += Math.max(1, stats.maxHp);
    sumDef += Math.max(0, stats.def);
    sumSpd += Math.max(1, stats.spd);
    sumLevel += Math.max(1, heroState.level);
    sumStars += Math.max(1, heroState.stars);
    sumSkillMult += skillMult;
  }

  // Fallback guard for empty party edge case in tests
  if (partyIds.length === 0) {
    totalHeroPower = 400;
    maxHeroPower = 400;
    sumOffense = 60;
    sumHp = 320;
    sumDef = 20;
    sumSpd = 22;
    sumLevel = 1;
    sumStars = 1;
    sumSkillMult = 1;
  }

  const avgHeroPower = totalHeroPower / count;
  const teamDispersion = maxHeroPower / Math.max(1, avgHeroPower);
  // Soften incoming enemy pressure slightly when one carry hero vastly outgears the rest.
  const carryDampener = Number(clamp(1 - Math.max(0, teamDispersion - 1) * 0.11, 0.76, 1.0).toFixed(4));

  const prestigeLevel = Math.max(0, save.prestige.level);
  const prestigeResets = Math.max(0, save.prestige.totalResets);
  const prestigeMult = computePrestigeDifficultyMultiplier(prestigeLevel, prestigeResets);
  const sectionFactor = computeSectionDifficultyFactor(section, encounter);

  const avgHeroLevel = sumLevel / count;
  const baseEnemyLevel = Math.max(
    1,
    Math.round(avgHeroLevel + Math.max(0, section - 1) * 0.6 + (encounter - 1) * 0.35 + prestigeLevel * 1.5),
  );

  return {
    partyCount: count,
    totalHeroPower: Math.round(totalHeroPower),
    avgHeroPower: Math.round(avgHeroPower),
    maxHeroPower: Math.round(maxHeroPower),
    teamDispersion: Number(teamDispersion.toFixed(3)),
    carryDampener,
    effectiveTeamOffense: Math.round(sumOffense),
    avgHeroOffense: Math.round(sumOffense / count),
    avgHeroHp: Math.round(sumHp / count),
    avgHeroDef: Math.round(sumDef / count),
    avgHeroSpd: Math.round(sumSpd / count),
    avgHeroLevel: Number(avgHeroLevel.toFixed(1)),
    avgHeroStars: Number((sumStars / count).toFixed(2)),
    avgSkillMult: Number((sumSkillMult / count).toFixed(3)),
    prestigeLevel,
    prestigeResets,
    prestigeMult,
    section,
    encounter,
    sectionFactor,
    baseEnemyLevel,
  };
}

/**
 * Scales real enemy combat stats (HP, ATK, DEF, SPD, skill multipliers) strictly for PvP
 * using an immutable run-start difficulty snapshot.
 * Normal dungeon encounters are never touched by this function.
 */
export function applyPvPDynamicScaling(
  enemies: CombatUnit[],
  stage: number,
  snapshot: PvPDifficultySnapshot,
): CombatUnit[] {
  const tuning = getPvPStageTuning(stage);
  // Separate gentler exponents on HP/ATK/DEF so Prestige scales smoothly without bullet-sponging.
  const prestigeHpFactor = Math.pow(snapshot.prestigeMult, 0.65);
  const prestigeAtkFactor = Math.pow(snapshot.prestigeMult, 0.55);
  const prestigeDefFactor = Math.pow(snapshot.prestigeMult, 0.14);
  const avgHeroMit = 100 / (100 + snapshot.avgHeroDef * 1.45);

  return enemies.map((unit) => {
    const type: EnemyType = unit.enemyType ?? 'goblin';
    const def = ENEMY_DEFINITIONS[type];
    const isBoss = unit.isBoss;

    const hpArchetypeRatio = isBoss ? 1.0 : clamp(def.baseHp / 128, 0.78, 1.32);
    const atkArchetypeRatio = isBoss ? 1.0 : clamp(Math.max(def.basePatk, def.baseMatk) / 18, 0.80, 1.24);
    const defArchetypeRatio = isBoss ? 1.0 : clamp(def.baseDef / 10, 0.72, 1.32);

    const baseMit = isBoss ? tuning.bossTargetMitigation : tuning.normalTargetMitigation;
    const targetMit = clamp(
      baseMit / Math.pow(defArchetypeRatio, 0.38) / prestigeDefFactor,
      0.36,
      0.84,
    );
    const enemyDef = defForTargetMitigation(targetMit);

    // Expected damage per single hero turn action against this enemy (skills + basic avg ~1.12x)
    const expectedHitDmg = Math.max(12, snapshot.avgHeroOffense * targetMit * 1.12);
    const hitsToKill = isBoss
      ? tuning.bossHitsToKill
      : stage === 5
        ? tuning.helperHitsToKill
        : tuning.normalHitsToKill;

    const minStageHp = isBoss ? 340 : 65 + (stage - 1) * 14;
    const maxHp = Math.max(
      minStageHp,
      Math.round(
        expectedHitDmg *
          hitsToKill *
          hpArchetypeRatio *
          (isBoss ? 1.18 : tuning.normalHpMult) *
          snapshot.carryDampener *
          prestigeHpFactor *
          snapshot.sectionFactor,
      ),
    );

    const targetHpFrac = isBoss
      ? tuning.bossTargetHeroHpFrac
      : stage === 5
        ? tuning.helperTargetHeroHpFrac
        : tuning.normalTargetHeroHpFrac;

    // Anchor enemy offense to actual hero HP & mitigation so battles threaten without cheap one-shots
    const effectivePrimaryAtk = Math.max(
      isBoss ? 22 : 10,
      Math.round(
        ((snapshot.avgHeroHp * targetHpFrac) / Math.max(0.28, avgHeroMit)) *
          atkArchetypeRatio *
          snapshot.carryDampener *
          prestigeAtkFactor *
          snapshot.sectionFactor,
      ),
    );

    const isMagicPrimary = def.baseMatk > def.basePatk;
    const patk = isMagicPrimary
      ? Math.max(6, Math.round(effectivePrimaryAtk * clamp(def.basePatk / Math.max(1, def.baseMatk), 0.35, 0.95)))
      : effectivePrimaryAtk;
    const matk = isMagicPrimary
      ? effectivePrimaryAtk
      : Math.max(6, Math.round(effectivePrimaryAtk * clamp(def.baseMatk / Math.max(1, def.basePatk), 0.35, 0.95)));

    const spdRoleOffset = type === 'goblin' || type === 'dungeon_beast' ? 2 : type === 'slime' || type === 'orc' ? -2 : 0;
    const spd = Math.max(
      10,
      Math.round(snapshot.avgHeroSpd + tuning.spdOffset + spdRoleOffset + (isBoss ? 3 : 0)),
    );

    const displayLevel = Math.max(1, snapshot.baseEnemyLevel + (stage - 1) + (isBoss ? 2 : 0));

    // Scale boss active skill multiplier gently for climactic Stage 5 moments
    const scaledSkills = isBoss
      ? unit.skills.map((sk) =>
          sk.kind === 'active'
            ? {...sk, multiplier: Number((sk.multiplier * tuning.bossSkillMult).toFixed(2))}
            : sk,
        )
      : unit.skills;

    return {
      ...unit,
      level: displayLevel,
      stats: {
        ...unit.stats,
        hp: maxHp,
        maxHp,
        patk,
        matk,
        def: enemyDef,
        spd,
        critChance: isBoss ? 0.16 : 0.08,
        critDmg: isBoss ? 1.58 : 1.4,
        effectRes: isBoss ? 0.22 : Math.min(0.14, 0.04 + stage * 0.015),
      },
      skills: scaledSkills,
    };
  });
}

/**
 * Estimates display power of a PvP enemy team for the PvP section screen,
 * matching the dynamic scaling snapshot so the UI reflects real battle challenge.
 */
export function estimatePvPDisplayPower(
  save: GameSaveData,
  section: number,
  encounter: number,
): number {
  const snap = createPvPDifficultySnapshot(save, section, encounter);
  const stageScale = encounter === 3 ? 1.28 : 0.96 + (encounter - 1) * 0.1;
  return Math.max(120, Math.round(snap.totalHeroPower * stageScale * Math.pow(snap.prestigeMult, 0.65) * snap.sectionFactor * snap.carryDampener));
}
