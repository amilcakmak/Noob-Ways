import {QUEST_DEFINITIONS} from '../config/quests';
import type {GameSaveData, QuestDefinition, QuestState} from '../core/types';
import {getDayKey} from '../core/utils';

export function createInitialQuestState(now = Date.now()): QuestState {
  return {
    claimedIds: [],
    dailyDayKey: getDayKey(now),
    dailyCounters: {},
    stats: {
      enemiesDefeated: 0,
      bossesDefeated: 0,
      equipmentUpgrades: 0,
      skillsUpgraded: 0,
      itemsCombined: 0,
      itemsFurnaced: 0,
    },
  };
}

export function normalizeDailyQuests(quests: QuestState, now = Date.now()): QuestState {
  const today = getDayKey(now);
  if (quests.dailyDayKey === today) return quests;
  const dailyIds = new Set(QUEST_DEFINITIONS.filter((q) => q.category === 'daily').map((q) => q.id));
  return {
    ...quests,
    dailyDayKey: today,
    dailyCounters: {},
    claimedIds: quests.claimedIds.filter((id) => !dailyIds.has(id)),
  };
}

export function getQuestProgress(q: QuestDefinition, save: GameSaveData): number {
  if (q.category === 'daily') {
    return save.quests.dailyCounters[q.metric] ?? 0;
  }
  switch (q.metric) {
    case 'enemies_defeated':
      return save.quests.stats.enemiesDefeated;
    case 'bosses_defeated':
      return save.quests.stats.bossesDefeated;
    case 'highest_floor':
      return save.dungeon.highestFloor;
    case 'gold_earned':
      return save.economy.totalGoldEarned;
    case 'hero_level_max':
      return Math.max(...Object.values(save.heroes).map((h) => (h.unlocked ? h.level : 0)), 1);
    case 'upgrades_done':
      return save.quests.stats.equipmentUpgrades;
    case 'skills_upgraded':
      return save.quests.stats.skillsUpgraded;
    case 'pvp_wins':
      return save.pvp.totalWins;
    case 'prestige_level':
      return save.prestige.level;
    case 'heroes_unlocked':
      return Object.values(save.heroes).filter((h) => h.unlocked).length;
    default:
      return 0;
  }
}

export function getClaimableQuestCount(save: GameSaveData): number {
  return QUEST_DEFINITIONS.filter(
    (q) => !save.quests.claimedIds.includes(q.id) && getQuestProgress(q, save) >= q.target,
  ).length;
}
