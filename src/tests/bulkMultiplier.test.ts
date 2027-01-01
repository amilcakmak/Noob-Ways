import {describe, expect, it} from 'vitest';
import {BALANCE, heroGoldRequired, heroXpRequired} from '../config/balance';
import {petUpgradeCost} from '../config/pets';
import {
  QUICK_OPEN_BOX_COUNTS,
  computeBoxBuyBatch,
  computeBoxOpenCount,
  computeHeroLevelUpBatch,
  computePetUpgradeBatch,
  formatBulkMultiplier,
  nextBulkMultiplier,
  sanitizeBulkMultiplier,
} from '../core/bulk';
import {createDefaultSave, migrateSave} from '../storage/saveService';

describe('bulkMultiplier helpers', () => {
  it('cycles through 1 -> 5 -> 10 -> 100 -> max -> 1', () => {
    expect(nextBulkMultiplier(1)).toBe(5);
    expect(nextBulkMultiplier(5)).toBe(10);
    expect(nextBulkMultiplier(10)).toBe(100);
    expect(nextBulkMultiplier(100)).toBe('max');
    expect(nextBulkMultiplier('max')).toBe(1);
  });

  it('sanitizes invalid multiplier values to 1', () => {
    expect(sanitizeBulkMultiplier(5)).toBe(5);
    expect(sanitizeBulkMultiplier(10)).toBe(10);
    expect(sanitizeBulkMultiplier(100)).toBe(100);
    expect(sanitizeBulkMultiplier('max')).toBe('max');
    expect(sanitizeBulkMultiplier(3)).toBe(1);
    expect(sanitizeBulkMultiplier(null)).toBe(1);
    expect(sanitizeBulkMultiplier('invalid')).toBe(1);
  });

  it('formats labels in Turkish and English', () => {
    expect(formatBulkMultiplier(1, 'tr')).toBe('1x');
    expect(formatBulkMultiplier(100, 'en')).toBe('100x');
    expect(formatBulkMultiplier('max', 'tr')).toBe('Tümü');
    expect(formatBulkMultiplier('max', 'en')).toBe('Max');
  });

  it('exposes exact quick-open box counts 5, 10, 15, 20', () => {
    expect([...QUICK_OPEN_BOX_COUNTS]).toEqual([5, 10, 15, 20]);
  });
});

describe('computeHeroLevelUpBatch', () => {
  it('upgrades full requested count when gold and XP suffice', () => {
    const save = createDefaultSave();
    const hero = {...save.heroes.demirkan, unlocked: true, level: 1, xp: 1_000_000};
    const expectedGold = [1, 2, 3, 4, 5].reduce((acc, lvl) => acc + heroGoldRequired(lvl), 0);
    const expectedXp = [1, 2, 3, 4, 5].reduce((acc, lvl) => acc + heroXpRequired(lvl), 0);

    const batch = computeHeroLevelUpBatch(hero, expectedGold + 50, 5);
    expect(batch.count).toBe(5);
    expect(batch.nextLevel).toBe(6);
    expect(batch.totalGold).toBe(expectedGold);
    expect(batch.xpSpent).toBe(expectedXp);
    expect(batch.nextXp).toBe(hero.xp - expectedXp);
  });

  it('performs partial upgrade when gold is only enough for some levels', () => {
    const save = createDefaultSave();
    const hero = {...save.heroes.demirkan, unlocked: true, level: 1, xp: 1_000_000};
    const goldForThree = [1, 2, 3].reduce((acc, lvl) => acc + heroGoldRequired(lvl), 0);

    const batch = computeHeroLevelUpBatch(hero, goldForThree, 10);
    expect(batch.count).toBe(3);
    expect(batch.nextLevel).toBe(4);
    expect(batch.totalGold).toBe(goldForThree);
  });

  it('returns count 0 when hero is locked or resources are insufficient', () => {
    const save = createDefaultSave();
    const locked = {...save.heroes.demirkan, unlocked: false, level: 1, xp: 100_000};
    expect(computeHeroLevelUpBatch(locked, 100_000, 'max').count).toBe(0);

    const poor = {...save.heroes.demirkan, unlocked: true, level: 1, xp: 0};
    expect(computeHeroLevelUpBatch(poor, 100_000, 10).count).toBe(0);
  });

  it('stops at maxHeroLevel when multiplier is max', () => {
    const save = createDefaultSave();
    const hero = {
      ...save.heroes.demirkan,
      unlocked: true,
      level: BALANCE.maxHeroLevel - 2,
      xp: Number.MAX_SAFE_INTEGER,
    };
    const batch = computeHeroLevelUpBatch(hero, Number.MAX_SAFE_INTEGER, 'max');
    expect(batch.count).toBe(2);
    expect(batch.nextLevel).toBe(BALANCE.maxHeroLevel);
  });
});

describe('computeBoxBuyBatch and computeBoxOpenCount', () => {
  it('computes partial and max box purchases accurately', () => {
    const unit = BALANCE.heroBoxGemCost;
    const partial = computeBoxBuyBatch(unit * 3 + Math.floor(unit / 2), 10);
    expect(partial.count).toBe(3);
    expect(partial.totalGems).toBe(unit * 3);

    const maxBuy = computeBoxBuyBatch(unit * 12, 'max');
    expect(maxBuy.count).toBe(12);
    expect(maxBuy.totalGems).toBe(unit * 12);
  });

  it('computes partial and max box opens accurately', () => {
    expect(computeBoxOpenCount(4, 10)).toBe(4);
    expect(computeBoxOpenCount(18, 5)).toBe(5);
    expect(computeBoxOpenCount(18, 'max')).toBe(18);
    expect(computeBoxOpenCount(0, 'max')).toBe(0);
  });
});

describe('computePetUpgradeBatch', () => {
  it('upgrades full and partial counts for pets', () => {
    const baseCost = 100;
    const cost1to3 =
      petUpgradeCost(baseCost, 1) +
      petUpgradeCost(baseCost, 2) +
      petUpgradeCost(baseCost, 3);
    const full = computePetUpgradeBatch(baseCost, 1, cost1to3 + 10, 5);
    expect(full.count).toBe(3);
    expect(full.nextLevel).toBe(4);
    expect(full.totalGold).toBe(cost1to3);

    const single = computePetUpgradeBatch(baseCost, 1, petUpgradeCost(baseCost, 1), 'max');
    expect(single.count).toBe(1);
    expect(single.nextLevel).toBe(2);
  });
});

describe('save migration for bulkMultiplier', () => {
  it('defaults missing or invalid bulkMultiplier to 1 and preserves valid values', () => {
    const raw = createDefaultSave();
    const withoutField = {...raw, settings: {...raw.settings}};
    delete withoutField.settings.bulkMultiplier;
    expect(migrateSave(withoutField).settings.bulkMultiplier).toBe(1);

    const invalidField = {...raw, settings: {...raw.settings, bulkMultiplier: 99 as never}};
    expect(migrateSave(invalidField).settings.bulkMultiplier).toBe(1);

    const validField = {...raw, settings: {...raw.settings, bulkMultiplier: 'max' as const}};
    expect(migrateSave(validField).settings.bulkMultiplier).toBe('max');
  });
});
