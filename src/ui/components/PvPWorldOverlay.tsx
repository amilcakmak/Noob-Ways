import React, {useEffect, useRef, useState} from 'react';
import {
  Camera,
  Coins,
  Gem,
  LogOut,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import {HERO_DEFINITIONS} from '../../config/heroes';
import type {CameraMode, PvPRewardCard} from '../../core/types';
import {formatCompact, formatHpValue} from '../../core/utils';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {getPrestigeSpeedOptions} from '../../progression/prestigeSystem';
import {getPvPStageDef} from '../../progression/pvpAdventure';
import type {ProjectedLabel} from '../../rendering/dungeonScene';
import {PvPSceneController} from '../../rendering/pvpScene';
import {RARITY_COLORS} from '../../themes';
import {BossHudBar} from './BossHudBar';
import {HeroPortrait} from './HeroPortrait';
import {Modal} from './Modal';
import {UnitHealthBar} from './UnitHealthBar';

interface FloatText {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  big?: boolean;
}

const CardBackArt: React.FC = () => (
  <svg viewBox="0 0 120 168" className="w-full h-full" aria-hidden="true">
    <defs>
      <linearGradient id="pvpCardBackGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#2e1065" />
        <stop offset="50%" stopColor="#1b112f" />
        <stop offset="100%" stopColor="#4c1d95" />
      </linearGradient>
    </defs>
    <rect width="120" height="168" rx="14" fill="url(#pvpCardBackGrad)" />
    <rect x="6" y="6" width="108" height="156" rx="10" fill="none" stroke="#d4af37" strokeWidth="1.6" opacity="0.85" />
    <rect x="12" y="12" width="96" height="144" rx="7" fill="none" stroke="#a855f7" strokeWidth="1" opacity="0.55" />
    <polygon points="60,44 79,84 60,124 41,84" fill="rgba(212,175,55,0.16)" stroke="#facc15" strokeWidth="1.6" />
    <circle cx="60" cy="84" r="14" fill="rgba(168,85,247,0.35)" stroke="#fde047" strokeWidth="1.4" />
    <polygon points="60,72 68,84 60,96 52,84" fill="#fde047" opacity="0.9" />
    <path d="M24 24 L36 24 M24 24 L24 36 M96 24 L84 24 M96 24 L96 36 M24 144 L36 144 M24 144 L24 132 M96 144 L84 144 M96 144 L96 132" stroke="#d4af37" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

function renderRewardIcon(kind: PvPRewardCard['kind'], color: string) {
  switch (kind) {
    case 'pvpTokens':
      return <Swords className="w-7 h-7" style={{color}} />;
    case 'gold':
      return <Coins className="w-7 h-7" style={{color}} />;
    case 'gems':
      return <Gem className="w-7 h-7" style={{color}} />;
    case 'runeStones':
      return <Sparkles className="w-7 h-7" style={{color}} />;
    case 'heroShards':
      return <Users className="w-7 h-7" style={{color}} />;
    case 'equipment':
      return <Shield className="w-7 h-7" style={{color}} />;
  }
}

export const PvPWorldOverlay: React.FC<{engine: ReturnType<typeof useGameEngine>}> = ({engine}) => {
  const adv = engine.pvpAdventure;
  const {save} = engine;
  const lang = save.settings.language;

  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<PvPSceneController | null>(null);
  const labelsRef = useRef<ProjectedLabel[]>([]);
  const lastEvtIdRef = useRef(0);
  const lastStageRef = useRef(0);

  const [labels, setLabels] = useState<ProjectedLabel[]>([]);
  const [floats, setFloats] = useState<FloatText[]>([]);
  const [confirmExit, setConfirmExit] = useState(false);

  // Mount dedicated isolated PvP 3D WebGL scene
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const ctrl = new PvPSceneController({
      container: el,
      quality: save.settings.quality,
      particlesEnabled: save.settings.particlesEnabled,
      cameraMode: save.settings.cameraMode,
      cameraZoom: save.settings.cameraZoom,
      onProjectedLabels: (next) => {
        labelsRef.current = next;
        setLabels(next);
      },
      onChestCardsReady: () => {
        engine.onPvPChestCardsReady();
      },
    });
    controllerRef.current = ctrl;
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
    // Mounted once for the lifetime of this PvP adventure overlay
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push live quality / camera settings
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.applyQuality(save.settings.quality);
    ctrl.setCameraConfig(save.settings.cameraMode, save.settings.cameraZoom);
  }, [save.settings.quality, save.settings.cameraMode, save.settings.cameraZoom]);

  // Push live PvP adventure state
  useEffect(() => {
    controllerRef.current?.syncAdventure(adv);
  }, [adv]);

  // Reset event tracker on stage change and emit floating combat numbers
  useEffect(() => {
    if (!adv) return;
    if (adv.stage !== lastStageRef.current) {
      lastStageRef.current = adv.stage;
      lastEvtIdRef.current = 0;
      setFloats([]);
    }
    if (!save.settings.showDamageNumbers || adv.phase !== 'fighting') return;

    const newEvts = adv.combat.events.filter((e) => e.id > lastEvtIdRef.current);
    if (newEvts.length === 0) return;
    lastEvtIdRef.current = newEvts[newEvts.length - 1].id;

    const spawned: FloatText[] = [];
    const stackMap = new Map<string, number>();
    for (const ev of newEvts) {
      if (
        !ev.targetUid ||
        (ev.type !== 'attack' &&
          ev.type !== 'skill' &&
          ev.type !== 'heal' &&
          ev.type !== 'dot' &&
          ev.type !== 'hot' &&
          ev.type !== 'block' &&
          ev.type !== 'dodge' &&
          ev.type !== 'shield')
      ) {
        continue;
      }
      const sIdx = stackMap.get(ev.targetUid) ?? 0;
      stackMap.set(ev.targetUid, sIdx + 1);
      const anchor = labelsRef.current.find((l) => l.uid === ev.targetUid);
      const bx = anchor ? anchor.x : (mountRef.current?.clientWidth ?? 360) * 0.5;
      const by = (anchor ? anchor.y - 18 : (mountRef.current?.clientHeight ?? 520) * 0.44) - sIdx * 18;
      const jitterX = ((ev.id % 5) - 2) * 14;

      if (ev.type === 'dodge') {
        spawned.push({id: ev.id, x: bx + jitterX, y: by, text: 'DODGE', color: '#cbd5e1'});
      } else if (ev.type === 'heal' || ev.type === 'hot') {
        spawned.push({id: ev.id, x: bx + jitterX, y: by, text: `+${formatCompact(ev.value ?? 0)}`, color: '#4ade80'});
      } else if (ev.type === 'shield') {
        spawned.push({id: ev.id, x: bx + jitterX, y: by - 6, text: `+${formatCompact(ev.value ?? 0)}`, color: '#60a5fa'});
      } else {
        const prefix = ev.isCrit ? 'CRIT ' : ev.type === 'block' ? 'BLK ' : '';
        spawned.push({
          id: ev.id,
          x: bx + jitterX,
          y: by,
          text: `${prefix}-${formatCompact(ev.value ?? 0)}`,
          color: ev.isCrit ? '#fde047' : ev.type === 'dot' ? '#fb923c' : '#ff8a95',
          big: ev.isCrit,
        });
      }
    }

    if (spawned.length > 0) {
      setFloats((prev) => [...prev.slice(-14), ...spawned]);
      window.setTimeout(() => {
        const ids = new Set(spawned.map((s) => s.id));
        setFloats((prev) => prev.filter((f) => !ids.has(f.id)));
      }, 1050);
    }
  }, [adv, save.settings.showDamageNumbers]);

  if (!adv) return null;

  const stageDef = getPvPStageDef(adv.stage);
  const isBossStage = stageDef.isBossStage;
  const speedOptions = getPrestigeSpeedOptions(save.prestige.level);
  const camModes: CameraMode[] = ['auto', 'first_person', 'third_person', 'isometric'];
  const nextCamMode = () => {
    const idx = camModes.indexOf(save.settings.cameraMode);
    engine.setCameraMode(camModes[(idx + 1) % camModes.length]);
  };

  const bossUnit = isBossStage ? adv.combat.units.find((u) => !u.isHero && u.isBoss) : null;
  const helperUnits = isBossStage ? adv.combat.units.filter((u) => !u.isHero && !u.isBoss) : [];
  const allRevealed = adv.cards.length > 0 && adv.cards.every((c) => c.revealed);
  const autoOpenEnabled = Boolean(save.pvp.autoOpenRewardCards);

  const stageHeaderText = isBossStage
    ? `BOSS ${adv.stage}/${adv.totalStages}`
    : `${t(lang, 'pvp_stage_label')} ${adv.stage}/${adv.totalStages}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden"
      style={{backgroundColor: '#090512'}}
      role="dialog"
      aria-label={stageHeaderText}
    >
      {/* Responsive portrait frame matching main app shell on desktop, full screen on mobile */}
      <div
        className="relative w-full h-full md:w-[430px] md:h-[min(92vh,880px)] md:rounded-2xl md:border flex flex-col overflow-hidden"
        style={{
          backgroundColor: '#120b20',
          borderColor: 'var(--nw-border-strong)',
          boxShadow: 'var(--nw-shadow)',
        }}
      >
        {/* Full 3D PvP World Viewport */}
        <div className="relative flex-1 min-h-0 overflow-hidden">
          <div ref={mountRef} className="absolute inset-0 w-full h-full" />

          {/* Minimal projected 3D overhead HP & shield bars */}
          {save.settings.showUnitHealthBars !== false &&
            labels.map((l) => (
              <UnitHealthBar key={l.uid} label={l} lang={lang} />
            ))}

          {/* Floating damage / crit numbers */}
          {floats.map((f) => (
            <div
              key={f.id}
              className="nw-float-text absolute font-mono-num font-bold whitespace-nowrap z-10 pointer-events-none"
              style={{
                left: `${f.x}px`,
                top: `${f.y}px`,
                color: f.color,
                fontSize: f.big ? '15.5px' : '11.5px',
              }}
            >
              {f.text}
            </div>
          ))}

          {/* Top PvP Stage Progress Bar */}
          <div className="absolute top-2.5 left-2.5 right-2.5 z-20 flex items-start justify-between gap-2 pointer-events-none">
            <div className="nw-hud px-3 py-2 rounded-xl pointer-events-auto min-w-0">
              <div className="flex items-center gap-2 text-xs leading-tight whitespace-nowrap">
                <span
                  className="font-display font-bold tracking-wide"
                  style={{color: isBossStage ? '#fbbf24' : 'var(--nw-accent)'}}
                >
                  {stageHeaderText}
                </span>
                <span className="opacity-40">·</span>
                <span className="text-[11px] font-medium truncate max-w-[140px]" style={{color: '#f6f1ff'}}>
                  {t(lang, stageDef.nameKey)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-1.5">
                {Array.from({length: adv.totalStages}, (_, idx) => {
                  const st = idx + 1;
                  const done = st < adv.stage || adv.phase === 'victory_chest' || adv.phase === 'reward_cards';
                  const active = st === adv.stage && adv.phase !== 'victory_chest' && adv.phase !== 'reward_cards';
                  return (
                    <span
                      key={st}
                      className="h-1.5 flex-1 rounded-full transition-colors"
                      style={{
                        backgroundColor: done
                          ? '#4ade80'
                          : active
                            ? st === 5
                              ? '#fbbf24'
                              : '#a855f7'
                            : 'rgba(255,255,255,0.2)',
                      }}
                    />
                  );
                })}
                <span className="font-mono-num text-[9px] ml-1 opacity-75">
                  {adv.section}-{adv.encounter}
                </span>
              </div>
            </div>

            {adv.phase !== 'victory_chest' && adv.phase !== 'reward_cards' && adv.phase !== 'defeat' && (
              <button
                type="button"
                onClick={() => setConfirmExit(true)}
                className="nw-hud px-2.5 py-2 rounded-xl text-[11px] font-semibold flex items-center gap-1 pointer-events-auto shrink-0 hover:border-red-400/60"
                style={{color: '#fca5a5'}}
                aria-label={t(lang, 'pvp_leave')}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t(lang, 'pvp_leave')}</span>
              </button>
            )}
          </div>

          {/* Stage 5 Dedicated Cinematic Boss & Helper HP Bars */}
          {isBossStage && adv.phase !== 'victory_chest' && adv.phase !== 'reward_cards' && (
            <div className="absolute top-[64px] left-2.5 right-2.5 z-20 flex justify-center pointer-events-none">
              <div className="w-full max-w-[390px]">
                <BossHudBar
                  units={adv.combat.units}
                  events={adv.combat.events}
                  lang={lang}
                  defaultLevel={adv.combat.floor}
                  visible={adv.phase !== 'stage_warp'}
                  helpers={helperUnits}
                />
              </div>
            </div>
          )}

          {/* Bottom Controls (Camera + Speed) during active combat */}
          {adv.phase !== 'victory_chest' && adv.phase !== 'reward_cards' && adv.phase !== 'defeat' && (
            <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
              <button
                type="button"
                onClick={nextCamMode}
                className="nw-hud px-2.5 py-1.5 rounded-lg text-[10px] font-semibold flex items-center gap-1.5 pointer-events-auto"
                style={{color: 'var(--nw-accent)'}}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{t(lang, `cam_${save.settings.cameraMode}`)}</span>
              </button>

              {adv.phase === 'stage_portal' && (
                <div className="nw-hud px-3 py-1 rounded-lg text-[10px] font-semibold text-amber-300">
                  {t(lang, 'pvp_portal_opening')}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const idx = speedOptions.indexOf(save.settings.gameSpeed);
                  const next = speedOptions[(idx + 1) % speedOptions.length];
                  engine.setSetting('gameSpeed', next);
                }}
                className="nw-btn-primary px-2.5 py-1.5 rounded-lg font-mono-num text-xs pointer-events-auto"
              >
                {save.settings.gameSpeed}x
              </button>
            </div>
          )}

          {/* Cinematic Teleport & Biome Warp Curtain */}
          {(adv.phase === 'teleport_in' || adv.phase === 'stage_warp') && (
            <div
              key={`${adv.phase}_${adv.stage}`}
              className="nw-warp-overlay absolute inset-0 z-30 flex flex-col items-center justify-center pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle, rgba(168,85,247,0.88) 0%, rgba(27,17,47,0.92) 56%, rgba(9,5,18,0.98) 100%)',
              }}
            >
              <Sparkles className="w-10 h-10 text-amber-300 mb-2" />
              <div className="font-display text-lg font-bold text-amber-200 tracking-wide">
                {adv.phase === 'teleport_in'
                  ? t(lang, 'pvp_teleporting')
                  : t(lang, getPvPStageDef(Math.min(5, adv.stage + 1)).nameKey)}
              </div>
              <div className="text-xs text-purple-200/85 mt-1 font-mono-num">
                {adv.phase === 'teleport_in'
                  ? `${t(lang, 'pvp_stage_label')} 1/5`
                  : `${Math.min(5, adv.stage + 1) === 5 ? 'BOSS' : t(lang, 'pvp_stage_label')} ${Math.min(5, adv.stage + 1)}/5`}
              </div>
            </div>
          )}

          {/* Boss Intro Banner */}
          {adv.phase === 'boss_intro' && bossUnit && (
            <div className="absolute inset-x-0 top-1/3 z-30 flex flex-col items-center pointer-events-none px-4 text-center">
              <div
                className="nw-hud rounded-2xl px-5 py-3 border"
                style={{
                  borderColor: 'rgba(250, 204, 21, 0.7)',
                  boxShadow: '0 0 36px rgba(157, 92, 255, 0.55)',
                }}
              >
                <div className="text-[10px] font-mono-num text-amber-300 font-bold tracking-widest">
                  BOSS 5/5
                </div>
                <div className="font-display text-xl font-bold text-white mt-0.5">
                  {bossUnit.name}
                </div>
                <div className="text-[11px] text-purple-200 mt-0.5">
                  1 Boss · 2 {t(lang, 'pvp_helpers')}
                </div>
              </div>
            </div>
          )}

          {/* Victory Chest Prompt Header */}
          {adv.phase === 'victory_chest' && (
            <div className="absolute top-16 inset-x-0 z-30 text-center pointer-events-none px-4">
              <div className="font-display text-2xl font-bold text-amber-300 drop-shadow">
                {t(lang, 'pvp_victory_title')}
              </div>
              <div className="text-xs text-purple-100/85 mt-1">
                {t(lang, 'pvp_chest_opening')}
              </div>
            </div>
          )}

          {/* Interactive 3D-Flipping Reward Cards Layer (max 3 cards, persistent AUTO-OPEN) */}
          {adv.phase === 'reward_cards' && (
            <div
              className="absolute inset-0 z-30 flex flex-col items-center justify-end pb-5 px-3"
              style={{
                background: 'linear-gradient(180deg, rgba(9,5,18,0.1) 0%, rgba(9,5,18,0.68) 46%, rgba(9,5,18,0.92) 100%)',
              }}
            >
              <div className="text-center mb-3">
                <div className="font-display text-xl font-bold text-amber-300 flex items-center justify-center gap-1.5">
                  <Trophy className="w-5 h-5" />
                  <span>{t(lang, 'pvp_victory_title')}</span>
                </div>
                <div className="text-[11px] text-purple-100/80 mt-0.5">
                  {allRevealed ? t(lang, 'pvp_all_rewards_claimed') : t(lang, 'pvp_tap_cards')}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 w-full max-w-[390px]">
                {adv.cards.map((card, idx) => {
                  const rarColor = RARITY_COLORS[card.rarity] ?? '#d4af37';
                  const titleText = card.kind === 'equipment' && card.item ? card.item.name : t(lang, card.labelKey);
                  const tiltClass = idx === 0 ? '-rotate-2' : idx === 2 ? 'rotate-2' : '';

                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => engine.flipPvPRewardCard(idx)}
                      className={`nw-card-scene nw-card-fly-in aspect-[5/7] w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded-xl ${tiltClass}`}
                      style={{animationDelay: `${idx * 120}ms`}}
                      aria-label={card.revealed ? `${titleText} ${card.amount}` : t(lang, 'pvp_closed_card')}
                    >
                      <div className={`nw-card-3d w-full h-full ${card.revealed ? 'is-flipped' : ''}`}>
                        {/* Back (Closed Card) */}
                        <div
                          className="nw-card-face rounded-xl overflow-hidden shadow-lg"
                          style={{
                            border: '1.5px solid rgba(212,175,55,0.6)',
                            boxShadow: '0 8px 24px rgba(157,92,255,0.28)',
                          }}
                        >
                          <CardBackArt />
                        </div>

                        {/* Front (Revealed Reward) */}
                        <div
                          className="nw-card-face nw-card-front rounded-xl p-2 flex flex-col items-center justify-between text-center"
                          style={{
                            background: `linear-gradient(180deg, rgba(27,17,47,0.98) 0%, ${rarColor}26 100%)`,
                            border: `2px solid ${rarColor}`,
                            boxShadow: `0 0 22px ${rarColor}55`,
                          }}
                        >
                          <span
                            className="text-[9px] font-bold tracking-wide"
                            style={{color: rarColor}}
                          >
                            {t(lang, `rar_${card.rarity}`)}
                          </span>

                          <div
                            className="w-12 h-12 rounded-xl flex items-center justify-center"
                            style={{backgroundColor: `${rarColor}20`}}
                          >
                            {renderRewardIcon(card.kind, rarColor)}
                          </div>

                          <div className="w-full min-w-0">
                            <div className="font-mono-num text-sm font-bold text-white leading-none">
                              {card.kind === 'equipment' ? '×1' : `+${formatCompact(card.amount)}`}
                            </div>
                            <div className="text-[9.5px] font-medium text-purple-100/90 mt-1 line-clamp-2 leading-tight">
                              {titleText}
                            </div>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {adv.autoSoldGold > 0 && (
                <div className="text-[10px] font-mono-num text-amber-200/90 mt-2">
                  +{formatCompact(adv.autoSoldGold)}g (auto-sell)
                </div>
              )}

              {/* Actions: Persistent AUTO-OPEN + Return */}
              <div className="w-full max-w-[390px] mt-3.5 space-y-2">
                {!allRevealed && (
                  <button
                    type="button"
                    onClick={engine.autoOpenPvPRewards}
                    className="nw-btn-primary w-full py-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 tracking-wide"
                  >
                    <Zap className="w-4 h-4" />
                    <span>{t(lang, 'pvp_auto_open')}</span>
                  </button>
                )}

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={engine.togglePvPAutoOpen}
                    className="nw-btn-secondary px-3 py-2 rounded-xl text-[10px] font-semibold flex items-center gap-1.5"
                    style={{
                      borderColor: autoOpenEnabled ? 'var(--nw-accent)' : undefined,
                      color: autoOpenEnabled ? 'var(--nw-accent)' : 'var(--nw-text-muted)',
                    }}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>
                      {t(lang, 'pvp_auto_open_pref')}: {autoOpenEnabled ? t(lang, 'on') : t(lang, 'off')}
                    </span>
                  </button>

                  {allRevealed && (
                    <button
                      type="button"
                      onClick={engine.finishPvPAdventure}
                      className="nw-btn-primary flex-1 py-2.5 rounded-xl text-xs font-bold"
                    >
                      {t(lang, 'pvp_return')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Defeat Overlay */}
          {adv.phase === 'defeat' && (
            <div
              className="absolute inset-0 z-30 flex items-center justify-center p-5"
              style={{backgroundColor: 'rgba(9, 5, 18, 0.84)'}}
            >
              <div className="nw-panel rounded-2xl p-5 w-full max-w-[320px] text-center space-y-3">
                <Trophy className="w-10 h-10 mx-auto" style={{color: '#ef5b72'}} />
                <div className="font-display text-lg font-bold text-white">
                  {t(lang, 'pvp_defeat_title')}
                </div>
                <p className="text-xs" style={{color: 'var(--nw-text-muted)'}}>
                  {stageHeaderText} · {t(lang, stageDef.nameKey)}
                </p>
                <button
                  type="button"
                  onClick={engine.finishPvPAdventure}
                  className="nw-btn-primary w-full py-2.5 rounded-xl text-xs font-bold"
                >
                  {t(lang, 'pvp_return')}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Live 3-Hero Party HP Strip */}
        <div
          className="shrink-0 px-2.5 py-2 border-t z-20"
          style={{
            backgroundColor: 'var(--nw-bg-surface)',
            borderColor: 'var(--nw-border)',
          }}
        >
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((idx) => {
              const hid = save.party[idx];
              if (!hid) return <div key={idx} className="rounded-xl border border-dashed opacity-40" />;
              const def = HERO_DEFINITIONS[hid];
              const unit = adv.combat.units.find((u) => u.isHero && u.heroId === hid);
              const maxHp = unit?.stats.maxHp ?? 1;
              const curHp = unit ? Math.max(0, unit.stats.hp) : maxHp;
              const hpPct = Math.min(100, Math.max(0, (curHp / Math.max(1, maxHp)) * 100));
              const shield = unit?.shield ?? 0;
              const shieldPct = Math.min(100, (shield / Math.max(1, maxHp)) * 100);
              const isDead = unit ? !unit.alive : false;

              return (
                <div
                  key={hid}
                  className="nw-panel-elevated rounded-xl px-1.5 py-1.5 flex flex-col gap-1 min-w-0"
                  style={{
                    opacity: isDead ? 0.6 : 1,
                    borderColor: isDead ? 'var(--nw-danger)' : shield > 0 ? 'var(--nw-info)' : 'var(--nw-border)',
                  }}
                >
                  <div className="flex items-center gap-1 min-w-0">
                    <HeroPortrait heroId={hid} size={24} className={isDead ? 'grayscale opacity-70' : ''} />
                    <span className="text-[9.5px] font-semibold truncate">{def.name}</span>
                    {shield > 0 && <Shield className="w-2.5 h-2.5 ml-auto shrink-0" style={{color: 'var(--nw-info)'}} />}
                  </div>
                  <div
                    className={`relative h-3.5 rounded-full overflow-hidden ${!isDead && hpPct < 30 ? 'nw-low-hp-warn' : ''}`}
                    style={{
                      backgroundColor: 'rgba(0,0,0,0.62)',
                      border: !isDead && hpPct < 30
                        ? '1px solid rgba(248, 113, 113, 0.85)'
                        : '1px solid rgba(255, 255, 255, 0.16)',
                    }}
                  >
                    <div
                      className="h-full transition-all duration-150"
                      style={{
                        width: `${hpPct}%`,
                        backgroundColor: isDead || hpPct < 30 ? 'var(--nw-danger)' : 'var(--nw-heal)',
                      }}
                    />
                    {shieldPct > 0 && (
                      <div
                        className="absolute top-0 right-0 h-full transition-all duration-150"
                        style={{width: `${shieldPct}%`, backgroundColor: 'rgba(96,165,250,0.75)'}}
                      />
                    )}
                    <span
                      className="absolute inset-0 flex items-center justify-center font-mono-num text-[7.5px] font-bold text-white leading-none whitespace-nowrap px-0.5"
                      style={{textShadow: '0 1px 2px rgba(0,0,0,1), 0 0 2px rgba(0,0,0,0.95)'}}
                    >
                      {isDead
                        ? t(lang, 'unit_ko')
                        : `${formatHpValue(curHp, lang, 100_000)}/${formatHpValue(maxHp, lang, 100_000)} HP`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Exit / Abandon Confirmation Modal */}
        <Modal
          open={confirmExit}
          title={t(lang, 'pvp_leave_title')}
          onClose={() => setConfirmExit(false)}
        >
          <div className="space-y-3 text-xs">
            <p style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'pvp_leave_desc')}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="nw-btn-secondary py-2 rounded-lg"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmExit(false);
                  engine.abandonPvPAdventure();
                }}
                className="nw-btn-primary py-2 rounded-lg"
              >
                {t(lang, 'pvp_leave_confirm')}
              </button>
            </div>
          </div>
        </Modal>
      </div>
    </div>
  );
};
