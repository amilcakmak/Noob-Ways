import React from 'react';
import type {Language} from '../../core/types';
import {t} from '../../localization';

interface Props {
  step: number;
  completed: boolean;
  lang: Language;
  onNext: () => void;
  onSkip: () => void;
}

const STEPS = [
  {titleKey: 'tut_1_t', descKey: 'tut_1_d', pos: 'top-20'},
  {titleKey: 'tut_2_t', descKey: 'tut_2_d', pos: 'bottom-28'},
  {titleKey: 'tut_3_t', descKey: 'tut_3_d', pos: 'bottom-24'},
  {titleKey: 'tut_4_t', descKey: 'tut_4_d', pos: 'bottom-24'},
  {titleKey: 'tut_5_t', descKey: 'tut_5_d', pos: 'bottom-24'},
];

export const TutorialOverlay: React.FC<Props> = ({step, completed, lang, onNext, onSkip}) => {
  if (completed || step < 0 || step >= STEPS.length) return null;
  const cur = STEPS[step];
  const isLast = step === STEPS.length - 1;

  return (
    <div className={`fixed left-1/2 -translate-x-1/2 z-40 w-[92%] max-w-[390px] ${cur.pos}`}>
      <div
        className="nw-panel p-4 rounded-xl"
        style={{boxShadow: 'var(--nw-shadow)', borderColor: 'var(--nw-border-strong)'}}
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="font-display text-sm font-bold">{t(lang, cur.titleKey)}</span>
          <span className="font-mono-num text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
            {step + 1}/{STEPS.length}
          </span>
        </div>
        <p className="text-xs leading-relaxed mb-3" style={{color: 'var(--nw-text-muted)'}}>
          {t(lang, cur.descKey)}
        </p>
        <div className="flex items-center justify-between gap-2">
          <button onClick={onSkip} className="nw-btn-secondary px-3 py-1.5 rounded-lg text-xs">
            {t(lang, 'skip')}
          </button>
          <button onClick={onNext} className="nw-btn-primary px-4 py-1.5 rounded-lg text-xs">
            {t(lang, isLast ? 'done' : 'next')}
          </button>
        </div>
      </div>
    </div>
  );
};
