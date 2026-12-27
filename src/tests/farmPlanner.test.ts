import {describe, expect, it} from 'vitest';
import {
  MAX_FARM_RECORDS,
  buildFarmPlannerSummary,
  getFloorHourlyRates,
  recordFloorClear,
  sanitizeFarmStats,
} from '../progression/farmPlanner';
import {createDefaultSave, migrateSave} from '../storage/saveService';

describe('Phase 4 — Floor-based Farm Planner', () => {
  it('records and blends repeated floor clears accurately', () => {
    const first = recordFloorClear(undefined, {
      floor: 12,
      clearSec: 10,
      gold: 500,
      xp: 300,
      kills: 4,
      timestamp: 1000,
    });
    expect(first['12']).toMatchObject({
      floor: 12,
      clears: 1,
      avgClearSec: 10,
      avgGold: 500,
      avgXp: 300,
      avgKills: 4,
    });

    const second = recordFloorClear(first, {
      floor: 12,
      clearSec: 6,
      gold: 700,
      xp: 500,
      kills: 4,
      timestamp: 2000,
    });
    expect(second['12'].clears).toBe(2);
    expect(second['12'].avgClearSec).toBe(8);
    expect(second['12'].avgGold).toBe(600);
    expect(second['12'].avgXp).toBe(400);
  });

  it('computes hourly Gold, XP, and Kills and sorts best floors per metric', () => {
    const stats = {
      '5': {floor: 5, clears: 3, avgClearSec: 3, avgGold: 50, avgXp: 40, avgKills: 5, lastClearedAt: 100}, // 60k g/h, 48k xp/h, 6000 k/h
      '10': {floor: 10, clears: 3, avgClearSec: 6, avgGold: 200, avgXp: 90, avgKills: 3, lastClearedAt: 200}, // 120k g/h, 54k xp/h, 1800 k/h
      '15': {floor: 15, clears: 3, avgClearSec: 10, avgGold: 250, avgXp: 300, avgKills: 3, lastClearedAt: 300}, // 90k g/h, 108k xp/h, 1080 k/h
    };

    const rate5 = getFloorHourlyRates(stats['5']);
    expect(rate5.clearsPerHour).toBe(1200);
    expect(rate5.goldPerHour).toBe(60_000);
    expect(rate5.xpPerHour).toBe(48_000);
    expect(rate5.killsPerHour).toBe(6_000);

    const byGold = buildFarmPlannerSummary(stats, 'gold');
    expect(byGold.bestGold?.floor).toBe(10);
    expect(byGold.bestXp?.floor).toBe(15);
    expect(byGold.bestKills?.floor).toBe(5);
    expect(byGold.rows.map((r) => r.floor)).toEqual([10, 15, 5]);

    const byXp = buildFarmPlannerSummary(stats, 'xp');
    expect(byXp.rows.map((r) => r.floor)).toEqual([15, 10, 5]);

    const byKills = buildFarmPlannerSummary(stats, 'kills');
    expect(byKills.rows.map((r) => r.floor)).toEqual([5, 10, 15]);
  });

  it('caps stored floor records, drops malformed entries, and migrates legacy saves', () => {
    let stats: Record<string, ReturnType<typeof recordFloorClear>[string]> = {};
    for (let f = 1; f <= MAX_FARM_RECORDS + 15; f++) {
      stats = recordFloorClear(stats, {
        floor: f,
        clearSec: 5,
        gold: f * 10,
        xp: f * 8,
        kills: 3,
        timestamp: f * 1000,
      });
    }
    expect(Object.keys(stats)).toHaveLength(MAX_FARM_RECORDS);
    expect(stats['1']).toBeUndefined();
    expect(stats[String(MAX_FARM_RECORDS + 15)]).toBeDefined();

    const cleaned = sanitizeFarmStats({
      bad: {floor: 0, clears: 5, avgClearSec: 5, avgGold: 10, avgXp: 10, avgKills: 2, lastClearedAt: 1},
      badSec: {floor: 4, clears: 2, avgClearSec: -2, avgGold: 10, avgXp: 10, avgKills: 2, lastClearedAt: 2},
      good: {floor: 8, clears: 3, avgClearSec: 4.567, avgGold: 120.4, avgXp: 90.6, avgKills: 3, lastClearedAt: 3},
    });
    expect(Object.keys(cleaned)).toEqual(['8']);
    expect(cleaned['8']).toMatchObject({avgClearSec: 4.57, avgGold: 120, avgXp: 91});

    const legacy = createDefaultSave(5000);
    delete (legacy as {farmStats?: unknown}).farmStats;
    const migrated = migrateSave(legacy);
    expect(migrated.farmStats).toEqual({});
  });
});
