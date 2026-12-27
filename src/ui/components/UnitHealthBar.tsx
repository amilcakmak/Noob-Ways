import React from 'react';
import type {Language} from '../../core/types';
import type {ProjectedLabel} from '../../rendering/dungeonScene';

interface UnitHealthBarProps {
  label: ProjectedLabel;
  lang: Language;
}

/**
 * Minimal, flat, shadowless overhead health & shield bar rendered above heroes,
 * enemies, helpers, and bosses in Dungeon and PvP battles.
 * Intentionally omits names, numeric text, and outer glow so 3D characters stay crisp.
 */
export const UnitHealthBar: React.FC<UnitHealthBarProps> = ({label}) => {
  const isLowHp = label.hpPct > 0 && label.hpPct <= 28;
  const isBoss = label.isBoss;
  const isMajorBoss = Boolean(label.isMajorBoss);

  const barWidth = isMajorBoss ? 72 : isBoss ? 60 : 48;
  const barHeight = isMajorBoss ? 7 : isBoss ? 6 : 5;
  const clampedHp = Math.min(100, Math.max(0, label.hpPct));
  const clampedShield = Math.min(100, Math.max(0, label.shieldPct));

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
      role="progressbar"
      aria-label={label.name}
      aria-valuemin={0}
      aria-valuemax={Math.max(1, Math.round(label.maxHp))}
      aria-valuenow={Math.max(0, Math.round(label.hp))}
      className="absolute pointer-events-none -translate-x-1/2 -translate-y-full"
      style={{
        left: `${label.x}px`,
        top: `${label.y}px`,
        zIndex: isBoss ? 12 : label.isHero ? 11 : 10,
      }}
    >
      <div
        className="relative rounded-full overflow-hidden border"
        style={{
          width: `${barWidth}px`,
          height: `${barHeight}px`,
          backgroundColor: 'rgba(15, 10, 24, 0.72)',
          borderColor: 'rgba(255, 255, 255, 0.16)',
        }}
      >
        <div
          className="h-full transition-[width] duration-150 ease-out"
          style={{
            width: `${clampedHp}%`,
            backgroundColor: fillColor,
          }}
        />
        {clampedShield > 0 && (
          <div
            className="absolute top-0 right-0 h-full transition-[width] duration-150 ease-out"
            style={{
              width: `${clampedShield}%`,
              backgroundColor: 'rgba(96, 165, 250, 0.85)',
            }}
          />
        )}
      </div>
    </div>
  );
};
