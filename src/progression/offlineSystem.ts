import {BALANCE, floorBaseGold, floorBaseXp} from '../config/balance';
import {SeededRng} from '../core/rng';
import type {GameSaveData, PendingOfflineReward} from '../core/types';
import {createUid, safeNonNegInt} from '../core/utils';
import {generateEquipment} from '../equipment/equipmentSystem';
import {getActivePetBonuses} from '../heroes/heroSystem';

export function calculateOfflineRewards(
  save: GameSaveData,
  now = Date.now(),
  forcedElapsedSeconds?: number,
): PendingOfflineReward | null {
  // Prevent duplicate claims if an unclaimed summary already exists
  if (save.offline.pending && !save.offline.pending.claimed) {
    return save.offline.pending;
  }

  const last = Math.max(save.offline.lastSavedAt || now, save.offline.lastClaimedAt || 0);
  const rawElapsed = forcedElapsedSeconds !== undefined
    ? forcedElapsedSeconds
    : Math.floor((now - last) / 1000);

  // Tamper / negative clock safeguard
  if (!Number.isFinite(rawElapsed) || rawElapsed < BALANCE.offlineMinSeconds) {
    return null;
  }

  // Clamp absurd clock jumps (> 7 days) unless explicitly simulated in dev
  const safeElapsed = forcedElapsedSeconds !== undefined ? Math.max(0, rawElapsed) : Math.min(rawElapsed, 7 * 24 * 3600);
  const capSeconds = save.offline.maxHours * 3600;
  const effectiveSeconds = Math.min(safeElapsed, capSeconds);

  // Offline rewards are strictly based on lastSuccessfullyCompleted floor and never advance floor
  const floorBasis = Math.max(1, save.dungeon.lastSuccessFloor);
  const minutes = effectiveSeconds / 60;
  const pet = getActivePetBonuses(save);
  const prestigeGold = Math.max(0, save.prestige.level) * BALANCE.prestigeGoldBonusPerLevel;
  const offlineMult = 1 + pet.offlinePct;

  const killsEst = minutes * BALANCE.offlineKillsPerMinuteBase;
  const gold = safeNonNegInt(
    killsEst * floorBaseGold(floorBasis) * BALANCE.offlineGoldRateMult * (1 + pet.goldPct + prestigeGold) * offlineMult,
  );
  const xp = safeNonNegInt(
    killsEst * floorBaseXp(floorBasis) * BALANCE.offlineXpRateMult * (1 + pet.xpPct) * offlineMult,
  );
  const runeStones = safeNonNegInt(minutes / 14 * offlineMult);
  const heroShards = safeNonNegInt(minutes / 28 * offlineMult);

  const rng = new SeededRng(now ^ floorBasis);
  const itemCount = Math.min(6, Math.floor(minutes / 22));
  const items = [];
  for (let i = 0; i < itemCount; i++) {
    items.push(generateEquipment(rng, floorBasis));
  }

  return {
    id: createUid('off'),
    elapsedSeconds: safeElapsed,
    effectiveSeconds,
    floorBasis,
    gold,
    xp,
    runeStones,
    heroShards,
    items,
    doubled: false,
    claimed: false,
    generatedAt: now,
  };
}
