import React, {useEffect, useRef} from 'react';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {Gift, Shield, Coins, Gem, Sparkles, Swords, Users, Zap} from 'lucide-react';
import type {PvPRewardCard} from '../../core/types';
import {formatCompact} from '../../core/utils';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {buildPvPChest3D} from '../../rendering/pvpChest3D';
import {createProceduralTextures} from '../../rendering/textures';
import {CombatVfxSystem} from '../../rendering/vfxSystem';
import {RARITY_COLORS} from '../../themes';

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

const ChestCardBackArt: React.FC = () => (
  <svg viewBox="0 0 120 168" className="w-full h-full" aria-hidden="true">
    <defs>
      <linearGradient id="pvpChestCardBackGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#2e1065" />
        <stop offset="50%" stopColor="#1b112f" />
        <stop offset="100%" stopColor="#4c1d95" />
      </linearGradient>
    </defs>
    <rect width="120" height="168" rx="14" fill="url(#pvpChestCardBackGrad)" />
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

/**
 * Standalone 3D animated treasure chest overlay reused by the PvP bottom chest bar.
 * Mirrors the exact Stage 5 temple chest reveal sequence, light beams, and 3D-flipping cards.
 */
export const PvPChestOverlay: React.FC<{engine: ReturnType<typeof useGameEngine>}> = ({engine}) => {
  const chestState = engine.pvpChestModal;
  const {save} = engine;
  const lang = save.settings.language;

  const mountRef = useRef<HTMLDivElement | null>(null);
  const readyFiredRef = useRef(false);
  const onReadyRef = useRef(engine.onPvPChestModalCardsReady);
  onReadyRef.current = engine.onPvPChestModalCardsReady;

  useEffect(() => {
    if (!chestState) return;
    const el = mountRef.current;
    if (!el) return;
    readyFiredRef.current = false;

    const isSoftwareGl = detectSoftwareGl();
    const quality = save.settings.quality;
    const particlesEnabled = save.settings.particlesEnabled;
    const reducedMotionQuery = typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    let reducedMotion = reducedMotionQuery?.matches ?? false;

    const width = Math.max(1, el.clientWidth);
    const height = Math.max(1, el.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && quality !== 'low',
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : quality === 'low' ? 1 : 2));
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0618);
    scene.fog = new THREE.FogExp2(0x0c0618, 0.04);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.2, 50);
    camera.position.set(0, 2.55, 6.2);
    camera.lookAt(0, 1.05, 0);

    const hemi = new THREE.HemisphereLight(0xd8b4fe, 0x1e0a3c, 0.55);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff1c9, 1.45);
    key.position.set(4, 9, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xa855f7, 1.35);
    rim.position.set(-5, 5, -6);
    scene.add(rim);
    const spot = new THREE.PointLight(0xfacc15, 11, 14, 1.5);
    spot.position.set(0, 4.1, 1.8);
    scene.add(spot);

    // Subtle temple marble plinth under chest
    const plinthGeo = new THREE.CylinderGeometry(2.2, 2.55, 0.24, 32);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x24133d,
      roughness: 0.36,
      metalness: 0.32,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.set(0, -0.12, 0);
    scene.add(plinth);

    const ringGeo = new THREE.RingGeometry(1.75, 1.9, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd4af37,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    scene.add(ring);

    const textures = createProceduralTextures(renderer.capabilities.getMaxAnisotropy());
    const chest = buildPvPChest3D(textures, isSoftwareGl);
    scene.add(chest.group);

    const vfx = new CombatVfxSystem();
    vfx.configure(quality, particlesEnabled, reducedMotion);
    scene.add(vfx.group);

    if (particlesEnabled) {
      vfx.spawnTeleportBurst(0, 0, '#a855f7', '#facc15');
    }

    const handleMotion = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      vfx.configure(quality, particlesEnabled, reducedMotion);
    };
    reducedMotionQuery?.addEventListener('change', handleMotion);

    const handleContextLost = (e: Event) => e.preventDefault();
    const handleContextRestored = () => {
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(el);

    let disposed = false;
    let rafId = 0;
    let elapsed = 0;
    let lastNow = performance.now();

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.08, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      elapsed += dt;

      const status = chest.update(elapsed, dt, elapsed, reducedMotion);
      if (status.justBurst && particlesEnabled) {
        vfx.spawnRing(0, 1.35, 0, '#facc15', {startScale: 0.4, endScale: 3.2, duration: 0.65, riseSpeed: 1.4, opacity: 0.9});
        vfx.spawnPillar(0, 0, '#a855f7', {startRadius: 0.6, endRadius: 1.5, height: 5.5, duration: 0.72, opacity: 0.65});
        vfx.spawnParticles(0, 1.35, 0, '#fef08a', 24, {lift: 3.6, spiral: true, scale: 0.16, life: 0.9});
      }
      if (status.cardsReady && !readyFiredRef.current) {
        readyFiredRef.current = true;
        onReadyRef.current();
      }

      ring.rotation.z += dt * 0.28;
      vfx.update(dt);
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      reducedMotionQuery?.removeEventListener('change', handleMotion);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      chest.dispose();
      vfx.dispose();
      textures.dispose();
      plinthGeo.dispose();
      plinthMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) {
        el.removeChild(renderer.domElement);
      }
    };
    // Rebuild scene only for each new chest opening runId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chestState?.runId]);

  if (!chestState) return null;

  const allRevealed = chestState.cards.length > 0 && chestState.cards.every((c) => c.revealed);
  const autoOpenEnabled = Boolean(save.pvp.autoOpenRewardCards);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090512]">
      {/* Dedicated 3D Chest WebGL Viewport */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Opening Headline */}
      {chestState.phase === 'opening' && (
        <div
          className="absolute inset-x-0 top-10 z-20 flex flex-col items-center pointer-events-none px-4 text-center"
        >
          <div className="font-display text-2xl font-bold text-amber-300 drop-shadow-[0_2px_14px_rgba(250,204,21,0.55)] flex items-center gap-2">
            <Gift className="w-6 h-6" />
            <span>{t(lang, 'pvp_chest_title')} #{chestState.slotIndex + 1}</span>
          </div>
          <div className="text-xs text-purple-100/85 mt-1">
            {t(lang, 'pvp_chest_opening')}
          </div>
        </div>
      )}

      {/* Interactive 3D-Flipping Reward Cards Layer */}
      {chestState.phase === 'cards' && (
        <div
          className="absolute inset-0 z-30 flex flex-col items-center justify-end pb-6 px-3"
          style={{
            background: 'linear-gradient(180deg, rgba(9,5,18,0.12) 0%, rgba(9,5,18,0.7) 48%, rgba(9,5,18,0.94) 100%)',
          }}
        >
          <div className="text-center mb-3">
            <div className="font-display text-xl font-bold text-amber-300 flex items-center justify-center gap-1.5">
              <Gift className="w-5 h-5" />
              <span>{t(lang, 'pvp_chest_title')} #{chestState.slotIndex + 1}</span>
            </div>
            <div className="text-[11px] text-purple-100/80 mt-0.5">
              {allRevealed ? t(lang, 'pvp_all_rewards_claimed') : t(lang, 'pvp_tap_cards')}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 w-full max-w-[390px]">
            {chestState.cards.map((card, idx) => {
              const rarColor = RARITY_COLORS[card.rarity] ?? '#d4af37';
              const titleText = card.kind === 'equipment' && card.item ? card.item.name : t(lang, card.labelKey);
              const tiltClass = idx === 0 ? '-rotate-2' : idx === 2 ? 'rotate-2' : '';

              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => engine.flipPvPChestModalCard(idx)}
                  className={`nw-card-scene nw-card-fly-in aspect-[5/7] w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded-xl ${tiltClass}`}
                  style={{animationDelay: `${idx * 120}ms`}}
                  aria-label={card.revealed ? `${titleText} ${card.amount}` : t(lang, 'pvp_closed_card')}
                >
                  <div className={`nw-card-3d w-full h-full ${card.revealed ? 'is-flipped' : ''}`}>
                    {/* Closed Card Back */}
                    <div
                      className="nw-card-face rounded-xl overflow-hidden shadow-lg"
                      style={{
                        border: '1.5px solid rgba(212,175,55,0.6)',
                        boxShadow: '0 8px 24px rgba(157,92,255,0.28)',
                      }}
                    >
                      <ChestCardBackArt />
                    </div>

                    {/* Revealed Reward Front */}
                    <div
                      className="nw-card-face nw-card-front rounded-xl p-2 flex flex-col items-center justify-between text-center"
                      style={{
                        background: `linear-gradient(180deg, rgba(27,17,47,0.98) 0%, ${rarColor}26 100%)`,
                        border: `2px solid ${rarColor}`,
                        boxShadow: `0 0 22px ${rarColor}55`,
                      }}
                    >
                      <span className="text-[9px] font-bold tracking-wide" style={{color: rarColor}}>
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

          {chestState.autoSoldGold > 0 && (
            <div className="text-[10px] font-mono-num text-amber-200/90 mt-2">
              +{formatCompact(chestState.autoSoldGold)}g (auto-sell)
            </div>
          )}

          {/* Persistent AUTO-OPEN + Close/Return */}
          <div className="w-full max-w-[390px] mt-3.5 space-y-2">
            {!allRevealed && (
              <button
                type="button"
                onClick={engine.autoOpenPvPChestModal}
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
                  onClick={engine.finishPvPChestModal}
                  className="nw-btn-primary flex-1 py-2.5 rounded-xl text-xs font-bold"
                >
                  {t(lang, 'pvp_return')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
