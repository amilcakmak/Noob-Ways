import * as THREE from 'three';
import type {PvPBiomeId} from '../core/types';
import type {ProceduralTexturePack} from './textures';

export interface BiomePortalRig {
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
}

export interface BiomeLightingPreset {
  bg: number;
  fog: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  keyPos: [number, number, number];
  rimColor: number;
  rimIntensity: number;
  bounceColor: number;
  bounceIntensity: number;
}

export interface BiomeHandle {
  id: PvPBiomeId;
  group: THREE.Group;
  lighting: BiomeLightingPreset;
  portalRig: BiomePortalRig;
  update: (dt: number, elapsed: number, portalPower: number) => void;
  dispose: () => void;
}

function makeRng(seedStart: number) {
  let seed = seedStart >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function createGroundTexture(kind: PvPBiomeId): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = makeRng(kind === 'meadow' ? 101 : kind === 'forest' ? 202 : kind === 'crystal' ? 303 : kind === 'lava' ? 404 : 505);

  if (kind === 'meadow') {
    ctx.fillStyle = '#3b6d34';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(92, 160, 62, 0.35)' : 'rgba(38, 78, 34, 0.42)';
      ctx.beginPath();
      ctx.ellipse(rand() * size, rand() * size, 8 + rand() * 34, 6 + rand() * 20, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Subtle sunlit petal speckles
    const petals = ['#f9a8d4', '#fde047', '#f0abfc', '#bae6fd', '#ffffff'];
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = petals[Math.floor(rand() * petals.length)];
      ctx.globalAlpha = 0.32;
      ctx.beginPath();
      ctx.arc(rand() * size, rand() * size, 1.5 + rand() * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (kind === 'forest') {
    ctx.fillStyle = '#243528';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 360; i++) {
      ctx.fillStyle = rand() > 0.4 ? 'rgba(46, 86, 52, 0.36)' : 'rgba(24, 28, 22, 0.5)';
      ctx.beginPath();
      ctx.ellipse(rand() * size, rand() * size, 10 + rand() * 38, 8 + rand() * 24, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Mossy stone cracks & bioluminescent flecks
    ctx.strokeStyle = 'rgba(18, 24, 18, 0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      ctx.beginPath();
      ctx.moveTo(rand() * size, rand() * size);
      ctx.lineTo(rand() * size, rand() * size);
      ctx.stroke();
    }
  } else if (kind === 'crystal') {
    ctx.fillStyle = '#18102c';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(92, 54, 168, 0.22)' : 'rgba(30, 88, 160, 0.2)';
      ctx.beginPath();
      ctx.ellipse(rand() * size, rand() * size, 12 + rand() * 44, 8 + rand() * 28, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Faceted crystal vein lines
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.38)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 28; i++) {
      ctx.beginPath();
      const x = rand() * size;
      const y = rand() * size;
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 140, y + (rand() - 0.5) * 140);
      ctx.stroke();
    }
  } else if (kind === 'lava') {
    ctx.fillStyle = '#1f181a';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(54, 34, 34, 0.45)' : 'rgba(14, 10, 12, 0.65)';
      ctx.beginPath();
      ctx.ellipse(rand() * size, rand() * size, 10 + rand() * 34, 8 + rand() * 22, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Glowing magma fissure cracks
    for (let i = 0; i < 20; i++) {
      ctx.strokeStyle = rand() > 0.4 ? 'rgba(249, 115, 22, 0.72)' : 'rgba(239, 68, 68, 0.55)';
      ctx.lineWidth = 2 + rand() * 2.5;
      ctx.beginPath();
      let x = rand() * size;
      let y = rand() * size;
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += (rand() - 0.5) * 70;
        y += (rand() - 0.5) * 70;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else {
    // Ancient Boss Temple marble floor
    ctx.fillStyle = '#1c1230';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.34)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      const p = (i * size) / 4;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(157, 92, 255, 0.08)' : 'rgba(212, 175, 55, 0.06)';
      ctx.beginPath();
      ctx.arc(rand() * size, rand() * size, 6 + rand() * 22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFlowingLavaTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = makeRng(808);

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, '#991b1b');
  grad.addColorStop(0.3, '#ea580c');
  grad.addColorStop(0.5, '#fde047');
  grad.addColorStop(0.7, '#ea580c');
  grad.addColorStop(1, '#7f1d1d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 140; i++) {
    ctx.fillStyle = rand() > 0.55 ? 'rgba(254, 240, 138, 0.5)' : 'rgba(69, 10, 10, 0.42)';
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, 8 + rand() * 22, 18 + rand() * 44, (rand() - 0.5) * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createArcaneSigilTexture(colorA: string, colorB: string): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  const radial = ctx.createRadialGradient(cx, cy, 12, cx, cy, 245);
  radial.addColorStop(0, `${colorA}55`);
  radial.addColorStop(0.55, `${colorB}22`);
  radial.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = colorA;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 210, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = colorB;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 182, 0, Math.PI * 2);
  ctx.stroke();

  // 8-point arcane star geometry
  for (let pass = 0; pass < 2; pass++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((pass * Math.PI) / 4);
    ctx.strokeStyle = pass === 0 ? colorA : colorB;
    ctx.lineWidth = 4;
    ctx.strokeRect(-124, -124, 248, 248);
    ctx.restore();
  }

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 196, cy + Math.sin(a) * 196, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const BIOME_LIGHTING: Record<PvPBiomeId, BiomeLightingPreset> = {
  meadow: {
    bg: 0x264438,
    fog: 0x2b5040,
    fogDensity: 0.022,
    hemiSky: 0xfff5d6,
    hemiGround: 0x2e5e2e,
    hemiIntensity: 1.05,
    keyColor: 0xffe6a8,
    keyIntensity: 2.55,
    keyPos: [6, 14, 9],
    rimColor: 0xa7f3d0,
    rimIntensity: 0.9,
    bounceColor: 0xd9f99d,
    bounceIntensity: 0.5,
  },
  forest: {
    bg: 0x102320,
    fog: 0x122a26,
    fogDensity: 0.03,
    hemiSky: 0x7dd3fc,
    hemiGround: 0x143322,
    hemiIntensity: 0.9,
    keyColor: 0xbae6fd,
    keyIntensity: 2.1,
    keyPos: [-5, 13, 8],
    rimColor: 0x34d399,
    rimIntensity: 1.15,
    bounceColor: 0x22d3ee,
    bounceIntensity: 0.55,
  },
  crystal: {
    bg: 0x110a26,
    fog: 0x160d34,
    fogDensity: 0.028,
    hemiSky: 0xc084fc,
    hemiGround: 0x1e1b4b,
    hemiIntensity: 0.92,
    keyColor: 0xe0e7ff,
    keyIntensity: 2.25,
    keyPos: [7, 13, 7],
    rimColor: 0x60a5fa,
    rimIntensity: 1.35,
    bounceColor: 0xa855f7,
    bounceIntensity: 0.72,
  },
  lava: {
    bg: 0x1d0b0a,
    fog: 0x2a0f0a,
    fogDensity: 0.027,
    hemiSky: 0xfb923c,
    hemiGround: 0x450a0a,
    hemiIntensity: 0.85,
    keyColor: 0xfdba74,
    keyIntensity: 2.35,
    keyPos: [5, 12, 8],
    rimColor: 0xef4444,
    rimIntensity: 1.4,
    bounceColor: 0xf97316,
    bounceIntensity: 0.95,
  },
  temple: {
    bg: 0x130824,
    fog: 0x1a0c30,
    fogDensity: 0.022,
    hemiSky: 0xe9d5ff,
    hemiGround: 0x2e1065,
    hemiIntensity: 0.92,
    keyColor: 0xfef08a,
    keyIntensity: 2.45,
    keyPos: [6, 15, 9],
    rimColor: 0xa855f7,
    rimIntensity: 1.5,
    bounceColor: 0xd4af37,
    bounceIntensity: 0.7,
  },
};

function buildBiomePortal(
  biome: PvPBiomeId,
  colorHex: string,
  accentHex: string,
  pillarMat: THREE.Material,
  goldMat: THREE.Material,
  isSoftwareGl: boolean,
  trackGeo: (g: THREE.BufferGeometry) => THREE.BufferGeometry,
  trackMat: <T extends THREE.Material>(m: T) => T,
): BiomePortalRig {
  const group = new THREE.Group();
  const z = -9.8;
  group.position.set(0, 0, z);

  const colGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.42, 4.1, 10));
  const leftCol = new THREE.Mesh(colGeo, pillarMat);
  leftCol.position.set(-1.68, 2.05, 0);
  leftCol.castShadow = true;
  group.add(leftCol);

  const rightCol = new THREE.Mesh(colGeo, pillarMat);
  rightCol.position.set(1.68, 2.05, 0);
  rightCol.castShadow = true;
  group.add(rightCol);

  const archGeo = trackGeo(new THREE.TorusGeometry(1.72, 0.22, 10, 28, Math.PI));
  const arch = new THREE.Mesh(archGeo, goldMat);
  arch.position.set(0, 2.55, 0);
  group.add(arch);

  const lintelGeo = trackGeo(new THREE.BoxGeometry(4.3, 0.42, 0.65));
  const lintel = new THREE.Mesh(lintelGeo, goldMat);
  lintel.position.set(0, 4.12, 0);
  group.add(lintel);

  // Biome-specific crown ornamentation on top of portal
  if (biome === 'meadow') {
    const petalMat = trackMat(new THREE.MeshStandardMaterial({color: 0xf9a8d4, roughness: 0.55, emissive: 0x831843, emissiveIntensity: 0.22}));
    const bulbGeo = trackGeo(new THREE.DodecahedronGeometry(0.24, 0));
    for (let i = -3; i <= 3; i++) {
      const f = new THREE.Mesh(bulbGeo, i % 2 === 0 ? petalMat : goldMat);
      f.position.set(i * 0.52, 4.2 + Math.cos(i * 0.55) * 0.28, 0.28);
      group.add(f);
    }
  } else if (biome === 'forest') {
    const runeMat = trackMat(new THREE.MeshBasicMaterial({color: 0x22d3ee}));
    const runeGeo = trackGeo(new THREE.OctahedronGeometry(0.26, 0));
    for (const sx of [-1.68, 1.68]) {
      const gem = new THREE.Mesh(runeGeo, runeMat);
      gem.position.set(sx, 2.3, 0.42);
      group.add(gem);
    }
  } else if (biome === 'crystal') {
    const spireGeo = trackGeo(new THREE.ConeGeometry(0.28, 1.25, 6));
    const cryMat = trackMat(new THREE.MeshPhysicalMaterial({color: 0xc084fc, emissive: 0x6b21a8, emissiveIntensity: 0.7, roughness: 0.14, metalness: 0.15, clearcoat: 1}));
    const topSpire = new THREE.Mesh(spireGeo, cryMat);
    topSpire.position.set(0, 4.95, 0);
    group.add(topSpire);
    for (const sx of [-1.2, 1.2]) {
      const sp = new THREE.Mesh(spireGeo, cryMat);
      sp.scale.setScalar(0.68);
      sp.position.set(sx, 4.55, 0);
      sp.rotation.z = sx > 0 ? -0.32 : 0.32;
      group.add(sp);
    }
  } else if (biome === 'lava') {
    const hornGeo = trackGeo(new THREE.ConeGeometry(0.22, 1.0, 5));
    const magmaMat = trackMat(new THREE.MeshBasicMaterial({color: 0xf97316}));
    for (const sx of [-1.8, 1.8]) {
      const h = new THREE.Mesh(hornGeo, magmaMat);
      h.position.set(sx, 4.55, 0);
      h.rotation.z = sx > 0 ? -0.45 : 0.45;
      group.add(h);
    }
  } else {
    const crownGeo = trackGeo(new THREE.OctahedronGeometry(0.45, 0));
    const crown = new THREE.Mesh(crownGeo, goldMat);
    crown.scale.set(1.2, 1.4, 0.6);
    crown.position.set(0, 4.95, 0);
    group.add(crown);
  }

  const vortexGeo = trackGeo(new THREE.PlaneGeometry(2.65, 3.85));
  const vortexMat = trackMat(new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  const vortex = new THREE.Mesh(vortexGeo, vortexMat);
  vortex.position.set(0, 1.92, 0.06);
  group.add(vortex);

  const outerGeo = trackGeo(new THREE.TorusGeometry(1.42, 0.085, 8, 28));
  const outerRingMat = trackMat(new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  }));
  const outerRing = new THREE.Mesh(outerGeo, outerRingMat);
  outerRing.position.set(0, 1.95, 0.14);
  group.add(outerRing);

  const innerGeo = trackGeo(new THREE.TorusGeometry(1.02, 0.06, 6, 20));
  const innerRingMat = trackMat(new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  }));
  const innerRing = new THREE.Mesh(innerGeo, innerRingMat);
  innerRing.position.set(0, 1.95, 0.2);
  group.add(innerRing);

  const guideGeo = trackGeo(new THREE.PlaneGeometry(2.8, 5.2));
  const guideMat = trackMat(new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  const guide = new THREE.Mesh(guideGeo, guideMat);
  guide.rotation.x = -Math.PI / 2;
  guide.position.set(0, 0.04, 2.75);
  group.add(guide);

  let portalLight: THREE.PointLight | null = null;
  if (!isSoftwareGl) {
    portalLight = new THREE.PointLight(colorHex, 0.8, 13, 1.8);
    portalLight.position.set(0, 2.1, 1.5);
    group.add(portalLight);
  }

  return {
    group,
    x: 0,
    z,
    vortexMat,
    outerRing,
    outerRingMat,
    innerRing,
    innerRingMat,
    guideMat,
    portalLight,
    colorHex,
    accentHex,
  };
}

/**
 * Builds one of the 5 genuinely distinct 3D PBR PvP adventure biomes.
 * Keeps combat center lane (|x| < 3.6, z in [-5.8, 5.2]) clear for unobstructed camera & Side View.
 */
export function buildPvPBiome(
  biome: PvPBiomeId,
  textures: ProceduralTexturePack,
  isSoftwareGl: boolean,
  portalColor: string,
  portalAccent: string,
): BiomeHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const extraTex: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    extraTex.push(t);
    return t;
  };

  const rand = makeRng(biome === 'meadow' ? 11 : biome === 'forest' ? 22 : biome === 'crystal' ? 33 : biome === 'lava' ? 44 : 55);
  const groundTex = trackTex(createGroundTexture(biome));

  const groundMat = trackMat(new THREE.MeshStandardMaterial({
    map: groundTex,
    normalMap: textures.stoneNormal,
    normalScale: new THREE.Vector2(biome === 'meadow' ? 0.25 : 0.65, biome === 'meadow' ? 0.25 : 0.65),
    roughnessMap: textures.stoneRoughness,
    roughness: biome === 'crystal' ? 0.34 : biome === 'temple' ? 0.42 : 0.85,
    metalness: biome === 'crystal' ? 0.32 : biome === 'temple' ? 0.28 : 0.06,
  }));

  const floorMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(22, 0.5, 28)), groundMat);
  floorMesh.position.set(0, -0.25, -1);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  const goldMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    normalMap: textures.metalNormal,
    roughnessMap: textures.metalRoughness,
    roughness: 0.25,
    metalness: 0.9,
  }));

  const pillarColor =
    biome === 'meadow' ? 0xd6d3c4
      : biome === 'forest' ? 0x3b4d3e
        : biome === 'crystal' ? 0x2a1f4d
          : biome === 'lava' ? 0x261d1c
            : 0x352256;
  const pillarMat = trackMat(new THREE.MeshStandardMaterial({
    color: pillarColor,
    normalMap: textures.stoneNormal,
    roughnessMap: textures.stoneRoughness,
    roughness: 0.68,
    metalness: biome === 'temple' ? 0.22 : 0.1,
  }));

  const updaters: Array<(dt: number, elapsed: number, portalPower: number) => void> = [];

  // Shared ambient motes / butterflies / embers / spores
  const moteCount = biome === 'meadow' ? 56 : biome === 'crystal' ? 68 : biome === 'lava' ? 64 : 48;
  const motePos = new Float32Array(moteCount * 3);
  const moteSeed = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (rand() - 0.5) * 14;
    motePos[i * 3 + 1] = 0.4 + rand() * 4.8;
    motePos[i * 3 + 2] = -9.5 + rand() * 14.5;
    moteSeed[i] = rand() * Math.PI * 2;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteColor =
    biome === 'meadow' ? 0xfde047
      : biome === 'forest' ? 0x5eead4
        : biome === 'crystal' ? 0xe879f9
          : biome === 'lava' ? 0xfb923c
            : 0xfacc15;
  const moteMat = trackMat(new THREE.PointsMaterial({
    color: moteColor,
    size: biome === 'lava' ? 0.14 : 0.12,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  updaters.push((dt, elapsed) => {
    const arr = moteGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < moteCount; i++) {
      const idx = i * 3;
      const ph = moteSeed[i];
      if (biome === 'lava') {
        arr[idx + 1] += dt * (0.9 + (ph % 0.6));
        arr[idx] += Math.sin(elapsed * 2 + ph) * dt * 0.25;
        if (arr[idx + 1] > 6.2) arr[idx + 1] = 0.2;
      } else {
        arr[idx + 1] += Math.sin(elapsed * 1.4 + ph) * dt * 0.22;
        arr[idx] += Math.cos(elapsed * 0.9 + ph) * dt * 0.18;
      }
    }
    moteGeo.attributes.position.needsUpdate = true;
  });

  // Volumetric shaft helper
  const addShaft = (x: number, z: number, rotZ: number, color: number, opacity: number, scaleX = 1) => {
    const sMat = trackMat(new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const sMesh = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.1, 11.2, 14, 1, true)), sMat);
    sMesh.position.set(x, 5.0, z);
    sMesh.rotation.z = rotZ;
    sMesh.scale.set(scaleX, 1, scaleX * 0.65);
    group.add(sMesh);
  };

  const dummy = new THREE.Object3D();

  // ---- BIOME-SPECIFIC 3D ARCHITECTURE & PROPS ----
  if (biome === 'meadow') {
    // Tall swaying grass tufts (instanced)
    const grassCount = 96;
    const grassGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.72, 4));
    grassGeo.translate(0, 0.36, 0);
    const grassMat = trackMat(new THREE.MeshStandardMaterial({color: 0x4ca647, roughness: 0.82}));
    const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
    const grassData: Array<{x: number; z: number; s: number; p: number}> = [];
    for (let i = 0; i < grassCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side < 0 ? -3.8 - rand() * 5.2 : -9.0 + rand() * 18.0;
      const z = side < 0 ? -10.5 + rand() * 16.5 : -6.4 - rand() * 5.8;
      const s = 0.7 + rand() * 0.8;
      grassData.push({x, z, s, p: rand() * Math.PI * 2});
      dummy.position.set(x, 0, z);
      dummy.scale.setScalar(s);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.updateMatrix();
      grassInst.setMatrixAt(i, dummy.matrix);
    }
    group.add(grassInst);

    // Colorful meadow wildflowers (instanced)
    const flowerCount = 68;
    const flowerGeo = trackGeo(new THREE.DodecahedronGeometry(0.16, 0));
    const flowerMat = trackMat(new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.55, emissive: 0x3f2c40, emissiveIntensity: 0.16}));
    const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
    const flowerColors = [0xf472b6, 0xfde047, 0xc084fc, 0x38bdf8, 0xfb7185, 0xfef9c3];
    const tmpCol = new THREE.Color();
    for (let i = 0; i < flowerCount; i++) {
      const side = i % 3 === 0 ? 1 : -1;
      const x = side < 0 ? -3.9 - rand() * 4.8 : -7.5 + rand() * 15;
      const z = side < 0 ? -10 + rand() * 15 : -6.2 - rand() * 5.2;
      dummy.position.set(x, 0.36 + rand() * 0.25, z);
      dummy.scale.setScalar(0.65 + rand() * 0.75);
      dummy.rotation.set(rand(), rand(), rand());
      dummy.updateMatrix();
      flowerInst.setMatrixAt(i, dummy.matrix);
      tmpCol.setHex(flowerColors[i % flowerColors.length]);
      flowerInst.setColorAt(i, tmpCol);
    }
    if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
    group.add(flowerInst);

    // Sunlit meadow trees along far left & back horizon (never blocking camera)
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({color: 0x5c3a21, roughness: 0.92}));
    const leafMatA = trackMat(new THREE.MeshStandardMaterial({color: 0x3f8f3f, roughness: 0.78}));
    const leafMatB = trackMat(new THREE.MeshStandardMaterial({color: 0x67b84e, roughness: 0.72}));
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.48, 3.8, 8));
    const canopyGeo = trackGeo(new THREE.IcosahedronGeometry(1.65, 1));
    const treeCoords: [number, number, number][] = [
      [-6.2, -4.5, 1.15],
      [-6.8, 1.6, 1.0],
      [-5.6, -9.2, 1.3],
      [5.4, -9.5, 1.25],
      [-2.8, -12.4, 1.35],
      [3.1, -12.6, 1.2],
    ];
    for (let i = 0; i < treeCoords.length; i++) {
      const [tx, tz, ts] = treeCoords[i];
      const tg = new THREE.Group();
      tg.position.set(tx, 0, tz);
      tg.scale.setScalar(ts);
      const tr = new THREE.Mesh(trunkGeo, trunkMat);
      tr.position.y = 1.9;
      tr.castShadow = true;
      tg.add(tr);
      const c1 = new THREE.Mesh(canopyGeo, i % 2 === 0 ? leafMatA : leafMatB);
      c1.position.set(0, 4.3, 0);
      c1.scale.set(1.15, 0.85, 1.15);
      tg.add(c1);
      const c2 = new THREE.Mesh(canopyGeo, leafMatB);
      c2.position.set(0.7, 3.8, 0.4);
      c2.scale.setScalar(0.72);
      tg.add(c2);
      group.add(tg);
    }

    // Small meadow fluttering butterflies
    const bfGroup = new THREE.Group();
    const wingGeo = trackGeo(new THREE.PlaneGeometry(0.26, 0.16));
    const bfColors = [0x60a5fa, 0xfde047, 0xf472b6];
    const bfs: Array<{root: THREE.Group; l: THREE.Mesh; r: THREE.Mesh; phase: number; bx: number; by: number; bz: number}> = [];
    for (let i = 0; i < 6; i++) {
      const r = new THREE.Group();
      const bm = trackMat(new THREE.MeshBasicMaterial({color: bfColors[i % bfColors.length], side: THREE.DoubleSide}));
      const l = new THREE.Mesh(wingGeo, bm);
      l.position.x = -0.13;
      const ri = new THREE.Mesh(wingGeo, bm);
      ri.position.x = 0.13;
      r.add(l, ri);
      const bx = -4.2 + (i % 3) * 3.8;
      const by = 1.4 + (i % 2) * 0.9;
      const bz = -7.2 + Math.floor(i / 3) * 5.2;
      r.position.set(bx, by, bz);
      bfGroup.add(r);
      bfs.push({root: r, l, r: ri, phase: i * 1.3, bx, by, bz});
    }
    group.add(bfGroup);

    addShaft(-2.2, -3.5, -0.28, 0xfef08a, 0.08, 1.1);
    addShaft(1.8, -7.8, 0.22, 0xfde68a, 0.07, 1.25);

    updaters.push((_dt, elapsed) => {
      for (let i = 0; i < grassCount; i++) {
        const g = grassData[i];
        dummy.position.set(g.x, 0, g.z);
        dummy.scale.setScalar(g.s);
        dummy.rotation.set(Math.sin(elapsed * 2.1 + g.p) * 0.16, g.p, Math.cos(elapsed * 1.6 + g.p) * 0.12);
        dummy.updateMatrix();
        grassInst.setMatrixAt(i, dummy.matrix);
      }
      grassInst.instanceMatrix.needsUpdate = true;
      for (const b of bfs) {
        const flap = Math.sin(elapsed * 14 + b.phase) * 0.85;
        b.l.rotation.y = flap;
        b.r.rotation.y = -flap;
        b.root.position.set(
          b.bx + Math.sin(elapsed * 0.9 + b.phase) * 0.9,
          b.by + Math.cos(elapsed * 1.4 + b.phase) * 0.35,
          b.bz + Math.sin(elapsed * 0.7 + b.phase * 1.3) * 0.8,
        );
      }
    });
  } else if (biome === 'forest') {
    const barkMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0x2f241d,
      normalMap: textures.stoneNormal,
      roughness: 0.94,
    }));
    const mossMat = trackMat(new THREE.MeshStandardMaterial({color: 0x2d5e3e, roughness: 0.88}));
    const runeMat = trackMat(new THREE.MeshBasicMaterial({color: 0x22d3ee, transparent: true, opacity: 0.85}));
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.92, 9.5, 10));
    const runeRingGeo = trackGeo(new THREE.TorusGeometry(0.76, 0.045, 6, 20));
    const rootGeo = trackGeo(new THREE.ConeGeometry(0.32, 2.2, 6));

    const forestTrees: [number, number, number][] = [
      [-5.6, -5.8, 1.1],
      [-6.1, -0.4, 1.2],
      [-5.8, 4.1, 1.0],
      [-4.8, -10.2, 1.25],
      [4.9, -10.2, 1.2],
      [-2.2, -13.0, 1.3],
      [2.4, -12.8, 1.3],
    ];
    const runeRings: THREE.Mesh[] = [];
    for (const [tx, tz, ts] of forestTrees) {
      const tg = new THREE.Group();
      tg.position.set(tx, 0, tz);
      tg.scale.setScalar(ts);
      const tr = new THREE.Mesh(trunkGeo, barkMat);
      tr.position.y = 4.75;
      tr.castShadow = true;
      tg.add(tr);
      const rr = new THREE.Mesh(runeRingGeo, runeMat);
      rr.rotation.x = Math.PI / 2;
      rr.position.y = 1.9 + (Math.abs(tx) % 1.4);
      tg.add(rr);
      runeRings.push(rr);
      for (let r = 0; r < 3; r++) {
        const root = new THREE.Mesh(rootGeo, barkMat);
        root.position.set(Math.cos(r * 2.1) * 0.9, 0.35, Math.sin(r * 2.1) * 0.9);
        root.rotation.z = Math.cos(r * 2.1) * 0.9;
        root.rotation.x = Math.sin(r * 2.1) * 0.9;
        tg.add(root);
      }
      group.add(tg);
    }

    // Mossy boulders & glowing mushrooms
    const rockGeo = trackGeo(new THREE.DodecahedronGeometry(0.65, 1));
    for (let i = 0; i < 12; i++) {
      const side = i < 8 ? -1 : 1;
      const m = new THREE.Mesh(rockGeo, i % 2 === 0 ? mossMat : pillarMat);
      m.position.set(side < 0 ? -4.1 - rand() * 3.5 : -6.2 + rand() * 12.4, 0.3, side < 0 ? -9 + rand() * 14 : -7.2 - rand() * 4.5);
      m.scale.set(0.8 + rand() * 0.9, 0.5 + rand() * 0.45, 0.8 + rand() * 0.8);
      group.add(m);
    }

    const capGeo = trackGeo(new THREE.SphereGeometry(0.24, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55));
    const capMat = trackMat(new THREE.MeshBasicMaterial({color: 0x34d399}));
    for (let i = 0; i < 14; i++) {
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(-4.0 - rand() * 2.6, 0.24, -8.5 + rand() * 13);
      cap.scale.setScalar(0.65 + rand() * 0.7);
      group.add(cap);
    }

    addShaft(-1.8, -4.2, -0.22, 0x5eead4, 0.085, 1.05);
    addShaft(1.4, -8.2, 0.18, 0x38bdf8, 0.075, 1.25);

    updaters.push((_dt, elapsed) => {
      runeMat.opacity = 0.62 + Math.sin(elapsed * 2.8) * 0.26;
      for (let i = 0; i < runeRings.length; i++) {
        runeRings[i].rotation.z = elapsed * (0.4 + (i % 2) * 0.2);
      }
    });
  } else if (biome === 'crystal') {
    const cryPurple = trackMat(new THREE.MeshPhysicalMaterial({
      color: 0xc084fc,
      emissive: 0x6b21a8,
      emissiveIntensity: 0.72,
      roughness: 0.12,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    }));
    const cryBlue = trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x60a5fa,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.68,
      roughness: 0.12,
      metalness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    }));
    const cryGold = trackMat(new THREE.MeshPhysicalMaterial({
      color: 0xfde047,
      emissive: 0xb45309,
      emissiveIntensity: 0.55,
      roughness: 0.15,
      metalness: 0.35,
      clearcoat: 0.9,
    }));
    const rockMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0x1b1530,
      normalMap: textures.stoneNormal,
      roughness: 0.82,
    }));

    // Faceted cavern wall on left & rear
    const wallGeo = trackGeo(new THREE.BoxGeometry(1.4, 8.5, 26));
    const backWallGeo = trackGeo(new THREE.BoxGeometry(22, 9.2, 1.4));
    const leftWall = new THREE.Mesh(wallGeo, rockMat);
    leftWall.position.set(-7.6, 4.2, -1);
    group.add(leftWall);
    const backWall = new THREE.Mesh(backWallGeo, rockMat);
    backWall.position.set(0, 4.5, -12.6);
    group.add(backWall);

    // Towering crystal spires & clusters
    const spireGeo = trackGeo(new THREE.ConeGeometry(0.45, 2.8, 6));
    const clusters: Array<[number, number, number, number]> = [
      [-5.2, -5.8, 1.5, 0],
      [-5.8, -0.5, 1.7, 1],
      [-5.0, 3.6, 1.25, 2],
      [-4.6, -9.8, 1.8, 1],
      [4.7, -9.8, 1.75, 0],
      [-2.4, -11.4, 2.0, 0],
      [2.6, -11.2, 1.9, 2],
    ];
    for (const [cx, cz, cs, matIdx] of clusters) {
      const mat = matIdx === 0 ? cryPurple : matIdx === 1 ? cryBlue : cryGold;
      const cg = new THREE.Group();
      cg.position.set(cx, 0, cz);
      for (let j = 0; j < 3; j++) {
        const sp = new THREE.Mesh(spireGeo, j === 2 ? cryGold : mat);
        sp.scale.set(cs * (0.55 + j * 0.16), cs * (1.15 - j * 0.24), cs * (0.55 + j * 0.16));
        sp.position.set((j - 1) * 0.55, cs * 0.9, (j % 2) * 0.35);
        sp.rotation.z = (j - 1) * 0.28;
        sp.rotation.x = (j === 1 ? -0.14 : 0.18);
        cg.add(sp);
      }
      group.add(cg);
    }

    // Floating hovering crystal shards
    const floatGeo = trackGeo(new THREE.OctahedronGeometry(0.32, 0));
    const floaters: Array<{mesh: THREE.Mesh; baseY: number; phase: number}> = [];
    for (let i = 0; i < 6; i++) {
      const fm = new THREE.Mesh(floatGeo, i % 3 === 0 ? cryPurple : i % 3 === 1 ? cryBlue : cryGold);
      const baseY = 3.2 + (i % 2) * 1.1;
      fm.position.set(-4.2 + i * 1.65, baseY, -7.2 - (i % 2) * 2.2);
      fm.scale.set(0.75, 1.65, 0.75);
      group.add(fm);
      floaters.push({mesh: fm, baseY, phase: i * 1.1});
    }

    addShaft(-2.0, -4.5, -0.2, 0xc084fc, 0.085, 1.1);
    addShaft(1.8, -8.5, 0.16, 0x60a5fa, 0.08, 1.2);

    updaters.push((_dt, elapsed) => {
      for (const f of floaters) {
        f.mesh.position.y = f.baseY + Math.sin(elapsed * 2.2 + f.phase) * 0.32;
        f.mesh.rotation.y = elapsed * 0.9 + f.phase;
      }
    });
  } else if (biome === 'lava') {
    const lavaTex = trackTex(createFlowingLavaTexture());
    const lavaMat = trackMat(new THREE.MeshBasicMaterial({map: lavaTex}));
    const basaltMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0x1e1616,
      normalMap: textures.stoneNormal,
      roughness: 0.88,
    }));

    // Flowing glowing magma rivers flanking the battleground
    const riverGeo = trackGeo(new THREE.PlaneGeometry(3.2, 26));
    const leftRiver = new THREE.Mesh(riverGeo, lavaMat);
    leftRiver.rotation.x = -Math.PI / 2;
    leftRiver.position.set(-5.8, 0.03, -1);
    group.add(leftRiver);

    const rightRiver = new THREE.Mesh(riverGeo, lavaMat);
    rightRiver.rotation.x = -Math.PI / 2;
    rightRiver.position.set(5.8, 0.03, -1);
    group.add(rightRiver);

    // Basalt volcanic spires & crumbling ancient ruins
    const spireGeo = trackGeo(new THREE.ConeGeometry(1.15, 5.2, 5));
    const spires: [number, number, number][] = [
      [-8.2, -5.5, 1.3],
      [-8.0, 2.2, 1.1],
      [-7.2, -10.5, 1.5],
      [7.4, -10.8, 1.4],
      [-3.5, -12.6, 1.2],
      [3.8, -12.2, 1.35],
    ];
    for (const [sx, sz, ss] of spires) {
      const sp = new THREE.Mesh(spireGeo, basaltMat);
      sp.position.set(sx, 2.3 * ss, sz);
      sp.scale.setScalar(ss);
      sp.rotation.z = (sx > 0 ? -0.14 : 0.14);
      group.add(sp);
    }

    // Broken stone pillars along the lava bank
    const brkGeo = trackGeo(new THREE.BoxGeometry(0.95, 2.6, 0.95));
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Mesh(brkGeo, basaltMat);
      p.position.set(-4.1, 1.1 + (i % 2) * 0.6, -8.5 + i * 4.2);
      p.rotation.z = (i % 2 === 0 ? 0.08 : -0.12);
      group.add(p);
    }

    addShaft(-1.5, -4.5, -0.15, 0xf97316, 0.075, 1.2);
    addShaft(1.2, -8.0, 0.12, 0xef4444, 0.07, 1.3);

    updaters.push((dt) => {
      lavaTex.offset.y -= dt * 0.16;
    });
  } else {
    // Stage 5: Ancient Boss Temple (colossal columns, statues, purple-gold floor sigil)
    const sigilTex = trackTex(createArcaneSigilTexture('#d4af37', '#a855f7'));
    const sigilMat = trackMat(new THREE.MeshBasicMaterial({
      map: sigilTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    const sigil = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.6, 9.6)), sigilMat);
    sigil.rotation.x = -Math.PI / 2;
    sigil.position.set(0, 0.03, -0.8);
    group.add(sigil);

    // Towering temple columns (left + rear so Side View stays wide open!)
    const colGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.56, 7.2, 12));
    const capGeo = trackGeo(new THREE.BoxGeometry(1.45, 0.35, 1.45));
    const colPositions: [number, number][] = [
      [-5.4, -7.8], [-5.4, -2.6], [-5.4, 2.6],
      [5.4, -9.2],
      [-3.4, -11.4], [3.4, -11.4],
    ];
    for (const [cx, cz] of colPositions) {
      const col = new THREE.Mesh(colGeo, pillarMat);
      col.position.set(cx, 3.6, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      group.add(col);
      const base = new THREE.Mesh(capGeo, goldMat);
      base.position.set(cx, 0.18, cz);
      group.add(base);
      const top = new THREE.Mesh(capGeo, goldMat);
      top.position.set(cx, 7.1, cz);
      group.add(top);
    }

    // Guardian statues flanking the boss arena
    const statueGeo = trackGeo(new THREE.OctahedronGeometry(0.85, 0));
    const pedestalGeo = trackGeo(new THREE.BoxGeometry(1.4, 1.6, 1.4));
    const eyeMat = trackMat(new THREE.MeshBasicMaterial({color: 0xfde047}));
    for (const sx of [-4.2, 4.2]) {
      const ped = new THREE.Mesh(pedestalGeo, pillarMat);
      ped.position.set(sx, 0.8, -8.2);
      group.add(ped);
      const st = new THREE.Mesh(statueGeo, goldMat);
      st.scale.set(0.9, 1.75, 0.9);
      st.position.set(sx, 3.1, -8.2);
      group.add(st);
      const orb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 10, 10)), eyeMat);
      orb.position.set(sx, 4.9, -8.2);
      group.add(orb);
    }

    addShaft(0, -6.5, 0, 0xfacc15, 0.1, 1.45);
    addShaft(-2.4, -3.8, -0.25, 0xa855f7, 0.085, 1.15);
    addShaft(2.4, -3.8, 0.25, 0xa855f7, 0.085, 1.15);

    updaters.push((dt, elapsed) => {
      sigil.rotation.z += dt * 0.16;
      sigilMat.opacity = 0.72 + Math.sin(elapsed * 2.2) * 0.18;
    });
  }

  const portalRig = buildBiomePortal(
    biome,
    portalColor,
    portalAccent,
    pillarMat,
    goldMat,
    isSoftwareGl,
    trackGeo,
    trackMat,
  );
  group.add(portalRig.group);

  const update = (dt: number, elapsed: number, portalPower: number) => {
    for (const fn of updaters) fn(dt, elapsed, portalPower);

    const pulse = 0.88 + Math.sin(elapsed * (portalPower > 0.1 ? 7.5 : 2.3)) * 0.12;
    portalRig.vortexMat.opacity = (0.20 + portalPower * 0.72) * pulse;
    portalRig.outerRingMat.opacity = (0.22 + portalPower * 0.76) * pulse;
    portalRig.innerRingMat.opacity = (0.18 + portalPower * 0.76) * pulse;
    portalRig.guideMat.opacity = portalPower * 0.26 * pulse;
    portalRig.outerRing.rotation.z += dt * (0.45 + portalPower * 3.0);
    portalRig.innerRing.rotation.z -= dt * (0.7 + portalPower * 4.4);
    portalRig.outerRing.scale.setScalar(0.92 + portalPower * 0.18 + Math.sin(elapsed * 4.5) * 0.03 * portalPower);
    portalRig.innerRing.scale.setScalar(0.9 + portalPower * 0.22);
    if (portalRig.portalLight) {
      portalRig.portalLight.intensity = 0.8 + portalPower * 10.5 * pulse;
    }
  };

  const dispose = () => {
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    for (const t of extraTex) t.dispose();
  };

  return {
    id: biome,
    group,
    lighting: BIOME_LIGHTING[biome],
    portalRig,
    update,
    dispose,
  };
}
