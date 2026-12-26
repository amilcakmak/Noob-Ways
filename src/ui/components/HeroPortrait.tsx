import React, {useState} from 'react';
import {HERO_DEFINITIONS} from '../../config/heroes';
import type {HeroId} from '../../core/types';
import demirkanArt from '../../assets/images/hero_demirkan_aaa_1798217761579.jpg';
import alinArt from '../../assets/images/hero_alin_aaa_1798219724656.jpg';
import kaelArt from '../../assets/images/hero_kael_aaa_1798219726237.jpg';
import linaArt from '../../assets/images/hero_lina_aaa_1798219726707.jpg';
import boranArt from '../../assets/images/hero_boran_aaa_1798219727623.jpg';
import veyraArt from '../../assets/images/hero_veyra_aaa_1798219729072.jpg';
import aurelArt from '../../assets/images/hero_aurel_aaa_1798217761979.jpg';
import morvaneArt from '../../assets/images/hero_morvane_aaa_1798219728958.jpg';

const AAA_HERO_PORTRAITS: Record<HeroId, string> = {
  demirkan: demirkanArt,
  alin: alinArt,
  kael: kaelArt,
  lina: linaArt,
  boran: boranArt,
  veyra: veyraArt,
  aurel: aurelArt,
  morvane: morvaneArt,
};

interface Props {
  heroId: HeroId;
  size?: number;
  className?: string;
}

/**
 * Displays ultra-detailed anime-fantasy hero artwork for upgraded vertical-slice heroes,
 * with graceful fallback to procedural inline SVG portraits reflecting each hero's exact palette.
 */
export const HeroPortrait: React.FC<Props> = ({heroId, size = 48, className = ''}) => {
  const def = HERO_DEFINITIONS[heroId];
  const p = def.palette;
  const artSrc = AAA_HERO_PORTRAITS[heroId];
  const [imgFailed, setImgFailed] = useState(false);

  if (artSrc && !imgFailed) {
    return (
      <div
        className={`relative shrink-0 rounded-lg overflow-hidden ${className}`}
        style={{
          width: size,
          height: size,
          border: `1.5px solid ${p.accent}b8`,
          backgroundColor: p.secondary,
        }}
      >
        <img
          src={artSrc}
          alt={def.name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-top"
        />
      </div>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`shrink-0 rounded-lg ${className}`}
      aria-label={def.name}
    >
      <defs>
        <linearGradient id={`bg_${heroId}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={p.secondary} />
          <stop offset="100%" stopColor={p.primary} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="12" fill={`url(#bg_${heroId})`} />
      <rect x="2" y="2" width="60" height="60" rx="10" fill="none" stroke={p.accent} strokeWidth="2" opacity="0.7" />
      {/* Shoulders */}
      <path d="M12 60 C14 42 50 42 52 60 Z" fill={p.primary} stroke={p.accent} strokeWidth="1.5" />
      {/* Pauldrons */}
      <circle cx="17" cy="46" r="6" fill={p.accent} opacity="0.9" />
      <circle cx="47" cy="46" r="6" fill={p.accent} opacity="0.9" />
      {/* Head */}
      <rect x="21" y="20" width="22" height="22" rx="6" fill={p.skin} />
      {/* Eyes */}
      <rect x="25" y="29" width="4" height="3" rx="1" fill={p.glow} />
      <rect x="35" y="29" width="4" height="3" rx="1" fill={p.glow} />
      {/* Class headgear */}
      {heroId === 'demirkan' && (
        <>
          <path d="M19 24 L22 14 L42 14 L45 24 Z" fill={p.secondary} />
          <polygon points="32,6 37,16 27,16" fill={p.accent} />
        </>
      )}
      {heroId === 'alin' && (
        <ellipse cx="32" cy="14" rx="12" ry="3.5" fill="none" stroke={p.accent} strokeWidth="2.5" />
      )}
      {heroId === 'kael' && (
        <path d="M17 27 Q32 8 47 27 L44 21 Q32 16 20 21 Z" fill={p.primary} stroke={p.accent} strokeWidth="1" />
      )}
      {heroId === 'lina' && (
        <>
          <ellipse cx="32" cy="21" rx="19" ry="4" fill={p.accent} />
          <polygon points="32,5 44,21 20,21" fill={p.primary} stroke={p.accent} strokeWidth="1" />
        </>
      )}
      {heroId === 'boran' && (
        <>
          <rect x="19" y="14" width="26" height="10" rx="3" fill={p.secondary} stroke={p.accent} strokeWidth="1.5" />
          <line x1="32" y1="14" x2="32" y2="30" stroke={p.accent} strokeWidth="2.5" />
        </>
      )}
      {heroId === 'veyra' && (
        <path d="M18 33 L46 33 L44 41 L20 41 Z" fill={p.secondary} opacity="0.88" />
      )}
      {heroId === 'aurel' && (
        <>
          <ellipse cx="32" cy="13" rx="13" ry="4" fill="none" stroke={p.accent} strokeWidth="2.5" />
          <polygon points="32,6 35,13 29,13" fill={p.glow} />
        </>
      )}
      {heroId === 'morvane' && (
        <>
          <polygon points="21,22 14,9 26,18" fill={p.accent} />
          <polygon points="43,22 50,9 38,18" fill={p.accent} />
        </>
      )}
    </svg>
  );
};
