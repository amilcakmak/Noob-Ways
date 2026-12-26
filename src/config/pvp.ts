import {BALANCE} from './balance';

export interface PvPEncounterMeta {
  section: number;
  encounter: number;
  index: number; // 0..59
  name: string;
  rewardTokens: number;
  rewardGold: number;
  rewardGems: number;
}

const SECTION_THEMES = [
  'Bronze Courtyard',
  'Iron Cloister',
  'Amber Bastion',
  'Slate Gallery',
  'Ruby Vault',
  'Jade Spire',
  'Cobalt Keep',
  'Obsidian Gate',
  'Quartz Hall',
  'Silver Citadel',
  'Amethyst Crypt',
  'Onyx Sanctum',
  'Gilded Nave',
  'Emerald Throne',
  'Sapphire Bridge',
  'Crimson Abyss',
  'Astral Spire',
  'Mythic Vault',
  'Divine Forum',
  'Crown of Eternity',
];

export function getPvPSectionName(section: number): string {
  return SECTION_THEMES[Math.max(0, Math.min(SECTION_THEMES.length - 1, section - 1))];
}

export function getPvPEncounterMeta(section: number, encounter: number): PvPEncounterMeta {
  const s = Math.max(1, Math.min(BALANCE.pvpSections, section));
  const e = Math.max(1, Math.min(BALANCE.pvpEncountersPerSection, encounter));
  const index = (s - 1) * BALANCE.pvpEncountersPerSection + (e - 1);
  return {
    section: s,
    encounter: e,
    index,
    name: `${getPvPSectionName(s)} ${s}-${e}`,
    rewardTokens: 8 + s * 2 + (e === 3 ? 6 : 0),
    rewardGold: Math.floor((140 + s * 85) * (e === 3 ? 1.5 : 1)),
    rewardGems: e === 3 ? 25 + Math.floor(s * 1.5) : 5,
  };
}
