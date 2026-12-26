import type {EquipSlot, Rarity, RelicEffect, StatBlock} from '../core/types';

export const EQUIP_SLOTS: EquipSlot[] = [
  'weapon',
  'helmet',
  'chest',
  'gloves',
  'boots',
  'ring',
  'necklace',
];

export const SLOT_PRIMARY_STATS: Record<EquipSlot, (keyof Omit<StatBlock, 'hp'>)[]> = {
  weapon: ['patk', 'matk'],
  helmet: ['maxHp', 'def'],
  chest: ['maxHp', 'def'],
  gloves: ['patk', 'critChance'],
  boots: ['spd', 'dodgeChance'],
  ring: ['critDmg', 'matk'],
  necklace: ['healPower', 'effectRes'],
};

export const SLOT_PREFIXES: Record<Rarity, string[]> = {
  common: ['Worn', 'Iron', 'Sturdy'],
  uncommon: ['Tempered', 'Runed', 'Keen'],
  rare: ['Sapphire', 'Vanguard', 'Arcane'],
  epic: ['Amethyst', 'Obsidian', 'Royal'],
  legendary: ['Solar', 'Aureate', 'Dragonforged'],
  mythic: ['Voidbound', 'Celestial', 'Immortal'],
  divine: ['Empyrean', 'Archon', 'Sovereign'],
  relic: ['Ancient Relic', 'Primordial', 'Genesis'],
};

export const SLOT_NOUNS: Record<EquipSlot, string[]> = {
  weapon: ['Blade', 'Greatsword', 'Staff', 'Halberd', 'Scepter'],
  helmet: ['Helm', 'Crown', 'Circlet', 'Visor'],
  chest: ['Cuirass', 'Mantle', 'Plate', 'Robe'],
  gloves: ['Gauntlets', 'Bracers', 'Grips', 'Vambraces'],
  boots: ['Greaves', 'Striders', 'Sabatons', 'Treads'],
  ring: ['Signet', 'Band', 'Loop', 'Seal'],
  necklace: ['Amulet', 'Pendant', 'Talisman', 'Medallion'],
};

export const RELIC_POOL: RelicEffect[] = [
  {id: 'extra_attack', value: 0.25, labelKey: 'relic_extra_attack'},
  {id: 'crit_heal', value: 0.08, labelKey: 'relic_crit_heal'},
  {id: 'boss_slayer', value: 0.25, labelKey: 'relic_boss_slayer'},
  {id: 'kill_shield', value: 0.14, labelKey: 'relic_kill_shield'},
  {id: 'poison_extend', value: 2, labelKey: 'relic_poison_extend'},
  {id: 'first_strike', value: 0.3, labelKey: 'relic_first_strike'},
];

export const LOOT_RARITY_WEIGHTS_BASE: Record<Rarity, number> = {
  common: 44,
  uncommon: 28,
  rare: 16,
  epic: 7.5,
  legendary: 3.1,
  mythic: 1.0,
  divine: 0.3,
  relic: 0.1,
};

export const HERO_BOX_RARITY_WEIGHTS: Record<Rarity, number> = {
  common: 0,
  uncommon: 0,
  rare: 42,
  epic: 36,
  legendary: 17,
  mythic: 5,
  divine: 0,
  relic: 0,
};

export const AFFIX_POOL: {
  stat: keyof Omit<StatBlock, 'hp'>;
  base: number;
  perLevel: number;
  isPct?: boolean;
}[] = [
  {stat: 'patk', base: 3, perLevel: 1.3},
  {stat: 'matk', base: 3, perLevel: 1.3},
  {stat: 'maxHp', base: 24, perLevel: 10.5},
  {stat: 'def', base: 2, perLevel: 0.85},
  {stat: 'spd', base: 1, perLevel: 0.12},
  {stat: 'critChance', base: 0.015, perLevel: 0.0012, isPct: true},
  {stat: 'critDmg', base: 0.04, perLevel: 0.003, isPct: true},
  {stat: 'dodgeChance', base: 0.012, perLevel: 0.0008, isPct: true},
  {stat: 'blockChance', base: 0.014, perLevel: 0.0009, isPct: true},
  {stat: 'healPower', base: 0.04, perLevel: 0.003, isPct: true},
  {stat: 'effectRes', base: 0.02, perLevel: 0.001, isPct: true},
];
