import {describe, expect, it} from 'vitest';
import {
  VOXEL_WORLD_BIOMES,
  WORLD_BAND_LENGTH,
  biomeForFloor,
  biomeIndexForFloor,
  computeObstacleAvoidance,
  generateObstaclesForBand,
  isMultiCraterComplete,
  lerpAngle,
  nextWorldBiomeIndex,
  sampleMultiCraterInfection,
  shortestAngleDelta,
  shouldRebuildTerrain,
  valleyCenterX,
  voxelGroundHeightAt,
  type InfectionCrater,
} from '../rendering/voxelWorldLogic';

describe('Open Voxel World biome & cataclysm definitions', () => {
  it('defines 5 distinct biomes each with its own sky-impact cataclysm signature', () => {
    expect(VOXEL_WORLD_BIOMES.length).toBe(5);
    const cataclysms = new Set(VOXEL_WORLD_BIOMES.map((b) => b.cataclysm));
    expect(cataclysms.size).toBe(5);
    expect(VOXEL_WORLD_BIOMES[1].id).toBe('crimson');
    expect(VOXEL_WORLD_BIOMES[1].cataclysm).toBe('meteors');
    expect(VOXEL_WORLD_BIOMES[2].cataclysm).toBe('cryo_comets');
    expect(VOXEL_WORLD_BIOMES[0].cataclysm).toBe('spore_pods');
    expect(VOXEL_WORLD_BIOMES[3].cataclysm).toBe('solar_strikes');
    expect(VOXEL_WORLD_BIOMES[4].cataclysm).toBe('arcane_bolts');
  });

  it('maps dungeon floors deterministically across biome bands and wraps cleanly', () => {
    expect(biomeIndexForFloor(1)).toBe(0);
    expect(biomeIndexForFloor(10)).toBe(0);
    expect(biomeIndexForFloor(11)).toBe(1);
    expect(biomeForFloor(21).id).toBe('tundra');
    expect(biomeForFloor(31).id).toBe('desert');
    expect(biomeForFloor(41).id).toBe('amethyst');
    expect(biomeIndexForFloor(51)).toBe(0);
    expect(nextWorldBiomeIndex(4)).toBe(0);
  });
});

describe('Open Voxel World procedural obstacles and steering', () => {
  it('generates mountains, walls, lava pools, and waterfalls across bands without blocking valley center', () => {
    const seenTypes = new Set<string>();
    for (let band = -60; band <= 20; band++) {
      const obs = generateObstaclesForBand(band);
      const bandCenter = valleyCenterX(band * WORLD_BAND_LENGTH);
      for (const o of obs) {
        seenTypes.add(o.type);
        if (o.type !== 'waterfall') {
          expect(Math.abs(o.x - bandCenter)).toBeGreaterThanOrEqual(o.radius + 0.9);
        }
      }
    }
    expect(seenTypes.has('mountain')).toBe(true);
    expect(seenTypes.has('wall')).toBe(true);
    expect(seenTypes.has('lava_pool')).toBe(true);
    expect(seenTypes.has('waterfall')).toBe(true);
  });

  it('pushes actors away from nearby obstacles toward open valley center', () => {
    const obs = [
      {
        id: 'lava_test',
        type: 'lava_pool' as const,
        x: 3.0,
        z: -10,
        radius: 2.3,
        halfW: 2.3,
        halfD: 2.3,
        height: 0.2,
        side: 1 as const,
      },
    ];
    const nearPush = computeObstacleAvoidance(2.2, -10, obs, 1.2);
    expect(Math.abs(nearPush.x)).toBeGreaterThan(0.1);

    const farPush = computeObstacleAvoidance(-10, -10, obs, 1.2);
    expect(farPush.x).toBe(0);
    expect(farPush.z).toBe(0);
  });

  it('keeps terraced valley ground height bounded and flush for actors', () => {
    for (let z = -100; z <= 40; z += 5) {
      const cx = valleyCenterX(z);
      const hCenter = voxelGroundHeightAt(cx, z);
      const hEdge = voxelGroundHeightAt(cx + 15, z);
      expect(hCenter).toBeGreaterThanOrEqual(0);
      expect(hEdge).toBeGreaterThanOrEqual(hCenter);
      expect(hEdge).toBeLessThanOrEqual(2.5);
    }
  });
});

describe('Multi-origin sky-impact infection wave math', () => {
  it('merges expanding infection craters simultaneously from multiple impact points', () => {
    const craters: InfectionCrater[] = [
      {x: -6, z: -12, radius: 5, maxRadius: 20, seedOffset: 0.5, active: true},
      {x: 6, z: -12, radius: 5, maxRadius: 20, seedOffset: 1.8, active: true},
    ];

    expect(sampleMultiCraterInfection(-6, -12, craters).infected).toBe(true);
    expect(sampleMultiCraterInfection(6, -12, craters).infected).toBe(true);
    expect(sampleMultiCraterInfection(0, -35, craters).infected).toBe(false);
    expect(isMultiCraterComplete(craters)).toBe(false);

    craters[0].radius = 22;
    craters[1].radius = 22;
    expect(isMultiCraterComplete(craters)).toBe(true);
    expect(sampleMultiCraterInfection(0, -12, craters).infected).toBe(true);
  });
});

describe('Steering angle wrapping and terrain dirty optimization', () => {
  it('interpolates yaw along the shortest angular arc across the +/-PI boundary', () => {
    const delta = shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1);
    expect(delta).toBeCloseTo(0.2, 5);

    const mid = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
    expect(mid).toBeCloseTo(Math.PI, 5);
  });

  it('skips redundant terrain rebuilds when standing still with no active biome wave', () => {
    expect(shouldRebuildTerrain(-44, null, false, false)).toBe(true);
    expect(shouldRebuildTerrain(-44, -44, false, false)).toBe(false);
    expect(shouldRebuildTerrain(-45, -44, false, false)).toBe(true);
    expect(shouldRebuildTerrain(-44, -44, true, false)).toBe(true);
    expect(shouldRebuildTerrain(-44, -44, false, true)).toBe(true);
  });
});

