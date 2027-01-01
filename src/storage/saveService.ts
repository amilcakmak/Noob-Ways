import {PET_DEFINITIONS} from '../config/pets';
import {createInitialAdState} from '../ads/adService';
import {sanitizeBulkMultiplier} from '../core/bulk';
import {sanitizeGameSpeed} from '../core/speed';
import type {GameSaveData, PetState} from '../core/types';
import {computeChecksum, deepClone} from '../core/utils';
import {createInitialDungeonProgress} from '../dungeon/dungeonSystem';
import {createInitialEconomy} from '../economy/economy';
import {createInitialHeroes} from '../heroes/heroSystem';
import {
  MAX_PENDING_LOOT_QUEUE,
  createDefaultAutoSellRules,
  createInitialInventory,
} from '../inventory/inventorySystem';
import {createInitialClanState} from '../progression/clanSystem';
import {sanitizeFarmStats} from '../progression/farmPlanner';
import {sanitizeOnlineEnemyKills} from '../progression/petSystem';
import {createInitialPrestigeState} from '../progression/prestigeSystem';
import {createInitialPvPState, regeneratePvPAttempts, syncPvPChestCooldown} from '../progression/pvpSystem';
import {createInitialQuestState, normalizeDailyQuests} from '../progression/questSystem';
import {createInitialRuneTree, sanitizeRuneTree} from '../progression/runeTreeSystem';
import {normalizeClanDaily} from '../progression/clanSystem';

export const CURRENT_SAVE_VERSION = 1;

export function createInitialPets(): Record<string, PetState> {
  const pets: Record<string, PetState> = {};
  for (const p of PET_DEFINITIONS) {
    pets[p.id] = {
      id: p.id,
      unlocked: p.id === 'wisp',
      level: 1,
    };
  }
  return pets;
}

export function createDefaultSave(now = Date.now()): GameSaveData {
  const base: GameSaveData = {
    version: CURRENT_SAVE_VERSION,
    savedAt: now,
    checksum: '',
    accountMode: 'guest',
    userId: null,
    profile: {
      username: 'Adventurer',
      level: 1,
      xp: 0,
      totalPlaySeconds: 0,
      createdAt: now,
      tutorialCompleted: false,
      tutorialStep: 0,
      onboardingCompleted: false,
    },
    settings: {
      language: 'en',
      theme: 'royal',
      cameraMode: 'third_person',
      autoCameraTransition: true,
      cameraZoom: 1.65,
      cameraDefaultV2Applied: true,
      quality: 'medium',
      particlesEnabled: true,
      showDamageNumbers: true,
      showUnitHealthBars: true,
      dungeonWorldMode: 'voxel',
      showCombatLog: true,
      gameSpeed: 1,
      gameSpeedEnabled: false,
      gameSpeedTarget: 2,
      autoEquipFree: false,
      showLootCards: true,
      bulkMultiplier: 1,
      soundEnabled: false,
      musicEnabled: false,
    },
    economy: createInitialEconomy(),
    dungeon: createInitialDungeonProgress(),
    party: ['demirkan', 'alin'],
    heroes: createInitialHeroes(),
    heroBoxes: 1,
    inventory: createInitialInventory(),
    runeTree: createInitialRuneTree(),
    pets: createInitialPets(),
    activePetId: 'wisp',
    onlineEnemyKills: {},
    farmStats: {},
    pvp: createInitialPvPState(now),
    prestige: createInitialPrestigeState(),
    clan: createInitialClanState(),
    quests: createInitialQuestState(now),
    offline: {
      maxHours: 1,
      lastSavedAt: now,
      lastClaimedAt: now,
      pending: null,
    },
    ads: createInitialAdState(),
  };
  base.checksum = signSave(base);
  return base;
}

export function signSave(save: GameSaveData): string {
  const payload = JSON.stringify({
    v: save.version,
    gold: save.economy?.currencies?.gold ?? 0,
    floor: save.dungeon?.highestFloor ?? 1,
    pres: save.prestige?.level ?? 0,
    party: save.party,
    t: save.savedAt,
  });
  return computeChecksum(payload);
}

export function validateSave(raw: unknown): raw is GameSaveData {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<GameSaveData>;
  return (
    typeof s.version === 'number' &&
    !!s.profile &&
    !!s.settings &&
    !!s.economy &&
    !!s.economy.currencies &&
    !!s.dungeon &&
    Array.isArray(s.party) &&
    !!s.heroes &&
    !!s.inventory &&
    !!s.pvp &&
    !!s.prestige
  );
}

export function migrateSave(raw: unknown, now = Date.now()): GameSaveData {
  if (!validateSave(raw)) {
    return createDefaultSave(now);
  }
  const fallback = createDefaultSave(now);
  const src = deepClone(raw) as GameSaveData;

  const merged: GameSaveData = {
    ...fallback,
    ...src,
    version: CURRENT_SAVE_VERSION,
    profile: {...fallback.profile, ...src.profile},
    settings: (() => {
      const mergedSettings = {...fallback.settings, ...src.settings};
      if (!src.settings?.cameraDefaultV2Applied) {
        mergedSettings.cameraMode = 'third_person';
        mergedSettings.cameraZoom = 1.65;
        mergedSettings.cameraDefaultV2Applied = true;
      }
      const migratedTarget = sanitizeGameSpeed(
        src.settings?.gameSpeedTarget ?? src.settings?.gameSpeed ?? 1,
        1,
      );
      const migratedEnabled =
        typeof src.settings?.gameSpeedEnabled === 'boolean'
          ? src.settings.gameSpeedEnabled
          : migratedTarget > 1;
      mergedSettings.gameSpeedTarget = Math.max(1, migratedTarget);
      mergedSettings.gameSpeedEnabled = migratedEnabled;
      mergedSettings.gameSpeed = migratedEnabled ? migratedTarget : 1;
      mergedSettings.showLootCards =
        typeof src.settings?.showLootCards === 'boolean' ? src.settings.showLootCards : true;
      mergedSettings.bulkMultiplier = sanitizeBulkMultiplier(src.settings?.bulkMultiplier);
      return mergedSettings;
    })(),
    economy: {
      ...fallback.economy,
      ...src.economy,
      currencies: {
        gold: Math.max(0, Math.floor(Number(src.economy?.currencies?.gold) || 0)),
        gems: Math.max(0, Math.floor(Number(src.economy?.currencies?.gems) || 0)),
        runeStones: Math.max(0, Math.floor(Number(src.economy?.currencies?.runeStones) || 0)),
        heroShards: Math.max(0, Math.floor(Number(src.economy?.currencies?.heroShards) || 0)),
        pvpTokens: Math.max(0, Math.floor(Number(src.economy?.currencies?.pvpTokens) || 0)),
      },
    },
    dungeon: {...fallback.dungeon, ...src.dungeon},
    heroes: {...fallback.heroes, ...src.heroes},
    inventory: (() => {
      const defRules = createDefaultAutoSellRules();
      const rawInv = src.inventory;
      const mergedRarities = {
        ...defRules.rarities,
        ...rawInv?.autoSellRarities,
        ...rawInv?.autoSellRules?.rarities,
      };
      const rawQueue = Array.isArray(rawInv?.pendingLootQueue)
        ? rawInv.pendingLootQueue.filter((e) => e && e.item && typeof e.item.id === 'string')
        : [];
      const seen = new Set<string>();
      const dedupQueue = rawQueue.filter((e) => {
        if (seen.has(e.item.id)) return false;
        seen.add(e.item.id);
        return true;
      }).slice(0, MAX_PENDING_LOOT_QUEUE);
      return {
        ...fallback.inventory,
        ...rawInv,
        items: Array.isArray(rawInv?.items) ? rawInv.items : [],
        runes: Array.isArray(rawInv?.runes) ? rawInv.runes : [],
        overflowQueue: Array.isArray(rawInv?.overflowQueue) ? rawInv.overflowQueue : [],
        autoSellRarities: mergedRarities,
        autoSellEnabled: Boolean(rawInv?.autoSellEnabled),
        autoSellRules: {
          rarities: mergedRarities,
          allowHighRarity: Boolean(rawInv?.autoSellRules?.allowHighRarity),
          allowUniqueOrRelic: Boolean(rawInv?.autoSellRules?.allowUniqueOrRelic),
          allowLockedOrProtected: Boolean(rawInv?.autoSellRules?.allowLockedOrProtected),
        },
        pendingLootQueue: dedupQueue,
        cube: {
          level: Math.max(1, Math.min(50, Math.floor(Number(rawInv?.cube?.level) || 1))),
          xp: Math.max(0, Math.floor(Number(rawInv?.cube?.xp) || 0)),
          totalSmelted: Math.max(0, Math.floor(Number(rawInv?.cube?.totalSmelted) || 0)),
          totalSynthesized: Math.max(0, Math.floor(Number(rawInv?.cube?.totalSynthesized) || 0)),
        },
      };
    })(),
    runeTree: sanitizeRuneTree(src.runeTree),
    pets: {...fallback.pets, ...src.pets},
    onlineEnemyKills: sanitizeOnlineEnemyKills(src.onlineEnemyKills),
    farmStats: sanitizeFarmStats(src.farmStats),
    pvp: (() => {
      const rawPvp = {...fallback.pvp, ...src.pvp};
      const completedLen = Array.isArray(rawPvp.completedSections) ? rawPvp.completedSections.length : 0;
      const earnedRaw = typeof src.pvp?.cycleChestsEarned === 'number'
        ? src.pvp.cycleChestsEarned
        : completedLen % 5;
      const cycleChestsEarned = Math.max(0, Math.min(5, Math.floor(earnedRaw)));
      const cycleChestsOpened = Math.max(0, Math.min(cycleChestsEarned, Math.floor(Number(src.pvp?.cycleChestsOpened) || 0)));
      const chestCooldownEndsAt = Math.max(0, Math.floor(Number(src.pvp?.chestCooldownEndsAt) || 0));
      const chestAdReductionsUsed = Math.max(0, Math.min(3, Math.floor(Number(src.pvp?.chestAdReductionsUsed) || 0)));
      return syncPvPChestCooldown(
        {
          ...regeneratePvPAttempts(rawPvp, now),
          autoOpenRewardCards: Boolean(src.pvp?.autoOpenRewardCards),
          claimedRunIds: Array.isArray(src.pvp?.claimedRunIds)
            ? src.pvp.claimedRunIds.filter((x): x is string => typeof x === 'string').slice(-25)
            : [],
          cycleChestsEarned,
          cycleChestsOpened,
          chestCooldownEndsAt,
          chestAdReductionsUsed,
        },
        now,
      );
    })(),
    prestige: {...fallback.prestige, ...src.prestige},
    clan: normalizeClanDaily({...fallback.clan, ...src.clan}, now),
    quests: normalizeDailyQuests({...fallback.quests, ...src.quests}, now),
    offline: {...fallback.offline, ...src.offline},
    ads: {...fallback.ads, ...src.ads},
  };

  // Enforce unique unlocked party up to 3
  const uniqueParty = Array.from(new Set(merged.party)).filter((id) => merged.heroes[id]?.unlocked).slice(0, 3);
  if (uniqueParty.length === 0) {
    merged.heroes.demirkan.unlocked = true;
    uniqueParty.push('demirkan');
  }
  merged.party = uniqueParty;
  merged.checksum = signSave(merged);
  return merged;
}

export function exportSaveToJson(save: GameSaveData): string {
  const stamped: GameSaveData = {...save, savedAt: Date.now()};
  stamped.checksum = signSave(stamped);
  return JSON.stringify(stamped, null, 2);
}

export function importSaveFromJson(json: string): {ok: boolean; save?: GameSaveData; error?: string} {
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!validateSave(parsed)) {
      return {ok: false, error: 'Invalid save structure.'};
    }
    return {ok: true, save: migrateSave(parsed)};
  } catch {
    return {ok: false, error: 'Could not parse save JSON.'};
  }
}
