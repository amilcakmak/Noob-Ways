import {BALANCE} from '../config/balance';
import {ENEMY_TYPES} from '../config/enemies';
import {SeededRng, hashString} from '../core/rng';
import type {EnemyType} from '../core/types';

export interface DungeonProp {
  kind: 'pillar' | 'torch' | 'crystal' | 'barrel' | 'door' | 'banner' | 'statue';
  x: number;
  z: number;
  rotY: number;
  scale: number;
  colorIdx: number;
}

export interface DungeonLayout {
  floor: number;
  seed: number;
  width: number;
  length: number;
  corridorWidth: number;
  isBossFloor: boolean;
  isMajorBossFloor: boolean;
  props: DungeonProp[];
  enemyCount: number;
  enemyTypes: EnemyType[];
}

export function isBossFloor(floor: number): boolean {
  return floor > 0 && floor % BALANCE.bossEveryFloors === 0;
}

export function isMajorBossFloor(floor: number): boolean {
  return floor > 0 && floor % BALANCE.majorBossEveryFloors === 0;
}

export function generateDungeonLayout(floor: number, baseSeed = 20261222): DungeonLayout {
  const f = Math.max(1, Math.floor(floor));
  const seed = hashString(`noobs_ways_floor_${baseSeed}_${f}`);
  const rng = new SeededRng(seed);
  const boss = isBossFloor(f);
  const majorBoss = isMajorBossFloor(f);

  const width = boss ? 13 : 10.5;
  const length = boss ? 26 : 22;
  const corridorWidth = width - 1.2;

  const props: DungeonProp[] = [];

  // Flanking stone pillars with torches along the hall
  const zStations = [-8, -3, 2, 7];
  for (const z of zStations) {
    for (const side of [-1, 1]) {
      const px = side * (width * 0.5 - 0.85);
      props.push({kind: 'pillar', x: px, z, rotY: 0, scale: rng.range(0.95, 1.08), colorIdx: rng.int(0, 2)});
      props.push({kind: 'torch', x: px - side * 0.55, z, rotY: side > 0 ? Math.PI : 0, scale: 1, colorIdx: 0});
      if (rng.chance(0.55)) {
        props.push({
          kind: 'crystal',
          x: px - side * 0.25,
          z: z + rng.range(1.6, 2.4),
          rotY: rng.range(0, Math.PI * 2),
          scale: rng.range(0.75, 1.35),
          colorIdx: rng.int(0, 2),
        });
      }
      if (rng.chance(0.4)) {
        props.push({
          kind: 'banner',
          x: side * (width * 0.5 - 0.15),
          z: z + 2.5,
          rotY: side > 0 ? -Math.PI / 2 : Math.PI / 2,
          scale: 1,
          colorIdx: boss ? 1 : 0,
        });
      }
    }
  }

  // Far archway door leading to next floor
  props.push({kind: 'door', x: 0, z: -length * 0.48, rotY: 0, scale: boss ? 1.25 : 1, colorIdx: boss ? 1 : 0});

  // Back corridor props
  props.push({kind: 'barrel', x: -width * 0.36, z: 5.2, rotY: rng.range(0, Math.PI), scale: 0.95, colorIdx: 0});
  props.push({kind: 'barrel', x: width * 0.36, z: 4.5, rotY: rng.range(0, Math.PI), scale: 0.85, colorIdx: 1});

  if (boss) {
    props.push({kind: 'statue', x: -4.2, z: -8.6, rotY: 0.5, scale: 1.2, colorIdx: majorBoss ? 1 : 0});
    props.push({kind: 'statue', x: 4.2, z: -8.6, rotY: -0.5, scale: 1.2, colorIdx: majorBoss ? 1 : 0});
  }

  // Centralized enemy composition:
  // - Normal floors: strictly BALANCE.normalEnemyMin..normalEnemyMax (1..4)
  // - Boss & major boss floors: strictly 1 mandatory boss + BALANCE.bossHelperCount normal helpers (5 total)
  const normalPool: EnemyType[] =
    f < 4
      ? ['goblin', 'skeleton', 'slime']
      : f < 10
        ? ['goblin', 'skeleton', 'orc', 'slime', 'dark_mage']
        : ENEMY_TYPES.filter((t) => t !== 'elite');

  let enemyCount: number;
  const enemyTypes: EnemyType[] = [];
  if (boss || majorBoss) {
    enemyCount = BALANCE.bossTotalEnemies;
    enemyTypes.push('elite');
    const helperPool: EnemyType[] = majorBoss
      ? ['dark_mage', 'undead_warrior', 'dungeon_beast', 'orc']
      : normalPool;
    for (let i = 0; i < BALANCE.bossHelperCount; i++) {
      enemyTypes.push(rng.pick(helperPool));
    }
  } else {
    const maxForFloor = Math.min(BALANCE.normalEnemyMax, Math.max(BALANCE.normalEnemyMin, 2 + Math.floor(f / 6)));
    const minForFloor = f <= 2 ? Math.min(maxForFloor, 2) : BALANCE.normalEnemyMin;
    enemyCount = rng.int(minForFloor, maxForFloor);
    for (let i = 0; i < enemyCount; i++) {
      enemyTypes.push(rng.pick(normalPool));
    }
    if (f >= 12 && enemyTypes.length > 0 && rng.chance(0.28)) {
      enemyTypes[0] = 'elite';
    }
  }

  return {
    floor: f,
    seed,
    width,
    length,
    corridorWidth,
    isBossFloor: boss,
    isMajorBossFloor: majorBoss,
    props,
    enemyCount,
    enemyTypes,
  };
}
