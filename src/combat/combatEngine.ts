import {
  BALANCE,
  dungeonScaleFactor,
  floorBaseGold,
  floorBaseXp,
  pvpSectionPowerFloor,
} from '../config/balance';
import {BOSS_TITLES, ENEMY_DEFINITIONS, MAJOR_BOSS_TITLES} from '../config/enemies';
import {HERO_DEFINITIONS} from '../config/heroes';
import {SeededRng, hashString} from '../core/rng';
import type {
  CombatEvent,
  CombatRewards,
  CombatState,
  CombatUnit,
  EnemyType,
  GameSaveData,
  HeroId,
  SkillDefinition,
  StatusType,
} from '../core/types';
import {clamp, safeNum} from '../core/utils';
import {generateDungeonLayout, isBossFloor, isMajorBossFloor} from '../dungeon/dungeonGenerator';
import {generateEquipment} from '../equipment/equipmentSystem';
import {computeHeroStats, getActivePetBonuses} from '../heroes/heroSystem';
import {getAccountRuneTreeBonuses} from '../progression/runeTreeSystem';

let eventSeq = 1;

function nextEventId(): number {
  eventSeq += 1;
  return eventSeq;
}

export function createHeroUnit(heroId: HeroId, save: GameSaveData, slotIndex: number): CombatUnit {
  const def = HERO_DEFINITIONS[heroId];
  const state = save.heroes[heroId];
  const {stats, relics} = computeHeroStats(state, save);
  return {
    uid: `hero_${heroId}`,
    defId: heroId,
    name: def.name,
    isHero: true,
    isBoss: false,
    isMajorBoss: false,
    role: def.role,
    color: def.palette.primary,
    accent: def.palette.accent,
    slotIndex,
    stats: {...stats, hp: stats.maxHp},
    shield: 0,
    alive: true,
    cooldowns: {},
    ultCharge: 25,
    statuses: [],
    skills: def.skills,
    relicEffects: relics,
    scale: 1,
    heroId,
  };
}

function makeEnemySkills(type: EnemyType, name: string, color: string, isBoss: boolean, isMajorBoss: boolean): SkillDefinition[] {
  const isMagic = type === 'dark_mage' || type === 'slime';
  const baseAtk: SkillDefinition = {
    id: `en_${type}_basic`,
    heroId: 'demirkan',
    nameKey: isMagic ? 'Hex Bolt' : 'Strike',
    descKey: '',
    kind: 'basic',
    damageType: isMagic ? 'magical' : 'physical',
    target: 'single_enemy',
    multiplier: isMajorBoss ? 1.25 : isBoss ? 1.15 : 1.0,
    cooldownTurns: 0,
    chargePerAttack: 25,
    color,
  };
  const skills: SkillDefinition[] = [baseAtk];

  if (type === 'dark_mage' || isBoss) {
    skills.push({
      id: `en_${type}_aoe`,
      heroId: 'lina',
      nameKey: isMajorBoss ? 'Vault Cataclysm' : isBoss ? `${name} Wrath` : 'Shadow Pulse',
      descKey: '',
      kind: 'active',
      damageType: 'magical',
      target: 'all_enemies',
      multiplier: isMajorBoss ? 1.15 : isBoss ? 0.92 : 0.72,
      cooldownTurns: 3,
      statuses: [{type: isBoss ? 'burn' : 'poison', chance: 0.55, duration: 2, power: 0.16}],
      color,
    });
  } else if (type === 'dungeon_beast' || type === 'goblin') {
    skills.push({
      id: `en_${type}_bite`,
      heroId: 'veyra',
      nameKey: 'Venom Fang',
      descKey: '',
      kind: 'active',
      damageType: 'physical',
      target: 'single_enemy',
      multiplier: 1.25,
      cooldownTurns: 3,
      statuses: [{type: 'poison', chance: 0.5, duration: 2, power: 0.16}],
      color,
    });
  } else if (type === 'orc' || type === 'undead_warrior' || type === 'elite') {
    skills.push({
      id: `en_${type}_crush`,
      heroId: 'boran',
      nameKey: 'Heavy Smash',
      descKey: '',
      kind: 'active',
      damageType: 'physical',
      target: 'single_enemy',
      multiplier: 1.4,
      cooldownTurns: 3,
      statuses: [{type: 'def_down', chance: 0.5, duration: 2, power: 0.15}],
      color,
    });
  }

  return skills;
}

export function createEnemyUnits(
  floor: number,
  types: EnemyType[],
  rng: SeededRng,
  boss: boolean,
  majorBoss: boolean,
  mode: 'dungeon' | 'pvp' | 'clan_boss' = 'dungeon',
): CombatUnit[] {
  const scale = dungeonScaleFactor(floor);
  const pvpBoost = mode === 'pvp' ? BALANCE.pvpDifficultyMultiplierAboveBaseline : 1;
  const units: CombatUnit[] = [];

  // Defensive centralized enforcement for dungeon encounters so no path can bypass spawn caps
  let resolvedTypes = types.slice();
  if (mode === 'dungeon') {
    if (boss || majorBoss) {
      const bossType: EnemyType = resolvedTypes[0] ?? 'elite';
      const helpers: EnemyType[] = resolvedTypes
        .slice(1)
        .filter((t) => t !== 'elite')
        .slice(0, BALANCE.bossHelperCount);
      const fallbackHelpers: Exclude<EnemyType, 'elite'>[] = ['skeleton', 'dark_mage', 'undead_warrior', 'orc'];
      while (helpers.length < BALANCE.bossHelperCount) {
        helpers.push(fallbackHelpers[helpers.length % fallbackHelpers.length]);
      }
      resolvedTypes = [bossType, ...helpers];
    } else {
      resolvedTypes = resolvedTypes.slice(0, BALANCE.normalEnemyMax);
      if (resolvedTypes.length < BALANCE.normalEnemyMin) {
        resolvedTypes.push('goblin');
      }
    }
  }

  for (let i = 0; i < resolvedTypes.length; i++) {
    const type = resolvedTypes[i];
    const def = ENEMY_DEFINITIONS[type];
    const isThisBoss = (boss || mode === 'clan_boss') && i === 0;
    const isThisMajor = majorBoss && i === 0;

    const hpMult = isThisMajor ? 4.4 : isThisBoss ? 2.8 : 1;
    const atkMult = isThisMajor ? 1.75 : isThisBoss ? 1.38 : 1;
    const defMult = isThisMajor ? 1.6 : isThisBoss ? 1.32 : 1;

    // Early floors (1-4) stay fast and approachable for a 2-hero party
    const gentleEarly = floor <= 4 && mode === 'dungeon' ? 0.62 + floor * 0.08 : 1;

    const name =
      mode === 'clan_boss'
        ? `Clan Titan Lv.${floor}`
        : isThisMajor
          ? MAJOR_BOSS_TITLES[Math.floor(floor / 100) % MAJOR_BOSS_TITLES.length]
          : isThisBoss
            ? BOSS_TITLES[Math.floor(floor / 10) % BOSS_TITLES.length]
            : `${def.type.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())}`;

    const maxHp = Math.max(40, Math.round(def.baseHp * scale * hpMult * pvpBoost * gentleEarly));
    const patk = Math.max(5, Math.round(def.basePatk * scale * atkMult * pvpBoost * gentleEarly));
    const matk = Math.max(3, Math.round(def.baseMatk * scale * atkMult * pvpBoost * gentleEarly));
    const defStat = Math.max(2, Math.round(def.baseDef * Math.pow(scale, 0.8) * defMult));
    const spd = Math.round(def.baseSpd + Math.min(28, floor * 0.18) + (isThisBoss ? 3 : 0) + rng.range(-1, 2));

    units.push({
      uid: `enemy_${i}_${type}`,
      defId: type,
      name,
      isHero: false,
      isBoss: isThisBoss,
      isMajorBoss: isThisMajor,
      role: def.role,
      color: isThisMajor ? '#d4af37' : isThisBoss ? '#7c3aed' : def.primary,
      accent: isThisMajor ? '#ff5555' : def.accent,
      slotIndex: i,
      stats: {
        hp: maxHp,
        maxHp,
        patk,
        matk,
        def: defStat,
        spd,
        critChance: isThisBoss ? 0.14 : 0.07,
        critDmg: isThisBoss ? 1.55 : 1.4,
        dodgeChance: type === 'goblin' ? 0.08 : 0.03,
        blockChance: def.role === 'tank' ? 0.12 : 0.04,
        healPower: 1.0,
        effectRes: isThisMajor ? 0.3 : isThisBoss ? 0.18 : 0.05,
      },
      shield: 0,
      alive: true,
      cooldowns: {},
      ultCharge: 0,
      statuses: [],
      skills: makeEnemySkills(type, name, def.accent, isThisBoss, isThisMajor),
      relicEffects: [],
      scale: isThisMajor ? 1.8 : isThisBoss ? 1.45 : def.scale,
      level: floor,
      enemyType: type,
    });
  }
  return units;
}

export function createCombatState(
  save: GameSaveData,
  mode: 'dungeon' | 'pvp' | 'clan_boss' = 'dungeon',
  opts?: {floor?: number; pvpSection?: number; pvpEncounter?: number; seed?: number},
): CombatState {
  const floor =
    mode === 'pvp'
      ? pvpSectionPowerFloor(opts?.pvpSection ?? save.pvp.currentSection, opts?.pvpEncounter ?? save.pvp.currentEncounter)
      : mode === 'clan_boss'
        ? Math.max(10, save.clan.bossLevel * 8)
        : Math.max(1, opts?.floor ?? save.dungeon.currentFloor);

  const seed = opts?.seed ?? hashString(`${mode}_${floor}_${opts?.pvpSection ?? 0}_${opts?.pvpEncounter ?? 0}_${save.dungeon.totalVictories}`);
  const rng = new SeededRng(seed);

  const heroUnits = save.party
    .filter((id) => save.heroes[id]?.unlocked)
    .slice(0, BALANCE.maxPartySize)
    .map((id, idx) => createHeroUnit(id, save, idx));

  const boss = mode === 'dungeon' ? isBossFloor(floor) : mode === 'clan_boss' || (mode === 'pvp' && (opts?.pvpEncounter ?? 1) === 3);
  const majorBoss = mode === 'dungeon' && isMajorBossFloor(floor);

  let enemyTypes: EnemyType[];
  if (mode === 'clan_boss') {
    enemyTypes = ['elite'];
  } else if (mode === 'pvp') {
    const s = opts?.pvpSection ?? 1;
    enemyTypes = (opts?.pvpEncounter ?? 1) === 3
      ? ['elite', 'dark_mage', 'undead_warrior']
      : s < 6
        ? ['goblin', 'skeleton', 'orc']
        : ['undead_warrior', 'dark_mage', 'dungeon_beast'];
  } else {
    enemyTypes = generateDungeonLayout(floor).enemyTypes;
  }

  const enemyUnits = createEnemyUnits(floor, enemyTypes, rng, boss, majorBoss, mode);
  const units = [...heroUnits, ...enemyUnits];

  const spawnEvt: CombatEvent = {
    id: nextEventId(),
    turn: 0,
    type: 'spawn',
    message: mode === 'pvp'
      ? `Arena ${opts?.pvpSection}-${opts?.pvpEncounter}`
      : mode === 'clan_boss'
        ? `Clan Boss Lv.${save.clan.bossLevel}`
        : majorBoss
          ? `Grand Boss Floor ${floor}`
          : boss
            ? `Boss Floor ${floor}`
            : `Floor ${floor}`,
    timestamp: Date.now(),
  };

  return {
    mode,
    floor,
    pvpSection: opts?.pvpSection,
    pvpEncounter: opts?.pvpEncounter,
    turn: 1,
    phase: mode === 'dungeon' ? 'exploring' : 'fighting',
    phaseTimer: mode === 'dungeon' ? BALANCE.exploreDurationMs : 450,
    turnQueue: computeTurnOrder(units),
    activeUnitUid: null,
    units,
    events: [spawnEvt],
    lastRewards: null,
    lastActionActorUid: null,
    lastActionTargetUids: [],
    lastActionSkillColor: null,
    lastActionSkillId: null,
    lastActionDamageType: null,
    lastActionIsUltimate: false,
    lastActionType: 'none',
    lastActionSeq: 0,
    seed,
    rngState: rng.state,
    bossEncounter: boss,
    majorBossEncounter: majorBoss,
  };
}

export function computeTurnOrder(units: CombatUnit[]): string[] {
  return units
    .filter((u) => u.alive)
    .map((u) => {
      const spdBuff = u.statuses.filter((s) => s.type === 'spd_up').reduce((a, s) => a + s.power, 0);
      const effSpd = u.stats.spd * (1 + spdBuff);
      return {uid: u.uid, effSpd, isHero: u.isHero};
    })
    .sort((a, b) => b.effSpd - a.effSpd || Number(b.isHero) - Number(a.isHero))
    .map((u) => u.uid);
}

function getEffectiveAtk(unit: CombatUnit, damageType: 'physical' | 'magical' | 'heal' | 'support'): number {
  let base = damageType === 'physical' ? unit.stats.patk : unit.stats.matk;
  if (damageType === 'heal') base = Math.max(unit.stats.matk, unit.stats.patk * 0.65);
  let mod = 1;
  for (const s of unit.statuses) {
    if (s.type === 'atk_up') mod += s.power;
    if (s.type === 'atk_down') mod -= s.power;
  }
  return Math.max(1, base * clamp(mod, 0.35, 2.5));
}

function getEffectiveDef(unit: CombatUnit): number {
  let mod = 1;
  for (const s of unit.statuses) {
    if (s.type === 'def_up') mod += s.power;
    if (s.type === 'def_down') mod -= s.power;
  }
  return Math.max(0, unit.stats.def * clamp(mod, 0.25, 2.5));
}

function applyStatus(
  actor: CombatUnit,
  target: CombatUnit,
  type: StatusType,
  duration: number,
  power: number,
  chance: number,
  rng: SeededRng,
): boolean {
  const isBuff = type === 'atk_up' || type === 'def_up' || type === 'spd_up' || type === 'regen' || type === 'taunt' || type === 'shield';
  const effectiveChance = isBuff ? chance : chance * (1 - clamp(target.stats.effectRes, 0, 0.85));
  if (!rng.chance(effectiveChance)) return false;

  let finalDuration = duration;
  if (type === 'poison' && actor.relicEffects.some((r) => r.id === 'poison_extend')) {
    finalDuration += 2;
  }

  const existing = target.statuses.find((s) => s.type === type);
  if (existing) {
    existing.turns = Math.max(existing.turns, finalDuration);
    existing.power = Math.max(existing.power, power);
  } else {
    target.statuses.push({type, turns: finalDuration, power, sourceId: actor.uid});
  }
  return true;
}

/**
 * Intelligent automatic skill selection respecting role identity:
 * - Healers prioritize healing injured allies
 * - Tanks use taunt/shields when team or self is pressured
 * - Mages prefer AoE skills when >= 2 enemies alive
 * - Assassins prefer burst single-target skills on weakest target
 */
export function chooseAutoSkill(actor: CombatUnit, allies: CombatUnit[], enemies: CombatUnit[]): SkillDefinition {
  const usable = actor.skills.filter((s) => s.kind !== 'passive');
  const ult = usable.find((s) => s.kind === 'ultimate');
  const actives = usable.filter((s) => s.kind === 'active' && (actor.cooldowns[s.id] ?? 0) <= 0);
  const basic = usable.find((s) => s.kind === 'basic') ?? usable[0];

  const injuredAlly = allies.some((a) => a.alive && a.stats.hp / a.stats.maxHp < 0.72);
  const criticalAlly = allies.some((a) => a.alive && a.stats.hp / a.stats.maxHp < 0.45);

  if (ult && actor.ultCharge >= 100) {
    if (ult.damageType === 'heal') {
      if (injuredAlly) return ult;
    } else {
      return ult;
    }
  }

  if (actor.role === 'healer' || actor.role === 'support') {
    const healSkill = actives.find((s) => s.damageType === 'heal');
    if (healSkill && (criticalAlly || injuredAlly)) return healSkill;
    const shieldSkill = actives.find((s) => s.damageType === 'support' && s.shieldMultiplier);
    if (shieldSkill && allies.some((a) => a.alive && a.shield <= 0)) return shieldSkill;
  }

  if (actor.role === 'tank') {
    const tauntSkill = actives.find((s) => s.statuses?.some((st) => st.type === 'taunt'));
    if (tauntSkill && !actor.statuses.some((st) => st.type === 'taunt')) return tauntSkill;
    const wallSkill = actives.find((s) => s.target === 'all_allies' && s.shieldMultiplier);
    if (wallSkill) return wallSkill;
  }

  if (enemies.length >= 2) {
    const aoe = actives.find((s) => s.target === 'all_enemies');
    if (aoe) return aoe;
  }

  if (actives.length > 0) {
    const attackActives = actives.filter((s) => s.damageType === 'physical' || s.damageType === 'magical');
    if (attackActives.length > 0) return attackActives[0];
    return actives[0];
  }

  return basic;
}

function selectEnemyTarget(actor: CombatUnit, enemies: CombatUnit[], rng: SeededRng): CombatUnit {
  const taunters = enemies.filter((e) => e.alive && e.statuses.some((s) => s.type === 'taunt'));
  if (taunters.length > 0) return taunters[0];
  if (actor.role === 'dps' && actor.heroId === 'veyra') {
    // Assassin hunts lowest HP% target
    return [...enemies].sort((a, b) => a.stats.hp / a.stats.maxHp - b.stats.hp / b.stats.maxHp)[0];
  }
  return rng.chance(0.65) ? enemies[0] : rng.pick(enemies);
}

function absorbDamageWithShield(target: CombatUnit, dmg: number): number {
  if (target.shield <= 0) return dmg;
  const absorbed = Math.min(target.shield, dmg);
  target.shield -= absorbed;
  return Math.max(0, dmg - absorbed);
}

export function resolveCombatRewards(state: CombatState, save: GameSaveData): CombatRewards {
  const rng = new SeededRng(state.seed ^ 0x9e3779b9);
  const pet = getActivePetBonuses(save);
  const runeTree = getAccountRuneTreeBonuses(save);
  const prestigeGold = Math.max(0, save.prestige.level) * BALANCE.prestigeGoldBonusPerLevel;
  const goldMult = 1 + pet.goldPct + runeTree.goldPct + prestigeGold;
  const xpMult = 1 + pet.xpPct + runeTree.xpPct;
  const runeStoneMult = 1 + runeTree.runeStonePct;

  const bossMult = state.majorBossEncounter ? 5.2 : state.bossEncounter ? 2.6 : 1;
  const gold = Math.max(10, Math.round(floorBaseGold(state.floor) * bossMult * goldMult * rng.range(0.92, 1.12)));
  const xp = Math.max(10, Math.round(floorBaseXp(state.floor) * bossMult * xpMult * rng.range(0.92, 1.1)));
  const gems = state.majorBossEncounter ? 50 : state.bossEncounter ? 12 : rng.chance(0.1) ? 2 : 0;
  const baseRuneStones = state.majorBossEncounter ? 10 : state.bossEncounter ? 3 : rng.chance(0.18) ? 1 : 0;
  const runeStones = baseRuneStones > 0 ? Math.max(1, Math.round(baseRuneStones * runeStoneMult)) : 0;
  const shards = state.majorBossEncounter ? 8 : state.bossEncounter ? 3 : rng.chance(0.14) ? 1 : 0;
  const heroBoxDropped = state.majorBossEncounter ? 1 : state.bossEncounter && state.floor % 20 === 0 ? 1 : 0;

  const bossTier = state.majorBossEncounter ? 'majorBoss' : state.bossEncounter ? 'boss' : 'normal';
  const items = [];
  const dropCount = state.majorBossEncounter ? 2 : state.bossEncounter ? 1 : rng.chance(0.12) ? 1 : 0;
  for (let i = 0; i < dropCount; i++) {
    const item = generateEquipment(rng, state.floor, undefined, undefined, bossTier);
    items.push(item);
  }

  return {
    gold,
    xp,
    gems,
    runeStones,
    shards,
    heroShardDrops: [],
    items,
    autoSoldCount: 0,
    autoSoldGold: 0,
    overflowItems: [],
    heroBoxDropped,
  };
}

/**
 * Advances the automated combat simulation by a single turn action.
 * Completely independent of rendering.
 */
export function stepCombatTurn(state: CombatState): CombatState {
  if (state.phase !== 'fighting') return state;

  const rng = new SeededRng(state.rngState);
  const events: CombatEvent[] = [];
  const push = (e: Omit<CombatEvent, 'id' | 'turn' | 'timestamp'>) => {
    events.push({...e, id: nextEventId(), turn: state.turn, timestamp: Date.now()});
  };

  // Refill turn queue if empty
  if (state.turnQueue.length === 0) {
    state.turn += 1;
    state.turnQueue = computeTurnOrder(state.units);
  }

  // Find next alive unit
  let actor: CombatUnit | undefined;
  while (state.turnQueue.length > 0 && !actor) {
    const uid = state.turnQueue.shift()!;
    const cand = state.units.find((u) => u.uid === uid && u.alive);
    if (cand) actor = cand;
  }

  if (!actor) {
    state.turnQueue = computeTurnOrder(state.units);
    state.rngState = rng.state;
    return state;
  }

  state.activeUnitUid = actor.uid;

  // Tick cooldowns
  for (const k of Object.keys(actor.cooldowns)) {
    if (actor.cooldowns[k] > 0) actor.cooldowns[k] -= 1;
  }

  // Tick DoTs & HoTs at start of actor turn
  let skippedByCC = false;
  for (const s of actor.statuses) {
    if (s.type === 'poison' || s.type === 'burn') {
      const dmg = Math.max(1, Math.round(actor.stats.maxHp * 0.055 * (s.power / 0.2)));
      const rem = absorbDamageWithShield(actor, dmg);
      actor.stats.hp = Math.max(0, actor.stats.hp - rem);
      push({
        type: 'dot',
        targetUid: actor.uid,
        value: dmg,
        statusType: s.type,
        skillColor: s.type === 'poison' ? '#4ade80' : '#fb923c',
        message: `${actor.name} takes ${dmg} ${s.type}`,
      });
    } else if (s.type === 'regen') {
      const heal = Math.max(1, Math.round(actor.stats.maxHp * 0.07 * Math.max(0.5, s.power)));
      actor.stats.hp = Math.min(actor.stats.maxHp, actor.stats.hp + heal);
      push({
        type: 'hot',
        targetUid: actor.uid,
        value: heal,
        statusType: 'regen',
        skillColor: '#4ade80',
        message: `${actor.name} regenerates ${heal}`,
      });
    } else if (s.type === 'stun' || s.type === 'freeze') {
      skippedByCC = true;
      push({
        type: 'status',
        targetUid: actor.uid,
        statusType: s.type,
        message: `${actor.name} is ${s.type === 'freeze' ? 'frozen' : 'stunned'}`,
      });
    }
    s.turns -= 1;
  }
  actor.statuses = actor.statuses.filter((s) => s.turns > 0);

  if (actor.stats.hp <= 0) {
    actor.alive = false;
    push({type: 'death', targetUid: actor.uid, message: `${actor.name} fell`});
  } else if (!skippedByCC) {
    const allies = state.units.filter((u) => u.isHero === actor!.isHero && u.alive);
    const enemies = state.units.filter((u) => u.isHero !== actor!.isHero && u.alive);

    if (enemies.length > 0 && allies.length > 0) {
      const skill = chooseAutoSkill(actor, allies, enemies);
      if (skill.kind === 'ultimate') actor.ultCharge = 0;
      else if (skill.cooldownTurns > 0) actor.cooldowns[skill.id] = skill.cooldownTurns;
      else actor.ultCharge = Math.min(100, actor.ultCharge + (skill.chargePerAttack ?? 18));

      state.lastActionActorUid = actor.uid;
      state.lastActionSkillColor = skill.color;
      state.lastActionSkillId = skill.id;
      state.lastActionDamageType = skill.damageType;
      state.lastActionIsUltimate = skill.kind === 'ultimate';
      state.lastActionSeq += 1;

      if (skill.damageType === 'heal' || skill.damageType === 'support') {
        state.lastActionType = skill.damageType === 'heal' ? 'heal' : 'buff';
        const targets =
          skill.target === 'self'
            ? [actor]
            : skill.target === 'all_allies'
              ? allies
              : [[...allies].sort((a, b) => a.stats.hp / a.stats.maxHp - b.stats.hp / b.stats.maxHp)[0]];

        state.lastActionTargetUids = targets.map((t) => t.uid);

        for (const t of targets) {
          if (skill.multiplier > 0 && skill.damageType === 'heal') {
            const healAmt = Math.max(1, Math.round(getEffectiveAtk(actor, 'heal') * skill.multiplier * actor.stats.healPower));
            t.stats.hp = Math.min(t.stats.maxHp, t.stats.hp + healAmt);
            push({
              type: 'heal',
              actorUid: actor.uid,
              targetUid: t.uid,
              skillName: skill.nameKey,
              skillColor: skill.color,
              value: healAmt,
              message: `${actor.name} heals ${t.name} +${healAmt}`,
            });
          }
          if (skill.shieldMultiplier && skill.shieldMultiplier > 0) {
            const sh = Math.max(5, Math.round(getEffectiveAtk(actor, 'heal') * skill.shieldMultiplier));
            t.shield = Math.min(t.stats.maxHp, t.shield + sh);
            push({
              type: 'shield',
              actorUid: actor.uid,
              targetUid: t.uid,
              skillName: skill.nameKey,
              skillColor: skill.color,
              value: sh,
              message: `${actor.name} shields ${t.name} +${sh}`,
            });
          }
          if (skill.statuses) {
            for (const st of skill.statuses) {
              applyStatus(actor, t, st.type, st.duration, st.power, st.chance, rng);
            }
          }
        }
      } else {
        state.lastActionType = skill.kind === 'basic' ? 'attack' : 'skill';
        const targets =
          skill.target === 'all_enemies'
            ? enemies
            : [selectEnemyTarget(actor, enemies, rng)];

        state.lastActionTargetUids = targets.map((t) => t.uid);
        const hits = skill.hits ?? 1;
        const extraStrike = actor.relicEffects.some((r) => r.id === 'extra_attack') && rng.chance(0.25) ? 1 : 0;
        const totalHits = hits + extraStrike;
        const firstStrikeMult = state.turn === 1 && actor.relicEffects.some((r) => r.id === 'first_strike') ? 1.3 : 1;

        for (const t of targets) {
          if (!t.alive) continue;
          for (let h = 0; h < totalHits; h++) {
            if (!t.alive) break;
            if (rng.chance(clamp(t.stats.dodgeChance, 0, 0.55))) {
              push({type: 'dodge', actorUid: actor.uid, targetUid: t.uid, message: `${t.name} dodged`});
              continue;
            }
            const atk = getEffectiveAtk(actor, skill.damageType);
            const def = getEffectiveDef(t);
            const mitigation = 100 / (100 + def * 1.45);
            const isCrit = rng.chance(clamp(actor.stats.critChance + (skill.bonusCrit ?? 0), 0, 0.95));
            const critMult = isCrit ? actor.stats.critDmg : 1;
            const bossBonus = t.isBoss && actor.relicEffects.some((r) => r.id === 'boss_slayer') ? 1.25 : 1;
            const blocked = rng.chance(clamp(t.stats.blockChance, 0, 0.55));
            const blockMult = blocked ? 0.58 : 1;
            const variance = rng.range(0.92, 1.08);
            const rawDmg = atk * skill.multiplier * mitigation * critMult * bossBonus * blockMult * firstStrikeMult * variance;
            const dmg = Math.max(1, Math.round(safeNum(rawDmg, 1)));

            const afterShield = absorbDamageWithShield(t, dmg);
            t.stats.hp = Math.max(0, t.stats.hp - afterShield);
            t.ultCharge = Math.min(100, t.ultCharge + 8);

            push({
              type: blocked ? 'block' : skill.kind === 'basic' ? 'attack' : 'skill',
              actorUid: actor.uid,
              targetUid: t.uid,
              skillName: skill.nameKey,
              skillColor: skill.color,
              value: dmg,
              isCrit,
              isArea: skill.target === 'all_enemies',
              message: `${actor.name} hits ${t.name} for ${dmg}${isCrit ? '!' : ''}`,
            });

            if (skill.lifeSteal && skill.lifeSteal > 0) {
              const ls = Math.max(1, Math.round(dmg * skill.lifeSteal));
              actor.stats.hp = Math.min(actor.stats.maxHp, actor.stats.hp + ls);
              push({type: 'heal', targetUid: actor.uid, value: ls, skillColor: '#34d399', message: `${actor.name} drains +${ls}`});
            }

            if (isCrit && actor.relicEffects.some((r) => r.id === 'crit_heal')) {
              const ch = Math.max(1, Math.round(actor.stats.maxHp * 0.08));
              actor.stats.hp = Math.min(actor.stats.maxHp, actor.stats.hp + ch);
            }

            if (t.stats.hp <= 0) {
              t.alive = false;
              actor.ultCharge = Math.min(100, actor.ultCharge + (skill.chargePerKill ?? 12));
              if (actor.relicEffects.some((r) => r.id === 'kill_shield')) {
                actor.shield += Math.round(actor.stats.maxHp * 0.14);
              }
              push({type: 'death', targetUid: t.uid, message: `${t.name} defeated`});
            }
          }
          if (t.alive && skill.statuses) {
            for (const st of skill.statuses) {
              applyStatus(actor, t, st.type, st.duration, st.power, st.chance, rng);
            }
          }
        }
      }
    }
  }

  // Check victory / defeat / max turn safety guard
  const heroesAlive = state.units.some((u) => u.isHero && u.alive);
  const enemiesAlive = state.units.some((u) => !u.isHero && u.alive);

  if (!enemiesAlive) {
    state.phase = 'victory';
    state.phaseTimer = BALANCE.victoryDelayMs;
    push({type: 'victory', message: 'Victory!'});
  } else if (!heroesAlive || state.turn >= BALANCE.maxCombatTurns) {
    state.phase = 'defeat';
    state.phaseTimer = BALANCE.defeatDelayMs;
    push({type: 'defeat', message: 'Party defeated!'});
  } else {
    state.phaseTimer = BALANCE.turnIntervalMs;
  }

  state.events = [...state.events, ...events].slice(-28);
  state.rngState = rng.state;
  return state;
}

/** Runs an entire combat encounter synchronously (used by PvP, Clan Boss & tests). */
export function runCombatToCompletion(state: CombatState, maxSteps = 400): CombatState {
  state.phase = 'fighting';
  let steps = 0;
  while (state.phase === 'fighting' && steps < maxSteps) {
    stepCombatTurn(state);
    steps += 1;
  }
  if (state.phase === 'fighting') {
    state.phase = 'defeat';
  }
  return state;
}
