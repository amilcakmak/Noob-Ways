import type {EnemyDefinition, EnemyType} from '../core/types';

export const ENEMY_DEFINITIONS: Record<EnemyType, EnemyDefinition> = {
  goblin: {
    type: 'goblin', nameKey: 'enemy_goblin', role: 'skirmisher',
    primary: '#4b7b3e', accent: '#9e6b3b',
    baseHp: 92, basePatk: 14, baseMatk: 4, baseDef: 6, baseSpd: 21,
    goldMult: 0.9, xpMult: 0.9, scale: 0.78,
  },
  skeleton: {
    type: 'skeleton', nameKey: 'enemy_skeleton', role: 'skirmisher',
    primary: '#dad5c8', accent: '#4b4554',
    baseHp: 88, basePatk: 16, baseMatk: 6, baseDef: 7, baseSpd: 22,
    goldMult: 1.0, xpMult: 1.0, scale: 0.92,
  },
  orc: {
    type: 'orc', nameKey: 'enemy_orc', role: 'brute',
    primary: '#3f6236', accent: '#6d3b2d',
    baseHp: 145, basePatk: 21, baseMatk: 4, baseDef: 11, baseSpd: 15,
    goldMult: 1.25, xpMult: 1.2, scale: 1.15,
  },
  slime: {
    type: 'slime', nameKey: 'enemy_slime', role: 'tank',
    primary: '#39b89a', accent: '#8ff5dc',
    baseHp: 125, basePatk: 11, baseMatk: 12, baseDef: 10, baseSpd: 14,
    goldMult: 0.95, xpMult: 1.0, scale: 0.88,
  },
  dark_mage: {
    type: 'dark_mage', nameKey: 'enemy_dark_mage', role: 'caster',
    primary: '#4a235a', accent: '#c084fc',
    baseHp: 96, basePatk: 6, baseMatk: 22, baseDef: 7, baseSpd: 20,
    goldMult: 1.2, xpMult: 1.25, scale: 0.96,
  },
  undead_warrior: {
    type: 'undead_warrior', nameKey: 'enemy_undead_warrior', role: 'tank',
    primary: '#374151', accent: '#60a5fa',
    baseHp: 162, basePatk: 20, baseMatk: 8, baseDef: 14, baseSpd: 17,
    goldMult: 1.3, xpMult: 1.3, scale: 1.06,
  },
  dungeon_beast: {
    type: 'dungeon_beast', nameKey: 'enemy_dungeon_beast', role: 'brute',
    primary: '#5a3228', accent: '#ef4444',
    baseHp: 150, basePatk: 24, baseMatk: 6, baseDef: 9, baseSpd: 23,
    goldMult: 1.35, xpMult: 1.3, scale: 1.12,
  },
  elite: {
    type: 'elite', nameKey: 'enemy_elite', role: 'elite',
    primary: '#261433', accent: '#e5b84b',
    baseHp: 225, basePatk: 28, baseMatk: 20, baseDef: 16, baseSpd: 24,
    goldMult: 2.0, xpMult: 2.1, scale: 1.22,
  },
};

export const ENEMY_TYPES: EnemyType[] = [
  'goblin',
  'skeleton',
  'orc',
  'slime',
  'dark_mage',
  'undead_warrior',
  'dungeon_beast',
  'elite',
];

export const BOSS_TITLES = [
  'Obsidian Warden',
  'Crypt Sovereign',
  'Gilded Behemoth',
  'Amethyst Archon',
  'Hollow Executioner',
  'Quartz Leviathan',
  'Ashen Warlord',
  'Astral Dreadlord',
];

export const MAJOR_BOSS_TITLES = [
  'Emperor of the Shattered Vault',
  'Ancient Titan of Noobs-Ways',
  'Eternal Crown of the Abyss',
];
