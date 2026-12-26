import type {Rarity, ThemeId} from '../core/types';

export interface SceneThemePalette {
  background: number;
  fog: number;
  stoneBase: number;
  stoneAlt: number;
  wallColor: number;
  pillarColor: number;
  trimGold: number;
  crystalColor: number;
  crystalEmissive: number;
  torchColor: number;
  hemiSky: number;
  hemiGround: number;
  keyLight: number;
  rimLight: number;
  dustColor: number;
}

export const SCENE_THEMES: Record<ThemeId, SceneThemePalette> = {
  royal: {
    background: 0x160d28,
    fog: 0x160d28,
    stoneBase: 0x3b2c52,
    stoneAlt: 0x2f2144,
    wallColor: 0x2a1d3e,
    pillarColor: 0x45355e,
    trimGold: 0xd4af37,
    crystalColor: 0xb26bff,
    crystalEmissive: 0x7c3aed,
    torchColor: 0xffa64d,
    hemiSky: 0x9b87d4,
    hemiGround: 0x2c1b36,
    keyLight: 0xffe4b8,
    rimLight: 0xa46cff,
    dustColor: 0xe6c76a,
  },
  quartz: {
    background: 0xdcd4c4,
    fog: 0xdcd4c4,
    stoneBase: 0xece6d8,
    stoneAlt: 0xd8cebc,
    wallColor: 0xcfc4b0,
    pillarColor: 0xf4efe4,
    trimGold: 0xa6771c,
    crystalColor: 0x7b5cbf,
    crystalEmissive: 0x5c3d99,
    torchColor: 0xe59038,
    hemiSky: 0xfff8ec,
    hemiGround: 0x9a8d76,
    keyLight: 0xfff0d4,
    rimLight: 0x7d65b5,
    dustColor: 0xa6771c,
  },
};

export const RARITY_COLORS: Record<Rarity, string> = {
  common: '#9ca3af',
  uncommon: '#4ade80',
  rare: '#60a5fa',
  epic: '#c084fc',
  legendary: '#f59e0b',
  mythic: '#fb7185',
  divine: '#fde047',
  relic: '#2dd4bf',
};

export function applyThemeToDocument(theme: ThemeId): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove('theme-royal', 'theme-quartz');
  root.classList.add(theme === 'quartz' ? 'theme-quartz' : 'theme-royal');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'quartz' ? '#f2ede3' : '#120b20');
  }
}
