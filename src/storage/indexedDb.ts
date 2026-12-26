import type {GameSaveData} from '../core/types';
import {createDefaultSave, migrateSave, signSave, validateSave} from './saveService';

const DB_NAME = 'noobs_ways_db';
const DB_VERSION = 1;
const STORE_NAME = 'saves';
const PRIMARY_KEY = 'primary';
const BACKUP_KEY = 'backup';
const LS_FALLBACK_KEY = 'noobs_ways_fallback_save_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open error'));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as T) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

async function idbPut(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(value, key);
    req.onsuccess = () => {
      db.close();
      resolve();
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function saveGameLocal(save: GameSaveData): Promise<void> {
  const now = Date.now();
  const payload: GameSaveData = {
    ...save,
    savedAt: now,
    offline: {...save.offline, lastSavedAt: now},
  };
  payload.checksum = signSave(payload);

  try {
    const prev = await idbGet<GameSaveData>(PRIMARY_KEY);
    if (prev && validateSave(prev)) {
      await idbPut(BACKUP_KEY, prev);
    }
    await idbPut(PRIMARY_KEY, payload);
  } catch {
    // Graceful localStorage fallback (e.g. restricted private iframe)
    try {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }
}

export async function loadGameLocal(): Promise<{save: GameSaveData; recovered: boolean; isNew: boolean}> {
  try {
    const primary = await idbGet<unknown>(PRIMARY_KEY);
    if (validateSave(primary)) {
      return {save: migrateSave(primary), recovered: false, isNew: false};
    }
    const backup = await idbGet<unknown>(BACKUP_KEY);
    if (validateSave(backup)) {
      return {save: migrateSave(backup), recovered: true, isNew: false};
    }
  } catch {
    // Try localStorage fallback
  }

  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (validateSave(parsed)) {
        return {save: migrateSave(parsed), recovered: false, isNew: false};
      }
    }
  } catch {
    // Corrupted fallback ignored
  }

  return {save: createDefaultSave(), recovered: false, isNew: true};
}

export async function clearGameLocal(): Promise<void> {
  const fresh = createDefaultSave();
  try {
    await idbPut(PRIMARY_KEY, fresh);
    await idbPut(BACKUP_KEY, fresh);
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem(LS_FALLBACK_KEY);
  } catch {
    // Ignore
  }
}
