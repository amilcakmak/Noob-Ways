import {pvpSectionPowerFloor} from '../config/balance';
import {getPvPEncounterMeta} from '../config/pvp';
import {SeededRng} from '../core/rng';
import type {GameSaveData, PvPRewardCard, Rarity} from '../core/types';
import {addCurrency} from '../economy/economy';
import {generateEquipment} from '../equipment/equipmentSystem';
import {
  addItemsWithOverflowAndAutoSell,
  enqueuePendingLoot,
} from '../inventory/inventorySystem';
import {advancePvPOnVictory, markPvPChestOpened} from './pvpSystem';

export const PVP_MAX_REWARD_CARDS = 3;
export const PVP_CLAIMED_RUN_HISTORY = 25;

/**
 * Generates up to 3 balanced, deterministic PvP victory reward cards
 * strictly from real existing game currencies and equipment.
 */
export function generatePvPChestRewards(
  section: number,
  encounter: number,
  seed: number,
  save: GameSaveData,
): PvPRewardCard[] {
  const rng = new SeededRng((seed ^ 0x51f4c7a9) >>> 0);
  const meta = getPvPEncounterMeta(section, encounter);
  const powerFloor = Math.max(1, pvpSectionPowerFloor(section, encounter));

  // Slight economy scaling for completing the full 5-stage adventure
  const tokensAmt = Math.max(meta.rewardTokens, Math.round(meta.rewardTokens * 1.15));
  const goldAmt = Math.max(meta.rewardGold, Math.round(meta.rewardGold * 1.2));
  const gemsAmt = Math.max(meta.rewardGems, Math.round(meta.rewardGems * 1.15));
  const runesAmt = Math.max(2, Math.floor(2 + section * 0.45));
  const shardsAmt = Math.max(2, Math.floor(2 + section * 0.35 + (encounter === 3 ? 2 : 0)));

  const tokenRarity: Rarity = section >= 14 ? 'legendary' : section >= 8 ? 'epic' : 'rare';

  // Card 1: Guaranteed PvP Tokens (core competitive currency)
  const card1: PvPRewardCard = {
    id: `pvp_card_1_${seed}`,
    kind: 'pvpTokens',
    amount: tokensAmt,
    rarity: tokenRarity,
    labelKey: 'res_pvp_tokens',
    revealed: false,
  };

  // Card 2: Weighted Gold, Gems, or Rune Stones bundle
  const r2 = rng.next();
  let card2: PvPRewardCard;
  if (r2 < 0.45) {
    card2 = {
      id: `pvp_card_2_${seed}`,
      kind: 'gold',
      amount: goldAmt,
      rarity: section >= 12 ? 'epic' : section >= 5 ? 'rare' : 'uncommon',
      labelKey: 'res_gold',
      revealed: false,
    };
  } else if (r2 < 0.78) {
    card2 = {
      id: `pvp_card_2_${seed}`,
      kind: 'gems',
      amount: gemsAmt,
      rarity: encounter === 3 ? 'legendary' : section >= 10 ? 'epic' : 'rare',
      labelKey: 'res_gems',
      revealed: false,
    };
  } else {
    card2 = {
      id: `pvp_card_2_${seed}`,
      kind: 'runeStones',
      amount: runesAmt,
      rarity: section >= 12 ? 'epic' : 'rare',
      labelKey: 'res_rune_stones',
      revealed: false,
    };
  }

  // Card 3: Real Equipment drop, Hero Shards, or bonus Gems (never duplicates Card 2 currency)
  const r3 = rng.next();
  let card3: PvPRewardCard;
  if (r3 < 0.48) {
    const item = generateEquipment(rng, powerFloor);
    card3 = {
      id: `pvp_card_3_${seed}`,
      kind: 'equipment',
      amount: 1,
      rarity: item.rarity,
      labelKey: 'pvp_reward_equipment',
      item,
      revealed: false,
    };
  } else if (r3 < 0.82 || card2.kind === 'gems') {
    card3 = {
      id: `pvp_card_3_${seed}`,
      kind: 'heroShards',
      amount: shardsAmt,
      rarity: section >= 15 ? 'legendary' : section >= 7 ? 'epic' : 'rare',
      labelKey: 'res_hero_shards',
      revealed: false,
    };
  } else {
    card3 = {
      id: `pvp_card_3_${seed}`,
      kind: 'gems',
      amount: Math.max(8, Math.round(gemsAmt * 0.85)),
      rarity: section >= 10 ? 'epic' : 'rare',
      labelKey: 'res_gems',
      revealed: false,
    };
  }

  // Honor save's prestige gold bonus gently if gold card was rolled
  if (card2.kind === 'gold' && save.prestige.level > 0) {
    card2.amount = Math.round(card2.amount * (1 + save.prestige.level * 0.1));
  }

  return [card1, card2, card3].slice(0, PVP_MAX_REWARD_CARDS);
}

export interface PvPClaimResult {
  save: GameSaveData;
  alreadyClaimed: boolean;
  autoSoldGold: number;
}

/**
 * Atomically and idempotently commits all 3 pre-generated PvP adventure rewards
 * exactly ONCE per runId. Reloads, double-taps, or auto-open cannot duplicate rewards.
 */
export function claimPvPAdventureRewardsOnce(
  save: GameSaveData,
  runId: string,
  section: number,
  encounter: number,
  cards: PvPRewardCard[],
  enemiesDefeated = 15,
  opts?: {routeToLootDeck?: boolean},
): PvPClaimResult {
  const existingIds = save.pvp.claimedRunIds ?? [];
  if (existingIds.includes(runId)) {
    return {save, alreadyClaimed: true, autoSoldGold: 0};
  }

  const nextPvpBase = advancePvPOnVictory(save.pvp, section, encounter);
  const nextPvp = {
    ...nextPvpBase,
    autoOpenRewardCards: Boolean(save.pvp.autoOpenRewardCards),
    claimedRunIds: [...existingIds, runId].slice(-PVP_CLAIMED_RUN_HISTORY),
  };

  let econ = save.economy;
  let inv = save.inventory;
  let autoSoldGold = 0;

  for (const card of cards.slice(0, PVP_MAX_REWARD_CARDS)) {
    if (card.kind === 'pvpTokens' && card.amount > 0) {
      econ = addCurrency(econ, 'pvpTokens', card.amount, `pvp_run_${runId}`);
    } else if (card.kind === 'gold' && card.amount > 0) {
      econ = addCurrency(econ, 'gold', card.amount, `pvp_run_${runId}`);
    } else if (card.kind === 'gems' && card.amount > 0) {
      econ = addCurrency(econ, 'gems', card.amount, `pvp_run_${runId}`);
    } else if (card.kind === 'runeStones' && card.amount > 0) {
      econ = addCurrency(econ, 'runeStones', card.amount, `pvp_run_${runId}`);
    } else if (card.kind === 'heroShards' && card.amount > 0) {
      econ = addCurrency(econ, 'heroShards', card.amount, `pvp_run_${runId}`);
    } else if (card.kind === 'equipment' && card.item) {
      if (opts?.routeToLootDeck) {
        inv = enqueuePendingLoot(inv, [card.item], 'pvp').inventory;
      } else {
        const lootRes = addItemsWithOverflowAndAutoSell(inv, save.heroes, [card.item]);
        inv = lootRes.inventory;
        if (lootRes.autoSoldGold > 0) {
          autoSoldGold += lootRes.autoSoldGold;
          econ = addCurrency(econ, 'gold', lootRes.autoSoldGold, `pvp_autosell_${runId}`);
        }
      }
    }
  }

  const dailyCounters = {...save.quests.dailyCounters};
  dailyCounters.pvp_wins = (dailyCounters.pvp_wins ?? 0) + 1;
  dailyCounters.enemies_defeated = (dailyCounters.enemies_defeated ?? 0) + enemiesDefeated;

  const updated: GameSaveData = {
    ...save,
    economy: econ,
    inventory: inv,
    pvp: nextPvp,
    quests: {
      ...save.quests,
      dailyCounters,
      stats: {
        ...save.quests.stats,
        enemiesDefeated: save.quests.stats.enemiesDefeated + enemiesDefeated,
        bossesDefeated: save.quests.stats.bossesDefeated + 1,
      },
    },
  };

  return {save: updated, alreadyClaimed: false, autoSoldGold};
}

/**
 * Atomically and idempotently claims a bottom-bar PvP milestone chest reward
 * without advancing section progress. Opening the 5th chest starts the 3h cooldown.
 */
export function claimPvPMilestoneChestOnce(
  save: GameSaveData,
  runId: string,
  cards: PvPRewardCard[],
  now = Date.now(),
  opts?: {routeToLootDeck?: boolean},
): PvPClaimResult {
  const existingIds = save.pvp.claimedRunIds ?? [];
  if (existingIds.includes(runId)) {
    return {save, alreadyClaimed: true, autoSoldGold: 0};
  }

  const nextPvpBase = markPvPChestOpened(save.pvp, now);
  const nextPvp = {
    ...nextPvpBase,
    autoOpenRewardCards: Boolean(save.pvp.autoOpenRewardCards),
    claimedRunIds: [...existingIds, runId].slice(-PVP_CLAIMED_RUN_HISTORY),
  };

  let econ = save.economy;
  let inv = save.inventory;
  let autoSoldGold = 0;

  for (const card of cards.slice(0, PVP_MAX_REWARD_CARDS)) {
    if (card.kind === 'pvpTokens' && card.amount > 0) {
      econ = addCurrency(econ, 'pvpTokens', card.amount, `pvp_chest_${runId}`);
    } else if (card.kind === 'gold' && card.amount > 0) {
      econ = addCurrency(econ, 'gold', card.amount, `pvp_chest_${runId}`);
    } else if (card.kind === 'gems' && card.amount > 0) {
      econ = addCurrency(econ, 'gems', card.amount, `pvp_chest_${runId}`);
    } else if (card.kind === 'runeStones' && card.amount > 0) {
      econ = addCurrency(econ, 'runeStones', card.amount, `pvp_chest_${runId}`);
    } else if (card.kind === 'heroShards' && card.amount > 0) {
      econ = addCurrency(econ, 'heroShards', card.amount, `pvp_chest_${runId}`);
    } else if (card.kind === 'equipment' && card.item) {
      if (opts?.routeToLootDeck) {
        inv = enqueuePendingLoot(inv, [card.item], 'pvp', now).inventory;
      } else {
        const lootRes = addItemsWithOverflowAndAutoSell(inv, save.heroes, [card.item]);
        inv = lootRes.inventory;
        if (lootRes.autoSoldGold > 0) {
          autoSoldGold += lootRes.autoSoldGold;
          econ = addCurrency(econ, 'gold', lootRes.autoSoldGold, `pvp_chest_autosell_${runId}`);
        }
      }
    }
  }

  return {
    save: {
      ...save,
      economy: econ,
      inventory: inv,
      pvp: nextPvp,
    },
    alreadyClaimed: false,
    autoSoldGold,
  };
}
