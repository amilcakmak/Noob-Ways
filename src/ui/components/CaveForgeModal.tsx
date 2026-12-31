import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Flame, Hammer, Sparkles, X} from 'lucide-react';
import {RARITY_ORDER} from '../../config/balance';
import type {EquipmentItem, Rarity} from '../../core/types';
import {formatCompact} from '../../core/utils';
import {
  buildSynthesisPreview,
  getCubeXpForNextLevel,
  getNextRarity,
  getUpgradeCost,
  type SynthesisMode,
} from '../../equipment/equipmentSystem';
import {computeItemEffectiveStats} from '../../heroes/heroSystem';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {getEquippedItemIds, isItemProtected} from '../../inventory/inventorySystem';
import {t} from '../../localization';
import {CaveForgeScene, playAnvilClang, type ForgeAnimPhase} from '../../rendering/caveForgeScene';
import {RARITY_COLORS} from '../../themes';
import {EquipmentSlotSvg} from './LootCardDeckOverlay';

export interface CaveForgeModalProps {
  open: boolean;
  engine: ReturnType<typeof useGameEngine>;
  initialMode?: 'synthesis' | 'upgrade';
  initialRarity?: Rarity;
  initialItemId?: string | null;
  onClose: () => void;
}

interface ForgeResultSnapshot {
  kind: 'synthesis' | 'upgrade';
  item: EquipmentItem;
  jumpedTwoTiers?: boolean;
  cubeXpGain?: number;
}

export const CaveForgeModal: React.FC<CaveForgeModalProps> = ({
  open,
  engine,
  initialMode = 'synthesis',
  initialRarity,
  initialItemId = null,
  onClose,
}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const tr = lang === 'tr';

  const [mode, setMode] = useState<'synthesis' | 'upgrade'>(initialMode);
  const [synthMode, setSynthMode] = useState<SynthesisMode>(3);
  const [selectedRarity, setSelectedRarity] = useState<Rarity>(initialRarity ?? 'common');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(initialItemId);
  const [phase, setPhase] = useState<ForgeAnimPhase>('idle');
  const [result, setResult] = useState<ForgeResultSnapshot | null>(null);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<CaveForgeScene | null>(null);
  const forging = phase !== 'idle' && phase !== 'reveal';

  const equippedIds = useMemo(() => getEquippedItemIds(save.heroes), [save.heroes]);
  const vaultItems = useMemo(
    () => save.inventory.items.filter((i) => !equippedIds.has(i.id)),
    [save.inventory.items, equippedIds],
  );
  const upgradeableItems = useMemo(
    () => [...save.inventory.items].sort((a, b) => Number(equippedIds.has(b.id)) - Number(equippedIds.has(a.id))),
    [save.inventory.items, equippedIds],
  );
  const selectedItem = useMemo(
    () => upgradeableItems.find((i) => i.id === selectedItemId) ?? upgradeableItems[0] ?? null,
    [upgradeableItems, selectedItemId],
  );

  const preview = useMemo(
    () => buildSynthesisPreview(save.inventory.items, equippedIds, selectedRarity, synthMode),
    [save.inventory.items, equippedIds, selectedRarity, synthMode],
  );

  const cube = save.inventory.cube ?? {level: 1, xp: 0, totalSmelted: 0, totalSynthesized: 0};
  const nextCubeXp = getCubeXpForNextLevel(cube.level);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    if (initialRarity) setSelectedRarity(initialRarity);
    if (initialItemId) setSelectedItemId(initialItemId);
    setResult(null);
    setPhase('idle');
  }, [open, initialMode, initialRarity, initialItemId]);

  useEffect(() => {
    if (!open || !canvasMountRef.current) return;
    const mount = canvasMountRef.current;
    const scene = new CaveForgeScene(mount, {
      onPhaseChange: (nextPhase) => setPhase(nextPhase),
      onImpact: (strikeIdx) => {
        if (save.settings.soundEnabled || true) {
          playAnvilClang(strikeIdx === 2);
        }
      },
      onComplete: () => {
        setPhase('reveal');
      },
    });
    sceneRef.current = scene;

    const ro = new ResizeObserver(() => {
      if (canvasMountRef.current) {
        scene.resize(canvasMountRef.current.clientWidth, canvasMountRef.current.clientHeight);
      }
    });
    ro.observe(mount);

    return () => {
      ro.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, [open, save.settings.soundEnabled]);

  useEffect(() => {
    if (!open || !sceneRef.current || forging || result) return;
    if (mode === 'upgrade' && selectedItem) {
      sceneRef.current.setPreviewItem(selectedItem.slot, selectedItem.rarity);
    } else {
      const targetRar = getNextRarity(selectedRarity) ?? selectedRarity;
      sceneRef.current.setPreviewItem(preview.consumedItems[0]?.slot ?? 'weapon', targetRar);
    }
  }, [open, mode, selectedItem, selectedRarity, preview.consumedItems, forging, result]);

  if (!open) return null;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const handleTriggerSynthesis = () => {
    if (forging || !preview.ok) return;
    setResult(null);
    const out = engine.combineItems(selectedRarity, synthMode);
    if (!out?.ok || !out.crafted) return;
    setResult({
      kind: 'synthesis',
      item: out.crafted,
      jumpedTwoTiers: out.jumpedTwoTiers,
      cubeXpGain: out.cubeXpGain,
    });
    sceneRef.current?.startForgeSequence({
      mode: 'synthesis',
      slot: out.crafted.slot,
      sourceRarity: selectedRarity,
      resultRarity: out.crafted.rarity,
      orbCount: synthMode,
      reducedMotion: prefersReducedMotion,
    });
  };

  const handleTriggerUpgrade = () => {
    if (forging || !selectedItem) return;
    const cost = getUpgradeCost(selectedItem);
    if (save.economy.currencies.gold < cost) return;
    setResult(null);
    const out = engine.upgradeGearItem(selectedItem.id);
    if (!out?.ok || !out.item) return;
    setResult({
      kind: 'upgrade',
      item: out.item,
    });
    sceneRef.current?.startForgeSequence({
      mode: 'upgrade',
      slot: out.item.slot,
      sourceRarity: selectedItem.rarity,
      resultRarity: out.item.rarity,
      reducedMotion: prefersReducedMotion,
    });
  };

  const formatStatsLine = (item: EquipmentItem) => {
    const s = computeItemEffectiveStats(item);
    return Object.entries(s)
      .filter(([, v]) => typeof v === 'number' && v > 0)
      .slice(0, 4)
      .map(([k, v]) => {
        const isPct =
          k === 'critChance' ||
          k === 'critDmg' ||
          k === 'dodgeChance' ||
          k === 'blockChance' ||
          k === 'healPower' ||
          k === 'effectRes';
        return `${t(lang, `stat_${k}`)} +${isPct ? `${(Number(v) * 100).toFixed(1)}%` : Math.round(Number(v))}`;
      })
      .join(' · ');
  };

  const upgradeCost = selectedItem ? getUpgradeCost(selectedItem) : 0;

  return (
    <div
      className="absolute inset-0 z-50 flex flex-col overflow-hidden"
      style={{backgroundColor: '#140d14'}}
      role="dialog"
      aria-label={t(lang, 'forge_title')}
    >
      {/* Dedicated isolated 3D Cave Forge Canvas */}
      <div
        ref={canvasMountRef}
        className="relative flex-1 w-full overflow-hidden cursor-pointer"
        onClick={() => forging && sceneRef.current?.skipToReveal()}
      />

      {/* Minimal Top Bar over 3D canvas (solid rgba, zero backdrop-filter over WebGL) */}
      <div
        className="absolute top-0 left-0 right-0 h-12 px-3 flex items-center justify-between gap-2 border-b pointer-events-auto"
        style={{backgroundColor: 'rgba(18, 11, 20, 0.82)', borderColor: 'rgba(212, 175, 55, 0.24)'}}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Hammer className="w-4 h-4 shrink-0" style={{color: '#f5c84c'}} />
          <div className="min-w-0">
            <div className="font-display text-xs font-bold truncate" style={{color: '#f6f1ff'}}>
              {t(lang, 'forge_title')}
            </div>
            <div className="font-mono-num text-[10px]" style={{color: '#c9b3d6'}}>
              {t(lang, 'cube_level_short')} {cube.level} · {cube.xp}/{nextCubeXp} · {formatCompact(save.economy.currencies.gold)}g
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center border"
          style={{backgroundColor: 'rgba(38, 24, 41, 0.9)', borderColor: 'rgba(212, 175, 55, 0.28)', color: '#f6f1ff'}}
          aria-label={t(lang, 'close')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Forging phase hint while hammering (skip by tapping stage) */}
      {forging && (
        <div
          className="absolute top-14 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-[11px] font-semibold pointer-events-none border"
          style={{
            backgroundColor: 'rgba(20, 12, 18, 0.88)',
            borderColor: 'rgba(245, 200, 76, 0.45)',
            color: '#f5c84c',
          }}
        >
          {tr ? 'Dövülüyor… Atlamak için dokun' : 'Forging… Tap to skip'}
        </div>
      )}

      {/* Sleek Bottom Control Dock (solid rgba, zero occlusion of central anvil) */}
      <div
        className="w-full px-3 pt-2.5 pb-3 border-t space-y-2.5 shrink-0"
        style={{
          backgroundColor: 'rgba(18, 12, 22, 0.96)',
          borderColor: 'rgba(212, 175, 55, 0.34)',
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
        }}
      >
        {/* Result reveal banner after 3rd hammer strike */}
        {phase === 'reveal' && result && (
          <div
            className="rounded-xl p-2.5 border flex items-center gap-2.5"
            style={{
              backgroundColor: 'rgba(32, 21, 42, 0.96)',
              borderColor: RARITY_COLORS[result.item.rarity],
            }}
          >
            <div
              className="w-10 h-10 rounded-lg border flex items-center justify-center shrink-0"
              style={{
                borderColor: RARITY_COLORS[result.item.rarity],
                backgroundColor: 'rgba(12, 8, 18, 0.85)',
              }}
            >
              <EquipmentSlotSvg
                slot={result.item.slot}
                color={RARITY_COLORS[result.item.rarity]}
                className="w-6 h-6"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-bold" style={{color: RARITY_COLORS[result.item.rarity]}}>
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {result.item.name}
                  {result.item.upgradeLevel ? ` +${result.item.upgradeLevel}` : ''}
                </span>
              </div>
              <div className="text-[10px] truncate" style={{color: '#cfc4de'}}>
                {result.jumpedTwoTiers ? (tr ? 'Çift kademe! · ' : 'Double tier! · ') : ''}
                {formatStatsLine(result.item)}
              </div>
            </div>
          </div>
        )}

        {/* Mode toggle tabs */}
        <div
          className="grid grid-cols-2 gap-1.5 p-1 rounded-xl border"
          style={{backgroundColor: '#120b18', borderColor: 'rgba(212, 175, 55, 0.22)'}}
        >
          <button
            type="button"
            disabled={forging}
            onClick={() => {
              setMode('synthesis');
              setResult(null);
              setPhase('idle');
            }}
            className="min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            style={{
              backgroundColor: mode === 'synthesis' ? '#d4af37' : 'transparent',
              color: mode === 'synthesis' ? '#160c24' : '#b7a8d3',
            }}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>{t(lang, 'forge_mode_synth')}</span>
          </button>
          <button
            type="button"
            disabled={forging}
            onClick={() => {
              setMode('upgrade');
              setResult(null);
              setPhase('idle');
            }}
            className="min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            style={{
              backgroundColor: mode === 'upgrade' ? '#d4af37' : 'transparent',
              color: mode === 'upgrade' ? '#160c24' : '#b7a8d3',
            }}
          >
            <Hammer className="w-3.5 h-3.5" />
            <span>{t(lang, 'forge_mode_upgrade')}</span>
          </button>
        </div>

        {mode === 'synthesis' ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1">
                {([3, 9] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={forging}
                    onClick={() => {
                      setSynthMode(m);
                      setResult(null);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border"
                    style={{
                      backgroundColor: synthMode === m ? 'rgba(212,175,55,0.22)' : '#1a1122',
                      borderColor: synthMode === m ? '#d4af37' : 'rgba(212,175,55,0.22)',
                      color: synthMode === m ? '#f5c84c' : '#b7a8d3',
                    }}
                  >
                    {m}→1
                  </button>
                ))}
              </div>
              <div className="text-[10px] font-mono-num truncate" style={{color: '#cfc4de'}}>
                {preview.targetRarity
                  ? `${t(lang, `rar_${preview.targetRarity}`)} · +${preview.cubeXpGain} XP`
                  : '—'}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {RARITY_ORDER.filter((r) => getNextRarity(r) !== null).map((r) => {
                const count = vaultItems.filter((i) => i.rarity === r && !isItemProtected(i)).length;
                const active = selectedRarity === r;
                const ready = count >= synthMode;
                return (
                  <button
                    key={r}
                    type="button"
                    disabled={forging}
                    onClick={() => {
                      setSelectedRarity(r);
                      setResult(null);
                    }}
                    className="px-1.5 py-1.5 rounded-lg text-[10px] font-semibold border flex flex-col items-center gap-0.5"
                    style={{
                      backgroundColor: active ? 'rgba(212,175,55,0.18)' : '#1a1122',
                      borderColor: active ? RARITY_COLORS[r] : 'rgba(255,255,255,0.1)',
                      opacity: ready || active ? 1 : 0.6,
                    }}
                  >
                    <span className="truncate w-full text-center" style={{color: RARITY_COLORS[r]}}>
                      {t(lang, `rar_${r}`)}
                    </span>
                    <span className="font-mono-num text-[9px]" style={{color: ready ? '#4ade80' : '#b7a8d3'}}>
                      {count}/{synthMode}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={forging || !preview.ok}
              onClick={handleTriggerSynthesis}
              className="nw-btn-primary w-full min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-2"
            >
              <Hammer className="w-4 h-4" />
              <span>
                {preview.ok
                  ? t(lang, 'forge_strike_synth')
                  : tr
                    ? `${synthMode} adet kilitsiz eşya gerekli`
                    : `Need ${synthMode} unlocked items`}
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {upgradeableItems.length === 0 ? (
              <div className="text-center text-xs py-3" style={{color: '#b7a8d3'}}>
                {t(lang, 'eq_vault_empty')}
              </div>
            ) : (
              <>
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {upgradeableItems.slice(0, 14).map((item) => {
                    const active = selectedItem?.id === item.id;
                    const rColor = RARITY_COLORS[item.rarity];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={forging}
                        onClick={() => {
                          setSelectedItemId(item.id);
                          setResult(null);
                          setPhase('idle');
                        }}
                        className="shrink-0 w-[68px] rounded-lg p-1.5 border flex flex-col items-center gap-1"
                        style={{
                          backgroundColor: active ? 'rgba(212,175,55,0.2)' : '#1a1122',
                          borderColor: active ? rColor : 'rgba(255,255,255,0.12)',
                        }}
                      >
                        <EquipmentSlotSvg slot={item.slot} color={rColor} className="w-5 h-5" />
                        <span className="font-mono-num text-[9px] truncate w-full text-center" style={{color: rColor}}>
                          +{item.upgradeLevel ?? 0}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {selectedItem && (
                  <button
                    type="button"
                    disabled={forging || save.economy.currencies.gold < upgradeCost}
                    onClick={handleTriggerUpgrade}
                    className="nw-btn-primary w-full min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-2 font-mono-num"
                  >
                    <Hammer className="w-4 h-4" />
                    <span>
                      {t(lang, 'forge_strike_upgrade')} (+{(selectedItem.upgradeLevel ?? 0) + 1}) · {formatCompact(upgradeCost)}g
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
