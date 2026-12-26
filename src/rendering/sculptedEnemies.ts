import * as THREE from 'three';
import type {EnemyType} from '../core/types';
import {buildTwoSegmentCape, type TwoSegmentCapeResult} from './capePhysics';
import type {CharacterRig} from './models';
import type {ProceduralTexturePack} from './textures';

/**
 * Shared smooth-shaded geometries for all 8 sculpted PBR enemy & boss archetypes.
 */
const GEO = {
  head: new THREE.SphereGeometry(0.24, 16, 12),
  snout: new THREE.BoxGeometry(0.24, 0.16, 0.34),
  skull: new THREE.SphereGeometry(0.21, 14, 12),
  jaw: new THREE.BoxGeometry(0.16, 0.1, 0.16),
  neck: new THREE.CylinderGeometry(0.085, 0.105, 0.18, 10),
  eye: new THREE.SphereGeometry(0.044, 12, 10),
  ear: new THREE.ConeGeometry(0.06, 0.28, 8),
  tusk: new THREE.ConeGeometry(0.026, 0.14, 6),
  horn: new THREE.ConeGeometry(0.058, 0.34, 8),
  torsoChest: new THREE.CylinderGeometry(0.29, 0.21, 0.44, 12),
  torsoWaist: new THREE.CylinderGeometry(0.21, 0.23, 0.24, 12),
  pelvis: new THREE.CylinderGeometry(0.22, 0.2, 0.18, 12),
  rib: new THREE.TorusGeometry(0.18, 0.025, 6, 14),
  robeSkirt: new THREE.CylinderGeometry(0.22, 0.44, 0.74, 14, 1, true),
  pauldronDome: new THREE.SphereGeometry(0.21, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
  pauldronRim: new THREE.TorusGeometry(0.205, 0.024, 8, 16),
  upperArm: new THREE.CapsuleGeometry(0.075, 0.22, 6, 10),
  forearm: new THREE.CylinderGeometry(0.072, 0.06, 0.3, 10),
  gauntlet: new THREE.BoxGeometry(0.11, 0.12, 0.12),
  thigh: new THREE.CapsuleGeometry(0.092, 0.24, 6, 10),
  greave: new THREE.CylinderGeometry(0.092, 0.074, 0.34, 10),
  kneeCap: new THREE.SphereGeometry(0.082, 10, 8),
  boot: new THREE.BoxGeometry(0.15, 0.11, 0.29),
  belt: new THREE.TorusGeometry(0.225, 0.032, 8, 16),
  strap: new THREE.BoxGeometry(0.05, 0.54, 0.026),
  tasset: new THREE.BoxGeometry(0.17, 0.28, 0.04),
  helmDome: new THREE.SphereGeometry(0.255, 16, 12),
  helmRidge: new THREE.BoxGeometry(0.05, 0.28, 0.42),
  helmVisorMask: new THREE.CylinderGeometry(0.23, 0.2, 0.3, 10),
  hood: new THREE.SphereGeometry(0.31, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.7),
  slimeDome: new THREE.SphereGeometry(0.56, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.64),
  slimeBase: new THREE.CylinderGeometry(0.54, 0.6, 0.14, 18),
  slimeBubble: new THREE.SphereGeometry(0.06, 8, 6),
  beastBody: new THREE.CapsuleGeometry(0.32, 0.58, 8, 12),
  beastTail: new THREE.ConeGeometry(0.09, 0.72, 8),
  beastSpine: new THREE.ConeGeometry(0.06, 0.22, 6),
  shieldBoss: new THREE.SphereGeometry(0.09, 10, 8),
  roundShield: new THREE.CylinderGeometry(0.32, 0.32, 0.055, 16),
  ring: new THREE.TorusGeometry(0.5, 0.06, 8, 18),
  staffShaft: new THREE.CylinderGeometry(0.034, 0.04, 1.48, 10),
  crystal: new THREE.OctahedronGeometry(0.18, 0),
  auraPlane: new THREE.PlaneGeometry(1, 1),
  auraRing: new THREE.TorusGeometry(0.26, 0.028, 8, 20),
  ico: new THREE.IcosahedronGeometry(0.5, 0),
  plane: new THREE.PlaneGeometry(1, 1),
  cyl10: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  cone8: new THREE.ConeGeometry(0.5, 1, 8),
  box: new THREE.BoxGeometry(1, 1, 1),
};

function createBladeGeo(length: number, baseWidth: number, axe = false): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  if (axe) {
    shape.moveTo(-0.08, 0);
    shape.lineTo(0.08, 0);
    shape.quadraticCurveTo(0.38, 0.18, 0.44, 0.44);
    shape.quadraticCurveTo(0.22, 0.56, 0.0, 0.38);
    shape.quadraticCurveTo(-0.22, 0.56, -0.44, 0.44);
    shape.quadraticCurveTo(-0.38, 0.18, -0.08, 0);
  } else {
    shape.moveTo(-baseWidth * 0.5, 0);
    shape.lineTo(baseWidth * 0.5, 0);
    shape.lineTo(baseWidth * 0.36, length * 0.8);
    shape.lineTo(0, length);
    shape.lineTo(-baseWidth * 0.36, length * 0.8);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.034,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.017);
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
    depth: 0.044,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.022);
  geo.computeVertexNormals();
  return geo;
}

const BROADSWORD_GEO = createBladeGeo(1.04, 0.18);
const ELITE_GREATSWORD_GEO = createBladeGeo(1.28, 0.24);
const DAGGER_GEO = createBladeGeo(0.58, 0.12);
const WARAXE_GEO = createBladeGeo(0.55, 0.2, true);
const KITE_SHIELD_GEO = createKiteShieldGeo(0.52, 0.86);

function add(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number],
  sc?: [number, number, number],
  rot?: [number, number, number],
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  if (sc) m.scale.set(sc[0], sc[1], sc[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function makeShieldBubble(radius = 0.92): THREE.Mesh {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xf87171,
    transparent: true,
    opacity: 0.22,
    roughness: 0.14,
    clearcoat: 0.9,
    emissive: new THREE.Color(0xef4444),
    emissiveIntensity: 0.45,
    depthWrite: false,
  });
  const m = new THREE.Mesh(GEO.ico, mat);
  m.scale.setScalar(radius * 2);
  m.position.y = 0.95;
  m.visible = false;
  return m;
}

function makeContactShadow(shadowTex: THREE.Texture, radius = 0.68): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.62,
  });
  const m = new THREE.Mesh(GEO.plane, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.02;
  m.scale.set(radius * 2, radius * 2, 1);
  return m;
}

function addBossCrown(
  headPivot: THREE.Group,
  trimMat: THREE.Material,
  eyeMat: THREE.Material,
  yBase = 0.48,
) {
  add(headPivot, GEO.ring, trimMat, [0, yBase, 0], [0.64, 0.64, 0.64], [Math.PI / 2, 0, 0]);
  add(headPivot, GEO.horn, trimMat, [-0.22, yBase + 0.16, 0], [1.0, 1.25, 1.0], [0, 0, 0.34]);
  add(headPivot, GEO.horn, trimMat, [0.22, yBase + 0.16, 0], [1.0, 1.25, 1.0], [0, 0, -0.34]);
  add(headPivot, GEO.ico, eyeMat, [0, yBase + 0.24, 0], [0.16, 0.24, 0.16]);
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
    opacity: kind === 'blade' ? 0.22 : 0.32,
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
 * Unified sculpted PBR enemy & boss factory covering ALL 8 enemy archetypes.
 * All enemies face +Z toward heroes; capes mount with facingSign: -1 so they flare strictly backward (-Z).
 */
export function buildSculptedEnemy(
  type: EnemyType,
  color: string,
  accent: string,
  scale: number,
  isBoss: boolean,
  isMajorBoss: boolean,
  shadowTex: THREE.Texture,
  textures: ProceduralTexturePack,
): CharacterRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const eyeHex = isMajorBoss ? 0xffe066 : isBoss ? 0xff4d6d : type === 'undead_warrior' ? 0x60a5fa : type === 'dark_mage' ? 0xc084fc : type === 'slime' ? 0x6ee7b7 : 0xff7b3a;

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: isMajorBoss && type === 'elite' ? 0x261736 : color,
    metalness: type === 'undead_warrior' || type === 'elite' ? 0.85 : type === 'slime' ? 0.08 : 0.14,
    roughness: type === 'slime' ? 0.1 : type === 'undead_warrior' || type === 'elite' ? 0.34 : 0.72,
    clearcoat: type === 'slime' ? 1.0 : type === 'elite' || type === 'undead_warrior' ? 0.36 : 0.08,
    clearcoatRoughness: type === 'slime' ? 0.06 : 0.28,
    transparent: type === 'slime',
    opacity: type === 'slime' ? 0.82 : 1.0,
    normalMap: type === 'undead_warrior' || type === 'elite' ? textures.metalNormal : type === 'slime' ? null : textures.fabricNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: type === 'undead_warrior' || type === 'elite' ? textures.metalRoughness : undefined,
  });

  const trimMat = new THREE.MeshPhysicalMaterial({
    color: isMajorBoss ? 0xf59e0b : isBoss ? 0xd4af37 : accent,
    metalness: type === 'goblin' || type === 'orc' ? 0.35 : 0.88,
    roughness: type === 'goblin' ? 0.65 : 0.26,
    clearcoat: isBoss ? 0.5 : 0.2,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
  });

  const cloakMat = new THREE.MeshPhysicalMaterial({
    color: isBoss ? 0x3b1846 : type === 'dark_mage' ? 0x35184b : type === 'skeleton' ? 0x2a2436 : 0x221b3d,
    metalness: 0.02,
    roughness: 0.92,
    sheen: 0.35,
    sheenColor: new THREE.Color(eyeHex),
    normalMap: textures.fabricNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: textures.fabricRoughness,
    side: THREE.DoubleSide,
  });

  const boneMat = new THREE.MeshStandardMaterial({
    color: 0xe3dccb,
    roughness: 0.78,
    metalness: 0.04,
  });

  const voidMat = new THREE.MeshBasicMaterial({color: 0x05030a});

  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeHex,
    emissive: new THREE.Color(eyeHex),
    emissiveIntensity: 2.1,
    roughness: 0.1,
  });

  const bladeMat = new THREE.MeshPhysicalMaterial({
    color: type === 'skeleton' || type === 'goblin' ? 0x7c7f85 : 0x9aa4b4,
    metalness: 0.92,
    roughness: 0.3,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
  });

  const weaponGlowMat = new THREE.MeshStandardMaterial({
    color: isMajorBoss ? 0xfde047 : isBoss ? 0xff6b6b : accent,
    emissive: new THREE.Color(isMajorBoss ? 0xf59e0b : isBoss ? 0xef4444 : accent),
    emissiveIntensity: isBoss ? 1.7 : 1.35,
    roughness: 0.18,
  });

  const bodyMaterials: THREE.MeshStandardMaterial[] = [
    primaryMat,
    trimMat,
    cloakMat,
    boneMat,
    eyeMat,
    bladeMat,
    weaponGlowMat,
  ];

  // --- Special Archetype #1: Luminous Crystalline Slime ---
  if (type === 'slime') {
    const gel = add(body, GEO.slimeDome, primaryMat, [0, 0.08, 0], [1.0, 0.95, 1.0]);
    gel.renderOrder = 2;
    add(body, GEO.slimeBase, primaryMat, [0, 0.07, 0]);
    const core = add(body, GEO.crystal, weaponGlowMat, [0, 0.36, 0], [1.15, 1.4, 1.15]);
    core.renderOrder = 1;
    // Inner micro-bubbles
    add(body, GEO.slimeBubble, eyeMat, [-0.18, 0.25, 0.16], [0.8, 0.8, 0.8]);
    add(body, GEO.slimeBubble, eyeMat, [0.22, 0.42, -0.06], [0.65, 0.65, 0.65]);
    // Expressive glowing eyes inside dome front (+Z)
    add(body, GEO.eye, eyeMat, [-0.18, 0.38, 0.44], [1.15, 1.1, 0.6]);
    add(body, GEO.eye, eyeMat, [0.18, 0.38, 0.44], [1.15, 1.1, 0.6]);

    if (isBoss) {
      addBossCrown(body, trimMat, eyeMat, 0.72);
    }

    const weaponPivot = new THREE.Group();
    body.add(weaponPivot);
    body.scale.setScalar(scale);
    const shadow = makeContactShadow(shadowTex, 0.66 * scale);
    root.add(shadow);
    const shieldMesh = makeShieldBubble(0.86 * scale);
    root.add(shieldMesh);

    return {
      root,
      body,
      weaponPivot,
      slimeCore: core,
      slimeGel: gel,
      isSlime: true,
      shadow,
      baseScale: scale,
      baseGlowMaterials: [eyeMat, weaponGlowMat],
      bodyMaterials,
      shieldMesh,
    };
  }

  // --- Special Archetype #2: Quadruped Obsidian-Crimson Dungeon Beast ---
  if (type === 'dungeon_beast') {
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 0.64, 0);
    body.add(torsoPivot);

    add(torsoPivot, GEO.beastBody, primaryMat, [0, 0, 0], [1.05, 1.0, 1.0], [Math.PI / 2, 0, 0]);
    // Dorsal bone armor spine plates
    for (let i = 0; i < 4; i++) {
      add(torsoPivot, GEO.beastSpine, boneMat, [0, 0.3, -0.32 + i * 0.22], [1, 1.15 - i * 0.1, 1], [-0.35, 0, 0]);
    }
    // Horned drake-hound head facing +Z
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.16, 0.56);
    torsoPivot.add(headPivot);
    add(headPivot, GEO.head, primaryMat, [0, 0.06, 0.04], [1.06, 0.92, 1.1]);
    add(headPivot, GEO.snout, primaryMat, [0, -0.02, 0.28], [0.95, 0.85, 1.0]);
    add(headPivot, GEO.box, weaponGlowMat, [0, -0.08, 0.3], [0.16, 0.045, 0.24]); // Molten ember maw
    add(headPivot, GEO.horn, boneMat, [-0.16, 0.24, -0.04], [0.95, 1.25, 0.95], [-0.55, 0, 0.3]);
    add(headPivot, GEO.horn, boneMat, [0.16, 0.24, -0.04], [0.95, 1.25, 0.95], [-0.55, 0, -0.3]);
    add(headPivot, GEO.eye, eyeMat, [-0.12, 0.1, 0.26], [1.0, 0.72, 0.6]);
    add(headPivot, GEO.eye, eyeMat, [0.12, 0.1, 0.26], [1.0, 0.72, 0.6]);
    if (isBoss) addBossCrown(headPivot, trimMat, eyeMat, 0.32);

    // Articulated tail
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.08, -0.52);
    add(tailPivot, GEO.beastTail, primaryMat, [0, 0.06, -0.34], [1, 1, 1], [-1.35, 0, 0]);
    add(tailPivot, GEO.horn, boneMat, [0, 0.16, -0.66], [0.7, 0.9, 0.7], [-1.2, 0, 0]);
    torsoPivot.add(tailPivot);

    // 4 articulated quadruped legs grounded at y=0
    const makeQuadLeg = (x: number, z: number) => {
      const lp = new THREE.Group();
      lp.position.set(x, 0.6, z);
      add(lp, GEO.thigh, primaryMat, [0, -0.22, 0], [0.95, 0.95, 0.95]);
      add(lp, GEO.greave, trimMat, [0, -0.46, 0.02], [0.85, 0.8, 0.85]);
      add(lp, GEO.boot, boneMat, [0, -0.56, 0.05], [0.9, 0.65, 0.85]);
      body.add(lp);
      return lp;
    };
    const legLPivot = makeQuadLeg(-0.28, 0.34);
    const legRPivot = makeQuadLeg(0.28, 0.34);
    const legBLPivot = makeQuadLeg(-0.28, -0.32);
    const legBRPivot = makeQuadLeg(0.28, -0.32);

    const weaponPivot = new THREE.Group();
    headPivot.add(weaponPivot);
    body.scale.setScalar(scale);
    const shadow = makeContactShadow(shadowTex, 0.78 * scale);
    root.add(shadow);
    const shieldMesh = makeShieldBubble(0.95 * scale);
    root.add(shieldMesh);

    return {
      root,
      body,
      weaponPivot,
      legLPivot,
      legRPivot,
      legBLPivot,
      legBRPivot,
      torsoPivot,
      headPivot,
      tailPivot,
      isQuadruped: true,
      shadow,
      baseScale: scale,
      baseGlowMaterials: [eyeMat, weaponGlowMat],
      bodyMaterials,
      shieldMesh,
    };
  }

  // --- Humanoid Sculpted Enemies (Goblin, Skeleton, Orc, Dark Mage, Undead Warrior, Elite/Boss) ---
  const wide = type === 'orc' || type === 'elite' || isBoss ? 1.24 : type === 'goblin' ? 0.84 : type === 'undead_warrior' ? 1.12 : 1.0;

  const makeLeg = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.165 * wide, 0.78, 0);
    const legUpper = type === 'skeleton' ? boneMat : type === 'dark_mage' ? cloakMat : primaryMat;
    const legLower = type === 'skeleton' ? boneMat : trimMat;
    const thin = type === 'skeleton' ? 0.62 : wide;
    add(pivot, GEO.thigh, legUpper, [0, -0.2, 0], [thin, 1.0, thin]);
    add(pivot, GEO.kneeCap, legLower, [0, -0.37, 0.058], [thin * 1.05, 0.95, 0.9]);
    add(pivot, GEO.greave, type === 'skeleton' ? boneMat : primaryMat, [0, -0.54, 0], [thin, 1.0, thin]);
    add(pivot, GEO.boot, type === 'skeleton' ? trimMat : primaryMat, [0, -0.725, 0.045], [Math.max(0.82, thin), 1.0, 1.0]);
    return pivot;
  };
  const legLPivot = makeLeg(-1);
  const legRPivot = makeLeg(1);
  body.add(legLPivot, legRPivot);

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.78, 0);
  body.add(torsoPivot);

  if (type === 'dark_mage') {
    add(torsoPivot, GEO.pelvis, primaryMat, [0, 0.05, 0], [1.05, 1.0, 0.95]);
    add(torsoPivot, GEO.robeSkirt, primaryMat, [0, -0.26, 0], [1.0, 0.98, 0.92]);
    add(torsoPivot, GEO.tasset, weaponGlowMat, [0, -0.18, 0.25], [0.42, 1.45, 0.25], [-0.14, 0, 0]);
  } else if (type === 'skeleton') {
    add(torsoPivot, GEO.pelvis, boneMat, [0, 0.06, 0], [0.88, 0.85, 0.72]);
    add(torsoPivot, GEO.cyl10, boneMat, [0, 0.36, -0.02], [0.12, 0.52, 0.1]); // spine
    for (let i = 0; i < 3; i++) {
      add(torsoPivot, GEO.rib, boneMat, [0, 0.36 + i * 0.11, 0], [1.0, 0.85, 0.82], [Math.PI / 2, 0, 0]);
    }
  } else {
    add(torsoPivot, GEO.pelvis, primaryMat, [0, 0.04, 0], [wide, 1.0, wide * 0.94]);
    add(torsoPivot, GEO.belt, trimMat, [0, 0.12, 0], [1.04 * wide, 1.0, 0.9], [Math.PI / 2, 0, 0]);
    add(torsoPivot, GEO.tasset, cloakMat, [0, -0.09, 0.19 * wide], [1.2 * wide, 1.32, 0.75], [-0.12, 0, 0]);
    add(torsoPivot, GEO.torsoWaist, primaryMat, [0, 0.25, 0], [wide, 1.0, 0.9]);
    add(torsoPivot, GEO.torsoChest, primaryMat, [0, 0.51, 0], [1.1 * wide, 1.08, 0.92]);
    if (type === 'undead_warrior' || type === 'elite') {
      add(torsoPivot, GEO.strap, weaponGlowMat, [0, 0.49, 0.245 * (wide / 1.12)], [0.42, 0.82, 0.35], [0, 0, 0.62]);
      add(torsoPivot, GEO.strap, weaponGlowMat, [0, 0.49, 0.245 * (wide / 1.12)], [0.42, 0.82, 0.35], [0, 0, -0.62]);
    } else if (type === 'orc' || type === 'goblin') {
      add(torsoPivot, GEO.strap, trimMat, [0, 0.42, 0.22], [0.95, 0.95, 0.9], [0, 0, 0.66]);
      add(torsoPivot, GEO.strap, trimMat, [0, 0.42, 0.22], [0.95, 0.95, 0.9], [0, 0, -0.66]);
    }
  }
  if (type === 'dark_mage') {
    add(torsoPivot, GEO.torsoWaist, primaryMat, [0, 0.24, 0], [1.0, 1.0, 0.86]);
    add(torsoPivot, GEO.torsoChest, primaryMat, [0, 0.48, 0], [1.08, 1.04, 0.88]);
  }

  // 2-Segment Anti-Clipping Spring Cape (enemies face +Z, so facingSign = -1 -> flares strictly toward -Z!)
  let cape: TwoSegmentCapeResult | undefined;
  if (type === 'undead_warrior' || type === 'elite' || type === 'dark_mage' || type === 'skeleton' || isBoss) {
    cape = buildTwoSegmentCape({
      facingSign: -1,
      widthTop: (type === 'skeleton' ? 0.48 : 0.62) * (type === 'elite' ? 1.15 : 1.0),
      widthMid: (type === 'skeleton' ? 0.56 : 0.78) * (type === 'elite' ? 1.18 : 1.0),
      widthBot: (type === 'skeleton' ? 0.64 : 0.96) * (type === 'elite' ? 1.22 : 1.0),
      upperLen: 0.52,
      lowerLen: 0.52,
      mountPos: [0, 0.7, -0.22 * wide],
      backOffset: 0.25 * wide,
      baseFlare: 0.28,
      tattered: true,
      material: cloakMat,
      trimMaterial: type === 'elite' || isBoss ? trimMat : undefined,
    });
    torsoPivot.add(cape.capePivot);
  }

  // Pauldrons
  const floatingSigils: THREE.Object3D[] = [];
  for (const side of [-1, 1] as const) {
    if (type === 'skeleton' && side === 1) continue; // asymmetric rusted pauldron
    const pGroup = new THREE.Group();
    pGroup.position.set(side * 0.39 * wide, 0.66, 0);
    pGroup.rotation.z = -side * 0.22;
    const ps = type === 'orc' || type === 'elite' || isBoss ? 1.32 : type === 'goblin' ? 0.78 : 1.16;
    add(pGroup, GEO.pauldronDome, type === 'skeleton' ? trimMat : primaryMat, [0, 0, 0], [ps, ps * 0.92, ps * 0.94]);
    add(pGroup, GEO.pauldronRim, trimMat, [0, -0.02, 0], [ps, ps, ps * 0.94], [Math.PI / 2, 0, 0]);
    if (type === 'undead_warrior' || type === 'elite' || type === 'orc' || isBoss) {
      add(pGroup, GEO.cone8, trimMat, [side * 0.08, 0.22, 0], [0.09, 0.28, 0.09], [0, 0, -side * 0.42]);
    }
    torsoPivot.add(pGroup);

    if (type === 'elite' || isMajorBoss) {
      const sig = add(torsoPivot, GEO.auraRing, weaponGlowMat, [side * 0.56 * wide, 1.05, 0], [0.85, 0.85, 0.85], [0, 0, 0]);
      floatingSigils.push(sig);
    }
  }

  // Head & Archetype Identity
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.75, 0);
  torsoPivot.add(headPivot);

  if (type === 'undead_warrior' || type === 'elite') {
    add(headPivot, GEO.neck, voidMat, [0, 0.04, 0], [1.1, 1.0, 1.1]);
    add(headPivot, GEO.helmDome, primaryMat, [0, 0.26, 0], [0.96, 1.1, 1.02]);
    add(headPivot, GEO.helmVisorMask, voidMat, [0, 0.2, 0.04], [0.85, 0.72, 0.85]);
    add(headPivot, GEO.helmRidge, trimMat, [0, 0.34, 0.04], [1.0, 0.95, 1.02]);
    add(headPivot, GEO.eye, eyeMat, [-0.085, 0.25, 0.215], [1.15, 0.68, 0.55]);
    add(headPivot, GEO.eye, eyeMat, [0.085, 0.25, 0.215], [1.15, 0.68, 0.55]);
    if (isBoss || type === 'elite') addBossCrown(headPivot, trimMat, eyeMat, 0.48);
  } else if (type === 'skeleton') {
    add(headPivot, GEO.neck, boneMat, [0, 0.04, 0], [0.65, 1.0, 0.65]);
    add(headPivot, GEO.skull, boneMat, [0, 0.25, 0]);
    add(headPivot, GEO.jaw, boneMat, [0, 0.12, 0.04]);
    add(headPivot, GEO.eye, voidMat, [-0.075, 0.26, 0.175], [1.05, 1.0, 0.5]);
    add(headPivot, GEO.eye, voidMat, [0.075, 0.26, 0.175], [1.05, 1.0, 0.5]);
    add(headPivot, GEO.eye, eyeMat, [-0.075, 0.26, 0.195], [0.46, 0.46, 0.35]);
    add(headPivot, GEO.eye, eyeMat, [0.075, 0.26, 0.195], [0.46, 0.46, 0.35]);
    if (isBoss) addBossCrown(headPivot, trimMat, eyeMat, 0.46);
  } else if (type === 'dark_mage') {
    add(headPivot, GEO.head, voidMat, [0, 0.24, 0], [0.88, 0.96, 0.88]);
    add(headPivot, GEO.hood, primaryMat, [0, 0.29, -0.04], [1.08, 1.08, 1.12], [-0.24, 0, 0]);
    add(headPivot, GEO.eye, eyeMat, [-0.085, 0.25, 0.19], [1.1, 0.6, 0.5]);
    add(headPivot, GEO.eye, eyeMat, [0.085, 0.25, 0.19], [1.1, 0.6, 0.5]);
    if (isBoss) addBossCrown(headPivot, trimMat, eyeMat, 0.5);
  } else {
    // Goblin & Orc sculpted faces
    add(headPivot, GEO.neck, primaryMat, [0, 0.04, 0]);
    add(headPivot, GEO.head, primaryMat, [0, 0.24, 0], [1.02, 0.96, 1.0]);
    add(headPivot, GEO.jaw, primaryMat, [0, 0.12, 0.06], [1.45, 0.9, 1.0]);
    add(headPivot, GEO.eye, eyeMat, [-0.09, 0.26, 0.21], [1.05, 0.65, 0.55]);
    add(headPivot, GEO.eye, eyeMat, [0.09, 0.26, 0.21], [1.05, 0.65, 0.55]);
    if (type === 'goblin') {
      add(headPivot, GEO.ear, primaryMat, [-0.29, 0.26, 0], [1, 1.25, 0.8], [0, 0, 1.25]);
      add(headPivot, GEO.ear, primaryMat, [0.29, 0.26, 0], [1, 1.25, 0.8], [0, 0, -1.25]);
    } else {
      // Orc tusks & battle horns
      add(headPivot, GEO.tusk, boneMat, [-0.09, 0.14, 0.19], [1, 1, 1], [0.25, 0, -0.18]);
      add(headPivot, GEO.tusk, boneMat, [0.09, 0.14, 0.19], [1, 1, 1], [0.25, 0, 0.18]);
      add(headPivot, GEO.horn, boneMat, [-0.2, 0.44, 0], [0.85, 1.05, 0.85], [0, 0, 0.45]);
      add(headPivot, GEO.horn, boneMat, [0.2, 0.44, 0], [0.85, 1.05, 0.85], [0, 0, -0.45]);
    }
    if (isBoss) addBossCrown(headPivot, trimMat, eyeMat, 0.48);
  }

  // Arms (weapon on left hand armLPivot, shield on right hand armRPivot)
  const armMat = type === 'skeleton' ? boneMat : primaryMat;
  const armThin = type === 'skeleton' ? 0.66 : type === 'orc' || type === 'elite' ? 1.18 : 1.08;
  const armLPivot = new THREE.Group();
  armLPivot.position.set(-0.39 * wide, 0.6, 0);
  add(armLPivot, GEO.upperArm, armMat, [0, -0.17, 0], [armThin, 1.02, armThin]);
  add(armLPivot, GEO.forearm, armMat, [0, -0.39, 0.04], [armThin, 1.0, armThin], [-0.25, 0, 0]);
  add(armLPivot, GEO.gauntlet, type === 'skeleton' ? boneMat : trimMat, [0, -0.55, 0.08], [1.05, 1.05, 1.05]);
  torsoPivot.add(armLPivot);

  const armRPivot = new THREE.Group();
  armRPivot.position.set(0.39 * wide, 0.6, 0);
  add(armRPivot, GEO.upperArm, armMat, [0, -0.17, 0], [armThin, 1.02, armThin]);
  add(armRPivot, GEO.forearm, armMat, [0, -0.39, 0.04], [armThin, 1.0, armThin], [-0.25, 0, 0]);
  add(armRPivot, GEO.gauntlet, type === 'skeleton' ? boneMat : trimMat, [0, -0.55, 0.08], [1.05, 1.05, 1.05]);
  torsoPivot.add(armRPivot);

  // Shields
  if (type === 'undead_warrior' || type === 'elite') {
    const sh = new THREE.Mesh(KITE_SHIELD_GEO, primaryMat);
    sh.position.set(0.1, -0.36, 0.16);
    sh.rotation.y = 0.42;
    sh.castShadow = true;
    armRPivot.add(sh);
    add(sh, GEO.shieldBoss, trimMat, [0, 0.08, 0.03], [1.2, 1.2, 0.6]);
  } else if (type === 'skeleton') {
    const buckler = add(armRPivot, GEO.roundShield, trimMat, [0.1, -0.36, 0.16], [1, 1, 1], [Math.PI / 2, 0, 0.35]);
    add(buckler, GEO.shieldBoss, boneMat, [0, 0.05, 0], [0.85, 0.6, 0.85]);
  }

  // Primary Weapon + Glowing Aura
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(-0.02, -0.52, 0.14);
  weaponPivot.rotation.x = 0.4;
  armLPivot.add(weaponPivot);

  let aura: {weaponAuraMesh: THREE.Mesh; weaponAuraMat: THREE.MeshBasicMaterial; baseAuraOpacity: number};
  if (type === 'dark_mage') {
    add(weaponPivot, GEO.staffShaft, trimMat, [0, 0.44, 0]);
    const gem = add(weaponPivot, GEO.crystal, eyeMat, [0, 1.22, 0], [0.95, 1.25, 0.95]);
    const r = add(weaponPivot, GEO.auraRing, weaponGlowMat, [0, 1.22, 0], [1.0, 1.0, 1.0], [Math.PI / 2, 0, 0]);
    floatingSigils.push(gem, r);
    aura = makeWeaponAura(weaponPivot, eyeHex, 'orb', [0, 1.22, 0], [1.4, 1.4, 1.4]);
  } else if (type === 'orc') {
    add(weaponPivot, GEO.cyl10, trimMat, [0, 0.25, 0], [0.075, 0.92, 0.075]);
    const axe = new THREE.Mesh(WARAXE_GEO, bladeMat);
    axe.position.set(0, 0.56, 0);
    axe.castShadow = true;
    weaponPivot.add(axe);
    aura = makeWeaponAura(weaponPivot, accent, 'blade', [0, 0.78, 0], [0.96, 0.54, 1]);
  } else if (type === 'goblin') {
    const dag = new THREE.Mesh(DAGGER_GEO, bladeMat);
    dag.position.set(0, 0.02, 0);
    weaponPivot.add(dag);
    aura = makeWeaponAura(weaponPivot, accent, 'blade', [0, 0.3, 0], [0.24, 0.62, 1]);
  } else {
    const bladeGeo = type === 'elite' || isBoss ? ELITE_GREATSWORD_GEO : BROADSWORD_GEO;
    add(weaponPivot, GEO.cyl10, trimMat, [0, -0.16, 0], [0.06, 0.32, 0.06]);
    add(weaponPivot, GEO.box, trimMat, [0, 0.02, 0], [0.42, 0.075, 0.095]);
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(0, 0.05, 0);
    blade.castShadow = true;
    weaponPivot.add(blade);
    add(weaponPivot, GEO.box, weaponGlowMat, [0, 0.52, 0], [0.032, 0.82, 0.07]);
    aura = makeWeaponAura(
      weaponPivot,
      isMajorBoss ? 0xfde047 : isBoss ? 0xff4d6d : accent,
      'blade',
      [0, 0.62, 0],
      [type === 'elite' || isBoss ? 0.48 : 0.34, type === 'elite' || isBoss ? 1.48 : 1.15, 1],
    );
  }

  body.scale.setScalar(scale);
  const shadow = makeContactShadow(shadowTex, 0.7 * scale * (wide > 1.1 ? 1.06 : 1));
  root.add(shadow);
  const shieldMesh = makeShieldBubble(0.95 * scale);
  root.add(shieldMesh);

  return {
    root,
    body,
    weaponPivot,
    legLPivot,
    legRPivot,
    torsoPivot,
    headPivot,
    armLPivot,
    armRPivot,
    capePivot: cape?.capePivot,
    capeLowerPivot: cape?.capeLowerPivot,
    capeMesh: cape?.capeMesh,
    capeFacing: cape?.capeFacing,
    capeSpring: cape?.capeSpring,
    weaponGlowMat,
    weaponAuraMesh: aura.weaponAuraMesh,
    weaponAuraMat: aura.weaponAuraMat,
    baseAuraOpacity: aura.baseAuraOpacity,
    floatingSigils,
    weaponHand: 'left',
    shadow,
    baseScale: scale,
    baseGlowMaterials: [eyeMat, weaponGlowMat],
    bodyMaterials,
    shieldMesh,
  };
}

export function buildSculptedUndeadWarrior(
  color: string,
  accent: string,
  scale: number,
  isBoss: boolean,
  isMajorBoss: boolean,
  shadowTex: THREE.Texture,
  textures: ProceduralTexturePack,
): CharacterRig {
  return buildSculptedEnemy('undead_warrior', color, accent, scale, isBoss, isMajorBoss, shadowTex, textures);
}
