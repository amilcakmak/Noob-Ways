import type {CurrencyKey, EconomyState} from '../core/types';
import {createUid, safeNonNegInt} from '../core/utils';

const MAX_TRANSACTION_LOG = 80;

export function createInitialEconomy(): EconomyState {
  return {
    currencies: {
      gold: 420,
      gems: 160,
      runeStones: 8,
      heroShards: 10,
      pvpTokens: 20,
    },
    transactions: [],
    totalGoldEarned: 420,
  };
}

export function getBalance(econ: EconomyState, key: CurrencyKey): number {
  return safeNonNegInt(econ.currencies[key], 0);
}

export function canAfford(econ: EconomyState, key: CurrencyKey, amount: number): boolean {
  const req = safeNonNegInt(amount, 0);
  return getBalance(econ, key) >= req;
}

export function addCurrency(
  econ: EconomyState,
  key: CurrencyKey,
  amount: number,
  reason: string,
  now = Date.now(),
): EconomyState {
  const delta = safeNonNegInt(amount, 0);
  if (delta === 0) return econ;
  const nextVal = safeNonNegInt(econ.currencies[key] + delta);
  const tx = {id: createUid('tx'), currency: key, delta, reason, timestamp: now};
  return {
    currencies: {...econ.currencies, [key]: nextVal},
    transactions: [tx, ...econ.transactions].slice(0, MAX_TRANSACTION_LOG),
    totalGoldEarned: key === 'gold' ? econ.totalGoldEarned + delta : econ.totalGoldEarned,
  };
}

export function spendCurrency(
  econ: EconomyState,
  key: CurrencyKey,
  amount: number,
  reason: string,
  now = Date.now(),
): {ok: boolean; economy: EconomyState} {
  const cost = safeNonNegInt(amount, 0);
  if (cost === 0) return {ok: true, economy: econ};
  if (!canAfford(econ, key, cost)) return {ok: false, economy: econ};
  const nextVal = Math.max(0, econ.currencies[key] - cost);
  const tx = {id: createUid('tx'), currency: key, delta: -cost, reason, timestamp: now};
  return {
    ok: true,
    economy: {
      ...econ,
      currencies: {...econ.currencies, [key]: nextVal},
      transactions: [tx, ...econ.transactions].slice(0, MAX_TRANSACTION_LOG),
    },
  };
}
