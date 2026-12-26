import * as THREE from 'three';
import {HERO_DEFINITIONS} from '../config/heroes';
import {PET_DEFINITIONS} from '../config/pets';
import type {EnemyType, HeroId} from '../core/types';
import type {CapeSpringState} from './capePhysics';
import {buildSculptedEnemy} from './sculptedEnemies';
import {buildSculptedHero} from './sculptedModels';
import type {ProceduralTexturePack} from './textures';

// Shared low-poly unit geometries to minimize GPU memory & draw calls
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cyl8: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  cone6: new THREE.ConeGeometry(0.5, 1, 6),
  cone8: new THREE.ConeGeometry(0.5, 1, 8),
  octa: new THREE.OctahedronGeometry(0.5, 0),
  ico: new THREE.IcosahedronGeometry(0.5, 0),
  torus: new THREE.TorusGeometry(0.5, 0.1, 6, 12),
  plane: new THREE.PlaneGeometry(1, 1),
  sphereLow: new THREE.SphereGeometry(0.5, 8, 6),
};

export interface CharacterRig {
  root: THREE.Group;
  body: THREE.Group;
  weaponPivot: THREE.Group;
  legLPivot?: THREE.Group;
  legRPivot?: THREE.Group;
  legBLPivot?: THREE.Group;
  legBRPivot?: THREE.Group;
  torsoPivot?: THREE.Group;
  headPivot?: THREE.Group;
  hairPivot?: THREE.Group;
  armLPivot?: THREE.Group;
  armRPivot?: THREE.Group;
  capePivot?: THREE.Group;
  capeLowerPivot?: THREE.Group;
  capeMesh?: THREE.Mesh;
  capeFacing?: 1 | -1;
  capeSpring?: CapeSpringState;
  eyelids?: THREE.Mesh[];
  weaponGlowMat?: THREE.MeshStandardMaterial;
  weaponAuraMesh?: THREE.Mesh;
  weaponAuraMat?: THREE.MeshBasicMaterial;
  baseAuraOpacity?: number;
  floatingSigils?: THREE.Object3D[];
  tailPivot?: THREE.Group;
  slimeCore?: THREE.Mesh;
  slimeGel?: THREE.Mesh;
  weaponHand?: 'left' | 'right';
  isQuadruped?: boolean;
  isSlime?: boolean;
  shadow: THREE.Mesh;
  baseScale: number;
  baseGlowMaterials: THREE.MeshStandardMaterial[];
  bodyMaterials: THREE.MeshStandardMaterial[];
  shieldMesh: THREE.Mesh;
}

function makeMat(
  color: string | number,
  roughness = 0.65,
  metalness = 0.12,
  emissive?: string | number,
  emissiveIntensity = 0,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
    emissive: emissive !== undefined ? new THREE.Color(emissive) : new THREE.Color(0x000000),
    emissiveIntensity,
  });
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number],
  scale: [number, number, number],
  rot?: [number, number, number],
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.scale.set(scale[0], scale[1], scale[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function createShieldBubble(radius = 0.95): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    transparent: true,
    opacity: 0.24,
    roughness: 0.15,
    metalness: 0.1,
    emissive: 0x3b82f6,
    emissiveIntensity: 0.45,
    depthWrite: false,
  });
  const m = new THREE.Mesh(GEO.ico, mat);
  m.scale.setScalar(radius * 2);
  m.position.y = 0.95;
  m.visible = false;
  return m;
}

function createShadowPlane(shadowTex: THREE.Texture, radius = 0.65): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  const m = new THREE.Mesh(GEO.plane, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.02;
  m.scale.set(radius * 2, radius * 2, 1);
  return m;
}

/**
 * Builds composite stylized Hero models pivoted flush at y=0.
 * Vertical-slice heroes ('demirkan') delegate to smooth-shaded PBR sculpted rigs.
 * External 4K `.glb` rigs can plug in here via GLTFLoader + AnimationMixer mapped to CharacterRig.
 */
export function buildHeroModel(
  heroId: HeroId,
  shadowTex: THREE.Texture,
  textures?: ProceduralTexturePack,
): CharacterRig {
  if (textures) {
    return buildSculptedHero(heroId, shadowTex, textures);
  }
  const def = HERO_DEFINITIONS[heroId];
  const p = def.palette;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const primaryMat = makeMat(p.primary, 0.72, 0.18);
  const secondaryMat = makeMat(p.secondary, 0.48, 0.42);
  const accentMat = makeMat(p.accent, 0.24, 0.85);
  const skinMat = makeMat(p.skin, 0.78, 0.02);
  const weaponMat = makeMat(p.weapon, 0.22, 0.88, p.glow, 0.35);
  const glowMat = makeMat(p.glow, 0.25, 0.2, p.glow, 0.95);

  const bodyMaterials = [primaryMat, secondaryMat, accentMat, skinMat, weaponMat, glowMat];

  // Articulated legs / boots pivoted at hip (y = 0.56) for natural walking stride
  const legLPivot = new THREE.Group();
  legLPivot.position.set(-0.16, 0.56, 0);
  addPart(legLPivot, GEO.box, secondaryMat, [0, -0.28, 0], [0.22, 0.56, 0.26]);
  addPart(legLPivot, GEO.box, accentMat, [0, -0.5, 0.04], [0.25, 0.12, 0.34]);
  body.add(legLPivot);

  const legRPivot = new THREE.Group();
  legRPivot.position.set(0.16, 0.56, 0);
  addPart(legRPivot, GEO.box, secondaryMat, [0, -0.28, 0], [0.22, 0.56, 0.26]);
  addPart(legRPivot, GEO.box, accentMat, [0, -0.5, 0.04], [0.25, 0.12, 0.34]);
  body.add(legRPivot);

  // Torso armor / robe
  if (heroId === 'lina' || heroId === 'alin' || heroId === 'morvane') {
    addPart(body, GEO.cone6, primaryMat, [0, 0.55, 0], [0.95, 0.92, 0.85]);
    addPart(body, GEO.cyl6, primaryMat, [0, 1.0, 0], [0.62, 0.55, 0.52]);
  } else {
    addPart(body, GEO.box, primaryMat, [0, 0.92, 0], [0.66, 0.72, 0.42]);
    addPart(body, GEO.box, accentMat, [0, 0.62, 0.02], [0.7, 0.12, 0.46]); // Belt
  }

  // Shoulders / Pauldrons
  const pauldronScale = heroId === 'boran' || heroId === 'aurel' ? 0.36 : 0.24;
  addPart(body, GEO.ico, accentMat, [-0.42, 1.2, 0], [pauldronScale, pauldronScale, pauldronScale]);
  addPart(body, GEO.ico, accentMat, [0.42, 1.2, 0], [pauldronScale, pauldronScale, pauldronScale]);

  // Cape for melee/mystic heroes
  let capeMesh: THREE.Mesh | undefined;
  if (heroId !== 'kael' && heroId !== 'veyra') {
    capeMesh = addPart(body, GEO.box, secondaryMat, [0, 0.82, 0.28], [0.58, 0.88, 0.08], [0.16, 0, 0]);
  }

  // Head
  addPart(body, GEO.box, skinMat, [0, 1.52, 0], [0.4, 0.42, 0.38]);
  // Eyes
  addPart(body, GEO.box, glowMat, [-0.09, 1.54, -0.195], [0.06, 0.05, 0.03]);
  addPart(body, GEO.box, glowMat, [0.09, 1.54, -0.195], [0.06, 0.05, 0.03]);

  // Class-specific Headgear
  if (heroId === 'demirkan' || heroId === 'boran') {
    addPart(body, GEO.cyl6, secondaryMat, [0, 1.72, 0], [0.54, 0.22, 0.52]);
    addPart(body, GEO.cone6, accentMat, [0, 1.9, 0.02], [0.22, 0.26, 0.4]); // Crest
  } else if (heroId === 'lina') {
    addPart(body, GEO.cone6, primaryMat, [0, 1.92, 0], [0.76, 0.55, 0.76]); // Wizard hat
    addPart(body, GEO.cyl8, accentMat, [0, 1.69, 0], [0.85, 0.06, 0.85]); // Brim
  } else if (heroId === 'alin' || heroId === 'aurel') {
    addPart(body, GEO.torus, accentMat, [0, 1.88, 0.08], [0.46, 0.46, 0.46], [Math.PI / 2 - 0.35, 0, 0]); // Halo / crown
  } else if (heroId === 'kael' || heroId === 'veyra') {
    addPart(body, GEO.cone6, primaryMat, [0, 1.76, 0.06], [0.54, 0.34, 0.56], [0.25, 0, 0]); // Hood
  } else if (heroId === 'morvane') {
    addPart(body, GEO.cone6, accentMat, [-0.18, 1.85, 0], [0.16, 0.42, 0.16], [0, 0, 0.22]); // Horn L
    addPart(body, GEO.cone6, accentMat, [0.18, 1.85, 0], [0.16, 0.42, 0.16], [0, 0, -0.22]); // Horn R
  }

  // Weapon pivot on right hand
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.46, 0.98, -0.14);
  body.add(weaponPivot);

  if (heroId === 'demirkan' || heroId === 'aurel') {
    // Greatsword
    addPart(weaponPivot, GEO.box, accentMat, [0, 0.08, 0], [0.34, 0.07, 0.08]); // Guard
    addPart(weaponPivot, GEO.box, weaponMat, [0, 0.62, 0], [0.14, 1.05, 0.04]); // Blade
    addPart(weaponPivot, GEO.cone6, weaponMat, [0, 1.22, 0], [0.14, 0.2, 0.06]); // Tip
  } else if (heroId === 'alin' || heroId === 'lina' || heroId === 'morvane') {
    // Arcane Staff + glowing crystal
    addPart(weaponPivot, GEO.cyl6, secondaryMat, [0, 0.32, 0], [0.09, 1.38, 0.09]);
    addPart(weaponPivot, GEO.octa, glowMat, [0, 1.12, 0], [0.28, 0.38, 0.28]);
    addPart(weaponPivot, GEO.torus, accentMat, [0, 1.12, 0], [0.32, 0.32, 0.32], [Math.PI / 2, 0, 0]);
  } else if (heroId === 'kael') {
    // Recurve Bow
    addPart(weaponPivot, GEO.torus, weaponMat, [0, 0.16, -0.12], [0.72, 0.92, 0.25], [0, Math.PI / 2, 0]);
    addPart(weaponPivot, GEO.box, glowMat, [0, 0.16, -0.25], [0.03, 0.85, 0.03]); // String
  } else if (heroId === 'boran') {
    // Warhammer + Shield
    addPart(weaponPivot, GEO.cyl6, secondaryMat, [0, 0.22, 0], [0.1, 0.95, 0.1]);
    addPart(weaponPivot, GEO.box, weaponMat, [0, 0.65, 0], [0.46, 0.28, 0.3]);
    addPart(body, GEO.box, primaryMat, [-0.52, 0.9, -0.2], [0.16, 0.92, 0.68]); // Tower shield
    addPart(body, GEO.box, accentMat, [-0.54, 0.9, -0.2], [0.18, 0.24, 0.24]); // Boss emblem
  } else if (heroId === 'veyra') {
    // Twin curved daggers
    addPart(weaponPivot, GEO.cone6, weaponMat, [0, 0.34, -0.1], [0.1, 0.65, 0.05], [-0.4, 0, 0]);
    addPart(body, GEO.cone6, weaponMat, [-0.46, 0.96, -0.24], [0.1, 0.62, 0.05], [-0.4, 0, 0]);
  }

  // Left-hand shield accent for Aurel
  if (heroId === 'aurel') {
    addPart(body, GEO.cyl6, accentMat, [-0.52, 0.92, -0.14], [0.68, 0.1, 0.78], [0, 0, Math.PI / 2]);
  }

  const shadow = createShadowPlane(shadowTex, 0.62);
  root.add(shadow);
  const shieldMesh = createShieldBubble(0.92);
  root.add(shieldMesh);

  return {
    root,
    body,
    weaponPivot,
    legLPivot,
    legRPivot,
    capeMesh,
    shadow,
    baseScale: 1,
    baseGlowMaterials: [glowMat],
    bodyMaterials,
    shieldMesh,
  };
}

/**
 * Builds composite stylized Enemy & Boss models pivoted flush at y=0.
 * Vertical-slice enemies ('undead_warrior') delegate to smooth-shaded PBR sculpted rigs.
 * External 4K `.glb` rigs can plug in here via GLTFLoader + AnimationMixer mapped to CharacterRig.
 */
export function buildEnemyModel(
  type: EnemyType,
  color: string,
  accent: string,
  scale: number,
  isBoss: boolean,
  isMajorBoss: boolean,
  shadowTex: THREE.Texture,
  textures?: ProceduralTexturePack,
): CharacterRig {
  if (textures) {
    return buildSculptedEnemy(type, color, accent, scale, isBoss, isMajorBoss, shadowTex, textures);
  }
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const primaryMat = makeMat(color, type === 'slime' ? 0.2 : 0.7, type === 'undead_warrior' || type === 'elite' ? 0.55 : 0.12);
  const accentMat = makeMat(accent, 0.32, isBoss ? 0.78 : 0.3, isBoss ? accent : undefined, isBoss ? 0.45 : 0);
  const eyeMat = makeMat(isMajorBoss ? 0xffe066 : isBoss ? 0xff4d6d : 0xff7b54, 0.2, 0.1, isMajorBoss ? 0xffe066 : 0xff4d6d, 1.2);
  const boneMat = makeMat(0xe2ddd0, 0.82, 0.05);

  if (type === 'slime') {
    addPart(body, GEO.ico, primaryMat, [0, 0.42, 0], [0.98, 0.78, 0.98]);
    addPart(body, GEO.octa, accentMat, [0, 0.56, 0], [0.42, 0.55, 0.42]); // Inner crystal core
    addPart(body, GEO.box, eyeMat, [-0.18, 0.5, 0.38], [0.1, 0.1, 0.08]);
    addPart(body, GEO.box, eyeMat, [0.18, 0.5, 0.38], [0.1, 0.1, 0.08]);
  } else if (type === 'dungeon_beast') {
    addPart(body, GEO.box, primaryMat, [0, 0.62, 0], [0.82, 0.58, 1.15]);
    addPart(body, GEO.box, primaryMat, [0, 0.82, 0.62], [0.58, 0.5, 0.46]);
    addPart(body, GEO.cone6, boneMat, [-0.22, 1.1, 0.62], [0.15, 0.36, 0.15], [0.4, 0, 0.2]);
    addPart(body, GEO.cone6, boneMat, [0.22, 1.1, 0.62], [0.15, 0.36, 0.15], [0.4, 0, -0.2]);
    addPart(body, GEO.box, eyeMat, [-0.15, 0.86, 0.85], [0.09, 0.07, 0.04]);
    addPart(body, GEO.box, eyeMat, [0.15, 0.86, 0.85], [0.09, 0.07, 0.04]);
    // 4 legs
    addPart(body, GEO.box, accentMat, [-0.3, 0.24, 0.36], [0.22, 0.48, 0.22]);
    addPart(body, GEO.box, accentMat, [0.3, 0.24, 0.36], [0.22, 0.48, 0.22]);
    addPart(body, GEO.box, accentMat, [-0.3, 0.24, -0.36], [0.22, 0.48, 0.22]);
    addPart(body, GEO.box, accentMat, [0.3, 0.24, -0.36], [0.22, 0.48, 0.22]);
  } else {
    // Humanoid fantasy enemies (Goblin, Skeleton, Orc, Dark Mage, Undead Warrior, Elite, Bosses)
    const wide = type === 'orc' || isBoss ? 1.26 : type === 'goblin' ? 0.82 : 1.0;
    addPart(body, GEO.box, accentMat, [-0.18 * wide, 0.28, 0], [0.22, 0.56, 0.24]);
    addPart(body, GEO.box, accentMat, [0.18 * wide, 0.28, 0], [0.22, 0.56, 0.24]);

    if (type === 'dark_mage') {
      addPart(body, GEO.cone6, primaryMat, [0, 0.6, 0], [0.95, 1.05, 0.88]);
      addPart(body, GEO.cyl6, primaryMat, [0, 1.05, 0], [0.64, 0.5, 0.54]);
    } else {
      addPart(body, GEO.box, primaryMat, [0, 0.92, 0], [0.72 * wide, 0.74, 0.46]);
    }

    addPart(body, GEO.ico, accentMat, [-0.46 * wide, 1.22, 0], [0.28, 0.28, 0.28]);
    addPart(body, GEO.ico, accentMat, [0.46 * wide, 1.22, 0], [0.28, 0.28, 0.28]);
    addPart(body, GEO.box, type === 'skeleton' ? boneMat : primaryMat, [0, 1.5, 0], [0.42, 0.42, 0.4]);
    addPart(body, GEO.box, eyeMat, [-0.1, 1.52, 0.205], [0.08, 0.06, 0.03]);
    addPart(body, GEO.box, eyeMat, [0.1, 1.52, 0.205], [0.08, 0.06, 0.03]);

    if (type === 'goblin') {
      addPart(body, GEO.cone6, primaryMat, [-0.28, 1.54, 0], [0.14, 0.34, 0.14], [0, 0, 1.1]);
      addPart(body, GEO.cone6, primaryMat, [0.28, 1.54, 0], [0.14, 0.34, 0.14], [0, 0, -1.1]);
    }
    if (isBoss) {
      // Dramatic horned crown for bosses & major bosses
      const crownMat = makeMat(isMajorBoss ? 0xfde047 : 0xd4af37, 0.2, 0.92, isMajorBoss ? 0xf59e0b : undefined, isMajorBoss ? 0.5 : 0);
      addPart(body, GEO.torus, crownMat, [0, 1.78, 0], [0.56, 0.56, 0.5], [Math.PI / 2, 0, 0]);
      addPart(body, GEO.cone6, crownMat, [-0.24, 2.02, 0], [0.16, 0.44, 0.16], [0, 0, 0.28]);
      addPart(body, GEO.cone6, crownMat, [0.24, 2.02, 0], [0.16, 0.44, 0.16], [0, 0, -0.28]);
      addPart(body, GEO.octa, eyeMat, [0, 2.15, 0], [0.24, 0.36, 0.24]);
    }
  }

  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(-0.48, 0.95, 0.16);
  body.add(weaponPivot);
  if (type !== 'slime' && type !== 'dungeon_beast') {
    if (type === 'dark_mage') {
      addPart(weaponPivot, GEO.cyl6, accentMat, [0, 0.35, 0], [0.09, 1.35, 0.09]);
      addPart(weaponPivot, GEO.octa, eyeMat, [0, 1.08, 0], [0.26, 0.34, 0.26]);
    } else {
      addPart(weaponPivot, GEO.box, accentMat, [0, 0.52, 0], [0.16, 0.95, 0.08]);
      if (isBoss) {
        addPart(weaponPivot, GEO.box, eyeMat, [0, 0.72, 0.05], [0.24, 0.45, 0.05]);
      }
    }
  }

  body.scale.setScalar(scale);
  const shadow = createShadowPlane(shadowTex, 0.62 * scale);
  root.add(shadow);
  const shieldMesh = createShieldBubble(0.88 * scale);
  root.add(shieldMesh);

  return {
    root,
    body,
    weaponPivot,
    shadow,
    baseScale: scale,
    baseGlowMaterials: [eyeMat],
    bodyMaterials: [primaryMat, accentMat, eyeMat, boneMat],
    shieldMesh,
  };
}

/**
 * Lightweight 3-5 part floating fantasy Pet model that follows the party.
 */
export function buildPetModel(petId: string): THREE.Group {
  const def = PET_DEFINITIONS.find((p) => p.id === petId) ?? PET_DEFINITIONS[0];
  const group = new THREE.Group();
  const mainMat = makeMat(def.color, 0.32, 0.25, def.accent, 0.42);
  const accentMat = makeMat(def.accent, 0.2, 0.75, def.accent, 0.7);

  addPart(group, GEO.octa, mainMat, [0, 0, 0], [0.42, 0.46, 0.42]);
  addPart(group, GEO.cone6, accentMat, [-0.26, 0.06, 0], [0.18, 0.38, 0.08], [0, 0, 1.1]);
  addPart(group, GEO.cone6, accentMat, [0.26, 0.06, 0], [0.18, 0.38, 0.08], [0, 0, -1.1]);
  addPart(group, GEO.torus, accentMat, [0, -0.02, 0], [0.58, 0.58, 0.58], [Math.PI / 2, 0, 0]);
  return group;
}

export const SHARED_GEO = GEO;
