export type VoxelBiomeId = 'meadow' | 'crimson' | 'desert' | 'tundra' | 'amethyst';

export interface VoxelBiomePalette {
  id: VoxelBiomeId;
  nameTr: string;
  nameEn: string;
  skyColor: number;
  fogColor: number;
  topA: number;
  topB: number;
  sideColor: number;
  deepColor: number;
  frontierGlow: number;
  propPrimary: number;
  propSecondary: number;
  particleColor: number;
}

export const VOXEL_BIOMES: readonly VoxelBiomePalette[] = [
  {
    id: 'meadow',
    nameTr: 'Zümrüt Çayır',
    nameEn: 'Emerald Meadow',
    skyColor: 0x1a2638,
    fogColor: 0x1a2638,
    topA: 0x4ca64c,
    topB: 0x3b8f42,
    sideColor: 0x6f5138,
    deepColor: 0x464a52,
    frontierGlow: 0xa3f76c,
    propPrimary: 0x5c3e26,
    propSecondary: 0x2d7f37,
    particleColor: 0x77dd66,
  },
  {
    id: 'crimson',
    nameTr: 'Kızıl Enfeksiyon',
    nameEn: 'Crimson Infection',
    skyColor: 0x261018,
    fogColor: 0x261018,
    topA: 0x9b2238,
    topB: 0x75172b,
    sideColor: 0x3c1f29,
    deepColor: 0x24141d,
    frontierGlow: 0xff5a6f,
    propPrimary: 0x4f1321,
    propSecondary: 0xd93f56,
    particleColor: 0xff5566,
  },
  {
    id: 'desert',
    nameTr: 'Güneş Çölü',
    nameEn: 'Sunlit Dunes',
    skyColor: 0x2c231a,
    fogColor: 0x2c231a,
    topA: 0xd9b36c,
    topB: 0xc59a54,
    sideColor: 0xa3783d,
    deepColor: 0x6c5438,
    frontierGlow: 0xffe484,
    propPrimary: 0x3a8448,
    propSecondary: 0xe8c97d,
    particleColor: 0xf4cf73,
  },
  {
    id: 'tundra',
    nameTr: 'Buzul Tundra',
    nameEn: 'Glacial Tundra',
    skyColor: 0x162436,
    fogColor: 0x162436,
    topA: 0xddebf7,
    topB: 0xb7d4ec,
    sideColor: 0x5a7c9e,
    deepColor: 0x364a63,
    frontierGlow: 0x7ce2ff,
    propPrimary: 0x4e667e,
    propSecondary: 0x68b7e8,
    particleColor: 0x9be7ff,
  },
  {
    id: 'amethyst',
    nameTr: 'Ametist Kanyonu',
    nameEn: 'Amethyst Canyon',
    skyColor: 0x1d1330,
    fogColor: 0x1d1330,
    topA: 0x6942a8,
    topB: 0x513189,
    sideColor: 0x312149,
    deepColor: 0x1d152e,
    frontierGlow: 0xd580ff,
    propPrimary: 0x3f266b,
    propSecondary: 0xb968f5,
    particleColor: 0xcf84ff,
  },
];

export interface InfectionWaveState {
  originX: number;
  originZ: number;
  radius: number;
  maxRadius: number;
  seedOffset: number;
  active: boolean;
}

/**
 * Deterministic organic distance from the infection wave origin so the frontier
 * creeps across the voxel chunk grid unevenly like a living corruption spread.
 */
export function infectionWaveDistance(
  gridX: number,
  gridZ: number,
  wave: InfectionWaveState,
): number {
  const dx = gridX - wave.originX;
  const dz = gridZ - wave.originZ;
  const baseDist = Math.hypot(dx, dz);
  const wobble =
    Math.sin(gridX * 0.41 + wave.seedOffset) * 1.45 +
    Math.cos(gridZ * 0.37 - wave.seedOffset * 0.7) * 1.45 +
    Math.sin((gridX + gridZ) * 0.23 + wave.seedOffset * 1.3) * 1.1;
  return baseDist + wobble;
}

export interface InfectionBlockSample {
  infected: boolean;
  /** 0..1 intensity of frontier pop/glow right along the moving edge */
  frontier: number;
}

export function sampleBlockInfection(
  gridX: number,
  gridZ: number,
  wave: InfectionWaveState,
  frontierWidth = 2.1,
): InfectionBlockSample {
  if (!wave.active) return {infected: false, frontier: 0};
  const d = infectionWaveDistance(gridX, gridZ, wave);
  if (d <= wave.radius) {
    const edgeDist = wave.radius - d;
    const frontier = edgeDist < frontierWidth ? 1 - edgeDist / frontierWidth : 0;
    return {infected: true, frontier};
  }
  const aheadDist = d - wave.radius;
  const frontier = aheadDist < 0.75 ? (1 - aheadDist / 0.75) * 0.5 : 0;
  return {infected: false, frontier};
}

export function nextBiomeIndex(currentIndex: number): number {
  return (currentIndex + 1) % VOXEL_BIOMES.length;
}
