import React, {useEffect, useRef, useState} from 'react';
import {
  Camera,
  Clock,
  Coins,
  Gem,
  Gift,
  Plus,
  RotateCcw,
  ScrollText,
  Shield,
  Sparkles,
  Swords,
  User,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {floorBaseGold} from '../../config/balance';
import type {CameraMode, HeroId} from '../../core/types';
import {formatCompact, formatHpValue} from '../../core/utils';
import {getUnclaimedMilestoneFloor} from '../../dungeon/dungeonSystem';
import {getHeroPower} from '../../heroes/heroSystem';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {getClaimableQuestCount} from '../../progression/questSystem';
import {DungeonSceneController, type ButterflyAnchor, type ProjectedLabel} from '../../rendering/dungeonScene';
import {VoxelDungeonSceneController} from '../../rendering/voxelDungeonScene';
import {HERO_DEFINITIONS} from '../../config/heroes';
import {BossHudBar} from './BossHudBar';
import {HeroPortrait} from './HeroPortrait';
import {Modal} from './Modal';
import {SpeedControl} from './SpeedControl';
import {UnitHealthBar} from './UnitHealthBar';

interface FloatText {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  big?: boolean;
}

export const DungeonViewport: React.FC<{
  engine: ReturnType<typeof useGameEngine>;
  compactMode?: boolean;
  paused?: boolean;
  questsOpen?: boolean;
  onToggleQuests?: () => void;
  onInspectHero?: (heroId: HeroId) => void;
  onOpenProfile?: () => void;
  biomePreviewSignal?: number;
}> = ({
  engine,
  compactMode = false,
  paused = false,
  questsOpen = false,
  onToggleQuests,
  onInspectHero,
  onOpenProfile,
  biomePreviewSignal = 0,
}) => {
  const {save, combat} = engine;
  const lang = save.settings.language;
  const worldMode = save.settings.dungeonWorldMode ?? 'voxel';
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<DungeonSceneController | VoxelDungeonSceneController | null>(null);
  const lastPreviewSignalRef = useRef(0);
  const labelsRef = useRef<ProjectedLabel[]>([]);
  const lastEvtIdRef = useRef(0);
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);
  const [floats, setFloats] = useState<FloatText[]>([]);
  const [cameraPanelOpen, setCameraPanelOpen] = useState(false);
  const [butterflyAnchor, setButterflyAnchor] = useState<ButterflyAnchor | null>(null);
  const [butterflyModalOpen, setButterflyModalOpen] = useState(false);

  // Initialize selected 3D scene controller (Open Voxel World or Classic Boxed Dungeon)
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const opts = {
      container: el,
      theme: save.settings.theme,
      quality: save.settings.quality,
      particlesEnabled: save.settings.particlesEnabled,
      onProjectedLabels: (next: ProjectedLabel[]) => {
        labelsRef.current = next;
        setLabels(next);
      },
      onButterflyAnchor: (anchor: ButterflyAnchor | null) => {
        setButterflyAnchor(anchor);
      },
    };
    const ctrl =
      worldMode === 'classic'
        ? new DungeonSceneController(opts)
        : new VoxelDungeonSceneController(opts);
    controllerRef.current = ctrl;
    // Immediately hydrate current combat & pet state after switching modes
    ctrl.setActivePet(save.activePetId);
    ctrl.setCameraConfig(save.settings.cameraMode, save.settings.autoCameraTransition, save.settings.cameraZoom);
    ctrl.syncCombat(combat);
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
    // Re-mount cleanly only when switching between Voxel and Classic worlds
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldMode]);

  // Trigger dramatic sky-impact biome shift preview when requested from Settings
  useEffect(() => {
    if (biomePreviewSignal <= lastPreviewSignalRef.current) return;
    lastPreviewSignalRef.current = biomePreviewSignal;
    const ctrl = controllerRef.current;
    if (ctrl && 'triggerBiomeShiftPreview' in ctrl) {
      ctrl.triggerBiomeShiftPreview();
    }
  }, [biomePreviewSignal]);

  // Push live theme, quality, particles, pet, camera & combat state into scene controller
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.setTheme(save.settings.theme);
    ctrl.applyQuality(save.settings.quality);
    ctrl.setParticlesEnabled(save.settings.particlesEnabled);
    ctrl.setActivePet(save.activePetId);
    ctrl.setCameraConfig(save.settings.cameraMode, save.settings.autoCameraTransition, save.settings.cameraZoom);
  }, [
    save.settings.theme,
    save.settings.quality,
    save.settings.particlesEnabled,
    save.activePetId,
    save.settings.cameraMode,
    save.settings.autoCameraTransition,
    save.settings.cameraZoom,
  ]);

  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.syncCombat(combat);
  }, [combat]);

  const milestone = getUnclaimedMilestoneFloor(save.dungeon);
  const pendingOffline =
    save.offline.pending && !save.offline.pending.claimed ? save.offline.pending : null;
  const adButterflyVisible =
    !compactMode && Boolean(engine.adButterflyReady || milestone || pendingOffline);

  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.setAdButterflyVisible(adButterflyVisible);
  }, [adButterflyVisible]);

  useEffect(() => {
    controllerRef.current?.setPaused(paused);
  }, [paused]);

  // Spawn floating combat numbers from combat event stream
  useEffect(() => {
    if (!save.settings.showDamageNumbers || compactMode) return;
    const newEvts = combat.events.filter((e) => e.id > lastEvtIdRef.current);
    if (newEvts.length === 0) return;
    lastEvtIdRef.current = newEvts[newEvts.length - 1].id;

    const spawned: FloatText[] = [];
    const targetStack = new Map<string, number>();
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
      const stackIdx = targetStack.get(ev.targetUid) ?? 0;
      targetStack.set(ev.targetUid, stackIdx + 1);
      const anchor = labelsRef.current.find((l) => l.uid === ev.targetUid);
      const bx = anchor ? anchor.x : (mountRef.current?.clientWidth ?? 360) * 0.5;
      const by = (anchor ? anchor.y - 18 : (mountRef.current?.clientHeight ?? 500) * 0.42) - stackIdx * 17;
      const jitterX = ((ev.id % 5) - 2) * 14 + (stackIdx % 2 === 0 ? -4 : 4);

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
      }, 1100);
    }
  }, [combat.events, save.settings.showDamageNumbers, compactMode]);

  const claimableQuests = getClaimableQuestCount(save);
  const butterflyFloor = Math.max(1, combat.floor || save.dungeon.currentFloor);
  const offerGoldAmt = floorBaseGold(butterflyFloor) * 14;
  const offerGemsAmt = 35 + Math.floor(butterflyFloor * 0.4);
  const offerRunesAmt = 6 + Math.floor(butterflyFloor * 0.15);
  const phaseKey =
    combat.phase === 'exploring'
      ? 'phase_exploring'
      : combat.phase === 'fighting'
        ? 'phase_fighting'
        : combat.phase === 'victory'
          ? 'phase_victory'
          : 'phase_defeat';

  const cyclePos = ((combat.floor - 1) % 10) + 1; // 1..10 (10 = boss)
  const camModes: CameraMode[] = ['auto', 'first_person', 'third_person', 'isometric'];

  return (
    <div className="relative w-full h-full flex flex-col overflow-hidden select-none">
      {/* Main 3D Battlefield Area */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
        {/* Stable isolated WebGL canvas container */}
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />

        {/* Minimal projected 3D overhead HP & shield bars */}
        {!compactMode &&
          save.settings.showUnitHealthBars !== false &&
          labels.map((l) => (
            <UnitHealthBar key={l.uid} label={l} lang={lang} />
          ))}

        {/* Floating damage / heal numbers */}
        {!compactMode &&
          floats.map((f) => (
            <div
              key={f.id}
              className="nw-float-text absolute font-mono-num font-bold whitespace-nowrap z-10 pointer-events-none"
              style={{
                left: `${f.x}px`,
                top: `${f.y}px`,
                color: f.color,
                fontSize: f.big ? '14px' : '11.5px',
              }}
            >
              {f.text}
            </div>
          ))}

        {/* Clickable Rewarded Ad Butterfly hit target (tracks 3D butterfly, zero backdrop-filter) */}
        {adButterflyVisible && butterflyAnchor?.visible && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setButterflyModalOpen(true);
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute z-20 -translate-x-1/2 -translate-y-1/2 w-[54px] h-[54px] rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"
            style={{
              left: `${butterflyAnchor.x}px`,
              top: `${butterflyAnchor.y}px`,
              background:
                'radial-gradient(circle, rgba(96,165,250,0.28) 0%, rgba(253,224,71,0.12) 48%, rgba(96,165,250,0) 74%)',
            }}
            aria-label={t(lang, 'ad_butterfly_label')}
            title={t(lang, 'ad_butterfly_label')}
          >
            <span className="sr-only">{t(lang, 'ad_butterfly_label')}</span>
            <span
              className="w-8 h-8 rounded-full border border-sky-300/60 pointer-events-none animate-ping opacity-35"
              style={{animationDuration: '2.2s'}}
            />
          </button>
        )}

        {/* Top Battle HUD Overlay (no backdrop-filter over WebGL) */}
        {!compactMode && (
          <div className="absolute top-2.5 left-2.5 right-2.5 z-20 flex items-start justify-between gap-2 pointer-events-none">
            {/* Left: Profile Badge + Floor / Boss Info */}
            <div className="flex items-start gap-1.5 pointer-events-auto min-w-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenProfile?.();
                }}
                className="nw-hud w-10 h-10 rounded-xl flex flex-col items-center justify-center shrink-0 transition-transform active:scale-95"
                title={`${save.profile.username} · Lv.${save.profile.level}`}
                aria-label={t(lang, 'profile_title')}
              >
                <User className="w-3.5 h-3.5" style={{color: 'var(--nw-accent)'}} />
                <span className="font-mono-num text-[9px] font-bold leading-none mt-0.5">
                  {save.profile.level}
                </span>
              </button>

              <div className="nw-hud px-2.5 py-1.5 rounded-xl shrink-0">
                <div className="flex items-center gap-1.5 text-xs leading-tight whitespace-nowrap">
                  <span
                    className="font-display font-bold whitespace-nowrap shrink-0"
                    style={{color: combat.bossEncounter || combat.majorBossEncounter ? '#f59e0b' : 'var(--nw-accent)'}}
                  >
                    {combat.majorBossEncounter
                      ? t(lang, 'major_boss_floor')
                      : combat.bossEncounter
                        ? t(lang, 'boss_floor')
                        : `${t(lang, 'floor_label')} ${combat.floor}`}
                  </span>
                  <span className="opacity-40 shrink-0">·</span>
                  <span className="font-mono-num text-[10px] shrink-0" style={{color: 'var(--nw-text-muted)'}}>
                    {save.dungeon.highestFloor}
                  </span>
                </div>

                {/* 10-Floor Boss Cycle Indicator Dots */}
                <div className="flex items-center gap-1 mt-1" title={t(lang, 'boss_cycle')}>
                  {Array.from({length: 10}, (_, i) => {
                    const step = i + 1;
                    const active = step <= cyclePos;
                    const isBossStep = step === 10;
                    return (
                      <span
                        key={step}
                        className="rounded-full transition-colors shrink-0"
                        style={{
                          width: isBossStep ? 7 : 5,
                          height: isBossStep ? 7 : 5,
                          backgroundColor: active
                            ? isBossStep
                              ? '#f59e0b'
                              : 'var(--nw-accent)'
                            : 'rgba(255,255,255,0.2)',
                        }}
                      />
                    );
                  })}
                  <span
                    className="font-mono-num text-[9px] ml-1 max-w-[100px] truncate"
                    style={{color: 'var(--nw-text-muted)'}}
                  >
                    {t(lang, phaseKey)}
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Milestone Reward & Görevler Button */}
            <div className="flex flex-col items-end gap-1.5 pointer-events-auto shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleQuests?.();
                }}
                className="nw-hud px-2.5 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                style={{
                  borderColor: questsOpen ? 'var(--nw-accent)' : undefined,
                  color: questsOpen ? 'var(--nw-accent)' : 'var(--nw-text)',
                }}
                aria-expanded={questsOpen}
                aria-label={t(lang, 'quests_short')}
              >
                <ScrollText className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--nw-accent)'}} />
                <span>{t(lang, 'quests_short')}</span>
                {claimableQuests > 0 && (
                  <span
                    className="px-1.5 py-0.5 rounded-full text-[9px] font-mono-num font-bold leading-none"
                    style={{
                      backgroundColor: 'var(--nw-accent)',
                      color: 'var(--nw-accent-text)',
                    }}
                  >
                    {claimableQuests}
                  </span>
                )}
              </button>

              {milestone && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    engine.claimMilestoneReward(milestone);
                  }}
                  className="nw-btn-primary px-2.5 py-1 rounded-lg text-[10px] flex items-center gap-1"
                >
                  <Gift className="w-3 h-3" />
                  F{milestone}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Cinematic Upper-Center Dungeon Boss Health Bar (only for real bosses) */}
        {!compactMode && !questsOpen && (
          <div className="absolute top-[56px] left-2.5 right-2.5 z-20 flex justify-center pointer-events-none">
            <div className="w-full max-w-[390px]">
              <BossHudBar
                units={combat.units}
                events={combat.events}
                lang={lang}
                defaultLevel={combat.floor}
                visible={combat.phase !== 'exploring' || combat.bossEncounter || combat.majorBossEncounter}
              />
            </div>
          </div>
        )}

        {/* Camera & Speed Spectator Bar tucked cleanly above the live party strip */}
        {!compactMode && (
          <div className="absolute bottom-2 left-2.5 right-2.5 z-20 flex items-center justify-between gap-1.5 pointer-events-none">
            {/* Collapsible camera modes & zoom (starts collapsed; expands on click, collapses via camera icon button) */}
            <div
              onClick={(e) => {
                e.stopPropagation();
                if (!cameraPanelOpen) {
                  setCameraPanelOpen(true);
                }
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className={`nw-hud pointer-events-auto flex items-center p-1 rounded-lg transition-all duration-300 ease-out max-w-[calc(100%-64px)] ${
                cameraPanelOpen ? 'gap-0.5 cursor-default' : 'gap-0 cursor-pointer'
              }`}
              role="group"
              aria-label={t(lang, 'set_camera')}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCameraPanelOpen((prev) => !prev);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className="p-1.5 rounded-md flex items-center justify-center shrink-0 transition-colors hover:bg-white/10"
                style={{
                  backgroundColor: cameraPanelOpen ? 'var(--nw-magic-soft)' : 'transparent',
                  color: 'var(--nw-accent)',
                }}
                aria-expanded={cameraPanelOpen}
                aria-label={t(lang, 'cam_toggle')}
                title={t(lang, 'cam_toggle')}
              >
                <Camera className="w-3.5 h-3.5" />
              </button>

              <div
                className={`flex items-center gap-0.5 overflow-x-auto no-scrollbar transition-all duration-300 ease-out ${
                  cameraPanelOpen
                    ? 'max-w-[300px] opacity-100 translate-x-0 pl-0.5'
                    : 'max-w-0 opacity-0 -translate-x-2 pointer-events-none'
                }`}
                aria-hidden={!cameraPanelOpen}
              >
                {camModes.map((m) => (
                  <button
                    key={m}
                    type="button"
                    tabIndex={cameraPanelOpen ? 0 : -1}
                    onClick={(e) => {
                      e.stopPropagation();
                      engine.setCameraMode(m);
                    }}
                    className="px-1.5 py-1 rounded text-[10px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                    style={{
                      backgroundColor: save.settings.cameraMode === m ? 'var(--nw-accent)' : 'transparent',
                      color: save.settings.cameraMode === m ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                    }}
                  >
                    {t(lang, `cam_${m}`)}
                  </button>
                ))}
                <button
                  type="button"
                  tabIndex={cameraPanelOpen ? 0 : -1}
                  onClick={(e) => {
                    e.stopPropagation();
                    engine.setSetting(
                      'cameraZoom',
                      Math.max(0.65, Number((save.settings.cameraZoom - 0.15).toFixed(2))),
                    );
                  }}
                  className="p-1 rounded shrink-0 hover:opacity-100 opacity-80"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  tabIndex={cameraPanelOpen ? 0 : -1}
                  onClick={(e) => {
                    e.stopPropagation();
                    engine.setSetting(
                      'cameraZoom',
                      Math.min(1.65, Number((save.settings.cameraZoom + 0.15).toFixed(2))),
                    );
                  }}
                  className="p-1 rounded shrink-0 hover:opacity-100 opacity-80"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  tabIndex={cameraPanelOpen ? 0 : -1}
                  onClick={(e) => {
                    e.stopPropagation();
                    engine.setSetting('cameraZoom', worldMode === 'classic' ? 1.65 : 1.2);
                    controllerRef.current?.resetCamera();
                  }}
                  className="p-1 rounded shrink-0 hover:opacity-100 opacity-80"
                  aria-label={t(lang, 'cam_reset')}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Battle Speed control (ON/OFF, 1x-999x slider, unlimited manual input) */}
            <SpeedControl engine={engine} lang={lang} placement="top" />
          </div>
        )}
      </div>

      {/* Always-Visible Compact Live Party HP Strip (pinned cleanly below 3D canvas) */}
      {!compactMode && (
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
              if (!hid) {
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-dashed px-2 py-2 flex items-center justify-center gap-1 text-[10px]"
                    style={{borderColor: 'var(--nw-border)', color: 'var(--nw-text-muted)'}}
                  >
                    <Plus className="w-3 h-3 opacity-60" />
                    <span>{t(lang, 'empty_slot')}</span>
                  </div>
                );
              }

              const h = save.heroes[hid];
              const def = HERO_DEFINITIONS[hid];
              const power = getHeroPower(h, save);
              const liveUnit = combat.units.find((u) => u.isHero && u.heroId === hid);
              const maxHp = liveUnit?.stats.maxHp ?? 1;
              const curHp = liveUnit ? Math.max(0, liveUnit.stats.hp) : maxHp;
              const hpPct = Math.min(100, Math.max(0, (curHp / Math.max(1, maxHp)) * 100));
              const shield = liveUnit?.shield ?? 0;
              const shieldPct = Math.min(100, (shield / Math.max(1, maxHp)) * 100);
              const isDead = liveUnit ? !liveUnit.alive : false;

              return (
                <button
                  key={hid}
                  type="button"
                  onClick={() => onInspectHero?.(hid)}
                  className="nw-panel-elevated rounded-xl px-1.5 py-1.5 flex flex-col gap-1 text-left transition-transform active:scale-95 min-w-0"
                  style={{
                    borderColor: isDead
                      ? 'var(--nw-danger)'
                      : shield > 0
                        ? 'var(--nw-info)'
                        : 'var(--nw-border)',
                    opacity: isDead ? 0.65 : 1,
                  }}
                >
                  <div className="flex items-center gap-1 min-w-0">
                    <HeroPortrait
                      heroId={hid}
                      size={26}
                      className={isDead ? 'grayscale opacity-70' : ''}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-0.5 text-[9.5px] leading-tight">
                        <span className="font-semibold whitespace-nowrap truncate">{def.name}</span>
                        <span className="font-mono-num text-[9px] shrink-0" style={{color: 'var(--nw-accent)'}}>
                          {h.level}
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5 text-[9px] font-mono-num leading-tight mt-0.5 whitespace-nowrap" style={{color: 'var(--nw-text-muted)'}}>
                        <Swords className="w-2.5 h-2.5 shrink-0" style={{color: 'var(--nw-accent)'}} />
                        <span className="whitespace-nowrap">{formatCompact(power)}</span>
                        {shield > 0 && <Shield className="w-2.5 h-2.5 ml-auto shrink-0" style={{color: 'var(--nw-info)'}} />}
                      </div>
                    </div>
                  </div>

                  {/* Live HP + Shield Bar */}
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
                        backgroundColor: isDead
                          ? 'var(--nw-danger)'
                          : hpPct < 30
                            ? 'var(--nw-danger)'
                            : 'var(--nw-heal)',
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
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Rewarded Ad Butterfly Confirmation & Offers Modal */}
      <Modal
        open={butterflyModalOpen}
        title={t(lang, 'ad_butterfly_title')}
        onClose={() => setButterflyModalOpen(false)}
      >
        <div className="flex items-start gap-2.5 p-2.5 rounded-xl border" style={{backgroundColor: 'var(--nw-bg-elevated)', borderColor: 'var(--nw-border)'}}>
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{backgroundColor: 'rgba(96,165,250,0.18)', color: '#60a5fa'}}
          >
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm">{t(lang, 'ad_butterfly_question')}</div>
            <p className="text-xs mt-0.5 leading-relaxed" style={{color: 'var(--nw-text-muted)'}}>
              {t(lang, 'ad_butterfly_desc')}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {milestone && (
            <button
              type="button"
              onClick={() => {
                setButterflyModalOpen(false);
                engine.claimMilestoneReward(milestone);
              }}
              className="w-full nw-panel-elevated rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-transform active:scale-[0.98]"
              style={{borderColor: 'var(--nw-accent)'}}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Gift className="w-5 h-5 shrink-0" style={{color: 'var(--nw-accent)'}} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-xs">{t(lang, 'ad_offer_milestone')}</span>
                    <span
                      className="text-[9px] font-bold px-1.5 py-0.5 rounded-md leading-none"
                      style={{backgroundColor: 'var(--nw-accent)', color: 'var(--nw-accent-text)'}}
                    >
                      {t(lang, 'ad_butterfly_recommended')}
                    </span>
                  </div>
                  <div className="font-mono-num text-[11px] mt-0.5" style={{color: 'var(--nw-text-muted)'}}>
                    F{milestone} · +{formatCompact(500 + milestone * 120)} · +{45 + Math.floor(milestone * 0.6)} 💎 · +1 Box
                  </div>
                </div>
              </div>
              <span className="nw-btn-primary px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0">
                {t(lang, 'ad_butterfly_watch')}
              </span>
            </button>
          )}

          {pendingOffline && (
            <button
              type="button"
              onClick={() => {
                setButterflyModalOpen(false);
                engine.triggerRewardedAd(
                  'double_offline',
                  t(lang, 'ad_offer_offline'),
                  () => engine.claimOfflineRewards(true),
                );
              }}
              className="w-full nw-panel-elevated rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-transform active:scale-[0.98]"
              style={{borderColor: '#60a5fa'}}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Clock className="w-5 h-5 shrink-0" style={{color: '#60a5fa'}} />
                <div className="min-w-0">
                  <div className="font-semibold text-xs">{t(lang, 'ad_offer_offline')}</div>
                  <div className="font-mono-num text-[11px] mt-0.5" style={{color: 'var(--nw-text-muted)'}}>
                    +{formatCompact(pendingOffline.gold * 2)} Gold · +{formatCompact(pendingOffline.xp * 2)} XP
                  </div>
                </div>
              </div>
              <span className="nw-btn-primary px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0">
                {t(lang, 'ad_butterfly_watch')}
              </span>
            </button>
          )}

          {engine.butterflyCooldownSec > 0 ? (
            <div
              className="rounded-xl px-3 py-2.5 text-xs flex items-center justify-between gap-2 border"
              style={{backgroundColor: 'var(--nw-bg-elevated)', borderColor: 'var(--nw-border)', color: 'var(--nw-text-muted)'}}
            >
              <span>{t(lang, 'ad_offer_cooldown')}</span>
              <span className="font-mono-num font-bold">{engine.butterflyCooldownSec}s</span>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setButterflyModalOpen(false);
                  engine.claimButterflyOffer('gold');
                }}
                className="w-full nw-panel-elevated rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-transform active:scale-[0.98]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Coins className="w-5 h-5 shrink-0" style={{color: '#f59e0b'}} />
                  <div className="min-w-0">
                    <div className="font-semibold text-xs">{t(lang, 'ad_offer_gold')}</div>
                    <div className="font-mono-num text-[11px] mt-0.5" style={{color: 'var(--nw-text-muted)'}}>
                      +{formatCompact(offerGoldAmt)} Gold
                    </div>
                  </div>
                </div>
                <span className="nw-btn-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0">
                  {t(lang, 'ad_butterfly_watch')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setButterflyModalOpen(false);
                  engine.claimButterflyOffer('gems');
                }}
                className="w-full nw-panel-elevated rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-transform active:scale-[0.98]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Gem className="w-5 h-5 shrink-0" style={{color: '#c084fc'}} />
                  <div className="min-w-0">
                    <div className="font-semibold text-xs">{t(lang, 'ad_offer_gems')}</div>
                    <div className="font-mono-num text-[11px] mt-0.5" style={{color: 'var(--nw-text-muted)'}}>
                      +{formatCompact(offerGemsAmt)} Gems
                    </div>
                  </div>
                </div>
                <span className="nw-btn-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0">
                  {t(lang, 'ad_butterfly_watch')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setButterflyModalOpen(false);
                  engine.claimButterflyOffer('runes');
                }}
                className="w-full nw-panel-elevated rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-transform active:scale-[0.98]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Sparkles className="w-5 h-5 shrink-0" style={{color: '#38bdf8'}} />
                  <div className="min-w-0">
                    <div className="font-semibold text-xs">{t(lang, 'ad_offer_runes')}</div>
                    <div className="font-mono-num text-[11px] mt-0.5" style={{color: 'var(--nw-text-muted)'}}>
                      +{formatCompact(offerRunesAmt)} Rune Stones
                    </div>
                  </div>
                </div>
                <span className="nw-btn-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0">
                  {t(lang, 'ad_butterfly_watch')}
                </span>
              </button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setButterflyModalOpen(false)}
          className="nw-btn-secondary w-full py-2.5 rounded-xl text-xs font-semibold"
        >
          {t(lang, 'ad_butterfly_decline')}
        </button>
      </Modal>
    </div>
  );
};
