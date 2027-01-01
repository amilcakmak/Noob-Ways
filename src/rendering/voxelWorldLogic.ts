export type VoxelWorldBiomeId = 'meadow' | 'crimson' | 'tundra' | 'desert' | 'amethyst';
export type BiomeCataclysmType =
  | 'spore_pods'
  | 'meteors'
  | 'cryo_comets'
  | 'solar_strikes'
  | 'arcane_bolts';

export interface VoxelWorldBiome {
  id: VoxelWorldBiomeId;
  nameTr: string;
  nameEn: string;
  eventTr: string;
  eventEn: string;
  cataclysm: BiomeCataclysmType;
  skyColor: number;
  fogColor: number;
  hemiSky: number;
  hemiGround: number;
  keyLight: number;
  rimLight: number;
  topA: number;
  topB: number;
  pathColor: number;
  sideColor: number;
  deepColor: number;
  frontierGlow: number;
  mountainColor: number;
  mountainCap: number;
  wallColor: number;
  wallAccent: number;
  propPrimary: number;
  propSecondary: number;
  hazardTop: number; // lava / acid / frozen pool tint
  hazardGlow: number;
  waterTop: number;
  waterFoam: number;
  projectileCore: number;
  projectileTrail: number;
  particleColor: number;
}

export const VOXEL_WORLD_BIOMES: readonly VoxelWorldBiome[] = [
  {
    id: 'meadow',
    nameTr: 'Zümrüt Vadi',
    nameEn: 'Emerald Valley',
    eventTr: 'Orman sporları yağmuru',
    eventEn: 'World-tree spore shower',
    cataclysm: 'spore_pods',
    skyColor: 0x20354b,
    fogColor: 0x284059,
    hemiSky: 0xcbe8ff,
    hemiGround: 0x45603c,
    keyLight: 0xfff0cc,
    rimLight: 0x7fd8ff,
    topA: 0x4ea84f,
    topB: 0x3b8f44,
    pathColor: 0x9b825e,
    sideColor: 0x6b5038,
    deepColor: 0x484d56,
    frontierGlow: 0xa8ff6e,
    mountainColor: 0x5c6470,
    mountainCap: 0x4fa64e,
    wallColor: 0x787e88,
    wallAccent: 0x526b4a,
    propPrimary: 0x614229,
    propSecondary: 0x2f873a,
    hazardTop: 0xe85a24,
    hazardGlow: 0xffaa33,
    waterTop: 0x39b4e5,
    waterFoam: 0xe6fbff,
    projectileCore: 0xb7ff70,
    projectileTrail: 0x47cc55,
    particleColor: 0x8ef56e,
  },
  {
    id: 'crimson',
    nameTr: 'Kızıl Cehennem',
    nameEn: 'Molten Nether',
    eventTr: 'Meteor yağmuru',
    eventEn: 'Meteor bombardment',
    cataclysm: 'meteors',
    skyColor: 0x261015,
    fogColor: 0x34131a,
    hemiSky: 0xffb38a,
    hemiGround: 0x3a1820,
    keyLight: 0xffc07a,
    rimLight: 0xff5a3d,
    topA: 0x8f242c,
    topB: 0x6c1922,
    pathColor: 0x3c2930,
    sideColor: 0x2b1b22,
    deepColor: 0x1a1118,
    frontierGlow: 0xff7b33,
    mountainColor: 0x2d1e24,
    mountainCap: 0xb8382e,
    wallColor: 0x402a30,
    wallAccent: 0xff6b2b,
    propPrimary: 0x29181d,
    propSecondary: 0xe85227,
    hazardTop: 0xff5c1c,
    hazardGlow: 0xffcf40,
    waterTop: 0xff6a1f,
    waterFoam: 0xffe066,
    projectileCore: 0xfff099,
    projectileTrail: 0xff4b1f,
    particleColor: 0xff7c38,
  },
  {
    id: 'tundra',
    nameTr: 'Buzul Tundra',
    nameEn: 'Glacial Tundra',
    eventTr: 'Buz kuyrukluyıldızı',
    eventEn: 'Cryo comet strike',
    cataclysm: 'cryo_comets',
    skyColor: 0x182b42,
    fogColor: 0x203956,
    hemiSky: 0xdff5ff,
    hemiGround: 0x436280,
    keyLight: 0xedf8ff,
    rimLight: 0x67d8ff,
    topA: 0xdcebf7,
    topB: 0xb7d4ed,
    pathColor: 0x8aaec9,
    sideColor: 0x567799,
    deepColor: 0x334760,
    frontierGlow: 0x7ae8ff,
    mountainColor: 0x59738e,
    mountainCap: 0xeaf6ff,
    wallColor: 0x6d8aa6,
    wallAccent: 0x80dcff,
    propPrimary: 0x4c6173,
    propSecondary: 0x6ec3f0,
    hazardTop: 0xff632b,
    hazardGlow: 0xffb347,
    waterTop: 0x5ecfff,
    waterFoam: 0xf0fcff,
    projectileCore: 0xf2fdff,
    projectileTrail: 0x48c6ff,
    particleColor: 0x9cebff,
  },
  {
    id: 'desert',
    nameTr: 'Güneş Çölü',
    nameEn: 'Sunlit Dunes',
    eventTr: 'Güneş sütunu darbeleri',
    eventEn: 'Solar obelisk strikes',
    cataclysm: 'solar_strikes',
    skyColor: 0x36281c,
    fogColor: 0x4a3625,
    hemiSky: 0xffe9c2,
    hemiGround: 0x705134,
    keyLight: 0xffe2a3,
    rimLight: 0xffa64d,
    topA: 0xdfb970,
    topB: 0xc99d55,
    pathColor: 0xb58645,
    sideColor: 0x966d37,
    deepColor: 0x634c33,
    frontierGlow: 0xffe87d,
    mountainColor: 0xa67442,
    mountainCap: 0xe8c882,
    wallColor: 0xc9a063,
    wallAccent: 0x8f5d2d,
    propPrimary: 0x3d8a4b,
    propSecondary: 0xebcb82,
    hazardTop: 0xff5a1a,
    hazardGlow: 0xffc84a,
    waterTop: 0x35b6c9,
    waterFoam: 0xe0fbff,
    projectileCore: 0xfff7b8,
    projectileTrail: 0xffa929,
    particleColor: 0xffda78,
  },
  {
    id: 'amethyst',
    nameTr: 'Ametist Yarığı',
    nameEn: 'Amethyst Rift',
    eventTr: 'Arkana yarık yıldırımları',
    eventEn: 'Arcane rift bolts',
    cataclysm: 'arcane_bolts',
    skyColor: 0x1d1433,
    fogColor: 0x281b45,
    hemiSky: 0xe0ccff,
    hemiGround: 0x3b2560,
    keyLight: 0xf0dcff,
    rimLight: 0xc77dff,
    topA: 0x6e46b0,
    topB: 0x52318a,
    pathColor: 0x433066,
    sideColor: 0x2e2049,
    deepColor: 0x1a132c,
    frontierGlow: 0xe38aff,
    mountainColor: 0x3a265c,
    mountainCap: 0xa663e8,
    wallColor: 0x4b3670,
    wallAccent: 0xd07cff,
    propPrimary: 0x37225c,
    propSecondary: 0xc26eff,
    hazardTop: 0xff429e,
    hazardGlow: 0xff9bd2,
    waterTop: 0x9c6bff,
    waterFoam: 0xf3e8ff,
    projectileCore: 0xfff0ff,
    projectileTrail: 0xb75cff,
    particleColor: 0xd98aff,
  },
];

export const WORLD_FLOORS_PER_BIOME = 10;
export const WORLD_BAND_LENGTH = 11;
export const WORLD_HALF_WIDTH = 17;

export type VoxelObstacleType = 'mountain' | 'wall' | 'lava_pool' | 'waterfall';

export interface VoxelObstacle {
  id: string;
  type: VoxelObstacleType;
  x: number;
  z: number;
  radius: number; // Circular collision clearance radius
  halfW: number;  // Extra X width for walls/mountains
  halfD: number;  // Extra Z depth
  height: number; // Visual block height
  side: -1 | 1;   // Which side of the valley center it sits on
}

export interface InfectionCrater {
  x: number;
  z: number;
  radius: number;
  maxRadius: number;
  seedOffset: number;
  active: boolean;
}

export interface MultiCraterSample {
  infected: boolean;
  /** 0..1 intensity of upward pop & glowing rim along advancing frontier */
  frontier: number;
}

export function hash2d(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Smooth winding path center along -Z so heroes march organically through the valley. */
export function valleyCenterX(worldZ: number): number {
  return Math.sin(worldZ * 0.042) * 3.2 + Math.cos(worldZ * 0.019) * 1.4;
}

/** Maps a dungeon floor (1..) cleanly to one of the 5 biomes. */
export function biomeIndexForFloor(floor: number): number {
  const safe = Math.max(1, Math.floor(floor));
  return Math.floor((safe - 1) / WORLD_FLOORS_PER_BIOME) % VOXEL_WORLD_BIOMES.length;
}

export function biomeForFloor(floor: number): VoxelWorldBiome {
  return VOXEL_WORLD_BIOMES[biomeIndexForFloor(floor)];
}

export function nextWorldBiomeIndex(idx: number): number {
  return (idx + 1) % VOXEL_WORLD_BIOMES.length;
}

/**
 * Generates deterministic landmarks (mountains, ruined walls, lava pools, waterfalls)
 * for a longitudinal world band while guaranteeing an unobstructed curved channel
 * around valleyCenterX(z) so heroes always have space to steer smoothly forward.
 */
export function generateObstaclesForBand(bandIndex: number): VoxelObstacle[] {
  const bandZ = bandIndex * WORLD_BAND_LENGTH;
  const rng1 = hash2d(bandIndex * 1.73, 13.7);
  const rng2 = hash2d(bandIndex * 3.17, 41.3);
  const rng3 = hash2d(bandIndex * 5.09, 79.1);
  const pathX = valleyCenterX(bandZ);

  const pickType = (r: number): VoxelObstacleType => {
    if (r < 0.30) return 'mountain';
    if (r < 0.56) return 'wall';
    if (r < 0.80) return 'lava_pool';
    return 'waterfall';
  };

  const primaryType = pickType(rng1);
  const sideA: -1 | 1 = rng2 > 0.5 ? 1 : -1;
  const obstacles: VoxelObstacle[] = [];

  // Keep primary obstacle off the dead center of the path, close enough that players clearly
  // watch heroes curve smoothly around mountains, walls, lava pools, and waterfall basins.
  const placeOnSide = (type: VoxelObstacleType, side: -1 | 1, zJitter: number, extraOffset: number, suffix: string) => {
    const z = bandZ + zJitter;
    const cx = valleyCenterX(z);
    if (type === 'mountain') {
      obstacles.push({
        id: `m_${bandIndex}_${suffix}`,
        type,
        x: Math.max(-WORLD_HALF_WIDTH + 3.5, Math.min(WORLD_HALF_WIDTH - 3.5, cx + side * (5.6 + extraOffset))),
        z,
        radius: 2.55,
        halfW: 2.5,
        halfD: 2.5,
        height: 3.4 + rng3 * 2.4,
        side,
      });
    } else if (type === 'wall') {
      obstacles.push({
        id: `w_${bandIndex}_${suffix}`,
        type,
        x: Math.max(-WORLD_HALF_WIDTH + 3.2, Math.min(WORLD_HALF_WIDTH - 3.2, cx + side * (4.1 + extraOffset * 0.7))),
        z,
        radius: 2.15,
        halfW: 2.6,
        halfD: 0.9,
        height: 2.2 + rng3 * 0.9,
        side,
      });
    } else if (type === 'lava_pool') {
      obstacles.push({
        id: `l_${bandIndex}_${suffix}`,
        type,
        x: Math.max(-WORLD_HALF_WIDTH + 3.2, Math.min(WORLD_HALF_WIDTH - 3.2, cx + side * (4.2 + extraOffset * 0.8))),
        z,
        radius: 2.35,
        halfW: 2.3,
        halfD: 2.3,
        height: 0.15,
        side,
      });
    } else {
      // Waterfall cliff perched gracefully along the valley edge with a basin below
      obstacles.push({
        id: `f_${bandIndex}_${suffix}`,
        type,
        x: Math.max(-WORLD_HALF_WIDTH + 3.5, Math.min(WORLD_HALF_WIDTH - 3.5, cx + side * (7.2 + extraOffset * 0.6))),
        z,
        radius: 2.65,
        halfW: 2.4,
        halfD: 2.4,
        height: 5.2 + rng3 * 1.4,
        side,
      });
    }
  };

  placeOnSide(primaryType, sideA, (rng2 - 0.5) * 4.2, rng3 * 2.2, 'a');

  // 75% chance for a complementary landmark on the opposite flank so the horizon stays rich
  if (rng3 > 0.25) {
    const secondaryPool = hash2d(bandIndex * 7.41, 29.5);
    const secondaryType: VoxelObstacleType =
      primaryType === 'waterfall' ? 'mountain' : pickType(secondaryPool);
    placeOnSide(
      secondaryType,
      sideA === 1 ? -1 : 1,
      (secondaryPool - 0.5) * 5.0 + 3.2,
      secondaryPool * 2.6,
      'b',
    );
  }

  // Keep a small sanity guarantee: never leave both sides blocking inside |x - pathX| < 2.3
  return obstacles.filter((o) => Math.abs(o.x - pathX) >= o.radius + 1.0 || o.type === 'waterfall');
}

/** Smooth terraced voxel ground height in world units (heroes stand flush on top). */
export function voxelGroundHeightAt(wx: number, wz: number): number {
  const pathX = valleyCenterX(wz);
  const distFromPath = Math.abs(wx - pathX);
  // Flat-ish navigable center valley, gentle rising terraced hills along far edges
  const bankFactor = Math.max(0, Math.min(1, (distFromPath - 5.2) / 9.5));
  const noise =
    Math.sin(wx * 0.19) * Math.cos(wz * 0.17) * 1.3 +
    Math.sin((wx + wz) * 0.28) * 0.55;
  const rawStep = Math.round((noise * (0.2 + bankFactor * 1.65) + bankFactor * bankFactor * 3.1));
  const clampedStep = Math.max(0, Math.min(4, rawStep));
  return clampedStep * 0.55;
}

/**
 * Computes smooth lateral steering push away from obstacles (mountains, walls, lava pools,
 * waterfall basins) so heroes curve naturally around hazards instead of clipping through them.
 */
export function computeObstacleAvoidance(
  x: number,
  z: number,
  obstacles: readonly VoxelObstacle[],
  margin = 1.05,
): {x: number; z: number} {
  let pushX = 0;
  let pushZ = 0;
  const pathCenter = valleyCenterX(z);

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const safeR = o.radius + margin;
    const dx = x - o.x;
    const dz = z - o.z;
    const dist = Math.hypot(dx, dz);
    if (dist < safeR) {
      const strength = (safeR - dist) / safeR;
      const nx = dist > 0.001 ? dx / dist : x >= pathCenter ? 1 : -1;
      const nz = dist > 0.001 ? dz / dist : -1;
      // Bias push toward the open valley center so heroes glide cleanly around the side
      const towardPath = pathCenter >= o.x ? 1 : -1;
      pushX += (nx * 0.55 + towardPath * 0.75) * strength * 3.2;
      pushZ += nz * 0.25 * strength;
    }
  }

  return {x: pushX, z: pushZ};
}

/**
 * Samples multiple active sky-impact craters simultaneously so biome infection
 * spreads outward organically from every meteor/comet/spore/bolt strike site.
 */
export function sampleMultiCraterInfection(
  worldX: number,
  worldZ: number,
  craters: readonly InfectionCrater[],
  frontierWidth = 2.6,
): MultiCraterSample {
  let infected = false;
  let maxFrontier = 0;

  for (let i = 0; i < craters.length; i++) {
    const c = craters[i];
    if (!c.active) continue;
    const dx = worldX - c.x;
    const dz = worldZ - c.z;
    const wobble =
      Math.sin(worldX * 0.42 + c.seedOffset) * 1.15 +
      Math.cos(worldZ * 0.38 - c.seedOffset * 0.8) * 1.15 +
      Math.sin((worldX + worldZ) * 0.24 + c.seedOffset * 1.2) * 0.85;
    const d = Math.hypot(dx, dz) + wobble;

    if (d <= c.radius) {
      infected = true;
      const edge = c.radius - d;
      if (edge < frontierWidth) {
        const f = 1 - edge / frontierWidth;
        if (f > maxFrontier) maxFrontier = f;
      }
    } else {
      const ahead = d - c.radius;
      if (ahead < 0.9) {
        const f = (1 - ahead / 0.9) * 0.48;
        if (f > maxFrontier) maxFrontier = f;
      }
    }
  }

  return {infected, frontier: maxFrontier};
}

export function isMultiCraterComplete(craters: readonly InfectionCrater[]): boolean {
  if (craters.length === 0) return true;
  for (let i = 0; i < craters.length; i++) {
    if (craters[i].radius < craters[i].maxRadius) return false;
  }
  return true;
}

/** Returns the shortest signed angular delta from `from` to `to` in [-PI, PI]. */
export function shortestAngleDelta(from: number, to: number): number {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

/** Frame-rate independent shortest-arc yaw interpolation. */
export function lerpAngle(from: number, to: number, alpha: number): number {
  return from + shortestAngleDelta(from, to) * alpha;
}

/**
 * Determines whether the recycled instanced terrain buffer needs to be rewritten.
 * Avoids rebuilding ~2,000 instance matrices every frame when the party is standing
 * still in combat and no biome infection wave is active.
 */
export function shouldRebuildTerrain(
  currentStartZ: number,
  lastStartZ: number | null,
  hasActiveTransition: boolean,
  forceDirty: boolean,
): boolean {
  if (forceDirty) return true;
  if (lastStartZ === null) return true;
  if (currentStartZ !== lastStartZ) return true;
  return hasActiveTransition;
}

