import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {EQUIP_SLOTS} from '../config/equipment';
import type {EquipSlot, GameSaveData, HeroId, Rarity} from '../core/types';
import {getHeroPower} from '../heroes/heroSystem';
import {getEquippedItemIds} from '../inventory/inventorySystem';
import {
  auth,
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from './firebaseClient';

export type LeaderboardSortTab = 'highestFloor' | 'profileLevel' | 'totalPower';

export interface LeaderboardHeroPreview {
  id: HeroId;
  level: number;
  stars: number;
  power: number;
  inParty: boolean;
}

export interface LeaderboardEquippedSlotSummary {
  slot: EquipSlot;
  rarity: Rarity;
  upgradeLevel: number;
}

export interface LeaderboardInventorySummary {
  bagCount: number;
  equippedCount: number;
  rarityCounts: Record<string, number>;
  equippedSlots: LeaderboardEquippedSlotSummary[];
}

export interface BotSchedule {
  seedAnchorMs: number;
  cadenceDays: 3 | 7 | 14;
  levelStep: number;
  floorStep: number;
  powerStepPct: number;
}

export interface LeaderboardEntry {
  id: string;
  ownerId: string;
  entryType: 'player' | 'bot';
  displayName: string;
  highestFloor: number;
  profileLevel: number;
  totalPower: number;
  prestigeLevel: number;
  heroCount: number;
  partyPreview: LeaderboardHeroPreview[];
  inventorySummary: LeaderboardInventorySummary;
  botSchedule?: BotSchedule;
  updatedAtMs?: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Stable epoch anchor so bot progression ticks identically across devices and refreshes. */
export const BOT_SEED_ANCHOR_MS = Date.UTC(2026, 11, 20, 0, 0, 0);

const BOT_SEED_FLAG_KEY = 'nw_lb_bots_seeded_v1';

interface BotSeedSpec {
  id: string;
  displayName: string;
  highestFloor: number;
  profileLevel: number;
  totalPower: number;
  prestigeLevel: number;
  heroCount: number;
  partyPreview: LeaderboardHeroPreview[];
  inventorySummary: LeaderboardInventorySummary;
  botSchedule: BotSchedule;
}

export const SEED_BOT_SPECS: BotSeedSpec[] = [
  {
    id: 'bot_kuzey_han',
    displayName: 'KuzeyHan',
    highestFloor: 42,
    profileLevel: 26,
    totalPower: 18420,
    prestigeLevel: 2,
    heroCount: 5,
    partyPreview: [
      {id: 'demirkan', level: 26, stars: 3, power: 6850, inParty: true},
      {id: 'aurel', level: 25, stars: 2, power: 6020, inParty: true},
      {id: 'alin', level: 24, stars: 2, power: 5550, inParty: true},
    ],
    inventorySummary: {
      bagCount: 28,
      equippedCount: 18,
      rarityCounts: {rare: 9, epic: 6, legendary: 3, uncommon: 10},
      equippedSlots: [
        {slot: 'weapon', rarity: 'legendary', upgradeLevel: 6},
        {slot: 'chest', rarity: 'epic', upgradeLevel: 5},
        {slot: 'helmet', rarity: 'epic', upgradeLevel: 4},
        {slot: 'ring', rarity: 'legendary', upgradeLevel: 3},
      ],
    },
    botSchedule: {
      seedAnchorMs: BOT_SEED_ANCHOR_MS,
      cadenceDays: 14,
      levelStep: 3,
      floorStep: 6,
      powerStepPct: 0.12,
    },
  },
  {
    id: 'bot_golge_avci',
    displayName: 'GölgeAvcı34',
    highestFloor: 36,
    profileLevel: 22,
    totalPower: 14190,
    prestigeLevel: 1,
    heroCount: 4,
    partyPreview: [
      {id: 'veyra', level: 22, stars: 3, power: 5410, inParty: true},
      {id: 'boran', level: 21, stars: 2, power: 4620, inParty: true},
      {id: 'kael', level: 20, stars: 2, power: 4160, inParty: true},
    ],
    inventorySummary: {
      bagCount: 22,
      equippedCount: 15,
      rarityCounts: {common: 5, uncommon: 7, rare: 6, epic: 4},
      equippedSlots: [
        {slot: 'weapon', rarity: 'epic', upgradeLevel: 5},
        {slot: 'chest', rarity: 'epic', upgradeLevel: 4},
        {slot: 'gloves', rarity: 'rare', upgradeLevel: 3},
        {slot: 'boots', rarity: 'rare', upgradeLevel: 3},
      ],
    },
    botSchedule: {
      seedAnchorMs: BOT_SEED_ANCHOR_MS,
      cadenceDays: 7,
      levelStep: 2,
      floorStep: 4,
      powerStepPct: 0.08,
    },
  },
  {
    id: 'bot_demir_yurek',
    displayName: 'DemirYürek',
    highestFloor: 31,
    profileLevel: 19,
    totalPower: 11260,
    prestigeLevel: 1,
    heroCount: 4,
    partyPreview: [
      {id: 'demirkan', level: 19, stars: 2, power: 4210, inParty: true},
      {id: 'alin', level: 18, stars: 2, power: 3740, inParty: true},
      {id: 'lina', level: 17, stars: 1, power: 3310, inParty: true},
    ],
    inventorySummary: {
      bagCount: 19,
      equippedCount: 14,
      rarityCounts: {common: 6, uncommon: 6, rare: 5, epic: 2},
      equippedSlots: [
        {slot: 'weapon', rarity: 'epic', upgradeLevel: 4},
        {slot: 'chest', rarity: 'rare', upgradeLevel: 4},
        {slot: 'helmet', rarity: 'rare', upgradeLevel: 3},
        {slot: 'necklace', rarity: 'uncommon', upgradeLevel: 2},
      ],
    },
    botSchedule: {
      seedAnchorMs: BOT_SEED_ANCHOR_MS,
      cadenceDays: 7,
      levelStep: 3,
      floorStep: 5,
      powerStepPct: 0.09,
    },
  },
  {
    id: 'bot_ayaz_kurt',
    displayName: 'AyazKurt',
    highestFloor: 27,
    profileLevel: 16,
    totalPower: 8640,
    prestigeLevel: 0,
    heroCount: 3,
    partyPreview: [
      {id: 'boran', level: 16, stars: 2, power: 3320, inParty: true},
      {id: 'kael', level: 15, stars: 1, power: 2790, inParty: true},
      {id: 'alin', level: 15, stars: 1, power: 2530, inParty: true},
    ],
    inventorySummary: {
      bagCount: 16,
      equippedCount: 12,
      rarityCounts: {common: 5, uncommon: 6, rare: 4, epic: 1},
      equippedSlots: [
        {slot: 'weapon', rarity: 'rare', upgradeLevel: 3},
        {slot: 'chest', rarity: 'rare', upgradeLevel: 2},
        {slot: 'gloves', rarity: 'uncommon', upgradeLevel: 2},
      ],
    },
    botSchedule: {
      seedAnchorMs: BOT_SEED_ANCHOR_MS,
      cadenceDays: 3,
      levelStep: 1,
      floorStep: 2,
      powerStepPct: 0.05,
    },
  },
  {
    id: 'bot_kizil_sancak',
    displayName: 'KızılSancak',
    highestFloor: 23,
    profileLevel: 14,
    totalPower: 6950,
    prestigeLevel: 0,
    heroCount: 3,
    partyPreview: [
      {id: 'demirkan', level: 14, stars: 2, power: 2680, inParty: true},
      {id: 'lina', level: 13, stars: 1, power: 2290, inParty: true},
      {id: 'alin', level: 12, stars: 1, power: 1980, inParty: true},
    ],
    inventorySummary: {
      bagCount: 14,
      equippedCount: 11,
      rarityCounts: {common: 5, uncommon: 5, rare: 4},
      equippedSlots: [
        {slot: 'weapon', rarity: 'rare', upgradeLevel: 2},
        {slot: 'helmet', rarity: 'uncommon', upgradeLevel: 2},
        {slot: 'ring', rarity: 'rare', upgradeLevel: 1},
      ],
    },
    botSchedule: {
      seedAnchorMs: BOT_SEED_ANCHOR_MS,
      cadenceDays: 3,
      levelStep: 2,
      floorStep: 3,
      powerStepPct: 0.06,
    },
  },
  {
    id: 'bot_yildiz_gezgin',
    displayName: 'YıldızGezgin',
    highestFloor: 18,
    profileLevel: 11,
    totalPower: 5120,
    prestigeLevel: 0,
    heroCount: 3,
    partyPreview: [
      {id: 'lina', level: 11, stars: 1, power: 1960, inParty: true},
      {id: 'demirkan', level: 10, stars: 1, power: 1710, inParty: true},
      {id: 'alin', level: 10, stars: 1, power: 1450, inParty: true},
    ],
    inventorySummary: {
      bagCount: 12,
      equippedCount: 9,
      rarityCounts: {common: 5, uncommon: 5, rare: 2},
      equippedSlots: [
        {slot: 'weapon', rarity: 'rare', upgradeLevel: 2},
        {slot: 'chest', rarity: 'uncommon', upgradeLevel: 1},
      ],
    },
    botSchedule: {
      seedAnchorMs: BOT_SEED_ANCHOR_MS,
      cadenceDays: 7,
      levelStep: 2,
      floorStep: 4,
      powerStepPct: 0.07,
    },
  },
  {
    id: 'bot_bora_bey',
    displayName: 'BoraBey06',
    highestFloor: 14,
    profileLevel: 9,
    totalPower: 3890,
    prestigeLevel: 0,
    heroCount: 2,
    partyPreview: [
      {id: 'demirkan', level: 9, stars: 1, power: 2150, inParty: true},
      {id: 'alin', level: 8, stars: 1, power: 1740, inParty: true},
    ],
    inventorySummary: {
      bagCount: 10,
      equippedCount: 7,
      rarityCounts: {common: 6, uncommon: 3, rare: 1},
      equippedSlots: [
        {slot: 'weapon', rarity: 'uncommon', upgradeLevel: 2},
        {slot: 'boots', rarity: 'common', upgradeLevel: 1},
      ],
    },
    botSchedule: {
      seedAnchorMs: BOT_SEED_ANCHOR_MS,
      cadenceDays: 3,
      levelStep: 1,
      floorStep: 2,
      powerStepPct: 0.05,
    },
  },
  {
    id: 'bot_mor_golge',
    displayName: 'MorGölge',
    highestFloor: 11,
    profileLevel: 7,
    totalPower: 2940,
    prestigeLevel: 0,
    heroCount: 2,
    partyPreview: [
      {id: 'morvane', level: 7, stars: 1, power: 1620, inParty: true},
      {id: 'alin', level: 7, stars: 1, power: 1320, inParty: true},
    ],
    inventorySummary: {
      bagCount: 9,
      equippedCount: 6,
      rarityCounts: {common: 6, uncommon: 3},
      equippedSlots: [
        {slot: 'weapon', rarity: 'uncommon', upgradeLevel: 1},
        {slot: 'necklace', rarity: 'common', upgradeLevel: 1},
      ],
    },
    botSchedule: {
      seedAnchorMs: BOT_SEED_ANCHOR_MS,
      cadenceDays: 14,
      levelStep: 3,
      floorStep: 5,
      powerStepPct: 0.11,
    },
  },
  {
    id: 'bot_kaya_usta',
    displayName: 'KayaUsta',
    highestFloor: 8,
    profileLevel: 5,
    totalPower: 2040,
    prestigeLevel: 0,
    heroCount: 2,
    partyPreview: [
      {id: 'demirkan', level: 5, stars: 1, power: 1180, inParty: true},
      {id: 'alin', level: 5, stars: 1, power: 860, inParty: true},
    ],
    inventorySummary: {
      bagCount: 7,
      equippedCount: 4,
      rarityCounts: {common: 5, uncommon: 2},
      equippedSlots: [
        {slot: 'weapon', rarity: 'common', upgradeLevel: 1},
      ],
    },
    botSchedule: {
      seedAnchorMs: BOT_SEED_ANCHOR_MS,
      cadenceDays: 3,
      levelStep: 1,
      floorStep: 2,
      powerStepPct: 0.04,
    },
  },
  {
    id: 'bot_zumrut_ok',
    displayName: 'ZümrütOk',
    highestFloor: 5,
    profileLevel: 3,
    totalPower: 1320,
    prestigeLevel: 0,
    heroCount: 2,
    partyPreview: [
      {id: 'kael', level: 3, stars: 1, power: 720, inParty: true},
      {id: 'alin', level: 3, stars: 1, power: 600, inParty: true},
    ],
    inventorySummary: {
      bagCount: 5,
      equippedCount: 3,
      rarityCounts: {common: 4, uncommon: 1},
      equippedSlots: [
        {slot: 'weapon', rarity: 'common', upgradeLevel: 0},
      ],
    },
    botSchedule: {
      seedAnchorMs: BOT_SEED_ANCHOR_MS,
      cadenceDays: 7,
      levelStep: 2,
      floorStep: 3,
      powerStepPct: 0.07,
    },
  },
];

/**
 * Deterministically advances bot stats every `cadenceDays` (3, 7, or 14 days)
 * without incurring Firestore background write quota.
 */
export function resolveEffectiveLeaderboardEntry(
  entry: LeaderboardEntry,
  nowMs = Date.now(),
): LeaderboardEntry {
  if (entry.entryType !== 'bot' || !entry.botSchedule) {
    return entry;
  }
  const {seedAnchorMs, cadenceDays, levelStep, floorStep, powerStepPct} = entry.botSchedule;
  const elapsedMs = Math.max(0, nowMs - seedAnchorMs);
  const cycleMs = Math.max(1, cadenceDays) * DAY_MS;
  const completedCycles = Math.min(260, Math.floor(elapsedMs / cycleMs));
  if (completedCycles <= 0) return entry;

  const levelGain = completedCycles * levelStep;
  const floorGain = completedCycles * floorStep;
  const powerMult = Math.pow(1 + powerStepPct, Math.min(completedCycles, 40));

  return {
    ...entry,
    profileLevel: Math.min(10000, Math.floor(entry.profileLevel + levelGain)),
    highestFloor: Math.min(1000000, Math.floor(entry.highestFloor + floorGain)),
    totalPower: Math.min(2000000000, Math.round(entry.totalPower * powerMult)),
    partyPreview: entry.partyPreview.map((hero) => ({
      ...hero,
      level: Math.min(10000, Math.floor(hero.level + levelGain)),
      power: Math.min(500000000, Math.round(hero.power * powerMult)),
    })),
  };
}

export function sortLeaderboardEntries(
  entries: LeaderboardEntry[],
  tab: LeaderboardSortTab,
): LeaderboardEntry[] {
  return [...entries].sort((a, b) => {
    const primary = b[tab] - a[tab];
    if (primary !== 0) return primary;
    const secondary = b.totalPower - a.totalPower;
    if (secondary !== 0) return secondary;
    const tertiary = b.highestFloor - a.highestFloor;
    if (tertiary !== 0) return tertiary;
    return a.displayName.localeCompare(b.displayName);
  });
}

export function buildLocalLeaderboardEntry(save: GameSaveData, uid: string): LeaderboardEntry {
  const safeName = (save.profile.username || 'Adventurer').trim().slice(0, 32) || 'Adventurer';
  const unlockedHeroes = Object.values(save.heroes).filter((h) => h.unlocked);
  const heroList = unlockedHeroes.length > 0 ? unlockedHeroes : [save.heroes.demirkan];

  const partyPreview: LeaderboardHeroPreview[] = heroList
    .map((h) => ({
      id: h.id,
      level: Math.max(1, Math.min(10000, Math.floor(h.level || 1))),
      stars: Math.max(1, Math.min(10, Math.floor(h.stars || 1))),
      power: Math.max(0, Math.round(getHeroPower(h, save))),
      inParty: save.party.includes(h.id),
    }))
    .sort((a, b) => {
      if (a.inParty !== b.inParty) return a.inParty ? -1 : 1;
      return b.power - a.power;
    })
    .slice(0, 8);

  const totalPower = Math.max(
    0,
    Math.min(
      2000000000,
      partyPreview.filter((h) => h.inParty).reduce((sum, h) => sum + h.power, 0) ||
        partyPreview.reduce((sum, h) => sum + h.power, 0),
    ),
  );

  const equippedIds = getEquippedItemIds(save.heroes);
  const rarityCounts: Record<string, number> = {};
  let bagCount = 0;
  for (const item of save.inventory.items) {
    if (!equippedIds.has(item.id)) bagCount += 1;
    rarityCounts[item.rarity] = (rarityCounts[item.rarity] ?? 0) + 1;
  }

  const leadHero = save.heroes[save.party[0] ?? 'demirkan'] ?? heroList[0];
  const equippedSlots: LeaderboardEquippedSlotSummary[] = [];
  if (leadHero) {
    for (const slot of EQUIP_SLOTS) {
      const itemId = leadHero.equipment[slot];
      if (!itemId) continue;
      const found = save.inventory.items.find((i) => i.id === itemId);
      if (found) {
        equippedSlots.push({
          slot,
          rarity: found.rarity,
          upgradeLevel: Math.max(0, Math.floor(found.upgradeLevel || 0)),
        });
      }
    }
  }

  return {
    id: uid,
    ownerId: uid,
    entryType: 'player',
    displayName: safeName,
    highestFloor: Math.max(1, Math.min(1000000, Math.floor(save.dungeon.highestFloor || 1))),
    profileLevel: Math.max(1, Math.min(10000, Math.floor(save.profile.level || 1))),
    totalPower,
    prestigeLevel: Math.max(0, Math.min(10000, Math.floor(save.prestige.level || 0))),
    heroCount: Math.max(1, Math.min(16, heroList.length)),
    partyPreview,
    inventorySummary: {
      bagCount: Math.min(500, bagCount),
      equippedCount: Math.min(100, equippedIds.size),
      rarityCounts,
      equippedSlots: equippedSlots.slice(0, 14),
    },
  };
}

export function getSeedBotEntries(nowMs = Date.now()): LeaderboardEntry[] {
  return SEED_BOT_SPECS.map((spec) =>
    resolveEffectiveLeaderboardEntry(
      {
        id: spec.id,
        ownerId: 'system_bot',
        entryType: 'bot',
        displayName: spec.displayName,
        highestFloor: spec.highestFloor,
        profileLevel: spec.profileLevel,
        totalPower: spec.totalPower,
        prestigeLevel: spec.prestigeLevel,
        heroCount: spec.heroCount,
        partyPreview: spec.partyPreview,
        inventorySummary: spec.inventorySummary,
        botSchedule: spec.botSchedule,
      },
      nowMs,
    ),
  );
}

/**
 * Seeds the 10 realistic bot records into Firestore `/leaderboard/bot_*` once
 * when an authenticated player visits the leaderboard and no bot docs exist yet.
 */
export async function seedLeaderboardBotsIfNeeded(): Promise<void> {
  if (!isFirebaseConfigured || !auth.currentUser) return;
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(BOT_SEED_FLAG_KEY) === '1') {
      return;
    }
    const existingSnap = await getDocs(
      query(collection(db, 'leaderboard'), where('entryType', '==', 'bot'), limit(1)),
    );
    if (!existingSnap.empty) {
      if (typeof localStorage !== 'undefined') localStorage.setItem(BOT_SEED_FLAG_KEY, '1');
      return;
    }
    const batch = writeBatch(db);
    for (const spec of SEED_BOT_SPECS) {
      batch.set(doc(db, 'leaderboard', spec.id), {
        ownerId: 'system_bot',
        entryType: 'bot',
        displayName: spec.displayName,
        highestFloor: spec.highestFloor,
        profileLevel: spec.profileLevel,
        totalPower: spec.totalPower,
        prestigeLevel: spec.prestigeLevel,
        heroCount: spec.heroCount,
        partyPreview: spec.partyPreview,
        inventorySummary: spec.inventorySummary,
        botSchedule: spec.botSchedule,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    if (typeof localStorage !== 'undefined') localStorage.setItem(BOT_SEED_FLAG_KEY, '1');
  } catch (error) {
    // Non-fatal: bots are still resolved cleanly in memory if offline or already seeded by another player.
    console.warn('Leaderboard bot seed skipped:', error);
  }
}

export async function publishPlayerLeaderboardEntry(save: GameSaveData): Promise<{ok: boolean; message: string}> {
  if (!isFirebaseConfigured || !auth.currentUser) {
    return {ok: false, message: 'Sign in to publish your rank online.'};
  }
  const uid = auth.currentUser.uid;
  const entry = buildLocalLeaderboardEntry(save, uid);
  const path = `leaderboard/${uid}`;
  const ref = doc(db, 'leaderboard', uid);

  const payload = {
    displayName: entry.displayName,
    highestFloor: entry.highestFloor,
    profileLevel: entry.profileLevel,
    totalPower: entry.totalPower,
    prestigeLevel: entry.prestigeLevel,
    heroCount: entry.heroCount,
    partyPreview: entry.partyPreview,
    inventorySummary: entry.inventorySummary,
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        entryType: 'player',
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
    return {ok: true, message: 'Leaderboard updated.'};
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function mapDocToEntry(id: string, d: Record<string, unknown>, nowMs: number): LeaderboardEntry | null {
  const entryType = d.entryType === 'bot' ? 'bot' : d.entryType === 'player' ? 'player' : null;
  if (!entryType) return null;
  const rawInv = (d.inventorySummary ?? {}) as Partial<LeaderboardInventorySummary>;
  const rawParty = Array.isArray(d.partyPreview) ? (d.partyPreview as LeaderboardHeroPreview[]) : [];
  const rawSchedule = d.botSchedule as BotSchedule | undefined;

  const entry: LeaderboardEntry = {
    id,
    ownerId: String(d.ownerId ?? ''),
    entryType,
    displayName: String(d.displayName ?? 'Adventurer').slice(0, 32),
    highestFloor: Math.max(1, Math.floor(Number(d.highestFloor) || 1)),
    profileLevel: Math.max(1, Math.floor(Number(d.profileLevel) || 1)),
    totalPower: Math.max(0, Math.floor(Number(d.totalPower) || 0)),
    prestigeLevel: Math.max(0, Math.floor(Number(d.prestigeLevel) || 0)),
    heroCount: Math.max(1, Math.floor(Number(d.heroCount) || Math.max(1, rawParty.length))),
    partyPreview: rawParty.slice(0, 8),
    inventorySummary: {
      bagCount: Math.max(0, Math.floor(Number(rawInv.bagCount) || 0)),
      equippedCount: Math.max(0, Math.floor(Number(rawInv.equippedCount) || 0)),
      rarityCounts:
        rawInv.rarityCounts && typeof rawInv.rarityCounts === 'object' ? rawInv.rarityCounts : {},
      equippedSlots: Array.isArray(rawInv.equippedSlots) ? rawInv.equippedSlots.slice(0, 14) : [],
    },
    botSchedule: rawSchedule,
  };
  return resolveEffectiveLeaderboardEntry(entry, nowMs);
}

export async function fetchLeaderboard(
  save: GameSaveData,
  nowMs = Date.now(),
): Promise<{entries: LeaderboardEntry[]; source: 'firebase' | 'local'; error?: string}> {
  if (!isFirebaseConfigured) {
    const localSelf = buildLocalLeaderboardEntry(save, 'local_self');
    return {
      entries: [localSelf, ...getSeedBotEntries(nowMs)],
      source: 'local',
    };
  }

  try {
    if (auth.currentUser) {
      await seedLeaderboardBotsIfNeeded();
    }
    const [playerSnap, botSnap] = await Promise.all([
      getDocs(query(collection(db, 'leaderboard'), where('entryType', '==', 'player'), limit(40))),
      getDocs(query(collection(db, 'leaderboard'), where('entryType', '==', 'bot'), limit(15))),
    ]);
    const loaded: LeaderboardEntry[] = [];
    playerSnap.forEach((docSnap) => {
      const mapped = mapDocToEntry(docSnap.id, docSnap.data() as Record<string, unknown>, nowMs);
      if (mapped) loaded.push(mapped);
    });
    botSnap.forEach((docSnap) => {
      const mapped = mapDocToEntry(docSnap.id, docSnap.data() as Record<string, unknown>, nowMs);
      if (mapped) loaded.push(mapped);
    });

    // If collection is empty (e.g., guest opened before any signed-in player seeded bots), blend seed bots cleanly.
    const hasBots = loaded.some((e) => e.entryType === 'bot');
    const merged = hasBots ? loaded : [...loaded, ...getSeedBotEntries(nowMs)];

    const selfUid = auth.currentUser?.uid ?? 'local_self';
    const hasSelf = merged.some((e) => e.id === selfUid);
    if (!hasSelf) {
      merged.push(buildLocalLeaderboardEntry(save, selfUid));
    }

    return {entries: merged, source: 'firebase'};
  } catch (error) {
    const localSelf = buildLocalLeaderboardEntry(save, auth.currentUser?.uid ?? 'local_self');
    const msg = error instanceof Error ? error.message : 'Leaderboard fetch failed.';
    return {
      entries: [localSelf, ...getSeedBotEntries(nowMs)],
      source: 'local',
      error: msg,
    };
  }
}
