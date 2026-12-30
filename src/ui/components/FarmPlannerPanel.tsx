import React, {useState} from 'react';
import {BarChart3, Coins, Repeat2, Skull, Trash2, TrendingUp} from 'lucide-react';
import {formatCompact} from '../../core/utils';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {buildFarmPlannerSummary, type FarmSortMetric} from '../../progression/farmPlanner';

export const FarmPlannerPanel: React.FC<{engine: ReturnType<typeof useGameEngine>}> = ({engine}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const [sortBy, setSortBy] = useState<FarmSortMetric>('gold');

  const summary = buildFarmPlannerSummary(save.farmStats, sortBy);
  const currentFloor = save.dungeon.currentFloor;
  const highestFloor = save.dungeon.highestFloor;

  const metricTabs: {id: FarmSortMetric; label: string; icon: React.ReactNode; color: string}[] = [
    {id: 'gold', label: t(lang, 'farm_metric_gold'), icon: <Coins className="w-3.5 h-3.5" />, color: 'var(--nw-accent)'},
    {id: 'xp', label: t(lang, 'farm_metric_xp'), icon: <TrendingUp className="w-3.5 h-3.5" />, color: 'var(--nw-heal)'},
    {id: 'kills', label: t(lang, 'farm_metric_kills'), icon: <Skull className="w-3.5 h-3.5" />, color: 'var(--nw-info)'},
  ];

  return (
    <div className="space-y-3">
      {/* Header & Best-Floor Cards */}
      <div className="nw-panel rounded-xl p-3 space-y-2.5" style={{borderColor: 'var(--nw-border-strong)'}}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 shrink-0" style={{color: 'var(--nw-accent)'}} />
              <span className="font-display text-sm font-bold">{t(lang, 'farm_title')}</span>
            </div>
            <div className="text-[11px] mt-0.5" style={{color: 'var(--nw-text-muted)'}}>
              {t(lang, 'farm_subtitle')}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <button
              type="button"
              aria-pressed={engine.repeatFarmFloor}
              onClick={engine.toggleRepeatFarmFloor}
              className="min-h-[34px] px-2.5 py-1 rounded-lg border text-[10px] font-semibold flex items-center gap-1"
              style={{
                backgroundColor: engine.repeatFarmFloor ? 'var(--nw-accent)' : 'var(--nw-bg-elevated)',
                borderColor: engine.repeatFarmFloor ? 'var(--nw-accent)' : 'var(--nw-border)',
                color: engine.repeatFarmFloor ? '#0b0a12' : 'var(--nw-text-muted)',
              }}
            >
              <Repeat2 className="w-3 h-3" />
              <span>{t(lang, 'farm_repeat_floor')}</span>
              <span>{t(lang, engine.repeatFarmFloor ? 'farm_repeat_on' : 'farm_repeat_off')}</span>
            </button>
            <span className="max-w-40 text-right text-[9px] leading-tight" style={{color: 'var(--nw-text-muted)'}}>
              {t(lang, 'farm_repeat_floor_note')}
            </span>
            <button
              type="button"
              disabled={summary.rows.length === 0}
              onClick={() => engine.clearFarmStats()}
              className="min-h-[30px] px-2 rounded-lg border text-[10px] font-semibold flex items-center gap-1 disabled:opacity-40"
              style={{
                backgroundColor: 'var(--nw-bg-elevated)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text-muted)',
              }}
            >
              <Trash2 className="w-3 h-3" />
              <span>{t(lang, 'farm_clear_data')}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 pt-1 border-t" style={{borderColor: 'var(--nw-border)'}}>
          <div className="rounded-lg p-2 border" style={{backgroundColor: 'var(--nw-bg-elevated)', borderColor: 'var(--nw-border)'}}>
            <div className="text-[9px]" style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'farm_best_gold')}</div>
            <div className="font-mono-num text-xs font-bold" style={{color: 'var(--nw-accent)'}}>
              {summary.bestGold ? `${t(lang, 'floor')} ${summary.bestGold.floor}` : '—'}
            </div>
            <div className="font-mono-num text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
              {summary.bestGold ? `${formatCompact(summary.bestGold.goldPerHour)}/h` : ''}
            </div>
          </div>
          <div className="rounded-lg p-2 border" style={{backgroundColor: 'var(--nw-bg-elevated)', borderColor: 'var(--nw-border)'}}>
            <div className="text-[9px]" style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'farm_best_xp')}</div>
            <div className="font-mono-num text-xs font-bold" style={{color: 'var(--nw-heal)'}}>
              {summary.bestXp ? `${t(lang, 'floor')} ${summary.bestXp.floor}` : '—'}
            </div>
            <div className="font-mono-num text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
              {summary.bestXp ? `${formatCompact(summary.bestXp.xpPerHour)}/h` : ''}
            </div>
          </div>
          <div className="rounded-lg p-2 border" style={{backgroundColor: 'var(--nw-bg-elevated)', borderColor: 'var(--nw-border)'}}>
            <div className="text-[9px]" style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'farm_best_kills')}</div>
            <div className="font-mono-num text-xs font-bold" style={{color: 'var(--nw-info)'}}>
              {summary.bestKills ? `${t(lang, 'floor')} ${summary.bestKills.floor}` : '—'}
            </div>
            <div className="font-mono-num text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
              {summary.bestKills ? `${formatCompact(summary.bestKills.killsPerHour)}/h` : ''}
            </div>
          </div>
        </div>
      </div>

      {/* Sort Goal Tabs */}
      <div className="grid grid-cols-3 gap-1.5">
        {metricTabs.map((tab) => {
          const active = sortBy === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSortBy(tab.id)}
              className="min-h-[38px] rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1"
              style={{
                backgroundColor: active ? tab.color : 'var(--nw-bg-elevated)',
                borderColor: active ? tab.color : 'var(--nw-border)',
                color: active ? '#0b0a12' : 'var(--nw-text-muted)',
              }}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Measured Floor Rankings */}
      {summary.rows.length === 0 ? (
        <div
          className="nw-panel rounded-xl p-6 text-center text-xs"
          style={{color: 'var(--nw-text-muted)'}}
        >
          {t(lang, 'farm_empty')}
        </div>
      ) : (
        <div className="space-y-1.5">
          {summary.rows.map((row, idx) => {
            const isBest = idx === 0;
            const isCurrent = row.floor === currentFloor;
            const canSelect = row.floor <= highestFloor && !isCurrent;
            const activeColor = metricTabs.find((m) => m.id === sortBy)?.color ?? 'var(--nw-accent)';

            return (
              <div
                key={row.floor}
                className="nw-panel rounded-xl p-3 flex items-center justify-between gap-2"
                style={{borderColor: isBest ? activeColor : 'var(--nw-border)'}}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-display text-xs font-bold">
                      {t(lang, 'floor')} {row.floor}
                    </span>
                    {isBest && (
                      <span
                        className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                        style={{backgroundColor: activeColor, color: '#0b0a12'}}
                      >
                        {t(lang, 'farm_best_badge')}
                      </span>
                    )}
                    <span className="font-mono-num text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                      ×{row.clears} · {row.avgClearSec.toFixed(1)}s
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 font-mono-num text-[10px]">
                    <span style={{color: sortBy === 'gold' ? 'var(--nw-accent)' : 'var(--nw-text-muted)'}}>
                      {formatCompact(row.goldPerHour)}g/h
                    </span>
                    <span style={{color: sortBy === 'xp' ? 'var(--nw-heal)' : 'var(--nw-text-muted)'}}>
                      {formatCompact(row.xpPerHour)} xp/h
                    </span>
                    <span style={{color: sortBy === 'kills' ? 'var(--nw-info)' : 'var(--nw-text-muted)'}}>
                      {formatCompact(row.killsPerHour)}/h
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canSelect}
                  onClick={() => engine.selectFarmFloor(row.floor)}
                  className={isCurrent ? 'nw-btn-secondary min-h-[38px] px-2.5 rounded-lg text-[10px] font-semibold shrink-0 opacity-75' : 'nw-btn-primary min-h-[38px] px-2.5 rounded-lg text-[10px] font-bold shrink-0'}
                >
                  {isCurrent ? t(lang, 'farm_current') : t(lang, 'farm_go_floor')}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
