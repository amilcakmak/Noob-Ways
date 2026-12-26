import {BALANCE} from '../config/balance';
import type {DungeonProgress} from '../core/types';

export function createInitialDungeonProgress(): DungeonProgress {
  return {
    currentFloor: 1,
    highestFloor: 1,
    lastSuccessFloor: 1,
    consecutiveDefeats: 0,
    totalVictories: 0,
    totalDefeats: 0,
    recentHistory: [],
    milestoneClaimedFloors: [],
  };
}

export function applyFloorVictory(progress: DungeonProgress, now = Date.now()): DungeonProgress {
  const cleared = progress.currentFloor;
  const nextFloor = cleared + 1;
  return {
    ...progress,
    currentFloor: nextFloor,
    highestFloor: Math.max(progress.highestFloor, nextFloor),
    lastSuccessFloor: Math.max(progress.lastSuccessFloor, cleared),
    consecutiveDefeats: 0,
    totalVictories: progress.totalVictories + 1,
    recentHistory: [{floor: cleared, won: true, timestamp: now}, ...progress.recentHistory].slice(0, 25),
  };
}

export function applyFloorDefeat(progress: DungeonProgress, now = Date.now()): {
  progress: DungeonProgress;
  retreatedTo: number;
  heavyRetreat: boolean;
} {
  const nextDefeats = progress.consecutiveDefeats + 1;
  const heavyRetreat = nextDefeats >= BALANCE.heavyRetreatThreshold;
  const retreatStep = heavyRetreat ? BALANCE.heavyRetreatFloors : BALANCE.normalRetreatFloors;
  const retreatedTo = Math.max(1, progress.currentFloor - retreatStep);

  return {
    retreatedTo,
    heavyRetreat,
    progress: {
      ...progress,
      currentFloor: retreatedTo,
      consecutiveDefeats: heavyRetreat ? 0 : nextDefeats,
      totalDefeats: progress.totalDefeats + 1,
      recentHistory: [{floor: progress.currentFloor, won: false, timestamp: now}, ...progress.recentHistory].slice(0, 25),
    },
  };
}

export function getUnclaimedMilestoneFloor(progress: DungeonProgress): number | null {
  const maxMilestone = Math.floor(progress.lastSuccessFloor / BALANCE.milestoneAdEveryFloors) * BALANCE.milestoneAdEveryFloors;
  if (maxMilestone < BALANCE.milestoneAdEveryFloors) return null;
  for (let m = BALANCE.milestoneAdEveryFloors; m <= maxMilestone; m += BALANCE.milestoneAdEveryFloors) {
    if (!progress.milestoneClaimedFloors.includes(m)) return m;
  }
  return null;
}
