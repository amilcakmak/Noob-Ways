import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import type {GameSaveData} from '../core/types';
import {sanitizeFarmStats} from '../progression/farmPlanner';
import {sanitizeOnlineEnemyKills} from '../progression/petSystem';
import {sanitizeRuneTree} from '../progression/runeTreeSystem';
import {migrateSave, validateSave} from '../storage/saveService';
import {
  auth,
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from './firebaseClient';

export interface CloudSyncResult {
  ok: boolean;
  message: string;
  save?: GameSaveData;
  conflict?: boolean;
  user?: User | null;
  code?: string;
  providerDisabled?: boolean;
}

export interface CloudSaveSummary {
  displayName: string;
  saveVersion: number;
  currentFloor: number;
  highestFloor: number;
  prestigeLevel: number;
  profileLevel: number;
  savedAtMs: number;
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt: 'select_account'});

/**
 * Recursively strips undefined keys so Firestore accepts native map payloads cleanly.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Sanitizes and bounds the save payload to match firebase-blueprint.json & firestore.rules.
 */
export function sanitizeSaveForCloud(save: GameSaveData, uid: string): GameSaveData {
  const safeUsername = (save.profile.username || 'Adventurer').trim().slice(0, 80) || 'Adventurer';
  const safeParty = save.party.slice(0, 3);
  const safeTransactions = (save.economy.transactions ?? []).slice(-50);
  const safeItems = (save.inventory.items ?? []).slice(0, 100);
  const safeChecksum = (save.checksum || '').slice(0, 128);

  const normalized: GameSaveData = {
    version: Math.min(100, Math.max(1, Math.floor(save.version || 1))),
    savedAt: Math.max(0, Number.isFinite(save.savedAt) ? save.savedAt : Date.now()),
    checksum: safeChecksum,
    accountMode: 'cloud',
    userId: uid,
    profile: {
      ...save.profile,
      username: safeUsername,
    },
    settings: save.settings,
    economy: {
      ...save.economy,
      transactions: safeTransactions,
    },
    dungeon: {
      ...save.dungeon,
      currentFloor: Math.max(1, Math.min(1000000, Math.floor(save.dungeon.currentFloor || 1))),
      highestFloor: Math.max(1, Math.min(1000000, Math.floor(save.dungeon.highestFloor || 1))),
    },
    party: safeParty.length > 0 ? safeParty : ['demirkan'],
    heroes: save.heroes,
    heroBoxes: Math.max(0, Math.min(1000000, Math.floor(save.heroBoxes || 0))),
    inventory: {
      ...save.inventory,
      items: safeItems,
      pendingLootQueue: (save.inventory.pendingLootQueue ?? []).slice(0, 40),
      cube: {
        level: Math.max(1, Math.min(50, Math.floor(Number(save.inventory.cube?.level) || 1))),
        xp: Math.max(0, Math.floor(Number(save.inventory.cube?.xp) || 0)),
        totalSmelted: Math.max(0, Math.floor(Number(save.inventory.cube?.totalSmelted) || 0)),
        totalSynthesized: Math.max(0, Math.floor(Number(save.inventory.cube?.totalSynthesized) || 0)),
      },
    },
    runeTree: sanitizeRuneTree(save.runeTree),
    pets: save.pets,
    activePetId: save.activePetId ? save.activePetId.slice(0, 64) : null,
    onlineEnemyKills: sanitizeOnlineEnemyKills(save.onlineEnemyKills),
    farmStats: sanitizeFarmStats(save.farmStats),
    pvp: {
      ...save.pvp,
      autoOpenRewardCards: Boolean(save.pvp.autoOpenRewardCards),
      claimedRunIds: (save.pvp.claimedRunIds ?? []).slice(-25),
      cycleChestsEarned: Math.max(0, Math.min(5, Math.floor(Number(save.pvp.cycleChestsEarned) || 0))),
      cycleChestsOpened: Math.max(0, Math.min(5, Math.floor(Number(save.pvp.cycleChestsOpened) || 0))),
      chestCooldownEndsAt: Math.max(0, Math.floor(Number(save.pvp.chestCooldownEndsAt) || 0)),
      chestAdReductionsUsed: Math.max(0, Math.min(3, Math.floor(Number(save.pvp.chestAdReductionsUsed) || 0))),
    },
    prestige: save.prestige,
    clan: save.clan,
    quests: save.quests,
    offline: save.offline,
    ads: save.ads,
  };

  return stripUndefined(normalized);
}

export function getCloudUser(): User | null {
  return auth.currentUser;
}

function extractAuthCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as {code?: unknown}).code === 'string') {
    return (error as {code: string}).code;
  }
  return '';
}

function mapAuthError(error: unknown, fallback: string, lang: 'tr' | 'en' = 'tr'): {
  message: string;
  code: string;
  providerDisabled: boolean;
} {
  const code = extractAuthCode(error);
  const tr = lang === 'tr';
  const providerDisabled =
    code === 'auth/operation-not-allowed' ||
    code === 'auth/admin-restricted-operation';

  if (providerDisabled) {
    return {
      code,
      providerDisabled: true,
      message: tr
        ? 'Bu giriş yöntemi Firebase Console’da henüz etkin değil. Authentication → Sign-in method bölümünden açabilirsiniz.'
        : 'This sign-in provider is not enabled yet in Firebase Console (Authentication → Sign-in method).',
    };
  }
  if (code === 'auth/invalid-email') {
    return {code, providerDisabled: false, message: tr ? 'Geçersiz e-posta adresi.' : 'Invalid email address.'};
  }
  if (code === 'auth/weak-password') {
    return {code, providerDisabled: false, message: tr ? 'Şifre en az 6 karakter olmalıdır.' : 'Password must be at least 6 characters.'};
  }
  if (code === 'auth/email-already-in-use') {
    return {code, providerDisabled: false, message: tr ? 'Bu e-posta zaten kayıtlı. Giriş sekmesini deneyin.' : 'Email is already registered. Try signing in.'};
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return {code, providerDisabled: false, message: tr ? 'E-posta veya şifre hatalı.' : 'Incorrect email or password.'};
  }
  if (code === 'auth/too-many-requests') {
    return {code, providerDisabled: false, message: tr ? 'Çok fazla deneme yapıldı. Biraz bekleyin.' : 'Too many attempts. Please wait a moment.'};
  }
  if (code === 'auth/popup-closed-by-user') {
    return {code, providerDisabled: false, message: tr ? 'Giriş penceresi kapatıldı.' : 'Sign-in popup was closed.'};
  }
  return {
    code,
    providerDisabled: false,
    message: error instanceof Error ? error.message : fallback,
  };
}

export async function signInWithGoogle(): Promise<CloudSyncResult> {
  if (!isFirebaseConfigured) {
    return {
      ok: false,
      message: 'Firebase configuration is unavailable. Running in Guest mode.',
    };
  }
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return {
      ok: true,
      user: result.user,
      message: `Signed in as ${result.user.displayName || result.user.email || 'Google User'}.`,
    };
  } catch (error) {
    const mapped = mapAuthError(error, 'Google sign-in failed.');
    return {ok: false, ...mapped};
  }
}

export async function signInWithEmail(
  email: string,
  password: string,
  lang: 'tr' | 'en' = 'tr',
): Promise<CloudSyncResult> {
  if (!isFirebaseConfigured) {
    return {
      ok: false,
      message: lang === 'tr' ? 'Firebase yapılandırması bulunamadı.' : 'Firebase configuration is unavailable.',
    };
  }
  try {
    const result = await signInWithEmailAndPassword(auth, email.trim(), password);
    return {
      ok: true,
      user: result.user,
      message: lang === 'tr' ? 'E-posta ile giriş yapıldı.' : 'Signed in with email.',
    };
  } catch (error) {
    const mapped = mapAuthError(error, 'Email sign-in failed.', lang);
    return {ok: false, ...mapped};
  }
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string,
  lang: 'tr' | 'en' = 'tr',
): Promise<CloudSyncResult> {
  if (!isFirebaseConfigured) {
    return {
      ok: false,
      message: lang === 'tr' ? 'Firebase yapılandırması bulunamadı.' : 'Firebase configuration is unavailable.',
    };
  }
  try {
    const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const safeName = displayName.trim().slice(0, 32);
    if (safeName) {
      await updateProfile(result.user, {displayName: safeName}).catch(() => {});
    }
    return {
      ok: true,
      user: result.user,
      message: lang === 'tr' ? 'Hesap oluşturuldu ve giriş yapıldı.' : 'Account created and signed in.',
    };
  } catch (error) {
    const mapped = mapAuthError(error, 'Account creation failed.', lang);
    return {ok: false, ...mapped};
  }
}

export async function signInAsGuestCloud(lang: 'tr' | 'en' = 'tr'): Promise<CloudSyncResult> {
  if (!isFirebaseConfigured) {
    return {
      ok: false,
      providerDisabled: true,
      message: lang === 'tr' ? 'Yerel misafir modunda devam ediliyor.' : 'Continuing in local Guest mode.',
    };
  }
  try {
    const result = await signInAnonymously(auth);
    return {
      ok: true,
      user: result.user,
      message: lang === 'tr' ? 'Misafir oturumu başlatıldı.' : 'Guest session started.',
    };
  } catch (error) {
    const mapped = mapAuthError(error, 'Guest sign-in failed.', lang);
    return {ok: false, ...mapped};
  }
}

export async function signOutCloud(): Promise<void> {
  await signOut(auth);
}

export async function uploadCloudSave(save: GameSaveData, force = false): Promise<CloudSyncResult> {
  if (!isFirebaseConfigured) {
    return {ok: false, message: 'Firebase not configured. Local IndexedDB save is active.'};
  }
  const user = auth.currentUser;
  if (!user) {
    return {ok: false, message: 'Sign in with Google first to sync to Firebase.'};
  }
  if (!user.emailVerified) {
    return {ok: false, message: 'A verified Google account email is required to sync.'};
  }

  const uid = user.uid;
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/profile`;
  const savePath = `users/${uid}/saves/main`;

  const userRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'profile');
  const saveRef = doc(db, 'users', uid, 'saves', 'main');

  let existingUserSnap;
  let existingPrivateSnap;
  let existingSaveSnap;

  try {
    existingUserSnap = await getDoc(userRef);
    existingPrivateSnap = user.email ? await getDoc(privateRef) : null;
    existingSaveSnap = await getDoc(saveRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, savePath);
  }

  if (!force && existingSaveSnap.exists()) {
    const remoteSavedAt = Number(existingSaveSnap.data()?.savedAtMs ?? 0);
    if (remoteSavedAt > save.savedAt + 5000) {
      return {
        ok: false,
        conflict: true,
        message: 'A newer cloud save was detected. Download it or confirm overwrite.',
      };
    }
  }

  const sanitized = sanitizeSaveForCloud(save, uid);
  const displayName = (sanitized.profile.username || user.displayName || 'Adventurer').slice(0, 80);
  const summaryFields = {
    displayName,
    saveVersion: sanitized.version,
    currentFloor: sanitized.dungeon.currentFloor,
    highestFloor: sanitized.dungeon.highestFloor,
    prestigeLevel: Math.max(0, Math.min(10000, Math.floor(sanitized.prestige.level || 0))),
    profileLevel: Math.max(1, Math.min(10000, Math.floor(sanitized.profile.level || 1))),
    savedAtMs: sanitized.savedAt,
  };

  try {
    const batch = writeBatch(db);

    if (!existingUserSnap.exists()) {
      batch.set(userRef, {
        ownerId: uid,
        ...summaryFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(userRef, {
        ...summaryFields,
        updatedAt: serverTimestamp(),
      });
    }

    if (user.email) {
      if (!existingPrivateSnap?.exists()) {
        batch.set(privateRef, {
          ownerId: uid,
          email: user.email.slice(0, 254),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(privateRef, {
          email: user.email.slice(0, 254),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (!existingSaveSnap.exists()) {
      batch.set(saveRef, {
        ownerId: uid,
        version: sanitized.version,
        savedAtMs: sanitized.savedAt,
        payload: sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(saveRef, {
        version: sanitized.version,
        savedAtMs: sanitized.savedAt,
        payload: sanitized,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return {ok: true, message: 'Cloud save uploaded to Firebase.'};
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${userPath} | ${privatePath} | ${savePath}`);
  }
}

export async function downloadCloudSave(): Promise<CloudSyncResult> {
  if (!isFirebaseConfigured) {
    return {ok: false, message: 'Firebase not configured.'};
  }
  const user = auth.currentUser;
  if (!user) {
    return {ok: false, message: 'Sign in with Google first to download cloud save.'};
  }

  const savePath = `users/${user.uid}/saves/main`;
  const saveRef = doc(db, 'users', user.uid, 'saves', 'main');

  try {
    const snap = await getDoc(saveRef);
    if (!snap.exists()) {
      return {ok: false, message: 'No cloud save found yet.'};
    }
    const payload = snap.data()?.payload;
    if (!validateSave(payload)) {
      return {ok: false, message: 'Cloud save failed validation.'};
    }
    return {ok: true, message: 'Cloud save loaded from Firebase.', save: migrateSave(payload)};
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, savePath);
  }
}

export async function getCloudSaveSummary(): Promise<CloudSaveSummary | null> {
  const user = auth.currentUser;
  if (!isFirebaseConfigured || !user) return null;

  const userPath = `users/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      displayName: String(d.displayName ?? 'Adventurer'),
      saveVersion: Number(d.saveVersion ?? 1),
      currentFloor: Number(d.currentFloor ?? 1),
      highestFloor: Number(d.highestFloor ?? 1),
      prestigeLevel: Number(d.prestigeLevel ?? 0),
      profileLevel: Number(d.profileLevel ?? 1),
      savedAtMs: Number(d.savedAtMs ?? 0),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}
