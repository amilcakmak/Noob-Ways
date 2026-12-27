import type {FloorFarmRecord} from '../core/types';

export const MAX_FARM_RECORDS = 60;
export type FarmSortMetric = 'gold' | 'xp' | 'kills';

export interface FarmPlannerRow {
  floor: number;
  clears: number;
  avgClearSec: number;
  clearsPerHour: number;
  goldPerHour: number;
  xpPerHour: number;
  killsPerHour: number;
  lastClearedAt: number;
}

export function sanitizeFarmStats(raw: unknown): Record<string, FloorFarmRecord> {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const valid: FloorFarmRecord[] = [];
  for (const val of Object.values(src)) {
    if (!val || typeof val !== 'object') continue;
    const r = val as Partial<FloorFarmRecord>;
    const floor = Math.floor(Number(r.floor) || 0);
    const clears = Math.floor(Number(r.clears) || 0);
    const avgClearSec = Number(r.avgClearSec);
    if (floor < 1 || floor > 1_000_000 || clears < 1 || !Number.isFinite(avgClearSec) || avgClearSec <= 0) {
      continue;
    }
    valid.push({
      floor,
      clears: Math.min(1_000_000, clears),
      avgClearSec: Number(Math.max(0.5, Math.min(600, avgClearSec)).toFixed(2)),
      avgGold: Math.max(0, Math.round(Number(r.avgGold) || 0)),
      avgXp: Math.max(0, Math.round(Number(r.avgXp) || 0)),
      avgKills: Number(Math.max(0, Math.min(50, Number(r.avgKills) || 0)).toFixed(2)),
      lastClearedAt: Math.max(0, Math.floor(Number(r.lastClearedAt) || 0)),
    });
  }
  valid.sort((a, b) => b.lastClearedAt - a.lastClearedAt || b.floor - a.floor);
  const out: Record<string, FloorFarmRecord> = {};
  for (const item of valid.slice(0, MAX_FARM_RECORDS)) {
    out[String(item.floor)] = item;
  }
  return out;
}

export function recordFloorClear(
  prev: Record<string, FloorFarmRecord> | undefined,
  sample: {
    floor: number;
    clearSec: number;
    gold: number;
    xp: number;
    kills: number;
    timestamp?: number;
  },
): Record<string, FloorFarmRecord> {
  const floor = Math.max(1, Math.floor(sample.floor));
  const key = String(floor);
  const clearSec = Math.max(0.5, Math.min(600, Number(sample.clearSec) || 1));
  const gold = Math.max(0, Math.round(sample.gold));
  const xp = Math.max(0, Math.round(sample.xp));
  const kills = Math.max(1, Math.round(sample.kills));
  const now = sample.timestamp ?? Date.now();

  const existing = prev?.[key];
  let updated: FloorFarmRecord;
  if (!existing) {
    updated = {
      floor,
      clears: 1,
      avgClearSec: Number(clearSec.toFixed(2)),
      avgGold: gold,
      avgXp: xp,
      avgKills: kills,
      lastClearedAt: now,
    };
  } else {
    // Exponential blend keeps recent power upgrades responsive while smoothing RNG drops
    const weight = existing.clears < 5 ? 1 / (existing.clears + 1) : 0.25;
    updated = {
      floor,
      clears: Math.min(1_000_000, existing.clears + 1),
      avgClearSec: Number((existing.avgClearSec * (1 - weight) + clearSec * weight).toFixed(2)),
      avgGold: Math.round(existing.avgGold * (1 - weight) + gold * weight),
      avgXp: Math.round(existing.avgXp * (1 - weight) + xp * weight),
      avgKills: Number((existing.avgKills * (1 - weight) + kills * weight).toFixed(2)),
      lastClearedAt: now,
    };
  }

  const next: Record<string, FloorFarmRecord> = {...(prev ?? {}), [key]: updated};
  const keys = Object.keys(next);
  if (keys.length <= MAX_FARM_RECORDS) return next;
  return sanitizeFarmStats(next);
}

export function getFloorHourlyRates(rec: FloorFarmRecord): FarmPlannerRow {
  const safeSec = Math.max(0.5, rec.avgClearSec);
  const clearsPerHour = 3600 / safeSec;
  return {
    floor: rec.floor,
    clears: rec.clears,
    avgClearSec: rec.avgClearSec,
    clearsPerHour: Number(clearsPerHour.toFixed(1)),
    goldPerHour: Math.round(rec.avgGold * clearsPerHour),
    xpPerHour: Math.round(rec.avgXp * clearsPerHour),
    killsPerHour: Math.round(rec.avgKills * clearsPerHour),
    lastClearedAt: rec.lastClearedAt,
  };
}

export function buildFarmPlannerSummary(
  farmStats: Record<string, FloorFarmRecord> | undefined,
  sortBy: FarmSortMetric,
): {
  rows: FarmPlannerRow[];
  bestGold: FarmPlannerRow | null;
  bestXp: FarmPlannerRow | null;
  bestKills: FarmPlannerRow | null;
} {
  const all = Object.values(sanitizeFarmStats(farmStats)).map(getFloorHourlyRates);
  if (all.length === 0) {
    return {rows: [], bestGold: null, bestXp: null, bestKills: null};
  }
  const bestGold = [...all].sort((a, b) => b.goldPerHour - a.goldPerHour || b.floor - a.floor)[0];
  const bestXp = [...all].sort((a, b) => b.xpPerHour - a.xpPerHour || b.floor - a.floor)[0];
  const bestKills = [...all].sort((a, b) => b.killsPerHour - a.killsPerHour || b.floor - a.floor)[0];

  const rows = [...all].sort((a, b) => {
    if (sortBy === 'gold') return b.goldPerHour - a.goldPerHour || b.floor - a.floor;
    if (sortBy === 'xp') return b.xpPerHour - a.xpPerHour || b.floor - a.floor;
    return b.killsPerHour - a.killsPerHour || b.floor - a.floor;
  });

  return {rows, bestGold, bestXp, bestKills};
}
