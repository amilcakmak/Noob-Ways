import {SIMULATED_CLANS} from '../config/clans';
import type {ClanState} from '../core/types';
import {getDayKey} from '../core/utils';

export function createInitialClanState(): ClanState {
  const starter = SIMULATED_CLANS[0];
  return {
    inClan: false,
    id: null,
    name: starter.name,
    description: starter.description,
    level: starter.level,
    xp: 0,
    xpToNext: 400,
    donationsToday: 0,
    lastDonationDay: getDayKey(),
    bossHp: 5000,
    bossMaxHp: 5000,
    bossLevel: 1,
    bossAttemptsToday: 0,
    warScore: 0,
    enemyWarScore: 120,
    warOpponentName: starter.opponent,
    warWins: 0,
    members: [],
    shopPurchases: {},
  };
}

export function joinSimulatedClan(clanId: string, playerName: string, playerPower: number): ClanState {
  const found = SIMULATED_CLANS.find((c) => c.id === clanId) ?? SIMULATED_CLANS[0];
  return {
    inClan: true,
    id: found.id,
    name: found.name,
    description: found.description,
    level: found.level,
    xp: 80,
    xpToNext: found.level * 250,
    donationsToday: 0,
    lastDonationDay: getDayKey(),
    bossHp: 4500 * found.level,
    bossMaxHp: 4500 * found.level,
    bossLevel: found.level,
    bossAttemptsToday: 0,
    warScore: 40,
    enemyWarScore: 110 + found.level * 20,
    warOpponentName: found.opponent,
    warWins: 0,
    members: [
      {id: 'player', name: playerName, power: playerPower, contribution: 50, isPlayer: true},
      ...found.members,
    ],
    shopPurchases: {},
  };
}

export function createCustomClan(name: string, description: string, playerName: string, playerPower: number): ClanState {
  return {
    inClan: true,
    id: `custom_${Date.now().toString(36)}`,
    name: name.trim().slice(0, 28) || 'Noobs Vanguard',
    description: description.trim().slice(0, 90) || 'Forged in the endless dungeon.',
    level: 1,
    xp: 0,
    xpToNext: 250,
    donationsToday: 0,
    lastDonationDay: getDayKey(),
    bossHp: 4500,
    bossMaxHp: 4500,
    bossLevel: 1,
    bossAttemptsToday: 0,
    warScore: 0,
    enemyWarScore: 100,
    warOpponentName: 'Ashen Legion',
    warWins: 0,
    members: [
      {id: 'player', name: playerName, power: playerPower, contribution: 0, isPlayer: true},
      {id: 'sim_recruit', name: 'Ayla (Sim)', power: Math.max(400, Math.round(playerPower * 0.85)), contribution: 20},
    ],
    shopPurchases: {},
  };
}

export function addClanXp(clan: ClanState, amount: number): ClanState {
  let xp = clan.xp + amount;
  let level = clan.level;
  let xpToNext = clan.xpToNext;
  while (xp >= xpToNext) {
    xp -= xpToNext;
    level += 1;
    xpToNext = Math.floor(level * 280);
  }
  return {...clan, xp, level, xpToNext};
}

export function normalizeClanDaily(clan: ClanState, now = Date.now()): ClanState {
  const today = getDayKey(now);
  if (clan.lastDonationDay === today) return clan;
  return {
    ...clan,
    lastDonationDay: today,
    donationsToday: 0,
    bossAttemptsToday: 0,
    shopPurchases: {},
  };
}
