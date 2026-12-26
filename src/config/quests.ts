import type {QuestDefinition} from '../core/types';

export const QUEST_DEFINITIONS: QuestDefinition[] = [
  // Main Quests
  {id: 'm_kills_10', category: 'main', nameKey: 'q_m_kills_10', descKey: 'q_d_kills_10', metric: 'enemies_defeated', target: 10, rewards: {gold: 250, gems: 30}},
  {id: 'm_floor_5', category: 'main', nameKey: 'q_m_floor_5', descKey: 'q_d_floor_5', metric: 'highest_floor', target: 5, rewards: {gold: 500, heroBoxes: 1}},
  {id: 'm_boss_1', category: 'main', nameKey: 'q_m_boss_1', descKey: 'q_d_boss_1', metric: 'bosses_defeated', target: 1, rewards: {gold: 900, gems: 80, runeStones: 8}},
  {id: 'm_floor_25', category: 'main', nameKey: 'q_m_floor_25', descKey: 'q_d_floor_25', metric: 'highest_floor', target: 25, rewards: {gold: 3500, gems: 150, heroBoxes: 1}},
  {id: 'm_upgrade_10', category: 'main', nameKey: 'q_m_up_10', descKey: 'q_d_up_10', metric: 'upgrades_done', target: 10, rewards: {gold: 1600, runeStones: 12}},

  // Daily Quests
  {id: 'd_kills_20', category: 'daily', nameKey: 'q_d_kills', descKey: 'q_dd_kills', metric: 'enemies_defeated', target: 20, rewards: {gold: 400, gems: 25}},
  {id: 'd_upgrade_3', category: 'daily', nameKey: 'q_d_up', descKey: 'q_dd_up', metric: 'upgrades_done', target: 3, rewards: {gold: 350, runeStones: 5}},
  {id: 'd_skill_2', category: 'daily', nameKey: 'q_d_skill', descKey: 'q_dd_skill', metric: 'skills_upgraded', target: 2, rewards: {gold: 450, gems: 20}},
  {id: 'd_pvp_3', category: 'daily', nameKey: 'q_d_pvp', descKey: 'q_dd_pvp', metric: 'pvp_wins', target: 3, rewards: {pvpTokens: 30, gems: 30}},

  // Achievements
  {id: 'a_gold_10k', category: 'achievement', nameKey: 'q_a_gold', descKey: 'q_da_gold', metric: 'gold_earned', target: 10_000, rewards: {gems: 100}},
  {id: 'a_heroes_4', category: 'achievement', nameKey: 'q_a_heroes', descKey: 'q_da_heroes', metric: 'heroes_unlocked', target: 4, rewards: {gems: 140, heroBoxes: 1}},
  {id: 'a_lvl_50', category: 'achievement', nameKey: 'q_a_lvl', descKey: 'q_da_lvl', metric: 'hero_level_max', target: 50, rewards: {gems: 180, shards: 25}},
  {id: 'a_floor_100', category: 'achievement', nameKey: 'q_a_f100', descKey: 'q_da_f100', metric: 'highest_floor', target: 100, rewards: {gems: 400, heroBoxes: 2}},
  {id: 'a_prestige_1', category: 'achievement', nameKey: 'q_a_pres', descKey: 'q_da_pres', metric: 'prestige_level', target: 1, rewards: {gems: 500, shards: 40}},

  // Event Quests
  {id: 'e_boss_5', category: 'event', nameKey: 'q_e_boss', descKey: 'q_de_boss', metric: 'bosses_defeated', target: 5, rewards: {heroBoxes: 1, gems: 160}},
  {id: 'e_pvp_10', category: 'event', nameKey: 'q_e_pvp', descKey: 'q_de_pvp', metric: 'pvp_wins', target: 10, rewards: {pvpTokens: 120, runeStones: 20}},
];
