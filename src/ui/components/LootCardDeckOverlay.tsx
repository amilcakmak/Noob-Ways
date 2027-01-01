import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ChevronsUp,
  Coins,
  EyeOff,
  Lock,
  Sparkles,
} from 'lucide-react';
import {HERO_DEFINITIONS, HERO_IDS} from '../../config/heroes';
import type {EquipSlot, EquipmentItem, HeroId} from '../../core/types';
import {formatCompact} from '../../core/utils';
import {
  compareEquipmentStats,
  formatEquipStatValue,
  getHeroClassEquipmentScore,
  isEquipmentCompatibleWithHero,
  type StatComparisonRow,
} from '../../heroes/heroSystem';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {evaluateAutoLootDecision, isItemProtected} from '../../inventory/inventorySystem';
import {t} from '../../localization';
import {RARITY_COLORS} from '../../themes';
import {HeroPortrait} from './HeroPortrait';

export const EquipmentSlotSvg: React.FC<{
  slot: EquipSlot;
  color: string;
  className?: string;
}> = ({slot, color, className = 'w-8 h-8'}) => {
  switch (slot) {
    case 'weapon':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <path d="M37 7L29 15L15 29L19 33L33 19L41 11L37 7Z" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M12 26L22 36" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M15 33L9 39" stroke={color} strokeWidth="3" strokeLinecap="round" />
          <circle cx="8" cy="40" r="2.2" fill={color} />
          <path d="M21 23L34 10" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case 'helmet':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <path d="M12 26C12 16 17.5 10 24 10C30.5 10 36 16 36 26V34H30V26H18V34H12V26Z" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M24 10V22" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M17 24H31" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M24 6L27 10H21L24 6Z" fill={color} />
        </svg>
      );
    case 'chest':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <path d="M17 10L24 15L31 10L39 14L36 23L33 21V38H15V21L12 23L9 14L17 10Z" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M24 15V37" stroke={color} strokeWidth="1.8" strokeOpacity="0.7" />
          <path d="M18 24H30" stroke={color} strokeWidth="1.8" strokeOpacity="0.7" strokeLinecap="round" />
          <circle cx="24" cy="24" r="2.5" fill={color} />
        </svg>
      );
    case 'gloves':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <path d="M15 26V16C15 14.3 16.3 13 18 13C19.7 13 21 14.3 21 16V12C21 10.3 22.3 9 24 9C25.7 9 27 10.3 27 12V13C27 11.3 28.3 10 30 10C31.7 10 33 11.3 33 13V26L34 32L31 38H17L14 31L15 26Z" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M17 31H31" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M21 20V25M27 20V25" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.7" />
        </svg>
      );
    case 'boots':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <path d="M17 10H30V26L38 30C39.6 30.8 40 32.5 39.5 34L38.5 37H14V25L17 10Z" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M14 32H39" stroke={color} strokeWidth="2" strokeLinecap="round" />
          <path d="M18 16H28" stroke={color} strokeWidth="2" strokeLinecap="round" strokeOpacity="0.75" />
        </svg>
      );
    case 'ring':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <circle cx="24" cy="27" r="11" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="3.2" />
          <path d="M24 9L30 15L24 20L18 15L24 9Z" fill={color} fillOpacity="0.45" stroke={color} strokeWidth="2" strokeLinejoin="round" />
          <circle cx="24" cy="14.5" r="1.8" fill="#ffffff" fillOpacity="0.85" />
        </svg>
      );
    case 'necklace':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <path d="M12 12C12 22 17.5 29 24 29C30.5 29 36 22 36 12" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M24 26L30 33L24 41L18 33L24 26Z" fill={color} fillOpacity="0.32" stroke={color} strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="24" cy="33.5" r="2.1" fill={color} />
        </svg>
      );
  }
};

/** Bold filled directional arrow matching reference card stat comparisons */
const StatArrow: React.FC<{direction: 'up' | 'down' | 'flat'}> = ({direction}) => {
  if (direction === 'flat') {
    return <span className="inline-block w-3 text-center text-[10px] font-bold text-slate-400">•</span>;
  }
  const color = direction === 'up' ? '#4ade80' : '#ef5b72';
  return (
    <svg
      viewBox="0 0 12 12"
      className="w-3 h-3 shrink-0"
      fill={color}
      aria-hidden="true"
    >
      {direction === 'up' ? (
        <path d="M6 1L11 6.5H8V11H4V6.5H1L6 1Z" />
      ) : (
        <path d="M6 11L1 5.5H4V1H8V5.5H11L6 11Z" />
      )}
    </svg>
  );
};

/** Decorative corner bracket ticks on portrait cards */
const CardCorners: React.FC<{color: string}> = ({color}) => (
  <>
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 w-2.5 h-2.5 border-t-[2.5px] border-l-[2.5px] rounded-tl-md"
      style={{borderColor: color}}
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-0 right-0 w-2.5 h-2.5 border-t-[2.5px] border-r-[2.5px] rounded-tr-md"
      style={{borderColor: color}}
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-0 left-0 w-2.5 h-2.5 border-b-[2.5px] border-l-[2.5px] rounded-bl-md"
      style={{borderColor: color}}
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-0 right-0 w-2.5 h-2.5 border-b-[2.5px] border-r-[2.5px] rounded-br-md"
      style={{borderColor: color}}
    />
  </>
);

function formatCompactStatValue(value: number, isPct: boolean): string {
  if (isPct) return formatEquipStatValue(value, true);
  return Math.abs(value) >= 1000 ? formatCompact(Math.round(value)) : `${Math.round(value)}`;
}

function getStatDirection(
  row: StatComparisonRow,
  perspective: 'incoming' | 'current',
): 'up' | 'down' | 'flat' {
  if (row.delta === 0) return 'flat';
  if (perspective === 'incoming') {
    return row.delta > 0 ? 'up' : 'down';
  }
  return row.delta < 0 ? 'up' : 'down';
}

type ExitDirection = 'left' | 'right' | 'down' | null;

const SWIPE_THRESHOLD = 72;
const AUTO_REVIEW_MS = 1150;
const AUTO_SLIDE_MS = 450;
const MANUAL_SLIDE_MS = 260;

export const LootCardDeckOverlay: React.FC<{
  engine: ReturnType<typeof useGameEngine>;
}> = ({engine}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const queue = save.inventory.pendingLootQueue ?? [];
  const activeEntry = queue[0] ?? null;
  const autoEquipOn = Boolean(save.settings.autoEquipFree);

  const unlockedHeroes = useMemo(() => {
    const partyIds = save.party.filter((id) => save.heroes[id]?.unlocked);
    const benchIds = HERO_IDS.filter((id) => save.heroes[id]?.unlocked && !partyIds.includes(id));
    return [...partyIds, ...benchIds];
  }, [save.heroes, save.party]);

  const defaultHeroId: HeroId = unlockedHeroes[0] ?? 'demirkan';
  const [selectedHeroId, setSelectedHeroId] = useState<HeroId>(defaultHeroId);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [exitDir, setExitDir] = useState<ExitDirection>(null);
  const [autoStatus, setAutoStatus] = useState<string | null>(null);

  const dragStartRef = useRef<{x: number; y: number; pointerId: number} | null>(null);
  const committedIdRef = useRef<string | null>(null);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const tid of timersRef.current) window.clearTimeout(tid);
    timersRef.current = [];
  };

  useEffect(() => {
    if (!save.heroes[selectedHeroId]?.unlocked) {
      setSelectedHeroId(defaultHeroId);
    }
  }, [defaultHeroId, save.heroes, selectedHeroId]);

  useEffect(() => {
    clearTimers();
    setDragX(0);
    setDragging(false);
    setExitDir(null);
    setAutoStatus(null);
    committedIdRef.current = null;
    return clearTimers;
  }, [activeEntry?.id]);

  const latestEngineRef = useRef(engine);
  latestEngineRef.current = engine;

  // Visible Auto-Equip review (~1.15s scan + ~0.45s slide = ~1.6s total)
  useEffect(() => {
    const hiddenDungeonCard =
      activeEntry?.source === 'dungeon' && save.settings.showLootCards === false;
    if (!activeEntry || !autoEquipOn || hiddenDungeonCard) {
      setAutoStatus(null);
      return;
    }

    const entryId = activeEntry.id;
    const item = activeEntry.item;
    const decision = evaluateAutoLootDecision(item, latestEngineRef.current.save);
    setSelectedHeroId(decision.heroId);

    const heroName = HERO_DEFINITIONS[decision.heroId].name;
    if (decision.action === 'equip') {
      const statLabels = decision.topStatKeys
        .map((sk) => t(lang, `stat_${sk}`))
        .join(', ');
      const deltaStr = `+${Math.max(1, Math.round(decision.scoreDelta))}`;
      setAutoStatus(
        statLabels
          ? `${t(lang, 'loot_auto_equip_to')} → ${heroName} (${deltaStr} · ${statLabels})`
          : `${t(lang, 'loot_auto_equip_to')} → ${heroName} (${deltaStr})`,
      );
    } else if (decision.action === 'sell') {
      setAutoStatus(`${t(lang, 'loot_auto_sell_action')} (+${decision.gold}g)`);
    } else {
      setAutoStatus(t(lang, 'loot_auto_vault_action'));
    }

    const reviewTimer = window.setTimeout(() => {
      if (committedIdRef.current === entryId) return;
      const dir: ExitDirection =
        decision.action === 'equip' ? 'right' : decision.action === 'sell' ? 'left' : 'down';
      setExitDir(dir);

      const commitTimer = window.setTimeout(() => {
        if (committedIdRef.current === entryId) return;
        committedIdRef.current = entryId;
        const eng = latestEngineRef.current;
        if (decision.action === 'equip') {
          eng.equipPendingLoot(entryId, decision.heroId, true);
        } else if (decision.action === 'sell') {
          eng.sellPendingLoot(entryId, true);
        } else {
          eng.vaultPendingLoot(entryId, true);
        }
      }, AUTO_SLIDE_MS);

      timersRef.current.push(commitTimer);
    }, AUTO_REVIEW_MS);

    timersRef.current.push(reviewTimer);

    return () => {
      clearTimers();
    };
  }, [activeEntry?.id, activeEntry?.source, autoEquipOn, lang, save.settings.showLootCards]);

  if (!activeEntry) return null;
  if (activeEntry.source === 'dungeon' && save.settings.showLootCards === false) return null;

  const item: EquipmentItem = activeEntry.item;
  const hero = save.heroes[selectedHeroId]?.unlocked
    ? save.heroes[selectedHeroId]
    : save.heroes[defaultHeroId];
  const currentEquippedId = hero.equipment[item.slot];
  const currentEquippedItem = currentEquippedId
    ? save.inventory.items.find((i) => i.id === currentEquippedId) ?? null
    : null;
  const compatible = isEquipmentCompatibleWithHero(item, hero);
  const statRows = compareEquipmentStats(item, currentEquippedItem);
  const currentRows = statRows.filter((r) => r.current > 0);
  const incomingRows = statRows.filter((r) => r.incoming > 0);
  const rarityColor = RARITY_COLORS[item.rarity];
  const currentRarityColor = currentEquippedItem ? RARITY_COLORS[currentEquippedItem.rarity] : '#6b7280';
  const isProtected = isItemProtected(item);
  const busy = exitDir !== null;

  const commitAction = (action: 'equip' | 'sell' | 'vault') => {
    if (busy || committedIdRef.current === activeEntry.id) return;
    if (action === 'equip' && !compatible) return;
    clearTimers();
    const dir: ExitDirection = action === 'equip' ? 'right' : action === 'sell' ? 'left' : 'down';
    setExitDir(dir);
    const id = activeEntry.id;
    const hId = hero.id;
    const tid = window.setTimeout(() => {
      if (committedIdRef.current === id) return;
      committedIdRef.current = id;
      if (action === 'equip') {
        engine.equipPendingLoot(id, hId, false);
      } else if (action === 'sell') {
        engine.sellPendingLoot(id, false);
      } else {
        engine.vaultPendingLoot(id, false);
      }
    }, MANUAL_SLIDE_MS);
    timersRef.current.push(tid);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (autoEquipOn || busy) return;
    dragStartRef.current = {x: e.clientX, y: e.clientY, pointerId: e.pointerId};
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || dragStartRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragStartRef.current.x;
    setDragX(Math.max(-160, Math.min(160, dx)));
  };

  const finishDrag = (pointerId: number) => {
    if (!dragStartRef.current || dragStartRef.current.pointerId !== pointerId) return;
    const finalX = dragX;
    dragStartRef.current = null;
    setDragging(false);

    if (finalX >= SWIPE_THRESHOLD && compatible) {
      commitAction('equip');
    } else if (finalX <= -SWIPE_THRESHOLD) {
      commitAction('sell');
    } else {
      setDragX(0);
    }
  };

  const swipeRatio = Math.min(1, Math.abs(dragX) / SWIPE_THRESHOLD);
  const swipeRightOpacity =
    exitDir === 'right' ? 1 : dragX > 10 ? Math.min(1, (dragX - 10) / (SWIPE_THRESHOLD - 10)) : 0;
  const swipeLeftOpacity =
    exitDir === 'left' ? 1 : dragX < -10 ? Math.min(1, (-dragX - 10) / (SWIPE_THRESHOLD - 10)) : 0;

  const cardTransform =
    exitDir === 'right'
      ? 'translate3d(135%, -10px, 0) rotate(13deg)'
      : exitDir === 'left'
        ? 'translate3d(-135%, -10px, 0) rotate(-13deg)'
        : exitDir === 'down'
          ? 'translate3d(0, 74px, 0) scale(0.84)'
          : `translate3d(${dragX}px, 0, 0) rotate(${dragX * 0.05}deg)`;

  const cardOpacity = exitDir ? 0 : 1;
  const peekCount = Math.min(2, queue.length - 1);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center px-2 py-2 overflow-hidden"
      style={{
        backgroundColor: 'rgba(5, 4, 10, 0.40)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'loot_new_gear')}
    >
      <div className="w-full max-w-[392px] flex flex-col items-center gap-2">
        {/* Top Angled Crimson Banner */}
        <div className="w-full flex flex-col items-center gap-1">
          <div className="w-full flex items-center justify-center gap-2 relative">
            <div className="nw-loot-ribbon px-5 py-1.5 flex items-center justify-center gap-2">
              <span className="font-display text-[13px] font-black tracking-wider text-white whitespace-nowrap drop-shadow">
                {t(lang, 'loot_new_gear_found')}
              </span>
              {queue.length > 1 && (
                <span className="font-mono-num text-[10px] font-bold text-white/95 bg-black/30 px-1.5 py-0.5 rounded">
                  1/{queue.length}
                </span>
              )}
            </div>
            {activeEntry.source === 'dungeon' && (
              <button
                type="button"
                onClick={() => {
                  clearTimers();
                  engine.setSetting('showLootCards', false);
                }}
                aria-label={t(lang, 'loot_hide_cards')}
                title={t(lang, 'loot_hide_cards')}
                className="absolute right-0 flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[10px] font-semibold whitespace-nowrap transition-colors active:scale-95"
                style={{
                  backgroundColor: 'rgba(8, 6, 14, 0.88)',
                  borderColor: 'rgba(255, 255, 255, 0.22)',
                  color: '#f8fafc',
                }}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t(lang, 'loot_hide_cards')}</span>
              </button>
            )}
          </div>

          {/* Compact Auto-Equip review bar */}
          {autoEquipOn && (
            <div
              className="w-[210px] rounded-md border px-2 py-1 space-y-1"
              style={{
                backgroundColor: 'rgba(8, 6, 14, 0.90)',
                borderColor: 'rgba(212, 175, 55, 0.45)',
              }}
            >
              <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
                <span className="truncate text-white">{autoStatus ?? t(lang, 'loot_auto_scanning')}</span>
                <button
                  type="button"
                  onClick={() => engine.setSetting('autoEquipFree', false)}
                  className="text-[9px] font-bold underline shrink-0"
                  style={{color: '#facc15'}}
                >
                  {t(lang, 'off')}
                </button>
              </div>
              <div className="h-[3px] rounded-full overflow-hidden bg-white/15">
                <div
                  key={`prog-${activeEntry.id}`}
                  className="nw-loot-progress h-full w-full"
                  style={{
                    backgroundColor:
                      exitDir === 'left'
                        ? '#ef5b72'
                        : exitDir === 'down'
                          ? '#60a5fa'
                          : '#4ade80',
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* UPPER CARD: Currently Equipped */}
        <div className="flex flex-col items-center">
          <div
            className="text-[9px] font-bold tracking-[0.14em] uppercase mb-2.5 drop-shadow"
            style={{color: '#facc15'}}
          >
            {t(lang, 'loot_current_gear')} · {HERO_DEFINITIONS[hero.id].name}
          </div>

          <div
            className="nw-loot-glass relative w-[184px] rounded-xl border-[2.5px] pt-3.5 pb-2 px-2.5"
            style={{
              borderColor: currentRarityColor,
              boxShadow: currentEquippedItem
                ? `0 8px 20px rgba(0,0,0,0.52), 0 0 14px ${currentRarityColor}30`
                : '0 8px 18px rgba(0,0,0,0.45)',
            }}
          >
            <CardCorners color={currentRarityColor} />

            {/* Rarity Tab Header */}
            <div
              className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-md border text-[9px] font-black tracking-wider uppercase text-white whitespace-nowrap shadow"
              style={{
                backgroundColor: currentRarityColor,
                borderColor: 'rgba(0,0,0,0.35)',
              }}
            >
              {currentEquippedItem ? t(lang, `rar_${currentEquippedItem.rarity}`) : t(lang, `slot_${item.slot}`)}
            </div>

            {currentEquippedItem ? (
              <div className="flex flex-col items-center text-center">
                <div className="text-[10px] font-bold text-white/95 truncate w-full">
                  {currentEquippedItem.name}
                  {currentEquippedItem.upgradeLevel ? ` +${currentEquippedItem.upgradeLevel}` : ''}
                </div>

                <div
                  className="mt-1.5 w-11 h-11 rounded-lg border-[1.5px] flex items-center justify-center"
                  style={{
                    borderColor: currentRarityColor,
                    background: `radial-gradient(circle, ${currentRarityColor}38 0%, rgba(10,8,18,0.85) 85%)`,
                  }}
                >
                  <EquipmentSlotSvg
                    slot={currentEquippedItem.slot}
                    color={currentRarityColor}
                    className="w-8 h-8"
                  />
                </div>

                <div className="mt-1 text-[10px] font-semibold font-mono-num text-white/85">
                  {t(lang, 'loot_level_label')} {currentEquippedItem.level}
                </div>

                <div className="w-full mt-1.5 pt-1.5 border-t border-white/15 space-y-0.5">
                  {currentRows.slice(0, 3).map((row) => {
                    const dir = getStatDirection(row, 'current');
                    const valColor =
                      dir === 'up' ? '#4ade80' : dir === 'down' ? '#ef5b72' : '#e2e8f0';
                    return (
                      <div key={row.stat} className="flex items-center justify-between gap-1 text-[9.5px] leading-tight">
                        <span className="flex items-center gap-0.5 text-white/75 truncate">
                          <ChevronsUp className="w-2.5 h-2.5 shrink-0" style={{color: '#facc15'}} />
                          <span className="truncate">{t(lang, `stat_${row.stat}`)}</span>
                        </span>
                        <span className="flex items-center gap-1 font-mono-num font-bold shrink-0" style={{color: valColor}}>
                          <span>+{formatCompactStatValue(row.current, row.isPct)}</span>
                          <StatArrow direction={dir} />
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-4 gap-1.5 text-center">
                <div className="w-10 h-10 rounded-lg border border-white/20 bg-black/35 flex items-center justify-center">
                  <EquipmentSlotSvg slot={item.slot} color="#94a3b8" className="w-6 h-6 opacity-65" />
                </div>
                <div className="text-[10px] font-semibold text-white/65">
                  {t(lang, 'loot_empty_slot')}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* LOWER CARD STAGE: Side Swipe Indicators + Compact Swipeable Deck */}
        <div className="relative w-full flex items-center justify-center pt-2 pb-0.5 select-none">
          {/* Floating Left Swipe Indicator: ← SAT +gold */}
          <div
            className="pointer-events-none flex flex-col items-center gap-0.5 pr-3 shrink-0 w-[68px]"
            style={{
              opacity: Math.max(0.55, dragX < 0 ? 0.55 + swipeRatio * 0.45 : exitDir === 'left' ? 1 : 0.55),
              transition: dragging ? 'none' : 'opacity 180ms ease',
            }}
          >
            <ArrowLeft className="w-6 h-6 text-white drop-shadow" strokeWidth={2.8} />
            <span className="text-[10px] font-bold text-white leading-none drop-shadow">
              {t(lang, 'loot_sell_big')}
            </span>
            <span className="flex items-center gap-0.5 text-[10px] font-mono-num font-bold text-amber-300 leading-tight drop-shadow">
              +{formatCompact(item.sellValue)}
              <Coins className="w-2.5 h-2.5 text-amber-400" />
            </span>
          </div>

          {/* Stacked Deck Card Container */}
          <div className="relative w-[196px] shrink-0">
            {peekCount >= 2 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-2.5 -bottom-2.5 h-full rounded-xl border"
                style={{
                  backgroundColor: 'rgba(8, 6, 14, 0.72)',
                  borderColor: 'rgba(255,255,255,0.16)',
                  transform: 'scale(0.92)',
                }}
              />
            )}
            {peekCount >= 1 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-1 -bottom-1.5 h-full rounded-xl border"
                style={{
                  backgroundColor: 'rgba(10, 8, 18, 0.85)',
                  borderColor: 'rgba(255,255,255,0.24)',
                  transform: 'scale(0.96)',
                }}
              />
            )}

            {/* Incoming Active Loot Card */}
            <div
              key={activeEntry.id}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={(e) => finishDrag(e.pointerId)}
              onPointerCancel={(e) => finishDrag(e.pointerId)}
              className="nw-loot-enter nw-loot-glass relative rounded-xl border-[3px] pt-3.5 pb-2.5 px-2.5"
              style={{
                borderColor: rarityColor,
                boxShadow: `0 12px 26px rgba(0,0,0,0.62), 0 0 22px ${rarityColor}55`,
                transform: cardTransform,
                opacity: cardOpacity,
                transition: dragging
                  ? 'none'
                  : `transform ${exitDir ? (autoEquipOn ? AUTO_SLIDE_MS : MANUAL_SLIDE_MS) : 220}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${exitDir ? (autoEquipOn ? AUTO_SLIDE_MS : MANUAL_SLIDE_MS) : 220}ms ease`,
                touchAction: 'pan-y',
                cursor: autoEquipOn ? 'default' : dragging ? 'grabbing' : 'grab',
              }}
            >
              <CardCorners color={rarityColor} />

              {/* Centered Rarity Tab Header */}
              <div
                className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-md border text-[10px] font-black tracking-wider uppercase text-white whitespace-nowrap shadow-md"
                style={{
                  backgroundColor: rarityColor,
                  borderColor: 'rgba(0,0,0,0.38)',
                }}
              >
                {t(lang, `rar_${item.rarity}`)}
              </div>

              {/* Swipe Feedback Stamp: SAT */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-3 right-2 px-1.5 py-0.5 rounded border-2 font-display font-black text-[11px] tracking-wider uppercase rotate-12 z-10"
                style={{
                  borderColor: '#ef5b72',
                  color: '#ef5b72',
                  backgroundColor: 'rgba(8, 6, 14, 0.9)',
                  opacity: swipeLeftOpacity,
                }}
              >
                {t(lang, 'loot_sell_big')}
              </div>

              {/* Swipe Feedback Stamp: KUŞAN */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-3 left-2 px-1.5 py-0.5 rounded border-2 font-display font-black text-[11px] tracking-wider uppercase -rotate-12 z-10"
                style={{
                  borderColor: '#4ade80',
                  color: '#4ade80',
                  backgroundColor: 'rgba(8, 6, 14, 0.9)',
                  opacity: swipeRightOpacity,
                }}
              >
                {t(lang, 'loot_equip_big')}
              </div>

              {/* Card Body Content */}
              <div className="flex flex-col items-center text-center">
                <div className="text-[11px] font-bold text-white truncate w-full px-1">
                  {item.name}
                  {item.upgradeLevel ? ` +${item.upgradeLevel}` : ''}
                </div>

                <div
                  className="mt-1.5 w-12 h-12 rounded-lg border-[2px] flex items-center justify-center relative"
                  style={{
                    borderColor: rarityColor,
                    background: `radial-gradient(circle, ${rarityColor}48 0%, rgba(10,8,18,0.88) 85%)`,
                  }}
                >
                  <EquipmentSlotSvg slot={item.slot} color={rarityColor} className="w-9 h-9" />
                  {isProtected && (
                    <Lock
                      className="w-3 h-3 absolute top-0.5 right-0.5"
                      style={{color: '#facc15'}}
                    />
                  )}
                </div>

                <div className="mt-1 text-[10.5px] font-semibold font-mono-num text-white/90">
                  {t(lang, 'loot_level_label')} {item.level}
                </div>

                <div className="w-full mt-1.5 pt-1.5 border-t border-white/15 space-y-1 max-h-[96px] overflow-y-auto nw-scroll pr-0.5">
                  {incomingRows.length === 0 ? (
                    <div className="text-[10px] text-white/60 py-0.5">{t(lang, 'loot_no_diff')}</div>
                  ) : (
                    incomingRows.slice(0, 4).map((row) => {
                      const dir = getStatDirection(row, 'incoming');
                      const valColor =
                        dir === 'up' ? '#4ade80' : dir === 'down' ? '#ef5b72' : '#e2e8f0';
                      return (
                        <div key={row.stat} className="flex items-center justify-between gap-1 text-[10px] leading-tight">
                          <span className="flex items-center gap-0.5 text-white/80 truncate">
                            <ChevronsUp className="w-2.5 h-2.5 shrink-0" style={{color: '#facc15'}} />
                            <span className="truncate">{t(lang, `stat_${row.stat}`)}</span>
                          </span>
                          <span className="flex items-center gap-1 font-mono-num font-bold shrink-0" style={{color: valColor}}>
                            <span>+{formatCompactStatValue(row.incoming, row.isPct)}</span>
                            <StatArrow direction={dir} />
                          </span>
                        </div>
                      );
                    })
                  )}

                  {item.relicEffect && (
                    <div
                      className="pt-1 border-t border-white/10 flex items-center justify-center gap-1 text-[9px] font-semibold"
                      style={{color: RARITY_COLORS.relic}}
                    >
                      <Sparkles className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{t(lang, item.relicEffect.labelKey)}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Floating Right Swipe Indicator: → KUŞAN */}
          <div
            className="pointer-events-none flex flex-col items-center gap-0.5 pl-3 shrink-0 w-[68px]"
            style={{
              opacity: Math.max(0.55, dragX > 0 ? 0.55 + swipeRatio * 0.45 : exitDir === 'right' ? 1 : 0.55),
              transition: dragging ? 'none' : 'opacity 180ms ease',
            }}
          >
            <ArrowRight className="w-6 h-6 text-white drop-shadow" strokeWidth={2.8} />
            <span className="text-[10px] font-bold text-white leading-none drop-shadow">
              {t(lang, 'loot_equip_big')}
            </span>
          </div>
        </div>

        {/* Compact Swipe Hint + Quick Buttons (for desktop & vault action) */}
        <div className="flex flex-col items-center gap-1.5 w-full max-w-[290px]">
          <div className="text-[10px] font-semibold text-white/85 tracking-wide drop-shadow">
            {t(lang, 'loot_swipe_decide')}
          </div>

          <div className="grid grid-cols-3 gap-1.5 w-full">
            <button
              type="button"
              disabled={autoEquipOn || busy}
              onClick={() => commitAction('sell')}
              className="min-h-[38px] rounded-lg border text-[11px] font-bold disabled:opacity-45"
              style={{
                backgroundColor: 'rgba(12, 9, 20, 0.88)',
                borderColor: '#ef5b72',
                color: '#ef5b72',
              }}
            >
              {t(lang, 'loot_sell_big')}
            </button>

            <button
              type="button"
              disabled={autoEquipOn || busy}
              onClick={() => commitAction('vault')}
              className="min-h-[38px] rounded-lg border text-[10px] font-semibold flex items-center justify-center gap-1 disabled:opacity-45"
              style={{
                backgroundColor: 'rgba(12, 9, 20, 0.88)',
                borderColor: 'rgba(212, 175, 55, 0.45)',
                color: '#f6f1ff',
              }}
            >
              <ArrowDownToLine className="w-3 h-3 shrink-0" />
              <span className="truncate">{t(lang, 'loot_vault_btn')}</span>
            </button>

            <button
              type="button"
              disabled={autoEquipOn || busy || !compatible}
              onClick={() => commitAction('equip')}
              className="min-h-[38px] rounded-lg text-[11px] font-black disabled:opacity-45"
              style={{
                backgroundColor: '#4ade80',
                color: '#08120c',
              }}
            >
              {t(lang, 'loot_equip_big')}
            </button>
          </div>
        </div>

        {/* Compact Active Hero Selector HUD */}
        <div
          className="rounded-xl border px-2 py-1.5 max-w-full"
          style={{
            backgroundColor: 'rgba(10, 7, 18, 0.86)',
            borderColor: 'rgba(212, 175, 55, 0.35)',
          }}
        >
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {unlockedHeroes.map((hid) => {
              const h = save.heroes[hid];
              const isSelected = hid === hero.id;
              const isOnField = save.party.includes(hid);
              const hCompatible = isEquipmentCompatibleWithHero(item, h);
              const hCurId = h.equipment[item.slot];
              const hCurItem = hCurId ? save.inventory.items.find((i) => i.id === hCurId) ?? null : null;
              const hDelta = Math.round(
                getHeroClassEquipmentScore(item, hid, h, save.inventory.items) -
                  (hCurItem ? getHeroClassEquipmentScore(hCurItem, hid, h, save.inventory.items) : 0),
              );

              return (
                <button
                  key={hid}
                  type="button"
                  onClick={() => !autoEquipOn && setSelectedHeroId(hid)}
                  disabled={!hCompatible}
                  className="min-w-[54px] p-1 rounded-lg border flex flex-col items-center gap-0.5 shrink-0 transition-transform active:scale-95 disabled:opacity-40"
                  style={{
                    backgroundColor: isSelected ? 'rgba(212, 175, 55, 0.18)' : 'rgba(20, 15, 34, 0.8)',
                    borderColor: isSelected ? '#facc15' : 'rgba(255,255,255,0.14)',
                  }}
                >
                  <div className="relative">
                    <HeroPortrait heroId={hid} size={28} />
                    {isOnField && (
                      <span
                        title={t(lang, 'loot_on_field')}
                        className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border"
                        style={{backgroundColor: '#4ade80', borderColor: '#0a0712'}}
                      />
                    )}
                  </div>
                  <span
                    className="text-[9px] font-semibold truncate max-w-[50px] leading-none"
                    style={{color: isSelected ? '#facc15' : '#f1f5f9'}}
                  >
                    {HERO_DEFINITIONS[hid].name}
                  </span>
                  <span
                    className="text-[8.5px] font-mono-num font-bold leading-none"
                    style={{
                      color:
                        hDelta > 0 ? '#4ade80' : hDelta < 0 ? '#ef5b72' : '#94a3b8',
                    }}
                  >
                    {hCurItem ? (hDelta > 0 ? `+${hDelta}` : `${hDelta}`) : '+'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
