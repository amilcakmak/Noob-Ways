import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import type {EquipSlot, Rarity} from '../core/types';
import {RARITY_COLORS} from '../themes';

export type ForgeAnimPhase = 'idle' | 'drop_in' | 'hammer_1' | 'hammer_2' | 'hammer_3' | 'reveal';

export interface ForgeSequenceConfig {
  mode: 'synthesis' | 'upgrade';
  slot: EquipSlot;
  sourceRarity: Rarity;
  resultRarity: Rarity;
  orbCount?: number;
  reducedMotion?: boolean;
}

const _vec3 = new THREE.Vector3();
const _color = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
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

function createStoneTexture(baseHex: string, speckHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i += 1) {
    const x = (i * 73) % 256;
    const y = (i * 139 + (i % 7) * 19) % 256;
    const r = 2 + (i % 9);
    ctx.fillStyle = i % 2 === 0 ? speckHex : 'rgba(0,0,0,0.22)';
    ctx.globalAlpha = 0.14 + (i % 5) * 0.04;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 2;
  for (let y = 0; y < 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
    const offset = (y / 64) % 2 === 0 ? 0 : 42;
    for (let x = offset; x < 256; x += 84) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 64);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWoodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3c2618';
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(20,10,6,0.35)' : 'rgba(92,58,34,0.24)';
    ctx.fillRect(x, 0, 2, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createAnvilGroup(): THREE.Group {
  const g = new THREE.Group();

  const ironMat = new THREE.MeshStandardMaterial({
    color: '#2c303a',
    metalness: 0.88,
    roughness: 0.32,
  });
  const wornEdgeMat = new THREE.MeshStandardMaterial({
    color: '#5d6574',
    metalness: 0.94,
    roughness: 0.16,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#b88c3a',
    metalness: 0.86,
    roughness: 0.28,
  });
  const woodTex = createWoodTexture();
  const stumpMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.88,
    metalness: 0.05,
  });

  // Charred oak stump base
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.12, 0.86, 12), stumpMat);
  stump.position.y = 0.43;
  stump.castShadow = true;
  stump.receiveShadow = true;
  g.add(stump);

  // Two forged iron barrel hoops around stump
  const hoopTop = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.045, 8, 20), ironMat);
  hoopTop.rotation.x = Math.PI / 2;
  hoopTop.position.y = 0.68;
  g.add(hoopTop);

  const hoopBot = new THREE.Mesh(new THREE.TorusGeometry(1.09, 0.045, 8, 20), ironMat);
  hoopBot.rotation.x = Math.PI / 2;
  hoopBot.position.y = 0.22;
  g.add(hoopBot);

  // Anvil foot plinth
  const foot = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.16, 0.72), ironMat);
  foot.position.y = 0.94;
  foot.castShadow = true;
  g.add(foot);

  // Beveled waist
  const waist = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.36, 0.48), ironMat);
  waist.position.y = 1.18;
  waist.castShadow = true;
  g.add(waist);

  // Main anvil body block
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.34, 0.66), ironMat);
  body.position.set(0.06, 1.48, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Polished top working face
  const face = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.06, 0.68), wornEdgeMat);
  face.position.set(0.06, 1.66, 0);
  face.receiveShadow = true;
  g.add(face);

  // Tapered blacksmith horn (left side)
  const horn = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.88, 12), wornEdgeMat);
  horn.rotation.z = Math.PI / 2;
  horn.position.set(-1.02, 1.49, 0);
  horn.castShadow = true;
  g.add(horn);

  // Heel square shelf (right side)
  const heel = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.54), ironMat);
  heel.position.set(0.9, 1.54, 0);
  g.add(heel);

  // Brass emblem plate on front waist
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.04), brassMat);
  plaque.position.set(0.02, 1.18, 0.25);
  g.add(plaque);

  return g;
}

function createHammerPivot(): THREE.Group {
  const pivot = new THREE.Group();
  // Positioned beside and behind the anvil so swinging brings the head flush onto (0, 1.78, 0)
  pivot.position.set(1.55, 2.05, 0.22);

  const handleMat = new THREE.MeshStandardMaterial({
    color: '#6e4526',
    roughness: 0.78,
    metalness: 0.08,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#343a47',
    metalness: 0.9,
    roughness: 0.26,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: '#9aa6ba',
    metalness: 0.95,
    roughness: 0.14,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: '#d4af37',
    metalness: 0.88,
    roughness: 0.24,
  });

  // Handle extending along -X toward anvil center
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.072, 1.56, 10), handleMat);
  handle.rotation.z = Math.PI / 2;
  handle.position.set(-0.78, 0, 0);
  handle.castShadow = true;
  pivot.add(handle);

  // Brass grip collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.16, 10), collarMat);
  collar.rotation.z = Math.PI / 2;
  collar.position.set(-1.38, 0, 0);
  pivot.add(collar);

  // Forged steel hammer head
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.66, 0.34), headMat);
  head.position.set(-1.54, 0, 0);
  head.castShadow = true;
  pivot.add(head);

  // Polished striking caps
  const capBottom = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.06, 8), capMat);
  capBottom.position.set(-1.54, -0.35, 0);
  pivot.add(capBottom);

  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.06, 8), capMat);
  capTop.position.set(-1.54, 0.35, 0);
  pivot.add(capTop);

  pivot.rotation.z = -0.78;
  return pivot;
}

function buildProceduralItemMesh(slot: EquipSlot, hexColor: string): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({
    color: hexColor,
    emissive: hexColor,
    emissiveIntensity: 0.42,
    metalness: 0.82,
    roughness: 0.22,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#d4af37',
    metalness: 0.92,
    roughness: 0.18,
  });

  if (slot === 'weapon') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.96, 0.06), metalMat);
    blade.position.y = 0.26;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.26, 4), metalMat);
    tip.rotation.y = Math.PI / 4;
    tip.position.y = 0.86;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.12), trimMat);
    guard.position.y = -0.22;
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 8), trimMat);
    hilt.position.y = -0.4;
    g.add(blade, tip, guard, hilt);
    g.rotation.z = Math.PI * 0.42;
  } else if (slot === 'helmet') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65), metalMat);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.04, 8, 20), trimMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = -0.02;
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.48), trimMat);
    crest.position.set(0, 0.3, 0);
    g.add(dome, band, crest);
  } else if (slot === 'chest') {
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 0.62, 8), metalMat);
    const paulL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), trimMat);
    paulL.position.set(-0.36, 0.22, 0);
    const paulR = paulL.clone();
    paulR.position.x = 0.36;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), trimMat);
    core.position.set(0, 0.1, 0.3);
    g.add(torso, paulL, paulR, core);
  } else if (slot === 'ring' || slot === 'necklace') {
    const torus = new THREE.Mesh(new THREE.TorusGeometry(slot === 'ring' ? 0.28 : 0.34, 0.055, 12, 24), trimMat);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(slot === 'ring' ? 0.14 : 0.16), metalMat);
    gem.position.y = slot === 'ring' ? 0.3 : -0.34;
    g.add(torus, gem);
  } else {
    const pieceL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.28), metalMat);
    pieceL.position.x = -0.18;
    const pieceR = pieceL.clone();
    pieceR.position.x = 0.18;
    const cuffL = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.08, 0.31), trimMat);
    cuffL.position.set(-0.18, 0.2, 0);
    const cuffR = cuffL.clone();
    cuffR.position.x = 0.18;
    g.add(pieceL, pieceR, cuffL, cuffR);
  }

  return g;
}

export class CaveForgeScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private frameId = 0;
  private lastTime = 0;
  private disposed = false;

  private anvil: THREE.Group;
  private hammerPivot: THREE.Group;
  private itemHolder: THREE.Group;
  private activeItemMesh: THREE.Group | null = null;
  private orbMeshes: THREE.Mesh[] = [];
  private auraRing: THREE.Mesh;
  private auraPillar: THREE.Mesh;
  private lavaLight: THREE.PointLight;
  private flashLight: THREE.PointLight;
  private hearthLava: THREE.Mesh;
  private pmremRT: THREE.WebGLRenderTarget;

  private emberGeo: THREE.BufferGeometry;
  private emberPositions: Float32Array;
  private emberSpeeds: Float32Array;

  private sparkGeo: THREE.BufferGeometry;
  private sparkPositions: Float32Array;
  private sparkVel: Float32Array;
  private sparkLife: Float32Array;
  private readonly sparkCount = 48;

  private phase: ForgeAnimPhase = 'idle';
  private phaseTime = 0;
  private elapsed = 0;
  private shakeIntensity = 0;
  private flashIntensity = 0;
  private activeConfig: ForgeSequenceConfig | null = null;
  private onPhaseChange?: (phase: ForgeAnimPhase) => void;
  private onImpact?: (strikeIndex: number) => void;
  private onComplete?: () => void;
  private strikePlayed = [false, false, false];

  constructor(
    container: HTMLElement,
    callbacks: {
      onPhaseChange?: (phase: ForgeAnimPhase) => void;
      onImpact?: (strikeIndex: number) => void;
      onComplete?: () => void;
    } = {},
  ) {
    this.container = container;
    this.onPhaseChange = callbacks.onPhaseChange;
    this.onImpact = callbacks.onImpact;
    this.onComplete = callbacks.onComplete;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#140d14');
    this.scene.fog = new THREE.FogExp2('#160d15', 0.085);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmremRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.pmremRT.texture;
    pmrem.dispose();

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 60);
    this.camera.position.set(0.35, 3.05, 5.4);
    this.camera.lookAt(0, 1.55, 0);

    // Warm/cool cave lighting rig
    const hemi = new THREE.HemisphereLight('#788ab8', '#3c2118', 0.9);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#ffd7a6', 1.8);
    key.position.set(3.5, 6.2, 4.0);
    key.castShadow = !this.isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    key.shadow.camera.left = -4;
    key.shadow.camera.right = 4;
    key.shadow.camera.top = 4;
    key.shadow.camera.bottom = -4;
    this.scene.add(key);

    this.lavaLight = new THREE.PointLight('#ff6e24', 4.8, 12, 1.4);
    this.lavaLight.position.set(0, 1.8, -2.5);
    this.scene.add(this.lavaLight);

    this.flashLight = new THREE.PointLight('#fff1cc', 0, 9, 1.6);
    this.flashLight.position.set(0, 2.2, 0.4);
    this.scene.add(this.flashLight);

    // Procedural stone cave enclosure
    const floorTex = createStoneTexture('#261d24', '#3d2f36');
    floorTex.repeat.set(4, 4);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(9, 28),
      new THREE.MeshStandardMaterial({map: floorTex, roughness: 0.92, metalness: 0.06}),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const wallTex = createStoneTexture('#1e161d', '#33252f');
    wallTex.repeat.set(6, 2);
    const caveWall = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 8.2, 7.2, 20, 1, true),
      new THREE.MeshStandardMaterial({map: wallTex, roughness: 0.95, side: THREE.BackSide}),
    );
    caveWall.position.y = 3.5;
    this.scene.add(caveWall);

    // Lava forge hearth arch behind the anvil
    const archMat = new THREE.MeshStandardMaterial({map: wallTex, roughness: 0.9, metalness: 0.08});
    const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 3.6, 1.0), archMat);
    pillarL.position.set(-1.6, 1.8, -3.1);
    const pillarR = pillarL.clone();
    pillarR.position.x = 1.6;
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.85, 1.15), archMat);
    lintel.position.set(0, 3.55, -3.1);
    this.scene.add(pillarL, pillarR, lintel);

    this.hearthLava = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 1.65, 0.35),
      new THREE.MeshStandardMaterial({
        color: '#ff6014',
        emissive: '#ff4808',
        emissiveIntensity: 2.2,
        roughness: 0.4,
      }),
    );
    this.hearthLava.position.set(0, 1.05, -3.38);
    this.scene.add(this.hearthLava);

    // Contact shadow grounding plane beneath stump
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.48, 24),
      new THREE.MeshBasicMaterial({color: '#000000', transparent: true, opacity: 0.42, depthWrite: false}),
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.02;
    this.scene.add(shadowDisc);

    // Core hero props: anvil + hammer + item holder
    this.anvil = createAnvilGroup();
    this.scene.add(this.anvil);

    this.hammerPivot = createHammerPivot();
    this.scene.add(this.hammerPivot);

    this.itemHolder = new THREE.Group();
    this.itemHolder.position.set(0, 2.02, 0);
    this.scene.add(this.itemHolder);

    // Rarity aura ring + vertical reveal beam
    this.auraRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.68, 32),
      new THREE.MeshBasicMaterial({
        color: '#d4af37',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.auraRing.rotation.x = -Math.PI / 2;
    this.auraRing.position.set(0, 1.72, 0);
    this.scene.add(this.auraRing);

    this.auraPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.82, 4.4, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#d4af37',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.auraPillar.position.set(0, 3.85, 0);
    this.scene.add(this.auraPillar);

    // Ambient embers rising from hearth
    const emberCount = 36;
    this.emberPositions = new Float32Array(emberCount * 3);
    this.emberSpeeds = new Float32Array(emberCount);
    for (let i = 0; i < emberCount; i += 1) {
      this.emberPositions[i * 3] = (Math.random() - 0.5) * 4.5;
      this.emberPositions[i * 3 + 1] = 0.4 + Math.random() * 4.0;
      this.emberPositions[i * 3 + 2] = -3.1 + Math.random() * 3.8;
      this.emberSpeeds[i] = 0.45 + Math.random() * 0.9;
    }
    this.emberGeo = new THREE.BufferGeometry();
    this.emberGeo.setAttribute('position', new THREE.BufferAttribute(this.emberPositions, 3));
    const emberPoints = new THREE.Points(
      this.emberGeo,
      new THREE.PointsMaterial({
        color: '#ffaa44',
        size: 0.085,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.scene.add(emberPoints);

    // Pre-allocated spark burst pool for hammer strikes
    this.sparkPositions = new Float32Array(this.sparkCount * 3);
    this.sparkVel = new Float32Array(this.sparkCount * 3);
    this.sparkLife = new Float32Array(this.sparkCount);
    for (let i = 0; i < this.sparkCount; i += 1) {
      this.sparkPositions[i * 3 + 1] = -20;
    }
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    const sparkPoints = new THREE.Points(
      this.sparkGeo,
      new THREE.PointsMaterial({
        color: '#ffe07d',
        size: 0.14,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.scene.add(sparkPoints);

    // Synthesis energy orb pool (up to 9)
    for (let i = 0; i < 9; i += 1) {
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 0),
        new THREE.MeshStandardMaterial({
          color: '#d4af37',
          emissive: '#d4af37',
          emissiveIntensity: 1.5,
          roughness: 0.2,
          metalness: 0.6,
        }),
      );
      orb.visible = false;
      this.scene.add(orb);
      this.orbMeshes.push(orb);
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTime = performance.now();
    this.tick();
  }

  public setPreviewItem(slot: EquipSlot, rarity: Rarity): void {
    if (this.activeItemMesh) {
      this.itemHolder.remove(this.activeItemMesh);
      this.activeItemMesh.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
      this.activeItemMesh = null;
    }
    const color = RARITY_COLORS[rarity] ?? '#d4af37';
    this.activeItemMesh = buildProceduralItemMesh(slot, color);
    this.itemHolder.add(this.activeItemMesh);
    (this.auraRing.material as THREE.MeshBasicMaterial).color.set(color);
    (this.auraPillar.material as THREE.MeshBasicMaterial).color.set(color);
  }

  public startForgeSequence(config: ForgeSequenceConfig): void {
    this.activeConfig = config;
    this.strikePlayed = [false, false, false];
    this.setPreviewItem(config.slot, config.mode === 'upgrade' ? config.sourceRarity : config.resultRarity);

    const orbColor = RARITY_COLORS[config.sourceRarity] ?? '#d4af37';
    const orbTotal = config.mode === 'synthesis' ? Math.min(9, Math.max(3, config.orbCount ?? 3)) : 0;
    for (let i = 0; i < this.orbMeshes.length; i += 1) {
      const orb = this.orbMeshes[i];
      orb.visible = i < orbTotal;
      const mat = orb.material as THREE.MeshStandardMaterial;
      mat.color.set(orbColor);
      mat.emissive.set(orbColor);
    }

    if (config.reducedMotion) {
      this.setPreviewItem(config.slot, config.resultRarity);
      this.phase = 'reveal';
      this.phaseTime = 0;
      this.onPhaseChange?.('reveal');
      this.onComplete?.();
      return;
    }

    this.phase = 'drop_in';
    this.phaseTime = 0;
    this.onPhaseChange?.('drop_in');
  }

  public skipToReveal(): void {
    if (!this.activeConfig || this.phase === 'idle' || this.phase === 'reveal') return;
    for (const orb of this.orbMeshes) orb.visible = false;
    this.setPreviewItem(this.activeConfig.slot, this.activeConfig.resultRarity);
    this.spawnSparks(1.2);
    this.flashIntensity = 4.5;
    this.phase = 'reveal';
    this.phaseTime = 0;
    this.hammerPivot.rotation.z = -0.82;
    this.onPhaseChange?.('reveal');
    this.onComplete?.();
  }

  public resize(width: number, height: number): void {
    if (this.disposed) return;
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private spawnSparks(power = 1.0): void {
    for (let i = 0; i < this.sparkCount; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (1.6 + Math.random() * 4.4) * power;
      this.sparkPositions[i * 3] = (Math.random() - 0.5) * 0.25;
      this.sparkPositions[i * 3 + 1] = 1.82;
      this.sparkPositions[i * 3 + 2] = (Math.random() - 0.5) * 0.25;
      this.sparkVel[i * 3] = Math.cos(angle) * speed;
      this.sparkVel[i * 3 + 1] = (1.8 + Math.random() * 3.8) * power;
      this.sparkVel[i * 3 + 2] = Math.sin(angle) * speed;
      this.sparkLife[i] = 0.35 + Math.random() * 0.45;
    }
    (this.sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateParticles(dt: number): void {
    // Rising hearth embers
    const eCount = this.emberSpeeds.length;
    for (let i = 0; i < eCount; i += 1) {
      let y = this.emberPositions[i * 3 + 1] + this.emberSpeeds[i] * dt;
      let x = this.emberPositions[i * 3] + Math.sin(this.elapsed * 2 + i) * 0.16 * dt;
      if (y > 4.6) {
        y = 0.35;
        x = (Math.random() - 0.5) * 4.2;
      }
      this.emberPositions[i * 3] = x;
      this.emberPositions[i * 3 + 1] = y;
    }
    (this.emberGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Hammer impact sparks
    let anySpark = false;
    for (let i = 0; i < this.sparkCount; i += 1) {
      if (this.sparkLife[i] <= 0) {
        this.sparkPositions[i * 3 + 1] = -20;
        continue;
      }
      anySpark = true;
      this.sparkLife[i] -= dt;
      this.sparkVel[i * 3 + 1] -= 9.8 * dt;
      this.sparkPositions[i * 3] += this.sparkVel[i * 3] * dt;
      this.sparkPositions[i * 3 + 1] += this.sparkVel[i * 3 + 1] * dt;
      this.sparkPositions[i * 3 + 2] += this.sparkVel[i * 3 + 2] * dt;
      if (this.sparkPositions[i * 3 + 1] < 1.68) {
        this.sparkPositions[i * 3 + 1] = 1.68;
        this.sparkVel[i * 3 + 1] = Math.abs(this.sparkVel[i * 3 + 1]) * 0.35;
        this.sparkVel[i * 3] *= 0.7;
        this.sparkVel[i * 3 + 2] *= 0.7;
      }
    }
    if (anySpark || this.flashIntensity > 0.05) {
      (this.sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  private updateSequence(dt: number): void {
    this.phaseTime += dt;
    const cfg = this.activeConfig;

    if (this.phase === 'idle') {
      this.itemHolder.position.y = THREE.MathUtils.damp(this.itemHolder.position.y, 2.08 + Math.sin(this.elapsed * 2.4) * 0.08, 6, dt);
      this.itemHolder.rotation.y += dt * 0.65;
      this.hammerPivot.rotation.z = THREE.MathUtils.damp(this.hammerPivot.rotation.z, -0.78 + Math.sin(this.elapsed * 1.4) * 0.04, 6, dt);
      (this.auraRing.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(this.elapsed * 3) * 0.08;
      (this.auraPillar.material as THREE.MeshBasicMaterial).opacity = 0;
      return;
    }

    if (this.phase === 'drop_in') {
      const p = Math.min(1, this.phaseTime / 0.5);
      const ease = 1 - Math.pow(1 - p, 3);
      if (cfg?.mode === 'synthesis') {
        const count = this.orbMeshes.filter((o) => o.visible).length;
        for (let i = 0; i < count; i += 1) {
          const angle = (i / Math.max(1, count)) * Math.PI * 2 + this.phaseTime * 5.2;
          const r = 1.6 * (1 - ease);
          this.orbMeshes[i].position.set(
            Math.cos(angle) * r,
            2.95 * (1 - ease) + 1.84 * ease + Math.sin(angle * 2) * 0.14 * (1 - ease),
            Math.sin(angle) * r,
          );
          this.orbMeshes[i].rotation.y += dt * 6;
        }
        this.itemHolder.scale.setScalar(THREE.MathUtils.damp(this.itemHolder.scale.x, 0.2 + 0.8 * ease, 8, dt));
      } else {
        this.itemHolder.position.y = 3.2 * (1 - ease) + 1.82 * ease;
      }
      if (p >= 1) {
        for (const orb of this.orbMeshes) orb.visible = false;
        this.itemHolder.scale.setScalar(1);
        this.itemHolder.position.y = 1.82;
        this.phase = 'hammer_1';
        this.phaseTime = 0;
        this.onPhaseChange?.('hammer_1');
      }
      return;
    }

    if (this.phase === 'hammer_1' || this.phase === 'hammer_2' || this.phase === 'hammer_3') {
      const idx = this.phase === 'hammer_1' ? 0 : this.phase === 'hammer_2' ? 1 : 2;
      const p = Math.min(1, this.phaseTime / 0.48);
      if (p < 0.52) {
        // Wind up
        const up = p / 0.52;
        this.hammerPivot.rotation.z = -0.78 - up * 0.58;
      } else if (p < 0.72) {
        // Slam down onto anvil face
        const down = (p - 0.52) / 0.2;
        this.hammerPivot.rotation.z = -1.36 + down * 1.38;
        if (down > 0.78 && !this.strikePlayed[idx]) {
          this.strikePlayed[idx] = true;
          this.shakeIntensity = idx === 2 ? 0.24 : 0.12;
          this.flashIntensity = idx === 2 ? 6.5 : 3.4;
          this.spawnSparks(idx === 2 ? 1.45 : 0.9);
          this.onImpact?.(idx);
          if (idx === 2 && cfg) {
            this.setPreviewItem(cfg.slot, cfg.resultRarity);
          }
        }
      } else {
        // Rebound
        const rec = (p - 0.72) / 0.28;
        this.hammerPivot.rotation.z = 0.02 - rec * 0.8;
      }
      this.itemHolder.position.y = 1.82;
      if (p >= 1) {
        if (idx === 0) {
          this.phase = 'hammer_2';
          this.phaseTime = 0;
          this.onPhaseChange?.('hammer_2');
        } else if (idx === 1) {
          this.phase = 'hammer_3';
          this.phaseTime = 0;
          this.onPhaseChange?.('hammer_3');
        } else {
          this.phase = 'reveal';
          this.phaseTime = 0;
          this.onPhaseChange?.('reveal');
          this.onComplete?.();
        }
      }
      return;
    }

    if (this.phase === 'reveal') {
      const glow = Math.min(1, this.phaseTime / 0.45);
      this.itemHolder.position.y = THREE.MathUtils.damp(this.itemHolder.position.y, 2.32 + Math.sin(this.elapsed * 3) * 0.08, 6, dt);
      this.itemHolder.rotation.y += dt * 1.65;
      this.hammerPivot.rotation.z = THREE.MathUtils.damp(this.hammerPivot.rotation.z, -0.82, 5, dt);
      (this.auraRing.material as THREE.MeshBasicMaterial).opacity = 0.65 * Math.max(0.4, 1 - this.phaseTime * 0.15);
      this.auraRing.scale.setScalar(1 + Math.sin(this.elapsed * 4) * 0.08 + glow * 0.35);
      (this.auraPillar.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.48 - this.phaseTime * 0.18);
    }
  }

  private scheduleNext(cb: () => void): void {
    if (!this.isSoftwareGl) {
      this.frameId = requestAnimationFrame(cb);
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    // Flickering warm forge hearth
    this.lavaLight.intensity = 4.6 + Math.sin(this.elapsed * 8.5) * 0.65 + Math.cos(this.elapsed * 13.1) * 0.35;
    (this.hearthLava.material as THREE.MeshStandardMaterial).emissiveIntensity =
      2.0 + Math.sin(this.elapsed * 6.2) * 0.35;

    this.flashIntensity = THREE.MathUtils.damp(this.flashIntensity, 0, 10, dt);
    this.flashLight.intensity = this.flashIntensity;

    this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 12, dt);
    const sx = (Math.random() - 0.5) * this.shakeIntensity;
    const sy = (Math.random() - 0.5) * this.shakeIntensity;
    _vec3.set(0.35 + sx, 3.05 + sy, 5.4);
    this.camera.position.lerp(_vec3, 0.45);
    this.camera.lookAt(0, 1.55, 0);

    // Subtle color warmth shift on anvil during final forge strike
    if (this.activeConfig && (this.phase === 'reveal' || this.phase === 'hammer_3')) {
      _color.set(RARITY_COLORS[this.activeConfig.resultRarity] ?? '#ff9944');
      this.flashLight.color.lerp(_color, 0.12);
    } else {
      this.flashLight.color.set('#fff1cc');
    }

    this.updateSequence(dt);
    this.updateParticles(dt);

    this.renderer.render(this.scene, this.camera);
    this.scheduleNext(this.tick);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      }
    });
    this.pmremRT.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

/** Synthesizes a metallic anvil clang using Web Audio API (zero external audio files). */
export function playAnvilClang(finalStrike = false): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs = finalStrike ? [520, 1180, 1980, 2760] : [460, 1040, 1740];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.94, now + (finalStrike ? 0.68 : 0.36));
      gain.gain.setValueAtTime((finalStrike ? 0.14 : 0.1) / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (finalStrike ? 0.72 : 0.4));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + (finalStrike ? 0.75 : 0.42));
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore audio context blocks safely.
  }
}
