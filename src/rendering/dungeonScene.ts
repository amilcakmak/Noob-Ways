import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {BALANCE} from '../config/balance';
import type {CameraMode, CombatState, GraphicsQuality, ThemeId} from '../core/types';
import {generateDungeonLayout} from '../dungeon/dungeonGenerator';
import {SCENE_THEMES} from '../themes';
import {stepCapeSpring} from './capePhysics';
import {computeSymmetricFormation} from './formation';
import {SHARED_GEO, buildEnemyModel, buildHeroModel, buildPetModel, type CharacterRig} from './models';
import {createProceduralTextures, type ProceduralTexturePack} from './textures';
import {
  HERO_WEAPON_STYLE,
  computeVictoryTransition,
  resolveSkillVfxProfile,
  type WeaponAnimStyle,
} from './vfxProfiles';
import {CombatVfxSystem} from './vfxSystem';

export interface ProjectedLabel {
  uid: string;
  x: number; // px
  y: number; // px
  hp: number;
  maxHp: number;
  shield: number;
  hpPct: number;
  shieldPct: number;
  isHero: boolean;
  isBoss: boolean;
  isMajorBoss?: boolean;
  level?: number;
  alive: boolean;
  name: string;
}

const BAR_STACK_STEP = 30;

/**
 * Separates overlapping overhead health bars vertically so neighboring units
 * in isometric or side-view angles stay legible without covering each other.
 */
export function resolveLabelCollisions(labels: ProjectedLabel[], viewportH: number): ProjectedLabel[] {
  if (labels.length <= 1) return labels;
  const sorted = [...labels].sort((a, b) => b.y - a.y);
  const placed: ProjectedLabel[] = [];
  for (const cur of sorted) {
    const curHalfW = cur.isMajorBoss ? 68 : cur.isBoss ? 62 : 53;
    let y = cur.y;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const p of placed) {
        const pHalfW = p.isMajorBoss ? 68 : p.isBoss ? 62 : 53;
        if (Math.abs(cur.x - p.x) < curHalfW + pHalfW - 8 && Math.abs(y - p.y) < BAR_STACK_STEP) {
          y = p.y - BAR_STACK_STEP;
          moved = true;
        }
      }
      if (!moved) break;
    }
    const maxTop = Math.max(40, Math.min(viewportH - 24, y));
    placed.push(maxTop === cur.y ? cur : {...cur, y: maxTop});
  }
  return placed;
}

export interface ButterflyAnchor {
  x: number;
  y: number;
  visible: boolean;
}

export interface DungeonSceneOptions {
  container: HTMLElement;
  theme: ThemeId;
  quality: GraphicsQuality;
  particlesEnabled: boolean;
  onProjectedLabels?: (labels: ProjectedLabel[]) => void;
  onButterflyAnchor?: (anchor: ButterflyAnchor | null) => void;
}

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _curLookAt = new THREE.Vector3(0, 1.0, -0.5);
const _dummy = new THREE.Object3D();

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

interface PortalRig {
  group: THREE.Group;
  x: number;
  z: number;
  vortexMat: THREE.MeshBasicMaterial;
  outerRing: THREE.Mesh;
  outerRingMat: THREE.MeshBasicMaterial;
  innerRing: THREE.Mesh;
  innerRingMat: THREE.MeshBasicMaterial;
  guideMat: THREE.MeshBasicMaterial;
  portalLight: THREE.PointLight | null;
  colorHex: string;
  accentHex: string;
  sparkTimer: number;
}

interface HeroWarpState {
  startX: number;
  startZ: number;
  delay: number;
  walkPhase: number;
  stepDustTimer: number;
  reached: boolean;
  warpT: number; // 0..1 vanish progress
  done: boolean;
}

const PORTAL_GEO = {
  outerRing: new THREE.TorusGeometry(1.42, 0.085, 8, 28),
  innerRing: new THREE.TorusGeometry(1.02, 0.06, 6, 20),
};

interface ButterflyRig {
  group: THREE.Group;
  wingL: THREE.Group;
  wingR: THREE.Group;
  outlineGoldMat: THREE.MeshBasicMaterial;
  outlinePurpleMat: THREE.MeshBasicMaterial;
  outerFrames: THREE.Mesh[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}

function buildContourTube(
  pts2D: [number, number][],
  radius: number,
  offsetScale: number,
): THREE.TubeGeometry {
  // Compute centroid so the glowing contour sits cleanly outside the wing edge
  let cx = 0;
  let cy = 0;
  for (const [x, y] of pts2D) {
    cx += x;
    cy += y;
  }
  cx /= pts2D.length;
  cy /= pts2D.length;

  const curvePath = new THREE.CurvePath<THREE.Vector3>();
  const pts3 = pts2D.map(([x, y]) => {
    const sx = cx + (x - cx) * offsetScale;
    const sy = cy + (y - cy) * offsetScale;
    return new THREE.Vector3(sx, sy, 0);
  });
  for (let i = 0; i < pts3.length; i++) {
    curvePath.add(new THREE.LineCurve3(pts3[i], pts3[(i + 1) % pts3.length]));
  }
  return new THREE.TubeGeometry(curvePath, pts3.length * 4, radius, 5, true);
}

function createButterflyRig(): ButterflyRig {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const outerFrames: THREE.Mesh[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    emissive: 0x6d28d9,
    emissiveIntensity: 0.65,
    roughness: 0.35,
    metalness: 0.28,
    flatShading: true,
  });
  const wingBlueMat = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    emissive: 0x3b82f6,
    emissiveIntensity: 1.0,
    roughness: 0.2,
    metalness: 0.08,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const wingAccentMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.96,
    side: THREE.DoubleSide,
  });
  const outlineGoldMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const outlinePurpleMat = new THREE.MeshBasicMaterial({
    color: 0xc084fc,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materials.push(bodyMat, wingBlueMat, wingAccentMat, outlineGoldMat, outlinePurpleMat);

  // Body & head
  const bodyGeo = new THREE.CylinderGeometry(0.056, 0.04, 0.54, 6);
  const headGeo = new THREE.OctahedronGeometry(0.095, 0);
  const antGeo = new THREE.CylinderGeometry(0.013, 0.008, 0.26, 4);
  geometries.push(bodyGeo, headGeo, antGeo);

  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.rotation.x = Math.PI / 2;
  group.add(body);

  const head = new THREE.Mesh(headGeo, wingAccentMat);
  head.position.set(0, 0.03, 0.3);
  group.add(head);

  const antL = new THREE.Mesh(antGeo, bodyMat);
  antL.position.set(-0.075, 0.145, 0.38);
  antL.rotation.set(0.55, 0, 0.45);
  group.add(antL);

  const antR = new THREE.Mesh(antGeo, bodyMat);
  antR.position.set(0.075, 0.145, 0.38);
  antR.rotation.set(0.55, 0, -0.45);
  group.add(antR);

  // Sculpted upper & lower wing silhouettes (faceted low-poly, blue-gold wings)
  const upperPts: [number, number][] = [
    [0, 0],
    [0.18, 0.36],
    [0.68, 0.42],
    [0.84, 0.14],
    [0.54, -0.06],
    [0, -0.02],
  ];
  const lowerPts: [number, number][] = [
    [0, -0.02],
    [0.46, -0.08],
    [0.56, -0.34],
    [0.30, -0.50],
    [0.06, -0.26],
    [0, -0.04],
  ];

  const upperShape = new THREE.Shape(upperPts.map(([x, y]) => new THREE.Vector2(x, y)));
  const lowerShape = new THREE.Shape(lowerPts.map(([x, y]) => new THREE.Vector2(x, y)));

  const upperGeo = new THREE.ShapeGeometry(upperShape);
  const lowerGeo = new THREE.ShapeGeometry(lowerShape);
  const spotGeo = new THREE.CircleGeometry(0.115, 6);

  // Silhouette-tracing glowing contour frames (inner gold rim + outer radiant purple rim)
  const upperGoldEdgeGeo = buildContourTube(upperPts, 0.022, 1.03);
  const lowerGoldEdgeGeo = buildContourTube(lowerPts, 0.02, 1.03);
  const upperPurpleEdgeGeo = buildContourTube(upperPts, 0.044, 1.09);
  const lowerPurpleEdgeGeo = buildContourTube(lowerPts, 0.04, 1.09);

  geometries.push(
    upperGeo,
    lowerGeo,
    spotGeo,
    upperGoldEdgeGeo,
    lowerGoldEdgeGeo,
    upperPurpleEdgeGeo,
    lowerPurpleEdgeGeo,
  );

  const makeWing = (side: 1 | -1) => {
    const pivot = new THREE.Group();

    const upper = new THREE.Mesh(upperGeo, wingBlueMat);
    upper.rotation.x = -Math.PI / 2;
    if (side === -1) upper.scale.x = -1;
    pivot.add(upper);

    const lower = new THREE.Mesh(lowerGeo, wingBlueMat);
    lower.rotation.x = -Math.PI / 2;
    if (side === -1) lower.scale.x = -1;
    pivot.add(lower);

    // Crisp gold contour rim tracing the exact wing silhouette
    const uGold = new THREE.Mesh(upperGoldEdgeGeo, outlineGoldMat);
    uGold.rotation.x = -Math.PI / 2;
    uGold.position.y = 0.004;
    if (side === -1) uGold.scale.x = -1;
    pivot.add(uGold);

    const lGold = new THREE.Mesh(lowerGoldEdgeGeo, outlineGoldMat);
    lGold.rotation.x = -Math.PI / 2;
    lGold.position.y = 0.004;
    if (side === -1) lGold.scale.x = -1;
    pivot.add(lGold);

    // Outer breathing purple energy frame tracing right outside the gold rim
    const uPurple = new THREE.Mesh(upperPurpleEdgeGeo, outlinePurpleMat);
    uPurple.rotation.x = -Math.PI / 2;
    uPurple.position.y = -0.003;
    if (side === -1) uPurple.scale.x = -1;
    pivot.add(uPurple);
    outerFrames.push(uPurple);

    const lPurple = new THREE.Mesh(lowerPurpleEdgeGeo, outlinePurpleMat);
    lPurple.rotation.x = -Math.PI / 2;
    lPurple.position.y = -0.003;
    if (side === -1) lPurple.scale.x = -1;
    pivot.add(lPurple);
    outerFrames.push(lPurple);

    const spot = new THREE.Mesh(spotGeo, wingAccentMat);
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(side * 0.48, 0.015, -0.18);
    pivot.add(spot);

    const spot2 = new THREE.Mesh(spotGeo, wingAccentMat);
    spot2.rotation.x = -Math.PI / 2;
    spot2.scale.setScalar(0.65);
    spot2.position.set(side * 0.30, 0.015, 0.24);
    pivot.add(spot2);

    return pivot;
  };

  const wingL = makeWing(-1);
  wingL.position.set(-0.04, 0.04, 0.02);
  const wingR = makeWing(1);
  wingR.position.set(0.04, 0.04, 0.02);
  group.add(wingL, wingR);

  // Enlarged ~31% compared to previous 1.08 scale for instant readability
  group.scale.setScalar(1.42);
  group.visible = false;
  return {
    group,
    wingL,
    wingR,
    outlineGoldMat,
    outlinePurpleMat,
    outerFrames,
    geometries,
    materials,
  };
}

export class DungeonSceneController {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTexturePack;
  private dungeonGroup = new THREE.Group();
  private actorGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private vfx: CombatVfxSystem;
  private portalRig: PortalRig | null = null;
  private petMesh: THREE.Group | null = null;
  private currentPetId: string | null = null;
  private currentFloor = -1;
  private currentTheme: ThemeId;
  private isSoftwareGl: boolean;
  private calidad: GraphicsQuality;
  private particlesEnabled: boolean;
  private reducedMotion = false;
  private reducedMotionQuery: MediaQueryList | null = null;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private bounceLight: THREE.DirectionalLight;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private shaftGeo = new THREE.ConeGeometry(2.35, 11.2, 16, 1, true);
  private shaftMaterials: THREE.Material[] = [];
  private dustPoints: THREE.Points | null = null;
  private rigs = new Map<string, CharacterRig>();
  private heroWarpStates = new Map<string, HeroWarpState>();
  private lastVictoryFloor = -1;
  private petWarpT = 0;
  private frameId = 0;
  private disposed = false;
  private paused = false;
  private externalPaused = false;
  private lastTime = 0;
  private elapsed = 0;
  private lastActionSeqSeen = -1;
  private attackLunge = new Map<string, number>();
  private attackStyle = new Map<string, WeaponAnimStyle>();
  private hitFlash = new Map<string, number>();
  private cameraMode: CameraMode = 'third_person';
  private autoCameraTransition = true;
  private cameraZoom = 1.65;
  private partySize = 2;
  private onProjectedLabels?: (labels: ProjectedLabel[]) => void;
  private onButterflyAnchor?: (anchor: ButterflyAnchor | null) => void;
  private butterflyRig: ButterflyRig | null = null;
  private butterflyVisible = false;
  private butterflyTime = 0.65;
  private butterflySparkTimer = 0;
  private butterflyLastVisibleSent = false;
  private latestCombat: CombatState | null = null;
  private container: HTMLElement;
  private labelEmitTimer = 0;
  private resizeObserver: ResizeObserver;
  private torchLights: THREE.PointLight[] = [];
  private rightSideObjects: THREE.Object3D[] = [];
  private rightSideVisible = true;

  constructor(opts: DungeonSceneOptions) {
    this.container = opts.container;
    this.currentTheme = opts.theme;
    this.calidad = opts.quality;
    this.particlesEnabled = opts.particlesEnabled;
    this.onProjectedLabels = opts.onProjectedLabels;
    this.onButterflyAnchor = opts.onButterflyAnchor;
    this.isSoftwareGl = detectSoftwareGl();

    if (typeof window !== 'undefined' && window.matchMedia) {
      this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = this.reducedMotionQuery.matches;
      this.reducedMotionQuery.addEventListener('change', this.handleReducedMotion);
    }

    this.vfx = new CombatVfxSystem();
    this.vfx.configure(this.calidad, this.particlesEnabled, this.reducedMotion);

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && this.calidad !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.applyQuality(this.calidad);
    this.renderer.setSize(width, height);

    this.container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.scene = new THREE.Scene();
    const palette = SCENE_THEMES[this.currentTheme];
    this.scene.background = new THREE.Color(palette.background);
    this.scene.fog = new THREE.FogExp2(palette.fog, 0.032);

    // Mandatory studio environment map via RoomEnvironment + PMREM
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.2, 95);
    this.camera.position.set(0, 7.2, 11.2);
    this.camera.lookAt(_curLookAt);

    // 3-point + subtle purple/quartz bounce fill lighting for anime-fantasy depth
    this.hemiLight = new THREE.HemisphereLight(palette.hemiSky, palette.hemiGround, 0.88);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(palette.keyLight, 2.35);
    this.keyLight.position.set(6, 13.5, 8.5);
    this.keyLight.castShadow = !this.isSoftwareGl && this.calidad !== 'low';
    const initShadowRes = this.calidad === 'high' && !this.isSoftwareGl ? 2048 : 1024;
    this.keyLight.shadow.mapSize.set(initShadowRes, initShadowRes);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 32;
    this.keyLight.shadow.camera.left = -8.5;
    this.keyLight.shadow.camera.right = 8.5;
    this.keyLight.shadow.camera.top = 10.5;
    this.keyLight.shadow.camera.bottom = -10.5;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(palette.rimLight, 1.35);
    this.rimLight.position.set(-7.5, 6.5, -9.5);
    this.scene.add(this.rimLight);

    this.bounceLight = new THREE.DirectionalLight(
      this.currentTheme === 'quartz' ? 0xe9d5ff : 0x7c3aed,
      0.42,
    );
    this.bounceLight.position.set(4.5, -1.5, -5.0);
    this.scene.add(this.bounceLight);

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.syncPostProcessing(width, height);

    this.fxGroup.add(this.vfx.group);
    this.scene.add(this.dungeonGroup);
    this.scene.add(this.actorGroup);
    this.scene.add(this.fxGroup);

    this.buildDustParticles();
    this.butterflyRig = createButterflyRig();
    this.fxGroup.add(this.butterflyRig.group);
    this.rebuildDungeon(1);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Handle WebGL context loss safely
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);

    this.lastTime = performance.now();
    this.tick(this.lastTime);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.paused = true;
  };

  private handleContextRestored = () => {
    this.paused = false;
    this.lastTime = performance.now();
  };

  private handleVisibility = () => {
    this.paused = document.hidden || this.externalPaused;
    if (!this.paused) {
      this.lastTime = performance.now();
    }
  };

  setPaused(paused: boolean) {
    this.externalPaused = paused;
    this.paused = paused || document.hidden;
    if (!this.paused) {
      this.lastTime = performance.now();
    }
  }

  private handleReducedMotion = (e: MediaQueryListEvent) => {
    this.reducedMotion = e.matches;
    this.vfx.configure(this.calidad, this.particlesEnabled, this.reducedMotion);
  };

  private disposePostProcessing() {
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
  }

  private syncPostProcessing(width?: number, height?: number) {
    const shouldBloom = this.calidad === 'high' && !this.isSoftwareGl;
    if (!shouldBloom) {
      this.disposePostProcessing();
      return;
    }
    const w = Math.max(1, width ?? this.container.clientWidth);
    const h = Math.max(1, height ?? this.container.clientHeight);
    if (!this.composer) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.24, 0.32, 0.92);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    } else {
      this.composer.setSize(w, h);
      this.bloomPass?.resolution.set(w, h);
    }
  }

  applyQuality(q: GraphicsQuality) {
    this.calidad = q;
    const prCap = this.isSoftwareGl ? 1 : q === 'low' ? 1 : q === 'medium' ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, prCap));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && q !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (this.keyLight) {
      this.keyLight.castShadow = this.renderer.shadowMap.enabled;
      const targetRes = q === 'high' && !this.isSoftwareGl ? 2048 : 1024;
      if (this.keyLight.shadow.mapSize.x !== targetRes) {
        this.keyLight.shadow.mapSize.set(targetRes, targetRes);
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
      }
    }
    if (this.scene && this.camera) {
      this.syncPostProcessing();
    }
    this.vfx?.configure(this.calidad, this.particlesEnabled, this.reducedMotion);
  }

  setParticlesEnabled(enabled: boolean) {
    this.particlesEnabled = enabled;
    if (this.dustPoints) this.dustPoints.visible = enabled;
    this.vfx.configure(this.calidad, this.particlesEnabled, this.reducedMotion);
  }

  setTheme(theme: ThemeId) {
    if (this.currentTheme === theme) return;
    this.currentTheme = theme;
    const p = SCENE_THEMES[theme];
    this.scene.background = new THREE.Color(p.background);
    this.scene.fog = new THREE.FogExp2(p.fog, 0.032);
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.keyLight.color.setHex(p.keyLight);
    this.rimLight.color.setHex(p.rimLight);
    this.bounceLight.color.setHex(theme === 'quartz' ? 0xe9d5ff : 0x7c3aed);
    if (this.dustPoints) {
      (this.dustPoints.material as THREE.PointsMaterial).color.setHex(p.dustColor);
    }
    this.rebuildDungeon(Math.max(1, this.currentFloor));
  }

  setCameraConfig(mode: CameraMode, autoTransition: boolean, zoom: number) {
    this.cameraMode = mode;
    this.autoCameraTransition = autoTransition;
    this.cameraZoom = Math.max(0.65, Math.min(1.65, zoom));
  }

  resetCamera() {
    this.cameraZoom = 1.65;
    _curLookAt.set(0, 1.0, -0.5);
  }

  setAdButterflyVisible(visible: boolean) {
    this.butterflyVisible = visible;
    if (this.butterflyRig) {
      this.butterflyRig.group.visible = visible;
    }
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
      this.petMesh.position.set(-2.2, 1.8, 3.6);
      this.actorGroup.add(this.petMesh);
    }
  }

  private restoreRigAppearance(rig: CharacterRig) {
    rig.root.scale.setScalar(1);
    rig.body.rotation.set(0, 0, 0);
    rig.body.position.y = 0;
    if (rig.legLPivot) rig.legLPivot.rotation.set(0, 0, 0);
    if (rig.legRPivot) rig.legRPivot.rotation.set(0, 0, 0);
    if (rig.legBLPivot) rig.legBLPivot.rotation.set(0, 0, 0);
    if (rig.legBRPivot) rig.legBRPivot.rotation.set(0, 0, 0);
    if (rig.torsoPivot) rig.torsoPivot.rotation.set(0, 0, 0);
    if (rig.headPivot) rig.headPivot.rotation.set(0, 0, 0);
    if (rig.hairPivot) rig.hairPivot.rotation.set(0, 0, 0);
    if (rig.armLPivot) rig.armLPivot.rotation.set(0, 0, 0);
    if (rig.armRPivot) rig.armRPivot.rotation.set(0, 0, 0);
    if (rig.capeSpring && rig.capePivot) {
      const f = rig.capeSpring.facingSign;
      rig.capeSpring.upperAngle = rig.capeSpring.baseFlare;
      rig.capeSpring.upperVel = 0;
      rig.capeSpring.lowerAngle = rig.capeSpring.baseFlare + 0.08;
      rig.capeSpring.lowerVel = 0;
      rig.capePivot.rotation.set(-f * rig.capeSpring.baseFlare, 0, 0);
      if (rig.capeLowerPivot) rig.capeLowerPivot.rotation.set(-f * 0.08, 0, 0);
    } else if (rig.capePivot) {
      const f = rig.capeFacing ?? 1;
      rig.capePivot.rotation.set(-f * 0.24, 0, 0);
    } else if (rig.capeMesh) {
      rig.capeMesh.rotation.x = 0.16;
    }
    if (rig.eyelids) {
      for (const lid of rig.eyelids) lid.scale.y = 0.05;
    }
    rig.shadow.visible = true;
    for (const mat of rig.bodyMaterials) {
      if (mat.transparent) {
        mat.transparent = false;
        mat.opacity = 1;
        mat.needsUpdate = true;
      }
    }
  }

  syncCombat(combat: CombatState) {
    this.latestCombat = combat;
    const heroes = combat.units.filter((u) => u.isHero);
    this.partySize = Math.max(1, heroes.length);

    if (combat.floor !== this.currentFloor) {
      this.vfx.reset();
      this.heroWarpStates.clear();
      this.attackLunge.clear();
      this.hitFlash.clear();
      this.lastVictoryFloor = -1;
      this.petWarpT = 0;
      for (const rig of this.rigs.values()) {
        rig.root.userData.placed = false;
      }
      if (this.petMesh) {
        this.petMesh.visible = true;
        this.petMesh.scale.setScalar(1);
        this.petMesh.position.set(-2.2, 1.8, 3.6);
      }
      this.rebuildDungeon(combat.floor);
    }

    const activeUids = new Set(combat.units.map((u) => u.uid));
    for (const [uid, rig] of this.rigs.entries()) {
      if (!activeUids.has(uid)) {
        this.actorGroup.remove(rig.root);
        this.rigs.delete(uid);
        this.heroWarpStates.delete(uid);
        this.attackLunge.delete(uid);
        this.hitFlash.delete(uid);
      }
    }

    // Initialize victory walk/teleport states once per floor victory
    if (combat.phase === 'victory' && this.lastVictoryFloor !== combat.floor) {
      this.lastVictoryFloor = combat.floor;
      this.heroWarpStates.clear();
      this.petWarpT = 0;
      let idx = 0;
      for (const h of heroes) {
        if (!h.alive) continue;
        const rig = this.rigs.get(h.uid);
        this.heroWarpStates.set(h.uid, {
          startX: rig ? rig.root.position.x : 0,
          startZ: rig ? rig.root.position.z : 3.2,
          delay: 0.22 + idx * 0.05,
          walkPhase: idx * 1.4,
          stepDustTimer: 0,
          reached: false,
          warpT: 0,
          done: false,
        });
        idx += 1;
      }
    } else if (combat.phase !== 'victory' && this.heroWarpStates.size > 0) {
      this.heroWarpStates.clear();
      this.petWarpT = 0;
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
        if (unit.isHero && unit.heroId) {
          rig = buildHeroModel(unit.heroId, this.textures.contactShadow, this.textures);
          rig.root.rotation.y = 0; // faces -Z toward enemies
          this.attackStyle.set(unit.uid, HERO_WEAPON_STYLE[unit.heroId]);
        } else {
          rig = buildEnemyModel(
            unit.enemyType ?? 'goblin',
            unit.color,
            unit.accent,
            unit.scale,
            unit.isBoss,
            unit.isMajorBoss,
            this.textures.contactShadow,
            this.textures,
          );
          rig.root.rotation.y = 0; // faces +Z toward heroes
          this.attackStyle.set(
            unit.uid,
            unit.enemyType === 'dark_mage' || unit.enemyType === 'slime'
              ? 'enemy_magic'
              : unit.enemyType === 'dungeon_beast'
                ? 'enemy_beast'
                : 'enemy_melee',
          );
        }
        this.actorGroup.add(rig.root);
        this.rigs.set(unit.uid, rig);
      }

      const slot = slotByUid.get(unit.uid) ?? [0, unit.isHero ? 3.2 : -2.5];

      const exploreOffset = combat.phase === 'exploring' && unit.isHero ? 1.8 : 0;
      rig.root.userData.homeX = slot[0];
      rig.root.userData.homeZ = slot[1] + exploreOffset;
      if (!rig.root.userData.placed || combat.phase === 'exploring') {
        if (!rig.root.userData.placed) {
          rig.root.position.set(slot[0], 0, slot[1] + exploreOffset);
          rig.root.userData.placed = true;
        }
        if (unit.isHero && combat.phase !== 'victory') {
          this.restoreRigAppearance(rig);
        }
      }

      const warp = this.heroWarpStates.get(unit.uid);
      rig.shieldMesh.visible = unit.alive && unit.shield > 0 && !(warp?.reached);
      rig.root.visible = unit.alive && !(warp?.done);
    }

    // Trigger hero/weapon-specific attack VFX synced to combat events
    if (combat.lastActionSeq !== this.lastActionSeqSeen && combat.lastActionSeq > 0) {
      this.lastActionSeqSeen = combat.lastActionSeq;
      const actor = combat.units.find((u) => u.uid === combat.lastActionActorUid);
      const actorRig = actor ? this.rigs.get(actor.uid) : null;

      if (actor && actorRig) {
        this.attackLunge.set(actor.uid, 1.0);
        const profile = resolveSkillVfxProfile({
          skillId: combat.lastActionSkillId,
          heroId: actor.heroId,
          enemyType: actor.enemyType,
          fallbackColor: combat.lastActionSkillColor,
          isBoss: actor.isBoss,
          isUltimate: combat.lastActionIsUltimate,
          actionType: combat.lastActionType,
        });
        this.attackStyle.set(actor.uid, profile.weaponStyle);

        const targetPositions: THREE.Vector3[] = [];
        for (const tid of combat.lastActionTargetUids) {
          if (!profile.isSupport) {
            this.hitFlash.set(tid, 1.0);
          }
          const trig = this.rigs.get(tid);
          if (trig) {
            targetPositions.push(new THREE.Vector3(trig.root.position.x, 0, trig.root.position.z));
          }
        }
        this.vfx.playSkillVfx(profile, actorRig.root.position, targetPositions);
      }
    }
  }

  private buildDustParticles() {
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 14;
      positions[i * 3 + 1] = 0.6 + Math.random() * 6;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 20;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: SCENE_THEMES[this.currentTheme].dustColor,
      size: 0.14,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(geo, mat);
    this.dustPoints.visible = this.particlesEnabled;
    this.scene.add(this.dustPoints);
  }

  private disposePortalRig() {
    if (!this.portalRig) return;
    this.portalRig.vortexMat.dispose();
    this.portalRig.outerRingMat.dispose();
    this.portalRig.innerRingMat.dispose();
    this.portalRig.guideMat.dispose();
    this.portalRig = null;
  }

  private disposeShaftMaterials() {
    for (const m of this.shaftMaterials) m.dispose();
    this.shaftMaterials = [];
  }

  private buildLightShafts(isBossFloor: boolean, isMajorBossFloor: boolean) {
    this.disposeShaftMaterials();
    const shaftColor = isMajorBossFloor
      ? 0xfde047
      : isBossFloor
        ? 0xf87171
        : this.currentTheme === 'quartz'
          ? 0xfde68a
          : 0xc084fc;
    const baseOpacity = this.currentTheme === 'quartz' ? 0.055 : 0.075;

    const specs: Array<{x: number; z: number; rotZ: number; scaleX: number; opacity: number}> = [
      {x: -2.4, z: -2.2, rotZ: -0.26, scaleX: 1.0, opacity: baseOpacity},
      {x: 2.2, z: -5.2, rotZ: 0.24, scaleX: 1.15, opacity: baseOpacity * 0.9},
      {x: 0.0, z: -8.6, rotZ: -0.1, scaleX: 1.35, opacity: baseOpacity * 1.1},
    ];
    for (const s of specs) {
      const mat = new THREE.MeshBasicMaterial({
        color: shaftColor,
        transparent: true,
        opacity: s.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.shaftMaterials.push(mat);
      const beam = new THREE.Mesh(this.shaftGeo, mat);
      beam.position.set(s.x, 4.9, s.z);
      beam.rotation.z = s.rotZ;
      beam.scale.set(s.scaleX, 1, s.scaleX * 0.65);
      this.dungeonGroup.add(beam);
    }
  }

  private rebuildDungeon(floor: number) {
    this.currentFloor = floor;
    this.disposePortalRig();
    this.disposeShaftMaterials();
    while (this.dungeonGroup.children.length > 0) {
      this.dungeonGroup.remove(this.dungeonGroup.children[0]);
    }
    this.torchLights = [];
    this.rightSideObjects = [];
    this.rightSideVisible = true;

    const layout = generateDungeonLayout(floor);
    const p = SCENE_THEMES[this.currentTheme];
    const stoneTex = this.currentTheme === 'quartz' ? this.textures.stoneAlbedoQuartz : this.textures.stoneAlbedoRoyal;

    const floorMat = new THREE.MeshStandardMaterial({
      map: stoneTex,
      normalMap: this.textures.stoneNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.textures.stoneRoughness,
      roughness: 0.82,
      metalness: 0.08,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      map: stoneTex,
      normalMap: this.textures.stoneNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: this.textures.stoneRoughness,
      color: p.wallColor,
      roughness: 0.88,
      metalness: 0.08,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: p.pillarColor,
      normalMap: this.textures.stoneNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: this.textures.stoneRoughness,
      roughness: 0.66,
      metalness: 0.16,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: p.trimGold,
      normalMap: this.textures.metalNormal,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughnessMap: this.textures.metalRoughness,
      roughness: 0.24,
      metalness: 0.9,
    });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: layout.isMajorBossFloor ? 0xf59e0b : layout.isBossFloor ? 0xef4444 : p.crystalColor,
      emissive: layout.isMajorBossFloor ? 0xd97706 : layout.isBossFloor ? 0x991b1b : p.crystalEmissive,
      emissiveIntensity: 1.0,
      roughness: 0.18,
      metalness: 0.25,
      flatShading: true,
    });
    const flameMat = new THREE.MeshBasicMaterial({color: p.torchColor});

    // Main floor slab
    const floorMesh = new THREE.Mesh(SHARED_GEO.box, floorMat);
    floorMesh.scale.set(layout.width + 2, 0.4, layout.length + 2);
    floorMesh.position.set(0, -0.2, 0);
    floorMesh.receiveShadow = true;
    this.dungeonGroup.add(floorMesh);

    // Subtle carpet / gold-bordered combat aisle (offset y=0.015 to avoid z-fighting)
    const runnerMat = new THREE.MeshStandardMaterial({
      color: layout.isBossFloor ? 0x5d1930 : this.currentTheme === 'quartz' ? 0x76558f : 0x3b1f63,
      roughness: 0.88,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const runner = new THREE.Mesh(SHARED_GEO.plane, runnerMat);
    runner.rotation.x = -Math.PI / 2;
    runner.scale.set(3.4, layout.length - 3, 1);
    runner.position.set(0, 0.015, 0);
    runner.receiveShadow = true;
    this.dungeonGroup.add(runner);

    // Gold runner trims
    for (const sx of [-1.75, 1.75]) {
      const trim = new THREE.Mesh(SHARED_GEO.box, goldMat);
      trim.scale.set(0.12, 0.04, layout.length - 3);
      trim.position.set(sx, 0.02, 0);
      this.dungeonGroup.add(trim);
    }

    // Side & back stone walls
    const wallH = 5.4;
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(SHARED_GEO.box, wallMat);
      wall.scale.set(0.9, wallH, layout.length + 2);
      wall.position.set(side * (layout.width * 0.5 + 0.35), wallH / 2, 0);
      wall.receiveShadow = true;
      this.dungeonGroup.add(wall);
      if (side === 1) this.rightSideObjects.push(wall);
    }
    const backWall = new THREE.Mesh(SHARED_GEO.box, wallMat);
    backWall.scale.set(layout.width + 2, wallH + 1.2, 1.0);
    backWall.position.set(0, (wallH + 1.2) / 2, -layout.length * 0.5 - 0.3);
    backWall.receiveShadow = true;
    this.dungeonGroup.add(backWall);

    // Instanced floor accent cobblestones split left/right so near-side hides cleanly in Side View
    const sideTileCount = 12;
    const leftTileInst = new THREE.InstancedMesh(SHARED_GEO.box, pillarMat, sideTileCount);
    const rightTileInst = new THREE.InstancedMesh(SHARED_GEO.box, pillarMat, sideTileCount);
    for (let row = 0; row < sideTileCount; row++) {
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(0.7, 0.28, 1.5);
      _dummy.position.set(-(layout.width * 0.5 - 0.35), 0.14, -10 + row * 1.85);
      _dummy.updateMatrix();
      leftTileInst.setMatrixAt(row, _dummy.matrix);
      _dummy.position.set(layout.width * 0.5 - 0.35, 0.14, -10 + row * 1.85);
      _dummy.updateMatrix();
      rightTileInst.setMatrixAt(row, _dummy.matrix);
    }
    leftTileInst.computeBoundingSphere();
    rightTileInst.computeBoundingSphere();
    this.dungeonGroup.add(leftTileInst);
    this.dungeonGroup.add(rightTileInst);
    this.rightSideObjects.push(rightTileInst);

    // Props from deterministic layout
    let pointLightBudget = 0;
    for (const prop of layout.props) {
      if (prop.kind === 'pillar') {
        const g = new THREE.Group();
        g.position.set(prop.x, 0, prop.z);
        const col = new THREE.Mesh(SHARED_GEO.cyl6, pillarMat);
        col.scale.set(0.85, 4.9 * prop.scale, 0.85);
        col.position.y = 2.45 * prop.scale;
        col.castShadow = true;
        col.receiveShadow = true;
        g.add(col);
        const cap = new THREE.Mesh(SHARED_GEO.box, goldMat);
        cap.scale.set(1.05, 0.24, 1.05);
        cap.position.y = 0.12;
        g.add(cap);
        const top = new THREE.Mesh(SHARED_GEO.box, goldMat);
        top.scale.set(1.05, 0.24, 1.05);
        top.position.y = 4.7 * prop.scale;
        g.add(top);
        this.dungeonGroup.add(g);
        if (prop.x > 0.5) this.rightSideObjects.push(g);
      } else if (prop.kind === 'torch') {
        const g = new THREE.Group();
        g.position.set(prop.x, 2.55, prop.z);
        const sconce = new THREE.Mesh(SHARED_GEO.cyl6, goldMat);
        sconce.scale.set(0.22, 0.45, 0.22);
        g.add(sconce);
        const flame = new THREE.Mesh(SHARED_GEO.octa, flameMat);
        flame.scale.set(0.28, 0.42, 0.28);
        flame.position.y = 0.34;
        flame.userData.isFlame = true;
        g.add(flame);
        this.dungeonGroup.add(g);
        if (prop.x > 0.5) this.rightSideObjects.push(g);
        if (pointLightBudget < 2 && !this.isSoftwareGl) {
          const pl = new THREE.PointLight(p.torchColor, 6.5, 11, 2);
          pl.position.set(prop.x, 2.9, prop.z);
          this.dungeonGroup.add(pl);
          this.torchLights.push(pl);
          pointLightBudget += 1;
        }
      } else if (prop.kind === 'crystal') {
        const g = new THREE.Group();
        g.position.set(prop.x, 0, prop.z);
        g.rotation.y = prop.rotY;
        const c1 = new THREE.Mesh(SHARED_GEO.octa, crystalMat);
        c1.scale.set(0.55 * prop.scale, 1.6 * prop.scale, 0.55 * prop.scale);
        c1.position.y = 0.68 * prop.scale;
        c1.rotation.z = 0.14;
        g.add(c1);
        const c2 = new THREE.Mesh(SHARED_GEO.octa, crystalMat);
        c2.scale.set(0.35 * prop.scale, 0.95 * prop.scale, 0.35 * prop.scale);
        c2.position.set(0.32 * prop.scale, 0.42 * prop.scale, 0.1 * prop.scale);
        c2.rotation.z = -0.35;
        g.add(c2);
        this.dungeonGroup.add(g);
        if (prop.x > 0.5) this.rightSideObjects.push(g);
      } else if (prop.kind === 'door') {
        // Grand archway portal leading to next floor — awakens when last enemy falls
        const colorHex = layout.isMajorBossFloor
          ? '#fbbf24'
          : layout.isBossFloor
            ? '#ef4444'
            : this.currentTheme === 'quartz'
              ? '#c084fc'
              : '#a855f7';
        const accentHex = layout.isMajorBossFloor
          ? '#fef08a'
          : layout.isBossFloor
            ? '#f59e0b'
            : this.currentTheme === 'quartz'
              ? '#fde047'
              : '#38bdf8';

        const arch = new THREE.Group();
        arch.position.set(prop.x, 0, prop.z);
        arch.scale.setScalar(prop.scale);

        const left = new THREE.Mesh(SHARED_GEO.box, pillarMat);
        left.scale.set(0.65, 3.9, 0.75);
        left.position.set(-1.55, 1.95, 0);
        arch.add(left);
        const right = new THREE.Mesh(SHARED_GEO.box, pillarMat);
        right.scale.set(0.65, 3.9, 0.75);
        right.position.set(1.55, 1.95, 0);
        arch.add(right);
        const lintel = new THREE.Mesh(SHARED_GEO.box, goldMat);
        lintel.scale.set(4.25, 0.58, 0.88);
        lintel.position.set(0, 4.0, 0);
        arch.add(lintel);

        // Animated vortex plane
        const vortexMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const portal = new THREE.Mesh(SHARED_GEO.plane, vortexMat);
        portal.scale.set(2.48, 3.68, 1);
        portal.position.set(0, 1.84, 0.08);
        arch.add(portal);

        // Spinning inner & outer arcane rune rings
        const outerRingMat = new THREE.MeshBasicMaterial({
          color: accentHex,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
        });
        const outerRing = new THREE.Mesh(PORTAL_GEO.outerRing, outerRingMat);
        outerRing.position.set(0, 1.88, 0.14);
        arch.add(outerRing);

        const innerRingMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
        });
        const innerRing = new THREE.Mesh(PORTAL_GEO.innerRing, innerRingMat);
        innerRing.position.set(0, 1.88, 0.18);
        arch.add(innerRing);

        // Glowing floor threshold chevron strip
        const guideMat = new THREE.MeshBasicMaterial({
          color: accentHex,
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const guide = new THREE.Mesh(SHARED_GEO.plane, guideMat);
        guide.rotation.x = -Math.PI / 2;
        guide.scale.set(2.5, 4.6, 1);
        guide.position.set(0, 0.04, 2.35);
        arch.add(guide);

        let portalLight: THREE.PointLight | null = null;
        if (!this.isSoftwareGl) {
          portalLight = new THREE.PointLight(colorHex, 0.6, 12, 1.8);
          portalLight.position.set(0, 2.0, 1.2);
          arch.add(portalLight);
        }

        this.dungeonGroup.add(arch);
        this.portalRig = {
          group: arch,
          x: prop.x,
          z: prop.z,
          vortexMat,
          outerRing,
          outerRingMat,
          innerRing,
          innerRingMat,
          guideMat,
          portalLight,
          colorHex,
          accentHex,
          sparkTimer: 0,
        };
      } else if (prop.kind === 'barrel') {
        const b = new THREE.Mesh(SHARED_GEO.cyl8, new THREE.MeshStandardMaterial({color: 0x6b4a2b, roughness: 0.85, flatShading: true}));
        b.scale.set(0.7, 0.9 * prop.scale, 0.7);
        b.position.set(prop.x, 0.45 * prop.scale, prop.z);
        b.castShadow = true;
        this.dungeonGroup.add(b);
        if (prop.x > 0.5) this.rightSideObjects.push(b);
      } else if (prop.kind === 'banner') {
        const ban = new THREE.Mesh(SHARED_GEO.box, runnerMat);
        ban.scale.set(0.08, 2.2, 1.0);
        ban.position.set(prop.x, 3.3, prop.z);
        this.dungeonGroup.add(ban);
        const rod = new THREE.Mesh(SHARED_GEO.cyl6, goldMat);
        rod.scale.set(0.1, 1.2, 0.1);
        rod.rotation.x = Math.PI / 2;
        rod.position.set(prop.x, 4.45, prop.z);
        this.dungeonGroup.add(rod);
        if (prop.x > 0.5) this.rightSideObjects.push(ban, rod);
      } else if (prop.kind === 'statue') {
        const st = new THREE.Group();
        st.position.set(prop.x, 0, prop.z);
        st.rotation.y = prop.rotY;
        const base = new THREE.Mesh(SHARED_GEO.box, pillarMat);
        base.scale.set(1.2, 1.2, 1.2);
        base.position.y = 0.6;
        st.add(base);
        const spire = new THREE.Mesh(SHARED_GEO.octa, goldMat);
        spire.scale.set(0.85, 2.1, 0.85);
        spire.position.y = 2.4;
        st.add(spire);
        this.dungeonGroup.add(st);
        if (prop.x > 0.5) this.rightSideObjects.push(st);
      }
    }

    // Add soft volumetric cathedral light shafts across the aisle
    this.buildLightShafts(layout.isBossFloor, layout.isMajorBossFloor);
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

  private updateCamera(dt: number, cameraBlend: number) {
    let effective = this.cameraMode;
    if (effective === 'auto') {
      if (!this.autoCameraTransition || this.partySize >= 3) effective = 'isometric';
      else if (this.partySize === 1) effective = 'first_person';
      else effective = 'third_person';
    }

    const isSideView = effective === 'first_person';
    const showRightSide = !(isSideView && cameraBlend < 0.35);
    if (showRightSide !== this.rightSideVisible) {
      this.rightSideVisible = showRightSide;
      for (let i = 0; i < this.rightSideObjects.length; i++) {
        this.rightSideObjects[i].visible = showRightSide;
      }
    }

    const z = this.cameraZoom;
    const exploreShift = this.latestCombat?.phase === 'exploring' ? 1.5 : 0;
    const damp = 1 - Math.exp(-3.4 * dt);

    const targetFov = isSideView ? 56 : 48;
    if (Math.abs(targetFov - this.camera.fov) > 0.02) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, damp);
      this.camera.updateProjectionMatrix();
    }

    if (this.scene.fog instanceof THREE.FogExp2) {
      const targetFog = isSideView ? 0.017 : 0.032;
      if (Math.abs(targetFog - this.scene.fog.density) > 0.0005) {
        this.scene.fog.density = THREE.MathUtils.lerp(this.scene.fog.density, targetFog, damp);
      }
    }

    if (isSideView) {
      // Slightly elevated cinematic side angle (+X looking toward -X): enemies left, heroes right
      const hTan = Math.max(
        0.24,
        Math.tan(THREE.MathUtils.degToRad(targetFov) * 0.5) * Math.max(0.4, this.camera.aspect),
      );
      const sideDist = THREE.MathUtils.clamp(5.2 / hTan, 10.5, 19.5) * z;
      const swayZ = this.reducedMotion ? 0 : Math.sin(this.elapsed * 0.25) * 0.25;
      _camTargetPos.set(
        sideDist,
        3.8 * Math.min(1.3, z) + 0.65,
        -0.35 + exploreShift * 0.4 + swayZ,
      );
      _camLookAt.set(0, 1.05, -0.35 + exploreShift * 0.35);
    } else if (effective === 'third_person') {
      _camTargetPos.set(Math.sin(this.elapsed * 0.25) * 0.8, 4.9 * z, (10.4 + exploreShift * 0.6) * z);
      _camLookAt.set(0, 1.0, -1.3);
    } else {
      // Isometric spectator angle showing full party vs enemies cleanly in portrait
      _camTargetPos.set(4.8 * z, 9.6 * z, (10.2 + exploreShift * 0.4) * z);
      _camLookAt.set(0, 0.85, -0.9);
    }

    // Gently open toward the exit portal during victory walk/teleport (skip when reduced motion)
    if (cameraBlend > 0.001 && this.portalRig && !this.reducedMotion) {
      _v3B.set(0, 4.8 * Math.min(1.25, z), 3.6);
      _camTargetPos.lerp(_v3B, cameraBlend * 0.65);
      _v3B.set(this.portalRig.x, 1.75, this.portalRig.z);
      _camLookAt.lerp(_v3B, cameraBlend * 0.72);
    }

    this.camera.position.lerp(_camTargetPos, damp);
    _curLookAt.lerp(_camLookAt, damp);
    this.camera.lookAt(_curLookAt);
  }

  private tick = (now: number) => {
    if (this.disposed) return;

    const dt = Math.min(0.08, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (!this.paused) {
      this.elapsed += dt;

      const victorySnap = this.latestCombat
        ? computeVictoryTransition(this.latestCombat.phase, this.latestCombat.phaseTimer, BALANCE.victoryDelayMs)
        : computeVictoryTransition('exploring', 0, BALANCE.victoryDelayMs);

      this.updateCamera(dt, victorySnap.cameraBlend);

      // Animate torch flicker subtly
      for (let i = 0; i < this.torchLights.length; i++) {
        this.torchLights[i].intensity = 6.2 + Math.sin(this.elapsed * 8.5 + i * 2.1) * 0.8;
      }

      // Animate exit portal glow, rings, guide & sparks
      if (this.portalRig) {
        const pr = this.portalRig;
        const pwr = victorySnap.portalPower;
        const pulse = 0.88 + Math.sin(this.elapsed * (pwr > 0.1 ? 7.5 : 2.2)) * 0.12;
        pr.vortexMat.opacity = (0.20 + pwr * 0.72) * pulse;
        pr.outerRingMat.opacity = (0.20 + pwr * 0.78) * pulse;
        pr.innerRingMat.opacity = (0.16 + pwr * 0.78) * pulse;
        pr.guideMat.opacity = pwr * 0.22 * pulse;
        pr.outerRing.rotation.z += dt * (0.4 + pwr * 2.8);
        pr.innerRing.rotation.z -= dt * (0.65 + pwr * 4.2);
        const rScale = 0.92 + pwr * 0.18 + Math.sin(this.elapsed * 4.5) * 0.03 * pwr;
        pr.outerRing.scale.setScalar(rScale);
        pr.innerRing.scale.setScalar(0.9 + pwr * 0.22);
        if (pr.portalLight) {
          pr.portalLight.intensity = 0.6 + pwr * 10.5 * pulse;
        }
        if (pwr > 0.18 && this.particlesEnabled && !this.reducedMotion) {
          pr.sparkTimer -= dt;
          if (pr.sparkTimer <= 0) {
            pr.sparkTimer = 0.11;
            this.vfx.spawnParticles(pr.x, 0.9 + Math.random() * 1.4, pr.z + 0.35, pr.accentHex, 2, {
              lift: 2.2, spiral: true, scale: 0.11, life: 0.55,
            });
          }
        }
      }

      // Animate floating ambient dust
      if (this.dustPoints && this.dustPoints.visible) {
        this.dustPoints.rotation.y = this.elapsed * 0.04;
        this.dustPoints.position.y = Math.sin(this.elapsed * 0.5) * 0.2;
      }

      // Animate character rigs (idle bob, natural walk stride, weapon-specific attack, hit recoil, portal teleport)
      const exploring = this.latestCombat?.phase === 'exploring';
      const inVictory = this.latestCombat?.phase === 'victory';
      const doorX = this.portalRig?.x ?? 0;
      const doorZ = (this.portalRig?.z ?? -10.5) + 0.5;

      for (const [uid, rig] of this.rigs.entries()) {
        const isHero = uid.startsWith('hero_');
        const warp = isHero ? this.heroWarpStates.get(uid) : undefined;

        // Victory walk & teleport flow for living heroes (progress-synced for all game speeds)
        if (inVictory && warp && !warp.done) {
          const p = victorySnap.progress;
          const arriveAt = Math.min(0.80, warp.delay + 0.46);
          const vanishSpan = 0.18;

          if (this.reducedMotion) {
            const fadeStart = warp.delay + 0.14;
            if (p >= fadeStart && !warp.reached) {
              warp.reached = true;
              this.vfx.spawnTeleportBurst(rig.root.position.x, rig.root.position.z, this.portalRig?.colorHex ?? '#a855f7', this.portalRig?.accentHex ?? '#38bdf8');
            }
            if (warp.reached) {
              warp.warpT = Math.min(1, Math.max(warp.warpT, (p - fadeStart) / 0.42));
              const alpha = 1 - warp.warpT;
              rig.root.scale.setScalar(0.7 + 0.3 * alpha);
              rig.shadow.visible = false;
              for (const mat of rig.bodyMaterials) {
                mat.transparent = true;
                mat.opacity = Math.max(0, alpha);
              }
              if (warp.warpT >= 1) {
                warp.done = true;
                rig.root.visible = false;
              }
            }
            continue;
          }

          if (p < warp.delay) {
            // Brief victory pause holding stance
            rig.body.position.y = Math.abs(Math.sin(this.elapsed * 3.0 + warp.walkPhase)) * 0.04;
            if (rig.legLPivot) rig.legLPivot.rotation.x *= 0.85;
            if (rig.legRPivot) rig.legRPivot.rotation.x *= 0.85;
            continue;
          }

          if (!warp.reached) {
            // Progress-synced natural walking stride toward the exit portal
            const rawT = (p - warp.delay) / Math.max(0.01, arriveAt - warp.delay);
            const walkT = Math.max(0, Math.min(1, rawT));
            const easeT = walkT * walkT * (3 - 2 * walkT); // smoothstep acceleration/deceleration
            const targetX = THREE.MathUtils.lerp(warp.startX, doorX, easeT);
            const targetZ = THREE.MathUtils.lerp(warp.startZ, doorZ, easeT);
            const dx = targetX - rig.root.position.x;
            const dz = targetZ - rig.root.position.z;
            if (Math.hypot(dx, dz) > 0.002) {
              const targetYaw = Math.atan2(-dx, -dz);
              rig.root.rotation.y = THREE.MathUtils.lerp(rig.root.rotation.y, targetYaw, 1 - Math.exp(-12 * dt));
            }
            rig.root.position.x = targetX;
            rig.root.position.z = targetZ;

            warp.walkPhase += dt * 11.5;
            const stride = Math.sin(warp.walkPhase);
            if (rig.legLPivot) rig.legLPivot.rotation.x = stride * 0.65;
            if (rig.legRPivot) rig.legRPivot.rotation.x = -stride * 0.65;
            if (rig.armLPivot) rig.armLPivot.rotation.x = -stride * 0.35;
            if (rig.armRPivot) rig.armRPivot.rotation.x = stride * 0.28;
            if (rig.torsoPivot) rig.torsoPivot.rotation.y = stride * 0.08;
            if (rig.hairPivot) rig.hairPivot.rotation.x = 0.14 + Math.abs(stride) * 0.08;
            rig.body.position.y = Math.abs(stride) * 0.14;
            rig.body.rotation.x = 0.12; // smooth natural forward stride lean
            rig.weaponPivot.rotation.x = rig.armRPivot ? -0.22 + stride * 0.1 : -0.35 + stride * 0.22;
            if (rig.capeSpring && rig.capePivot) {
              stepCapeSpring(rig.capeSpring, rig.capePivot, rig.capeLowerPivot, {
                dt,
                elapsed: this.elapsed,
                phaseOffset: warp.walkPhase,
                legLRotX: rig.legLPivot?.rotation.x ?? 0,
                legRRotX: rig.legRPivot?.rotation.x ?? 0,
                forwardSpeedFactor: 1.0,
                swing: 0,
                reducedMotion: this.reducedMotion,
              });
            } else if (rig.capeMesh) {
              rig.capeMesh.rotation.x = 0.4 + Math.abs(stride) * 0.16;
            }

            // Light dust footsteps
            if (this.particlesEnabled) {
              warp.stepDustTimer -= dt;
              if (warp.stepDustTimer <= 0) {
                warp.stepDustTimer = 0.14;
                this.vfx.spawnParticles(rig.root.position.x, 0.08, rig.root.position.z + 0.15, '#cbd5e1', 1, {
                  speed: 0.9, lift: 0.6, gravity: 2.5, scale: 0.09, life: 0.26,
                });
              }
            }

            // Trigger teleport ONLY once hero actually arrives at the portal doorway
            if (walkT >= 0.98) {
              warp.reached = true;
              rig.shieldMesh.visible = false;
              this.vfx.spawnTeleportBurst(
                doorX,
                doorZ,
                this.portalRig?.colorHex ?? '#a855f7',
                this.portalRig?.accentHex ?? '#38bdf8',
              );
            }
            continue;
          }

          // Teleport vanish dissolve inside portal
          warp.warpT = Math.min(1, Math.max(warp.warpT, (p - arriveAt) / vanishSpan));
          const alpha = Math.max(0, 1 - warp.warpT);
          const scaleXZ = 1 - warp.warpT * 0.72;
          const scaleY = 1 + warp.warpT * 0.45;
          rig.root.scale.set(scaleXZ, scaleY, scaleXZ);
          rig.body.position.y = warp.warpT * 0.55;
          rig.shadow.visible = false;
          for (const mat of rig.bodyMaterials) {
            mat.transparent = true;
            mat.opacity = alpha;
          }
          if (warp.warpT >= 1) {
            warp.done = true;
            rig.root.visible = false;
          }
          continue;
        }

        if (!rig.root.visible) continue;

        const hx = Number(rig.root.userData.homeX ?? 0);
        const hz = Number(rig.root.userData.homeZ ?? 0);
        const lunge = this.attackLunge.get(uid) ?? 0;
        const flash = this.hitFlash.get(uid) ?? 0;
        const style = this.attackStyle.get(uid) ?? 'greatsword';

        if (lunge > 0) this.attackLunge.set(uid, Math.max(0, lunge - dt * (style === 'daggers' ? 4.8 : 3.6)));
        if (flash > 0) this.hitFlash.set(uid, Math.max(0, flash - dt * 4.5));

        const dirZ = isHero ? -1 : 1;
        let lungeDist = 1.4;
        if (style === 'bow') lungeDist = -0.35; // slight draw recoil step back
        else if (style === 'staff' || style === 'enemy_magic') lungeDist = 0.25;
        else if (style === 'warhammer') lungeDist = 1.65;
        else if (style === 'daggers') lungeDist = 1.85;

        const targetZ = hz + dirZ * Math.sin(lunge * Math.PI) * lungeDist;
        const targetX = hx + Math.sin(flash * Math.PI * 3) * (flash > 0 ? 0.14 : 0);

        const damp = 1 - Math.exp(-8 * dt);
        rig.root.position.x = THREE.MathUtils.lerp(rig.root.position.x, targetX, damp);
        rig.root.position.z = THREE.MathUtils.lerp(rig.root.position.z, targetZ, damp);
        rig.root.rotation.y = THREE.MathUtils.lerp(rig.root.rotation.y, 0, damp);
        rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, exploring && isHero ? 0.08 : 0, damp);

        const phaseOffset = uid.length * 0.7;
        const bobFreq = exploring && isHero ? 9.5 : 2.6;
        const bobAmp = exploring && isHero ? 0.1 : 0.04;
        const stride = exploring && isHero ? Math.sin(this.elapsed * bobFreq + phaseOffset) : 0;
        const breathWave = Math.sin(this.elapsed * 2.1 + phaseOffset);
        const swing = Math.sin(lunge * Math.PI);
        rig.body.position.y = Math.abs(Math.sin(this.elapsed * bobFreq + phaseOffset)) * bobAmp;

        // Slime translucent jelly squish & rotating inner crystal core
        if (rig.isSlime) {
          const sq = Math.sin(this.elapsed * 3.8 + phaseOffset) * 0.08 + swing * 0.18;
          rig.body.scale.set(
            rig.baseScale * (1 + sq * 0.65),
            rig.baseScale * (1 - sq * 0.72),
            rig.baseScale * (1 + sq * 0.65),
          );
          if (rig.slimeCore) {
            rig.slimeCore.rotation.y += dt * 1.8;
            rig.slimeCore.position.y = 0.36 + Math.sin(this.elapsed * 4.2 + phaseOffset) * 0.04;
          }
        }

        // Quadruped Beast diagonal gait + swaying tail
        if (rig.isQuadruped) {
          const gait = Math.sin(this.elapsed * 5.2 + phaseOffset) * (0.14 + swing * 0.45);
          if (rig.legLPivot) rig.legLPivot.rotation.x = gait;
          if (rig.legRPivot) rig.legRPivot.rotation.x = -gait;
          if (rig.legBLPivot) rig.legBLPivot.rotation.x = -gait;
          if (rig.legBRPivot) rig.legBRPivot.rotation.x = gait;
          if (rig.tailPivot && !this.reducedMotion) {
            rig.tailPivot.rotation.y = Math.sin(this.elapsed * 3.6 + phaseOffset) * 0.28;
          }
        } else {
          if (rig.legLPivot) rig.legLPivot.rotation.x = stride * 0.42;
          if (rig.legRPivot) rig.legRPivot.rotation.x = -stride * 0.42;
        }

        // Secondary organic motion for sculpted rigs (breathing, hair, blink, 2-segment spring cape, weighty strikes)
        if (rig.torsoPivot) {
          rig.torsoPivot.rotation.x = breathWave * 0.025 + swing * (isHero ? 0.16 : 0.12);
          rig.torsoPivot.rotation.y = swing * (isHero ? -0.38 : 0.34);
        }
        if (rig.headPivot && !this.reducedMotion) {
          rig.headPivot.rotation.y = Math.sin(this.elapsed * 1.15 + phaseOffset) * 0.08;
          rig.headPivot.rotation.x = -breathWave * 0.02;
        }
        if (rig.hairPivot && !this.reducedMotion) {
          rig.hairPivot.rotation.x = 0.05 + (exploring && isHero ? Math.abs(stride) * 0.1 : 0.04 * breathWave) + swing * 0.18;
          rig.hairPivot.rotation.z = Math.sin(this.elapsed * 2.6 + phaseOffset) * 0.04;
        }
        if (rig.eyelids && rig.eyelids.length > 0) {
          const blinkCycle = (this.elapsed + phaseOffset) % 4.3;
          const lidScale = blinkCycle > 4.14 ? Math.sin(((blinkCycle - 4.14) / 0.16) * Math.PI) : 0.04;
          for (const lid of rig.eyelids) lid.scale.y = Math.max(0.04, lidScale);
        }
        if (rig.capeSpring && rig.capePivot) {
          const fwdSpeed = exploring && isHero ? 0.72 : Math.max(0, swing * 0.65);
          stepCapeSpring(rig.capeSpring, rig.capePivot, rig.capeLowerPivot, {
            dt,
            elapsed: this.elapsed,
            phaseOffset,
            legLRotX: rig.legLPivot?.rotation.x ?? 0,
            legRRotX: rig.legRPivot?.rotation.x ?? 0,
            forwardSpeedFactor: fwdSpeed,
            swing,
            reducedMotion: this.reducedMotion,
          });
        } else if (rig.capeMesh && !rig.capePivot) {
          rig.capeMesh.rotation.x = 0.16 + (exploring && isHero ? Math.abs(stride) * 0.16 : 0.04 * Math.sin(this.elapsed * 2.2 + phaseOffset));
        }

        // Emissive runes, floating sigils & weapon aura pulsing
        if (rig.weaponGlowMat) {
          rig.weaponGlowMat.emissiveIntensity = 0.78 + Math.sin(this.elapsed * 3.4 + phaseOffset) * 0.18 + swing * 1.15;
        }
        if (rig.weaponAuraMat) {
          const base = rig.baseAuraOpacity ?? 0.24;
          rig.weaponAuraMat.opacity = Math.min(0.72, base + Math.sin(this.elapsed * 4.2 + phaseOffset) * 0.06 + swing * 0.36);
        }
        if (rig.floatingSigils && rig.floatingSigils.length > 0 && !this.reducedMotion) {
          for (let sIdx = 0; sIdx < rig.floatingSigils.length; sIdx++) {
            const sig = rig.floatingSigils[sIdx];
            sig.rotation.z += dt * (sIdx % 2 === 0 ? 1.15 : -1.55);
            sig.rotation.y += dt * 0.65;
          }
        }

        // Weapon-specific swing / channel / draw animation (split across sculpted arm pivot when present)
        const hasSculptedArms = Boolean(rig.armRPivot && rig.armLPivot);
        if (hasSculptedArms && rig.armRPivot && rig.armLPivot) {
          if (isHero) {
            rig.armRPivot.rotation.x = -0.18 - swing * 1.15 + breathWave * 0.04;
            rig.armRPivot.rotation.z = swing * 0.28;
            rig.armLPivot.rotation.x = -0.12 - stride * 0.26 + swing * 0.35;
            rig.weaponPivot.rotation.x = -0.38 - swing * 0.28;
          } else {
            rig.armLPivot.rotation.x = 0.16 + swing * 1.05 - breathWave * 0.04;
            rig.armLPivot.rotation.z = -swing * 0.22;
            rig.armRPivot.rotation.x = -0.14 + swing * 0.18;
            rig.weaponPivot.rotation.x = 0.4 + swing * 0.22;
          }
        } else if (style === 'bow') {
          rig.weaponPivot.rotation.x = swing * -0.25;
          rig.weaponPivot.position.z = -0.14 + swing * 0.18;
        } else if (style === 'staff' || style === 'enemy_magic') {
          rig.weaponPivot.rotation.x = swing * -0.7 + Math.sin(this.elapsed * 2.2 + phaseOffset) * 0.08;
          rig.weaponPivot.rotation.z = Math.sin(lunge * Math.PI * 2) * 0.18;
        } else if (style === 'warhammer') {
          rig.weaponPivot.rotation.x = swing * -1.75 + Math.sin(this.elapsed * 2 + phaseOffset) * 0.06;
          rig.weaponPivot.rotation.z = 0;
        } else if (style === 'daggers') {
          rig.weaponPivot.rotation.x = Math.sin(lunge * Math.PI * 2) * -1.35;
          rig.weaponPivot.rotation.z = swing * 0.45;
        } else {
          rig.weaponPivot.rotation.x = swing * -1.25 + Math.sin(this.elapsed * 2 + phaseOffset) * 0.08;
          rig.weaponPivot.rotation.z = swing * 0.35;
        }

        if (rig.shieldMesh.visible) {
          rig.shieldMesh.rotation.y += dt * 0.7;
        }
      }

      // Pet floating follow (and glides into portal during victory!)
      if (this.petMesh) {
        if (inVictory && victorySnap.progress >= 0.34 && !this.reducedMotion) {
          this.petMesh.position.x = THREE.MathUtils.lerp(this.petMesh.position.x, doorX, dt * 2.8);
          this.petMesh.position.z = THREE.MathUtils.lerp(this.petMesh.position.z, doorZ, dt * 2.8);
          this.petMesh.position.y = 1.9 + Math.sin(this.elapsed * 4.5) * 0.18;
          if (victorySnap.progress >= 0.78) {
            this.petWarpT = Math.min(1, this.petWarpT + dt * 2.2);
            this.petMesh.scale.setScalar(Math.max(0.01, 1 - this.petWarpT));
            if (this.petWarpT >= 1) this.petMesh.visible = false;
          }
        } else {
          this.petMesh.visible = true;
          this.petMesh.scale.setScalar(1);
          this.petMesh.position.x = THREE.MathUtils.lerp(this.petMesh.position.x, -2.55 + Math.sin(this.elapsed * 1.2) * 0.35, dt * 2.5);
          this.petMesh.position.y = 1.85 + Math.sin(this.elapsed * 2.9) * 0.22;
          this.petMesh.position.z = THREE.MathUtils.lerp(this.petMesh.position.z, 3.2, dt * 2.5);
        }
        this.petMesh.rotation.y += dt * 1.6;
      }

      // Animate Rewarded Ad Butterfly along the upper-hall double-wave path
      if (this.butterflyRig && this.butterflyVisible) {
        const br = this.butterflyRig;
        br.group.visible = true;
        // Breathing purple-gold wing contour energy frame (always gently alive)
        const breath = 0.5 + 0.5 * Math.sin(this.elapsed * (this.reducedMotion ? 2.1 : 4.2));
        br.outlineGoldMat.opacity = 0.72 + breath * 0.28;
        br.outlinePurpleMat.opacity = 0.42 + breath * 0.46;
        const framePulse = 1.0 + breath * 0.045;
        for (let i = 0; i < br.outerFrames.length; i++) {
          const fm = br.outerFrames[i];
          const sideSign = fm.scale.x < 0 ? -1 : 1;
          fm.scale.set(sideSign * framePulse, framePulse, 1);
        }

        if (this.reducedMotion) {
          const hoverY = 4.02 + Math.sin(this.elapsed * 1.4) * 0.08;
          br.group.position.set(0, hoverY, -8.45);
          br.group.rotation.set(0.08, 0, 0);
          const flap = Math.sin(this.elapsed * 5.0) * 0.35;
          br.wingL.rotation.z = -flap;
          br.wingR.rotation.z = flap;
        } else {
          this.butterflyTime += dt;
          const speed = 0.38;
          const u = this.butterflyTime * speed;
          const bx = Math.sin(u) * 5.2;
          const by = 4.02 + Math.sin(u * 5.0) * 0.36;
          const bz = -8.45 + Math.cos(u * 2.0) * 0.32;

          // Tangent direction for smooth natural banking & yaw
          const vx = Math.cos(u) * 5.2 * speed;
          const vy = Math.cos(u * 5.0) * 0.36 * 5.0 * speed;
          const vz = -Math.sin(u * 2.0) * 0.32 * 2.0 * speed;
          br.group.position.set(bx, by, bz);
          br.group.rotation.y = Math.atan2(vx, vz) * 0.72;
          br.group.rotation.x = THREE.MathUtils.clamp(-vy * 0.32, -0.35, 0.35);
          br.group.rotation.z = THREE.MathUtils.clamp(-vx * 0.08, -0.28, 0.28);

          const flap = Math.sin(this.elapsed * 18.0) * 0.88 + 0.14;
          br.wingL.rotation.z = -flap;
          br.wingR.rotation.z = flap;

          if (this.particlesEnabled) {
            this.butterflySparkTimer -= dt;
            if (this.butterflySparkTimer <= 0) {
              this.butterflySparkTimer = 0.14;
              const roll = Math.random();
              const sparkColor = roll > 0.55 ? '#c084fc' : roll > 0.22 ? '#fde047' : '#93c5fd';
              this.vfx.spawnParticles(
                bx + (Math.random() - 0.5) * 0.65,
                by + (Math.random() - 0.5) * 0.28,
                bz,
                sparkColor,
                1,
                {lift: 0.42, scale: 0.085, life: 0.68},
              );
            }
          }
        }
      }

      // Advance pooled combat & portal VFX
      this.vfx.update(dt);

      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      // Project character anchors to screen coordinates for DOM HP bars & floating numbers
      this.labelEmitTimer += dt;
      if (this.onProjectedLabels && this.latestCombat && this.labelEmitTimer >= 0.08) {
        this.labelEmitTimer = 0;
        const w = this.container.clientWidth;
        const h = this.container.clientHeight;
        const labels: ProjectedLabel[] = [];
        for (const u of this.latestCombat.units) {
          const rig = this.rigs.get(u.uid);
          const warp = this.heroWarpStates.get(u.uid);
          if (!rig || !u.alive || warp?.reached) continue;
          _v3A.set(rig.root.position.x, (u.isMajorBoss ? 2.55 : u.isBoss ? 2.5 : 2.38) * u.scale, rig.root.position.z);
          _v3A.project(this.camera);
          if (_v3A.z > 1) continue;
          const maxHp = Math.max(1, Math.round(u.stats.maxHp));
          const hp = Math.max(0, Math.round(u.stats.hp));
          const shield = Math.max(0, Math.round(u.shield));
          const isBossUnit = u.isBoss || u.isMajorBoss;
          const halfBarW = u.isMajorBoss ? 68 : isBossUnit ? 62 : 53;
          const rawX = (_v3A.x * 0.5 + 0.5) * w;
          const rawY = (-_v3A.y * 0.5 + 0.5) * h;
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
            level: u.level ?? this.latestCombat.floor,
            alive: u.alive,
            name: u.name,
          });
        }
        this.onProjectedLabels(resolveLabelCollisions(labels, h));

        if (this.onButterflyAnchor) {
          if (this.butterflyRig && this.butterflyVisible) {
            _v3A.copy(this.butterflyRig.group.position);
            _v3A.project(this.camera);
            const onScreen = _v3A.z <= 1 && _v3A.z >= -1;
            this.butterflyLastVisibleSent = onScreen;
            this.onButterflyAnchor({
              x: (_v3A.x * 0.5 + 0.5) * w,
              y: (-_v3A.y * 0.5 + 0.5) * h,
              visible: onScreen,
            });
          } else if (this.butterflyLastVisibleSent) {
            this.butterflyLastVisibleSent = false;
            this.onButterflyAnchor(null);
          }
        }
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick(performance.now()));
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 8);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 8);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.reducedMotionQuery?.removeEventListener('change', this.handleReducedMotion);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.disposePortalRig();
    this.disposeShaftMaterials();
    this.rightSideObjects = [];
    this.shaftGeo.dispose();
    this.disposePostProcessing();
    if (this.butterflyRig) {
      this.fxGroup.remove(this.butterflyRig.group);
      for (const g of this.butterflyRig.geometries) g.dispose();
      for (const m of this.butterflyRig.materials) m.dispose();
      this.butterflyRig = null;
    }
    this.vfx.dispose();
    this.textures.dispose();
    if (this.dustPoints) {
      this.dustPoints.geometry.dispose();
      (this.dustPoints.material as THREE.Material).dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
