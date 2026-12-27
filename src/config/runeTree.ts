export type RuneTreeBranch = 'combat' | 'wealth' | 'growth' | 'offline';

export interface RuneTreeNodeDef {
  id:
    | 'might_aura'
    | 'iron_bastion'
    | 'precision_sigil'
    | 'gold_find'
    | 'rune_sense'
    | 'xp_gain'
    | 'cube_affinity'
    | 'offline_harvest'
    | 'swift_march';
  branch: RuneTreeBranch;
  nameKey: string;
  descKey: string;
  maxLevel: number;
  baseCost: number;
  costScale: number;
  requires?: {nodeId: RuneTreeNodeDef['id']; level: number};
  perLevel: {
    atkPct?: number;
    defPct?: number;
    hpPct?: number;
    critChance?: number;
    critDmg?: number;
    spdFlat?: number;
    goldPct?: number;
    xpPct?: number;
    runeStonePct?: number;
    cubeXpPct?: number;
    offlinePct?: number;
  };
}

export const RUNE_TREE_BRANCHES: RuneTreeBranch[] = ['combat', 'wealth', 'growth', 'offline'];

export const RUNE_TREE_RESET_REFUND_RATE = 0.85;

export const RUNE_TREE_NODES: RuneTreeNodeDef[] = [
  // Combat Branch
  {
    id: 'might_aura',
    branch: 'combat',
    nameKey: 'rt_might_aura',
    descKey: 'rt_might_aura_d',
    maxLevel: 15,
    baseCost: 8,
    costScale: 1.38,
    perLevel: {atkPct: 0.04},
  },
  {
    id: 'iron_bastion',
    branch: 'combat',
    nameKey: 'rt_iron_bastion',
    descKey: 'rt_iron_bastion_d',
    maxLevel: 12,
    baseCost: 12,
    costScale: 1.4,
    requires: {nodeId: 'might_aura', level: 2},
    perLevel: {defPct: 0.05, hpPct: 0.05},
  },
  {
    id: 'precision_sigil',
    branch: 'combat',
    nameKey: 'rt_precision_sigil',
    descKey: 'rt_precision_sigil_d',
    maxLevel: 10,
    baseCost: 16,
    costScale: 1.42,
    requires: {nodeId: 'iron_bastion', level: 2},
    perLevel: {critChance: 0.015, critDmg: 0.06},
  },

  // Wealth Branch
  {
    id: 'gold_find',
    branch: 'wealth',
    nameKey: 'rt_gold_find',
    descKey: 'rt_gold_find_d',
    maxLevel: 15,
    baseCost: 6,
    costScale: 1.36,
    perLevel: {goldPct: 0.06},
  },
  {
    id: 'rune_sense',
    branch: 'wealth',
    nameKey: 'rt_rune_sense',
    descKey: 'rt_rune_sense_d',
    maxLevel: 10,
    baseCost: 12,
    costScale: 1.4,
    requires: {nodeId: 'gold_find', level: 2},
    perLevel: {runeStonePct: 0.06},
  },

  // Growth Branch
  {
    id: 'xp_gain',
    branch: 'growth',
    nameKey: 'rt_xp_gain',
    descKey: 'rt_xp_gain_d',
    maxLevel: 15,
    baseCost: 6,
    costScale: 1.36,
    perLevel: {xpPct: 0.06},
  },
  {
    id: 'cube_affinity',
    branch: 'growth',
    nameKey: 'rt_cube_affinity',
    descKey: 'rt_cube_affinity_d',
    maxLevel: 10,
    baseCost: 12,
    costScale: 1.4,
    requires: {nodeId: 'xp_gain', level: 2},
    perLevel: {cubeXpPct: 0.08},
  },

  // Command / Offline Branch
  {
    id: 'offline_harvest',
    branch: 'offline',
    nameKey: 'rt_offline_harvest',
    descKey: 'rt_offline_harvest_d',
    maxLevel: 12,
    baseCost: 8,
    costScale: 1.38,
    perLevel: {offlinePct: 0.08},
  },
  {
    id: 'swift_march',
    branch: 'offline',
    nameKey: 'rt_swift_march',
    descKey: 'rt_swift_march_d',
    maxLevel: 10,
    baseCost: 14,
    costScale: 1.42,
    requires: {nodeId: 'offline_harvest', level: 2},
    perLevel: {spdFlat: 2},
  },
];

export function runeTreeNodeCost(node: RuneTreeNodeDef, currentLevel: number): number {
  const lvl = Math.max(0, Math.floor(currentLevel));
  return Math.max(1, Math.round(node.baseCost * Math.pow(node.costScale, lvl)));
}
