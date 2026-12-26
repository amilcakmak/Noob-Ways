import React, {useState} from 'react';
import {HERO_DEFINITIONS} from '../../config/heroes';
import type {HeroId, PetDefinition} from '../../core/types';
import demirkanArt from '../../assets/images/hero_demirkan_aaa_1798217761579.jpg';
import alinArt from '../../assets/images/hero_alin_aaa_1798219724656.jpg';
import kaelArt from '../../assets/images/hero_kael_aaa_1798219726237.jpg';
import linaArt from '../../assets/images/hero_lina_aaa_1798219726707.jpg';
import boranArt from '../../assets/images/hero_boran_aaa_1798219727623.jpg';
import veyraArt from '../../assets/images/hero_veyra_aaa_1798219729072.jpg';
import aurelArt from '../../assets/images/hero_aurel_aaa_1798217761979.jpg';
import morvaneArt from '../../assets/images/hero_morvane_aaa_1798219728958.jpg';

const AAA_HERO_SHOWCASE: Record<HeroId, string> = {
  demirkan: demirkanArt,
  alin: alinArt,
  kael: kaelArt,
  lina: linaArt,
  boran: boranArt,
  veyra: veyraArt,
  aurel: aurelArt,
  morvane: morvaneArt,
};

interface ShowcaseProps {
  heroId: HeroId;
  unlocked: boolean;
  stars: number;
  size?: number;
}

/**
 * Large stylized centerpiece hero showcase featuring anime-fantasy illustrated artwork
 * for upgraded vertical-slice heroes, with graceful SVG fallback for remaining roster.
 */
export const HeroShowcase: React.FC<ShowcaseProps> = ({
  heroId,
  unlocked,
  stars,
  size = 168,
}) => {
  const def = HERO_DEFINITIONS[heroId];
  const p = def.palette;
  const artSrc = AAA_HERO_SHOWCASE[heroId];
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className="relative flex items-center justify-center select-none"
      style={{width: size, height: size}}
    >
      {/* Class aura ring */}
      <div
        className="absolute inset-2 rounded-full nw-aura-pulse"
        style={{
          background: `radial-gradient(circle, ${p.glow}38 0%, ${p.primary}22 45%, transparent 72%)`,
          border: `1px solid ${p.accent}44`,
        }}
      />
      <div
        className="absolute inset-6 rounded-full"
        style={{
          border: `1px dashed ${p.accent}40`,
        }}
      />

      {artSrc && !imgFailed ? (
        <div
          className={`relative z-10 overflow-hidden rounded-2xl nw-hero-idle ${unlocked ? '' : 'grayscale opacity-50'}`}
          style={{
            width: Math.round(size * 0.72),
            height: Math.round(size * 0.9),
            border: `2px solid ${p.accent}cc`,
            boxShadow: `0 12px 28px rgba(10,6,20,0.6), 0 0 22px ${p.glow}33`,
            backgroundColor: '#120b20',
          }}
        >
          <img
            src={artSrc}
            alt={def.name}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-top"
          />
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(18,11,32,0) 58%, rgba(18,11,32,0.58) 100%)',
            }}
          />
          {unlocked && stars >= 3 && (
            <>
              <span
                className="pointer-events-none absolute top-2 left-2 w-2 h-2 rounded-full"
                style={{backgroundColor: p.glow, boxShadow: `0 0 8px ${p.glow}`}}
              />
              <span
                className="pointer-events-none absolute bottom-3 right-2 w-2 h-2 rounded-full"
                style={{backgroundColor: p.accent, boxShadow: `0 0 8px ${p.accent}`}}
              />
            </>
          )}
        </div>
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 180 180"
          className={`relative z-10 nw-hero-idle ${unlocked ? '' : 'grayscale opacity-50'}`}
          aria-label={def.name}
        >
        <defs>
          <radialGradient id={`aura_${heroId}`} cx="50%" cy="48%" r="48%">
            <stop offset="0%" stopColor={p.glow} stopOpacity="0.45" />
            <stop offset="65%" stopColor={p.primary} stopOpacity="0.16" />
            <stop offset="100%" stopColor={p.primary} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`cape_${heroId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.secondary} />
            <stop offset="100%" stopColor="#120b20" />
          </linearGradient>
          <linearGradient id={`armor_${heroId}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={p.primary} />
            <stop offset="100%" stopColor={p.secondary} />
          </linearGradient>
          <linearGradient id={`blade_${heroId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.glow} />
            <stop offset="100%" stopColor={p.weapon} />
          </linearGradient>
        </defs>

        {/* Ground pedestal shadow */}
        <ellipse cx="90" cy="158" rx="44" ry="9" fill="rgba(0,0,0,0.45)" />
        <ellipse cx="90" cy="158" rx="34" ry="5" fill={p.accent} opacity="0.18" />

        {/* Back aura glow */}
        <circle cx="90" cy="92" r="70" fill={`url(#aura_${heroId})`} />

        {/* Cape / Cloak */}
        <path
          d="M58 84 L40 152 L90 144 L140 152 L122 84 Z"
          fill={`url(#cape_${heroId})`}
          stroke={p.accent}
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />

        {/* Hero-specific Weapon behind/beside body */}
        {heroId === 'demirkan' && (
          <g transform="rotate(14 134 95)">
            <rect x="131" y="24" width="12" height="86" rx="4" fill={`url(#blade_${heroId})`} stroke={p.accent} strokeWidth="2" />
            <rect x="121" y="106" width="32" height="7" rx="3" fill={p.accent} />
            <rect x="134" y="113" width="6" height="22" rx="2" fill={p.secondary} />
          </g>
        )}
        {heroId === 'alin' && (
          <g>
            <rect x="131" y="38" width="5" height="114" rx="2.5" fill={p.accent} />
            <circle cx="133.5" cy="34" r="11" fill={p.glow} opacity="0.9" stroke={p.accent} strokeWidth="2" />
            <circle cx="133.5" cy="34" r="5" fill="#fffdf7" />
          </g>
        )}
        {heroId === 'kael' && (
          <g>
            <path d="M126 30 Q156 90 126 146" fill="none" stroke={p.weapon} strokeWidth="5" strokeLinecap="round" />
            <line x1="126" y1="32" x2="126" y2="144" stroke="#f6f1ff" strokeWidth="1.5" opacity="0.7" />
            <line x1="112" y1="88" x2="148" y2="88" stroke={p.glow} strokeWidth="2.5" />
            <polygon points="154,88 144,83 144,93" fill={p.glow} />
          </g>
        )}
        {heroId === 'lina' && (
          <g>
            <rect x="132" y="34" width="5" height="116" rx="2.5" fill={p.weapon} />
            <polygon points="134.5,14 146,32 134.5,48 123,32" fill={p.glow} stroke={p.accent} strokeWidth="1.5" />
          </g>
        )}
        {heroId === 'boran' && (
          <g>
            <path
              d="M36 74 L68 74 L68 126 L52 142 L36 126 Z"
              fill={p.secondary}
              stroke={p.accent}
              strokeWidth="2.5"
            />
            <polygon points="52,86 60,104 52,122 44,104" fill={p.accent} opacity="0.85" />
            <rect x="130" y="54" width="6" height="84" rx="2" fill={p.weapon} />
            <rect x="120" y="42" width="26" height="16" rx="3" fill={p.accent} />
          </g>
        )}
        {heroId === 'veyra' && (
          <g>
            <polygon points="132,54 146,118 128,108" fill={`url(#blade_${heroId})`} stroke={p.accent} strokeWidth="1.5" />
            <polygon points="48,54 34,118 52,108" fill={`url(#blade_${heroId})`} stroke={p.accent} strokeWidth="1.5" />
          </g>
        )}
        {heroId === 'aurel' && (
          <g>
            <rect x="131" y="30" width="9" height="90" rx="3" fill={`url(#blade_${heroId})`} stroke={p.accent} strokeWidth="2" />
            <rect x="119" y="112" width="33" height="8" rx="3" fill={p.accent} />
            <polygon points="135.5,18 143,32 128,32" fill={p.glow} />
          </g>
        )}
        {heroId === 'morvane' && (
          <g>
            <rect x="132" y="28" width="5" height="122" rx="2" fill={p.weapon} />
            <path d="M135 28 Q160 36 154 64 Q138 46 122 48" fill={p.glow} stroke={p.accent} strokeWidth="1.5" />
          </g>
        )}

        {/* Legs / Boots */}
        <rect x="68" y="128" width="17" height="28" rx="6" fill={p.secondary} stroke={p.accent} strokeWidth="1.2" />
        <rect x="95" y="128" width="17" height="28" rx="6" fill={p.secondary} stroke={p.accent} strokeWidth="1.2" />
        <rect x="65" y="146" width="21" height="11" rx="4" fill="#1e172a" stroke={p.accent} strokeWidth="1.2" />
        <rect x="94" y="146" width="21" height="11" rx="4" fill="#1e172a" stroke={p.accent} strokeWidth="1.2" />

        {/* Torso / Chestplate */}
        <path
          d="M60 82 Q90 74 120 82 L114 134 L66 134 Z"
          fill={`url(#armor_${heroId})`}
          stroke={p.accent}
          strokeWidth="2"
        />
        {/* Chest emblem */}
        <polygon points="90,94 102,108 90,122 78,108" fill={p.accent} opacity="0.9" />
        <polygon points="90,99 97,108 90,117 83,108" fill={p.glow} opacity="0.7" />
        {/* Belt */}
        <rect x="65" y="124" width="50" height="8" rx="3" fill={p.secondary} stroke={p.accent} strokeWidth="1.2" />
        <rect x="84" y="123" width="12" height="10" rx="2" fill={p.accent} />

        {/* Pauldrons / Shoulders */}
        <circle cx="57" cy="88" r="14" fill={p.secondary} stroke={p.accent} strokeWidth="2" />
        <circle cx="123" cy="88" r="14" fill={p.secondary} stroke={p.accent} strokeWidth="2" />
        <circle cx="57" cy="88" r="5" fill={p.glow} opacity="0.75" />
        <circle cx="123" cy="88" r="5" fill={p.glow} opacity="0.75" />

        {/* Head */}
        <rect x="68" y="42" width="44" height="40" rx="12" fill={p.skin} stroke={p.secondary} strokeWidth="1.5" />
        {/* Eyes */}
        <rect x="76" y="59" width="8" height="6" rx="2" fill={p.glow} />
        <rect x="96" y="59" width="8" height="6" rx="2" fill={p.glow} />
        <rect x="78" y="60" width="3" height="2" rx="1" fill="#ffffff" />
        <rect x="98" y="60" width="3" height="2" rx="1" fill="#ffffff" />
        {/* Determined brow */}
        <line x1="75" y1="56" x2="85" y2="58" stroke="#1b112f" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="105" y1="56" x2="95" y2="58" stroke="#1b112f" strokeWidth="2.5" strokeLinecap="round" />

        {/* Distinct class headgear */}
        {heroId === 'demirkan' && (
          <g>
            <path d="M64 52 L70 30 L110 30 L116 52 Z" fill={p.secondary} stroke={p.accent} strokeWidth="2" />
            <polygon points="90,14 99,34 81,34" fill={p.accent} />
          </g>
        )}
        {heroId === 'alin' && (
          <g>
            <ellipse cx="90" cy="28" rx="26" ry="7" fill="none" stroke={p.accent} strokeWidth="4" />
            <polygon points="90,16 95,24 85,24" fill={p.glow} />
          </g>
        )}
        {heroId === 'kael' && (
          <g>
            <path d="M62 56 Q90 14 118 56 L112 45 Q90 36 68 45 Z" fill={p.primary} stroke={p.accent} strokeWidth="2" />
          </g>
        )}
        {heroId === 'lina' && (
          <g>
            <ellipse cx="90" cy="44" rx="34" ry="8" fill={p.accent} />
            <polygon points="90,10 112,44 68,44" fill={p.primary} stroke={p.accent} strokeWidth="2" />
            <circle cx="90" cy="30" r="4" fill={p.glow} />
          </g>
        )}
        {heroId === 'boran' && (
          <g>
            <rect x="64" y="30" width="52" height="20" rx="6" fill={p.secondary} stroke={p.accent} strokeWidth="2.5" />
            <line x1="90" y1="30" x2="90" y2="62" stroke={p.accent} strokeWidth="4" />
          </g>
        )}
        {heroId === 'veyra' && (
          <g>
            <path d="M64 46 Q90 22 116 46" fill={p.primary} stroke={p.accent} strokeWidth="1.5" />
            <path d="M66 66 L114 66 L110 82 L70 82 Z" fill={p.secondary} stroke={p.accent} strokeWidth="1.5" />
          </g>
        )}
        {heroId === 'aurel' && (
          <g>
            <ellipse cx="90" cy="26" rx="28" ry="8" fill="none" stroke={p.accent} strokeWidth="4" />
            <polygon points="90,12 96,26 84,26" fill={p.glow} />
          </g>
        )}
        {heroId === 'morvane' && (
          <g>
            <polygon points="68,48 52,16 78,40" fill={p.accent} />
            <polygon points="112,48 128,16 102,40" fill={p.accent} />
            <polygon points="90,26 98,42 82,42" fill={p.glow} />
          </g>
        )}

        {/* Orbiting star sparks for high-star heroes */}
        {unlocked && stars >= 3 && (
          <>
            <circle cx="28" cy="64" r="3" fill={p.glow} opacity="0.85" />
            <circle cx="154" cy="118" r="2.5" fill={p.accent} opacity="0.9" />
          </>
        )}
      </svg>
      )}
    </div>
  );
};

export const PetGlyph: React.FC<{pet: PetDefinition; size?: number}> = ({pet, size = 34}) => {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-label={pet.id}>
      <circle cx="20" cy="20" r="18" fill={pet.color} stroke={pet.accent} strokeWidth="2" />
      <polygon points="20,9 29,20 20,31 11,20" fill={pet.accent} opacity="0.92" />
      <circle cx="16.5" cy="18.5" r="1.8" fill="#120b20" />
      <circle cx="23.5" cy="18.5" r="1.8" fill="#120b20" />
      <circle cx="20" cy="11" r="2" fill="#fffdf7" opacity="0.85" />
    </svg>
  );
};
