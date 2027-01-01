import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import type {CameraMode, CombatState, GraphicsQuality, ThemeId} from '../core/types';
import {stepCapeSpring} from './capePhysics';
import {resolveLabelCollisions, type ButterflyAnchor, type DungeonSceneOptions, type ProjectedLabel} from './dungeonScene';
import {buildEnemyModel, buildHeroModel, buildPetModel, type CharacterRig} from './models';
import {createProceduralTextures, type ProceduralTexturePack} from './textures';
import {HERO_WEAPON_STYLE, resolveSkillVfxProfile, type WeaponAnimStyle} from './vfxProfiles';
import {CombatVfxSystem} from './vfxSystem';
import {
  VOXEL_WORLD_BIOMES,
  WORLD_BAND_LENGTH,
  biomeIndexForFloor,
  computeObstacleAvoidance,
  generateObstaclesForBand,
  hash2d,
  isMultiCraterComplete,
  lerpAngle,
  nextWorldBiomeIndex,
  sampleMultiCraterInfection,
  shouldRebuildTerrain,
  valleyCenterX,
  voxelGroundHeightAt,
  type InfectionCrater,
  type VoxelObstacle,
  type VoxelWorldBiome,
} from './voxelWorldLogic';

// Grid streaming dimensions (single recycled InstancedMesh treadmill = 2 draw calls!)
const COLS = 35;
const HALF_COLS = Math.floor(COLS / 2); // -17..+17
const ROWS = 58;
const ROWS_AHEAD = 44; // visible horizon forward (-Z)
const TOTAL_CELLS = COLS * ROWS;
const MAX_PARTICLES = 160;
const BAND_CACHE_AHEAD = 6;
const BAND_CACHE_BEHIND = 2;

// Zero-GC scratch objects reused every frame
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _colorB = new THREE.Color();
const _colorC = new THREE.Color();
const _skyCur = new THREE.Color();
const _skyTarget = new THREE.Color();
const _fogCur = new THREE.Color();
const _fogTarget = new THREE.Color();
const _hemiSkyTarget = new THREE.Color();
const _hemiGroundTarget = new THREE.Color();
const _keyTarget = new THREE.Color();
const _rimTarget = new THREE.Color();
const _camDesired = new THREE.Vector3();
const _camLookDesired = new THREE.Vector3();
const _camLookCur = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _rockTarget = new THREE.Color();
const _capTarget = new THREE.Color();
const _wallTarget = new THREE.Color();
const _wallAccTarget = new THREE.Color();
const _prop1Target = new THREE.Color();
const _prop2Target = new THREE.Color();
const _waterTarget = new THREE.Color();
const _lavaTarget = new THREE.Color();
const _lavaGlowTarget = new THREE.Color();
const _deepTarget = new THREE.Color();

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

function createVoxelBlockTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ececec';
  ctx.fillRect(0, 0, size, size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const shade = Math.floor(216 + (hash2d(x * 0.37, y * 0.61) - 0.5) * 34);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(x, y, cell, cell);
    }
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.48)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.18)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWaterfallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#4cc9f0';
  ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 8) {
    const r = hash2d(x, 7.1);
    ctx.fillStyle = r > 0.55 ? 'rgba(235, 252, 255, 0.72)' : 'rgba(28, 128, 186, 0.45)';
    ctx.fillRect(x, 0, 6, size);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(x + 1, Math.floor(r * 44), 4, 14);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

function createLavaTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e84315';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 8) {
    for (let x = 0; x < size; x += 8) {
      const r = hash2d(x * 0.43, y * 0.29);
      ctx.fillStyle = r > 0.72 ? '#ffe066' : r > 0.35 ? '#ff7b1c' : '#9e1b1b';
      ctx.fillRect(x, y, 8, 8);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

interface LandmarkEntry {
  bandIndex: number;
  group: THREE.Group;
  obstacles: VoxelObstacle[];
  lavaMats: THREE.MeshStandardMaterial[];
  waterfallMats: THREE.MeshStandardMaterial[];
  foamMats: THREE.MeshBasicMaterial[];
  rockMats: THREE.MeshStandardMaterial[];
  capMats: THREE.MeshStandardMaterial[];
  wallMats: THREE.MeshStandardMaterial[];
  wallAccMats: THREE.MeshStandardMaterial[];
  propPrimaryMats: THREE.MeshStandardMaterial[];
  propSecondaryMats: THREE.MeshStandardMaterial[];
}

interface SkyProjectile {
  group: THREE.Group;
  start: THREE.Vector3;
  target: THREE.Vector3;
  delay: number;
  elapsed: number;
  duration: number;
  impacted: boolean;
  craterIndex: number;
  trailTimer: number;
  biome: VoxelWorldBiome;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  maxScale: number;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

interface VoxelButterfly {
  group: THREE.Group;
  wingL: THREE.Group;
  wingR: THREE.Group;
  haloMat: THREE.MeshBasicMaterial;
}

function createVoxelButterfly(): VoxelButterfly {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    emissive: 0x6d28d9,
    emissiveIntensity: 0.7,
    roughness: 0.35,
    metalness: 0.25,
    flatShading: true,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.65), bodyMat);
  group.add(body);

  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    emissive: 0x7c3aed,
    emissiveIntensity: 1.05,
    roughness: 0.22,
    metalness: 0.1,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    flatShading: true,
  });

  const makeWing = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.62), wingMat);
    upper.position.set(side * 0.52, 0, -0.1);
    upper.rotation.y = side * 0.22;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.45), wingMat);
    lower.position.set(side * 0.38, 0, 0.32);
    lower.rotation.y = -side * 0.18;
    pivot.add(upper, lower);
    return pivot;
  };

  const wingL = makeWing(-1);
  const wingR = makeWing(1);
  group.add(wingL, wingR);

  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.88, 16), haloMat);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.05;
  group.add(halo);

  return {group, wingL, wingR, haloMat};
}

/**
 * Open Voxel World Dungeon Renderer.
 * Implements the exact same runtime interface as classic DungeonSceneController
 * while transforming the dungeon into an endless forward-marching voxel valley
 * with random mountains, walls, lava pools, waterfalls, obstacle avoidance,
 * and sky-impact biome infection transitions (meteors, cryo comets, spore pods,
 * solar strikes, and arcane rift bolts).
 */
export class VoxelDungeonSceneController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTexturePack;
  private blockTex: THREE.CanvasTexture;
  private waterTex: THREE.CanvasTexture;
  private lavaTex: THREE.CanvasTexture;
  private shadowTex: THREE.CanvasTexture;
  private vfx: CombatVfxSystem;
  private isSoftwareGl: boolean;
  private reducedMotion: boolean;

  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private actorGroup = new THREE.Group();
  private landmarkGroup = new THREE.Group();
  private fxGroup = new THREE.Group();

  // Recycled terrain treadmill (2 draw calls for ~2000 columns!)
  private groundCapMesh: THREE.InstancedMesh;
  private groundSubMesh: THREE.InstancedMesh;
  private skirtMesh: THREE.Mesh;
  private skirtMat: THREE.MeshStandardMaterial;

  // Particle InstancedMesh
  private particleMesh: THREE.InstancedMesh;
  private particles: Particle[] = [];

  // Shared obstacle geometries (disposed on cleanup)
  private unitBoxGeo: THREE.BoxGeometry;
  private ringGeo: THREE.RingGeometry;
  private projConeGeo: THREE.ConeGeometry;
  private projCoreGeo: THREE.IcosahedronGeometry;

  // Cached world landmark bands
  private landmarks = new Map<number, LandmarkEntry>();
  private activeObstacles: VoxelObstacle[] = [];

  // Combat & character state
  private rigs = new Map<string, CharacterRig>();
  private actorLocalPos = new Map<string, THREE.Vector3>();
  private attackLunge = new Map<string, {timer: number; duration: number; dirX: number; dirZ: number; style: WeaponAnimStyle}>();
  private hitFlash = new Map<string, number>();
  private petMesh: THREE.Group | null = null;
  private currentPetId: string | null = null;
  private latestCombat: CombatState | null = null;
  private lastEventId = 0;

  // World progression & marching state
  private partyX = 0;
  private partyZ = 0;
  private marchSpeed = 4.6;
  private marchFactor = 1.0; // smoothly lerps 1 (exploring) <-> 0 (fighting)
  private currentFloor = 1;
  private currentTheme: ThemeId;
  private currentQuality: GraphicsQuality;
  private particlesEnabled: boolean;
  private cameraMode: CameraMode = 'third_person';
  private autoCameraTransition = true;
  private cameraZoom = 1.2;
  private paused = false;

  private envTarget: THREE.WebGLRenderTarget | null = null;
  private lastTerrainStartZ: number | null = null;
  private terrainDirty = true;
  private hasHydratedFloor = false;
  private hasSnappedCamera = false;

  // Biome & sky-impact infection state
  private activeBiomeIdx = 0;
  private targetBiomeIdx: number | null = null;
  private craters: InfectionCrater[] = [];
  private projectiles: SkyProjectile[] = [];
  private shockwaves: ShockwaveRing[] = [];
  private camShake = 0;
  private biomeShiftTimer = 0;
  private curBiomeColors = {
    rock: new THREE.Color(),
    cap: new THREE.Color(),
    wall: new THREE.Color(),
    wallAcc: new THREE.Color(),
    prop1: new THREE.Color(),
    prop2: new THREE.Color(),
    water: new THREE.Color(),
    lava: new THREE.Color(),
    lavaGlow: new THREE.Color(),
    deep: new THREE.Color(),
  };

  // Rewarded ad butterfly
  private butterfly: VoxelButterfly;
  private butterflyVisible = false;
  private butterflyTime = 0;
  private butterflyLastVisibleSent = false;

  // Animation loop & callbacks
  private onProjectedLabels?: (labels: ProjectedLabel[]) => void;
  private onButterflyAnchor?: (anchor: ButterflyAnchor | null) => void;
  private rafId = 0;
  private softTimerId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private labelAccum = 0;
  private resizeObserver: ResizeObserver;
  private handleContextLost: (e: Event) => void;

  constructor(opts: DungeonSceneOptions) {
    this.container = opts.container;
    this.currentTheme = opts.theme;
    this.currentQuality = opts.quality;
    this.particlesEnabled = opts.particlesEnabled;
    this.onProjectedLabels = opts.onProjectedLabels;
    this.onButterflyAnchor = opts.onButterflyAnchor;
    this.isSoftwareGl = detectSoftwareGl();
    this.reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const w = Math.max(1, this.container.clientWidth || 360);
    const h = Math.max(1, this.container.clientHeight || 480);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.currentQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    this.scene = new THREE.Scene();
    const initBiome = VOXEL_WORLD_BIOMES[this.activeBiomeIdx];
    this.syncCurBiomeColors(initBiome);
    _skyCur.setHex(initBiome.skyColor);
    _fogCur.setHex(initBiome.fogColor);
    this.scene.background = _skyCur.clone();
    this.scene.fog = new THREE.FogExp2(initBiome.fogColor, this.currentTheme === 'quartz' ? 0.019 : 0.023);
    this.renderer.toneMappingExposure = this.currentTheme === 'quartz' ? 1.18 : 1.08;

    // Mandatory RoomEnvironment reflections so metal armor & crystals shine
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envTarget.texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.5, 130);
    this.camera.position.set(0, 8.8, 12.6);
    _camLookCur.set(0, 1.4, -8.5);
    this.camera.lookAt(_camLookCur);

    // Warm/cool studio rig matching biome atmosphere
    this.hemiLight = new THREE.HemisphereLight(initBiome.hemiSky, initBiome.hemiGround, 1.05);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(initBiome.keyLight, 2.05);
    this.keyLight.position.set(16, 28, 14);
    this.keyLight.castShadow = !this.isSoftwareGl && this.currentQuality !== 'low';
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.left = -22;
    this.keyLight.shadow.camera.right = 22;
    this.keyLight.shadow.camera.top = 26;
    this.keyLight.shadow.camera.bottom = -22;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 75;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(initBiome.rimLight, 0.9);
    this.rimLight.position.set(-14, 12, -24);
    this.scene.add(this.rimLight);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.blockTex = createVoxelBlockTexture(maxAniso);
    this.waterTex = createWaterfallTexture(maxAniso);
    this.lavaTex = createLavaTexture(maxAniso);
    this.shadowTex = createRadialShadowTexture();
    this.vfx = new CombatVfxSystem();
    this.vfx.configure(this.currentQuality, this.particlesEnabled, this.reducedMotion);
    this.scene.add(this.vfx.group);

    // Shared geometries
    this.unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.ringGeo = new THREE.RingGeometry(0.65, 1.0, 28);
    this.projConeGeo = new THREE.ConeGeometry(0.55, 4.4, 8);
    this.projCoreGeo = new THREE.IcosahedronGeometry(0.65, 0);

    // Recycled Voxel Terrain Treadmill
    const capGeo = new THREE.BoxGeometry(1.01, 0.45, 1.01);
    const capMat = new THREE.MeshStandardMaterial({
      map: this.blockTex,
      roughness: 0.86,
      metalness: 0.04,
      flatShading: true,
    });
    this.groundCapMesh = new THREE.InstancedMesh(capGeo, capMat, TOTAL_CELLS);
    this.groundCapMesh.receiveShadow = true;
    this.groundCapMesh.frustumCulled = false;

    const subGeo = new THREE.BoxGeometry(1.01, 3.6, 1.01);
    const subMat = new THREE.MeshStandardMaterial({
      map: this.blockTex,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
    });
    this.groundSubMesh = new THREE.InstancedMesh(subGeo, subMat, TOTAL_CELLS);
    this.groundSubMesh.receiveShadow = true;
    this.groundSubMesh.frustumCulled = false;

    this.scene.add(this.groundSubMesh, this.groundCapMesh);

    // Infinite deep ground skirt under valley edges so horizon never shows void gaps
    this.skirtMat = new THREE.MeshStandardMaterial({
      color: initBiome.deepColor,
      roughness: 0.95,
      metalness: 0.0,
    });
    this.skirtMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), this.skirtMat);
    this.skirtMesh.rotation.x = -Math.PI / 2;
    this.skirtMesh.position.y = -2.2;
    this.scene.add(this.skirtMesh);

    // Particle pool
    const pGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    const pMat = new THREE.MeshBasicMaterial({color: 0xffffff});
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = 0;
    this.scene.add(this.particleMesh);

    this.scene.add(this.landmarkGroup, this.actorGroup, this.fxGroup);

    // Rewarded Ad Butterfly
    this.butterfly = createVoxelButterfly();
    this.butterfly.group.visible = false;
    this.scene.add(this.butterfly.group);

    // Initialize world around starting point
    this.partyX = valleyCenterX(0);
    this.partyZ = 0;
    this.syncLandmarks();
    this.rebuildTerrainInstances();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTime = performance.now();
    this.scheduleNextTick();
  }

  private handleResize() {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || 360);
    const h = Math.max(1, this.container.clientHeight || 480);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setPaused(paused: boolean) {
    this.paused = paused;
  }

  applyQuality(q: GraphicsQuality) {
    this.currentQuality = q;
    const allowShadow = !this.isSoftwareGl && q !== 'low';
    this.renderer.shadowMap.enabled = allowShadow;
    this.keyLight.castShadow = allowShadow;
    if (allowShadow) {
      const size = q === 'ultra' ? 2048 : q === 'high' ? 1024 : 512;
      if (this.keyLight.shadow.mapSize.x !== size) {
        this.keyLight.shadow.mapSize.set(size, size);
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
      }
    }
    const maxDpr = q === 'low' ? 1 : q === 'medium' ? 1.5 : 2;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr));
    this.vfx.configure(q, this.particlesEnabled, this.reducedMotion);
  }

  setParticlesEnabled(enabled: boolean) {
    this.particlesEnabled = enabled;
    this.vfx.configure(this.currentQuality, enabled, this.reducedMotion);
    if (!enabled) {
      this.particles.length = 0;
      this.particleMesh.count = 0;
    }
  }

  setTheme(theme: ThemeId) {
    if (this.currentTheme === theme) return;
    this.currentTheme = theme;
    this.renderer.toneMappingExposure = theme === 'quartz' ? 1.18 : 1.08;
    const fog = this.scene.fog as THREE.FogExp2;
    fog.density = theme === 'quartz' ? 0.019 : 0.023;
  }

  setCameraConfig(mode: CameraMode, autoTransition: boolean, zoom: number) {
    this.cameraMode = mode;
    this.autoCameraTransition = autoTransition;
    this.cameraZoom = Math.max(0.65, Math.min(1.65, zoom));
  }

  resetCamera() {
    this.cameraZoom = 1.2;
  }

  setAdButterflyVisible(visible: boolean) {
    this.butterflyVisible = visible;
    this.butterfly.group.visible = visible;
    if (!visible && this.butterflyLastVisibleSent) {
      this.butterflyLastVisibleSent = false;
      this.onButterflyAnchor?.(null);
    }
  }

  setActivePet(petId: string | null) {
    if (this.currentPetId === petId) return;
    if (this.petMesh) {
      this.actorGroup.remove(this.petMesh);
      this.petMesh = null;
    }
    this.currentPetId = petId;
    if (petId) {
      this.petMesh = buildPetModel(petId);
      const y = voxelGroundHeightAt(this.partyX - 2.0, this.partyZ + 1.8) + 1.65;
      this.petMesh.position.set(this.partyX - 2.0, y, this.partyZ + 1.8);
      this.actorGroup.add(this.petMesh);
    }
  }

  /** Fires an immediate cinematic sky-impact transition to the next biome! */
  triggerBiomeShiftPreview() {
    const nextIdx = nextWorldBiomeIndex(this.targetBiomeIdx ?? this.activeBiomeIdx);
    this.startBiomeTransition(nextIdx);
  }

  private startBiomeTransition(nextIdx: number) {
    if (nextIdx === this.activeBiomeIdx && this.targetBiomeIdx === null) return;
    // Complete any previous half-finished wave cleanly before launching a new one
    if (this.targetBiomeIdx !== null) {
      this.activeBiomeIdx = this.targetBiomeIdx;
    }
    this.targetBiomeIdx = nextIdx;
    this.craters = [];
    this.clearProjectiles();
    this.biomeShiftTimer = 0;

    const biome = VOXEL_WORLD_BIOMES[nextIdx];
    // Spawn 4 staggered dramatic sky-impact events ahead & flanking the squad
    const offsets: [number, number, number][] = [
      [-5.2, -16, 0.0],
      [4.6, -12, 0.36],
      [-0.8, -22, 0.72],
      [6.2, -26, 1.08],
    ];

    offsets.forEach(([ox, oz, delay], idx) => {
      const tx = Math.max(-14, Math.min(14, this.partyX + ox));
      const tz = this.partyZ + oz;
      const ty = voxelGroundHeightAt(tx, tz);

      const craterIndex = this.craters.length;
      this.craters.push({
        x: tx,
        z: tz,
        radius: 0,
        maxRadius: 56,
        seedOffset: idx * 2.1 + Math.random() * 1.8,
        active: false,
      });

      const group = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({color: biome.projectileCore});
      const trailMat = new THREE.MeshBasicMaterial({
        color: biome.projectileTrail,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });

      let startOffsetX = 14;
      let startOffsetY = 26;
      let startOffsetZ = -10;
      let duration = 0.72;

      if (biome.cataclysm === 'spore_pods') {
        startOffsetX = (idx % 2 === 0 ? -1 : 1) * 5;
        startOffsetY = 20;
        startOffsetZ = -4;
        duration = 1.05;
        const pod = new THREE.Mesh(this.projCoreGeo, coreMat);
        pod.scale.setScalar(1.05);
        const halo = new THREE.Mesh(this.projConeGeo, trailMat);
        halo.scale.set(0.65, 0.7, 0.65);
        halo.position.y = 1.8;
        group.add(pod, halo);
      } else if (biome.cataclysm === 'solar_strikes' || biome.cataclysm === 'arcane_bolts') {
        startOffsetX = 0;
        startOffsetY = 30;
        startOffsetZ = 0;
        duration = 0.42;
        const lance = new THREE.Mesh(this.projConeGeo, coreMat);
        lance.scale.set(biome.cataclysm === 'solar_strikes' ? 1.15 : 0.75, 2.4, 1.0);
        lance.rotation.x = Math.PI;
        const sheath = new THREE.Mesh(this.projConeGeo, trailMat);
        sheath.scale.set(1.7, 2.6, 1.7);
        sheath.rotation.x = Math.PI;
        group.add(lance, sheath);
      } else {
        // Meteors (Lava/Nether) & Cryo Comets (Glacial Tundra) streak diagonally!
        startOffsetX = idx % 2 === 0 ? 15 : -13;
        startOffsetY = 25;
        startOffsetZ = -8;
        duration = 0.68;
        const boulder = new THREE.Mesh(this.projCoreGeo, coreMat);
        boulder.scale.setScalar(biome.cataclysm === 'meteors' ? 1.5 : 1.25);
        const tail = new THREE.Mesh(this.projConeGeo, trailMat);
        tail.position.y = 2.4;
        tail.scale.set(1.1, 1.35, 1.1);
        group.add(boulder, tail);
      }

      const start = new THREE.Vector3(tx + startOffsetX, ty + startOffsetY, tz + startOffsetZ);
      const target = new THREE.Vector3(tx, ty + 0.15, tz);
      group.position.copy(start);
      // Align local +Y (tail axis) toward start so nose always points straight along travel vector
      _dir.subVectors(start, target).normalize();
      _quat.setFromUnitVectors(_up, _dir);
      group.quaternion.copy(_quat);
      group.visible = false;
      this.fxGroup.add(group);

      this.projectiles.push({
        group,
        start,
        target,
        delay,
        elapsed: 0,
        duration,
        impacted: false,
        craterIndex,
        trailTimer: 0,
        biome,
      });
    });
    this.terrainDirty = true;
  }

  private clearProjectiles() {
    for (const p of this.projectiles) {
      this.fxGroup.remove(p.group);
      p.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat.dispose();
        }
      });
    }
    this.projectiles.length = 0;
  }

  private spawnShockwave(x: number, y: number, z: number, colorHex: number, maxScale = 9.5) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.25, z);
    mesh.scale.setScalar(0.5);
    this.fxGroup.add(mesh);
    this.shockwaves.push({mesh, mat, age: 0, duration: 0.95, maxScale});
  }

  private spawnParticles(x: number, y: number, z: number, colorHex: number, count: number, speed = 5.5, lift = 5.2, scale = 0.26) {
    if (!this.particlesEnabled) return;
    const baseColor = new THREE.Color(colorHex);
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.75) * speed;
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(ang) * spd,
        vy: lift * (0.4 + Math.random() * 0.85),
        vz: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.55,
        scale: scale * (0.7 + Math.random() * 0.7),
        color: baseColor.clone(),
      });
    }
  }

  syncCombat(combat: CombatState) {
    this.latestCombat = combat;
    const desiredBiome = biomeIndexForFloor(combat.floor);

    if (!this.hasHydratedFloor) {
      this.hasHydratedFloor = true;
      this.currentFloor = combat.floor;
      this.activeBiomeIdx = desiredBiome;
      this.applyBiomeImmediate(VOXEL_WORLD_BIOMES[desiredBiome]);
      this.terrainDirty = true;
      if (!this.hasSnappedCamera) {
        this.hasSnappedCamera = true;
        this.snapCameraToParty(combat);
      }
    } else if (combat.floor !== this.currentFloor) {
      this.currentFloor = combat.floor;
      this.vfx.reset();
      this.attackLunge.clear();
      this.hitFlash.clear();

      // Trigger dramatic sky-impact infection transition whenever floor enters a new biome band!
      if (desiredBiome !== this.activeBiomeIdx && desiredBiome !== this.targetBiomeIdx) {
        this.startBiomeTransition(desiredBiome);
      }
    }

    // Track combat units & spawn/remove rigs seamlessly
    const activeUids = new Set(combat.units.map((u) => u.uid));
    for (const [uid, rig] of this.rigs.entries()) {
      if (!activeUids.has(uid)) {
        this.actorGroup.remove(rig.root);
        this.rigs.delete(uid);
        this.actorLocalPos.delete(uid);
        this.attackLunge.delete(uid);
        this.hitFlash.delete(uid);
      }
    }

    const heroes = combat.units.filter((u) => u.isHero);
    const enemies = combat.units.filter((u) => !u.isHero);

    combat.units.forEach((u) => {
      if (!this.rigs.has(u.uid)) {
        const rig = u.isHero
          ? buildHeroModel(u.heroId ?? 'demirkan', this.shadowTex, this.textures)
          : buildEnemyModel(
              u.enemyType ?? 'goblin',
              u.color,
              u.accent,
              u.scale || 1,
              u.isBoss,
              u.isMajorBoss,
              this.shadowTex,
              this.textures,
            );
        const slotIdx = u.isHero ? heroes.indexOf(u) : enemies.indexOf(u);
        const localOff = this.computeLocalFormationSlot(u.isHero, Math.max(0, slotIdx), u.isHero ? heroes.length : enemies.length);
        this.actorLocalPos.set(u.uid, localOff.clone());
        const wx = this.partyX + localOff.x;
        const wz = this.partyZ + localOff.z;
        rig.root.position.set(wx, voxelGroundHeightAt(wx, wz), wz);
        rig.root.rotation.y = 0;
        this.actorGroup.add(rig.root);
        this.rigs.set(u.uid, rig);
      }
    });

    // React to fresh combat events with attack lunges, flashes, and skill VFX
    if (combat.events.length > 0) {
      const fresh = combat.events.filter((e) => e.id > this.lastEventId);
      if (fresh.length > 0) {
        this.lastEventId = fresh[fresh.length - 1].id;
        for (const ev of fresh) {
          if (ev.actorUid && (ev.type === 'attack' || ev.type === 'skill' || ev.type === 'heal')) {
            const srcRig = this.rigs.get(ev.actorUid);
            const tgtRig = ev.targetUid ? this.rigs.get(ev.targetUid) : null;
            const srcUnit = combat.units.find((u) => u.uid === ev.actorUid);
            if (srcRig && tgtRig) {
              const dx = tgtRig.root.position.x - srcRig.root.position.x;
              const dz = tgtRig.root.position.z - srcRig.root.position.z;
              const len = Math.max(0.001, Math.hypot(dx, dz));
              const style: WeaponAnimStyle =
                srcUnit?.isHero && srcUnit.heroId
                  ? HERO_WEAPON_STYLE[srcUnit.heroId]
                  : 'greatsword';
              this.attackLunge.set(ev.actorUid, {
                timer: 0,
                duration: 0.34,
                dirX: dx / len,
                dirZ: dz / len,
                style,
              });
              if ((ev.type === 'skill' || ev.type === 'heal') && srcUnit && this.particlesEnabled) {
                const profile = resolveSkillVfxProfile({
                  heroId: srcUnit.heroId,
                  enemyType: srcUnit.enemyType,
                  fallbackColor: srcUnit.accent || srcUnit.color,
                  isBoss: srcUnit.isBoss,
                  actionType: ev.type,
                });
                this.vfx.playSkillVfx(profile, srcRig.root.position, [tgtRig.root.position]);
              }
            }
          }
          if (ev.targetUid && (ev.type === 'attack' || ev.type === 'skill' || ev.type === 'dot')) {
            this.hitFlash.set(ev.targetUid, 0.16);
          }
        }
      }
    }
  }

  private computeLocalFormationSlot(isHero: boolean, idx: number, total: number): THREE.Vector3 {
    const spread = Math.max(1, total - 1);
    const centered = total === 1 ? 0 : idx - spread / 2;
    if (isHero) {
      // Compact arrow wedge behind front tank marching forward (-Z)
      const x = centered * 2.15;
      const z = Math.abs(centered) * 0.95 + (idx === 0 ? -0.35 : 0.45);
      return new THREE.Vector3(x, 0, z);
    }
    // Enemy wave lined up ahead of the heroes along -Z
    const row = Math.floor(idx / 3);
    const col = idx % 3;
    const colsInRow = Math.min(3, total - row * 3);
    const x = (col - (colsInRow - 1) / 2) * 2.1;
    const z = -6.8 - row * 2.1;
    return new THREE.Vector3(x, 0, z);
  }

  private buildLandmarkBand(bandIndex: number): LandmarkEntry {
    const group = new THREE.Group();
    const obstacles = generateObstaclesForBand(bandIndex);
    const biome = VOXEL_WORLD_BIOMES[this.activeBiomeIdx];
    const lavaMats: THREE.MeshStandardMaterial[] = [];
    const waterfallMats: THREE.MeshStandardMaterial[] = [];
    const foamMats: THREE.MeshBasicMaterial[] = [];
    const rockMats: THREE.MeshStandardMaterial[] = [];
    const capMats: THREE.MeshStandardMaterial[] = [];
    const wallMats: THREE.MeshStandardMaterial[] = [];
    const wallAccMats: THREE.MeshStandardMaterial[] = [];
    const propPrimaryMats: THREE.MeshStandardMaterial[] = [];
    const propSecondaryMats: THREE.MeshStandardMaterial[] = [];

    const makeMat = (color: THREE.Color, rough = 0.88, metal = 0.05) =>
      new THREE.MeshStandardMaterial({
        color: color.clone(),
        map: this.blockTex,
        roughness: rough,
        metalness: metal,
        flatShading: true,
      });

    const rockMat = makeMat(this.curBiomeColors.rock, 0.92, 0.04);
    const capMat = makeMat(this.curBiomeColors.cap, 0.8, 0.06);
    const wallMat = makeMat(this.curBiomeColors.wall, 0.88, 0.08);
    const wallAccMat = makeMat(this.curBiomeColors.wallAcc, 0.72, 0.14);
    rockMats.push(rockMat);
    capMats.push(capMat);
    wallMats.push(wallMat);
    wallAccMats.push(wallAccMat);

    for (const o of obstacles) {
      const baseY = voxelGroundHeightAt(o.x, o.z);
      if (o.type === 'mountain') {
        const layers = 3;
        for (let l = 0; l < layers; l++) {
          const w = o.halfW * 2 - l * 1.4;
          const d = o.halfD * 2 - l * 1.4;
          const lh = o.height / layers;
          const isBase = l === 0;
          const isCap = l === layers - 1;
          const mesh = new THREE.Mesh(this.unitBoxGeo, isCap ? capMat : rockMat);
          const extraDepth = isBase ? 0.85 : 0.14;
          mesh.scale.set(w, lh + extraDepth, d);
          mesh.position.set(
            o.x + (l % 2 === 0 ? 0.16 : -0.16),
            baseY + l * lh + lh * 0.5 - (isBase ? 0.45 : 0.1),
            o.z,
          );
          mesh.castShadow = !this.isSoftwareGl;
          mesh.receiveShadow = true;
          group.add(mesh);
        }
      } else if (o.type === 'wall') {
        const blocks = 4;
        for (let b = 0; b < blocks; b++) {
          const bx = o.x + (b - (blocks - 1) / 2) * 1.15;
          const bh = o.height * (0.72 + hash2d(b, bandIndex) * 0.48);
          const m = new THREE.Mesh(this.unitBoxGeo, b % 2 === 0 ? wallMat : wallAccMat);
          m.scale.set(1.08, bh + 0.6, 1.18);
          m.position.set(bx, baseY + bh * 0.5 - 0.35, o.z);
          m.castShadow = !this.isSoftwareGl;
          m.receiveShadow = true;
          group.add(m);
        }
      } else if (o.type === 'lava_pool') {
        const rimMat = new THREE.MeshStandardMaterial({
          color: 0x261c22,
          map: this.blockTex,
          roughness: 0.9,
          metalness: 0.16,
          flatShading: true,
        });
        rockMats.push(rimMat);
        // Deep recessed rim so lava pool sits flush even across terraced steps
        const rim = new THREE.Mesh(this.unitBoxGeo, rimMat);
        rim.scale.set(o.radius * 2.08, 0.92, o.radius * 2.08);
        rim.position.set(o.x, baseY - 0.3, o.z);
        rim.receiveShadow = true;
        group.add(rim);

        const lavaMat = new THREE.MeshStandardMaterial({
          color: this.curBiomeColors.lava.clone(),
          emissive: this.curBiomeColors.lavaGlow.clone(),
          emissiveIntensity: 1.05,
          map: this.lavaTex,
          roughness: 0.38,
          metalness: 0.05,
        });
        lavaMats.push(lavaMat);
        const core = new THREE.Mesh(this.unitBoxGeo, lavaMat);
        core.scale.set(o.radius * 1.72, 0.24, o.radius * 1.72);
        core.position.set(o.x, baseY + 0.14, o.z);
        group.add(core);
      } else {
        // Tall grounded cliff ridge + scrolling cyan-white waterfall + basin pool + foam splash
        const cliff = new THREE.Mesh(this.unitBoxGeo, rockMat);
        cliff.scale.set(o.halfW * 1.9, o.height + 0.85, o.halfD * 1.45);
        cliff.position.set(o.x + o.side * 0.75, baseY + o.height * 0.5 - 0.45, o.z);
        cliff.castShadow = !this.isSoftwareGl;
        cliff.receiveShadow = true;
        group.add(cliff);

        const cap = new THREE.Mesh(this.unitBoxGeo, capMat);
        cap.scale.set(o.halfW * 1.98, 0.52, o.halfD * 1.52);
        cap.position.set(o.x + o.side * 0.75, baseY + o.height - 0.02, o.z);
        group.add(cap);

        const wMat = new THREE.MeshStandardMaterial({
          color: this.curBiomeColors.water.clone(),
          emissive: this.curBiomeColors.water.clone(),
          emissiveIntensity: 0.34,
          map: this.waterTex,
          transparent: true,
          opacity: 0.88,
          roughness: 0.16,
          metalness: 0.05,
        });
        waterfallMats.push(wMat);
        const fall = new THREE.Mesh(this.unitBoxGeo, wMat);
        fall.scale.set(0.36, o.height - 0.15, 2.28);
        fall.position.set(o.x - o.side * 1.38, baseY + (o.height - 0.15) * 0.5, o.z);
        group.add(fall);

        const pool = new THREE.Mesh(this.unitBoxGeo, wMat);
        pool.scale.set(3.3, 0.65, 3.7);
        pool.position.set(o.x - o.side * 2.15, baseY - 0.18, o.z);
        group.add(pool);

        // Translucent splash foam strip at the base of the cascade
        const fMat = new THREE.MeshBasicMaterial({
          color: biome.waterFoam,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        });
        foamMats.push(fMat);
        const foam = new THREE.Mesh(this.unitBoxGeo, fMat);
        foam.scale.set(1.05, 0.24, 2.55);
        foam.position.set(o.x - o.side * 1.62, baseY + 0.19, o.z);
        group.add(foam);
      }
    }

    // Add 3 scenic voxel trees/crystals along outer valley edges (zero path blockage)
    const p1Mat = makeMat(this.curBiomeColors.prop1, 0.9, 0.02);
    const p2Mat = makeMat(this.curBiomeColors.prop2, 0.76, 0.08);
    propPrimaryMats.push(p1Mat);
    propSecondaryMats.push(p2Mat);
    for (let t = 0; t < 3; t++) {
      const r = hash2d(bandIndex * 11.3, t * 7.7);
      const side = t % 2 === 0 ? -1 : 1;
      const tz = bandIndex * WORLD_BAND_LENGTH + (r - 0.5) * 9.0;
      const tx = Math.max(-16, Math.min(16, valleyCenterX(tz) + side * (9.5 + r * 5.2)));
      const ty = voxelGroundHeightAt(tx, tz);
      const trunkH = 1.9 + r * 0.8;
      const trunk = new THREE.Mesh(this.unitBoxGeo, p1Mat);
      trunk.scale.set(0.55, trunkH, 0.55);
      trunk.position.set(tx, ty + trunkH * 0.5 - 0.2, tz);
      const crown = new THREE.Mesh(this.unitBoxGeo, p2Mat);
      crown.scale.set(1.85 + r * 0.7, 1.48, 1.85 + r * 0.7);
      crown.position.set(tx, ty + trunkH + 0.42, tz);
      crown.castShadow = !this.isSoftwareGl;
      group.add(trunk, crown);
    }

    return {
      bandIndex,
      group,
      obstacles,
      lavaMats,
      waterfallMats,
      foamMats,
      rockMats,
      capMats,
      wallMats,
      wallAccMats,
      propPrimaryMats,
      propSecondaryMats,
    };
  }

  private syncLandmarks() {
    const centerBand = Math.floor(this.partyZ / WORLD_BAND_LENGTH);
    const minBand = centerBand - BAND_CACHE_AHEAD;
    const maxBand = centerBand + BAND_CACHE_BEHIND;

    // Dispose distant bands behind camera
    for (const [bIdx, entry] of this.landmarks.entries()) {
      if (bIdx < minBand || bIdx > maxBand) {
        this.landmarkGroup.remove(entry.group);
        for (const m of [
          ...entry.lavaMats,
          ...entry.waterfallMats,
          ...entry.foamMats,
          ...entry.rockMats,
          ...entry.capMats,
          ...entry.wallMats,
          ...entry.wallAccMats,
          ...entry.propPrimaryMats,
          ...entry.propSecondaryMats,
        ]) {
          m.dispose();
        }
        this.landmarks.delete(bIdx);
      }
    }

    // Build newly entering bands ahead on the horizon
    for (let b = minBand; b <= maxBand; b++) {
      if (!this.landmarks.has(b)) {
        const entry = this.buildLandmarkBand(b);
        this.landmarks.set(b, entry);
        this.landmarkGroup.add(entry.group);
      }
    }

    // Flatten active collision obstacles for fast steering lookup
    const flat: VoxelObstacle[] = [];
    for (const entry of this.landmarks.values()) {
      for (let i = 0; i < entry.obstacles.length; i++) flat.push(entry.obstacles[i]);
    }
    this.activeObstacles = flat;
  }

  private rebuildTerrainInstances() {
    const biomeA = VOXEL_WORLD_BIOMES[this.activeBiomeIdx];
    const biomeB = this.targetBiomeIdx !== null ? VOXEL_WORLD_BIOMES[this.targetBiomeIdx] : null;
    const startZ = Math.floor(this.partyZ) - ROWS_AHEAD;

    let idx = 0;
    for (let rz = 0; rz < ROWS; rz++) {
      const wz = startZ + rz;
      const pathX = valleyCenterX(wz);

      for (let rx = 0; rx < COLS; rx++) {
        const wx = rx - HALF_COLS;
        const groundY = voxelGroundHeightAt(wx, wz);
        const onPath = Math.abs(wx - pathX) < 1.95;

        let activeBiome = biomeA;
        let popY = 0;
        let frontier = 0;

        if (biomeB && this.craters.length > 0) {
          const sample = sampleMultiCraterInfection(wx, wz, this.craters, 2.8);
          if (sample.infected) activeBiome = biomeB;
          frontier = sample.frontier;
          popY = frontier * 0.42;
        }

        const n = hash2d(wx, wz);
        if (onPath) {
          _color.setHex(activeBiome.pathColor);
        } else {
          _color.setHex(n > 0.48 ? activeBiome.topA : activeBiome.topB);
        }
        if (frontier > 0.05 && biomeB) {
          _colorB.setHex(biomeB.frontierGlow);
          _color.lerp(_colorB, Math.min(1, frontier * 0.85));
        }

        // Top cap block (flush top face at groundY)
        _pos.set(wx, groundY - 0.225 + popY, wz);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.groundCapMesh.setMatrixAt(idx, _mat4);
        this.groundCapMesh.setColorAt(idx, _color);

        // Thick sub-column block underneath
        _colorC.setHex(n > 0.35 ? activeBiome.sideColor : activeBiome.deepColor);
        _pos.set(wx, groundY - 2.25 + popY * 0.5, wz);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.groundSubMesh.setMatrixAt(idx, _mat4);
        this.groundSubMesh.setColorAt(idx, _colorC);

        idx++;
      }
    }

    this.lastTerrainStartZ = startZ;
    this.terrainDirty = false;
    this.groundCapMesh.instanceMatrix.needsUpdate = true;
    this.groundSubMesh.instanceMatrix.needsUpdate = true;
    if (this.groundCapMesh.instanceColor) this.groundCapMesh.instanceColor.needsUpdate = true;
    if (this.groundSubMesh.instanceColor) this.groundSubMesh.instanceColor.needsUpdate = true;
  }

  private scheduleNextTick() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.rafId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl.fenceSync) {
      this.softTimerId = window.setTimeout(cb, 85);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.softTimerId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        this.softTimerId = window.setTimeout(cb, 85);
      }
    };
    this.softTimerId = window.setTimeout(poll, 6);
  }

  private tick() {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, Math.min(0.05, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (!this.paused) {
      this.stepSimulation(rawDt);
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  }

  private stepSimulation(dt: number) {
    this.elapsed += dt;
    const combat = this.latestCombat;
    const phase = combat?.phase ?? 'exploring';

    // March smoothly forward during exploring/victory; pause gracefully to fight waves
    const targetMarch = phase === 'fighting' ? 0.0 : phase === 'defeat' ? 0.15 : 1.0;
    this.marchFactor = THREE.MathUtils.lerp(this.marchFactor, targetMarch, 1 - Math.exp(-4.5 * dt));
    const dzMove = -this.marchSpeed * this.marchFactor * dt;
    this.partyZ += dzMove;

    // Curve gently toward valley center while smoothly steering around obstacles!
    const desiredX = valleyCenterX(this.partyZ - 2.0);
    const avoid = computeObstacleAvoidance(this.partyX, this.partyZ, this.activeObstacles, 1.35);
    const steerX = (desiredX - this.partyX) * 1.4 + avoid.x;
    this.partyX = THREE.MathUtils.clamp(this.partyX + steerX * dt * Math.max(0.35, this.marchFactor), -12.5, 12.5);

    // Keep landmarks streaming seamlessly ahead of the marching squad
    this.syncLandmarks();

    // Scroll waterfall & lava textures continuously
    this.waterTex.offset.y -= dt * 1.85;
    this.lavaTex.offset.x += dt * 0.22;
    this.lavaTex.offset.y += dt * 0.14;

    // Pulse lava embers & spawn occasional waterfall mist puffs
    const pulse = 0.92 + Math.sin(this.elapsed * 3.8) * 0.24;
    for (const entry of this.landmarks.values()) {
      for (const lm of entry.lavaMats) lm.emissiveIntensity = pulse;
      if (this.particlesEnabled && Math.random() < dt * 2.2) {
        for (const o of entry.obstacles) {
          if (o.type === 'lava_pool' && Math.abs(o.z - this.partyZ) < 28) {
            const by = voxelGroundHeightAt(o.x, o.z) + 0.35;
            this.spawnParticles(o.x + (Math.random() - 0.5) * 2.2, by, o.z + (Math.random() - 0.5) * 2.2, 0xff9a33, 1, 1.1, 2.8, 0.16);
          } else if (o.type === 'waterfall' && Math.abs(o.z - this.partyZ) < 30) {
            const by = voxelGroundHeightAt(o.x, o.z) + 0.25;
            this.spawnParticles(o.x - o.side * 1.8, by, o.z + (Math.random() - 0.5) * 1.8, 0xe8faff, 1, 1.4, 2.0, 0.22);
          }
        }
      }
    }

    // Advance sky-impact biome transition projectiles & crater expansion waves
    this.stepBiomeCataclysm(dt);

    // Only rebuild the ~2,030-column terrain buffer when row index advances or biome wave moves!
    const currentStartZ = Math.floor(this.partyZ) - ROWS_AHEAD;
    if (shouldRebuildTerrain(currentStartZ, this.lastTerrainStartZ, this.targetBiomeIdx !== null, this.terrainDirty)) {
      this.rebuildTerrainInstances();
    }
    this.stepAtmosphere(dt);

    // Move key light shadow frustum & skirt plane with the marching squad
    this.keyLight.position.set(this.partyX + 16, 28, this.partyZ + 14);
    this.keyLight.target.position.set(this.partyX, 0, this.partyZ - 6);
    this.skirtMesh.position.set(this.partyX, -2.2, this.partyZ - 12);

    // Update heroes, enemies, pet, and combat VFX
    this.stepActors(dt, combat);
    this.vfx.update(dt);
    this.stepParticles(dt);

    // Update elevated rear-follow RPG chase camera
    this.stepCamera(dt, combat);

    // Update floating rewarded ad butterfly & projected overhead HP bars
    this.stepButterfly(dt);
    this.labelAccum += dt;
    if (this.labelAccum >= 0.05) {
      this.labelAccum = 0;
      this.emitProjectedLabels(combat);
    }
  }

  private stepBiomeCataclysm(dt: number) {
    if (this.targetBiomeIdx === null) return;
    this.biomeShiftTimer += dt;
    const targetBiome = VOXEL_WORLD_BIOMES[this.targetBiomeIdx];

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (p.impacted) continue;
      if (this.biomeShiftTimer < p.delay) continue;

      p.group.visible = true;
      p.elapsed += dt;
      const t = Math.min(1, p.elapsed / p.duration);
      // Slight accelerating fall curve
      const ease = t * t * (0.4 + 0.6 * t);
      p.group.position.lerpVectors(p.start, p.target, ease);
      _dir.subVectors(p.start, p.target).normalize();
      _quat.setFromUnitVectors(_up, _dir);
      p.group.quaternion.copy(_quat);

      p.trailTimer -= dt;
      if (p.trailTimer <= 0 && this.particlesEnabled) {
        p.trailTimer = 0.04;
        this.spawnParticles(
          p.group.position.x,
          p.group.position.y,
          p.group.position.z,
          p.biome.projectileTrail,
          2,
          2.0,
          1.4,
          0.26,
        );
      }

      if (t >= 1) {
        p.impacted = true;
        p.group.visible = false;
        const crater = this.craters[p.craterIndex];
        if (crater) crater.active = true;
        this.camShake = Math.max(this.camShake, 0.42);
        this.spawnShockwave(p.target.x, p.target.y, p.target.z, p.biome.frontierGlow, 10.5);
        this.spawnParticles(p.target.x, p.target.y + 0.4, p.target.z, p.biome.particleColor, 20, 7.5, 6.8, 0.28);
      }
    }

    // Expand every active crater wave outward fast enough to engulf the marching horizon
    for (let i = 0; i < this.craters.length; i++) {
      const c = this.craters[i];
      if (c.active && c.radius < c.maxRadius) {
        c.radius += dt * 14.5;
      }
    }

    // Update shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += dt;
      const u = s.age / s.duration;
      if (u >= 1) {
        this.fxGroup.remove(s.mesh);
        s.mat.dispose();
        this.shockwaves.splice(i, 1);
      } else {
        s.mesh.scale.setScalar(0.5 + u * s.maxScale);
        s.mat.opacity = (1 - u) * 0.9;
      }
    }

    // Complete transition cleanly once all impact waves engulf the corridor
    if (this.craters.length > 0 && this.craters.every((c) => c.active) && isMultiCraterComplete(this.craters)) {
      this.activeBiomeIdx = this.targetBiomeIdx;
      this.targetBiomeIdx = null;
      this.craters = [];
      this.clearProjectiles();
      this.terrainDirty = true;
      this.syncCurBiomeColors(targetBiome);
      this.tintAllLandmarks(targetBiome);
    }
  }

  private syncCurBiomeColors(biome: VoxelWorldBiome) {
    this.curBiomeColors.rock.setHex(biome.mountainColor);
    this.curBiomeColors.cap.setHex(biome.mountainCap);
    this.curBiomeColors.wall.setHex(biome.wallColor);
    this.curBiomeColors.wallAcc.setHex(biome.wallAccent);
    this.curBiomeColors.prop1.setHex(biome.propPrimary);
    this.curBiomeColors.prop2.setHex(biome.propSecondary);
    this.curBiomeColors.water.setHex(biome.waterTop);
    this.curBiomeColors.lava.setHex(biome.hazardTop);
    this.curBiomeColors.lavaGlow.setHex(biome.hazardGlow);
    this.curBiomeColors.deep.setHex(biome.deepColor);
  }

  private applyBiomeImmediate(biome: VoxelWorldBiome) {
    this.syncCurBiomeColors(biome);
    _skyCur.setHex(biome.skyColor);
    _fogCur.setHex(biome.fogColor);
    (this.scene.background as THREE.Color).copy(_skyCur);
    (this.scene.fog as THREE.FogExp2).color.copy(_fogCur);
    this.hemiLight.color.setHex(biome.hemiSky);
    this.hemiLight.groundColor.setHex(biome.hemiGround);
    this.keyLight.color.setHex(biome.keyLight);
    this.rimLight.color.setHex(biome.rimLight);
    this.tintAllLandmarks(biome);
  }

  private tintAllLandmarks(biome: VoxelWorldBiome) {
    for (const entry of this.landmarks.values()) {
      for (const m of entry.rockMats) m.color.setHex(biome.mountainColor);
      for (const m of entry.capMats) m.color.setHex(biome.mountainCap);
      for (const m of entry.wallMats) m.color.setHex(biome.wallColor);
      for (const m of entry.wallAccMats) m.color.setHex(biome.wallAccent);
      for (const m of entry.propPrimaryMats) m.color.setHex(biome.propPrimary);
      for (const m of entry.propSecondaryMats) m.color.setHex(biome.propSecondary);
      for (const m of entry.waterfallMats) {
        m.color.setHex(biome.waterTop);
        m.emissive.setHex(biome.waterTop);
      }
      for (const m of entry.foamMats) m.color.setHex(biome.waterFoam);
      for (const m of entry.lavaMats) {
        m.color.setHex(biome.hazardTop);
        m.emissive.setHex(biome.hazardGlow);
      }
    }
    this.skirtMat.color.setHex(biome.deepColor);
  }

  private stepAtmosphere(dt: number) {
    const biome = VOXEL_WORLD_BIOMES[this.targetBiomeIdx ?? this.activeBiomeIdx];
    const lerpT = 1 - Math.exp(-1.8 * dt);
    _skyTarget.setHex(biome.skyColor);
    _fogTarget.setHex(biome.fogColor);
    _hemiSkyTarget.setHex(biome.hemiSky);
    _hemiGroundTarget.setHex(biome.hemiGround);
    _keyTarget.setHex(biome.keyLight);
    _rimTarget.setHex(biome.rimLight);

    _skyCur.lerp(_skyTarget, lerpT);
    _fogCur.lerp(_fogTarget, lerpT);
    (this.scene.background as THREE.Color).copy(_skyCur);
    (this.scene.fog as THREE.FogExp2).color.copy(_fogCur);
    this.hemiLight.color.lerp(_hemiSkyTarget, lerpT);
    this.hemiLight.groundColor.lerp(_hemiGroundTarget, lerpT);
    this.keyLight.color.lerp(_keyTarget, lerpT);
    this.rimLight.color.lerp(_rimTarget, lerpT);

    // Smoothly morph obstacle materials alongside the sky/ground transition wave
    _rockTarget.setHex(biome.mountainColor);
    _capTarget.setHex(biome.mountainCap);
    _wallTarget.setHex(biome.wallColor);
    _wallAccTarget.setHex(biome.wallAccent);
    _prop1Target.setHex(biome.propPrimary);
    _prop2Target.setHex(biome.propSecondary);
    _waterTarget.setHex(biome.waterTop);
    _lavaTarget.setHex(biome.hazardTop);
    _lavaGlowTarget.setHex(biome.hazardGlow);
    _deepTarget.setHex(biome.deepColor);

    this.curBiomeColors.rock.lerp(_rockTarget, lerpT);
    this.curBiomeColors.cap.lerp(_capTarget, lerpT);
    this.curBiomeColors.wall.lerp(_wallTarget, lerpT);
    this.curBiomeColors.wallAcc.lerp(_wallAccTarget, lerpT);
    this.curBiomeColors.prop1.lerp(_prop1Target, lerpT);
    this.curBiomeColors.prop2.lerp(_prop2Target, lerpT);
    this.curBiomeColors.water.lerp(_waterTarget, lerpT);
    this.curBiomeColors.lava.lerp(_lavaTarget, lerpT);
    this.curBiomeColors.lavaGlow.lerp(_lavaGlowTarget, lerpT);
    this.curBiomeColors.deep.lerp(_deepTarget, lerpT);

    this.skirtMat.color.copy(this.curBiomeColors.deep);
    if (this.targetBiomeIdx !== null) {
      for (const entry of this.landmarks.values()) {
        for (const m of entry.rockMats) m.color.lerp(_rockTarget, lerpT);
        for (const m of entry.capMats) m.color.lerp(_capTarget, lerpT);
        for (const m of entry.wallMats) m.color.lerp(_wallTarget, lerpT);
        for (const m of entry.wallAccMats) m.color.lerp(_wallAccTarget, lerpT);
        for (const m of entry.propPrimaryMats) m.color.lerp(_prop1Target, lerpT);
        for (const m of entry.propSecondaryMats) m.color.lerp(_prop2Target, lerpT);
        for (const m of entry.waterfallMats) {
          m.color.lerp(_waterTarget, lerpT);
          m.emissive.lerp(_waterTarget, lerpT);
        }
        for (const m of entry.lavaMats) {
          m.color.lerp(_lavaTarget, lerpT);
          m.emissive.lerp(_lavaGlowTarget, lerpT);
        }
      }
    }
  }

  private stepActors(dt: number, combat: CombatState | null) {
    if (!combat) return;
    const heroes = combat.units.filter((u) => u.isHero);
    const enemies = combat.units.filter((u) => !u.isHero);
    const strideFreq = 8.5 * Math.max(0.35, this.marchFactor);

    for (const u of combat.units) {
      const rig = this.rigs.get(u.uid);
      if (!rig) continue;

      const idx = u.isHero ? heroes.indexOf(u) : enemies.indexOf(u);
      const total = u.isHero ? heroes.length : enemies.length;
      const slot = this.computeLocalFormationSlot(u.isHero, Math.max(0, idx), total);
      let tx = this.partyX + slot.x;
      let tz = this.partyZ + slot.z;

      // Avoid placing heroes or enemies inside mountains, walls, lava pools, or waterfalls
      const av = computeObstacleAvoidance(tx, tz, this.activeObstacles, 1.0);
      tx += av.x * 0.5;
      tz += av.z * 0.35;

      // Keep enemies smoothly ahead during exploring phase so they greet the marching squad
      if (!u.isHero && combat.phase === 'exploring') {
        tz -= 5.0;
      }

      const prevX = rig.root.position.x;
      const prevZ = rig.root.position.z;
      const damp = 1 - Math.exp(-5.8 * dt);
      let nx = THREE.MathUtils.lerp(prevX, tx, damp);
      let nz = THREE.MathUtils.lerp(prevZ, tz, damp);

      // Apply attack lunge offset
      const lunge = this.attackLunge.get(u.uid);
      let armSwing = 0;
      if (lunge) {
        lunge.timer += dt;
        const p = Math.min(1, lunge.timer / lunge.duration);
        const arc = Math.sin(p * Math.PI);
        const isMelee =
          lunge.style === 'greatsword' || lunge.style === 'warhammer' || lunge.style === 'daggers';
        nx += lunge.dirX * arc * (isMelee ? 0.55 : 0.14);
        nz += lunge.dirZ * arc * (isMelee ? 0.55 : 0.14);
        armSwing = arc * 1.1;
        if (p >= 1) this.attackLunge.delete(u.uid);
      }

      const gy = voxelGroundHeightAt(nx, nz);
      const bob = u.alive && this.marchFactor > 0.15 ? Math.abs(Math.sin(this.elapsed * strideFreq + idx * 1.4)) * 0.14 * this.marchFactor : 0;
      rig.root.position.set(nx, gy + bob, nz);

      // Face strictly along travel/target direction!
      // Heroes (local -Z front): Math.atan2(-dx, -dz)
      // Enemies (local +Z front): Math.atan2(dx, dz)
      const moveDx = nx - prevX;
      const moveDz = nz - prevZ;
      if (u.isHero) {
        const targetYaw =
          this.marchFactor > 0.35 && Math.hypot(moveDx, moveDz) > 0.002
            ? Math.atan2(-moveDx, -moveDz)
            : 0; // straight forward (-Z) toward enemies
        rig.root.rotation.y = lerpAngle(rig.root.rotation.y, targetYaw, 1 - Math.exp(-10 * dt));
      } else {
        const toPartyX = this.partyX - nx;
        const toPartyZ = this.partyZ - nz;
        const enemyYaw =
          Math.hypot(toPartyX, toPartyZ) > 0.25 ? Math.atan2(toPartyX, toPartyZ) * 0.45 : 0;
        rig.root.rotation.y = lerpAngle(rig.root.rotation.y, enemyYaw, 1 - Math.exp(-8 * dt));
      }

      // Limb walk / idle animation
      const walk = u.alive ? Math.sin(this.elapsed * strideFreq + idx * 1.4) * 0.55 * Math.max(0.1, this.marchFactor) : 0;
      if (rig.legLPivot) rig.legLPivot.rotation.x = walk;
      if (rig.legRPivot) rig.legRPivot.rotation.x = -walk;
      if (rig.armLPivot) rig.armLPivot.rotation.x = -walk * 0.7;
      if (rig.armRPivot) rig.armRPivot.rotation.x = walk * 0.7 + (u.isHero ? armSwing : -armSwing);
      if (rig.torsoPivot) rig.torsoPivot.rotation.x = u.isHero ? -armSwing * 0.25 : armSwing * 0.25;

      // Cape spring sway during forward march
      if (rig.capeSpring && rig.capePivot) {
        stepCapeSpring(rig.capeSpring, rig.capePivot, rig.capeLowerPivot, {
          dt,
          elapsed: this.elapsed,
          phaseOffset: idx * 1.4,
          legLRotX: rig.legLPivot ? rig.legLPivot.rotation.x : 0,
          legRRotX: rig.legRPivot ? rig.legRPivot.rotation.x : 0,
          forwardSpeedFactor: this.marchFactor * 0.72,
          swing: armSwing,
          reducedMotion: this.reducedMotion,
        });
      }

      // Hide fallen units smoothly
      rig.root.visible = u.alive;

      // Hit flash feedback
      const flash = this.hitFlash.get(u.uid) ?? 0;
      if (flash > 0) {
        this.hitFlash.set(u.uid, Math.max(0, flash - dt));
        rig.body.scale.setScalar(1.0 + flash * 0.65);
      } else {
        rig.body.scale.setScalar(1.0);
      }
    }

    // Floating companion pet follows smoothly beside the hero squad
    if (this.petMesh) {
      const px = this.partyX - 2.3;
      const pz = this.partyZ + 2.0;
      const py = voxelGroundHeightAt(px, pz) + 1.55 + Math.sin(this.elapsed * 3.2) * 0.22;
      this.petMesh.position.lerp(_pos.set(px, py, pz), 1 - Math.exp(-5.0 * dt));
      this.petMesh.rotation.y = Math.sin(this.elapsed * 1.4) * 0.18;
    }
  }

  private stepParticles(dt: number) {
    if (!this.particlesEnabled || this.particles.length === 0) {
      this.particleMesh.count = 0;
      return;
    }
    let write = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const fade = 1 - p.life / p.maxLife;
      _pos.set(p.x, p.y, p.z);
      _scale.setScalar(p.scale * fade);
      _mat4.compose(_pos, _quat.identity(), _scale);
      this.particleMesh.setMatrixAt(write, _mat4);
      this.particleMesh.setColorAt(write, p.color);
      this.particles[write] = p;
      write++;
    }
    this.particles.length = write;
    this.particleMesh.count = write;
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  private computeCameraTargets(combat: CombatState | null) {
    const mode = this.cameraMode === 'auto' && this.autoCameraTransition ? 'third_person' : this.cameraMode;
    const zScale = this.cameraZoom * 0.85;

    let offX = 0;
    let offY = 8.8 * zScale;
    let offZ = 12.2 * zScale;
    let lookZ = -8.5;

    if (mode === 'isometric') {
      offX = 4.6 * zScale;
      offY = 12.8 * zScale;
      offZ = 13.5 * zScale;
      lookZ = -6.5;
    } else if (mode === 'first_person') {
      offX = 0;
      offY = 3.8 * zScale;
      offZ = 6.0 * zScale;
      lookZ = -12.0;
    }

    if (combat?.phase === 'fighting') {
      offY *= 0.94;
      offZ *= 0.96;
    }

    const baseGroundY = voxelGroundHeightAt(this.partyX, this.partyZ);
    _camDesired.set(this.partyX * 0.9 + offX, baseGroundY + offY, this.partyZ + offZ);
    _camLookDesired.set(this.partyX * 0.85, baseGroundY + 1.45, this.partyZ + lookZ);
  }

  private snapCameraToParty(combat: CombatState | null) {
    this.computeCameraTargets(combat);
    this.camera.position.copy(_camDesired);
    _camLookCur.copy(_camLookDesired);
    this.camera.lookAt(_camLookCur);
  }

  private stepCamera(dt: number, combat: CombatState | null) {
    this.computeCameraTargets(combat);
    const damp = 1 - Math.exp(-5.0 * dt);
    this.camera.position.lerp(_camDesired, damp);
    _camLookCur.lerp(_camLookDesired, damp);

    // Subtle damped impact shake when meteors/comets crash
    if (this.camShake > 0.005) {
      this.camShake = Math.max(0, this.camShake - dt * 1.35);
      this.camera.position.x += (Math.random() - 0.5) * this.camShake;
      this.camera.position.y += (Math.random() - 0.5) * this.camShake;
    }

    this.camera.lookAt(_camLookCur);
  }

  private stepButterfly(dt: number) {
    if (!this.butterflyVisible) return;
    this.butterflyTime += dt;
    const u = this.butterflyTime * 0.42;
    const bx = this.partyX + Math.sin(u) * 4.2;
    const by = voxelGroundHeightAt(bx, this.partyZ - 10) + 4.35 + Math.sin(u * 4.2) * 0.35;
    const bz = this.partyZ - 10.5 + Math.cos(u * 2) * 1.1;

    this.butterfly.group.position.set(bx, by, bz);
    this.butterfly.group.rotation.y = Math.cos(u) * 0.4;
    const flap = Math.sin(this.elapsed * 16.0) * 0.72 + 0.14;
    this.butterfly.wingL.rotation.z = -flap;
    this.butterfly.wingR.rotation.z = flap;
    this.butterfly.haloMat.opacity = 0.55 + 0.35 * Math.sin(this.elapsed * 4.0);

    _proj.set(bx, by, bz).project(this.camera);
    const w = this.container.clientWidth || 360;
    const h = this.container.clientHeight || 480;
    const visible = _proj.z >= -1 && _proj.z <= 1;
    this.butterflyLastVisibleSent = visible;
    this.onButterflyAnchor?.(
      visible
        ? {
            x: ((_proj.x + 1) * 0.5) * w,
            y: ((-_proj.y + 1) * 0.5) * h,
            visible: true,
          }
        : null,
    );
  }

  private emitProjectedLabels(combat: CombatState | null) {
    if (!this.onProjectedLabels || !combat) return;
    const w = this.container.clientWidth || 360;
    const h = this.container.clientHeight || 480;
    const labels: ProjectedLabel[] = [];

    for (const u of combat.units) {
      if (!u.alive) continue;
      const rig = this.rigs.get(u.uid);
      if (!rig) continue;
      const headOffset = u.isMajorBoss ? 3.3 : u.isBoss ? 2.7 : 2.15;
      _proj.set(rig.root.position.x, rig.root.position.y + headOffset, rig.root.position.z);
      _proj.project(this.camera);
      if (_proj.z < -1 || _proj.z > 1) continue;

      const x = ((_proj.x + 1) * 0.5) * w;
      const y = ((-_proj.y + 1) * 0.5) * h;
      const maxHp = Math.max(1, u.stats.maxHp);
      labels.push({
        uid: u.uid,
        x,
        y,
        hp: u.stats.hp,
        maxHp,
        shield: u.shield,
        hpPct: Math.max(0, Math.min(100, (u.stats.hp / maxHp) * 100)),
        shieldPct: Math.max(0, Math.min(100, (u.shield / maxHp) * 100)),
        isHero: u.isHero,
        isBoss: u.isBoss,
        isMajorBoss: u.isMajorBoss,
        level: u.level,
        alive: u.alive,
        name: u.name,
      });
    }

    this.onProjectedLabels(resolveLabelCollisions(labels, h));
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.softTimerId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.clearProjectiles();
    for (const s of this.shockwaves) {
      this.fxGroup.remove(s.mesh);
      s.mat.dispose();
    }
    this.shockwaves.length = 0;

    for (const entry of this.landmarks.values()) {
      for (const m of [
        ...entry.lavaMats,
        ...entry.waterfallMats,
        ...entry.foamMats,
        ...entry.rockMats,
        ...entry.capMats,
        ...entry.wallMats,
        ...entry.wallAccMats,
        ...entry.propPrimaryMats,
        ...entry.propSecondaryMats,
      ]) {
        m.dispose();
      }
    }
    this.landmarks.clear();

    // Dispose butterfly meshes & materials
    this.butterfly.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    });

    this.groundCapMesh.geometry.dispose();
    (this.groundCapMesh.material as THREE.Material).dispose();
    this.groundSubMesh.geometry.dispose();
    (this.groundSubMesh.material as THREE.Material).dispose();
    this.skirtMesh.geometry.dispose();
    this.skirtMat.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.unitBoxGeo.dispose();
    this.ringGeo.dispose();
    this.projConeGeo.dispose();
    this.projCoreGeo.dispose();
    this.blockTex.dispose();
    this.waterTex.dispose();
    this.lavaTex.dispose();
    this.shadowTex.dispose();
    this.envTarget?.dispose();
    this.envTarget = null;
    this.vfx.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
