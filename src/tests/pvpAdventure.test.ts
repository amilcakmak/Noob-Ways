import {describe, expect, it} from 'vitest';
import {
  PVP_ENEMIES_PER_STAGE,
  PVP_STAGE_DEFS,
  PVP_TOTAL_STAGES,
  createPvPAdventure,
  createPvPStageCombat,
} from '../progression/pvpAdventure';
import {
  PVP_CLAIMED_RUN_HISTORY,
  PVP_MAX_REWARD_CARDS,
  claimPvPAdventureRewardsOnce,
  claimPvPMilestoneChestOnce,
  generatePvPChestRewards,
} from '../progression/pvpRewardService';
import {
  advancePvPOnVictory,
  getPvPChestStatus,
  isPvPChestCooldownActive,
  reducePvPChestCooldownByAd,
  resetPvPChestCycle,
  syncPvPChestCooldown,
} from '../progression/pvpSystem';
import {BALANCE} from '../config/balance';
import {performPrestige} from '../progression/prestigeSystem';
import {createDefaultSave, migrateSave} from '../storage/saveService';

describe('PvP Special World 5-Stage Adventure', () => {
  it('defines 5 distinct biomes with 3 enemies per stage (15 total)', () => {
    expect(PVP_STAGE_DEFS.length).toBe(PVP_TOTAL_STAGES);
    expect(PVP_TOTAL_STAGES).toBe(5);

    const biomes = new Set(PVP_STAGE_DEFS.map((s) => s.biome));
    expect(biomes.size).toBe(5);

    const totalEnemies = PVP_STAGE_DEFS.reduce((sum, s) => sum + s.enemyTypes.length, 0);
    expect(totalEnemies).toBe(15);

    for (const st of PVP_STAGE_DEFS) {
      expect(st.enemyTypes.length).toBe(PVP_ENEMIES_PER_STAGE);
    }
  });

  it('spawns exactly 3 normal enemies in stages 1-4 and 1 boss + 2 helpers in stage 5', () => {
    const save = createDefaultSave(10000);

    for (let stage = 1; stage <= 4; stage++) {
      const combat = createPvPStageCombat(save, 1, 1, stage, 12345);
      const enemies = combat.units.filter((u) => !u.isHero);
      expect(enemies.length).toBe(3);
      expect(enemies.filter((u) => u.isBoss).length).toBe(0);
      expect(combat.bossEncounter).toBe(false);
    }

    const bossStage = createPvPStageCombat(save, 1, 1, 5, 12345);
    const bossEnemies = bossStage.units.filter((u) => !u.isHero);
    expect(bossEnemies.length).toBe(3);
    expect(bossEnemies.filter((u) => u.isBoss).length).toBe(1);
    expect(bossEnemies.filter((u) => !u.isBoss).length).toBe(2);
    expect(bossStage.bossEncounter).toBe(true);
  });

  it('starts isolated at stage 1 in teleport_in phase with no pre-awarded cards', () => {
    const save = createDefaultSave(20000);
    const adv = createPvPAdventure(save, 2, 1, 20000);

    expect(adv.stage).toBe(1);
    expect(adv.biome).toBe('meadow');
    expect(adv.phase).toBe('teleport_in');
    expect(adv.cards.length).toBe(0);
    expect(adv.rewardsCommitted).toBe(false);
    expect(adv.combat.mode).toBe('pvp');
    expect(adv.combat.units.filter((u) => !u.isHero).length).toBe(3);
  });

  it('generates at most 3 closed reward cards strictly from real economy currencies/equipment', () => {
    const save = createDefaultSave(30000);
    const validKinds = new Set(['pvpTokens', 'gold', 'gems', 'runeStones', 'heroShards', 'equipment']);

    for (let seed = 1; seed <= 12; seed++) {
      const cards = generatePvPChestRewards(seed, (seed % 3) + 1, seed * 77, save);
      expect(cards.length).toBeLessThanOrEqual(PVP_MAX_REWARD_CARDS);
      expect(cards.length).toBe(3);
      for (const c of cards) {
        expect(validKinds.has(c.kind)).toBe(true);
        expect(c.revealed).toBe(false);
        expect(c.amount).toBeGreaterThan(0);
        if (c.kind === 'equipment') {
          expect(c.item).toBeDefined();
        }
      }
    }
  });

  it('prevents duplicate rewards via idempotent runId claiming and caps history', () => {
    let save = createDefaultSave(40000);
    const initialTokens = save.economy.currencies.pvpTokens;
    const cards = generatePvPChestRewards(1, 1, 999, save);
    const tokenCard = cards.find((c) => c.kind === 'pvpTokens');
    expect(tokenCard).toBeDefined();

    const first = claimPvPAdventureRewardsOnce(save, 'pvp_test_run_1', 1, 1, cards, 15);
    expect(first.alreadyClaimed).toBe(false);
    expect(first.save.pvp.totalWins).toBe(1);
    expect(first.save.economy.currencies.pvpTokens).toBe(initialTokens + (tokenCard?.amount ?? 0));
    expect(first.save.quests.stats.enemiesDefeated).toBe(15);
    expect(first.save.quests.stats.bossesDefeated).toBe(1);

    // Repeating same runId MUST be a complete no-op
    const second = claimPvPAdventureRewardsOnce(first.save, 'pvp_test_run_1', 1, 1, cards, 15);
    expect(second.alreadyClaimed).toBe(true);
    expect(second.save.pvp.totalWins).toBe(1);
    expect(second.save.economy.currencies.pvpTokens).toBe(first.save.economy.currencies.pvpTokens);
    expect(second.save.quests.stats.enemiesDefeated).toBe(15);

    // History cap check
    save = second.save;
    for (let i = 0; i < 30; i++) {
      save = claimPvPAdventureRewardsOnce(save, `cap_run_${i}`, 1, 1, cards, 15).save;
    }
    expect((save.pvp.claimedRunIds ?? []).length).toBeLessThanOrEqual(PVP_CLAIMED_RUN_HISTORY);
  });

  it('persists autoOpenRewardCards preference across save migration and Prestige', () => {
    const save = createDefaultSave(50000);
    save.pvp.autoOpenRewardCards = true;
    save.pvp.claimedRunIds = ['run_alpha'];

    const migrated = migrateSave(save, 55000);
    expect(migrated.pvp.autoOpenRewardCards).toBe(true);
    expect(migrated.pvp.claimedRunIds).toContain('run_alpha');

    // Fill all 20 sections to test Prestige preservation
    migrated.pvp.completedSections = Array.from({length: 20}, (_, i) => i + 1);
    const prestiged = performPrestige(migrated, 60000);
    expect(prestiged.ok).toBe(true);
    expect(prestiged.save.pvp.autoOpenRewardCards).toBe(true);
    expect(prestiged.save.pvp.claimedRunIds).toContain('run_alpha');
  });

  it('unlocks 1 chest per cleared numbered section and starts 3h cooldown only after opening the 5th chest', () => {
    const start = 100_000;
    let save = createDefaultSave(start);

    // Clearing encounters 1 and 2 of section 1 does not unlock a chest yet
    save.pvp = advancePvPOnVictory(save.pvp, 1, 1);
    save.pvp = advancePvPOnVictory(save.pvp, 1, 2);
    expect(getPvPChestStatus(save.pvp, start).earned).toBe(0);

    // Clearing encounter 3 completes section 1 -> unlocks 1 chest
    save.pvp = advancePvPOnVictory(save.pvp, 1, 3);
    expect(getPvPChestStatus(save.pvp, start).earned).toBe(1);

    // Complete sections 2..5 to earn all 5 chests
    for (let sec = 2; sec <= 5; sec++) {
      for (let enc = 1; enc <= 3; enc++) {
        save.pvp = advancePvPOnVictory(save.pvp, sec, enc);
      }
    }
    expect(getPvPChestStatus(save.pvp, start).earned).toBe(5);
    expect(isPvPChestCooldownActive(save.pvp, start)).toBe(false);

    // Open chests 1..4: cooldown must NOT start yet
    const cards = generatePvPChestRewards(1, 3, 4242, save);
    for (let i = 0; i < 4; i++) {
      const res = claimPvPMilestoneChestOnce(save, `chest_run_${i}`, cards, start);
      expect(res.alreadyClaimed).toBe(false);
      save = res.save;
      expect(isPvPChestCooldownActive(save.pvp, start)).toBe(false);
    }
    expect(getPvPChestStatus(save.pvp, start).opened).toBe(4);

    // Idempotency check on chest claim
    const dup = claimPvPMilestoneChestOnce(save, 'chest_run_0', cards, start);
    expect(dup.alreadyClaimed).toBe(true);
    expect(getPvPChestStatus(dup.save.pvp, start).opened).toBe(4);

    // Opening 5th chest MUST start the 3h cooldown
    const fifth = claimPvPMilestoneChestOnce(save, 'chest_run_4', cards, start);
    save = fifth.save;
    const st = getPvPChestStatus(save.pvp, start);
    expect(st.opened).toBe(5);
    expect(st.cooldownActive).toBe(true);
    expect(st.cooldownMs).toBe(BALANCE.pvpChestCooldownMs);
    expect(st.adReductionsRemaining).toBe(3);

    // Watch 3 ads: each reduces by 58 min (3 * 58 = 174 min, 6 min remaining)
    for (let a = 1; a <= 3; a++) {
      const r = reducePvPChestCooldownByAd(save.pvp, start);
      expect(r.ok).toBe(true);
      expect(r.reducedMs).toBe(58 * 60 * 1000);
      expect(r.finished).toBe(false);
      save.pvp = r.pvp;
    }
    const after3 = getPvPChestStatus(save.pvp, start);
    expect(after3.adReductionsRemaining).toBe(0);
    expect(after3.cooldownMs).toBe(6 * 60 * 1000);

    // 4th ad must be rejected
    const fourthAd = reducePvPChestCooldownByAd(save.pvp, start);
    expect(fourthAd.ok).toBe(false);

    // After remaining 6 minutes pass, cycle resets automatically
    const afterExpiry = syncPvPChestCooldown(save.pvp, start + 6 * 60 * 1000);
    const expiredStatus = getPvPChestStatus(afterExpiry, start + 6 * 60 * 1000);
    expect(expiredStatus.cooldownActive).toBe(false);
    expect(expiredStatus.earned).toBe(0);
    expect(expiredStatus.opened).toBe(0);
    expect(expiredStatus.adReductionsRemaining).toBe(3);

    // Debug reset immediately clears active cooldown & cycle
    const lockedAgain = claimPvPMilestoneChestOnce(
      {...createDefaultSave(start), pvp: {...createDefaultSave(start).pvp, cycleChestsEarned: 5, cycleChestsOpened: 4}},
      'dbg_5',
      cards,
      start,
    ).save;
    expect(isPvPChestCooldownActive(lockedAgain.pvp, start)).toBe(true);
    const reset = resetPvPChestCycle(lockedAgain.pvp, start);
    expect(isPvPChestCooldownActive(reset, start)).toBe(false);
    expect(getPvPChestStatus(reset, start).earned).toBe(0);
  });

  it('migrates legacy PvP saves cleanly and preserves chest cooldown fields', () => {
    const legacy = createDefaultSave(200_000);
    legacy.pvp.completedSections = [1, 2, 3];
    delete legacy.pvp.cycleChestsEarned;
    delete legacy.pvp.cycleChestsOpened;
    delete legacy.pvp.chestCooldownEndsAt;
    delete legacy.pvp.chestAdReductionsUsed;

    const migrated = migrateSave(legacy, 200_000);
    expect(migrated.pvp.cycleChestsEarned).toBe(3);
    expect(migrated.pvp.cycleChestsOpened).toBe(0);
    expect(migrated.pvp.chestCooldownEndsAt).toBe(0);
    expect(migrated.pvp.chestAdReductionsUsed).toBe(0);
  });
});
