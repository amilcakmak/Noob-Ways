import React from 'react';
import {formatBulkMultiplier, sanitizeBulkMultiplier} from '../../core/bulk';
import type {Language} from '../../core/types';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';

interface Props {
  engine: ReturnType<typeof useGameEngine>;
  lang: Language;
  className?: string;
}

export const BulkMultiplierButton: React.FC<Props> = ({engine, lang, className = ''}) => {
  const mult = sanitizeBulkMultiplier(engine.save.settings.bulkMultiplier);
  const isBoosted = mult !== 1;

  return (
    <button
      type="button"
      onClick={engine.cycleBulkMultiplier}
      aria-label={`${t(lang, 'bulk_mult_label')}: ${formatBulkMultiplier(mult, lang)}`}
      title={t(lang, 'bulk_mult_label')}
      className={`min-w-[64px] px-3 py-2 rounded-xl text-xs font-mono-num font-bold whitespace-nowrap shrink-0 transition-transform active:scale-95 ${className}`}
      style={{
        backgroundColor: 'var(--nw-bg-elevated)',
        border: `1.5px solid ${isBoosted ? 'var(--nw-accent)' : 'var(--nw-border-strong)'}`,
        color: isBoosted ? 'var(--nw-accent)' : 'var(--nw-text)',
      }}
    >
      {formatBulkMultiplier(mult, lang)}
    </button>
  );
};
