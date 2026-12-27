import {ENEMY_TYPES} from '../config/enemies';
import {PET_DEFINITIONS, petBonusScale} from '../config/pets';
import type {EnemyType, PetDefinition, PetState} from '../core/types';

export type OnlineKillKey = EnemyType | 'any' | 'boss';

const VALID_KILL_KEYS = new Set<string>([...ENEMY_TYPES, 'any', 'boss']);

export interface AggregatedPetBonuses {
  atkPct: number;
  defPct: number;
  hpPct: number;
  goldPct: number;
  xpPct: number;
  offlinePct: number;
}

export function sanitizeOnlineEnemyKills(raw: unknown): Partial<Record<OnlineKillKey, number>> {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const out: Partial<Record<OnlineKillKey, number>> = {};
  for (const [k, v] of Object.entries(src)) {
    if (!VALID_KILL_KEYS.has(k)) continue;
    const count = Math.max(0, Math.floor(Number(v) || 0));
    if (count > 0) {
      out[k as OnlineKillKey] = Math.min(100_000_000, count);
    }
  }
  return out;
}

export function getAllUnlockedPetBonuses(
  pets: Record<string, PetState> | undefined,
): AggregatedPetBonuses {
  const out: AggregatedPetBonuses = {
    atkPct: 0,
    defPct: 0,
    hpPct: 0,
    goldPct: 0,
    xpPct: 0,
    offlinePct: 0,
  };
  if (!pets) return out;
  for (const def of PET_DEFINITIONS) {
    const st = pets[def.id];
    if (!st?.unlocked) continue;
    const scale = petBonusScale(st.level);
    out.atkPct += (def.bonuses.atkPct ?? 0) * scale;
    out.defPct += (def.bonuses.defPct ?? 0) * scale;
    out.hpPct += (def.bonuses.hpPct ?? 0) * scale;
    out.goldPct += (def.bonuses.goldPct ?? 0) * scale;
    out.xpPct += (def.bonuses.xpPct ?? 0) * scale;
    out.offlinePct += (def.bonuses.offlinePct ?? 0) * scale;
  }
  return out;
}

export function getPetKillProgress(
  def: PetDefinition,
  onlineEnemyKills: Partial<Record<OnlineKillKey, number>> | undefined,
): {current: number; target: number; pct: number; ready: boolean} | null {
  if (!def.unlockGoal) return null;
  const current = Math.max(0, Math.floor(onlineEnemyKills?.[def.unlockGoal.enemyType] ?? 0));
  const target = Math.max(1, def.unlockGoal.targetKills);
  return {
    current: Math.min(current, target),
    target,
    pct: Math.min(100, Math.round((current / target) * 100)),
    ready: current >= target,
  };
}

/**
 * Records strictly ONLINE enemy kills and automatically unlocks any pets
 * whose kill target has been satisfied. Never call from offline rewards.
 */
export function recordOnlineEnemyKills(
  prevKills: Partial<Record<OnlineKillKey, number>> | undefined,
  prevPets: Record<string, PetState>,
  defeatedEnemyTypes: EnemyType[],
  bossKills = 0,
): {
  nextKills: Partial<Record<OnlineKillKey, number>>;
  nextPets: Record<string, PetState>;
  newlyUnlockedPetIds: string[];
} {
  const nextKills: Partial<Record<OnlineKillKey, number>> = {...(prevKills ?? {})};
  let anyAdded = 0;

  for (const type of defeatedEnemyTypes) {
    nextKills[type] = (nextKills[type] ?? 0) + 1;
    anyAdded += 1;
  }
  if (anyAdded > 0) {
    nextKills.any = (nextKills.any ?? 0) + anyAdded;
  }
  if (bossKills > 0) {
    nextKills.boss = (nextKills.boss ?? 0) + bossKills;
  }

  const nextPets: Record<string, PetState> = {...prevPets};
  const newlyUnlockedPetIds: string[] = [];

  for (const def of PET_DEFINITIONS) {
    const existing = nextPets[def.id];
    if (existing?.unlocked || !def.unlockGoal) continue;
    const prog = getPetKillProgress(def, nextKills);
    if (prog?.ready) {
      nextPets[def.id] = {
        id: def.id,
        unlocked: true,
        level: existing?.level ?? 1,
      };
      newlyUnlockedPetIds.push(def.id);
    }
  }

  return {nextKills, nextPets, newlyUnlockedPetIds};
}
