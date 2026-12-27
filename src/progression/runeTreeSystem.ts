import {
  RUNE_TREE_NODES,
  RUNE_TREE_RESET_REFUND_RATE,
  runeTreeNodeCost,
  type RuneTreeNodeDef,
} from '../config/runeTree';
import type {GameSaveData} from '../core/types';

export interface AccountRuneTreeBonuses {
  atkPct: number;
  defPct: number;
  hpPct: number;
  critChance: number;
  critDmg: number;
  spdFlat: number;
  goldPct: number;
  xpPct: number;
  runeStonePct: number;
  cubeXpPct: number;
  offlinePct: number;
}

export function createInitialRuneTree(): Record<string, number> {
  return {};
}

export function sanitizeRuneTree(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const node of RUNE_TREE_NODES) {
    const val = Math.floor(Number(src[node.id]) || 0);
    if (val > 0) {
      out[node.id] = Math.min(node.maxLevel, val);
    }
  }
  return out;
}

export function getRuneTreeNodeLevel(
  runeTree: Record<string, number> | undefined,
  nodeId: RuneTreeNodeDef['id'],
): number {
  if (!runeTree) return 0;
  const def = RUNE_TREE_NODES.find((n) => n.id === nodeId);
  const raw = Math.max(0, Math.floor(Number(runeTree[nodeId]) || 0));
  return def ? Math.min(def.maxLevel, raw) : raw;
}

export function isRuneTreeNodeUnlocked(
  runeTree: Record<string, number> | undefined,
  node: RuneTreeNodeDef,
): boolean {
  if (!node.requires) return true;
  return getRuneTreeNodeLevel(runeTree, node.requires.nodeId) >= node.requires.level;
}

export function getAccountRuneTreeBonuses(
  save: Pick<GameSaveData, 'runeTree'> | undefined,
): AccountRuneTreeBonuses {
  const out: AccountRuneTreeBonuses = {
    atkPct: 0,
    defPct: 0,
    hpPct: 0,
    critChance: 0,
    critDmg: 0,
    spdFlat: 0,
    goldPct: 0,
    xpPct: 0,
    runeStonePct: 0,
    cubeXpPct: 0,
    offlinePct: 0,
  };
  const tree = save?.runeTree;
  if (!tree) return out;
  for (const node of RUNE_TREE_NODES) {
    const lvl = getRuneTreeNodeLevel(tree, node.id);
    if (lvl <= 0) continue;
    for (const [key, perLvl] of Object.entries(node.perLevel)) {
      if (typeof perLvl === 'number') {
        out[key as keyof AccountRuneTreeBonuses] += perLvl * lvl;
      }
    }
  }
  return out;
}

export function getRuneTreeTotalRanks(runeTree: Record<string, number> | undefined): number {
  if (!runeTree) return 0;
  return RUNE_TREE_NODES.reduce((sum, node) => sum + getRuneTreeNodeLevel(runeTree, node.id), 0);
}

export function getRuneTreeResetRefund(runeTree: Record<string, number> | undefined): {
  ranks: number;
  totalSpent: number;
  refundStones: number;
} {
  let ranks = 0;
  let totalSpent = 0;
  for (const node of RUNE_TREE_NODES) {
    const lvl = getRuneTreeNodeLevel(runeTree, node.id);
    for (let i = 0; i < lvl; i++) {
      ranks += 1;
      totalSpent += runeTreeNodeCost(node, i);
    }
  }
  return {
    ranks,
    totalSpent,
    refundStones: Math.floor(totalSpent * RUNE_TREE_RESET_REFUND_RATE),
  };
}

export function canUpgradeRuneTreeNode(
  runeTree: Record<string, number> | undefined,
  runeStones: number,
  nodeId: RuneTreeNodeDef['id'],
): {
  ok: boolean;
  reason?: 'missing' | 'locked' | 'maxed' | 'cost';
  cost: number;
  currentLevel: number;
  node?: RuneTreeNodeDef;
} {
  const node = RUNE_TREE_NODES.find((n) => n.id === nodeId);
  if (!node) return {ok: false, reason: 'missing', cost: 0, currentLevel: 0};
  const currentLevel = getRuneTreeNodeLevel(runeTree, node.id);
  if (!isRuneTreeNodeUnlocked(runeTree, node)) {
    return {ok: false, reason: 'locked', cost: runeTreeNodeCost(node, currentLevel), currentLevel, node};
  }
  if (currentLevel >= node.maxLevel) {
    return {ok: false, reason: 'maxed', cost: 0, currentLevel, node};
  }
  const cost = runeTreeNodeCost(node, currentLevel);
  if (runeStones < cost) {
    return {ok: false, reason: 'cost', cost, currentLevel, node};
  }
  return {ok: true, cost, currentLevel, node};
}
