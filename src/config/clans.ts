export interface ClanShopItem {
  id: string;
  nameKey: string;
  costGold: number;
  costPvpTokens: number;
  reward: {
    gems?: number;
    runeStones?: number;
    heroShards?: number;
    heroBoxes?: number;
  };
  dailyLimit: number;
}

export const SIMULATED_CLANS = [
  {
    id: 'clan_obsidian',
    name: 'Obsidian Spire',
    description: 'Ancient crypt explorers seeking relic crowns.',
    level: 4,
    opponent: 'Quartz Vanguard',
    members: [
      {id: 'sim_1', name: 'Eren (Sim)', power: 1420, contribution: 380},
      {id: 'sim_2', name: 'Selin (Sim)', power: 1180, contribution: 295},
      {id: 'sim_3', name: 'Tarik (Sim)', power: 1650, contribution: 410},
    ],
  },
  {
    id: 'clan_quartz',
    name: 'Quartz Sanctum',
    description: 'Steadfast defenders forged in weathered stone.',
    level: 3,
    opponent: 'Ashen Legion',
    members: [
      {id: 'sim_4', name: 'Mina (Sim)', power: 980, contribution: 220},
      {id: 'sim_5', name: 'Kaan (Sim)', power: 1210, contribution: 310},
      {id: 'sim_6', name: 'Deniz (Sim)', power: 890, contribution: 185},
    ],
  },
  {
    id: 'clan_gilded',
    name: 'Gilded Dawn',
    description: 'Rising guild focused on daily clan boss hunts.',
    level: 2,
    opponent: 'Night Crypt',
    members: [
      {id: 'sim_7', name: 'Leyla (Sim)', power: 760, contribution: 150},
      {id: 'sim_8', name: 'Omer (Sim)', power: 840, contribution: 175},
    ],
  },
];

export const CLAN_SHOP_ITEMS: ClanShopItem[] = [
  {id: 'cs_runes', nameKey: 'shop_runes', costGold: 500, costPvpTokens: 15, reward: {runeStones: 8}, dailyLimit: 5},
  {id: 'cs_shards', nameKey: 'shop_shards', costGold: 800, costPvpTokens: 25, reward: {heroShards: 12}, dailyLimit: 3},
  {id: 'cs_gems', nameKey: 'shop_gems', costGold: 1200, costPvpTokens: 40, reward: {gems: 60}, dailyLimit: 2},
  {id: 'cs_box', nameKey: 'shop_box', costGold: 0, costPvpTokens: 85, reward: {heroBoxes: 1}, dailyLimit: 1},
];
