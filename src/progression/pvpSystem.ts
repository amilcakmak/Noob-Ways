import {BALANCE} from '../config/balance';
import type {PvPState} from '../core/types';

export function createInitialPvPState(now = Date.now()): PvPState {
  return {
    currentSection: 1,
    currentEncounter: 1,
    completedSections: [],
    completedEncounters: 0,
    attempts: BALANCE.pvpMaxAttempts,
    maxAttempts: BALANCE.pvpMaxAttempts,
    lastAttemptRegenAt: now,
    totalWins: 0,
    totalLosses: 0,
    battlesSinceAd: 0,
    autoOpenRewardCards: false,
    claimedRunIds: [],
    cycleChestsEarned: 0,
    cycleChestsOpened: 0,
    chestCooldownEndsAt: 0,
    chestAdReductionsUsed: 0,
  };
}

export function resetPvPChestCycle(pvp: PvPState, now = Date.now()): PvPState {
  return {
    ...pvp,
    attempts: pvp.maxAttempts,
    lastAttemptRegenAt: now,
    cycleChestsEarned: 0,
    cycleChestsOpened: 0,
    chestCooldownEndsAt: 0,
    chestAdReductionsUsed: 0,
  };
}

export function syncPvPChestCooldown(pvp: PvPState, now = Date.now()): PvPState {
  const endsAt = Math.max(0, Number(pvp.chestCooldownEndsAt) || 0);
  if (endsAt > 0 && now >= endsAt) {
    return resetPvPChestCycle(pvp, now);
  }
  return pvp;
}

export function getPvPChestCooldownRemainingMs(pvp: PvPState, now = Date.now()): number {
  const endsAt = Math.max(0, Number(pvp.chestCooldownEndsAt) || 0);
  if (endsAt <= now) return 0;
  return endsAt - now;
}

export function isPvPChestCooldownActive(pvp: PvPState, now = Date.now()): boolean {
  return getPvPChestCooldownRemainingMs(pvp, now) > 0;
}

export interface PvPChestStatus {
  earned: number;
  opened: number;
  available: number;
  maxChests: number;
  cooldownMs: number;
  cooldownActive: boolean;
  adReductionsUsed: number;
  maxAdReductions: number;
  adReductionsRemaining: number;
}

export function getPvPChestStatus(pvp: PvPState, now = Date.now()): PvPChestStatus {
  const synced = syncPvPChestCooldown(pvp, now);
  const maxChests = BALANCE.pvpChestCycleMax;
  const maxAdReductions = BALANCE.pvpChestMaxAdReductions;
  const earned = Math.max(0, Math.min(maxChests, Math.floor(synced.cycleChestsEarned ?? 0)));
  const opened = Math.max(0, Math.min(earned, Math.floor(synced.cycleChestsOpened ?? 0)));
  const cooldownMs = getPvPChestCooldownRemainingMs(synced, now);
  const adReductionsUsed = Math.max(0, Math.min(maxAdReductions, Math.floor(synced.chestAdReductionsUsed ?? 0)));
  return {
    earned,
    opened,
    available: Math.max(0, earned - opened),
    maxChests,
    cooldownMs,
    cooldownActive: cooldownMs > 0,
    adReductionsUsed,
    maxAdReductions,
    adReductionsRemaining: Math.max(0, maxAdReductions - adReductionsUsed),
  };
}

export function markPvPChestOpened(pvp: PvPState, now = Date.now()): PvPState {
  const synced = syncPvPChestCooldown(pvp, now);
  const maxChests = BALANCE.pvpChestCycleMax;
  const earned = Math.max(0, Math.min(maxChests, Math.floor(synced.cycleChestsEarned ?? 0)));
  const opened = Math.max(0, Math.min(earned, Math.floor(synced.cycleChestsOpened ?? 0)));
  const nextOpened = Math.min(earned, opened + 1);
  const startsCooldown = nextOpened >= maxChests;
  return {
    ...synced,
    cycleChestsEarned: earned,
    cycleChestsOpened: nextOpened,
    chestCooldownEndsAt: startsCooldown ? now + BALANCE.pvpChestCooldownMs : (synced.chestCooldownEndsAt ?? 0),
    chestAdReductionsUsed: startsCooldown ? 0 : Math.max(0, Math.floor(synced.chestAdReductionsUsed ?? 0)),
  };
}

export function reducePvPChestCooldownByAd(
  pvp: PvPState,
  now = Date.now(),
): {ok: boolean; pvp: PvPState; reducedMs: number; finished: boolean} {
  const synced = syncPvPChestCooldown(pvp, now);
  const remaining = getPvPChestCooldownRemainingMs(synced, now);
  const used = Math.max(0, Math.floor(synced.chestAdReductionsUsed ?? 0));
  if (remaining <= 0 || used >= BALANCE.pvpChestMaxAdReductions) {
    return {ok: false, pvp: synced, reducedMs: 0, finished: false};
  }
  const currentEndsAt = synced.chestCooldownEndsAt ?? now;
  const nextEndsAt = Math.max(now, currentEndsAt - BALANCE.pvpChestAdReductionMs);
  const reducedMs = currentEndsAt - nextEndsAt;
  if (nextEndsAt <= now) {
    return {ok: true, pvp: resetPvPChestCycle(synced, now), reducedMs, finished: true};
  }
  return {
    ok: true,
    pvp: {
      ...synced,
      chestCooldownEndsAt: nextEndsAt,
      chestAdReductionsUsed: used + 1,
    },
    reducedMs,
    finished: false,
  };
}

export function regeneratePvPAttempts(pvp: PvPState, now = Date.now()): PvPState {
  if (pvp.attempts >= pvp.maxAttempts) {
    return {...pvp, lastAttemptRegenAt: now};
  }
  const elapsed = Math.max(0, now - pvp.lastAttemptRegenAt);
  const gained = Math.floor(elapsed / BALANCE.pvpRegenMs);
  if (gained <= 0) return pvp;
  const nextAttempts = Math.min(pvp.maxAttempts, pvp.attempts + gained);
  const remainder = nextAttempts >= pvp.maxAttempts ? now : pvp.lastAttemptRegenAt + gained * BALANCE.pvpRegenMs;
  return {
    ...pvp,
    attempts: nextAttempts,
    lastAttemptRegenAt: remainder,
  };
}

export function getNextPvPRegenMs(pvp: PvPState, now = Date.now()): number {
  if (pvp.attempts >= pvp.maxAttempts) return 0;
  const elapsed = Math.max(0, now - pvp.lastAttemptRegenAt);
  return Math.max(0, BALANCE.pvpRegenMs - (elapsed % BALANCE.pvpRegenMs));
}

export function advancePvPOnVictory(pvp: PvPState, section: number, encounter: number): PvPState {
  const isCurrent = section === pvp.currentSection && encounter === pvp.currentEncounter;
  let nextSection = pvp.currentSection;
  let nextEncounter = pvp.currentEncounter;
  const completedSections = [...pvp.completedSections];
  let completedEncounters = pvp.completedEncounters;
  let sectionNewlyCleared = false;

  if (isCurrent) {
    completedEncounters = Math.min(BALANCE.pvpSections * BALANCE.pvpEncountersPerSection, completedEncounters + 1);
    if (encounter >= BALANCE.pvpEncountersPerSection) {
      if (!completedSections.includes(section)) {
        completedSections.push(section);
        sectionNewlyCleared = true;
      }
      if (section < BALANCE.pvpSections) {
        nextSection = section + 1;
        nextEncounter = 1;
      }
    } else {
      nextEncounter = encounter + 1;
    }
  } else if (encounter === BALANCE.pvpEncountersPerSection && !completedSections.includes(section)) {
    completedSections.push(section);
    sectionNewlyCleared = true;
  }

  const prevEarned = Math.max(0, Math.min(BALANCE.pvpChestCycleMax, Math.floor(pvp.cycleChestsEarned ?? 0)));
  const cooldownActive = (pvp.chestCooldownEndsAt ?? 0) > Date.now();
  const nextEarned = sectionNewlyCleared && !cooldownActive
    ? Math.min(BALANCE.pvpChestCycleMax, prevEarned + 1)
    : prevEarned;

  return {
    ...pvp,
    currentSection: nextSection,
    currentEncounter: nextEncounter,
    completedSections: completedSections.sort((a, b) => a - b),
    completedEncounters,
    cycleChestsEarned: nextEarned,
    cycleChestsOpened: Math.max(0, Math.min(nextEarned, Math.floor(pvp.cycleChestsOpened ?? 0))),
    totalWins: pvp.totalWins + 1,
    battlesSinceAd: pvp.battlesSinceAd + 1,
  };
}

export function canPrestigeFromPvP(pvp: PvPState): boolean {
  return pvp.completedSections.length >= BALANCE.pvpSections;
}
