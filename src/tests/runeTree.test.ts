import {describe, expect, it} from 'vitest';
import {createCombatState, resolveCombatRewards} from '../combat/combatEngine';
import {RUNE_TREE_NODES, RUNE_TREE_RESET_REFUND_RATE, runeTreeNodeCost} from '../config/runeTree';
import {computeHeroStats} from '../heroes/heroSystem';
import {calculateOfflineRewards} from '../progression/offlineSystem';
import {performPrestige} from '../progression/prestigeSystem';
import {
  canUpgradeRuneTreeNode,
  getAccountRuneTreeBonuses,
  getRuneTreeResetRefund,
  sanitizeRuneTree,
} from '../progression/runeTreeSystem';
import {createDefaultSave, migrateSave} from '../storage/saveService';

describe('Phase 2 — Account-Wide Passive Rune Tree', () => {
  it('enforces prerequisites, costs, and max levels cleanly', () => {
    const locked = canUpgradeRuneTreeNode({}, 999, 'iron_bastion');
    expect(locked.ok).toBe(false);
    expect(locked.reason).toBe('locked');

    const tooPoor = canUpgradeRuneTreeNode({}, 2, 'might_aura');
    expect(tooPoor.ok).toBe(false);
    expect(tooPoor.reason).toBe('cost');

    const ok = canUpgradeRuneTreeNode({might_aura: 2}, 999, 'iron_bastion');
    expect(ok.ok).toBe(true);
    expect(ok.currentLevel).toBe(0);

    const mightNode = RUNE_TREE_NODES.find((n) => n.id === 'might_aura')!;
    const maxed = canUpgradeRuneTreeNode({might_aura: mightNode.maxLevel}, 999, 'might_aura');
    expect(maxed.ok).toBe(false);
    expect(maxed.reason).toBe('maxed');
  });

  it('applies Rune Tree combat bonuses directly to hero stats', () => {
    const baseSave = createDefaultSave(2000);
    const baseStats = computeHeroStats(baseSave.heroes.demirkan, baseSave).stats;

    const buffedSave = {
      ...baseSave,
      runeTree: {
        might_aura: 5, // +20% ATK
        iron_bastion: 4, // +20% DEF, +20% HP
        precision_sigil: 2, // +3% crit, +12% critDmg
        swift_march: 3, // +6 SPD
      },
    };
    const buffedStats = computeHeroStats(buffedSave.heroes.demirkan, buffedSave).stats;

    expect(buffedStats.patk).toBeGreaterThan(baseStats.patk);
    expect(buffedStats.matk).toBeGreaterThan(baseStats.matk);
    expect(buffedStats.def).toBeGreaterThan(baseStats.def);
    expect(buffedStats.maxHp).toBeGreaterThan(baseStats.maxHp);
    expect(buffedStats.critChance).toBeCloseTo(baseStats.critChance + 0.03, 3);
    expect(buffedStats.critDmg).toBeCloseTo(baseStats.critDmg + 0.12, 3);
    expect(buffedStats.spd).toBe(baseStats.spd + 6);
  });

  it('boosts combat rewards and offline rewards with wealth, growth, and offline nodes', () => {
    const baseSave = createDefaultSave(3000);
    baseSave.dungeon.lastSuccessFloor = 10;

    const buffedSave = {
      ...baseSave,
      runeTree: {
        gold_find: 10, // +60% gold
        rune_sense: 10, // +60% rune stones
        xp_gain: 10, // +60% xp
        offline_harvest: 5, // +40% offline yield
      },
    };

    const baseOffline = calculateOfflineRewards(baseSave, 5_000_000, 3600)!;
    const buffedOffline = calculateOfflineRewards(buffedSave, 5_000_000, 3600)!;
    expect(buffedOffline.gold).toBeGreaterThan(baseOffline.gold * 2);
    expect(buffedOffline.xp).toBeGreaterThan(baseOffline.xp * 2);
    expect(buffedOffline.runeStones).toBe(0);
    expect(buffedOffline.heroShards).toBe(0);
    expect(buffedOffline.items).toHaveLength(0);

    const combat = createCombatState(baseSave, 'dungeon', {floor: 10, seed: 4242});
    combat.bossEncounter = true;
    const baseCombatRewards = resolveCombatRewards(combat, baseSave);
    const buffedCombatRewards = resolveCombatRewards(combat, buffedSave);
    expect(buffedCombatRewards.gold).toBeGreaterThan(baseCombatRewards.gold);
    expect(buffedCombatRewards.xp).toBeGreaterThan(baseCombatRewards.xp);
    expect(buffedCombatRewards.runeStones).toBeGreaterThan(baseCombatRewards.runeStones);
  });

  it('calculates 85% Rune Stone refund accurately on reset', () => {
    const mightNode = RUNE_TREE_NODES.find((n) => n.id === 'might_aura')!;
    const goldNode = RUNE_TREE_NODES.find((n) => n.id === 'gold_find')!;
    const expectedSpent =
      runeTreeNodeCost(mightNode, 0) +
      runeTreeNodeCost(mightNode, 1) +
      runeTreeNodeCost(goldNode, 0);

    const refund = getRuneTreeResetRefund({might_aura: 2, gold_find: 1});
    expect(refund.ranks).toBe(3);
    expect(refund.totalSpent).toBe(expectedSpent);
    expect(refund.refundStones).toBe(Math.floor(expectedSpent * RUNE_TREE_RESET_REFUND_RATE));
  });

  it('sanitizes malformed data, migrates legacy saves, and preserves Rune Tree after Prestige', () => {
    const legacy = createDefaultSave(4000);
    delete (legacy as {runeTree?: Record<string, number>}).runeTree;
    const migrated = migrateSave(legacy);
    expect(migrated.runeTree).toEqual({});

    const cleaned = sanitizeRuneTree({
      might_aura: 999,
      gold_find: -3,
      xp_gain: 2.9,
      fake_node: 10,
    });
    expect(cleaned).toEqual({might_aura: 15, xp_gain: 2});

    const bonuses = getAccountRuneTreeBonuses({runeTree: {cube_affinity: 5}});
    expect(bonuses.cubeXpPct).toBeCloseTo(0.4, 3);

    const readyForPrestige = createDefaultSave(5000);
    readyForPrestige.runeTree = {might_aura: 4, gold_find: 3};
    readyForPrestige.pvp.completedSections = Array.from({length: 20}, (_, i) => i + 1);
    const prestiged = performPrestige(readyForPrestige, 6000);
    expect(prestiged.ok).toBe(true);
    expect(prestiged.save.runeTree).toEqual({might_aura: 4, gold_find: 3});
  });
});
