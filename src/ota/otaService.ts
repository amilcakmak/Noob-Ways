import {Capacitor, CapacitorHttp} from '@capacitor/core';
import {CapacitorUpdater} from '@capgo/capacitor-updater';
import {
  OTA_CURRENT_VERSION,
  OTA_HISTORY_LIMIT,
  OTA_MANIFEST_URL,
  OTA_RELEASES_API_URL,
  OTA_REQUEST_TIMEOUT_MS,
  OTA_STORAGE_KEY_READY,
  type OtaManifest,
  type OtaReleaseEntry,
} from './otaConfig';
import {
  deriveGitHubReleasesApiUrl,
  parseGitHubReleases,
  parseOtaManifest,
} from './otaLogic';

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

async function fetchJsonGet(url: string): Promise<unknown> {
  const sep = url.includes('?') ? '&' : '?';
  const bustedUrl = `${url}${sep}t=${Date.now()}`;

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
    return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), OTA_REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(bustedUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: {Accept: 'application/json'},
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchOtaManifest(manifestUrl = OTA_MANIFEST_URL): Promise<OtaManifest | null> {
  if (!manifestUrl) return null;
  try {
    const json = await fetchJsonGet(manifestUrl);
    return parseOtaManifest(json);
  } catch {
    return null;
  }
}

/**
 * Fetches up to the last 10 published OTA releases from GitHub Releases API,
 * falling back gracefully to the single latest ota-manifest.json if the API is
 * unavailable or rate-limited.
 */
export async function fetchOtaReleaseHistory(
  manifestUrl = OTA_MANIFEST_URL,
  explicitApiUrl = OTA_RELEASES_API_URL,
  limit = OTA_HISTORY_LIMIT,
): Promise<OtaReleaseEntry[]> {
  const apiUrl = deriveGitHubReleasesApiUrl(manifestUrl, explicitApiUrl);
  if (apiUrl) {
    try {
      const payload = await fetchJsonGet(apiUrl);
      const entries = parseGitHubReleases(payload, limit);
      if (entries.length > 0) return entries;
    } catch {
      // Fallback to single latest manifest below
    }
  }

  const latest = await fetchOtaManifest(manifestUrl);
  if (!latest) return [];
  return [{...latest, source: 'manifest'}];
}

export async function downloadOtaBundle(
  manifest: OtaManifest | OtaReleaseEntry,
  onProgress: (percent: number) => void,
): Promise<ReadyBundleRecord> {
  if (!isNativeOtaSupported()) {
    throw new Error('Native OTA updates require the Android app.');
  }

  // Enrich API-sourced release entry with its per-release manifest SHA-256 checksum when available
  let targetManifest: OtaManifest = manifest;
  if (!manifest.sha256 && 'manifestUrl' in manifest && manifest.manifestUrl) {
    const enriched = await fetchOtaManifest(manifest.manifestUrl);
    if (enriched) {
      targetManifest = {
        ...manifest,
        sha256: enriched.sha256,
        sizeBytes: enriched.sizeBytes ?? manifest.sizeBytes,
        zipUrl: enriched.zipUrl || manifest.zipUrl,
      };
    }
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
      url: targetManifest.zipUrl,
      version: targetManifest.version,
      checksum: targetManifest.sha256,
    });
    onProgress(100);
    const record: ReadyBundleRecord = {
      version: targetManifest.version,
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
