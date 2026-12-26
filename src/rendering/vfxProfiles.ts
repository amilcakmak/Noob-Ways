import type {EnemyType, HeroId} from '../core/types';

export type WeaponAnimStyle =
  | 'greatsword'
  | 'warhammer'
  | 'daggers'
  | 'bow'
  | 'staff'
  | 'enemy_melee'
  | 'enemy_magic'
  | 'enemy_beast';

export type VfxPattern =
  | 'slash_single'
  | 'slash_cleave'
  | 'slash_vertical'
  | 'slash_twin_x'
  | 'slash_flurry'
  | 'slash_cross_ult'
  | 'hammer_smash'
  | 'hammer_slam'
  | 'hammer_quake'
  | 'arrow_shot'
  | 'arrow_snipe'
  | 'arrow_volley'
  | 'arrow_storm'
  | 'orb_bolt'
  | 'meteor_drop'
  | 'frost_shards'
  | 'lightning_arc'
  | 'arcane_cataclysm'
  | 'heal_pillar'
  | 'heal_sanctuary'
  | 'shield_dome'
  | 'buff_ring'
  | 'smite_lance'
  | 'judgment_pillar'
  | 'solar_nova'
  | 'soul_bolt'
  | 'soul_siphon'
  | 'wraith_wave'
  | 'necrotic_storm'
  | 'shadow_veil'
  | 'shadow_ult'
  | 'enemy_strike'
  | 'enemy_hex'
  | 'enemy_boss_aoe';

export interface SkillVfxProfile {
  id: string;
  pattern: VfxPattern;
  weaponStyle: WeaponAnimStyle;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  particleCount: number;
  ringScale: number;
  isUltimate: boolean;
  isSupport: boolean;
  isRanged: boolean;
  element: 'physical' | 'fire' | 'ice' | 'lightning' | 'holy' | 'nature' | 'poison' | 'shadow' | 'arcane' | 'soul' | 'earth';
}

export const HERO_WEAPON_STYLE: Record<HeroId, WeaponAnimStyle> = {
  demirkan: 'greatsword',
  alin: 'staff',
  kael: 'bow',
  lina: 'staff',
  boran: 'warhammer',
  veyra: 'daggers',
  aurel: 'greatsword',
  morvane: 'staff',
};

const SKILL_VFX_MAP: Record<string, SkillVfxProfile> = {
  // --- Demirkan (Warrior: Greatsword, Fire/Gold) ---
  dem_basic: {
    id: 'dem_basic', pattern: 'slash_single', weaponStyle: 'greatsword',
    primaryColor: '#f5b041', secondaryColor: '#e2e8f0', accentColor: '#ff8a5b',
    particleCount: 9, ringScale: 1.0, isUltimate: false, isSupport: false, isRanged: false, element: 'fire',
  },
  dem_cleave: {
    id: 'dem_cleave', pattern: 'slash_cleave', weaponStyle: 'greatsword',
    primaryColor: '#ff7043', secondaryColor: '#ffd54f', accentColor: '#fff3e0',
    particleCount: 12, ringScale: 1.9, isUltimate: false, isSupport: false, isRanged: false, element: 'fire',
  },
  dem_rend: {
    id: 'dem_rend', pattern: 'slash_vertical', weaponStyle: 'greatsword',
    primaryColor: '#ef5350', secondaryColor: '#ff9800', accentColor: '#ffe082',
    particleCount: 14, ringScale: 1.35, isUltimate: false, isSupport: false, isRanged: false, element: 'fire',
  },
  dem_rally: {
    id: 'dem_rally', pattern: 'buff_ring', weaponStyle: 'greatsword',
    primaryColor: '#ffd54f', secondaryColor: '#ff8a5b', accentColor: '#fff8e1',
    particleCount: 10, ringScale: 2.2, isUltimate: false, isSupport: true, isRanged: false, element: 'fire',
  },
  dem_ult: {
    id: 'dem_ult', pattern: 'slash_cross_ult', weaponStyle: 'greatsword',
    primaryColor: '#ffb300', secondaryColor: '#ff5722', accentColor: '#fff59d',
    particleCount: 22, ringScale: 2.5, isUltimate: true, isSupport: false, isRanged: false, element: 'fire',
  },

  // --- Alin (Healer: Arcane Staff, Emerald/Light) ---
  alin_basic: {
    id: 'alin_basic', pattern: 'orb_bolt', weaponStyle: 'staff',
    primaryColor: '#6ee7b7', secondaryColor: '#99f6e4', accentColor: '#fef9c3',
    particleCount: 7, ringScale: 0.9, isUltimate: false, isSupport: false, isRanged: true, element: 'holy',
  },
  alin_mend: {
    id: 'alin_mend', pattern: 'heal_pillar', weaponStyle: 'staff',
    primaryColor: '#4ade80', secondaryColor: '#a7f3d0', accentColor: '#fef08a',
    particleCount: 14, ringScale: 1.5, isUltimate: false, isSupport: true, isRanged: true, element: 'holy',
  },
  alin_ward: {
    id: 'alin_ward', pattern: 'shield_dome', weaponStyle: 'staff',
    primaryColor: '#60a5fa', secondaryColor: '#93c5fd', accentColor: '#e0f2fe',
    particleCount: 10, ringScale: 1.65, isUltimate: false, isSupport: true, isRanged: true, element: 'holy',
  },
  alin_smite: {
    id: 'alin_smite', pattern: 'smite_lance', weaponStyle: 'staff',
    primaryColor: '#93c5fd', secondaryColor: '#fde68a', accentColor: '#ffffff',
    particleCount: 14, ringScale: 1.4, isUltimate: false, isSupport: false, isRanged: true, element: 'holy',
  },
  alin_ult: {
    id: 'alin_ult', pattern: 'heal_sanctuary', weaponStyle: 'staff',
    primaryColor: '#34d399', secondaryColor: '#fde047', accentColor: '#ecfdf5',
    particleCount: 22, ringScale: 2.8, isUltimate: true, isSupport: true, isRanged: true, element: 'holy',
  },

  // --- Kael (Archer: Recurve Bow, Nature/Wind) ---
  kael_basic: {
    id: 'kael_basic', pattern: 'arrow_shot', weaponStyle: 'bow',
    primaryColor: '#a3e635', secondaryColor: '#d9f99d', accentColor: '#fef08a',
    particleCount: 7, ringScale: 0.75, isUltimate: false, isSupport: false, isRanged: true, element: 'nature',
  },
  kael_snipe: {
    id: 'kael_snipe', pattern: 'arrow_snipe', weaponStyle: 'bow',
    primaryColor: '#bef264', secondaryColor: '#fde047', accentColor: '#ffffff',
    particleCount: 13, ringScale: 1.2, isUltimate: false, isSupport: false, isRanged: true, element: 'nature',
  },
  kael_volley: {
    id: 'kael_volley', pattern: 'arrow_volley', weaponStyle: 'bow',
    primaryColor: '#84cc16', secondaryColor: '#4ade80', accentColor: '#fef08a',
    particleCount: 12, ringScale: 1.4, isUltimate: false, isSupport: false, isRanged: true, element: 'nature',
  },
  kael_focus: {
    id: 'kael_focus', pattern: 'buff_ring', weaponStyle: 'bow',
    primaryColor: '#fde047', secondaryColor: '#86efac', accentColor: '#ecfccb',
    particleCount: 10, ringScale: 1.7, isUltimate: false, isSupport: true, isRanged: false, element: 'nature',
  },
  kael_ult: {
    id: 'kael_ult', pattern: 'arrow_storm', weaponStyle: 'bow',
    primaryColor: '#4ade80', secondaryColor: '#bef264', accentColor: '#fde047',
    particleCount: 20, ringScale: 2.3, isUltimate: true, isSupport: false, isRanged: true, element: 'nature',
  },

  // --- Lina (Mage: Arcane Staff, Arcane/Fire/Frost/Lightning) ---
  lina_basic: {
    id: 'lina_basic', pattern: 'orb_bolt', weaponStyle: 'staff',
    primaryColor: '#c084fc', secondaryColor: '#e879f9', accentColor: '#f3e8ff',
    particleCount: 8, ringScale: 0.95, isUltimate: false, isSupport: false, isRanged: true, element: 'arcane',
  },
  lina_meteor: {
    id: 'lina_meteor', pattern: 'meteor_drop', weaponStyle: 'staff',
    primaryColor: '#fb7185', secondaryColor: '#f97316', accentColor: '#fef08a',
    particleCount: 16, ringScale: 1.9, isUltimate: false, isSupport: false, isRanged: true, element: 'fire',
  },
  lina_frost: {
    id: 'lina_frost', pattern: 'frost_shards', weaponStyle: 'staff',
    primaryColor: '#67e8f9', secondaryColor: '#38bdf8', accentColor: '#e0f2fe',
    particleCount: 15, ringScale: 1.75, isUltimate: false, isSupport: false, isRanged: true, element: 'ice',
  },
  lina_arc: {
    id: 'lina_arc', pattern: 'lightning_arc', weaponStyle: 'staff',
    primaryColor: '#c084fc', secondaryColor: '#38bdf8', accentColor: '#ffffff',
    particleCount: 15, ringScale: 1.35, isUltimate: false, isSupport: false, isRanged: true, element: 'lightning',
  },
  lina_ult: {
    id: 'lina_ult', pattern: 'arcane_cataclysm', weaponStyle: 'staff',
    primaryColor: '#e879f9', secondaryColor: '#fb7185', accentColor: '#67e8f9',
    particleCount: 24, ringScale: 2.9, isUltimate: true, isSupport: false, isRanged: true, element: 'lightning',
  },

  // --- Boran (Tank: Warhammer + Shield, Earth/Gold) ---
  bor_basic: {
    id: 'bor_basic', pattern: 'hammer_smash', weaponStyle: 'warhammer',
    primaryColor: '#cbd5e1', secondaryColor: '#f59e0b', accentColor: '#fef3c7',
    particleCount: 10, ringScale: 1.25, isUltimate: false, isSupport: false, isRanged: false, element: 'earth',
  },
  bor_taunt: {
    id: 'bor_taunt', pattern: 'buff_ring', weaponStyle: 'warhammer',
    primaryColor: '#f59e0b', secondaryColor: '#94a3b8', accentColor: '#fde68a',
    particleCount: 12, ringScale: 1.9, isUltimate: false, isSupport: true, isRanged: false, element: 'earth',
  },
  bor_slam: {
    id: 'bor_slam', pattern: 'hammer_slam', weaponStyle: 'warhammer',
    primaryColor: '#fbbf24', secondaryColor: '#92400e', accentColor: '#f8fafc',
    particleCount: 16, ringScale: 1.85, isUltimate: false, isSupport: false, isRanged: false, element: 'earth',
  },
  bor_wall: {
    id: 'bor_wall', pattern: 'shield_dome', weaponStyle: 'warhammer',
    primaryColor: '#94a3b8', secondaryColor: '#f59e0b', accentColor: '#e2e8f0',
    particleCount: 10, ringScale: 2.0, isUltimate: false, isSupport: true, isRanged: false, element: 'earth',
  },
  bor_ult: {
    id: 'bor_ult', pattern: 'hammer_quake', weaponStyle: 'warhammer',
    primaryColor: '#f59e0b', secondaryColor: '#d97706', accentColor: '#fef3c7',
    particleCount: 22, ringScale: 3.1, isUltimate: true, isSupport: false, isRanged: false, element: 'earth',
  },

  // --- Veyra (Assassin: Twin Daggers, Shadow/Venom-Teal) ---
  vey_basic: {
    id: 'vey_basic', pattern: 'slash_twin_x', weaponStyle: 'daggers',
    primaryColor: '#2dd4bf', secondaryColor: '#7c3aed', accentColor: '#99f6e4',
    particleCount: 9, ringScale: 0.9, isUltimate: false, isSupport: false, isRanged: false, element: 'poison',
  },
  vey_fang: {
    id: 'vey_fang', pattern: 'slash_vertical', weaponStyle: 'daggers',
    primaryColor: '#14b8a6', secondaryColor: '#4ade80', accentColor: '#a7f3d0',
    particleCount: 14, ringScale: 1.2, isUltimate: false, isSupport: false, isRanged: false, element: 'poison',
  },
  vey_flurry: {
    id: 'vey_flurry', pattern: 'slash_flurry', weaponStyle: 'daggers',
    primaryColor: '#5eead4', secondaryColor: '#a78bfa', accentColor: '#ffffff',
    particleCount: 15, ringScale: 1.25, isUltimate: false, isSupport: false, isRanged: false, element: 'shadow',
  },
  vey_veil: {
    id: 'vey_veil', pattern: 'shadow_veil', weaponStyle: 'daggers',
    primaryColor: '#a78bfa', secondaryColor: '#2dd4bf', accentColor: '#1e1b4b',
    particleCount: 12, ringScale: 1.65, isUltimate: false, isSupport: true, isRanged: false, element: 'shadow',
  },
  vey_ult: {
    id: 'vey_ult', pattern: 'shadow_ult', weaponStyle: 'daggers',
    primaryColor: '#0d9488', secondaryColor: '#a855f7', accentColor: '#5eead4',
    particleCount: 22, ringScale: 2.1, isUltimate: true, isSupport: false, isRanged: false, element: 'poison',
  },

  // --- Aurel (Paladin: Greatsword + Shield, Holy/Solar Gold) ---
  aur_basic: {
    id: 'aur_basic', pattern: 'slash_single', weaponStyle: 'greatsword',
    primaryColor: '#fde047', secondaryColor: '#fbbf24', accentColor: '#ffffff',
    particleCount: 9, ringScale: 1.05, isUltimate: false, isSupport: false, isRanged: false, element: 'holy',
  },
  aur_aegis: {
    id: 'aur_aegis', pattern: 'shield_dome', weaponStyle: 'greatsword',
    primaryColor: '#fcd34d', secondaryColor: '#fef9c3', accentColor: '#f59e0b',
    particleCount: 12, ringScale: 2.1, isUltimate: false, isSupport: true, isRanged: false, element: 'holy',
  },
  aur_grace: {
    id: 'aur_grace', pattern: 'heal_pillar', weaponStyle: 'greatsword',
    primaryColor: '#fef08a', secondaryColor: '#fbbf24', accentColor: '#ffffff',
    particleCount: 14, ringScale: 1.55, isUltimate: false, isSupport: true, isRanged: true, element: 'holy',
  },
  aur_judge: {
    id: 'aur_judge', pattern: 'judgment_pillar', weaponStyle: 'greatsword',
    primaryColor: '#f59e0b', secondaryColor: '#fde047', accentColor: '#fffbeb',
    particleCount: 16, ringScale: 1.7, isUltimate: false, isSupport: false, isRanged: true, element: 'holy',
  },
  aur_ult: {
    id: 'aur_ult', pattern: 'solar_nova', weaponStyle: 'greatsword',
    primaryColor: '#fbbf24', secondaryColor: '#fef08a', accentColor: '#ffffff',
    particleCount: 24, ringScale: 2.95, isUltimate: true, isSupport: false, isRanged: false, element: 'holy',
  },

  // --- Morvane (Necromancer: Horned Staff, Soul/Emerald) ---
  mor_basic: {
    id: 'mor_basic', pattern: 'soul_bolt', weaponStyle: 'staff',
    primaryColor: '#34d399', secondaryColor: '#065f46', accentColor: '#a7f3d0',
    particleCount: 9, ringScale: 1.0, isUltimate: false, isSupport: false, isRanged: true, element: 'soul',
  },
  mor_siphon: {
    id: 'mor_siphon', pattern: 'soul_siphon', weaponStyle: 'staff',
    primaryColor: '#10b981', secondaryColor: '#6ee7b7', accentColor: '#064e3b',
    particleCount: 14, ringScale: 1.35, isUltimate: false, isSupport: false, isRanged: true, element: 'soul',
  },
  mor_wraith: {
    id: 'mor_wraith', pattern: 'wraith_wave', weaponStyle: 'staff',
    primaryColor: '#6ee7b7', secondaryColor: '#4c1d95', accentColor: '#a7f3d0',
    particleCount: 15, ringScale: 2.0, isUltimate: false, isSupport: false, isRanged: true, element: 'soul',
  },
  mor_pact: {
    id: 'mor_pact', pattern: 'buff_ring', weaponStyle: 'staff',
    primaryColor: '#059669', secondaryColor: '#34d399', accentColor: '#a7f3d0',
    particleCount: 12, ringScale: 2.2, isUltimate: false, isSupport: true, isRanged: false, element: 'soul',
  },
  mor_ult: {
    id: 'mor_ult', pattern: 'necrotic_storm', weaponStyle: 'staff',
    primaryColor: '#2dd4bf', secondaryColor: '#10b981', accentColor: '#c084fc',
    particleCount: 24, ringScale: 2.9, isUltimate: true, isSupport: false, isRanged: true, element: 'soul',
  },
};

export function resolveSkillVfxProfile(opts: {
  skillId?: string | null;
  heroId?: HeroId | null;
  enemyType?: EnemyType | null;
  fallbackColor?: string | null;
  isBoss?: boolean;
  isUltimate?: boolean;
  actionType?: 'attack' | 'skill' | 'heal' | 'buff' | 'none';
}): SkillVfxProfile {
  if (opts.skillId && SKILL_VFX_MAP[opts.skillId]) {
    return SKILL_VFX_MAP[opts.skillId];
  }

  // Fallback for hero skills if id wasn't matched
  if (opts.heroId) {
    const basicId = `${opts.heroId.slice(0, 3)}_basic`;
    if (opts.heroId === 'alin') {
      return opts.actionType === 'heal' ? SKILL_VFX_MAP.alin_mend : SKILL_VFX_MAP.alin_basic;
    }
    if (opts.heroId === 'aurel') {
      return opts.actionType === 'heal' ? SKILL_VFX_MAP.aur_grace : SKILL_VFX_MAP.aur_basic;
    }
    if (opts.heroId === 'demirkan') return SKILL_VFX_MAP.dem_basic;
    if (opts.heroId === 'kael') return SKILL_VFX_MAP.kael_basic;
    if (opts.heroId === 'lina') return SKILL_VFX_MAP.lina_basic;
    if (opts.heroId === 'boran') return SKILL_VFX_MAP.bor_basic;
    if (opts.heroId === 'veyra') return SKILL_VFX_MAP.vey_basic;
    if (opts.heroId === 'morvane') return SKILL_VFX_MAP.mor_basic;
    if (SKILL_VFX_MAP[basicId]) return SKILL_VFX_MAP[basicId];
  }

  // Enemy fallback profiles
  const color = opts.fallbackColor ?? (opts.isBoss ? '#f59e0b' : '#ef4444');
  const isMagic = opts.enemyType === 'dark_mage' || opts.enemyType === 'slime';
  const isBeast = opts.enemyType === 'dungeon_beast';
  if (opts.isBoss && opts.actionType === 'skill') {
    return {
      id: opts.skillId ?? 'enemy_boss_aoe',
      pattern: 'enemy_boss_aoe',
      weaponStyle: isMagic ? 'enemy_magic' : 'enemy_melee',
      primaryColor: color,
      secondaryColor: '#7c3aed',
      accentColor: '#fde047',
      particleCount: 16,
      ringScale: 2.3,
      isUltimate: true,
      isSupport: false,
      isRanged: isMagic,
      element: 'shadow',
    };
  }
  if (isMagic) {
    return {
      id: opts.skillId ?? 'enemy_hex',
      pattern: 'enemy_hex',
      weaponStyle: 'enemy_magic',
      primaryColor: color,
      secondaryColor: '#9333ea',
      accentColor: '#f5d0fe',
      particleCount: 8,
      ringScale: 1.0,
      isUltimate: false,
      isSupport: false,
      isRanged: true,
      element: 'shadow',
    };
  }
  return {
    id: opts.skillId ?? 'enemy_strike',
    pattern: 'enemy_strike',
    weaponStyle: isBeast ? 'enemy_beast' : 'enemy_melee',
    primaryColor: color,
    secondaryColor: '#fca5a5',
    accentColor: '#ffffff',
    particleCount: 7,
    ringScale: 0.9,
    isUltimate: false,
    isSupport: false,
    isRanged: false,
    element: 'physical',
  };
}

export function getAllHeroSkillVfxIds(): string[] {
  return Object.keys(SKILL_VFX_MAP);
}

// --- Deterministic Victory Portal Transition Math (unit-testable) ---

export type VictoryStage = 'idle' | 'pause' | 'ignite' | 'walk' | 'warp' | 'done';

export interface VictoryTransitionSnapshot {
  stage: VictoryStage;
  progress: number; // 0..1 overall
  portalPower: number; // 0..1 glow/ring intensity
  cameraBlend: number; // 0..1 camera sweep toward exit portal
}

/**
 * Pure mapping from combat phase & phaseTimer to the visual portal sequence.
 * Total duration matches BALANCE.victoryDelayMs (3800ms at 1x speed).
 */
export function computeVictoryTransition(
  phase: 'exploring' | 'fighting' | 'victory' | 'defeat',
  phaseTimerMs: number,
  victoryDurationMs = 3800,
): VictoryTransitionSnapshot {
  if (phase !== 'victory') {
    return {stage: 'idle', progress: 0, portalPower: 0, cameraBlend: 0};
  }
  const dur = Math.max(1, victoryDurationMs);
  const elapsed = Math.max(0, Math.min(dur, dur - phaseTimerMs));
  const p = elapsed / dur;

  if (p < 0.18) {
    return {stage: 'pause', progress: p, portalPower: (p / 0.18) * 0.25, cameraBlend: (p / 0.18) * 0.2};
  }
  if (p < 0.32) {
    const t = (p - 0.18) / 0.14;
    return {stage: 'ignite', progress: p, portalPower: 0.25 + t * 0.75, cameraBlend: 0.2 + t * 0.5};
  }
  if (p < 0.74) {
    const t = (p - 0.32) / 0.42;
    return {stage: 'walk', progress: p, portalPower: 1.0, cameraBlend: 0.7 + t * 0.3};
  }
  if (p < 0.97) {
    const t = (p - 0.74) / 0.23;
    return {stage: 'warp', progress: p, portalPower: 1.0 - t * 0.22, cameraBlend: 1.0 - t * 0.22};
  }
  return {
    stage: 'done',
    progress: p,
    portalPower: Math.max(0, ((1 - p) / 0.03) * 0.78),
    cameraBlend: Math.max(0, ((1 - p) / 0.03) * 0.78),
  };
}
