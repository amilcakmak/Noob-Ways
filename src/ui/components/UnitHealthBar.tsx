import React from 'react';
import {Shield} from 'lucide-react';
import type {Language} from '../../core/types';
import {formatHpValue} from '../../core/utils';
import type {ProjectedLabel} from '../../rendering/dungeonScene';

interface UnitHealthBarProps {
  label: ProjectedLabel;
  lang: Language;
}

/**
 * Shared overhead character health & shield bar rendered above heroes, enemies,
 * helpers, and bosses in both Dungeon and PvP battles.
 * Uses crisp centered white numerals with dark outline contrast so values remain
 * readable over bright VFX or dark dungeon corridors without blocking faces.
 */
export const UnitHealthBar: React.FC<UnitHealthBarProps> = ({label, lang}) => {
  const isLowHp = label.hpPct > 0 && label.hpPct <= 28;
  const isBoss = label.isBoss;
  const isMajorBoss = Boolean(label.isMajorBoss);
  const compactThreshold = 100_000;
  const curText = formatHpValue(label.hp, lang, compactThreshold);
  const maxText = formatHpValue(label.maxHp, lang, compactThreshold);
  const shieldText = label.shield > 0 ? formatHpValue(label.shield, lang, 100_000) : '';

  const barWidth = isMajorBoss ? 132 : isBoss ? 120 : 102;
  const fillColor = label.isHero
    ? isLowHp
      ? '#ef4444'
      : '#22c55e'
    : isMajorBoss
      ? '#fbbf24'
      : isBoss
        ? '#f59e0b'
        : isLowHp
          ? '#dc2626'
          : '#ef4444';

  return (
    <div
      data-testid={`unit-hp-${label.uid}`}
      className={`absolute pointer-events-none -translate-x-1/2 -translate-y-full flex flex-col items-center ${isLowHp ? 'nw-low-hp-warn' : ''}`}
      style={{
        left: `${label.x}px`,
        top: `${label.y}px`,
        zIndex: isBoss ? 12 : label.isHero ? 11 : 10,
      }}
    >
      <div
        className="text-[9.5px] font-semibold text-center whitespace-nowrap mb-0.5 leading-none flex items-center gap-1"
        style={{
          color: isBoss ? '#fde68a' : '#f8fafc',
          textShadow: '0 1px 2px rgba(0,0,0,0.95), 0 0 4px rgba(0,0,0,0.9)',
        }}
      >
        <span className="truncate max-w-[116px]">
          {isBoss ? `★ ${label.name}` : label.name}
        </span>
        {label.shield > 0 && (
          <span
            className="inline-flex items-center gap-0.5 font-mono-num text-[8.5px] font-bold"
            style={{color: '#93c5fd'}}
          >
            <Shield className="w-2.5 h-2.5 shrink-0" />
            {shieldText}
          </span>
        )}
      </div>

      <div
        className="relative rounded-full overflow-hidden"
        style={{
          width: `${barWidth}px`,
          height: isBoss ? '14px' : '13px',
          backgroundColor: 'rgba(10, 6, 18, 0.84)',
          border: isLowHp
            ? '1px solid rgba(248, 113, 113, 0.92)'
            : label.shield > 0
              ? '1px solid rgba(96, 165, 250, 0.85)'
              : isBoss
                ? '1px solid rgba(250, 204, 21, 0.72)'
                : '1px solid rgba(255, 255, 255, 0.34)',
          boxShadow: isLowHp
            ? '0 0 8px rgba(239, 68, 68, 0.55)'
            : '0 1px 4px rgba(0,0,0,0.75)',
        }}
      >
        <div
          className="h-full transition-all duration-150 ease-out"
          style={{
            width: `${label.hpPct}%`,
            background: isBoss
              ? 'linear-gradient(90deg, #b45309 0%, #f59e0b 65%, #fde047 100%)'
              : fillColor,
          }}
        />
        {label.shieldPct > 0 && (
          <div
            className="absolute top-0 right-0 h-full transition-all duration-150"
            style={{
              width: `${Math.min(100, label.shieldPct)}%`,
              backgroundColor: 'rgba(96, 165, 250, 0.72)',
              boxShadow: 'inset 1px 0 0 rgba(219, 234, 254, 0.85)',
            }}
          />
        )}
        <span
          className="absolute inset-0 flex items-center justify-center font-mono-num font-bold leading-none whitespace-nowrap px-1"
          style={{
            fontSize: isBoss ? '8.5px' : '8px',
            color: '#ffffff',
            textShadow:
              '0 1px 1px rgba(0,0,0,1), 0 -1px 1px rgba(0,0,0,0.9), 1px 0 1px rgba(0,0,0,0.95), -1px 0 1px rgba(0,0,0,0.95)',
          }}
        >
          {curText} / {maxText} HP
        </span>
      </div>
    </div>
  );
};
