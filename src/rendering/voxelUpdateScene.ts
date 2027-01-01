import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import type {HeroId} from '../core/types';
import {
  VOXEL_BIOMES,
  nextBiomeIndex,
  sampleBlockInfection,
  type InfectionWaveState,
  type VoxelBiomePalette,
} from '../ota/voxelBiomes';
import {buildHeroModel, type CharacterRig} from './models';
import {createProceduralTextures} from './textures';

export interface VoxelBiomeEvent {
  currentBiome: VoxelBiomePalette;
  targetBiome: VoxelBiomePalette | null;
  infecting: boolean;
  progress: number;
}

export interface VoxelSceneOptions {
  container: HTMLElement;
  partyIds: HeroId[];
  onBiomeEvent?: (evt: VoxelBiomeEvent) => void;
}

// Grid constants: 48x48 visible chunk plateau with stepped cliff edges and ~200 props
const GRID_SIZE = 48;
const HALF_GRID = GRID_SIZE / 2;
const BLOCK_SIZE = 1.0;
const BLOCK_HEIGHT = 2.6;
const WALK_RADIUS_X = 11.5;
const WALK_RADIUS_Z = 9.2;
const MAX_PARTICLES = 140;
const MAX_ENEMIES = 5;

// Pre-allocated math helpers (zero GC inside render loop)
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _colorB = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);
const _lookTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _fogTarget = new THREE.Color();
const _bgColor = new THREE.Color();

function hash2d(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Smoothly terraced Minecraft-style heightfield in integer block steps (0..3). */
function terrainStepHeight(gx: number, gz: number): number {
  const nx = gx - HALF_GRID + 0.5;
  const nz = gz - HALF_GRID + 0.5;
  const distFromCenter = Math.hypot(nx, nz);
  // Keep the main hero walking ring relatively gentle while raising scenic outer hills
  const ringFlatten = Math.min(1, Math.max(0, Math.abs(distFromCenter - 10.5) / 7.5));
  const wave =
    Math.sin(nx * 0.16) * Math.cos(nz * 0.15) * 1.6 +
    Math.sin((nx + nz) * 0.27) * 0.7 +
    Math.cos((nx - nz) * 0.19) * 0.6;
  const h = Math.round((wave * (0.45 + ringFlatten * 0.9) + 1.0) * 1.0);
  return Math.max(0, Math.min(3, h));
}

function groundYAtWorld(wx: number, wz: number): number {
  const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(wx + HALF_GRID)));
  const gz = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(wz + HALF_GRID)));
  return terrainStepHeight(gx, gz) * 0.55;
}

function createVoxelBlockTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(0, 0, size, size);

  // Subtle pixel-grain grid inspired by crisp voxel blocks
  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const rnd = hash2d(x * 0.31, y * 0.57);
      const shade = Math.floor(218 + (rnd - 0.5) * 34);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(x, y, cell, cell);
    }
  }
  // Soft bevel border so adjacent blocks remain readable
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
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

interface EnemyActor {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshStandardMaterial;
  armLeft: THREE.Object3D;
  armRight: THREE.Object3D;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  speed: number;
  hitFlash: number;
  attackCooldown: number;
  bobPhase: number;
  accentColor: number;
}

interface ParticleSlot {
  active: boolean;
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

interface PropRecord {
  gx: number;
  gz: number;
  wx: number;
  wz: number;
  baseY: number;
  trunkHeight: number;
  canopyScale: number;
  variant: 'tree' | 'crystal' | 'pillar';
}

function buildVoxelEnemy(accentHex: number, bodyHex: number): EnemyActor {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyHex,
    roughness: 0.78,
    metalness: 0.1,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x2a2434,
    roughness: 0.42,
    metalness: 0.45,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.1,
    roughness: 0.25,
    metalness: 0.1,
  });

  // Legs (grounded flush at y=0)
  const legGeo = new THREE.BoxGeometry(0.24, 0.42, 0.24);
  const legL = new THREE.Mesh(legGeo, trimMat);
  legL.position.set(-0.18, 0.21, 0);
  legL.castShadow = true;
  group.add(legL);

  const legR = new THREE.Mesh(legGeo, trimMat);
  legR.position.set(0.18, 0.21, 0);
  legR.castShadow = true;
  group.add(legR);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.68, 0.46), bodyMat);
  torso.position.set(0, 0.74, 0);
  torso.castShadow = true;
  group.add(torso);

  // Head + Horns
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 0.52), bodyMat);
  head.position.set(0, 1.32, 0);
  head.castShadow = true;
  group.add(head);

  const hornGeo = new THREE.BoxGeometry(0.12, 0.26, 0.12);
  const hornL = new THREE.Mesh(hornGeo, trimMat);
  hornL.position.set(-0.22, 1.66, 0);
  hornL.rotation.z = 0.22;
  group.add(hornL);
  const hornR = new THREE.Mesh(hornGeo, trimMat);
  hornR.position.set(0.22, 1.66, 0);
  hornR.rotation.z = -0.22;
  group.add(hornR);

  // Eyes
  const eyeGeo = new THREE.BoxGeometry(0.12, 0.09, 0.06);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.14, 1.36, 0.27);
  group.add(eyeL);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.14, 1.36, 0.27);
  group.add(eyeR);

  // Arms
  const armLeft = new THREE.Group();
  armLeft.position.set(-0.46, 0.96, 0);
  const armLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.56, 0.22), bodyMat);
  armLMesh.position.y = -0.2;
  armLMesh.castShadow = true;
  armLeft.add(armLMesh);
  group.add(armLeft);

  const armRight = new THREE.Group();
  armRight.position.set(0.46, 0.96, 0);
  const armRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.56, 0.22), bodyMat);
  armRMesh.position.y = -0.2;
  armRMesh.castShadow = true;
  armRight.add(armRMesh);
  const club = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.16), trimMat);
  club.position.set(0, -0.45, 0.26);
  club.rotation.x = Math.PI * 0.38;
  armRight.add(club);
  group.add(armRight);

  return {
    group,
    bodyMat,
    eyeMat,
    armLeft,
    armRight,
    x: 0,
    z: 0,
    hp: 3,
    maxHp: 3,
    speed: 2.3,
    hitFlash: 0,
    attackCooldown: 0,
    bobPhase: Math.random() * Math.PI * 2,
    accentColor: accentHex,
  };
}

export function mountVoxelUpdateScene({
  container,
  partyIds,
  onBiomeEvent,
}: VoxelSceneOptions): () => void {
  const isSoftwareGl = (() => {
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
  })();

  const width = Math.max(1, container.clientWidth || window.innerWidth);
  const height = Math.max(1, container.clientHeight || window.innerHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(width, height);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const initialBiome = VOXEL_BIOMES[0];
  _bgColor.setHex(initialBiome.skyColor);
  scene.background = _bgColor.clone();
  const fog = new THREE.FogExp2(initialBiome.fogColor, 0.022);
  scene.fog = fog;

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 160);
  camera.position.set(16, 13, 18);

  // Studio 3-point lighting with warm key vs cool hemisphere fill
  const hemi = new THREE.HemisphereLight(0xaecbff, 0x262033, 0.95);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffe7c2, 1.85);
  keyLight.position.set(22, 34, 18);
  keyLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 6;
    keyLight.shadow.camera.far = 90;
    keyLight.shadow.camera.left = -28;
    keyLight.shadow.camera.right = 28;
    keyLight.shadow.camera.top = 28;
    keyLight.shadow.camera.bottom = -28;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x90b6ff, 0.65);
  rimLight.position.set(-20, 14, -22);
  scene.add(rimLight);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const blockTex = createVoxelBlockTexture(maxAniso);
  const shadowTex = createRadialShadowTexture();
  const heroTextures = createProceduralTextures(maxAniso);

  // --- Instanced Voxel Chunk Terrain (48x48 plateau = 2,304 columns) ---
  const totalBlocks = GRID_SIZE * GRID_SIZE;
  const blockHeights = new Float32Array(totalBlocks);
  const blockShades = new Float32Array(totalBlocks);

  const terrainGeo = new THREE.BoxGeometry(BLOCK_SIZE, BLOCK_HEIGHT, BLOCK_SIZE);
  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: blockTex,
    roughness: 0.88,
    metalness: 0.04,
  });
  const terrainMesh = new THREE.InstancedMesh(terrainGeo, terrainMat, totalBlocks);
  terrainMesh.receiveShadow = !isSoftwareGl;
  terrainMesh.castShadow = false;
  terrainMesh.frustumCulled = false;

  const props: PropRecord[] = [];
  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const idx = gz * GRID_SIZE + gx;
      const step = terrainStepHeight(gx, gz);
      const baseY = step * 0.55;
      blockHeights[idx] = baseY;
      blockShades[idx] = hash2d(gx, gz);

      const wx = gx - HALF_GRID + 0.5;
      const wz = gz - HALF_GRID + 0.5;
      _pos.set(wx, baseY - BLOCK_HEIGHT * 0.5, wz);
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      terrainMesh.setMatrixAt(idx, _mat4);
      _color.setHex(blockShades[idx] > 0.5 ? initialBiome.topA : initialBiome.topB);
      terrainMesh.setColorAt(idx, _color);

      // Scatter props mostly outside the immediate hero walk loop so sightlines stay clean
      const dist = Math.hypot(wx, wz);
      const inOuterRing = dist > 14.5 || (dist < 6.4 && dist > 1.8);
      if (inOuterRing && hash2d(gx + 19, gz + 7) > 0.915 && props.length < 150) {
        const pick = hash2d(gx * 1.7, gz * 2.3);
        props.push({
          gx,
          gz,
          wx,
          wz,
          baseY,
          trunkHeight: 1.0 + Math.floor(pick * 3) * 0.45,
          canopyScale: 0.9 + pick * 0.55,
          variant: pick > 0.72 ? 'crystal' : pick > 0.35 ? 'tree' : 'pillar',
        });
      }
    }
  }
  terrainMesh.instanceMatrix.needsUpdate = true;
  if (terrainMesh.instanceColor) terrainMesh.instanceColor.needsUpdate = true;
  scene.add(terrainMesh);

  // Instanced prop trunks & canopies (keeps draw calls tiny!)
  const trunkGeo = new THREE.BoxGeometry(0.46, 1.0, 0.46);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: blockTex,
    roughness: 0.85,
    metalness: 0.05,
  });
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, props.length));
  trunkMesh.castShadow = !isSoftwareGl;
  trunkMesh.frustumCulled = false;

  const canopyGeo = new THREE.BoxGeometry(1.35, 1.1, 1.35);
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: blockTex,
    roughness: 0.65,
    metalness: 0.14,
  });
  const canopyMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, Math.max(1, props.length));
  canopyMesh.castShadow = !isSoftwareGl;
  canopyMesh.frustumCulled = false;

  props.forEach((p, i) => {
    _pos.set(p.wx, p.baseY + p.trunkHeight * 0.5, p.wz);
    _scale.set(p.variant === 'crystal' ? 0.65 : 1, p.trunkHeight, p.variant === 'crystal' ? 0.65 : 1);
    _mat4.compose(_pos, _quat, _scale);
    trunkMesh.setMatrixAt(i, _mat4);
    _color.setHex(initialBiome.propPrimary);
    trunkMesh.setColorAt(i, _color);

    _pos.set(p.wx, p.baseY + p.trunkHeight + p.canopyScale * 0.42, p.wz);
    const s = p.variant === 'pillar' ? 0.55 : p.variant === 'crystal' ? 0.72 * p.canopyScale : p.canopyScale;
    _scale.set(s, p.variant === 'crystal' ? s * 1.4 : s, s);
    _mat4.compose(_pos, _quat, _scale);
    canopyMesh.setMatrixAt(i, _mat4);
    _color.setHex(initialBiome.propSecondary);
    canopyMesh.setColorAt(i, _color);
  });
  trunkMesh.instanceMatrix.needsUpdate = true;
  if (trunkMesh.instanceColor) trunkMesh.instanceColor.needsUpdate = true;
  canopyMesh.instanceMatrix.needsUpdate = true;
  if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
  scene.add(trunkMesh);
  scene.add(canopyMesh);

  // --- Pooled Voxel Burst Particles ---
  const particleGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  const particleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.45,
    metalness: 0.1,
  });
  const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, MAX_PARTICLES);
  particleMesh.frustumCulled = false;
  const particles: ParticleSlot[] = Array.from({length: MAX_PARTICLES}, () => ({
    active: false,
    x: 0,
    y: -50,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    scale: 1,
    color: new THREE.Color(0xffffff),
  }));
  scene.add(particleMesh);

  const spawnBurst = (x: number, y: number, z: number, colorHex: number, count: number) => {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      const p = particles[i];
      if (p.active) continue;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.4;
      p.y = y + Math.random() * 0.5;
      p.z = z + (Math.random() - 0.5) * 0.4;
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.8;
      p.vx = Math.cos(angle) * spd;
      p.vy = 2.4 + Math.random() * 3.4;
      p.vz = Math.sin(angle) * spd;
      p.life = 0;
      p.maxLife = 0.48 + Math.random() * 0.36;
      p.scale = 0.65 + Math.random() * 0.7;
      p.color.setHex(colorHex);
      spawned += 1;
    }
  };

  // --- Walking Party Heroes (using real sculpted game heroes!) ---
  const activeIds: HeroId[] = (partyIds.length > 0 ? partyIds.slice(0, 3) : ['demirkan', 'alin', 'kael']);
  const heroActors = activeIds.map((heroId, idx) => {
    const rig: CharacterRig = buildHeroModel(heroId, shadowTex, heroTextures);
    rig.root.scale.setScalar(0.92);
    scene.add(rig.root);
    return {
      rig,
      offsetIndex: idx,
      x: 0,
      z: 0,
      attackAnim: 0,
      attackCooldown: 0.25 * idx,
    };
  });

  // --- Random Enemies ---
  const enemies: EnemyActor[] = [];
  let enemySpawnTimer = 1.1;

  // --- Infection Wave State ---
  let currentBiomeIdx = 0;
  let targetBiomeIdx = nextBiomeIndex(0);
  let waveHoldTimer = 2.6;
  const wave: InfectionWaveState = {
    originX: 0,
    originZ: 0,
    radius: 0,
    maxRadius: Math.hypot(GRID_SIZE, GRID_SIZE) * 0.92,
    seedOffset: 0,
    active: false,
  };

  const emitBiomeState = () => {
    if (!onBiomeEvent) return;
    onBiomeEvent({
      currentBiome: VOXEL_BIOMES[currentBiomeIdx],
      targetBiome: wave.active ? VOXEL_BIOMES[targetBiomeIdx] : null,
      infecting: wave.active,
      progress: wave.active ? Math.min(1, wave.radius / Math.max(1, wave.maxRadius)) : 0,
    });
  };
  emitBiomeState();

  const startNextInfection = () => {
    targetBiomeIdx = nextBiomeIndex(currentBiomeIdx);
    const angle = Math.random() * Math.PI * 2;
    const dist = 12 + Math.random() * 14;
    wave.originX = HALF_GRID + Math.cos(angle) * dist;
    wave.originZ = HALF_GRID + Math.sin(angle) * dist;
    wave.radius = -1;
    wave.seedOffset = Math.random() * 20;
    wave.active = true;
    emitBiomeState();
  };

  let walkAngle = 0;
  let clockPrev = performance.now();
  let disposed = false;
  let contextLost = false;
  let frameId = 0;
  let biomeEmitAcc = 0;

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  const updateWorldBlocks = () => {
    const oldB = VOXEL_BIOMES[currentBiomeIdx];
    const newB = VOXEL_BIOMES[targetBiomeIdx];
    let dirtyMatrix = false;

    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const idx = gz * GRID_SIZE + gx;
        const baseY = blockHeights[idx];
        const shade = blockShades[idx];
        const sample = sampleBlockInfection(gx, gz, wave, 2.2);

        const biome = sample.infected ? newB : oldB;
        _color.setHex(shade > 0.5 ? biome.topA : biome.topB);

        if (sample.frontier > 0.02) {
          _colorB.setHex(newB.frontierGlow);
          _color.lerp(_colorB, Math.min(0.85, sample.frontier * 0.9));
          const popY = baseY + sample.frontier * 0.42;
          _pos.set(gx - HALF_GRID + 0.5, popY - BLOCK_HEIGHT * 0.5, gz - HALF_GRID + 0.5);
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, _quat, _scale);
          terrainMesh.setMatrixAt(idx, _mat4);
          dirtyMatrix = true;
        } else if (wave.active) {
          _pos.set(gx - HALF_GRID + 0.5, baseY - BLOCK_HEIGHT * 0.5, gz - HALF_GRID + 0.5);
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, _quat, _scale);
          terrainMesh.setMatrixAt(idx, _mat4);
          dirtyMatrix = true;
        }
        terrainMesh.setColorAt(idx, _color);
      }
    }

    if (dirtyMatrix) terrainMesh.instanceMatrix.needsUpdate = true;
    if (terrainMesh.instanceColor) terrainMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      const sample = sampleBlockInfection(p.gx, p.gz, wave, 2.4);
      const biome = sample.infected ? newB : oldB;
      _color.setHex(biome.propPrimary);
      if (sample.frontier > 0.1) {
        _colorB.setHex(newB.frontierGlow);
        _color.lerp(_colorB, sample.frontier * 0.6);
      }
      trunkMesh.setColorAt(i, _color);

      _color.setHex(biome.propSecondary);
      if (sample.frontier > 0.1) {
        _colorB.setHex(newB.frontierGlow);
        _color.lerp(_colorB, sample.frontier * 0.8);
      }
      canopyMesh.setColorAt(i, _color);

      if (sample.frontier > 0.02 || wave.active) {
        const bounce = sample.frontier * 0.45;
        _pos.set(p.wx, p.baseY + bounce + p.trunkHeight * 0.5, p.wz);
        _scale.set(p.variant === 'crystal' ? 0.65 : 1, p.trunkHeight, p.variant === 'crystal' ? 0.65 : 1);
        _mat4.compose(_pos, _quat, _scale);
        trunkMesh.setMatrixAt(i, _mat4);

        _pos.set(p.wx, p.baseY + bounce + p.trunkHeight + p.canopyScale * 0.42, p.wz);
        const s = p.variant === 'pillar' ? 0.55 : p.variant === 'crystal' ? 0.72 * p.canopyScale : p.canopyScale;
        _scale.set(s, p.variant === 'crystal' ? s * 1.4 : s, s);
        _mat4.compose(_pos, _quat, _scale);
        canopyMesh.setMatrixAt(i, _mat4);
      }
    }
    if (dirtyMatrix) {
      trunkMesh.instanceMatrix.needsUpdate = true;
      canopyMesh.instanceMatrix.needsUpdate = true;
    }
    if (trunkMesh.instanceColor) trunkMesh.instanceColor.needsUpdate = true;
    if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
  };

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  const tick = () => {
    if (disposed) return;
    if (contextLost) {
      frameId = window.setTimeout(tick, 120);
      return;
    }

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - clockPrev) / 1000));
    clockPrev = now;
    const tSec = now * 0.001;

    // 1. Advance infection wave (strictly block-by-block!)
    if (wave.active) {
      wave.radius += dt * 7.8;
      updateWorldBlocks();
      const targetBiome = VOXEL_BIOMES[targetBiomeIdx];
      _fogTarget.setHex(targetBiome.fogColor);
      fog.color.lerp(_fogTarget, Math.min(1, dt * 1.1));
      if (scene.background instanceof THREE.Color) {
        scene.background.lerp(_fogTarget, Math.min(1, dt * 1.1));
      }
      biomeEmitAcc += dt;
      if (biomeEmitAcc > 0.2) {
        biomeEmitAcc = 0;
        emitBiomeState();
      }
      if (wave.radius >= wave.maxRadius + 3.5) {
        currentBiomeIdx = targetBiomeIdx;
        wave.active = false;
        waveHoldTimer = 3.2;
        updateWorldBlocks();
        emitBiomeState();
      }
    } else {
      waveHoldTimer -= dt;
      if (waveHoldTimer <= 0) {
        startNextInfection();
      }
    }

    // 2. Move party smoothly along scenic loop (slow slightly while fighting)
    const hasCloseEnemy = enemies.some((e) => {
      const lead = heroActors[0];
      return Math.hypot(e.x - lead.x, e.z - lead.z) < 4.0;
    });
    walkAngle += dt * (hasCloseEnemy ? 0.075 : 0.21);

    const leadX = Math.cos(walkAngle) * WALK_RADIUS_X;
    const leadZ = Math.sin(walkAngle) * WALK_RADIUS_Z;
    const dirX = -Math.sin(walkAngle) * WALK_RADIUS_X;
    const dirZ = Math.cos(walkAngle) * WALK_RADIUS_Z;
    const dirLen = Math.hypot(dirX, dirZ) || 1;
    const fwdX = dirX / dirLen;
    const fwdZ = dirZ / dirLen;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    heroActors.forEach((actor, idx) => {
      const sideOffset = idx === 0 ? 0 : idx === 1 ? -1.45 : 1.45;
      const backOffset = idx === 0 ? 0.4 : -1.25;
      actor.x = leadX + rightX * sideOffset + fwdX * backOffset;
      actor.z = leadZ + rightZ * sideOffset + fwdZ * backOffset;
      const gy = groundYAtWorld(actor.x, actor.z);

      actor.attackCooldown = Math.max(0, actor.attackCooldown - dt);
      actor.attackAnim = Math.max(0, actor.attackAnim - dt * 3.4);

      // Check closest enemy to swing at
      let targetEnemy: EnemyActor | null = null;
      let bestDist = 4.6;
      for (const e of enemies) {
        const d = Math.hypot(e.x - actor.x, e.z - actor.z);
        if (d < bestDist) {
          bestDist = d;
          targetEnemy = e;
        }
      }

      if (targetEnemy && actor.attackCooldown <= 0) {
        actor.attackCooldown = 0.85 + Math.random() * 0.45;
        actor.attackAnim = 1;
        targetEnemy.hp -= 1;
        targetEnemy.hitFlash = 0.22;
        const ex = targetEnemy.x;
        const ez = targetEnemy.z;
        const knockX = ex - actor.x;
        const knockZ = ez - actor.z;
        const kLen = Math.hypot(knockX, knockZ) || 1;
        targetEnemy.x += (knockX / kLen) * 0.55;
        targetEnemy.z += (knockZ / kLen) * 0.55;
        spawnBurst(
          ex,
          groundYAtWorld(ex, ez) + 0.9,
          ez,
          VOXEL_BIOMES[currentBiomeIdx].particleColor,
          targetEnemy.hp <= 0 ? 18 : 7,
        );
      }

      const walkBob = Math.abs(Math.sin(tSec * (hasCloseEnemy ? 4.2 : 7.5) + idx * 1.4)) * 0.14;
      const lunge = actor.attackAnim * 0.28;
      actor.rig.root.position.set(actor.x, gy + walkBob + lunge * 0.25, actor.z);

      // buildSculptedHero models face local -Z (matching dungeonScene.ts), so negate dx/dz.
      const desiredYaw = targetEnemy
        ? Math.atan2(-(targetEnemy.x - actor.x), -(targetEnemy.z - actor.z))
        : Math.atan2(-fwdX, -fwdZ);
      let yawDiff = desiredYaw - actor.rig.root.rotation.y;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      actor.rig.root.rotation.y += yawDiff * Math.min(1, dt * 10);

      const stride = Math.sin(tSec * (hasCloseEnemy ? 5.2 : 8.5) + idx * 1.4);
      actor.rig.body.rotation.x = -actor.attackAnim * 0.22;
      if (actor.rig.armRPivot) {
        actor.rig.armRPivot.rotation.x = actor.attackAnim * 1.35 + stride * 0.32;
      }
      if (actor.rig.armLPivot) {
        actor.rig.armLPivot.rotation.x = -stride * 0.28;
      }
      if (actor.rig.legLPivot) {
        actor.rig.legLPivot.rotation.x = stride * 0.45;
      }
      if (actor.rig.legRPivot) {
        actor.rig.legRPivot.rotation.x = -stride * 0.45;
      }
      actor.rig.weaponPivot.rotation.x = actor.attackAnim * 0.9;
    });

    // 3. Spawn & update random voxel enemies
    enemySpawnTimer -= dt;
    if (enemySpawnTimer <= 0 && enemies.length < MAX_ENEMIES) {
      enemySpawnTimer = 1.6 + Math.random() * 1.4;
      const biome = VOXEL_BIOMES[currentBiomeIdx];
      const enemy = buildVoxelEnemy(biome.frontierGlow, biome.sideColor);
      const aheadAngle = walkAngle + 0.45 + (Math.random() - 0.5) * 0.7;
      const radSpread = 3.2 + Math.random() * 4.5;
      enemy.x = Math.max(-HALF_GRID + 4, Math.min(HALF_GRID - 4, Math.cos(aheadAngle) * (WALK_RADIUS_X + radSpread * 0.35)));
      enemy.z = Math.max(-HALF_GRID + 4, Math.min(HALF_GRID - 4, Math.sin(aheadAngle) * (WALK_RADIUS_Z + radSpread * 0.35)));
      enemy.maxHp = 2 + Math.floor(Math.random() * 2);
      enemy.hp = enemy.maxHp;
      enemy.speed = 1.7 + Math.random() * 0.9;
      scene.add(enemy.group);
      enemies.push(enemy);
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.hp <= 0) {
        scene.remove(e.group);
        e.bodyMat.dispose();
        e.eyeMat.dispose();
        enemies.splice(i, 1);
        continue;
      }

      const targetHero = heroActors[i % heroActors.length];
      const dx = targetHero.x - e.x;
      const dz = targetHero.z - e.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (dist > 1.85) {
        e.x += (dx / dist) * e.speed * dt;
        e.z += (dz / dist) * e.speed * dt;
      }

      const gy = groundYAtWorld(e.x, e.z);
      const bob = Math.abs(Math.sin(tSec * 5.8 + e.bobPhase)) * 0.1;
      e.group.position.set(e.x, gy + bob, e.z);
      e.group.rotation.y = Math.atan2(dx, dz);
      e.armLeft.rotation.x = Math.sin(tSec * 5.5 + e.bobPhase) * 0.38;
      e.armRight.rotation.x = -Math.sin(tSec * 5.5 + e.bobPhase) * 0.42;

      if (e.hitFlash > 0) {
        e.hitFlash = Math.max(0, e.hitFlash - dt);
        e.bodyMat.emissive.setHex(0xffffff);
        e.bodyMat.emissiveIntensity = e.hitFlash * 3.8;
      } else {
        e.bodyMat.emissiveIntensity = 0;
      }
    }

    // 4. Update pooled burst particles
    let anyParticle = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) {
        _pos.set(0, -100, 0);
        _scale.set(0.001, 0.001, 0.001);
        _mat4.compose(_pos, _quat, _scale);
        particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      anyParticle = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.vy -= 11.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const ratio = 1 - p.life / p.maxLife;
      const sc = p.scale * ratio;
      _pos.set(p.x, p.y, p.z);
      _scale.set(sc, sc, sc);
      _quat.setFromAxisAngle(_up, p.life * 6.0);
      _mat4.compose(_pos, _quat, _scale);
      particleMesh.setMatrixAt(i, _mat4);
      particleMesh.setColorAt(i, p.color);
    }
    _quat.identity();
    if (anyParticle || true) {
      particleMesh.instanceMatrix.needsUpdate = true;
      if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
    }

    // 5. Smooth damped isometric chase camera showing the giant chunk horizon + party
    const camAngle = walkAngle + 0.85;
    _camDesired.set(
      leadX + Math.cos(camAngle) * 14.5,
      groundYAtWorld(leadX, leadZ) + 10.2,
      leadZ + Math.sin(camAngle) * 14.5,
    );
    _camLook.set(leadX + fwdX * 1.8, groundYAtWorld(leadX, leadZ) + 1.1, leadZ + fwdZ * 1.8);

    camera.position.x = THREE.MathUtils.damp(camera.position.x, _camDesired.x, 2.2, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, _camDesired.y, 2.2, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, _camDesired.z, 2.2, dt);
    _lookTarget.lerp(_camLook, Math.min(1, dt * 3.0));
    camera.lookAt(_lookTarget);

    renderer.render(scene, camera);

    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);
  };

  const onResize = () => {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
  };
  const onContextRestored = () => {
    contextLost = false;
  };

  window.addEventListener('resize', onResize);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  tick();

  return () => {
    disposed = true;
    cancelAnimationFrame(frameId);
    window.clearTimeout(frameId);
    window.removeEventListener('resize', onResize);
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
    renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

    enemies.forEach((e) => {
      e.bodyMat.dispose();
      e.eyeMat.dispose();
    });
    terrainGeo.dispose();
    terrainMat.dispose();
    trunkGeo.dispose();
    trunkMat.dispose();
    canopyGeo.dispose();
    canopyMat.dispose();
    particleGeo.dispose();
    particleMat.dispose();
    blockTex.dispose();
    shadowTex.dispose();
    envTex.dispose();
    renderer.dispose();
  };
}
