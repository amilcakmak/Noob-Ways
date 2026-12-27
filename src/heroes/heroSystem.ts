import {
  BALANCE,
  heroGoldRequired,
  heroXpRequired,
  skillNodeUpgradeCost,
  starStatMultiplier,
  starUpgradeCost,
} from '../config/balance';
import {HERO_BOX_RARITY_WEIGHTS} from '../config/equipment';
import {HERO_DEFINITIONS, HERO_IDS} from '../config/heroes';
import {PET_DEFINITIONS, petBonusScale} from '../config/pets';
import {SeededRng} from '../core/rng';
import type {
  EquipmentItem,
  GameSaveData,
  HeroId,
  HeroState,
  Rarity,
  RelicEffect,
  SkillTreeNodeDef,
  StatBlock,
} from '../core/types';
import {clamp} from '../core/utils';

export function createInitialHeroes(): Record<HeroId, HeroState> {
  const result = {} as Record<HeroId, HeroState>;
  for (const id of HERO_IDS) {
    const def = HERO_DEFINITIONS[id];
    result[id] = {
      id,
      unlocked: def.starterUnlocked,
      level: 1,
      xp: 0,
      stars: 1,
      shards: 0,
      skillLevels: {},
      equipment: {
        weapon: null,
        helmet: null,
        chest: null,
        gloves: null,
        boots: null,
        ring: null,
        necklace: null,
      },
    };
  }
  return result;
}

export function getHeroSkillTreeModifiers(hero: HeroState) {
  const def = HERO_DEFINITIONS[hero.id];
  const mod = {
    patk_pct: 0,
    matk_pct: 0,
    hp_pct: 0,
    def_pct: 0,
    spd_flat: 0,
    crit_chance: 0,
    crit_dmg: 0,
    heal_power: 0,
    cdr: 0,
    status_power: 0,
    ult_power: 0,
  };
  for (const node of def.skillTree) {
    const lvl = hero.skillLevels[node.id] ?? 0;
    if (lvl > 0) {
      mod[node.stat] += node.perLevel * lvl;
    }
  }
  return mod;
}

export function getActivePetBonuses(save: GameSaveData) {
  const empty = {atkPct: 0, defPct: 0, hpPct: 0, goldPct: 0, xpPct: 0, offlinePct: 0};
  if (!save.activePetId) return empty;
  const petState = save.pets[save.activePetId];
  const petDef = PET_DEFINITIONS.find((p) => p.id === save.activePetId);
  if (!petState?.unlocked || !petDef) return empty;
  const scale = petBonusScale(petState.level);
  return {
    atkPct: (petDef.bonuses.atkPct ?? 0) * scale,
    defPct: (petDef.bonuses.defPct ?? 0) * scale,
    hpPct: (petDef.bonuses.hpPct ?? 0) * scale,
    goldPct: (petDef.bonuses.goldPct ?? 0) * scale,
    xpPct: (petDef.bonuses.xpPct ?? 0) * scale,
    offlinePct: (petDef.bonuses.offlinePct ?? 0) * scale,
  };
}

export function computeItemEffectiveStats(item: EquipmentItem): Partial<Omit<StatBlock, 'hp'>> {
  const mult = 1 + item.upgradeLevel * BALANCE.equipmentUpgradeStatScale;
  const out: Partial<Omit<StatBlock, 'hp'>> = {};
  const add = (k: keyof Omit<StatBlock, 'hp'>, v: number) => {
    out[k] = (out[k] ?? 0) + v;
  };
  for (const [k, v] of Object.entries(item.baseStats)) {
    const key = k as keyof Omit<StatBlock, 'hp'>;
    if (typeof v === 'number') {
      const isPct = key === 'critChance' || key === 'critDmg' || key === 'dodgeChance' || key === 'blockChance' || key === 'healPower' || key === 'effectRes';
      add(key, isPct ? v * (1 + item.upgradeLevel * 0.05) : v * mult);
    }
  }
  for (const af of item.affixes) {
    const isPct = af.stat === 'critChance' || af.stat === 'critDmg' || af.stat === 'dodgeChance' || af.stat === 'blockChance' || af.stat === 'healPower' || af.stat === 'effectRes';
    add(af.stat, isPct ? af.value * (1 + item.upgradeLevel * 0.03) : af.value * (1 + item.upgradeLevel * 0.08));
  }
  if (item.rune) {
    add(item.rune.stat, item.rune.value);
  }
  return out;
}

export function computeHeroStats(hero: HeroState, save: GameSaveData): {
  stats: StatBlock;
  relics: RelicEffect[];
  cdr: number;
  statusPower: number;
  ultPower: number;
} {
  const def = HERO_DEFINITIONS[hero.id];
  const l = Math.max(1, hero.level) - 1;
  const starMult = starStatMultiplier(hero.stars);
  const tree = getHeroSkillTreeModifiers(hero);
  const pet = getActivePetBonuses(save);
  const prestigeAtk = Math.max(0, save.prestige.level) * BALANCE.prestigeAttackBonusPerLevel;

  const base: StatBlock = {
    hp: 0,
    maxHp: (def.baseStats.maxHp + def.growthPerLevel.maxHp * l) * starMult,
    patk: (def.baseStats.patk + def.growthPerLevel.patk * l) * starMult,
    matk: (def.baseStats.matk + def.growthPerLevel.matk * l) * starMult,
    def: (def.baseStats.def + def.growthPerLevel.def * l) * starMult,
    spd: def.baseStats.spd + def.growthPerLevel.spd * l,
    critChance: def.baseStats.critChance,
    critDmg: def.baseStats.critDmg,
    dodgeChance: def.baseStats.dodgeChance,
    blockChance: def.baseStats.blockChance,
    healPower: def.baseStats.healPower,
    effectRes: def.baseStats.effectRes,
  };

  // Passives
  for (const sk of def.skills) {
    if (sk.kind === 'passive' && sk.passiveBonus) {
      for (const [k, v] of Object.entries(sk.passiveBonus)) {
        const key = k as keyof StatBlock;
        if (typeof v === 'number') base[key] += v;
      }
    }
  }

  // Equipped gear + relics
  const relics: RelicEffect[] = [];
  const itemMap = new Map(save.inventory.items.map((it) => [it.id, it]));
  for (const itemId of Object.values(hero.equipment)) {
    if (!itemId) continue;
    const item = itemMap.get(itemId);
    if (!item) continue;
    const eff = computeItemEffectiveStats(item);
    for (const [k, v] of Object.entries(eff)) {
      const key = k as keyof Omit<StatBlock, 'hp'>;
      if (typeof v === 'number') base[key] += v;
    }
    if (item.relicEffect) relics.push(item.relicEffect);
  }

  // Percentage multipliers from Skill Tree + Pets + Prestige
  base.maxHp = Math.round(base.maxHp * (1 + tree.hp_pct + pet.hpPct));
  base.patk = Math.round(base.patk * (1 + tree.patk_pct + pet.atkPct + prestigeAtk));
  base.matk = Math.round(base.matk * (1 + tree.matk_pct + pet.atkPct + prestigeAtk));
  base.def = Math.round(base.def * (1 + tree.def_pct + pet.defPct));
  base.spd = Math.round(base.spd + tree.spd_flat);
  base.critChance = clamp(base.critChance + tree.crit_chance, 0, 0.95);
  base.critDmg = clamp(base.critDmg + tree.crit_dmg, 1.2, 4.5);
  base.dodgeChance = clamp(base.dodgeChance, 0, 0.65);
  base.blockChance = clamp(base.blockChance, 0, 0.7);
  base.healPower = clamp(base.healPower + tree.heal_power, 0.5, 4.0);
  base.effectRes = clamp(base.effectRes, 0, 0.85);
  base.hp = base.maxHp;

  return {
    stats: base,
    relics,
    cdr: clamp(tree.cdr, 0, 0.45),
    statusPower: 1 + tree.status_power,
    ultPower: 1 + tree.ult_power,
  };
}

export function isSkillNodeUnlocked(hero: HeroState, node: SkillTreeNodeDef): boolean {
  if (!node.requires || node.requires.length === 0) return true;
  return node.requires.every((reqId) => (hero.skillLevels[reqId] ?? 0) >= 1);
}

export function getSkillResetRefund(hero: HeroState): {points: number; goldSpent: number} {
  const def = HERO_DEFINITIONS[hero.id];
  let points = 0;
  let goldSpent = 0;
  for (const node of def.skillTree) {
    const lvl = hero.skillLevels[node.id] ?? 0;
    for (let i = 0; i < lvl; i++) {
      points += 1;
      goldSpent += skillNodeUpgradeCost(node.baseCost, node.costScale, i);
    }
  }
  return {points, goldSpent};
}

export function getHeroPower(hero: HeroState, save: GameSaveData): number {
  const {stats} = computeHeroStats(hero, save);
  return Math.round(
    stats.maxHp * 0.25 +
      Math.max(stats.patk, stats.matk) * 4.5 +
      stats.def * 3.0 +
      stats.spd * 2.2 +
      stats.critChance * 120 +
      stats.healPower * 40,
  );
}

export function canLevelUpHero(hero: HeroState, gold: number): {ok: boolean; xpCost: number; goldCost: number} {
  const xpCost = heroXpRequired(hero.level);
  const goldCost = heroGoldRequired(hero.level);
  return {
    ok: hero.unlocked && hero.level < BALANCE.maxHeroLevel && hero.xp >= xpCost && gold >= goldCost,
    xpCost,
    goldCost,
  };
}

export function canUpgradeStar(hero: HeroState, gold: number): {ok: boolean; shardsCost: number; goldCost: number} {
  const cost = starUpgradeCost(hero.stars);
  return {
    ok: hero.unlocked && hero.stars < BALANCE.maxStars && hero.shards >= cost.shards && gold >= cost.gold,
    shardsCost: cost.shards,
    goldCost: cost.gold,
  };
}

export function rollHeroBox(rng: SeededRng): {heroId: HeroId; rarity: Rarity} {
  const entries = Object.entries(HERO_BOX_RARITY_WEIGHTS).filter(([, w]) => w > 0) as [Rarity, number][];
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let r = rng.next() * total;
  let pickedRarity: Rarity = 'rare';
  for (const [rar, w] of entries) {
    r -= w;
    if (r <= 0) {
      pickedRarity = rar;
      break;
    }
  }
  const pool = HERO_IDS.filter((id) => HERO_DEFINITIONS[id].rarity === pickedRarity);
  const fallbackPool = pool.length > 0 ? pool : HERO_IDS;
  return {heroId: rng.pick(fallbackPool), rarity: pickedRarity};
}

export function getHeroEquipmentScore(item: EquipmentItem): number {
  const s = computeItemEffectiveStats(item);
  return (
    (s.maxHp ?? 0) * 0.25 +
    (s.patk ?? 0) * 3.8 +
    (s.matk ?? 0) * 3.8 +
    (s.def ?? 0) * 2.5 +
    (s.spd ?? 0) * 2.8 +
    (s.critChance ?? 0) * 300 +
    (s.critDmg ?? 0) * 140 +
    (s.dodgeChance ?? 0) * 160 +
    (s.blockChance ?? 0) * 150 +
    (s.healPower ?? 0) * 120 +
    (s.effectRes ?? 0) * 100 +
    (item.relicEffect ? 120 : 0)
  );
}

const CLASS_STAT_WEIGHTS: Record<
  HeroState['id'],
  Partial<Record<keyof Omit<StatBlock, 'hp'>, number>>
> = {
  demirkan: {maxHp: 0.3, patk: 4.8, matk: 0.4, def: 3.0, spd: 2.2, critChance: 280, critDmg: 150, blockChance: 160, dodgeChance: 90, healPower: 25, effectRes: 90},
  alin: {maxHp: 0.32, patk: 0.3, matk: 3.6, def: 2.4, spd: 3.2, critChance: 140, critDmg: 70, blockChance: 80, dodgeChance: 130, healPower: 340, effectRes: 190},
  kael: {maxHp: 0.18, patk: 4.9, matk: 0.3, def: 1.5, spd: 3.6, critChance: 420, critDmg: 220, blockChance: 50, dodgeChance: 220, healPower: 20, effectRes: 80},
  lina: {maxHp: 0.2, patk: 0.3, matk: 5.2, def: 1.6, spd: 3.0, critChance: 340, critDmg: 210, blockChance: 40, dodgeChance: 130, healPower: 40, effectRes: 150},
  boran: {maxHp: 0.52, patk: 2.2, matk: 0.3, def: 4.6, spd: 1.6, critChance: 90, critDmg: 60, blockChance: 340, dodgeChance: 90, healPower: 60, effectRes: 220},
  veyra: {maxHp: 0.2, patk: 5.0, matk: 0.5, def: 1.5, spd: 4.0, critChance: 410, critDmg: 240, blockChance: 50, dodgeChance: 260, healPower: 20, effectRes: 100},
  aurel: {maxHp: 0.38, patk: 3.2, matk: 2.2, def: 3.6, spd: 2.2, critChance: 190, critDmg: 100, blockChance: 240, dodgeChance: 110, healPower: 210, effectRes: 190},
  morvane: {maxHp: 0.26, patk: 0.4, matk: 5.0, def: 2.0, spd: 2.8, critChance: 310, critDmg: 180, blockChance: 60, dodgeChance: 120, healPower: 130, effectRes: 180},
};

export function isEquipmentCompatibleWithHero(_item: EquipmentItem, _hero: HeroState): boolean {
  // All 8 heroes can equip all 7 equipment slots without hard class lockouts.
  return true;
}

export function getHeroClassEquipmentScore(
  item: EquipmentItem,
  heroId: HeroId,
  hero?: HeroState,
  allItems?: EquipmentItem[],
): number {
  const s = computeItemEffectiveStats(item);
  const w = CLASS_STAT_WEIGHTS[heroId];
  let score = 0;

  for (const [k, rawVal] of Object.entries(s)) {
    const key = k as keyof Omit<StatBlock, 'hp'>;
    if (typeof rawVal !== 'number' || rawVal === 0) continue;
    score += rawVal * (w[key] ?? 1);
  }

  // Factor existing hero orientation (e.g., if hero is already stacked in patk vs matk)
  if (hero && allItems) {
    let existingPatk = 0;
    let existingMatk = 0;
    const itemMap = new Map(allItems.map((it) => [it.id, it]));
    for (const eqId of Object.values(hero.equipment)) {
      if (!eqId) continue;
      const eq = itemMap.get(eqId);
      if (!eq || eq.slot === item.slot) continue;
      const es = computeItemEffectiveStats(eq);
      existingPatk += es.patk ?? 0;
      existingMatk += es.matk ?? 0;
    }
    if (existingPatk > existingMatk + 10 && (s.patk ?? 0) > (s.matk ?? 0)) {
      score *= 1.05;
    } else if (existingMatk > existingPatk + 10 && (s.matk ?? 0) > (s.patk ?? 0)) {
      score *= 1.05;
    }
  }

  if (item.relicEffect) {
    const relicBonus =
      item.relicEffect.id === 'crit_heal' && (heroId === 'alin' || heroId === 'aurel')
        ? 180
        : item.relicEffect.id === 'kill_shield' && (heroId === 'boran' || heroId === 'aurel')
          ? 180
          : item.relicEffect.id === 'poison_extend' && (heroId === 'veyra' || heroId === 'morvane')
            ? 180
            : 140;
    score += relicBonus;
  }

  return score;
}

export interface StatComparisonRow {
  stat: keyof Omit<StatBlock, 'hp'>;
  current: number;
  incoming: number;
  delta: number;
  isPct: boolean;
}

const COMPARE_STAT_ORDER: (keyof Omit<StatBlock, 'hp'>)[] = [
  'maxHp',
  'patk',
  'matk',
  'def',
  'spd',
  'critChance',
  'critDmg',
  'dodgeChance',
  'blockChance',
  'healPower',
  'effectRes',
];

const PCT_STATS = new Set<keyof Omit<StatBlock, 'hp'>>([
  'critChance',
  'critDmg',
  'dodgeChance',
  'blockChance',
  'healPower',
  'effectRes',
]);

export function compareEquipmentStats(
  incoming: EquipmentItem,
  current: EquipmentItem | null,
): StatComparisonRow[] {
  const incStats = computeItemEffectiveStats(incoming);
  const curStats = current ? computeItemEffectiveStats(current) : {};
  const rows: StatComparisonRow[] = [];

  for (const stat of COMPARE_STAT_ORDER) {
    const isPct = PCT_STATS.has(stat);
    const incVal = incStats[stat] ?? 0;
    const curVal = curStats[stat] ?? 0;
    if (incVal === 0 && curVal === 0) continue;

    const incomingRounded = isPct ? Number(incVal.toFixed(3)) : Math.round(incVal);
    const currentRounded = isPct ? Number(curVal.toFixed(3)) : Math.round(curVal);
    const delta = isPct
      ? Number((incomingRounded - currentRounded).toFixed(3))
      : incomingRounded - currentRounded;

    rows.push({
      stat,
      current: currentRounded,
      incoming: incomingRounded,
      delta,
      isPct,
    });
  }

  return rows;
}

export function formatEquipStatValue(value: number, isPct: boolean): string {
  if (isPct) {
    const pct = value * 100;
    return `${Number.isInteger(Number(pct.toFixed(1))) ? Math.round(pct) : pct.toFixed(1)}%`;
  }
  return `${Math.round(value)}`;
}

