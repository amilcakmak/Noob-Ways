import {Capacitor, CapacitorHttp} from '@capacitor/core';
import {CapacitorUpdater} from '@capgo/capacitor-updater';
import {
  OTA_CURRENT_VERSION,
  OTA_MANIFEST_URL,
  OTA_REQUEST_TIMEOUT_MS,
  OTA_STORAGE_KEY_READY,
  type OtaManifest,
} from './otaConfig';
import {parseOtaManifest} from './otaLogic';

export interface ReadyBundleRecord {
  version: string;
  bundleId: string;
}

export function isNativeOtaSupported(): boolean {
  return Capacitor.isNativePlatform();
}

export async function notifyOtaAppReady(): Promise<void> {
  if (!isNativeOtaSupported()) return;
  try {
    await CapacitorUpdater.notifyAppReady();
  } catch {
    // Non-fatal: plugin may already be notified or unavailable in older shells
  }
}

export async function getActiveBundleVersion(): Promise<string> {
  if (!isNativeOtaSupported()) return OTA_CURRENT_VERSION;
  try {
    const info = await CapacitorUpdater.current();
    const ver = info?.bundle?.version;
    if (ver && ver !== 'builtin') return ver;
  } catch {
    // Fallback to build-time version string
  }
  return OTA_CURRENT_VERSION;
}

export function readReadyBundleCache(): ReadyBundleRecord | null {
  try {
    const raw = window.localStorage.getItem(OTA_STORAGE_KEY_READY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReadyBundleRecord>;
    if (typeof parsed.version === 'string' && typeof parsed.bundleId === 'string' && parsed.bundleId.length > 0) {
      return {version: parsed.version, bundleId: parsed.bundleId};
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function writeReadyBundleCache(record: ReadyBundleRecord | null): void {
  try {
    if (!record) {
      window.localStorage.removeItem(OTA_STORAGE_KEY_READY);
    } else {
      window.localStorage.setItem(OTA_STORAGE_KEY_READY, JSON.stringify(record));
    }
  } catch {
    // Ignore storage errors
  }
}

export async function fetchOtaManifest(manifestUrl = OTA_MANIFEST_URL): Promise<OtaManifest | null> {
  if (!manifestUrl) return null;
  const sep = manifestUrl.includes('?') ? '&' : '?';
  const bustedUrl = `${manifestUrl}${sep}t=${Date.now()}`;

  // Use native HTTP on Android/iOS so GitHub Releases 302 redirects to
  // objects.githubusercontent.com never fail with WebView CORS errors.
  if (isNativeOtaSupported()) {
    const res = await CapacitorHttp.get({
      url: bustedUrl,
      connectTimeout: OTA_REQUEST_TIMEOUT_MS,
      readTimeout: OTA_REQUEST_TIMEOUT_MS,
      headers: {
        'Cache-Control': 'no-cache',
        Accept: 'application/json',
      },
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status}`);
    }
    const payload = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    return parseOtaManifest(payload);
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), OTA_REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(bustedUrl, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json: unknown = await res.json();
    return parseOtaManifest(json);
  } finally {
    window.clearTimeout(timer);
  }
}

export async function downloadOtaBundle(
  manifest: OtaManifest,
  onProgress: (percent: number) => void,
): Promise<ReadyBundleRecord> {
  if (!isNativeOtaSupported()) {
    throw new Error('Native OTA updates require the Android app.');
  }

  const handle = await CapacitorUpdater.addListener('updaterEvent', (evt) => {
    if (evt?.type === 'download') {
      const pct = typeof evt.data?.percent === 'number'
        ? Math.max(0, Math.min(100, Math.round(evt.data.percent)))
        : 0;
      onProgress(pct);
    }
  });

  try {
    const info = await CapacitorUpdater.download({
      url: manifest.zipUrl,
      version: manifest.version,
      checksum: manifest.sha256,
    });
    onProgress(100);
    const record: ReadyBundleRecord = {
      version: manifest.version,
      bundleId: info.id,
    };
    writeReadyBundleCache(record);
    return record;
  } finally {
    await handle.remove();
  }
}

export async function applyOtaBundle(bundleId: string): Promise<void> {
  if (!isNativeOtaSupported()) return;
  writeReadyBundleCache(null);
  await CapacitorUpdater.set({id: bundleId});
}
