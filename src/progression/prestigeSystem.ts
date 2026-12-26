import {BALANCE, prestigeBonusPercent} from '../config/balance';
import type {GameSaveData, PrestigeState} from '../core/types';
import {createInitialPvPState, canPrestigeFromPvP} from './pvpSystem';

export function createInitialPrestigeState(): PrestigeState {
  return {
    level: 0,
    totalResets: 0,
    history: [],
  };
}

export function getPrestigeSpeedOptions(prestigeLevel: number): (1 | 2 | 3 | 4)[] {
  if (prestigeLevel >= 2) return [1, 2, 3, 4];
  if (prestigeLevel >= 1) return [1, 2, 3];
  return [1, 2];
}

export function performPrestige(save: GameSaveData, now = Date.now()): {ok: boolean; save: GameSaveData} {
  if (!canPrestigeFromPvP(save.pvp)) {
    return {ok: false, save};
  }
  const nextLevel = save.prestige.level + 1;
  const bonusPct = prestigeBonusPercent(nextLevel);
  return {
    ok: true,
    save: {
      ...save,
      pvp: {
        ...createInitialPvPState(now),
        autoOpenRewardCards: Boolean(save.pvp.autoOpenRewardCards),
        claimedRunIds: (save.pvp.claimedRunIds ?? []).slice(-25),
      },
      prestige: {
        level: nextLevel,
        totalResets: save.prestige.totalResets + 1,
        history: [{level: nextLevel, timestamp: now, bonusPct}, ...save.prestige.history].slice(0, 20),
      },
      economy: {
        ...save.economy,
        currencies: {
          ...save.economy.currencies,
          gems: save.economy.currencies.gems + 250 + nextLevel * 50,
          heroShards: save.economy.currencies.heroShards + 20,
        },
      },
    },
  };
}

export function getPrestigeModifiers(prestigeLevel: number) {
  return {
    attackBonus: Math.max(0, prestigeLevel) * BALANCE.prestigeAttackBonusPerLevel,
    goldBonus: Math.max(0, prestigeLevel) * BALANCE.prestigeGoldBonusPerLevel,
  };
}
