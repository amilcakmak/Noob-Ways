import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import type {CameraMode, CombatState, GraphicsQuality, PvPAdventureState, PvPBiomeId} from '../core/types';
import {getPvPStageDef, PVP_PORTAL_WALK_MS} from '../progression/pvpAdventure';
import {buildPvPBiome, type BiomeHandle} from './pvpBiomes';
import {buildPvPChest3D, type PvPChestRig} from './pvpChest3D';
import {stepCapeSpring} from './capePhysics';
import {computeSymmetricFormation} from './formation';
import {buildEnemyModel, buildHeroModel, type CharacterRig} from './models';
import {createProceduralTextures, type ProceduralTexturePack} from './textures';
import {HERO_WEAPON_STYLE, resolveSkillVfxProfile, type WeaponAnimStyle} from './vfxProfiles';
import {CombatVfxSystem} from './vfxSystem';
import {resolveLabelCollisions, type ProjectedLabel} from './dungeonScene';

export interface PvPSceneOptions {
  container: HTMLElement;
  quality: GraphicsQuality;
  particlesEnabled: boolean;
  cameraMode: CameraMode;
  cameraZoom: number;
  onProjectedLabels?: (labels: ProjectedLabel[]) => void;
  onChestCardsReady?: () => void;
}

const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _curLook = new THREE.Vector3(0, 1.1, -0.5);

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

interface HeroWalkState {
  startX: number;
  startZ: number;
  delay: number;
  walkPhase: number;
  reached: boolean;
  warpT: number;
  done: boolean;
}

/**
 * Isolated 3D WebGL scene controller dedicated to the 5-stage PvP special world,
 * biome-specific portals, boss entrance, and 3D animated treasure chest reveal.
 */
export class PvPSceneController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTexturePack;
  private vfx: CombatVfxSystem;
  private isSoftwareGl: boolean;
  private quality: GraphicsQuality;
  private particlesEnabled: boolean;
  private reducedMotion = false;
  private reducedMotionQuery: MediaQueryList | null = null;

  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private bounceLight: THREE.DirectionalLight;
  private chestSpotLight: THREE.PointLight | null = null;

  private biomeHandle: BiomeHandle | null = null;
  private currentBiome: PvPBiomeId | null = null;
  private chestRig: PvPChestRig | null = null;
  private unitsGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private rigs = new Map<string, CharacterRig>();
  private rigBasePos = new Map<string, THREE.Vector3>();
  private rigIdlePhase = new Map<string, number>();
  private heroWalks = new Map<string, HeroWalkState>();
  private attackLunge = new Map<string, number>();
  private attackStyle = new Map<string, WeaponAnimStyle>();
  private hitFlash = new Map<string, number>();
  private lastActionSeq = -1;
  private lastStageKey = '';
  private chestCardsNotified = false;
  private bossIntroBurstFired = false;
  private shakeTimer = 0;
  private shakeStrength = 0;

  private cameraMode: CameraMode;
  private cameraZoom: number;
  private adventure: PvPAdventureState | null = null;
  private onProjectedLabels?: (labels: ProjectedLabel[]) => void;
  private onChestCardsReady?: () => void;

  private resizeObserver: ResizeObserver;
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private labelTimer = 0;

  constructor(opts: PvPSceneOptions) {
    this.container = opts.container;
    this.quality = opts.quality;
    this.particlesEnabled = opts.particlesEnabled;
    this.cameraMode = opts.cameraMode;
    this.cameraZoom = opts.cameraZoom;
    this.onProjectedLabels = opts.onProjectedLabels;
    this.onChestCardsReady = opts.onChestCardsReady;
    this.isSoftwareGl = detectSoftwareGl();

    if (typeof window !== 'undefined' && window.matchMedia) {
      this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = this.reducedMotionQuery.matches;
      this.reducedMotionQuery.addEventListener('change', this.handleReducedMotion);
    }

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && this.quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x130824);
    this.scene.fog = new THREE.FogExp2(0x130824, 0.024);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.2, 100);
    this.camera.position.set(4.5, 6.2, 10.2);
    this.camera.lookAt(_curLook);

    this.hemiLight = new THREE.HemisphereLight(0xe9d5ff, 0x2e1065, 0.95);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1c9, 2.4);
    this.keyLight.position.set(6, 14, 9);
    this.keyLight.castShadow = !this.isSoftwareGl && this.quality !== 'low';
    const shadowRes = this.quality === 'high' && !this.isSoftwareGl ? 2048 : 1024;
    this.keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 36;
    this.keyLight.shadow.camera.left = -9;
    this.keyLight.shadow.camera.right = 9;
    this.keyLight.shadow.camera.top = 11;
    this.keyLight.shadow.camera.bottom = -11;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xa855f7, 1.2);
    this.rimLight.position.set(-6, 7, -10);
    this.scene.add(this.rimLight);

    this.bounceLight = new THREE.DirectionalLight(0xd4af37, 0.55);
    this.bounceLight.position.set(0, -4, 4);
    this.scene.add(this.bounceLight);

    if (!this.isSoftwareGl) {
      this.chestSpotLight = new THREE.PointLight(0xfacc15, 0, 14, 1.5);
      this.chestSpotLight.position.set(0, 4.4, 2.6);
      this.scene.add(this.chestSpotLight);
    }

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.vfx = new CombatVfxSystem();
    this.vfx.configure(this.quality, this.particlesEnabled, this.reducedMotion);
    this.fxGroup.add(this.vfx.group);

    this.scene.add(this.unitsGroup);
    this.scene.add(this.fxGroup);

    this.applyQuality(this.quality);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);

    this.lastTime = performance.now();
    this.frameId = requestAnimationFrame(this.tick);
  }

  private handleReducedMotion = (e: MediaQueryListEvent) => {
    this.reducedMotion = e.matches;
    this.vfx.configure(this.quality, this.particlesEnabled, this.reducedMotion);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleContextRestored = () => {
    this.resize();
  };

  setCameraConfig(mode: CameraMode, zoom: number) {
    this.cameraMode = mode;
    this.cameraZoom = zoom;
  }

  applyQuality(q: GraphicsQuality) {
    this.quality = q;
    const dprCap = this.isSoftwareGl ? 1 : q === 'low' ? 1 : q === 'medium' ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && q !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.vfx.configure(q, this.particlesEnabled, this.reducedMotion);

    const useBloom = (q === 'high' || q === 'ultra') && !this.isSoftwareGl;
    if (useBloom && !this.composer) {
      const w = Math.max(1, this.container.clientWidth);
      const h = Math.max(1, this.container.clientHeight);
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.24, 0.32, 0.9);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    } else if (!useBloom && this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloomPass = null;
    }
  }

  private loadBiome(biome: PvPBiomeId, stage: number) {
    if (this.currentBiome === biome && this.biomeHandle) return;
    if (this.biomeHandle) {
      this.scene.remove(this.biomeHandle.group);
      this.biomeHandle.dispose();
      this.biomeHandle = null;
    }
    const def = getPvPStageDef(stage);
    const handle = buildPvPBiome(biome, this.textures, this.isSoftwareGl, def.portalColor, def.portalAccent);
    this.scene.add(handle.group);
    this.biomeHandle = handle;
    this.currentBiome = biome;

    const L = handle.lighting;
    this.scene.background = new THREE.Color(L.bg);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(L.fog);
      this.scene.fog.density = L.fogDensity;
    }
    this.hemiLight.color.setHex(L.hemiSky);
    this.hemiLight.groundColor.setHex(L.hemiGround);
    this.hemiLight.intensity = L.hemiIntensity;
    this.keyLight.color.setHex(L.keyColor);
    this.keyLight.intensity = L.keyIntensity;
    this.keyLight.position.set(L.keyPos[0], L.keyPos[1], L.keyPos[2]);
    this.rimLight.color.setHex(L.rimColor);
    this.rimLight.intensity = L.rimIntensity;
    this.bounceLight.color.setHex(L.bounceColor);
    this.bounceLight.intensity = L.bounceIntensity;
  }

  private clearRigs() {
    for (const rig of this.rigs.values()) {
      this.unitsGroup.remove(rig.root);
    }
    this.rigs.clear();
    this.rigBasePos.clear();
    this.rigIdlePhase.clear();
    this.heroWalks.clear();
  }

  private syncRigs(combat: CombatState) {
    const aliveIds = new Set(combat.units.map((u) => u.uid));
    for (const [uid, rig] of this.rigs.entries()) {
      if (!aliveIds.has(uid)) {
        this.unitsGroup.remove(rig.root);
        this.rigs.delete(uid);
        this.rigBasePos.delete(uid);
        this.rigIdlePhase.delete(uid);
      }
    }

    const heroOrder = combat.units.filter((u) => u.isHero);
    const enemyOrder = combat.units
      .filter((u) => !u.isHero)
      .sort((a, b) => Number(Boolean(b.isMajorBoss || b.isBoss)) - Number(Boolean(a.isMajorBoss || a.isBoss)));
    const heroSlots = computeSymmetricFormation(heroOrder.length, 'hero');
    const enemySlots = computeSymmetricFormation(enemyOrder.length, 'enemy');
    const slotByUid = new Map<string, [number, number]>();
    heroOrder.forEach((u, i) => slotByUid.set(u.uid, heroSlots[i]));
    enemyOrder.forEach((u, i) => slotByUid.set(u.uid, enemySlots[i]));

    for (const unit of combat.units) {
      let rig = this.rigs.get(unit.uid);
      if (!rig) {
        rig = unit.isHero && unit.heroId
          ? buildHeroModel(unit.heroId, this.textures.contactShadow, this.textures)
          : buildEnemyModel(
              unit.enemyType ?? 'goblin',
              unit.color,
              unit.accent,
              unit.scale,
              unit.isBoss,
              unit.isMajorBoss,
              this.textures.contactShadow,
              this.textures,
            );
        rig.root.scale.setScalar(unit.scale);
        this.unitsGroup.add(rig.root);
        this.rigs.set(unit.uid, rig);
        this.rigIdlePhase.set(unit.uid, unit.slotIndex * 1.15 + (unit.isHero ? 0 : 1.7));
      }

      const slot = slotByUid.get(unit.uid) ?? [0, unit.isHero ? 3.2 : -2.5];
      let basePos = this.rigBasePos.get(unit.uid);
      if (!basePos) {
        basePos = new THREE.Vector3();
        this.rigBasePos.set(unit.uid, basePos);
      }
      basePos.set(slot[0], 0, slot[1]);
      if (unit.isHero) {
        rig.root.rotation.y = 0; // face -Z toward enemies
      } else {
        rig.root.rotation.y = 0; // enemy models face +Z toward heroes
      }

      const walking = this.adventure?.phase === 'stage_portal';
      if (!walking) {
        rig.root.position.copy(basePos);
      }
      if (!unit.alive) {
        rig.root.scale.setScalar(unit.scale * 0.01);
        rig.root.visible = false;
      } else {
        rig.root.visible = true;
        rig.root.scale.setScalar(unit.scale);
      }
    }
  }

  syncAdventure(adv: PvPAdventureState | null) {
    this.adventure = adv;
    if (!adv) return;

    const stageKey = `${adv.runId}_${adv.stage}`;
    if (stageKey !== this.lastStageKey) {
      this.lastStageKey = stageKey;
      this.lastActionSeq = -1;
      this.bossIntroBurstFired = false;
      this.chestCardsNotified = false;
      this.clearRigs();
      this.removeChest();
      this.loadBiome(adv.biome, adv.stage);
      this.syncRigs(adv.combat);
      // Spawn teleport-in aura for heroes at start of stage
      for (const unit of adv.combat.units) {
        if (unit.isHero) {
          const basePos = this.rigBasePos.get(unit.uid);
          if (basePos && this.particlesEnabled) {
            const def = getPvPStageDef(adv.stage);
            this.vfx.spawnTeleportBurst(basePos.x, basePos.z, def.portalColor, def.portalAccent);
          }
        }
      }
      return;
    }

    this.loadBiome(adv.biome, adv.stage);

    if (adv.phase === 'stage_portal') {
      // Seed walk-to-portal state once per living hero
      let idx = 0;
      for (const unit of adv.combat.units) {
        if (unit.isHero && unit.alive && !this.heroWalks.has(unit.uid)) {
          const basePos = this.rigBasePos.get(unit.uid);
          this.heroWalks.set(unit.uid, {
            startX: basePos ? basePos.x : 0,
            startZ: basePos ? basePos.z : 3.2,
            delay: idx * 0.14,
            walkPhase: idx * 1.4,
            reached: false,
            warpT: 0,
            done: false,
          });
          idx += 1;
        }
      }
    }

    if (adv.phase === 'victory_chest' || adv.phase === 'reward_cards') {
      this.ensureChest();
    } else {
      this.syncRigs(adv.combat);
    }

    // Trigger combat VFX on new action seq
    const c = adv.combat;
    if (c.lastActionSeq !== this.lastActionSeq && c.lastActionSeq > 0) {
      this.lastActionSeq = c.lastActionSeq;
      if (c.lastActionActorUid) {
        const actorUnit = c.units.find((u) => u.uid === c.lastActionActorUid);
        const actorRig = this.rigs.get(c.lastActionActorUid);
        const style: WeaponAnimStyle = actorUnit?.isHero && actorUnit.heroId
          ? HERO_WEAPON_STYLE[actorUnit.heroId]
          : actorUnit?.enemyType === 'dark_mage' || actorUnit?.enemyType === 'slime'
            ? 'enemy_magic'
            : actorUnit?.enemyType === 'dungeon_beast'
              ? 'enemy_beast'
              : 'enemy_melee';
        this.attackStyle.set(c.lastActionActorUid, style);
        this.attackLunge.set(c.lastActionActorUid, 1.0);

        const isCrit = c.events.slice(-4).some((e) => e.isCrit && e.actorUid === c.lastActionActorUid);
        if (isCrit && !this.reducedMotion) {
          this.shakeTimer = 0.24;
          this.shakeStrength = actorUnit?.isBoss ? 0.28 : 0.18;
        }

        const profile = resolveSkillVfxProfile({
          skillId: c.lastActionSkillId,
          heroId: actorUnit?.heroId,
          enemyType: actorUnit?.enemyType,
          fallbackColor: c.lastActionSkillColor ?? undefined,
          isBoss: actorUnit?.isBoss,
          isUltimate: c.lastActionIsUltimate,
          actionType: c.lastActionType,
        });

        const targetPositions: THREE.Vector3[] = [];
        for (const tid of c.lastActionTargetUids) {
          this.hitFlash.set(tid, isCrit ? 1.0 : 0.65);
          const tRig = this.rigs.get(tid);
          if (tRig) {
            targetPositions.push(tRig.root.position);
          }
        }
        if (actorRig && targetPositions.length > 0 && this.particlesEnabled) {
          this.vfx.playSkillVfx(profile, actorRig.root.position, targetPositions);
        }
      }
    }
  }

  private ensureChest() {
    if (this.chestRig) return;
    // Hide defeated enemies & gently frame heroes to the sides bowing toward the center chest
    for (const [uid, rig] of this.rigs.entries()) {
      if (!uid.startsWith('hero_')) {
        rig.root.visible = false;
      } else {
        rig.root.visible = true;
      }
    }
    this.chestRig = buildPvPChest3D(this.textures, this.isSoftwareGl);
    this.chestRig.group.position.set(0, 0, 1.2);
    this.scene.add(this.chestRig.group);
    if (this.particlesEnabled) {
      this.vfx.spawnTeleportBurst(0, 1.2, '#a855f7', '#facc15');
    }
  }

  private removeChest() {
    if (!this.chestRig) return;
    this.scene.remove(this.chestRig.group);
    this.chestRig.dispose();
    this.chestRig = null;
  }

  private resize() {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
      this.bloomPass?.resolution.set(width, height);
    }
  }

  private updateCamera(dt: number) {
    const adv = this.adventure;
    const phase = adv?.phase ?? 'fighting';
    const z = this.cameraZoom;
    const damp = 1 - Math.exp(-3.6 * dt);

    const isSideView = this.cameraMode === 'first_person';
    const targetFov = phase === 'victory_chest' || phase === 'reward_cards' ? 46 : isSideView ? 56 : 48;
    if (Math.abs(targetFov - this.camera.fov) > 0.02) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, damp);
      this.camera.updateProjectionMatrix();
    }

    if (phase === 'victory_chest' || phase === 'reward_cards') {
      _camTarget.set(0, 3.1, 6.9);
      _camLook.set(0, 1.15, 1.2);
    } else if (phase === 'boss_intro') {
      const p = adv ? 1 - Math.max(0, adv.phaseTimer / Math.max(1, adv.phaseDuration)) : 1;
      _camTarget.set(Math.sin(p * Math.PI) * 2.4, 3.2, 5.2 - p * 1.4);
      _camLook.set(0, 1.9, -2.5);
    } else if (phase === 'stage_portal' && this.biomeHandle) {
      _camTarget.set(0, 4.9 * Math.min(1.25, z), 3.6);
      _camLook.set(0, 1.75, this.biomeHandle.portalRig.z);
    } else if (isSideView) {
      const hTan = Math.max(0.24, Math.tan(THREE.MathUtils.degToRad(targetFov) * 0.5) * Math.max(0.4, this.camera.aspect));
      const sideDist = THREE.MathUtils.clamp(5.2 / hTan, 10.2, 18.8) * z;
      _camTarget.set(sideDist, 3.8 * Math.min(1.3, z) + 0.65, -0.2);
      _camLook.set(0, 1.05, -0.2);
    } else if (this.cameraMode === 'third_person') {
      _camTarget.set(Math.sin(this.elapsed * 0.25) * 0.7, 4.9 * z, 10.2 * z);
      _camLook.set(0, 1.05, -1.2);
    } else {
      // Auto / Isometric dramatic angle
      _camTarget.set(4.5 * z, 8.8 * z, 10.1 * z);
      _camLook.set(0, 0.9, -0.9);
    }

    this.camera.position.lerp(_camTarget, damp);
    _curLook.lerp(_camLook, damp);

    // Subtle crit hit camera punch
    if (this.shakeTimer > 0 && !this.reducedMotion) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const decay = this.shakeTimer / 0.24;
      this.camera.position.x += (Math.random() - 0.5) * this.shakeStrength * decay;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeStrength * decay;
    }

    this.camera.lookAt(_curLook);
  }

  private tick = (now: number) => {
    if (this.disposed) return;
    const dt = Math.min(0.08, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    const adv = this.adventure;
    this.updateCamera(dt);

    // Smoothly dim arena lights during victory chest reveal
    if (this.biomeHandle) {
      const targetDim = adv && (adv.phase === 'victory_chest' || adv.phase === 'reward_cards') ? 0.34 : 1.0;
      const L = this.biomeHandle.lighting;
      const d = 1 - Math.exp(-3.2 * dt);
      this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, L.hemiIntensity * targetDim, d);
      this.keyLight.intensity = THREE.MathUtils.lerp(this.keyLight.intensity, L.keyIntensity * targetDim, d);
      this.rimLight.intensity = THREE.MathUtils.lerp(this.rimLight.intensity, L.rimIntensity * (targetDim < 1 ? 0.72 : 1), d);
      if (this.chestSpotLight) {
        this.chestSpotLight.intensity = THREE.MathUtils.lerp(
          this.chestSpotLight.intensity,
          targetDim < 1 ? 14 : 0,
          d,
        );
      }
      const portalPower = adv?.phase === 'stage_portal'
        ? Math.min(1, 1 - adv.phaseTimer / Math.max(1, PVP_PORTAL_WALK_MS) + 0.3)
        : 0.08;
      this.biomeHandle.update(dt, this.elapsed, portalPower);
    }

    // Boss intro dramatic shockwave once
    if (adv?.phase === 'boss_intro' && !this.bossIntroBurstFired && this.particlesEnabled) {
      this.bossIntroBurstFired = true;
      this.vfx.spawnTeleportBurst(0, -2.5, '#9d5cff', '#facc15');
    }

    // Animate 3D chest opening sequence
    if (this.chestRig && adv && (adv.phase === 'victory_chest' || adv.phase === 'reward_cards')) {
      const status = this.chestRig.update(adv.chestTimer / 1000, dt, this.elapsed, this.reducedMotion);
      if (status.justBurst && this.particlesEnabled) {
        this.vfx.spawnRing(0, 1.35, 1.2, '#facc15', {startScale: 0.4, endScale: 3.2, duration: 0.65, riseSpeed: 1.4, opacity: 0.9});
        this.vfx.spawnPillar(0, 1.2, '#a855f7', {startRadius: 0.6, endRadius: 1.5, height: 5.5, duration: 0.72, opacity: 0.65});
        this.vfx.spawnParticles(0, 1.35, 1.2, '#fef08a', 24, {lift: 3.6, spiral: true, scale: 0.16, life: 0.9});
      }
      if (status.cardsReady && !this.chestCardsNotified) {
        this.chestCardsNotified = true;
        this.onChestCardsReady?.();
      }
    }

    // Animate hero & enemy rigs
    const inPortal = adv?.phase === 'stage_portal';
    const inChest = adv?.phase === 'victory_chest' || adv?.phase === 'reward_cards';
    const portalProgress = inPortal && adv ? 1 - Math.max(0, adv.phaseTimer / Math.max(1, adv.phaseDuration)) : 0;
    const doorZ = (this.biomeHandle?.portalRig.z ?? -9.8) + 0.5;

    for (const [uid, rig] of this.rigs.entries()) {
      const isHero = uid.startsWith('hero_');
      if (inChest) {
        if (!isHero) {
          rig.root.visible = false;
          continue;
        }
        // Arrange heroes nicely behind/flanking the chest in victorious pose
        const hIdx = Array.from(this.rigs.keys()).filter((k) => k.startsWith('hero_')).indexOf(uid);
        rig.root.position.set((hIdx - 1) * 2.1, 0, -1.6);
        rig.root.rotation.y = 0;
        rig.body.position.y = Math.sin(this.elapsed * 2.5 + hIdx) * 0.04;
        if (rig.capeSpring && rig.capePivot) {
          stepCapeSpring(rig.capeSpring, rig.capePivot, rig.capeLowerPivot, {
            dt, elapsed: this.elapsed, phaseOffset: hIdx, legLRotX: 0, legRRotX: 0,
            forwardSpeedFactor: 0.15, swing: 0, reducedMotion: this.reducedMotion,
          });
        }
        continue;
      }

      if (inPortal && isHero) {
        const w = this.heroWalks.get(uid);
        if (w && !w.done) {
          const arriveAt = Math.min(0.82, w.delay + 0.48);
          if (portalProgress >= w.delay && !w.reached) {
            const wt = Math.max(0, Math.min(1, (portalProgress - w.delay) / Math.max(0.01, arriveAt - w.delay)));
            const ease = wt * wt * (3 - 2 * wt);
            const tx = THREE.MathUtils.lerp(w.startX, 0, ease);
            const tz = THREE.MathUtils.lerp(w.startZ, doorZ, ease);
            rig.root.position.set(tx, 0, tz);
            w.walkPhase += dt * 11.5;
            const stride = Math.sin(w.walkPhase);
            if (rig.legLPivot) rig.legLPivot.rotation.x = stride * 0.65;
            if (rig.legRPivot) rig.legRPivot.rotation.x = -stride * 0.65;
            if (rig.armLPivot) rig.armLPivot.rotation.x = -stride * 0.35;
            if (rig.armRPivot) rig.armRPivot.rotation.x = stride * 0.28;
            rig.body.position.y = Math.abs(stride) * 0.12;
            rig.body.rotation.x = 0.12;
            if (rig.capeSpring && rig.capePivot) {
              stepCapeSpring(rig.capeSpring, rig.capePivot, rig.capeLowerPivot, {
                dt, elapsed: this.elapsed, phaseOffset: w.walkPhase,
                legLRotX: rig.legLPivot?.rotation.x ?? 0,
                legRRotX: rig.legRPivot?.rotation.x ?? 0,
                forwardSpeedFactor: 1.0, swing: 0, reducedMotion: this.reducedMotion,
              });
            }
            if (wt >= 1) {
              w.reached = true;
              if (this.particlesEnabled && this.biomeHandle) {
                this.vfx.spawnTeleportBurst(0, doorZ, this.biomeHandle.portalRig.colorHex, this.biomeHandle.portalRig.accentHex);
              }
            }
          } else if (w.reached) {
            w.warpT = Math.min(1, w.warpT + dt * 5.2);
            const alpha = 1 - w.warpT;
            rig.root.scale.setScalar(Math.max(0.01, alpha));
            if (w.warpT >= 1) {
              w.done = true;
              rig.root.visible = false;
            }
          }
          continue;
        }
      }

      // Standard combat idle, attack lunge, hit recoil & 2-segment spring capes
      const lunge = this.attackLunge.get(uid) ?? 0;
      if (lunge > 0) this.attackLunge.set(uid, Math.max(0, lunge - dt * 3.8));
      const flash = this.hitFlash.get(uid) ?? 0;
      if (flash > 0) this.hitFlash.set(uid, Math.max(0, flash - dt * 4.5));

      const dir = isHero ? -1 : 1;
      const offsetZ = Math.sin(lunge * Math.PI) * 0.95 * dir;
      const basePos = this.rigBasePos.get(uid);
      const idlePhase = this.rigIdlePhase.get(uid) ?? 0;
      rig.root.position.set(basePos ? basePos.x : 0, 0, (basePos ? basePos.z : 0) + offsetZ);
      rig.body.position.y = Math.sin(this.elapsed * 3.2 + idlePhase) * 0.045;
      rig.body.rotation.x = flash > 0.1 ? -0.18 * dir : lunge > 0.1 ? 0.16 * dir : 0;

      if (rig.weaponPivot) {
        rig.weaponPivot.rotation.x = lunge > 0.05 ? -Math.sin(lunge * Math.PI) * 1.15 : 0;
      }
      if (rig.legLPivot) rig.legLPivot.rotation.x *= 0.85;
      if (rig.legRPivot) rig.legRPivot.rotation.x *= 0.85;

      // Weapon aura & floating sigils pulse
      if (rig.weaponAuraMat) {
        rig.weaponAuraMat.opacity = (rig.baseAuraOpacity ?? 0.35) * (0.85 + Math.sin(this.elapsed * 4.5 + idlePhase) * 0.25 + lunge * 0.5);
      }
      if (rig.floatingSigils) {
        for (const sigil of rig.floatingSigils) {
          sigil.rotation.y += dt * 1.2;
        }
      }

      // Cape spring-damper physics
      if (rig.capeSpring && rig.capePivot) {
        stepCapeSpring(rig.capeSpring, rig.capePivot, rig.capeLowerPivot, {
          dt, elapsed: this.elapsed, phaseOffset: idlePhase,
          legLRotX: rig.legLPivot?.rotation.x ?? 0,
          legRRotX: rig.legRPivot?.rotation.x ?? 0,
          forwardSpeedFactor: lunge > 0.1 ? 0.85 : 0.1,
          swing: lunge > 0.05 ? Math.sin(lunge * Math.PI) : 0,
          reducedMotion: this.reducedMotion,
        });
      }
    }

    this.vfx.update(dt);

    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Emit projected head HP labels during combat phases
    this.labelTimer -= dt;
    if (this.labelTimer <= 0 && this.onProjectedLabels) {
      this.labelTimer = 0.06;
      if (!adv || inChest || adv.phase === 'stage_portal' || adv.phase === 'stage_warp') {
        this.onProjectedLabels([]);
      } else {
        const w = this.container.clientWidth || 1;
        const h = this.container.clientHeight || 1;
        const labels: ProjectedLabel[] = [];
        for (const u of adv.combat.units) {
          if (!u.alive) continue;
          const rig = this.rigs.get(u.uid);
          if (!rig || !rig.root.visible) continue;
          _v3A.set(rig.root.position.x, (u.isBoss ? 3.55 : 2.42) * (u.scale > 1.3 ? 1.05 : 1), rig.root.position.z);
          _v3B.copy(_v3A).project(this.camera);
          if (_v3B.z < -1 || _v3B.z > 1) continue;
          const maxHp = Math.max(1, Math.round(u.stats.maxHp));
          const hp = Math.max(0, Math.round(u.stats.hp));
          const shield = Math.max(0, Math.round(u.shield));
          const isBossUnit = u.isBoss || u.isMajorBoss;
          const halfBarW = u.isMajorBoss ? 68 : isBossUnit ? 62 : 53;
          const rawX = (_v3B.x * 0.5 + 0.5) * w;
          const rawY = (-_v3B.y * 0.5 + 0.5) * h;
          const clampedX = w > halfBarW * 2 + 12
            ? Math.max(halfBarW + 6, Math.min(w - halfBarW - 6, rawX))
            : w * 0.5;
          const clampedY = Math.max(40, Math.min(h - 24, rawY));
          labels.push({
            uid: u.uid,
            x: clampedX,
            y: clampedY,
            hp,
            maxHp,
            shield,
            hpPct: Math.max(0, Math.min(100, (hp / maxHp) * 100)),
            shieldPct: Math.max(0, Math.min(100, (shield / maxHp) * 100)),
            isHero: u.isHero,
            isBoss: u.isBoss || u.isMajorBoss,
            isMajorBoss: u.isMajorBoss,
            level: u.level ?? adv.combat.floor,
            alive: u.alive,
            name: u.name,
          });
        }
        this.onProjectedLabels(resolveLabelCollisions(labels, h));
      }
    }

    this.frameId = requestAnimationFrame(this.tick);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect();
    this.reducedMotionQuery?.removeEventListener('change', this.handleReducedMotion);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.clearRigs();
    this.removeChest();
    if (this.biomeHandle) {
      this.scene.remove(this.biomeHandle.group);
      this.biomeHandle.dispose();
      this.biomeHandle = null;
    }
    this.vfx.dispose();
    this.textures.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
