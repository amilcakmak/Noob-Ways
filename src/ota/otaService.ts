import {Capacitor, CapacitorHttp} from '@capacitor/core';
import {CapacitorUpdater} from '@capgo/capacitor-updater';
import {
  OTA_CURRENT_VERSION,
  OTA_HISTORY_LIMIT,
  OTA_HISTORY_URL,
  OTA_MANIFEST_SOURCE,
  OTA_MANIFEST_URL,
  OTA_MAX_DIAGNOSTIC_LOGS,
  OTA_RELEASES_API_URL,
  OTA_REQUEST_TIMEOUT_MS,
  OTA_STORAGE_KEY_READY,
  type OtaBundleDiagnostics,
  type OtaDiagnosticLog,
  type OtaLogLevel,
  type OtaManifest,
  type OtaReleaseEntry,
} from './otaConfig';
import {
  appendDiagnosticLog,
  deriveGitHubReleasesApiUrl,
  deriveOtaHistoryUrl,
  parseGitHubReleases,
  parseOtaHistory,
  parseOtaManifest,
  resolveActiveBundleVersion,
  shouldFallbackToWebFetch,
} from './otaLogic';

export interface ReadyBundleRecord {
  version: string;
  bundleId: string;
}

export interface OtaManifestFetchResult {
  manifest: OtaManifest | null;
  error: string | null;
}

export interface OtaReleaseHistoryResult {
  entries: OtaReleaseEntry[];
  error: string | null;
  source: 'r2' | 'api' | 'manifest' | 'none';
}

type LogListener = (logs: OtaDiagnosticLog[]) => void;

let diagnosticLogs: OtaDiagnosticLog[] = [];
let nextLogId = 1;
const logListeners = new Set<LogListener>();

function emitLogListeners(): void {
  const snapshot = diagnosticLogs;
  for (const listener of logListeners) {
    try {
      listener(snapshot);
    } catch {
      // Never break OTA pipeline because of a UI subscriber
    }
  }
}

export function addOtaLog(
  level: OtaLogLevel,
  tag: string,
  message: string,
  opts?: {consoleOnlyWarn?: boolean},
): void {
  const now = new Date();
  const timestamp = now.toTimeString().slice(0, 8);
  const entry: OtaDiagnosticLog = {
    id: nextLogId++,
    timestamp,
    level,
    tag,
    message,
  };
  diagnosticLogs = appendDiagnosticLog(diagnosticLogs, entry, OTA_MAX_DIAGNOSTIC_LOGS);

  const line = `[NoobsWays OTA] [${tag}] ${message}`;
  if (level === 'error' && !opts?.consoleOnlyWarn) console.error(line);
  else if (level === 'error' || level === 'warn') console.warn(line);
  else console.log(line);

  emitLogListeners();
}

export function getOtaLogs(): OtaDiagnosticLog[] {
  return diagnosticLogs;
}

export function clearOtaLogs(): void {
  diagnosticLogs = [];
  emitLogListeners();
}

export function subscribeOtaLogs(listener: LogListener): () => void {
  logListeners.add(listener);
  listener(diagnosticLogs);
  return () => {
    logListeners.delete(listener);
  };
}

function resolveHistoryUrlForDiag(): string {
  return (
    deriveOtaHistoryUrl(OTA_MANIFEST_URL, OTA_HISTORY_URL) ??
    deriveGitHubReleasesApiUrl(OTA_MANIFEST_URL, OTA_RELEASES_API_URL) ??
    ''
  );
}

export function createInitialDiagnostics(): OtaBundleDiagnostics {
  return {
    bundleId: isNativeOtaSupported() ? 'checking...' : 'web',
    bundleVersion: OTA_CURRENT_VERSION,
    nativeVersion: isNativeOtaSupported() ? 'unknown' : 'web',
    activeVersion: OTA_CURRENT_VERSION,
    manifestUrl: OTA_MANIFEST_URL,
    historyUrl: resolveHistoryUrlForDiag(),
    manifestSource: OTA_MANIFEST_SOURCE,
  };
}

export function isNativeOtaSupported(): boolean {
  return Capacitor.isNativePlatform();
}

function describeError(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err.trim();
  try {
    return JSON.stringify(err);
  } catch {
    return 'Unknown error';
  }
}

export async function notifyOtaAppReady(): Promise<void> {
  if (!isNativeOtaSupported()) return;
  try {
    await CapacitorUpdater.notifyAppReady();
    addOtaLog('info', 'ready', 'notifyAppReady() succeeded');
  } catch (err) {
    addOtaLog('warn', 'ready', `notifyAppReady() warning: ${describeError(err)}`);
  }
}

export async function getActiveBundleInfo(): Promise<OtaBundleDiagnostics> {
  const historyUrl = resolveHistoryUrlForDiag();
  if (!isNativeOtaSupported()) {
    return {
      bundleId: 'web',
      bundleVersion: OTA_CURRENT_VERSION,
      nativeVersion: 'web',
      activeVersion: OTA_CURRENT_VERSION,
      manifestUrl: OTA_MANIFEST_URL,
      historyUrl,
      manifestSource: OTA_MANIFEST_SOURCE,
    };
  }

  try {
    const info = await CapacitorUpdater.current();
    const bundleId = info?.bundle?.id ?? 'unknown';
    const bundleVersion = info?.bundle?.version ?? '';
    const nativeVersion = info?.native ?? 'unknown';
    const activeVersion = resolveActiveBundleVersion(bundleId, bundleVersion, OTA_CURRENT_VERSION);
    addOtaLog(
      'info',
      'bundle',
      `id=${bundleId} bundleVer=${bundleVersion || '(empty)'} native=${nativeVersion} -> active=${activeVersion}`,
    );
    return {
      bundleId,
      bundleVersion: bundleVersion || 'unknown',
      nativeVersion,
      activeVersion,
      manifestUrl: OTA_MANIFEST_URL,
      historyUrl,
      manifestSource: OTA_MANIFEST_SOURCE,
    };
  } catch (err) {
    addOtaLog('warn', 'bundle', `current() failed: ${describeError(err)}`);
    return {
      bundleId: 'unknown',
      bundleVersion: OTA_CURRENT_VERSION,
      nativeVersion: 'unknown',
      activeVersion: OTA_CURRENT_VERSION,
      manifestUrl: OTA_MANIFEST_URL,
      historyUrl,
      manifestSource: OTA_MANIFEST_SOURCE,
    };
  }
}

export async function getActiveBundleVersion(): Promise<string> {
  const diag = await getActiveBundleInfo();
  return diag.activeVersion;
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

function summarizeBodySnippet(data: unknown): string {
  try {
    const raw = typeof data === 'string' ? data : JSON.stringify(data);
    if (!raw) return '';
    return raw.replace(/\s+/g, ' ').trim().slice(0, 120);
  } catch {
    return '';
  }
}

async function fetchViaWebOnce(
  bustedUrl: string,
  acceptHeader: string | undefined,
  tag: string,
  label: string,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), OTA_REQUEST_TIMEOUT_MS);
  try {
    // Omit custom headers & cache directives for public R2/HTTPS URLs so the browser
    // sends a simple CORS GET with zero OPTIONS preflight round-trip (the `?t=` query
    // parameter already busts caches).
    const res = await fetch(bustedUrl, {
      method: 'GET',
      ...(acceptHeader ? {headers: {Accept: acceptHeader}} : {}),
      signal: controller.signal,
    });
    if (!res.ok) {
      const msg = `HTTP ${res.status}`;
      addOtaLog('error', tag, `${label} ${msg}`, {consoleOnlyWarn: !isNativeOtaSupported()});
      throw new Error(msg);
    }
    addOtaLog('info', tag, `${label} HTTP ${res.status} OK`);
    return await res.json();
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      const msg = `Request timed out (${OTA_REQUEST_TIMEOUT_MS}ms)`;
      addOtaLog('error', tag, `${label} ${msg}`, {consoleOnlyWarn: !isNativeOtaSupported()});
      throw new Error(msg);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchViaWeb(
  bustedUrl: string,
  acceptHeader: string | undefined,
  tag: string,
  isFallback: boolean,
): Promise<unknown> {
  const label = isFallback ? 'fetch-fallback' : 'fetch';
  const maxAttempts = 2;
  let lastErr: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fetchViaWebOnce(bustedUrl, acceptHeader, tag, attempt > 1 ? `${label}-retry` : label);
    } catch (err) {
      lastErr = err;
      const msg = describeError(err);
      if (attempt < maxAttempts && shouldFallbackToWebFetch(msg)) {
        addOtaLog('warn', tag, `${label} attempt ${attempt} failed (${msg}); retrying once`);
        await new Promise((resolve) => window.setTimeout(resolve, 350));
        continue;
      }
      break;
    }
  }

  const rawMsg = describeError(lastErr);
  if (!isFallback && /failed to fetch/i.test(rawMsg)) {
    const netMsg = `${rawMsg} (network/CORS blocked or r2.dev unreachable from this browser)`;
    addOtaLog('warn', tag, netMsg);
    throw new Error(netMsg);
  }
  throw lastErr instanceof Error ? lastErr : new Error(rawMsg);
}

function appendR2NetworkHint(url: string, msg: string): string {
  if (/\.r2\.dev\b/i.test(url) && /tls|ssl|time\s*out|abort|failed to fetch|reset|connection/i.test(msg)) {
    return `${msg} (r2.dev may be blocked/throttled by ISP — custom domain recommended)`;
  }
  return msg;
}

async function fetchJsonGet(url: string, tag: string): Promise<unknown> {
  const sep = url.includes('?') ? '&' : '?';
  const bustedUrl = `${url}${sep}t=${Date.now()}`;
  const isGitHubApi = /^https:\/\/api\.github\.com\//i.test(url);
  const nativeAcceptHeader = isGitHubApi ? 'application/vnd.github+json' : 'application/json';
  const webAcceptHeader = isGitHubApi ? 'application/vnd.github+json' : undefined;
  const useNativeHttp = isNativeOtaSupported();

  addOtaLog('info', tag, `GET (${useNativeHttp ? 'CapacitorHttp' : 'fetch'}) ${url}`);

  // Use native HTTP first on Android/iOS (bypasses CORS), then automatically fall back
  // to Chromium WebView fetch() on transport/TLS/timeout failures (Conscrypt quirks).
  if (useNativeHttp) {
    try {
      const res = await CapacitorHttp.get({
        url: bustedUrl,
        connectTimeout: OTA_REQUEST_TIMEOUT_MS,
        readTimeout: OTA_REQUEST_TIMEOUT_MS,
        headers: {
          'Cache-Control': 'no-cache',
          Accept: nativeAcceptHeader,
          // GitHub REST API rejects non-browser clients without a User-Agent (HTTP 403)
          'User-Agent': 'Noobs-Ways-Android-OTA/1.0',
        },
      });
      if (res.status < 200 || res.status >= 300) {
        const snippet = summarizeBodySnippet(res.data);
        const msg = snippet ? `HTTP ${res.status}: ${snippet}` : `HTTP ${res.status}`;
        addOtaLog('error', tag, msg);
        throw new Error(msg);
      }
      addOtaLog('info', tag, `HTTP ${res.status} OK`);
      if (typeof res.data === 'string') {
        try {
          return JSON.parse(res.data);
        } catch (err) {
          const msg = `Invalid JSON response: ${describeError(err)}`;
          addOtaLog('error', tag, msg);
          throw new Error(msg);
        }
      }
      return res.data;
    } catch (err) {
      const nativeMsg = describeError(err);
      if (!shouldFallbackToWebFetch(nativeMsg)) {
        throw err;
      }
      addOtaLog('warn', tag, `CapacitorHttp failed (${nativeMsg}); retrying via WebView fetch`);
      try {
        return await fetchViaWeb(bustedUrl, webAcceptHeader, tag, true);
      } catch (webErr) {
        const webMsg = describeError(webErr);
        throw new Error(appendR2NetworkHint(url, `${nativeMsg} | fetch: ${webMsg}`));
      }
    }
  }

  try {
    return await fetchViaWeb(bustedUrl, webAcceptHeader, tag, false);
  } catch (err) {
    throw new Error(appendR2NetworkHint(url, describeError(err)));
  }
}

export async function fetchOtaManifestResult(
  manifestUrl = OTA_MANIFEST_URL,
): Promise<OtaManifestFetchResult> {
  if (!manifestUrl) {
    const msg = 'Manifest URL is empty';
    addOtaLog('error', 'manifest', msg);
    return {manifest: null, error: msg};
  }
  try {
    const json = await fetchJsonGet(manifestUrl, 'manifest');
    const parsed = parseOtaManifest(json);
    if (!parsed) {
      const msg = 'Manifest validation failed (missing version or https zipUrl)';
      addOtaLog('error', 'manifest', msg);
      return {manifest: null, error: msg};
    }
    addOtaLog(
      'info',
      'manifest',
      `Parsed v${parsed.version} force=${parsed.forceUpdate} sha256=${parsed.sha256 ? 'yes' : 'no'}`,
    );
    return {manifest: parsed, error: null};
  } catch (err) {
    const msg = describeError(err);
    addOtaLog('error', 'manifest', `Failed: ${msg}`, {consoleOnlyWarn: !isNativeOtaSupported()});
    return {manifest: null, error: msg};
  }
}

export async function fetchOtaManifest(manifestUrl = OTA_MANIFEST_URL): Promise<OtaManifest | null> {
  const res = await fetchOtaManifestResult(manifestUrl);
  return res.manifest;
}

/**
 * Fetches up to the last 10 published OTA releases from Cloudflare R2 `ota-history.json`
 * (or legacy GitHub Releases API when a github.com release manifest URL is configured),
 * falling back to the single latest `ota-manifest.json` while preserving real errors.
 */
export async function fetchOtaReleaseHistoryResult(
  manifestUrl = OTA_MANIFEST_URL,
  explicitApiUrl = OTA_RELEASES_API_URL,
  limit = OTA_HISTORY_LIMIT,
  explicitHistoryUrl = OTA_HISTORY_URL,
): Promise<OtaReleaseHistoryResult> {
  let primaryError: string | null = null;

  // 1. Primary path: Cloudflare R2 / HTTPS ota-history.json (no token, includes SHA-256)
  const historyUrl = deriveOtaHistoryUrl(manifestUrl, explicitHistoryUrl);
  if (historyUrl) {
    try {
      const payload = await fetchJsonGet(historyUrl, 'history-r2');
      const entries = parseOtaHistory(payload, limit);
      if (entries.length > 0) {
        addOtaLog('info', 'history-r2', `Loaded ${entries.length} release(s) from R2`);
        return {entries, error: null, source: 'r2'};
      }
      primaryError = 'ota-history.json returned 0 valid OTA releases';
      addOtaLog('warn', 'history-r2', primaryError);
    } catch (err) {
      primaryError = describeError(err);
      addOtaLog('warn', 'history-r2', `Fallback to manifest: ${primaryError}`);
    }
  } else {
    // 2. Legacy optional path: GitHub Releases API (when using a GitHub Release URL)
    const apiUrl = deriveGitHubReleasesApiUrl(manifestUrl, explicitApiUrl);
    if (apiUrl) {
      try {
        const payload = await fetchJsonGet(apiUrl, 'history-api');
        const entries = parseGitHubReleases(payload, limit);
        if (entries.length > 0) {
          addOtaLog('info', 'history-api', `Loaded ${entries.length} release(s)`);
          return {entries, error: null, source: 'api'};
        }
        primaryError = 'GitHub Releases API returned 0 valid OTA releases';
        addOtaLog('warn', 'history-api', primaryError);
      } catch (err) {
        primaryError = describeError(err);
        addOtaLog('warn', 'history-api', `Fallback to manifest: ${primaryError}`);
      }
    }
  }

  // 3. Fallback: single latest ota-manifest.json
  const latest = await fetchOtaManifestResult(manifestUrl);
  if (latest.manifest) {
    addOtaLog('info', 'history', `Fallback loaded latest v${latest.manifest.version}`);
    return {entries: [{...latest.manifest, source: 'manifest'}], error: null, source: 'manifest'};
  }

  const combinedError = latest.error || primaryError || 'No OTA releases available';
  return {entries: [], error: combinedError, source: 'none'};
}

export async function fetchOtaReleaseHistory(
  manifestUrl = OTA_MANIFEST_URL,
  explicitApiUrl = OTA_RELEASES_API_URL,
  limit = OTA_HISTORY_LIMIT,
): Promise<OtaReleaseEntry[]> {
  const res = await fetchOtaReleaseHistoryResult(manifestUrl, explicitApiUrl, limit);
  return res.entries;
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

  const validChecksum =
    targetManifest.sha256 && /^[0-9a-f]{64}$/i.test(targetManifest.sha256)
      ? targetManifest.sha256.toLowerCase()
      : undefined;

  addOtaLog(
    'info',
    'download',
    `Starting v${targetManifest.version} checksum=${validChecksum ? 'yes' : 'none'} url=${targetManifest.zipUrl}`,
  );

  let lastLoggedQuarter = -1;
  const handle = await CapacitorUpdater.addListener('updaterEvent', (evt) => {
    if (!evt) return;
    if (evt.type === 'download') {
      const pct = typeof evt.data?.percent === 'number'
        ? Math.max(0, Math.min(100, Math.round(evt.data.percent)))
        : 0;
      const quarter = Math.floor(pct / 25);
      if (quarter > lastLoggedQuarter) {
        lastLoggedQuarter = quarter;
        addOtaLog('info', 'capgo', `download progress ${pct}%`);
      }
      onProgress(pct);
    } else if (evt.type === 'downloadComplete') {
      addOtaLog('info', 'capgo', `downloadComplete id=${evt.data?.bundle?.id ?? 'unknown'}`);
    } else if (evt.type === 'downloadFailed') {
      addOtaLog('error', 'capgo', `downloadFailed ver=${evt.data?.version ?? 'unknown'}`);
    } else if (evt.type === 'updateFailed') {
      addOtaLog('error', 'capgo', `updateFailed id=${evt.data?.bundle?.id ?? 'unknown'}`);
    } else if (evt.type === 'set') {
      addOtaLog('info', 'capgo', `set id=${evt.data?.bundle?.id ?? 'unknown'}`);
    }
  });

  try {
    const info = await CapacitorUpdater.download({
      url: targetManifest.zipUrl,
      version: targetManifest.version,
      ...(validChecksum ? {checksum: validChecksum} : {}),
    });
    onProgress(100);
    const record: ReadyBundleRecord = {
      version: targetManifest.version,
      bundleId: info.id,
    };
    addOtaLog('info', 'download', `Completed v${record.version} id=${record.bundleId}`);
    writeReadyBundleCache(record);
    return record;
  } catch (err) {
    addOtaLog('error', 'download', `Failed v${targetManifest.version}: ${describeError(err)}`);
    throw err;
  } finally {
    await handle.remove();
  }
}

export async function applyOtaBundle(bundleId: string): Promise<void> {
  if (!isNativeOtaSupported()) return;
  addOtaLog('info', 'apply', `Applying bundle id=${bundleId}`);
  writeReadyBundleCache(null);
  try {
    await CapacitorUpdater.set({id: bundleId});
  } catch (err) {
    addOtaLog('error', 'apply', `set(${bundleId}) failed: ${describeError(err)}`);
    throw err;
  }
}
