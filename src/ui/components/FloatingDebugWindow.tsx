import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Activity,
  Box,
  Bug,
  Camera,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  Eye,
  EyeOff,
  Gift,
  GripVertical,
  Heart,
  Layers,
  LayoutGrid,
  Minus,
  Package,
  PawPrint,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  Sparkles,
  Swords,
  Trash2,
  Tv,
  Upload,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {adProvider} from '../../ads/adService';
import type {AdMobDiagnostics} from '../../ads/admobProvider';
import {BALANCE} from '../../config/balance';
import {HERO_DEFINITIONS, HERO_IDS} from '../../config/heroes';
import {PET_DEFINITIONS} from '../../config/pets';
import type {CurrencyKey, HeroId, Rarity} from '../../core/types';
import {formatCompact} from '../../core/utils';
import {getUnclaimedMilestoneFloor} from '../../dungeon/dungeonSystem';
import type {useGameEngine} from '../../hooks/useGameEngine';
import type {OtaUpdaterState} from '../../hooks/useOtaUpdater';
import {exportSaveToJson} from '../../storage/saveService';

type DebugTab = 'all' | 'econ' | 'cmbt' | 'loot' | 'sys' | 'ads';

interface Point {
  x: number;
  y: number;
}

interface Size {
  w: number;
  h: number;
}

const STORAGE_KEYS = {
  chipPos: 'nw_debug_chip_pos',
  winPos: 'nw_debug_win_pos',
  winSize: 'nw_debug_win_size',
  chipVisible: 'nw_debug_chip_visible',
  ghost: 'nw_debug_win_ghost',
  snap1: 'nw_debug_snapshot_1',
  snap2: 'nw_debug_snapshot_2',
} as const;

const MIN_WIN_W = 264;
const MIN_WIN_H = 260;
const DEFAULT_WIN_W = 356;
const DEFAULT_WIN_H = 440;

const RARITIES: Rarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
  'mythic',
  'divine',
  'relic',
];

const ECON_MULTIPLIERS = [1, 10, 100] as const;

/** Temporarily always enabled in all builds (restore env/DEV gate before public release). */
export function isDebugPanelEnabled(): boolean {
  return true;
}

export function readDebugChipVisible(): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.chipVisible);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function writeDebugChipVisible(visible: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.chipVisible, String(visible));
  } catch {
    // Ignore storage errors
  }
}

function readStoredPoint(key: string): Point | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Point>;
    if (
      typeof parsed.x === 'number' &&
      Number.isFinite(parsed.x) &&
      typeof parsed.y === 'number' &&
      Number.isFinite(parsed.y)
    ) {
      return {x: parsed.x, y: parsed.y};
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeStoredPoint(key: string, pt: Point): void {
  try {
    window.localStorage.setItem(key, JSON.stringify({x: Math.round(pt.x), y: Math.round(pt.y)}));
  } catch {
    // Ignore storage errors
  }
}

function readStoredSize(key: string): Size | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Size>;
    if (
      typeof parsed.w === 'number' &&
      Number.isFinite(parsed.w) &&
      typeof parsed.h === 'number' &&
      Number.isFinite(parsed.h)
    ) {
      return {w: Math.max(MIN_WIN_W, parsed.w), h: Math.max(MIN_WIN_H, parsed.h)};
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeStoredSize(key: string, sz: Size): void {
  try {
    window.localStorage.setItem(key, JSON.stringify({w: Math.round(sz.w), h: Math.round(sz.h)}));
  } catch {
    // Ignore storage errors
  }
}

function readStoredBool(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === 'true';
  } catch {
    return fallback;
  }
}

function readSnapshotMeta(key: string): {floor: number; gold: number; savedAt: string} | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      json?: string;
      floor?: number;
      gold?: number;
      savedAt?: string;
    };
    if (!parsed.json) return null;
    return {
      floor: Number(parsed.floor) || 1,
      gold: Number(parsed.gold) || 0,
      savedAt: parsed.savedAt ?? '',
    };
  } catch {
    return null;
  }
}

function clampPoint(
  pt: Point,
  elWidth: number,
  elHeight: number,
  parentWidth: number,
  parentHeight: number,
  pad = 6,
): Point {
  const maxX = Math.max(pad, parentWidth - elWidth - pad);
  const maxY = Math.max(pad, parentHeight - elHeight - pad);
  return {
    x: Math.min(maxX, Math.max(pad, pt.x)),
    y: Math.min(maxY, Math.max(pad, pt.y)),
  };
}

function clampSize(
  sz: Size,
  origin: Point,
  parentWidth: number,
  parentHeight: number,
  pad = 6,
): Size {
  const maxW = Math.max(MIN_WIN_W, parentWidth - origin.x - pad);
  const maxH = Math.max(MIN_WIN_H, parentHeight - origin.y - pad);
  return {
    w: Math.min(maxW, Math.max(MIN_WIN_W, sz.w)),
    h: Math.min(maxH, Math.max(MIN_WIN_H, sz.h)),
  };
}

function formatCooldownShort(endsAt?: number): string {
  const diffMs = (endsAt ?? 0) - Date.now();
  if (diffMs <= 0) return 'READY';
  const mins = Math.ceil(diffMs / 60_000);
  if (mins >= 60) return `${Math.floor(mins / 60)}h${mins % 60}m`;
  return `${mins}m`;
}

export interface FloatingDebugWindowProps {
  engine: ReturnType<typeof useGameEngine>;
  ota?: OtaUpdaterState;
  containerRef: React.RefObject<HTMLElement | null>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chipVisible: boolean;
  onPreviewBiomeShift?: () => void;
  onResetCamera?: () => void;
}

export const FloatingDebugWindow: React.FC<FloatingDebugWindowProps> = ({
  engine,
  ota,
  containerRef,
  open,
  onOpenChange,
  chipVisible,
  onPreviewBiomeShift,
  onResetCamera,
}) => {
  const enabled = isDebugPanelEnabled();
  const [minimized, setMinimized] = useState(false);
  const [activeTab, setActiveTab] = useState<DebugTab>('all');
  const [mult, setMult] = useState<(typeof ECON_MULTIPLIERS)[number]>(1);
  const [ghost, setGhost] = useState<boolean>(() => readStoredBool(STORAGE_KEYS.ghost, false));
  const [floorInput, setFloorInput] = useState<string>(() =>
    String(engine.save.dungeon.currentFloor),
  );
  const [selectedHero, setSelectedHero] = useState<HeroId>('demirkan');
  const [heroLevelInput, setHeroLevelInput] = useState<string>('50');
  const [selectedRarity, setSelectedRarity] = useState<Rarity>('relic');
  const [adBusy, setAdBusy] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);
  const [clearOverflowArmed, setClearOverflowArmed] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [fpsStats, setFpsStats] = useState<{fps: number; ms: number}>({fps: 0, ms: 0});
  const [diag, setDiag] = useState<AdMobDiagnostics>(() => adProvider.getDiagnostics());
  const [snap1Meta, setSnap1Meta] = useState(() => readSnapshotMeta(STORAGE_KEYS.snap1));
  const [snap2Meta, setSnap2Meta] = useState(() => readSnapshotMeta(STORAGE_KEYS.snap2));
  const [chipPos, setChipPos] = useState<Point | null>(() => readStoredPoint(STORAGE_KEYS.chipPos));
  const [winPos, setWinPos] = useState<Point | null>(() => readStoredPoint(STORAGE_KEYS.winPos));
  const [winSize, setWinSize] = useState<Size | null>(() => readStoredSize(STORAGE_KEYS.winSize));

  const chipRef = useRef<HTMLButtonElement | null>(null);
  const winRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    target: 'chip' | 'win';
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);
  const resizeStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startW: number;
    startH: number;
    originX: number;
    originY: number;
    lastW: number;
    lastH: number;
  } | null>(null);

  // Live FPS / frame-time meter only while open & expanded (zero overhead when closed)
  useEffect(() => {
    if (!enabled || !open || minimized) return;
    let rafId = 0;
    let frames = 0;
    let start = performance.now();

    const tick = (now: number) => {
      frames += 1;
      const elapsed = now - start;
      if (elapsed >= 500) {
        const fps = Math.round((frames * 1000) / elapsed);
        const ms = Number((elapsed / Math.max(1, frames)).toFixed(1));
        setFpsStats({fps, ms});
        frames = 0;
        start = now;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [enabled, open, minimized]);

  // Disarm two-step confirmations after 3s
  useEffect(() => {
    if (!resetArmed) return;
    const t = window.setTimeout(() => setResetArmed(false), 3000);
    return () => window.clearTimeout(t);
  }, [resetArmed]);

  useEffect(() => {
    if (!clearOverflowArmed) return;
    const t = window.setTimeout(() => setClearOverflowArmed(false), 3000);
    return () => window.clearTimeout(t);
  }, [clearOverflowArmed]);

  // Refresh telemetry when opening
  useEffect(() => {
    if (open) {
      setFloorInput(String(engine.save.dungeon.currentFloor));
      setDiag(adProvider.getDiagnostics());
      setSnap1Meta(readSnapshotMeta(STORAGE_KEYS.snap1));
      setSnap2Meta(readSnapshotMeta(STORAGE_KEYS.snap2));
    }
  }, [open, engine.save.dungeon.currentFloor]);

  const computeDefaultLayout = useCallback(() => {
    const parent = containerRef.current;
    if (!parent) {
      return {pos: {x: 16, y: 60}, size: {w: DEFAULT_WIN_W, h: DEFAULT_WIN_H}};
    }
    const pr = parent.getBoundingClientRect();
    const w = Math.min(DEFAULT_WIN_W, Math.max(MIN_WIN_W, pr.width - 16));
    const h = Math.min(DEFAULT_WIN_H, Math.max(MIN_WIN_H, pr.height - 96));
    const pos = clampPoint(
      {x: (pr.width - w) / 2, y: Math.max(48, (pr.height - h) / 2 - 10)},
      w,
      h,
      pr.width,
      pr.height,
      6,
    );
    return {pos, size: {w, h}};
  }, [containerRef]);

  const ensureChipInBounds = useCallback(() => {
    const parent = containerRef.current;
    const chip = chipRef.current;
    if (!parent || !chip) return;
    const pr = parent.getBoundingClientRect();
    const cr = chip.getBoundingClientRect();
    setChipPos((prev) => {
      const base = prev ?? {x: pr.width - cr.width - 10, y: 86};
      return clampPoint(base, cr.width, cr.height, pr.width, pr.height, 6);
    });
  }, [containerRef]);

  const ensureWinInBounds = useCallback(() => {
    const parent = containerRef.current;
    if (!parent) return;
    const pr = parent.getBoundingClientRect();
    const defaults = computeDefaultLayout();
    const effectiveSize = winSize
      ? clampSize(winSize, {x: 6, y: 6}, pr.width, pr.height, 6)
      : defaults.size;
    const effectivePos = winPos
      ? clampPoint(winPos, effectiveSize.w, minimized ? 44 : effectiveSize.h, pr.width, pr.height, 6)
      : defaults.pos;
    const finalSize = clampSize(effectiveSize, effectivePos, pr.width, pr.height, 6);
    setWinPos(effectivePos);
    setWinSize(finalSize);
  }, [containerRef, computeDefaultLayout, minimized, winPos, winSize]);

  useEffect(() => {
    if (!enabled) return;
    const id = window.requestAnimationFrame(() => {
      if (chipVisible) ensureChipInBounds();
      if (open && (!winPos || !winSize)) ensureWinInBounds();
    });
    const onResize = () => {
      if (chipVisible) ensureChipInBounds();
      if (open) ensureWinInBounds();
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.cancelAnimationFrame(id);
      window.removeEventListener('resize', onResize);
    };
  }, [enabled, chipVisible, open, winPos, winSize, ensureChipInBounds, ensureWinInBounds]);

  const unlockedHeroesCount = useMemo(
    () => HERO_IDS.filter((id) => engine.save.heroes[id]?.unlocked).length,
    [engine.save.heroes],
  );
  const unlockedPetsCount = useMemo(
    () => PET_DEFINITIONS.filter((d) => engine.save.pets[d.id]?.unlocked).length,
    [engine.save.pets],
  );

  if (!enabled) return null;

  const beginDrag = (target: 'chip' | 'win', e: React.PointerEvent<HTMLElement>) => {
    const parent = containerRef.current;
    const el = target === 'chip' ? chipRef.current : winRef.current;
    if (!parent || !el) return;
    e.stopPropagation();

    const pr = parent.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const currentPos =
      target === 'chip'
        ? (chipPos ?? {x: er.left - pr.left, y: er.top - pr.top})
        : (winPos ?? {x: er.left - pr.left, y: er.top - pr.top});

    dragStateRef.current = {
      target,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: currentPos.x,
      originY: currentPos.y,
      lastX: currentPos.x,
      lastY: currentPos.y,
      moved: false,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Safe fallback
    }
  };

  const moveDrag = (e: React.PointerEvent<HTMLElement>) => {
    const ds = dragStateRef.current;
    if (!ds || ds.pointerId !== e.pointerId) return;
    const parent = containerRef.current;
    const el = ds.target === 'chip' ? chipRef.current : winRef.current;
    if (!parent || !el) return;

    const dx = e.clientX - ds.startClientX;
    const dy = e.clientY - ds.startClientY;
    if (!ds.moved && Math.hypot(dx, dy) > 6) ds.moved = true;
    if (!ds.moved) return;

    e.stopPropagation();
    const pr = parent.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const next = clampPoint(
      {x: ds.originX + dx, y: ds.originY + dy},
      er.width,
      er.height,
      pr.width,
      pr.height,
      6,
    );
    ds.lastX = next.x;
    ds.lastY = next.y;
    if (ds.target === 'chip') setChipPos(next);
    else setWinPos(next);
  };

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    const ds = dragStateRef.current;
    if (!ds || ds.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Safe fallback
    }

    if (ds.target === 'chip') {
      if (ds.moved) {
        writeStoredPoint(STORAGE_KEYS.chipPos, {x: ds.lastX, y: ds.lastY});
      } else {
        onOpenChange(!open);
        if (!open) setMinimized(false);
      }
    } else if (ds.moved) {
      writeStoredPoint(STORAGE_KEYS.winPos, {x: ds.lastX, y: ds.lastY});
    }
  };

  const beginResize = (e: React.PointerEvent<HTMLElement>) => {
    const parent = containerRef.current;
    const win = winRef.current;
    if (!parent || !win) return;
    e.stopPropagation();

    const pr = parent.getBoundingClientRect();
    const wr = win.getBoundingClientRect();
    const origin = winPos ?? {x: wr.left - pr.left, y: wr.top - pr.top};
    const startW = winSize?.w ?? wr.width;
    const startH = winSize?.h ?? wr.height;

    resizeStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startW,
      startH,
      originX: origin.x,
      originY: origin.y,
      lastW: startW,
      lastH: startH,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Safe fallback
    }
  };

  const moveResize = (e: React.PointerEvent<HTMLElement>) => {
    const rs = resizeStateRef.current;
    if (!rs || rs.pointerId !== e.pointerId) return;
    const parent = containerRef.current;
    if (!parent) return;
    e.stopPropagation();

    const pr = parent.getBoundingClientRect();
    const next = clampSize(
      {
        w: rs.startW + (e.clientX - rs.startClientX),
        h: rs.startH + (e.clientY - rs.startClientY),
      },
      {x: rs.originX, y: rs.originY},
      pr.width,
      pr.height,
      6,
    );
    rs.lastW = next.w;
    rs.lastH = next.h;
    setWinSize(next);
  };

  const endResize = (e: React.PointerEvent<HTMLElement>) => {
    const rs = resizeStateRef.current;
    if (!rs || rs.pointerId !== e.pointerId) return;
    resizeStateRef.current = null;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Safe fallback
    }
    writeStoredSize(STORAGE_KEYS.winSize, {w: rs.lastW, h: rs.lastH});
  };

  const handleResetLayout = () => {
    const defaults = computeDefaultLayout();
    setMinimized(false);
    setWinPos(defaults.pos);
    setWinSize(defaults.size);
    writeStoredPoint(STORAGE_KEYS.winPos, defaults.pos);
    writeStoredSize(STORAGE_KEYS.winSize, defaults.size);
    engine.pushToast('Debug: Window size & position reset.', 'info');
  };

  const addCurrency = (key: CurrencyKey, baseAmount: number) => {
    engine.debugAddCurrency(key, baseAmount * mult);
  };

  const applyFloorJump = (nextFloor: number) => {
    const safe = Math.max(1, Math.floor(nextFloor));
    setFloorInput(String(safe));
    engine.debugSetFloor(safe);
  };

  const toggleGhost = () => {
    setGhost((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEYS.ghost, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const saveSnapshot = (slot: 1 | 2) => {
    const key = slot === 1 ? STORAGE_KEYS.snap1 : STORAGE_KEYS.snap2;
    const json = exportSaveToJson(engine.save);
    const meta = {
      floor: engine.save.dungeon.currentFloor,
      gold: engine.save.economy.currencies.gold,
      savedAt: new Date().toTimeString().slice(0, 5),
    };
    try {
      window.localStorage.setItem(key, JSON.stringify({json, ...meta}));
      if (slot === 1) setSnap1Meta(meta);
      else setSnap2Meta(meta);
      engine.pushToast(`Debug: Saved Snapshot ${slot} (F${meta.floor}).`, 'heal');
    } catch {
      engine.pushToast(`Debug: Snapshot ${slot} storage full.`, 'danger');
    }
  };

  const loadSnapshot = (slot: 1 | 2) => {
    const key = slot === 1 ? STORAGE_KEYS.snap1 : STORAGE_KEYS.snap2;
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {json?: string};
      if (!parsed.json) return;
      engine.importSaveJson(parsed.json);
    } catch {
      engine.pushToast(`Debug: Snapshot ${slot} load failed.`, 'danger');
    }
  };

  const refreshDiag = () => setDiag(adProvider.getDiagnostics());

  const runAdTest = async (label: string, fn: () => Promise<string | boolean | void>) => {
    if (adBusy) return;
    setAdBusy(true);
    try {
      const res = await fn();
      refreshDiag();
      engine.pushToast(`AdMob ${label}: ${res === undefined ? 'done' : String(res)}`, 'info');
    } catch {
      refreshDiag();
      engine.pushToast(`AdMob ${label}: error`, 'info');
    } finally {
      setAdBusy(false);
    }
  };

  const flag = (ok: boolean) => (ok ? 'OK' : 'NO');

  const tabs: {id: DebugTab; label: string; icon: React.ComponentType<{className?: string}>}[] = [
    {id: 'all', label: 'All', icon: LayoutGrid},
    {id: 'econ', label: 'Econ', icon: Coins},
    {id: 'cmbt', label: 'Cmbt', icon: Swords},
    {id: 'loot', label: 'Loot', icon: Package},
    {id: 'sys', label: 'Sys', icon: Sliders},
    {id: 'ads', label: 'Ads', icon: Tv},
  ];

  const showEcon = activeTab === 'all' || activeTab === 'econ';
  const showCmbt = activeTab === 'all' || activeTab === 'cmbt';
  const showLoot = activeTab === 'all' || activeTab === 'loot';
  const showSys = activeTab === 'all' || activeTab === 'sys';
  const showAds = activeTab === 'all' || activeTab === 'ads';

  const currentFloor = engine.save.dungeon.currentFloor;
  const pvpStatus = formatCooldownShort(engine.save.pvp.chestCooldownEndsAt);
  const worldMode = engine.save.settings.dungeonWorldMode ?? 'voxel';
  const nextMilestone = getUnclaimedMilestoneFloor(engine.save.dungeon);
  const overflowCount = engine.save.inventory.overflowQueue.length;
  const pendingDeckCount = engine.save.inventory.pendingLootQueue?.length ?? 0;

  return (
    <>
      {/* Draggable Floating Debug Trigger Chip */}
      {chipVisible && (
        <button
          ref={chipRef}
          type="button"
          onPointerDown={(e) => beginDrag('chip', e)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          aria-label={open ? 'Close floating debug window' : 'Open floating debug window'}
          title="Debug (drag to move, tap to toggle)"
          className="nw-hud absolute z-40 px-2.5 py-1.5 rounded-xl text-[10px] font-bold tracking-wide flex items-center gap-1.5 touch-none select-none cursor-grab active:cursor-grabbing backdrop-blur-md transition-colors"
          style={{
            left: chipPos ? `${chipPos.x}px` : undefined,
            top: chipPos ? `${chipPos.y}px` : '86px',
            right: chipPos ? undefined : '10px',
            borderColor: open ? 'var(--nw-accent)' : 'var(--nw-border-strong)',
            color: open ? 'var(--nw-accent)' : 'var(--nw-text)',
            boxShadow: 'var(--nw-shadow)',
          }}
        >
          <Bug className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--nw-accent)'}} />
          <span>Debug</span>
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{
              backgroundColor:
                engine.debugGodMode || engine.debugSpeedOverride
                  ? 'var(--nw-heal)'
                  : open
                    ? 'var(--nw-heal)'
                    : 'var(--nw-accent)',
            }}
          />
        </button>
      )}

      {/* Draggable & Resizable Floating Debug Window */}
      {open && (
        <div
          ref={winRef}
          role="dialog"
          aria-label="Dev Debug Window"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="nw-hud absolute z-50 rounded-2xl flex flex-col overflow-hidden backdrop-blur-md select-none transition-opacity duration-150"
          style={{
            left: winPos ? `${winPos.x}px` : '50%',
            top: winPos ? `${winPos.y}px` : '50%',
            transform: winPos ? undefined : 'translate(-50%, -50%)',
            width: winSize ? `${winSize.w}px` : `min(calc(100% - 16px), ${DEFAULT_WIN_W}px)`,
            height: minimized ? 'auto' : winSize ? `${winSize.h}px` : `${DEFAULT_WIN_H}px`,
            maxWidth: 'calc(100% - 12px)',
            maxHeight: 'calc(100% - 12px)',
            borderColor: 'var(--nw-border-strong)',
            boxShadow: 'var(--nw-shadow)',
            opacity: ghost ? 0.72 : 0.96,
          }}
        >
          {/* Draggable Title & Window Controls Bar */}
          <div
            onPointerDown={(e) => beginDrag('win', e)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="px-2.5 py-2 flex items-center justify-between gap-2 border-b touch-none cursor-grab active:cursor-grabbing shrink-0"
            style={{
              backgroundColor: 'var(--nw-bg-elevated)',
              borderColor: 'var(--nw-border)',
            }}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <GripVertical className="w-3.5 h-3.5 shrink-0 opacity-60" />
              <Bug className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--nw-accent)'}} />
              <span
                className="font-display text-[11px] font-bold tracking-wider truncate"
                style={{color: 'var(--nw-text)'}}
              >
                DEBUG
              </span>
              {engine.debugGodMode && (
                <span
                  className="px-1 py-0.5 rounded text-[8.5px] font-mono-num font-bold leading-none"
                  style={{backgroundColor: 'var(--nw-heal)', color: '#0b1912'}}
                >
                  GOD
                </span>
              )}
              {engine.debugSpeedOverride && (
                <span
                  className="px-1 py-0.5 rounded text-[8.5px] font-mono-num font-bold leading-none"
                  style={{backgroundColor: 'var(--nw-accent)', color: 'var(--nw-accent-text)'}}
                >
                  {engine.debugSpeedOverride}x
                </span>
              )}
            </div>

            <div
              className="flex items-center gap-0.5 shrink-0"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={handleResetLayout}
                aria-label="Reset debug window size and position"
                title="Reset size & position"
                className="w-6 h-6 rounded-lg flex items-center justify-center transition-colors hover:bg-white/10"
                style={{color: 'var(--nw-text-muted)'}}
              >
                <RotateCcw className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setMinimized((m) => !m)}
                aria-label={minimized ? 'Expand debug window' : 'Minimize debug window'}
                title={minimized ? 'Expand' : 'Minimize'}
                className="w-6 h-6 rounded-lg flex items-center justify-center transition-colors hover:bg-white/10"
                style={{color: 'var(--nw-text-muted)'}}
              >
                {minimized ? <Plus className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Close debug window"
                title="Close"
                className="w-6 h-6 rounded-lg flex items-center justify-center transition-colors hover:bg-white/10"
                style={{color: 'var(--nw-text-muted)'}}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!minimized && (
            <>
              {/* Icon + Short Label Compact Scrollable Tabs */}
              <div
                className="px-2 pt-2 pb-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar border-b shrink-0"
                style={{borderColor: 'var(--nw-border)'}}
              >
                {tabs.map(({id, label, icon: Icon}) => {
                  const active = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setActiveTab(id);
                        if (id === 'ads') refreshDiag();
                      }}
                      className="flex-1 min-w-[46px] py-1 px-1.5 rounded-lg text-[9.5px] font-bold tracking-wide flex items-center justify-center gap-1 transition-colors border whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: active ? 'var(--nw-accent)' : 'var(--nw-bg-elevated)',
                        color: active ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                        borderColor: active ? 'var(--nw-accent)' : 'var(--nw-border)',
                      }}
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Wide Live Telemetry & FPS Bar */}
              <div
                className="mx-2 mt-2 px-2 py-1 rounded-lg border flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[9.5px] font-mono-num shrink-0"
                style={{
                  backgroundColor: 'var(--nw-bg-elevated)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text-muted)',
                }}
              >
                <strong style={{color: 'var(--nw-accent)'}}>F{currentFloor}</strong>
                <span>G:{formatCompact(engine.save.economy.currencies.gold)}</span>
                <span>H:{unlockedHeroesCount}/8</span>
                <span>P:{unlockedPetsCount}/{PET_DEFINITIONS.length}</span>
                <span style={{color: pvpStatus === 'READY' ? 'var(--nw-heal)' : 'var(--nw-accent)'}}>
                  PvP:{pvpStatus}
                </span>
                <span
                  className="flex items-center gap-0.5"
                  style={{
                    color:
                      fpsStats.fps === 0
                        ? 'var(--nw-text-muted)'
                        : fpsStats.fps >= 50
                          ? 'var(--nw-heal)'
                          : fpsStats.fps >= 30
                            ? 'var(--nw-accent)'
                            : 'var(--nw-danger)',
                  }}
                >
                  <Activity className="w-2.5 h-2.5" />
                  {fpsStats.fps}fps {fpsStats.ms}ms
                </span>
              </div>

              {/* Scrollable Flexible Tool Body */}
              <div className="nw-scroll flex-1 min-h-0 p-2 space-y-2.5 overflow-y-auto text-[10.5px]">
                {/* ECONOMY */}
                {showEcon && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span
                        className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider"
                        style={{color: 'var(--nw-accent)'}}
                      >
                        <Coins className="w-3 h-3" />
                        Economy &amp; Boxes
                      </span>
                      <div className="flex items-center gap-1">
                        {ECON_MULTIPLIERS.map((m) => {
                          const active = mult === m;
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setMult(m)}
                              className="px-1.5 py-0.5 rounded text-[9.5px] font-mono-num font-bold border"
                              style={{
                                backgroundColor: active ? 'var(--nw-accent)' : 'transparent',
                                color: active ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                                borderColor: active ? 'var(--nw-accent)' : 'var(--nw-border)',
                              }}
                            >
                              ×{m}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => addCurrency('gold', 50_000)}
                        className="nw-btn-secondary py-1.5 px-2 rounded-lg text-[10px] font-mono-num"
                      >
                        +{formatCompact(50_000 * mult)} Gold
                      </button>
                      <button
                        type="button"
                        onClick={() => addCurrency('gems', 1_000)}
                        className="nw-btn-secondary py-1.5 px-2 rounded-lg text-[10px] font-mono-num"
                      >
                        +{formatCompact(1_000 * mult)} Gems
                      </button>
                      <button
                        type="button"
                        onClick={() => addCurrency('heroShards', 100)}
                        className="nw-btn-secondary py-1.5 px-2 rounded-lg text-[10px] font-mono-num"
                      >
                        +{formatCompact(100 * mult)} Shards
                      </button>
                      <button
                        type="button"
                        onClick={() => addCurrency('runeStones', 50)}
                        className="nw-btn-secondary py-1.5 px-2 rounded-lg text-[10px] font-mono-num"
                      >
                        +{formatCompact(50 * mult)} Runes
                      </button>
                      <button
                        type="button"
                        onClick={() => addCurrency('pvpTokens', 200)}
                        className="nw-btn-secondary py-1.5 px-2 rounded-lg text-[10px] font-mono-num"
                      >
                        +{formatCompact(200 * mult)} PvP
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugAddHeroBoxes(10)}
                        className="nw-btn-primary py-1.5 px-2 rounded-lg text-[10px] font-mono-num flex items-center justify-center gap-1"
                      >
                        <Gift className="w-3 h-3" />
                        +10 Boxes ({engine.save.heroBoxes})
                      </button>
                    </div>
                  </div>
                )}

                {/* COMBAT & WORLD */}
                {showCmbt && (
                  <div
                    className={`space-y-2 ${activeTab === 'all' ? 'pt-2 border-t' : ''}`}
                    style={{borderColor: 'var(--nw-border)'}}
                  >
                    <div
                      className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider"
                      style={{color: 'var(--nw-accent)'}}
                    >
                      <Swords className="w-3 h-3" />
                      Combat &amp; Floor
                    </div>

                    {/* Transient Cheats: God Mode + 5x/10x Speed Override */}
                    <div className="grid grid-cols-4 gap-1">
                      <button
                        type="button"
                        onClick={() => engine.debugToggleGodMode()}
                        className="py-1.5 rounded-lg text-[9.5px] font-bold border flex items-center justify-center gap-0.5"
                        style={{
                          backgroundColor: engine.debugGodMode
                            ? 'var(--nw-heal)'
                            : 'var(--nw-bg-elevated)',
                          color: engine.debugGodMode ? '#0b1912' : 'var(--nw-text)',
                          borderColor: engine.debugGodMode
                            ? 'var(--nw-heal)'
                            : 'var(--nw-border)',
                        }}
                      >
                        <Shield className="w-2.5 h-2.5" />
                        God
                      </button>
                      {([null, 5, 10] as const).map((sp) => {
                        const active = engine.debugSpeedOverride === sp;
                        return (
                          <button
                            key={String(sp)}
                            type="button"
                            onClick={() => engine.debugSetSpeedOverride(sp)}
                            className="py-1.5 rounded-lg text-[9.5px] font-mono-num font-bold border"
                            style={{
                              backgroundColor: active
                                ? 'var(--nw-accent)'
                                : 'var(--nw-bg-elevated)',
                              color: active ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                              borderColor: active ? 'var(--nw-accent)' : 'var(--nw-border)',
                            }}
                          >
                            {sp ? `${sp}x` : '1x'}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => engine.debugKillWave()}
                        className="nw-btn-primary py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1"
                      >
                        <Zap className="w-3 h-3" />
                        Kill Wave
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugFullHealAndUlt()}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1"
                        style={{color: 'var(--nw-heal)'}}
                      >
                        <Heart className="w-3 h-3" />
                        Full HP / Ult
                      </button>
                    </div>

                    {/* Inline Floor Jump Control */}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => applyFloorJump(currentFloor - 10)}
                        className="nw-btn-secondary px-2 py-1.5 rounded-lg text-[10px] font-mono-num"
                      >
                        -10
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={floorInput}
                        onChange={(e) => setFloorInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') applyFloorJump(Number(floorInput) || currentFloor);
                        }}
                        aria-label="Target floor"
                        className="flex-1 min-w-0 nw-panel-elevated px-2 py-1 rounded-lg text-[10.5px] font-mono-num text-center"
                      />
                      <button
                        type="button"
                        onClick={() => applyFloorJump(Number(floorInput) || currentFloor)}
                        className="nw-btn-primary px-2.5 py-1.5 rounded-lg text-[10px]"
                      >
                        Go
                      </button>
                      <button
                        type="button"
                        onClick={() => applyFloorJump(currentFloor + 10)}
                        className="nw-btn-secondary px-2 py-1.5 rounded-lg text-[10px] font-mono-num"
                      >
                        +10
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyFloorJump(10)}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px]"
                      >
                        Floor 10 (Boss)
                      </button>
                      <button
                        type="button"
                        onClick={() => applyFloorJump(100)}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px]"
                      >
                        Floor 100 (Major)
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugUnlockAllHeroes()}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1"
                      >
                        <Users className="w-3 h-3" />
                        Unlock 8
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugSimulateDefeat()}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px]"
                      >
                        Sim Defeat
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugSimulateOffline(90)}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px]"
                      >
                        Sim 90m Off
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugSimulateOffline(24 * 60)}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px]"
                      >
                        Sim 24h Off
                      </button>
                    </div>

                    {/* Hero Level Selector */}
                    <div className="flex items-center gap-1">
                      <select
                        value={selectedHero}
                        onChange={(e) => setSelectedHero(e.target.value as HeroId)}
                        aria-label="Select hero"
                        className="flex-1 min-w-0 nw-panel-elevated px-1.5 py-1.5 rounded-lg text-[10px]"
                      >
                        {HERO_IDS.map((id) => (
                          <option key={id} value={id}>
                            {HERO_DEFINITIONS[id].name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={BALANCE.maxHeroLevel}
                        value={heroLevelInput}
                        onChange={(e) => setHeroLevelInput(e.target.value)}
                        aria-label="Hero level"
                        className="w-12 nw-panel-elevated px-1 py-1 rounded-lg text-[10px] font-mono-num text-center"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          engine.debugSetHeroLevel(selectedHero, Number(heroLevelInput) || 50)
                        }
                        className="nw-btn-secondary px-2 py-1.5 rounded-lg text-[10px]"
                      >
                        Set
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHeroLevelInput(String(BALANCE.maxHeroLevel));
                          engine.debugSetHeroLevel(selectedHero, BALANCE.maxHeroLevel);
                        }}
                        className="nw-btn-secondary px-2 py-1.5 rounded-lg text-[10px]"
                      >
                        Max
                      </button>
                    </div>
                  </div>
                )}

                {/* LOOT, PETS & QUESTS */}
                {showLoot && (
                  <div
                    className={`space-y-2 ${activeTab === 'all' ? 'pt-2 border-t' : ''}`}
                    style={{borderColor: 'var(--nw-border)'}}
                  >
                    <div
                      className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider"
                      style={{color: 'var(--nw-accent)'}}
                    >
                      <span className="flex items-center gap-1">
                        <Package className="w-3 h-3" />
                        Pets, Loot &amp; Quests
                      </span>
                      <span className="font-mono-num text-[9px]" style={{color: 'var(--nw-text-muted)'}}>
                        Deck:{pendingDeckCount} · Ovf:{overflowCount}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => engine.debugUnlockAllPets()}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1"
                      >
                        <PawPrint className="w-3 h-3" />
                        Unlock Pets
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugLevelUpAllPets(5)}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px]"
                      >
                        Pets +5 Lv
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugAddPendingLootDeck(10)}
                        className="nw-btn-primary py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1"
                      >
                        <Layers className="w-3 h-3" />
                        +10 Loot Deck
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugCompleteAllQuests()}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1"
                        style={{color: 'var(--nw-heal)'}}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Complete Quests
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugFillOverflow(6)}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px]"
                      >
                        Fill Overflow +6
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!clearOverflowArmed) {
                            setClearOverflowArmed(true);
                            return;
                          }
                          setClearOverflowArmed(false);
                          engine.debugClearOverflow();
                        }}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1"
                        style={{color: 'var(--nw-danger)'}}
                      >
                        <Trash2 className="w-3 h-3" />
                        {clearOverflowArmed ? 'Confirm?' : 'Clear Overflow'}
                      </button>
                    </div>

                    {/* Gear Spawner */}
                    <div className="flex items-center gap-1">
                      <select
                        value={selectedRarity}
                        onChange={(e) => setSelectedRarity(e.target.value as Rarity)}
                        aria-label="Select rarity"
                        className="flex-1 min-w-0 nw-panel-elevated px-1.5 py-1.5 rounded-lg text-[10px] capitalize"
                      >
                        {RARITIES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => engine.debugGenerateGear(selectedRarity)}
                        className="nw-btn-primary px-2.5 py-1.5 rounded-lg text-[10px] flex items-center gap-1 shrink-0"
                      >
                        <Shield className="w-3 h-3" />
                        Spawn Gear
                      </button>
                    </div>
                  </div>
                )}

                {/* SYSTEM: VOXEL, BIOME, OTA, SNAPSHOTS, IMPORT, TUTORIAL */}
                {showSys && (
                  <div
                    className={`space-y-2 ${activeTab === 'all' ? 'pt-2 border-t' : ''}`}
                    style={{borderColor: 'var(--nw-border)'}}
                  >
                    <div
                      className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider"
                      style={{color: 'var(--nw-accent)'}}
                    >
                      <Sliders className="w-3 h-3" />
                      World, OTA &amp; Save
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={!onPreviewBiomeShift}
                        onClick={() => onPreviewBiomeShift?.()}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1 disabled:opacity-40"
                      >
                        <Sparkles className="w-3 h-3" />
                        Biome Shift
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          engine.setSetting(
                            'dungeonWorldMode',
                            worldMode === 'classic' ? 'voxel' : 'classic',
                          )
                        }
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1"
                      >
                        <Box className="w-3 h-3" />
                        {worldMode === 'classic' ? 'To Voxel' : 'To Classic'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onResetCamera?.()}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1"
                      >
                        <Camera className="w-3 h-3" />
                        Reset Cam
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugResetTutorial()}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px]"
                      >
                        Reset Tutorial
                      </button>
                    </div>

                    {/* OTA Controls */}
                    {ota && (
                      <div
                        className="p-2 rounded-lg border space-y-1.5"
                        style={{
                          backgroundColor: 'var(--nw-bg-elevated)',
                          borderColor: 'var(--nw-border)',
                        }}
                      >
                        <div className="flex items-center justify-between text-[9.5px] font-mono-num">
                          <span className="font-bold" style={{color: 'var(--nw-text)'}}>
                            OTA v{ota.diagnostics.activeVersion}
                          </span>
                          <span style={{color: 'var(--nw-accent)'}}>
                            {ota.status} · {ota.logs.length} logs
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => void ota.checkForUpdates({manual: true})}
                            className="nw-btn-secondary py-1 rounded text-[9.5px] flex items-center justify-center gap-1"
                          >
                            <RefreshCw className="w-2.5 h-2.5" />
                            Check OTA
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void ota.copyDiagnostics().then((ok) => {
                                engine.pushToast(
                                  ok ? 'OTA log copied.' : 'Copy failed.',
                                  ok ? 'info' : 'danger',
                                );
                              });
                            }}
                            className="nw-btn-secondary py-1 rounded text-[9.5px] flex items-center justify-center gap-1"
                          >
                            <Copy className="w-2.5 h-2.5" />
                            Copy OTA Log
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Save Snapshots (Slot 1 & Slot 2) */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {([1, 2] as const).map((slot) => {
                        const meta = slot === 1 ? snap1Meta : snap2Meta;
                        return (
                          <div
                            key={slot}
                            className="p-1.5 rounded-lg border space-y-1"
                            style={{borderColor: 'var(--nw-border)'}}
                          >
                            <div
                              className="flex items-center justify-between text-[9px] font-mono-num"
                              style={{color: 'var(--nw-text-muted)'}}
                            >
                              <strong style={{color: 'var(--nw-text)'}}>Slot {slot}</strong>
                              <span>{meta ? `F${meta.floor} ${meta.savedAt}` : 'Empty'}</span>
                            </div>
                            <div className="grid grid-cols-2 gap-1">
                              <button
                                type="button"
                                onClick={() => saveSnapshot(slot)}
                                className="nw-btn-secondary py-1 rounded text-[9px] flex items-center justify-center gap-0.5"
                              >
                                <Save className="w-2.5 h-2.5" />
                                Save
                              </button>
                              <button
                                type="button"
                                disabled={!meta}
                                onClick={() => loadSnapshot(slot)}
                                className="nw-btn-secondary py-1 rounded text-[9px] flex items-center justify-center gap-0.5 disabled:opacity-40"
                              >
                                <Download className="w-2.5 h-2.5" />
                                Load
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Import Save JSON Toggle */}
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => setImportOpen((o) => !o)}
                        className="nw-btn-secondary w-full py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1"
                      >
                        <Upload className="w-3 h-3" />
                        {importOpen ? 'Hide Save JSON Import' : 'Import Save JSON'}
                      </button>
                      {importOpen && (
                        <div className="space-y-1">
                          <textarea
                            rows={2}
                            value={importText}
                            onChange={(e) => setImportText(e.target.value)}
                            placeholder="Paste save JSON..."
                            className="w-full nw-panel-elevated rounded-lg p-1.5 text-[9.5px] font-mono-num"
                          />
                          <button
                            type="button"
                            disabled={!importText.trim()}
                            onClick={() => {
                              if (engine.importSaveJson(importText)) {
                                setImportText('');
                                setImportOpen(false);
                              }
                            }}
                            className="nw-btn-primary w-full py-1 rounded text-[10px] disabled:opacity-40"
                          >
                            Apply JSON
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* PVP, BUTTERFLY, MILESTONES & ADMOB */}
                {showAds && (
                  <div
                    className={`space-y-2 ${activeTab === 'all' ? 'pt-2 border-t' : ''}`}
                    style={{borderColor: 'var(--nw-border)'}}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider"
                        style={{color: 'var(--nw-accent)'}}
                      >
                        <Tv className="w-3 h-3" />
                        PvP &amp; AdMob
                      </span>
                      <span
                        className="text-[9.5px] font-mono-num font-bold"
                        style={{color: diag.isTesting ? 'var(--nw-accent)' : 'var(--nw-heal)'}}
                      >
                        {diag.isTesting ? 'TEST' : 'LIVE'} ·{' '}
                        {adProvider.isLiveNative ? 'Native' : 'Web'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => engine.debugSetPvPChests(0)}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px]"
                      >
                        PvP Chests 0/5
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugSetPvPChests(5)}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px]"
                        style={{color: 'var(--nw-accent)'}}
                      >
                        PvP Chests 5/5 (CD)
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugSpawnAdButterfly()}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px]"
                        style={{color: 'var(--nw-heal)'}}
                      >
                        Spawn Butterfly
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target =
                            nextMilestone ??
                            Math.max(10, Math.floor(currentFloor / 10) * 10 || 10);
                          engine.claimMilestoneReward(target);
                        }}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1"
                      >
                        <Gift className="w-3 h-3" />
                        Claim F{nextMilestone ?? Math.max(10, Math.floor(currentFloor / 10) * 10 || 10)}
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.debugResetPvPCooldown()}
                        className="col-span-2 nw-btn-secondary py-1.5 rounded-lg text-[10px]"
                        style={{color: 'var(--nw-accent)'}}
                      >
                        Reset PvP Cooldown &amp; Chests
                      </button>
                    </div>

                    <div
                      className="grid grid-cols-3 gap-x-1.5 gap-y-0.5 text-[9.5px] font-mono-num"
                      style={{color: 'var(--nw-text-muted)'}}
                    >
                      <span>SDK:{diag.initialized ? 'YES' : 'NO'}</span>
                      <span>AppID:{flag(adProvider.configured.appId)}</span>
                      <span>Open:{flag(adProvider.configured.appOpen)}</span>
                      <span>Ban:{flag(adProvider.configured.banner)}</span>
                      <span>Rew:{flag(adProvider.configured.rewarded)}</span>
                      <span>PvP:{flag(adProvider.configured.pvpCooldownReducer)}</span>
                    </div>

                    <div
                      className="text-[9.5px] font-mono-num break-all px-2 py-1 rounded border"
                      style={{borderColor: 'var(--nw-border)', color: 'var(--nw-text-muted)'}}
                    >
                      {diag.lastEvent}
                      {diag.lastError ? ` (${diag.lastError})` : ''}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={adBusy}
                        onClick={() => void runAdTest('Init', () => adProvider.initialize())}
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] disabled:opacity-50"
                      >
                        Init SDK
                      </button>
                      <button
                        type="button"
                        disabled={adBusy}
                        onClick={() =>
                          void runAdTest('AppOpen', () => adProvider.showAppOpen(Date.now(), true))
                        }
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] disabled:opacity-50"
                      >
                        App Open
                      </button>
                      <button
                        type="button"
                        disabled={adBusy}
                        onClick={() =>
                          void runAdTest('Banner', () =>
                            diag.bannerVisible
                              ? adProvider.hideBanner()
                              : adProvider.showBanner('equipment'),
                          )
                        }
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] disabled:opacity-50"
                      >
                        {diag.bannerVisible ? 'Hide Banner' : 'Test Banner'}
                      </button>
                      <button
                        type="button"
                        disabled={adBusy}
                        onClick={() =>
                          void runAdTest('Rewarded', () => adProvider.showRewarded('ad_butterfly'))
                        }
                        className="nw-btn-secondary py-1.5 rounded-lg text-[10px] disabled:opacity-50"
                      >
                        Rewarded
                      </button>
                      <button
                        type="button"
                        disabled={adBusy}
                        onClick={() =>
                          void runAdTest('PvP RI', () =>
                            adProvider.showRewarded('pvp_chest_cooldown'),
                          )
                        }
                        className="col-span-2 nw-btn-secondary py-1.5 rounded-lg text-[10px] disabled:opacity-50"
                      >
                        Test PvP Rewarded Interstitial
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Bar + Corner Resize Grip */}
              <div
                className="relative px-2 py-1.5 pr-7 border-t flex items-center gap-1.5 shrink-0"
                style={{
                  backgroundColor: 'var(--nw-bg-elevated)',
                  borderColor: 'var(--nw-border)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    const json = exportSaveToJson(engine.save);
                    navigator.clipboard?.writeText(json);
                    engine.pushToast('Save JSON copied.', 'info');
                  }}
                  className="nw-btn-secondary flex-1 py-1.5 rounded-lg text-[10px] flex items-center justify-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  Copy Save
                </button>
                <button
                  type="button"
                  onClick={toggleGhost}
                  aria-label={ghost ? 'Solid window' : 'Translucent window'}
                  title={ghost ? 'Switch to solid' : 'Switch to translucent'}
                  className="nw-btn-secondary px-2 py-1.5 rounded-lg text-[10px] flex items-center gap-1"
                >
                  {ghost ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  {ghost ? 'Solid' : 'Ghost'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!resetArmed) {
                      setResetArmed(true);
                      return;
                    }
                    setResetArmed(false);
                    engine.wipeSave();
                  }}
                  className="nw-btn-secondary px-2 py-1.5 rounded-lg text-[10px] flex items-center gap-1"
                  style={{color: 'var(--nw-danger)'}}
                >
                  <RotateCcw className="w-3 h-3" />
                  {resetArmed ? 'Confirm?' : 'Reset'}
                </button>

                {/* Bottom-Right Corner Resize Handle */}
                <button
                  type="button"
                  onPointerDown={beginResize}
                  onPointerMove={moveResize}
                  onPointerUp={endResize}
                  onPointerCancel={endResize}
                  aria-label="Resize debug window"
                  title="Drag corner to resize"
                  className="absolute right-0.5 bottom-0.5 w-6 h-6 flex items-end justify-end p-1 touch-none cursor-nwse-resize opacity-70 hover:opacity-100"
                  style={{color: 'var(--nw-accent)'}}
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                    <path
                      d="M9 1L1 9M9 5L5 9M9 8.5L8.5 9"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
};
