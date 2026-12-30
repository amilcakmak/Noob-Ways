import React from 'react';
import {CheckCircle2} from 'lucide-react';
import {QUEST_DEFINITIONS} from '../../config/quests';
import type {QuestCategory} from '../../core/types';
import {formatCompact} from '../../core/utils';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {getClaimableQuestCount, getQuestProgress} from '../../progression/questSystem';

interface Props {
  engine: ReturnType<typeof useGameEngine>;
  category: QuestCategory;
  onCategoryChange: (cat: QuestCategory) => void;
  compact?: boolean;
}

export const QuestsPanel: React.FC<Props> = ({
  engine,
  category,
  onCategoryChange,
  compact = false,
}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const totalClaimable = getClaimableQuestCount(save);

  return (
    <div className="space-y-2.5">
      {totalClaimable > 0 && (
        <div
          className="nw-panel rounded-xl px-3 py-2 flex items-center justify-between gap-2"
          style={{borderColor: 'var(--nw-heal)'}}
        >
          <span className="font-mono-num text-[11px] font-semibold" style={{color: 'var(--nw-heal)'}}>
            {totalClaimable} {t(lang, 'hub_claimable')}
          </span>
          <button
            type="button"
            onClick={() => engine.claimAllQuests()}
            className="nw-btn-primary px-3 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0"
          >
            {t(lang, 'q_claim_all')}
          </button>
        </div>
      )}

      <div className="grid grid-cols-4 gap-1">
        {(['main', 'daily', 'achievement', 'event'] as QuestCategory[]).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onCategoryChange(c)}
            className="py-1.5 rounded text-[10px] font-semibold transition-colors"
            style={{
              backgroundColor: category === c ? 'var(--nw-accent)' : 'var(--nw-bg-elevated)',
              color: category === c ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
            }}
          >
            {t(lang, `q_tab_${c}`)}
          </button>
        ))}
      </div>

      <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
        {QUEST_DEFINITIONS.filter((q) => q.category === category).map((q) => {
          const prog = Math.min(q.target, getQuestProgress(q, save));
          const claimed = save.quests.claimedIds.includes(q.id);
          const ready = !claimed && prog >= q.target;
          return (
            <div
              key={q.id}
              className={`nw-panel rounded-xl ${compact ? 'p-2.5' : 'p-3'} flex items-center justify-between gap-2`}
            >
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold truncate">{t(lang, q.nameKey)}</div>
                <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, q.descKey)} ·{' '}
                  <span className="font-mono-num">
                    {formatCompact(prog)}/{formatCompact(q.target)}
                  </span>
                </div>
                <div
                  className="h-1.5 rounded-full mt-1.5 overflow-hidden"
                  style={{backgroundColor: 'var(--nw-bg-elevated)'}}
                >
                  <div
                    className="h-full transition-all duration-200"
                    style={{
                      width: `${Math.min(100, (prog / q.target) * 100)}%`,
                      backgroundColor: 'var(--nw-accent)',
                    }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => engine.claimQuest(q.id)}
                disabled={!ready}
                className={
                  ready
                    ? 'nw-btn-primary px-3 py-1.5 rounded-lg text-[11px] shrink-0'
                    : 'nw-btn-secondary px-3 py-1.5 rounded-lg text-[11px] shrink-0'
                }
              >
                {claimed ? <CheckCircle2 className="w-3.5 h-3.5" /> : t(lang, 'claim')}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
