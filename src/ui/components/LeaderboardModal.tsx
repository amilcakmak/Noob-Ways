import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ChevronLeft,
  Crown,
  Package,
  RefreshCw,
  Shield,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {HERO_DEFINITIONS} from '../../config/heroes';
import {
  fetchLeaderboard,
  publishPlayerLeaderboardEntry,
  sortLeaderboardEntries,
  type LeaderboardEntry,
  type LeaderboardSortTab,
} from '../../cloud/leaderboardService';
import {useFirebase} from '../../cloud/FirebaseProvider';
import type {Rarity} from '../../core/types';
import {formatCompact} from '../../core/utils';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {RARITY_COLORS} from '../../themes';
import {HeroPortrait} from './HeroPortrait';
import {EquipmentSlotSvg} from './LootCardDeckOverlay';

interface LeaderboardModalProps {
  open: boolean;
  engine: ReturnType<typeof useGameEngine>;
  onClose: () => void;
}

const RANK_MEDAL_COLOR: Record<number, string> = {
  1: '#f5c84c',
  2: '#d7deea',
  3: '#d9935d',
};

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({open, engine, onClose}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const tr = lang === 'tr';
  const {user} = useFirebase();

  const [tab, setTab] = useState<LeaderboardSortTab>('highestFloor');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lastRefreshMs, setLastRefreshMs] = useState(0);

  const loadData = useCallback(async (forceSyncSelf = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (forceSyncSelf && user) {
        await publishPlayerLeaderboardEntry(save).catch(() => {});
      }
      const res = await fetchLeaderboard(save);
      setEntries(res.entries);
      if (res.error) setErrorMsg(res.error);
      setLastRefreshMs(Date.now());
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : tr ? 'Sıralama yüklenemedi.' : 'Could not load rankings.');
    } finally {
      setLoading(false);
    }
  }, [save, tr, user]);

  useEffect(() => {
    if (!open) {
      setSelectedId(null);
      return;
    }
    void loadData(Boolean(user));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user?.uid]);

  const sorted = useMemo(() => sortLeaderboardEntries(entries, tab), [entries, tab]);
  const selfId = user?.uid ?? 'local_self';
  const selfIndex = sorted.findIndex((e) => e.id === selfId);
  const selfEntry = selfIndex >= 0 ? sorted[selfIndex] : null;
  const selectedRank = selectedId ? sorted.findIndex((e) => e.id === selectedId) + 1 : 0;
  const selectedEntry = selectedId ? sorted.find((e) => e.id === selectedId) ?? null : null;

  if (!open) return null;

  const canRefresh = !loading && Date.now() - lastRefreshMs > 2500;

  const metricForTab = (entry: LeaderboardEntry): string => {
    if (tab === 'highestFloor') return `${t(lang, 'lb_floor_short')} ${entry.highestFloor}`;
    if (tab === 'profileLevel') return `Lv.${entry.profileLevel}`;
    return formatCompact(entry.totalPower);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3"
      style={{backgroundColor: 'rgba(6, 3, 12, 0.8)'}}
      role="dialog"
      aria-label={t(lang, 'lb_title')}
      onClick={onClose}
    >
      <div
        className="nw-panel w-full max-w-[404px] max-h-[84vh] rounded-2xl flex flex-col overflow-hidden"
        style={{borderColor: 'var(--nw-border-strong)', boxShadow: 'var(--nw-shadow)'}}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-3.5 py-3 flex items-center justify-between gap-2 border-b shrink-0"
          style={{backgroundColor: 'var(--nw-bg-elevated)', borderColor: 'var(--nw-border)'}}
        >
          <div className="flex items-center gap-2 min-w-0">
            {selectedEntry ? (
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center border"
                style={{borderColor: 'var(--nw-border)', color: 'var(--nw-text)'}}
                aria-label={tr ? 'Listeye dön' : 'Back to list'}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            ) : (
              <Trophy className="w-4 h-4 shrink-0" style={{color: 'var(--nw-accent)'}} />
            )}
            <h2 className="font-display text-sm font-bold truncate" style={{color: 'var(--nw-accent)'}}>
              {selectedEntry ? selectedEntry.displayName : t(lang, 'lb_title')}
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!selectedEntry && (
              <button
                type="button"
                onClick={() => canRefresh && void loadData(true)}
                disabled={loading}
                className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center border disabled:opacity-50"
                style={{borderColor: 'var(--nw-border)', color: 'var(--nw-text-muted)'}}
                aria-label={tr ? 'Yenile' : 'Refresh'}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center"
              style={{color: 'var(--nw-text-muted)'}}
              aria-label={t(lang, 'close')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* SINGLE-CARD PLAYER PROFILE INSPECTOR */}
        {selectedEntry ? (
          <div className="nw-scroll flex-1 overflow-y-auto p-3.5 space-y-3">
            {/* Compact hero summary strip */}
            <div className="nw-panel-elevated rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center font-display font-bold text-sm border shrink-0"
                    style={{
                      backgroundColor: 'var(--nw-bg-surface)',
                      borderColor: RANK_MEDAL_COLOR[selectedRank] ?? 'var(--nw-border-strong)',
                      color: RANK_MEDAL_COLOR[selectedRank] ?? 'var(--nw-accent)',
                    }}
                  >
                    #{selectedRank || '—'}
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold truncate" style={{color: 'var(--nw-text)'}}>
                      {selectedEntry.displayName}
                    </div>
                    <div className="text-[11px] font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                      Lv.{selectedEntry.profileLevel} · {t(lang, 'lb_floor_short')} {selectedEntry.highestFloor}
                      {selectedEntry.prestigeLevel > 0 ? ` · P${selectedEntry.prestigeLevel}` : ''}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                    {t(lang, 'lb_power')}
                  </div>
                  <div className="font-mono-num text-sm font-bold" style={{color: 'var(--nw-accent)'}}>
                    {formatCompact(selectedEntry.totalPower)}
                  </div>
                </div>
              </div>

              {/* 3-stat quick divider row */}
              <div
                className="grid grid-cols-3 gap-2 pt-2 border-t text-center"
                style={{borderColor: 'var(--nw-border)'}}
              >
                <div>
                  <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                    {tr ? 'Sıra' : 'Rank'}
                  </div>
                  <div className="font-mono-num text-xs font-bold">#{selectedRank}</div>
                </div>
                <div>
                  <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                    {tr ? 'Kahraman' : 'Heroes'}
                  </div>
                  <div className="font-mono-num text-xs font-bold">{selectedEntry.heroCount}</div>
                </div>
                <div>
                  <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                    {tr ? 'Eşya' : 'Gear'}
                  </div>
                  <div className="font-mono-num text-xs font-bold">
                    {selectedEntry.inventorySummary.equippedCount + selectedEntry.inventorySummary.bagCount}
                  </div>
                </div>
              </div>
            </div>

            {/* Heroes & individual power */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold" style={{color: 'var(--nw-text)'}}>
                <Users className="w-3.5 h-3.5" style={{color: 'var(--nw-accent)'}} />
                <span>{tr ? 'Kahramanlar ve Güçleri' : 'Heroes & Power'}</span>
              </div>
              <div className="space-y-1.5">
                {selectedEntry.partyPreview.map((hero) => {
                  const def = HERO_DEFINITIONS[hero.id];
                  if (!def) return null;
                  return (
                    <div
                      key={hero.id}
                      className="nw-panel-elevated rounded-xl p-2 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <HeroPortrait heroId={hero.id} size={36} />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                            <span>{def.name}</span>
                            {hero.inParty && (
                              <span className="text-[9px] font-medium" style={{color: 'var(--nw-heal)'}}>
                                {tr ? 'Takım' : 'Party'}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono-num flex items-center gap-1.5" style={{color: 'var(--nw-text-muted)'}}>
                            <span>Lv.{hero.level}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-0.5" style={{color: 'var(--nw-accent)'}}>
                              <Star className="w-2.5 h-2.5 fill-current" />
                              {hero.stars}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="font-mono-num text-xs font-bold shrink-0" style={{color: 'var(--nw-accent)'}}>
                        {formatCompact(hero.power)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Inventory & equipped summary */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5" style={{color: 'var(--nw-accent)'}} />
                  <span>{tr ? 'Envanter Özeti' : 'Inventory Summary'}</span>
                </span>
                <span className="font-mono-num text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                  {tr
                    ? `${selectedEntry.inventorySummary.equippedCount} kuşanılan · ${selectedEntry.inventorySummary.bagCount} çanta`
                    : `${selectedEntry.inventorySummary.equippedCount} worn · ${selectedEntry.inventorySummary.bagCount} bag`}
                </span>
              </div>

              {selectedEntry.inventorySummary.equippedSlots.length > 0 && (
                <div className="grid grid-cols-4 gap-1.5">
                  {selectedEntry.inventorySummary.equippedSlots.slice(0, 8).map((eq, i) => {
                    const color = RARITY_COLORS[eq.rarity as Rarity] ?? '#a3a3a3';
                    return (
                      <div
                        key={`${eq.slot}_${i}`}
                        className="rounded-lg p-1.5 border flex flex-col items-center gap-0.5"
                        style={{backgroundColor: 'var(--nw-bg-elevated)', borderColor: color}}
                      >
                        <EquipmentSlotSvg slot={eq.slot} color={color} className="w-5 h-5" />
                        <span className="text-[9px] font-mono-num font-bold" style={{color}}>
                          {eq.upgradeLevel > 0 ? `+${eq.upgradeLevel}` : t(lang, `slot_${eq.slot}`).slice(0, 4)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {Object.keys(selectedEntry.inventorySummary.rarityCounts).length > 0 && (
                <div className="text-[11px] flex flex-wrap gap-x-2.5 gap-y-1 pt-0.5" style={{color: 'var(--nw-text-muted)'}}>
                  {Object.entries(selectedEntry.inventorySummary.rarityCounts)
                    .filter(([, count]) => count > 0)
                    .map(([rar, count]) => (
                      <span key={rar} className="font-mono-num">
                        <span style={{color: RARITY_COLORS[rar as Rarity] ?? 'var(--nw-text)'}}>
                          {t(lang, `rar_${rar}`)}
                        </span>{' '}
                        {count}
                      </span>
                    ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* RANKING LIST VIEW */
          <>
            {/* 3 Sorting Tabs */}
            <div className="px-3 pt-2.5 pb-2 shrink-0">
              <div
                className="grid grid-cols-3 gap-1 p-1 rounded-xl border"
                style={{backgroundColor: 'var(--nw-bg-elevated)', borderColor: 'var(--nw-border)'}}
              >
                {([
                  {id: 'highestFloor' as const, label: t(lang, 'lb_tab_floor'), icon: Shield},
                  {id: 'profileLevel' as const, label: t(lang, 'lb_tab_level'), icon: Sparkles},
                  {id: 'totalPower' as const, label: t(lang, 'lb_tab_power'), icon: Swords},
                ]).map(({id, label, icon: Icon}) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTab(id)}
                      className="min-h-[38px] px-1 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--nw-accent)' : 'transparent',
                        color: active ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                      }}
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {errorMsg && (
              <div className="mx-3 mb-2 text-[10px] px-2.5 py-1.5 rounded-lg border" style={{borderColor: 'var(--nw-border)', color: 'var(--nw-text-muted)'}}>
                {tr
                  ? 'Canlı bağlantı kurulamadı; güncel yerel görünüm gösteriliyor.'
                  : 'Could not reach live rankings; showing local snapshot.'}
              </div>
            )}

            <div className="nw-scroll flex-1 overflow-y-auto px-3 pb-3 space-y-1.5">
              {loading && entries.length === 0 ? (
                Array.from({length: 6}).map((_, i) => (
                  <div
                    key={i}
                    className="h-14 rounded-xl animate-pulse"
                    style={{backgroundColor: 'var(--nw-bg-elevated)'}}
                  />
                ))
              ) : (
                sorted.map((entry, idx) => {
                  const rank = idx + 1;
                  const isSelf = entry.id === selfId;
                  const medal = RANK_MEDAL_COLOR[rank];
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setSelectedId(entry.id)}
                      className="w-full min-h-[56px] px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors"
                      style={{
                        backgroundColor: isSelf ? 'var(--nw-magic-soft)' : 'var(--nw-bg-elevated)',
                        borderColor: isSelf ? 'var(--nw-accent)' : 'var(--nw-border)',
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center font-mono-num text-xs font-bold shrink-0 border"
                          style={{
                            borderColor: medal ?? 'var(--nw-border)',
                            color: medal ?? 'var(--nw-text-muted)',
                            backgroundColor: 'var(--nw-bg-surface)',
                          }}
                        >
                          {rank === 1 ? <Crown className="w-4 h-4" /> : rank}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate" style={{color: isSelf ? 'var(--nw-accent)' : 'var(--nw-text)'}}>
                            {entry.displayName}
                            {isSelf ? (tr ? ' (Sen)' : ' (You)') : ''}
                          </div>
                          <div className="text-[10px] font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                            Lv.{entry.profileLevel} · {t(lang, 'lb_floor_short')} {entry.highestFloor} · {formatCompact(entry.totalPower)}
                          </div>
                        </div>
                      </div>
                      <div className="font-mono-num text-xs font-bold shrink-0" style={{color: medal ?? 'var(--nw-accent)'}}>
                        {metricForTab(entry)}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Pinned self rank summary */}
            {selfEntry && (
              <div
                className="px-3 py-2 border-t flex items-center justify-between text-xs shrink-0"
                style={{backgroundColor: 'var(--nw-bg-surface)', borderColor: 'var(--nw-border)'}}
              >
                <span className="truncate font-semibold" style={{color: 'var(--nw-text)'}}>
                  {tr ? 'Senin Sıran:' : 'Your Rank:'}{' '}
                  <span className="font-mono-num" style={{color: 'var(--nw-accent)'}}>
                    #{selfIndex + 1}
                  </span>
                </span>
                <span className="font-mono-num text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                  {metricForTab(selfEntry)}
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
