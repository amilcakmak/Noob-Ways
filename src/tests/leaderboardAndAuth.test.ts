import {describe, expect, it} from 'vitest';
import {
  BOT_SEED_ANCHOR_MS,
  SEED_BOT_SPECS,
  buildLocalLeaderboardEntry,
  getSeedBotEntries,
  resolveEffectiveLeaderboardEntry,
  sortLeaderboardEntries,
} from '../cloud/leaderboardService';
import {
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  generateRandomPlayerName,
  isValidUsername,
} from '../progression/randomName';
import {createDefaultSave} from '../storage/saveService';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Random username generator & validation', () => {
  it('validates username bounds cleanly', () => {
    expect(isValidUsername('')).toBe(false);
    expect(isValidUsername(' ')).toBe(false);
    expect(isValidUsername('a')).toBe(false);
    expect(isValidUsername('Al')).toBe(true);
    expect(isValidUsername('DemirYürek99')).toBe(true);
    expect(generateRandomPlayerName(0.123).length).toBeGreaterThanOrEqual(USERNAME_MIN_LENGTH);
    expect(generateRandomPlayerName(0.987).length).toBeLessThanOrEqual(USERNAME_MAX_LENGTH);
  });

  it('produces varied valid names across different seeds', () => {
    const names = new Set(Array.from({length: 12}, (_, i) => generateRandomPlayerName((i + 1) / 13.7)));
    expect(names.size).toBeGreaterThanOrEqual(6);
    for (const n of names) {
      expect(isValidUsername(n)).toBe(true);
    }
  });
});

describe('Leaderboard bot progression & sorting', () => {
  it('advances bots deterministically every 3, 7, or 14 days without touching player docs', () => {
    const bot3 = getSeedBotEntries(BOT_SEED_ANCHOR_MS).find((b) => b.botSchedule?.cadenceDays === 3)!;
    const bot7 = getSeedBotEntries(BOT_SEED_ANCHOR_MS).find((b) => b.botSchedule?.cadenceDays === 7)!;
    const bot14 = getSeedBotEntries(BOT_SEED_ANCHOR_MS).find((b) => b.botSchedule?.cadenceDays === 14)!;

    // Before 3 days: no growth
    expect(resolveEffectiveLeaderboardEntry(bot3, BOT_SEED_ANCHOR_MS + 2 * DAY_MS).profileLevel).toBe(bot3.profileLevel);
    // After 6 days: 2 cycles on 3-day bot, 0 on 7-day and 14-day bots
    const at6d3 = resolveEffectiveLeaderboardEntry(bot3, BOT_SEED_ANCHOR_MS + 6 * DAY_MS);
    expect(at6d3.profileLevel).toBe(bot3.profileLevel + 2 * bot3.botSchedule!.levelStep);
    expect(at6d3.highestFloor).toBe(bot3.highestFloor + 2 * bot3.botSchedule!.floorStep);
    expect(at6d3.totalPower).toBeGreaterThan(bot3.totalPower);
    expect(resolveEffectiveLeaderboardEntry(bot7, BOT_SEED_ANCHOR_MS + 6 * DAY_MS).profileLevel).toBe(bot7.profileLevel);
    expect(resolveEffectiveLeaderboardEntry(bot14, BOT_SEED_ANCHOR_MS + 6 * DAY_MS).profileLevel).toBe(bot14.profileLevel);

    // After 14 days: 2 cycles on 7-day bot, 1 cycle on 14-day bot
    expect(resolveEffectiveLeaderboardEntry(bot7, BOT_SEED_ANCHOR_MS + 14 * DAY_MS).profileLevel).toBe(
      bot7.profileLevel + 2 * bot7.botSchedule!.levelStep,
    );
    expect(resolveEffectiveLeaderboardEntry(bot14, BOT_SEED_ANCHOR_MS + 14 * DAY_MS).profileLevel).toBe(
      bot14.profileLevel + bot14.botSchedule!.levelStep,
    );

    // Player entries stay unchanged
    const save = createDefaultSave();
    const player = buildLocalLeaderboardEntry(save, 'uid_abc');
    const after30d = resolveEffectiveLeaderboardEntry(player, BOT_SEED_ANCHOR_MS + 30 * DAY_MS);
    expect(after30d.profileLevel).toBe(player.profileLevel);
    expect(after30d.totalPower).toBe(player.totalPower);
  });

  it('sorts properly by highestFloor, profileLevel, and totalPower', () => {
    const entries = getSeedBotEntries(BOT_SEED_ANCHOR_MS);
    const byFloor = sortLeaderboardEntries(entries, 'highestFloor');
    const byLevel = sortLeaderboardEntries(entries, 'profileLevel');
    const byPower = sortLeaderboardEntries(entries, 'totalPower');

    expect(byFloor[0].highestFloor).toBeGreaterThanOrEqual(byFloor[byFloor.length - 1].highestFloor);
    expect(byLevel[0].profileLevel).toBeGreaterThanOrEqual(byLevel[byLevel.length - 1].profileLevel);
    expect(byPower[0].totalPower).toBeGreaterThanOrEqual(byPower[byPower.length - 1].totalPower);
  });

  it('builds strictly non-PII bounded player snapshots', () => {
    const save = createDefaultSave();
    save.profile.username = 'X'.repeat(60);
    const entry = buildLocalLeaderboardEntry(save, 'user_123');
    expect(entry.ownerId).toBe('user_123');
    expect(entry.entryType).toBe('player');
    expect(entry.displayName.length).toBeLessThanOrEqual(32);
    expect(entry.partyPreview.length).toBeGreaterThanOrEqual(1);
    expect(entry.partyPreview.length).toBeLessThanOrEqual(8);
    expect(entry.inventorySummary.equippedSlots.length).toBeLessThanOrEqual(14);
    expect('email' in entry).toBe(false);
    expect(SEED_BOT_SPECS.length).toBe(10);
  });
});
