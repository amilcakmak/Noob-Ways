import * as THREE from 'three';
import {HERO_DEFINITIONS} from '../config/heroes';
import type {HeroId} from '../core/types';
import {buildTwoSegmentCape, type TwoSegmentCapeResult} from './capePhysics';
import type {CharacterRig} from './models';
import type {ProceduralTexturePack} from './textures';

/**
 * Shared smooth-shaded geometries for sculpted anime-fantasy hero rigs.
 * Balanced segment counts (10-20) preserve crisp silhouettes while staying mobile-friendly.
 */
const GEO = {
  head: new THREE.SphereGeometry(0.235, 20, 16),
  jaw: new THREE.ConeGeometry(0.195, 0.21, 16),
  neck: new THREE.CylinderGeometry(0.082, 0.102, 0.18, 12),
  eye: new THREE.SphereGeometry(0.042, 14, 10),
  eyelid: new THREE.SphereGeometry(0.049, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
  catchlight: new THREE.SphereGeometry(0.013, 8, 6),
  catchlightSm: new THREE.SphereGeometry(0.008, 8, 6),
  nose: new THREE.ConeGeometry(0.023, 0.072, 8),
  brow: new THREE.BoxGeometry(0.095, 0.017, 0.022),
  hairCrown: new THREE.SphereGeometry(0.25, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.64),
  hairStrand: new THREE.ConeGeometry(0.078, 0.44, 8),
  ponytail: new THREE.ConeGeometry(0.10, 0.58, 10),
  torsoChest: new THREE.CylinderGeometry(0.285, 0.205, 0.44, 14),
  torsoWaist: new THREE.CylinderGeometry(0.205, 0.225, 0.24, 14),
  pelvis: new THREE.CylinderGeometry(0.22, 0.205, 0.18, 12),
  robeSkirt: new THREE.CylinderGeometry(0.22, 0.42, 0.72, 16, 1, true),
  pauldronDome: new THREE.SphereGeometry(0.195, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
  pauldronRim: new THREE.TorusGeometry(0.19, 0.022, 8, 18),
  upperArm: new THREE.CapsuleGeometry(0.074, 0.22, 6, 10),
  forearm: new THREE.CylinderGeometry(0.070, 0.058, 0.30, 10),
  gauntlet: new THREE.BoxGeometry(0.11, 0.12, 0.12),
  thigh: new THREE.CapsuleGeometry(0.092, 0.24, 6, 10),
  greave: new THREE.CylinderGeometry(0.092, 0.074, 0.34, 12),
  kneeCap: new THREE.SphereGeometry(0.082, 10, 8),
  boot: new THREE.BoxGeometry(0.148, 0.108, 0.285),
  belt: new THREE.TorusGeometry(0.225, 0.032, 8, 18),
  buckle: new THREE.BoxGeometry(0.105, 0.085, 0.04),
  strap: new THREE.BoxGeometry(0.052, 0.56, 0.026),
  tasset: new THREE.BoxGeometry(0.17, 0.28, 0.04),
  shieldBoss: new THREE.SphereGeometry(0.088, 10, 8),
  ring: new THREE.TorusGeometry(0.5, 0.055, 8, 22),
  halo: new THREE.TorusGeometry(0.29, 0.022, 8, 28),
  staffShaft: new THREE.CylinderGeometry(0.032, 0.036, 1.52, 10),
  crystal: new THREE.OctahedronGeometry(0.16, 0),
  bowArc: new THREE.TorusGeometry(0.46, 0.034, 8, 24, Math.PI * 1.15),
  witchBrim: new THREE.CylinderGeometry(0.52, 0.58, 0.045, 20),
  witchCone: new THREE.ConeGeometry(0.29, 0.56, 14),
  hood: new THREE.SphereGeometry(0.295, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.68),
  mask: new THREE.CylinderGeometry(0.205, 0.175, 0.18, 12),
  horn: new THREE.ConeGeometry(0.055, 0.34, 8),
  quiver: new THREE.CylinderGeometry(0.08, 0.065, 0.48, 10),
  auraPlane: new THREE.PlaneGeometry(1, 1),
  auraRing: new THREE.TorusGeometry(0.24, 0.026, 8, 20),
  ico: new THREE.IcosahedronGeometry(0.5, 0),
  plane: new THREE.PlaneGeometry(1, 1),
  cyl10: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  cone8: new THREE.ConeGeometry(0.5, 1, 8),
  box: new THREE.BoxGeometry(1, 1, 1),
};

function createBladeGeo(length: number, baseWidth: number, curve = 0): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-baseWidth * 0.5, 0);
  shape.lineTo(baseWidth * 0.5, 0);
  if (curve !== 0) {
    shape.quadraticCurveTo(baseWidth * 0.6 + curve, length * 0.52, curve * 0.85, length);
    shape.quadraticCurveTo(-baseWidth * 0.25 + curve * 0.65, length * 0.58, -baseWidth * 0.5, 0);
  } else {
    shape.lineTo(baseWidth * 0.36, length * 0.8);
    shape.lineTo(0, length);
    shape.lineTo(-baseWidth * 0.36, length * 0.8);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.013,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.016);
  geo.computeVertexNormals();
  return geo;
}

function createKiteShieldGeo(width: number, height: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.45, height * 0.48);
  shape.quadraticCurveTo(0, height * 0.56, width * 0.45, height * 0.48);
  shape.lineTo(width * 0.5, height * 0.06);
  shape.quadraticCurveTo(width * 0.36, -height * 0.3, 0, -height * 0.52);
  shape.quadraticCurveTo(-width * 0.36, -height * 0.3, -width * 0.5, height * 0.06);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.021);
  geo.computeVertexNormals();
  return geo;
}

function createScytheBladeGeo(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.32, 0.28, 0.68, 0.14);
  shape.quadraticCurveTo(0.84, -0.02, 0.72, -0.22);
  shape.quadraticCurveTo(0.56, 0.04, 0.18, 0.06);
  shape.lineTo(0, -0.08);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.009,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.012);
  geo.computeVertexNormals();
  return geo;
}

const GREATSWORD_GEO = createBladeGeo(1.18, 0.21);
const PALADIN_SWORD_GEO = createBladeGeo(1.12, 0.19);
const DAGGER_GEO = createBladeGeo(0.62, 0.11, 0.14);
const SCYTHE_GEO = createScytheBladeGeo();
const KITE_SHIELD_GEO = createKiteShieldGeo(0.52, 0.84);
const TOWER_SHIELD_GEO = createKiteShieldGeo(0.66, 0.98);

function add(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number],
  scale?: [number, number, number],
  rot?: [number, number, number],
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function makeShieldBubble(radius = 0.96): THREE.Mesh {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x60a5fa,
    transparent: true,
    opacity: 0.22,
    roughness: 0.12,
    metalness: 0.08,
    clearcoat: 1.0,
    emissive: new THREE.Color(0x3b82f6),
    emissiveIntensity: 0.45,
    depthWrite: false,
  });
  const m = new THREE.Mesh(GEO.ico, mat);
  m.scale.setScalar(radius * 2);
  m.position.y = 0.98;
  m.visible = false;
  return m;
}

function makeContactShadow(shadowTex: THREE.Texture, radius = 0.68): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.64,
  });
  const m = new THREE.Mesh(GEO.plane, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.02;
  m.scale.set(radius * 2, radius * 2, 1);
  return m;
}

/** Shared anime-realistic head with sculpted jaw, nose, brows, double-catchlight eyes & blinking eyelids */
function buildAnimeHead(
  torsoPivot: THREE.Group,
  skinMat: THREE.Material,
  browMat: THREE.Material,
  irisColor: string | number,
  glowColor: string | number,
  bodyMaterials: THREE.MeshStandardMaterial[],
  opts?: {masked?: boolean; maskMat?: THREE.Material; stern?: boolean},
) {
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.72, 0);
  torsoPivot.add(headPivot);

  add(headPivot, GEO.neck, skinMat, [0, 0.04, 0]);
  add(headPivot, GEO.head, skinMat, [0, 0.25, 0], [0.95, 1.06, 0.98]);
  add(headPivot, GEO.jaw, skinMat, [0, 0.12, -0.025], [0.92, 0.84, 0.9], [Math.PI, 0, 0]);
  if (!opts?.masked) {
    add(headPivot, GEO.nose, skinMat, [0, 0.22, -0.228], [1, 1, 1], [-0.45, 0, 0]);
  } else if (opts.maskMat) {
    add(headPivot, GEO.mask, opts.maskMat, [0, 0.16, -0.025], [0.96, 0.98, 0.98]);
  }

  const browTilt = opts?.stern ? 0.24 : 0.1;
  add(headPivot, GEO.brow, browMat, [-0.088, 0.305, -0.22], [1, 1, 1], [0, 0, -browTilt]);
  add(headPivot, GEO.brow, browMat, [0.088, 0.305, -0.22], [1, 1, 1], [0, 0, browTilt]);

  const eyeWhiteMat = new THREE.MeshBasicMaterial({color: 0xf8fafc});
  const irisMat = new THREE.MeshPhysicalMaterial({
    color: irisColor,
    emissive: new THREE.Color(glowColor),
    emissiveIntensity: 0.92,
    roughness: 0.08,
    clearcoat: 1.0,
  });
  const pupilMat = new THREE.MeshBasicMaterial({color: 0x160f1d});
  const catchlightMat = new THREE.MeshBasicMaterial({color: 0xffffff});
  bodyMaterials.push(irisMat);

  const eyelids: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    const ex = side * 0.086;
    const ey = 0.255;
    const ez = -0.202;
    add(headPivot, GEO.eye, eyeWhiteMat, [ex, ey, ez], [1.1, 0.84, 0.48]);
    add(headPivot, GEO.eye, irisMat, [ex, ey, ez - 0.015], [0.7, 0.74, 0.35]);
    add(headPivot, GEO.eye, pupilMat, [ex, ey, ez - 0.025], [0.34, 0.38, 0.22]);
    // Dual anime catchlights for livelier close-up eyes
    add(headPivot, GEO.catchlight, catchlightMat, [ex + 0.015, ey + 0.016, ez - 0.03]);
    add(headPivot, GEO.catchlightSm, catchlightMat, [ex - 0.013, ey - 0.014, ez - 0.029]);

    const lid = new THREE.Mesh(GEO.eyelid, skinMat);
    lid.position.set(ex, ey + 0.008, ez - 0.004);
    lid.scale.set(1.14, 0.04, 0.65);
    lid.rotation.x = -0.85;
    headPivot.add(lid);
    eyelids.push(lid);
  }

  return {headPivot, eyelids, irisMat};
}

/** Shared hair sway builder with swept locks tailored by style */
function buildHairLocks(
  headPivot: THREE.Group,
  hairMat: THREE.Material,
  style: 'swept' | 'long' | 'ponytail' | 'short',
) {
  const hairPivot = new THREE.Group();
  hairPivot.position.set(0, 0.31, 0.02);
  headPivot.add(hairPivot);

  add(hairPivot, GEO.hairCrown, hairMat, [0, 0.02, 0.01], [1.03, 1.0, 1.08]);
  // Framing bangs (front -Z)
  add(hairPivot, GEO.hairStrand, hairMat, [-0.085, 0.06, -0.2], [0.62, 0.58, 0.52], [-2.55, 0.2, 0.3]);
  add(hairPivot, GEO.hairStrand, hairMat, [0.1, 0.05, -0.19], [0.6, 0.6, 0.5], [-2.55, -0.24, -0.26]);

  if (style === 'ponytail') {
    add(hairPivot, GEO.ponytail, hairMat, [0, 0.06, 0.34], [1.0, 1.25, 0.9], [1.55, 0, 0]);
    add(hairPivot, GEO.hairStrand, hairMat, [-0.21, -0.02, 0.06], [0.7, 1.0, 0.65], [0.55, 0.55, 0.4]);
    add(hairPivot, GEO.hairStrand, hairMat, [0.21, -0.02, 0.06], [0.7, 1.0, 0.65], [0.55, -0.55, -0.4]);
  } else if (style === 'long') {
    add(hairPivot, GEO.hairStrand, hairMat, [0, -0.06, 0.27], [1.9, 1.85, 0.85], [1.1, 0, 0]);
    add(hairPivot, GEO.hairStrand, hairMat, [-0.18, -0.1, 0.22], [1.2, 1.65, 0.72], [0.95, 0.22, 0.14]);
    add(hairPivot, GEO.hairStrand, hairMat, [0.18, -0.1, 0.22], [1.2, 1.65, 0.72], [0.95, -0.22, -0.14]);
    add(hairPivot, GEO.hairStrand, hairMat, [-0.23, -0.08, -0.02], [0.68, 1.25, 0.6], [0.25, 0.4, 0.2]);
    add(hairPivot, GEO.hairStrand, hairMat, [0.23, -0.08, -0.02], [0.68, 1.25, 0.6], [0.25, -0.4, -0.2]);
  } else if (style === 'swept') {
    add(hairPivot, GEO.hairStrand, hairMat, [0, 0.13, 0.2], [1.25, 1.25, 0.85], [1.08, 0, 0]);
    add(hairPivot, GEO.hairStrand, hairMat, [-0.14, 0.11, 0.19], [1.0, 1.32, 0.78], [0.96, 0.34, 0.2]);
    add(hairPivot, GEO.hairStrand, hairMat, [0.14, 0.11, 0.19], [1.0, 1.32, 0.78], [0.96, -0.34, -0.2]);
    add(hairPivot, GEO.hairStrand, hairMat, [0, -0.04, 0.27], [1.52, 1.5, 0.75], [1.26, 0, 0]);
  } else {
    add(hairPivot, GEO.hairStrand, hairMat, [0, 0.08, 0.18], [1.15, 0.9, 0.78], [1.15, 0, 0]);
  }
  return hairPivot;
}

/** Shared articulated legs pivoted flush at hip y=0.78 so boot soles sit strictly at y=0 */
function buildLegs(
  body: THREE.Group,
  upperMat: THREE.Material,
  greaveMat: THREE.Material,
  trimMat: THREE.Material,
  wide = 1.0,
) {
  const makeLeg = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.155 * wide, 0.78, 0);
    add(pivot, GEO.thigh, upperMat, [0, -0.2, 0], [wide, 1.0, wide]);
    add(pivot, GEO.kneeCap, trimMat, [0, -0.37, -0.055 * wide], [wide, 0.9, 0.85]);
    add(pivot, GEO.greave, greaveMat, [0, -0.54, 0], [wide, 1.0, wide]);
    add(pivot, GEO.boot, greaveMat, [0, -0.725, -0.045], [wide, 1.0, wide]);
    add(pivot, GEO.buckle, trimMat, [0, -0.68, -0.112 * wide], [1.2 * wide, 0.5, 0.4]);
    return pivot;
  };
  const legLPivot = makeLeg(-1);
  const legRPivot = makeLeg(1);
  body.add(legLPivot, legRPivot);
  return {legLPivot, legRPivot};
}

function makeWeaponAura(
  parent: THREE.Object3D,
  color: string | number,
  kind: 'blade' | 'orb',
  pos: [number, number, number],
  scale: [number, number, number],
) {
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: kind === 'blade' ? 0.24 : 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(kind === 'blade' ? GEO.auraPlane : GEO.auraRing, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  if (kind === 'orb') mesh.rotation.x = Math.PI / 2;
  parent.add(mesh);
  return {weaponAuraMesh: mesh, weaponAuraMat: mat, baseAuraOpacity: mat.opacity};
}

/**
 * Unified sculpted PBR hero factory covering ALL 8 Noobs-Ways heroes with distinct armor,
 * headgear, weapons, auras, blinking anime faces, and 2-segment anti-clipping spring capes.
 */
export function buildSculptedHero(
  heroId: HeroId,
  shadowTex: THREE.Texture,
  textures: ProceduralTexturePack,
): CharacterRig {
  const p = HERO_DEFINITIONS[heroId].palette;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Calibrated PBR material set derived from each hero's official palette
  const plateColor =
    heroId === 'demirkan'
      ? 0x3f3c49
      : heroId === 'boran'
        ? 0x525b66
        : heroId === 'aurel'
          ? 0xf3e7cc
          : heroId === 'veyra'
            ? 0x261a36
            : p.secondary;

  const plateMat = new THREE.MeshPhysicalMaterial({
    color: plateColor,
    metalness: heroId === 'lina' || heroId === 'alin' || heroId === 'morvane' ? 0.24 : 0.86,
    roughness: heroId === 'lina' || heroId === 'alin' ? 0.54 : 0.28,
    clearcoat: heroId === 'aurel' || heroId === 'demirkan' || heroId === 'boran' ? 0.45 : 0.18,
    clearcoatRoughness: 0.24,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: textures.metalRoughness,
  });

  const trimMat = new THREE.MeshPhysicalMaterial({
    color: p.accent,
    metalness: 0.92,
    roughness: 0.2,
    clearcoat: 0.58,
    clearcoatRoughness: 0.14,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.26, 0.26),
  });

  const clothMat = new THREE.MeshPhysicalMaterial({
    color: p.primary,
    metalness: 0.02,
    roughness: 0.88,
    sheen: 0.42,
    sheenColor: new THREE.Color(p.glow),
    normalMap: textures.fabricNormal,
    normalScale: new THREE.Vector2(0.68, 0.68),
    roughnessMap: textures.fabricRoughness,
    side: THREE.DoubleSide,
  });

  const capeMat = new THREE.MeshPhysicalMaterial({
    color:
      heroId === 'alin'
        ? 0x3b69b8
        : heroId === 'aurel'
          ? 0x5c2d91
          : heroId === 'veyra'
            ? 0x165e63
            : heroId === 'morvane'
              ? 0x1b1528
              : p.primary,
    metalness: 0.02,
    roughness: 0.9,
    sheen: 0.45,
    sheenColor: new THREE.Color(p.accent),
    normalMap: textures.fabricNormal,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughnessMap: textures.fabricRoughness,
    side: THREE.DoubleSide,
  });

  const leatherMat = new THREE.MeshStandardMaterial({
    color: heroId === 'kael' ? 0x3e2d1e : 0x3c2720,
    metalness: 0.06,
    roughness: 0.74,
    normalMap: textures.fabricNormal,
    normalScale: new THREE.Vector2(0.38, 0.38),
  });

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: p.skin,
    metalness: 0.0,
    roughness: 0.62,
    clearcoat: 0.08,
    clearcoatRoughness: 0.72,
  });

  const hairHex =
    heroId === 'demirkan'
      ? 0x5d1d24
      : heroId === 'alin'
        ? 0xe8dfd0
        : heroId === 'kael'
          ? 0x3f2a1d
          : heroId === 'lina'
            ? 0x2c2e78
            : heroId === 'boran'
              ? 0x2d2624
              : heroId === 'veyra'
                ? 0x28193b
                : heroId === 'aurel'
                  ? 0xf0d68f
                  : 0xc2c6cf;

  const hairMat = new THREE.MeshPhysicalMaterial({
    color: hairHex,
    metalness: 0.1,
    roughness: 0.44,
    sheen: 0.45,
    sheenColor: new THREE.Color(p.glow),
  });

  const bladeMat = new THREE.MeshPhysicalMaterial({
    color: heroId === 'aurel' ? 0xfff3cc : heroId === 'veyra' ? 0x99f6e4 : 0xd3dae6,
    metalness: 0.96,
    roughness: 0.16,
    clearcoat: 0.65,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.32, 0.32),
  });

  const weaponGlowMat = new THREE.MeshStandardMaterial({
    color: p.glow,
    emissive: new THREE.Color(p.glow),
    emissiveIntensity: 1.35,
    roughness: 0.14,
    metalness: 0.18,
  });

  const bodyMaterials: THREE.MeshStandardMaterial[] = [
    plateMat,
    trimMat,
    clothMat,
    capeMat,
    leatherMat,
    skinMat,
    hairMat,
    bladeMat,
    weaponGlowMat,
  ];

  // Articulated legs (broader stance for tank Boran & Paladin Aurel)
  const wide = heroId === 'boran' ? 1.18 : heroId === 'aurel' ? 1.08 : 1.0;
  const {legLPivot, legRPivot} = buildLegs(
    body,
    heroId === 'alin' || heroId === 'lina' || heroId === 'morvane' ? clothMat : leatherMat,
    heroId === 'kael' || heroId === 'veyra' ? leatherMat : plateMat,
    trimMat,
    wide,
  );

  // Upper body pivot
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.78, 0);
  body.add(torsoPivot);

  const isRobe = heroId === 'alin' || heroId === 'lina' || heroId === 'morvane';
  if (isRobe) {
    // Open layered robe skirt biased cleanly clear of leg stride
    add(torsoPivot, GEO.pelvis, clothMat, [0, 0.06, 0], [1.05, 1.0, 0.92]);
    add(torsoPivot, GEO.robeSkirt, clothMat, [0, -0.26, 0], [1.02, 0.96, 0.9]);
    add(torsoPivot, GEO.tasset, trimMat, [0, -0.18, -0.23], [0.85, 1.45, 0.35], [0.18, 0, 0]);
  } else {
    add(torsoPivot, GEO.pelvis, clothMat, [0, 0.04, 0], [wide, 1.0, wide * 0.95]);
    add(torsoPivot, GEO.tasset, plateMat, [-0.19 * wide, -0.04, -0.08], [1, 1, 1], [0.16, 0.28, 0.18]);
    add(torsoPivot, GEO.tasset, plateMat, [0.19 * wide, -0.04, -0.08], [1, 1, 1], [0.16, -0.28, -0.18]);
    add(torsoPivot, GEO.tasset, clothMat, [0, -0.08, -0.19], [1.08 * wide, 1.28, 0.8], [0.14, 0, 0]);
  }

  add(torsoPivot, GEO.belt, leatherMat, [0, 0.12, 0], [1.04 * wide, 1.0, 0.86], [Math.PI / 2, 0, 0]);
  add(torsoPivot, GEO.buckle, trimMat, [0, 0.12, -0.195 * wide]);

  add(torsoPivot, GEO.torsoWaist, isRobe ? clothMat : plateMat, [0, 0.24, 0], [wide, 1, 0.78]);
  add(torsoPivot, GEO.torsoChest, isRobe ? clothMat : plateMat, [0, 0.49, 0], [1.08 * wide, 1.05, 0.78]);

  // Distinct chest armor emblem & straps
  add(torsoPivot, GEO.buckle, trimMat, [0, 0.56, -0.22], [1.55, 1.25, 0.65], [0, 0, Math.PI / 4]);
  if (heroId === 'demirkan' || heroId === 'kael' || heroId === 'boran') {
    add(torsoPivot, GEO.strap, leatherMat, [0, 0.42, -0.205], [1, 1, 1], [0, 0, 0.68]);
    add(torsoPivot, GEO.strap, leatherMat, [0, 0.42, -0.205], [1, 1, 1], [0, 0, -0.68]);
  }
  if (heroId === 'kael') {
    // Leather quiver filled with fletched arrows angled on back
    const q = new THREE.Group();
    q.position.set(0.14, 0.46, 0.24);
    q.rotation.set(-0.22, 0, -0.42);
    add(q, GEO.quiver, leatherMat, [0, 0, 0]);
    for (let i = -1; i <= 1; i++) {
      add(q, GEO.cyl10, trimMat, [i * 0.032, 0.3, 0], [0.018, 0.18, 0.018]);
    }
    torsoPivot.add(q);
  }

  // Articulated 2-segment anti-clipping spring cape (strictly facingSign: +1 -> flares toward +Z!)
  let cape: TwoSegmentCapeResult;
  if (heroId === 'veyra') {
    cape = buildTwoSegmentCape({
      facingSign: 1,
      widthTop: 0.34,
      widthMid: 0.28,
      widthBot: 0.22,
      upperLen: 0.48,
      lowerLen: 0.48,
      mountPos: [0, 0.68, 0.22],
      backOffset: 0.24,
      baseFlare: 0.3,
      tattered: true,
      material: capeMat,
      trimMaterial: trimMat,
    });
  } else if (heroId === 'kael') {
    cape = buildTwoSegmentCape({
      facingSign: 1,
      widthTop: 0.54,
      widthMid: 0.62,
      widthBot: 0.72,
      upperLen: 0.46,
      lowerLen: 0.44,
      mountPos: [0, 0.69, 0.23],
      backOffset: 0.26,
      baseFlare: 0.34,
      tattered: false,
      material: capeMat,
      trimMaterial: trimMat,
    });
  } else if (heroId === 'morvane') {
    cape = buildTwoSegmentCape({
      facingSign: 1,
      widthTop: 0.58,
      widthMid: 0.74,
      widthBot: 0.88,
      upperLen: 0.54,
      lowerLen: 0.54,
      mountPos: [0, 0.68, 0.21],
      backOffset: 0.24,
      baseFlare: 0.28,
      tattered: true,
      material: capeMat,
      trimMaterial: trimMat,
    });
  } else {
    cape = buildTwoSegmentCape({
      facingSign: 1,
      widthTop: 0.54 * wide,
      widthMid: 0.68 * wide,
      widthBot: 0.82 * wide,
      upperLen: 0.52,
      lowerLen: 0.52,
      mountPos: [0, 0.69, 0.21],
      backOffset: 0.23 * wide,
      baseFlare: 0.26,
      tattered: false,
      material: capeMat,
      trimMaterial: trimMat,
    });
  }
  torsoPivot.add(cape.capePivot);

  // Layered gilded pauldrons
  const pauldronScale = heroId === 'boran' ? 1.38 : heroId === 'aurel' ? 1.24 : heroId === 'demirkan' ? 1.18 : 0.92;
  for (const side of [-1, 1] as const) {
    const pGroup = new THREE.Group();
    pGroup.position.set(side * 0.36 * wide, 0.64, 0);
    pGroup.rotation.z = -side * 0.26;
    add(pGroup, GEO.pauldronDome, heroId === 'lina' ? clothMat : plateMat, [0, 0, 0], [pauldronScale, pauldronScale * 0.92, pauldronScale * 0.92]);
    add(pGroup, GEO.pauldronRim, trimMat, [0, -0.02, 0], [pauldronScale, pauldronScale, pauldronScale * 0.92], [Math.PI / 2, 0, 0]);
    if (heroId === 'demirkan' || heroId === 'boran' || heroId === 'aurel') {
      add(pGroup, GEO.shieldBoss, trimMat, [side * 0.11, 0.04, -0.1], [1.0, 1.0, 0.6]);
    }
    torsoPivot.add(pGroup);
  }

  // Head + Anime eyes + Blinking lids + Hair + Class Headgear
  const {headPivot, eyelids, irisMat} = buildAnimeHead(
    torsoPivot,
    skinMat,
    hairMat,
    heroId === 'demirkan' ? 0xf59e0b : p.glow,
    p.glow,
    bodyMaterials,
    {
      masked: heroId === 'veyra',
      maskMat: plateMat,
      stern: heroId === 'demirkan' || heroId === 'boran' || heroId === 'veyra' || heroId === 'morvane',
    },
  );
  const hairPivot = buildHairLocks(
    headPivot,
    hairMat,
    heroId === 'alin' || heroId === 'lina' || heroId === 'morvane'
      ? 'long'
      : heroId === 'veyra'
        ? 'ponytail'
        : heroId === 'boran'
          ? 'short'
          : 'swept',
  );

  // Class-specific headgear
  const floatingSigils: THREE.Object3D[] = [];
  if (heroId === 'alin' || heroId === 'aurel') {
    const halo = add(headPivot, GEO.halo, trimMat, [0, 0.44, 0.12], [1.1, 1.1, 1.1], [0.18, 0, 0]);
    add(halo, GEO.crystal, weaponGlowMat, [0, 0.32, 0], [0.35, 0.48, 0.35]);
    floatingSigils.push(halo);
  } else if (heroId === 'lina') {
    add(headPivot, GEO.witchBrim, clothMat, [0, 0.42, 0.02], [0.95, 1.0, 0.95], [0.14, 0, 0]);
    add(headPivot, GEO.witchCone, clothMat, [0, 0.68, 0.05], [0.95, 1.0, 0.95], [0.22, 0, 0]);
    add(headPivot, GEO.crystal, weaponGlowMat, [0, 0.5, -0.22], [0.34, 0.42, 0.25]);
  } else if (heroId === 'kael') {
    add(headPivot, GEO.hood, clothMat, [0, 0.31, 0.05], [1.0, 1.0, 1.04], [0.28, 0, 0]);
  } else if (heroId === 'boran') {
    add(headPivot, GEO.hood, plateMat, [0, 0.31, 0.02], [1.04, 0.95, 1.04]);
    add(headPivot, GEO.box, trimMat, [0, 0.56, 0.02], [0.06, 0.24, 0.42]); // Crested plume ridge
    add(headPivot, GEO.box, clothMat, [0, 0.66, 0.14], [0.04, 0.12, 0.24]);
  } else if (heroId === 'morvane') {
    add(headPivot, GEO.horn, plateMat, [-0.19, 0.5, 0.02], [0.9, 1.15, 0.9], [-0.18, 0, 0.38]);
    add(headPivot, GEO.horn, plateMat, [0.19, 0.5, 0.02], [0.9, 1.15, 0.9], [-0.18, 0, -0.38]);
    add(headPivot, GEO.crystal, weaponGlowMat, [0, 0.58, 0], [0.25, 0.34, 0.25]);
  }

  // Articulated Arms
  const armLPivot = new THREE.Group();
  armLPivot.position.set(-0.36 * wide, 0.58, 0);
  add(armLPivot, GEO.upperArm, leatherMat, [0, -0.16, 0]);
  add(armLPivot, GEO.forearm, plateMat, [0, -0.38, -0.03], [1, 1, 1], [0.22, 0, 0]);
  add(armLPivot, GEO.gauntlet, trimMat, [0, -0.54, -0.07]);
  torsoPivot.add(armLPivot);

  const armRPivot = new THREE.Group();
  armRPivot.position.set(0.36 * wide, 0.58, 0);
  add(armRPivot, GEO.upperArm, leatherMat, [0, -0.16, 0]);
  add(armRPivot, GEO.forearm, plateMat, [0, -0.38, -0.04], [1, 1, 1], [0.28, 0, 0]);
  add(armRPivot, GEO.gauntlet, trimMat, [0, -0.54, -0.08]);
  torsoPivot.add(armRPivot);

  // Off-hand shields / twin dagger
  if (heroId === 'boran') {
    const sh = new THREE.Mesh(TOWER_SHIELD_GEO, plateMat);
    sh.position.set(-0.14, -0.34, -0.16);
    sh.rotation.y = -0.35;
    sh.castShadow = true;
    armLPivot.add(sh);
    add(sh, GEO.shieldBoss, trimMat, [0, 0.08, -0.04], [1.4, 1.4, 0.65]);
  } else if (heroId === 'aurel') {
    const sh = new THREE.Mesh(KITE_SHIELD_GEO, trimMat);
    sh.position.set(-0.12, -0.34, -0.14);
    sh.rotation.y = -0.38;
    sh.castShadow = true;
    armLPivot.add(sh);
    add(sh, GEO.shieldBoss, weaponGlowMat, [0, 0.06, -0.04], [1.0, 1.2, 0.55]);
  } else if (heroId === 'veyra') {
    const d2 = new THREE.Mesh(DAGGER_GEO, bladeMat);
    d2.position.set(-0.02, -0.52, -0.14);
    d2.rotation.x = -1.1;
    armLPivot.add(d2);
    add(d2, GEO.box, weaponGlowMat, [0.05, 0.3, 0], [0.024, 0.44, 0.05]);
  }

  // Primary Weapon + Glowing Aura
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.02, -0.52, -0.12);
  weaponPivot.rotation.x = -0.38;
  armRPivot.add(weaponPivot);

  let aura: {weaponAuraMesh: THREE.Mesh; weaponAuraMat: THREE.MeshBasicMaterial; baseAuraOpacity: number};

  if (heroId === 'demirkan' || heroId === 'aurel') {
    const bladeGeo = heroId === 'aurel' ? PALADIN_SWORD_GEO : GREATSWORD_GEO;
    add(weaponPivot, GEO.cyl10, leatherMat, [0, -0.18, 0], [0.06, 0.36, 0.06]);
    add(weaponPivot, GEO.shieldBoss, trimMat, [0, -0.38, 0], [0.75, 0.75, 0.75]);
    add(weaponPivot, GEO.box, trimMat, [0, 0.02, 0], [0.46, 0.075, 0.1]);
    add(weaponPivot, GEO.shieldBoss, weaponGlowMat, [0, 0.02, -0.04], [0.55, 0.55, 0.4]);
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(0, 0.05, 0);
    blade.castShadow = true;
    weaponPivot.add(blade);
    add(weaponPivot, GEO.box, weaponGlowMat, [0, 0.56, 0], [0.032, 0.86, 0.072]);
    aura = makeWeaponAura(weaponPivot, p.glow, 'blade', [0, 0.62, 0], [0.42, 1.38, 1]);
  } else if (heroId === 'alin' || heroId === 'lina') {
    add(weaponPivot, GEO.staffShaft, heroId === 'alin' ? trimMat : leatherMat, [0, 0.44, 0]);
    const gem = add(weaponPivot, GEO.crystal, weaponGlowMat, [0, 1.24, 0], [1.0, 1.32, 1.0]);
    const r1 = add(weaponPivot, GEO.auraRing, trimMat, [0, 1.24, 0], [1.05, 1.05, 1.05], [Math.PI / 2, 0, 0]);
    const r2 = add(weaponPivot, GEO.auraRing, weaponGlowMat, [0, 1.24, 0], [0.85, 0.85, 0.85], [0.4, 0.6, 0]);
    floatingSigils.push(gem, r1, r2);
    aura = makeWeaponAura(weaponPivot, p.glow, 'orb', [0, 1.24, 0], [1.45, 1.45, 1.45]);
  } else if (heroId === 'morvane') {
    add(weaponPivot, GEO.staffShaft, plateMat, [0, 0.48, 0]);
    const scythe = new THREE.Mesh(SCYTHE_GEO, bladeMat);
    scythe.position.set(0, 1.18, 0);
    scythe.castShadow = true;
    weaponPivot.add(scythe);
    add(weaponPivot, GEO.crystal, weaponGlowMat, [0.06, 1.2, 0], [0.75, 0.95, 0.75]);
    aura = makeWeaponAura(weaponPivot, p.glow, 'blade', [0.36, 1.22, 0], [0.85, 0.56, 1]);
  } else if (heroId === 'kael') {
    add(weaponPivot, GEO.bowArc, leatherMat, [0, 0.25, -0.08], [1, 1, 1], [0, Math.PI / 2, -Math.PI * 0.58]);
    add(weaponPivot, GEO.box, weaponGlowMat, [0, 0.25, -0.22], [0.02, 0.86, 0.02]); // Energy bowstring
    aura = makeWeaponAura(weaponPivot, p.glow, 'blade', [0, 0.25, -0.22], [0.22, 0.98, 1]);
  } else if (heroId === 'boran') {
    add(weaponPivot, GEO.cyl10, leatherMat, [0, 0.26, 0], [0.075, 0.96, 0.075]);
    add(weaponPivot, GEO.box, plateMat, [0, 0.76, 0], [0.5, 0.28, 0.34]);
    add(weaponPivot, GEO.box, trimMat, [0, 0.76, 0], [0.54, 0.06, 0.36]);
    add(weaponPivot, GEO.box, weaponGlowMat, [0, 0.76, -0.18], [0.28, 0.14, 0.03]);
    aura = makeWeaponAura(weaponPivot, p.glow, 'blade', [0, 0.76, 0], [0.76, 0.48, 1]);
  } else {
    // Veyra crescent dagger
    const blade = new THREE.Mesh(DAGGER_GEO, bladeMat);
    blade.position.set(0, 0.04, 0);
    blade.castShadow = true;
    weaponPivot.add(blade);
    add(weaponPivot, GEO.box, weaponGlowMat, [0.05, 0.3, 0], [0.024, 0.44, 0.05]);
    aura = makeWeaponAura(weaponPivot, p.glow, 'blade', [0.06, 0.34, 0], [0.28, 0.72, 1]);
  }

  const shadow = makeContactShadow(shadowTex, 0.68 * wide);
  root.add(shadow);
  const shieldMesh = makeShieldBubble(0.98 * wide);
  root.add(shieldMesh);

  return {
    root,
    body,
    weaponPivot,
    legLPivot,
    legRPivot,
    torsoPivot,
    headPivot,
    hairPivot,
    armLPivot,
    armRPivot,
    capePivot: cape.capePivot,
    capeLowerPivot: cape.capeLowerPivot,
    capeMesh: cape.capeMesh,
    capeFacing: cape.capeFacing,
    capeSpring: cape.capeSpring,
    eyelids,
    weaponGlowMat,
    weaponAuraMesh: aura.weaponAuraMesh,
    weaponAuraMat: aura.weaponAuraMat,
    baseAuraOpacity: aura.baseAuraOpacity,
    floatingSigils,
    weaponHand: 'right',
    shadow,
    baseScale: 1,
    baseGlowMaterials: [irisMat, weaponGlowMat],
    bodyMaterials,
    shieldMesh,
  };
}

export function buildSculptedDemirkan(
  shadowTex: THREE.Texture,
  textures: ProceduralTexturePack,
): CharacterRig {
  return buildSculptedHero('demirkan', shadowTex, textures);
}
