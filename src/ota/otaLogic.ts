import type {OtaBundleDiagnostics, OtaDiagnosticLog, OtaManifest, OtaReleaseEntry} from './otaConfig';
import type {Language} from '../core/types';

/**
 * Compares version strings supporting semver (e.g., "1.2.3", "v1.2.3")
 * and build suffixes (e.g., "2027.01.01-b12").
 * Returns >0 if a > b, <0 if a < b, 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const normA = a.trim().replace(/^v/i, '');
  const normB = b.trim().replace(/^v/i, '');
  if (normA === normB) return 0;

  const [coreA, buildA = ''] = normA.split('-', 2);
  const [coreB, buildB = ''] = normB.split('-', 2);

  const partsA = coreA.split('.').map((p) => Number.parseInt(p, 10) || 0);
  const partsB = coreB.split('.').map((p) => Number.parseInt(p, 10) || 0);
  const maxLen = Math.max(partsA.length, partsB.length);

  for (let i = 0; i < maxLen; i++) {
    const numA = partsA[i] ?? 0;
    const numB = partsB[i] ?? 0;
    if (numA !== numB) return numA > numB ? 1 : -1;
  }

  if (buildA === buildB) return 0;
  const bNumA = buildA ? Number.parseInt(buildA.replace(/\D+/g, ''), 10) : 0;
  const bNumB = buildB ? Number.parseInt(buildB.replace(/\D+/g, ''), 10) : 0;
  if (Number.isFinite(bNumA) && Number.isFinite(bNumB) && bNumA !== bNumB) {
    return bNumA > bNumB ? 1 : -1;
  }
  return buildA.localeCompare(buildB);
}

/**
 * Strictly validates an untrusted JSON payload into a safe OtaManifest.
 * Returns null if required fields are missing or URL protocol is unsafe.
 */
export function parseOtaManifest(raw: unknown): OtaManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;

  const version = typeof rec.version === 'string' ? rec.version.trim() : '';
  const zipUrl = typeof rec.zipUrl === 'string' ? rec.zipUrl.trim() : '';
  if (!version || version.length > 64) return null;
  if (!zipUrl) return null;

  try {
    const parsed = new URL(zipUrl);
    if (parsed.protocol !== 'https:') return null;
  } catch {
    return null;
  }

  const sha256Raw = typeof rec.sha256 === 'string' ? rec.sha256.trim().toLowerCase() : '';
  const sha256 = /^[0-9a-f]{64}$/.test(sha256Raw) ? sha256Raw : undefined;

  const sizeNum = typeof rec.sizeBytes === 'number' && Number.isFinite(rec.sizeBytes) && rec.sizeBytes > 0
    ? Math.floor(rec.sizeBytes)
    : undefined;

  const minSupportedVersion =
    typeof rec.minSupportedVersion === 'string' && rec.minSupportedVersion.trim().length > 0
      ? rec.minSupportedVersion.trim()
      : undefined;

  const releaseDate =
    typeof rec.releaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.releaseDate.trim())
      ? rec.releaseDate.trim()
      : undefined;

  const displayVersion =
    typeof rec.displayVersion === 'string' && rec.displayVersion.trim().length > 0
      ? rec.displayVersion.trim().slice(0, 80)
      : undefined;

  return {
    version,
    releaseDate,
    displayVersion,
    zipUrl,
    sha256,
    sizeBytes: sizeNum,
    forceUpdate: rec.forceUpdate === true,
    minSupportedVersion,
    notesTr: typeof rec.notesTr === 'string' ? rec.notesTr.slice(0, 280) : undefined,
    notesEn: typeof rec.notesEn === 'string' ? rec.notesEn.slice(0, 280) : undefined,
    publishedAt: typeof rec.publishedAt === 'string' ? rec.publishedAt.slice(0, 64) : undefined,
  };
}

export function formatDisplayVersion(
  version: string,
  releaseDate?: string,
  displayVersion?: string,
): string {
  if (displayVersion && displayVersion.trim().length > 0) return displayVersion.trim();
  const clean = version.trim().replace(/^v/i, '');
  if (releaseDate && /^\d{4}-\d{2}-\d{2}$/.test(releaseDate.trim())) {
    return `v${clean} · ${releaseDate.trim()}`;
  }
  return `v${clean}`;
}

export function isUpdateAvailable(currentVersion: string, manifest: OtaManifest | null): boolean {
  if (!manifest) return false;
  return compareVersions(manifest.version, currentVersion) > 0;
}

export function isUpdateMandatory(currentVersion: string, manifest: OtaManifest | null): boolean {
  if (!manifest || !isUpdateAvailable(currentVersion, manifest)) return false;
  if (manifest.forceUpdate) return true;
  if (manifest.minSupportedVersion && compareVersions(currentVersion, manifest.minSupportedVersion) < 0) {
    return true;
  }
  return false;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

/**
 * Formats a release timestamp relative to `nowMs` in the active UI language.
 * Examples:
 *  - en: "update released 7 minutes ago"
 *  - tr: "güncelleme 7 dakika önce yayınlandı"
 */
export function formatRelativeReleaseTime(
  publishedAt?: string,
  lang: Language = 'en',
  nowMs = Date.now(),
): string {
  if (!publishedAt) return '';
  const ts = Date.parse(publishedAt);
  if (!Number.isFinite(ts)) return '';

  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) {
    return lang === 'tr' ? 'güncelleme az önce yayınlandı' : 'update released just now';
  }

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    if (lang === 'tr') return `güncelleme ${diffMin} dakika önce yayınlandı`;
    return `update released ${diffMin} ${diffMin === 1 ? 'minute' : 'minutes'} ago`;
  }

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    if (lang === 'tr') return `güncelleme ${diffHr} saat önce yayınlandı`;
    return `update released ${diffHr} ${diffHr === 1 ? 'hour' : 'hours'} ago`;
  }

  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) {
    if (lang === 'tr') return `güncelleme ${diffDay} gün önce yayınlandı`;
    return `update released ${diffDay} ${diffDay === 1 ? 'day' : 'days'} ago`;
  }

  const diffMo = Math.floor(diffDay / 30);
  if (diffMo < 12) {
    if (lang === 'tr') return `güncelleme ${diffMo} ay önce yayınlandı`;
    return `update released ${diffMo} ${diffMo === 1 ? 'month' : 'months'} ago`;
  }

  const diffYr = Math.floor(diffDay / 365);
  if (lang === 'tr') return `güncelleme ${diffYr} yıl önce yayınlandı`;
  return `update released ${diffYr} ${diffYr === 1 ? 'year' : 'years'} ago`;
}

/**
 * Derives the public GitHub Releases API endpoint from a GitHub release asset URL.
 * Example:
 *  https://github.com/owner/repo/releases/latest/download/ota-manifest.json
 *  -> https://api.github.com/repos/owner/repo/releases?per_page=20
 */
export function deriveGitHubReleasesApiUrl(
  manifestUrl: string,
  explicitApiUrl?: string,
): string | null {
  const custom = explicitApiUrl?.trim() ?? '';
  if (custom) {
    try {
      const parsed = new URL(custom);
      if (parsed.protocol === 'https:') return custom;
    } catch {
      return null;
    }
  }
  const url = manifestUrl?.trim() ?? '';
  if (!url) return null;
  const match = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/releases\//i);
  if (!match) return null;
  const owner = match[1];
  const repo = match[2];
  return `https://api.github.com/repos/${owner}/${repo}/releases?per_page=20`;
}

function extractReleaseVersionFromTag(tag: string, name: string): {version: string; releaseDate?: string} | null {
  const sources = [tag, name];
  for (const s of sources) {
    const raw = String(s ?? '').trim();
    if (!raw) continue;
    const dateMatch = raw.match(/(\d{4}-\d{2}-\d{2})/);
    const releaseDate = dateMatch ? dateMatch[1] : undefined;

    const buildMatch = raw.match(/v?(\d+\.\d+\.\d+-b\d+)/i);
    if (buildMatch) return {version: buildMatch[1], releaseDate};

    const legacyRunMatch = raw.match(/v?(\d+\.\d+\.\d+)-\d{4}-\d{2}-\d{2}-r(\d+)/i);
    if (legacyRunMatch) {
      return {version: `${legacyRunMatch[1]}-b${Number.parseInt(legacyRunMatch[2], 10)}`, releaseDate};
    }

    const coreMatch = raw.match(/v?(\d+\.\d+\.\d+)/i);
    if (coreMatch) return {version: coreMatch[1], releaseDate};
  }
  return null;
}

function extractSectionBullets(body: string, pattern: string): string | undefined {
  const subMatch = new RegExp(`^###\\s+${pattern}\\s*$`, 'mi').exec(body);
  if (!subMatch) return undefined;
  const rest = body.slice(subMatch.index + subMatch[0].length);
  const nextSub = /^###\s+/m.exec(rest);
  const chunk = (nextSub ? rest.slice(0, nextSub.index) : rest).trim();
  const lines = chunk
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- ') || l.startsWith('* '))
    .map((l) => l.slice(2).replace(/\*\*/g, '').replace(/`/g, '').trim());
  if (lines.length === 0) return undefined;
  const joined = lines.join(' • ');
  return joined.length > 260 ? `${joined.slice(0, 257).trim()}…` : joined;
}

function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  try {
    return new URL(raw.trim()).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Parses a GitHub Releases API array into up to `limit` clean, deduplicated,
 * newest-first OtaReleaseEntry records containing valid HTTPS dist.zip assets.
 */
export function parseGitHubReleases(raw: unknown, limit = 10): OtaReleaseEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: OtaReleaseEntry[] = [];
  const seenVersions = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rel = item as Record<string, unknown>;
    if (rel.draft === true || rel.prerelease === true) continue;

    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const zipAsset = assets.find(
      (a): a is Record<string, unknown> =>
        Boolean(a && typeof a === 'object' && (a as Record<string, unknown>).name === 'dist.zip'),
    );
    if (!zipAsset || !isSafeHttpsUrl(zipAsset.browser_download_url)) continue;

    const manifestAsset = assets.find(
      (a): a is Record<string, unknown> =>
        Boolean(a && typeof a === 'object' && (a as Record<string, unknown>).name === 'ota-manifest.json'),
    );
    const manifestUrl =
      manifestAsset && isSafeHttpsUrl(manifestAsset.browser_download_url)
        ? manifestAsset.browser_download_url.trim()
        : undefined;

    const tagName = typeof rel.tag_name === 'string' ? rel.tag_name.trim() : '';
    const relName = typeof rel.name === 'string' ? rel.name.trim() : '';
    const parsedVer = extractReleaseVersionFromTag(tagName, relName);
    if (!parsedVer) continue;
    if (seenVersions.has(parsedVer.version)) continue;
    seenVersions.add(parsedVer.version);

    const publishedAt =
      typeof rel.published_at === 'string'
        ? rel.published_at.trim()
        : typeof rel.created_at === 'string'
          ? rel.created_at.trim()
          : undefined;
    const fallbackDate = publishedAt && /^\d{4}-\d{2}-\d{2}/.test(publishedAt)
      ? publishedAt.slice(0, 10)
      : undefined;
    const releaseDate = parsedVer.releaseDate ?? fallbackDate;

    const body = typeof rel.body === 'string' ? rel.body : '';
    const notesTr = extractSectionBullets(body, 'Türkçe Notlar|Turkish Notes');
    const notesEn = extractSectionBullets(body, 'English Notes|İngilizce Notlar');
    const sizeBytes =
      typeof zipAsset.size === 'number' && Number.isFinite(zipAsset.size) && zipAsset.size > 0
        ? Math.floor(zipAsset.size)
        : undefined;

    entries.push({
      version: parsedVer.version,
      releaseDate,
      displayVersion: relName || formatDisplayVersion(parsedVer.version, releaseDate),
      zipUrl: zipAsset.browser_download_url.trim(),
      sizeBytes,
      forceUpdate: false,
      notesTr,
      notesEn,
      publishedAt,
      tagName: tagName || undefined,
      manifestUrl,
      source: 'api',
    });
  }

  entries.sort((a, b) => {
    const tA = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const tB = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) return tB - tA;
    return compareVersions(b.version, a.version);
  });

  return entries.slice(0, Math.max(1, limit));
}

export function isGitHubReleaseUrl(url: string): boolean {
  return /^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\//i.test(url?.trim() ?? '');
}

export function isR2DevUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.hostname.toLowerCase().endsWith('.r2.dev');
  } catch {
    return false;
  }
}

/**
 * Selects the best bundle download URL when merging a release entry with its
 * per-release `ota-manifest.json`, preferring GitHub Releases `dist.zip` over
 * legacy `*.r2.dev` URLs to avoid ISP TLS/timeout failures.
 */
export function preferGitHubZipUrl(primaryZipUrl: string, enrichedZipUrl?: string): string {
  const primary = primaryZipUrl?.trim() ?? '';
  const enriched = enrichedZipUrl?.trim() ?? '';
  if (!enriched) return primary;
  if (!primary) return enriched;
  if (isGitHubReleaseUrl(primary) && isR2DevUrl(enriched)) return primary;
  if (isR2DevUrl(primary) && isGitHubReleaseUrl(enriched)) return enriched;
  return enriched;
}

/**
 * Derives the companion `ota-history.json` URL next to a hosted `ota-manifest.json`
 * (works for GitHub Releases `releases/latest/download/ota-manifest.json`, custom domains,
 * and Cloudflare R2 mirrors).
 */
export function deriveOtaHistoryUrl(
  manifestUrl: string,
  explicitHistoryUrl?: string,
): string | null {
  const custom = explicitHistoryUrl?.trim() ?? '';
  if (custom) {
    try {
      const parsed = new URL(custom);
      if (parsed.protocol === 'https:') return custom;
    } catch {
      return null;
    }
  }
  const url = manifestUrl?.trim() ?? '';
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.pathname.endsWith('/ota-manifest.json')) {
      parsed.pathname = parsed.pathname.replace(/\/ota-manifest\.json$/, '/ota-history.json');
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Strictly validates an `ota-history.json` payload (either a raw array or
 * `{ releases: [...] }`) into up to `limit` deduplicated, newest-first entries.
 */
export function parseOtaHistory(raw: unknown, limit = 10): OtaReleaseEntry[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).releases)
      ? ((raw as Record<string, unknown>).releases as unknown[])
      : [];

  const entries: OtaReleaseEntry[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const parsed = parseOtaManifest(item);
    if (!parsed) continue;
    if (seen.has(parsed.version)) continue;
    seen.add(parsed.version);
    entries.push({...parsed, source: 'r2'});
  }

  entries.sort((a, b) => {
    const tA = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const tB = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) return tB - tA;
    return compareVersions(b.version, a.version);
  });

  return entries.slice(0, Math.max(1, limit));
}

/**
 * Determines the effective running OTA version from Capgo's current() bundle info.
 * Crucially checks `bundleId !== 'builtin'` because on Android APKs Capgo reports
 * `{ id: "builtin", version: "1.0" }` (matching native versionName) rather than
 * `version: "builtin"`.
 */
export function resolveActiveBundleVersion(
  bundleId: string | undefined,
  bundleVersion: string | undefined,
  fallbackVersion: string,
): string {
  const id = typeof bundleId === 'string' ? bundleId.trim() : '';
  const ver = typeof bundleVersion === 'string' ? bundleVersion.trim() : '';
  if (id && id !== 'builtin' && ver && ver !== 'builtin') {
    return ver;
  }
  return fallbackVersion;
}

/**
 * Appends a diagnostic log entry into a bounded ring buffer.
 */
export function appendDiagnosticLog(
  existing: OtaDiagnosticLog[],
  entry: OtaDiagnosticLog,
  maxEntries = 40,
): OtaDiagnosticLog[] {
  const limit = Math.max(1, maxEntries);
  const next = [...existing, entry];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

/**
 * Returns true when a native CapacitorHttp failure looks like a transport/TLS/timeout
 * error that may succeed via Chromium WebView `fetch()`, and false for definitive
 * HTTP 4xx/5xx server responses or JSON parse failures.
 */
export function shouldFallbackToWebFetch(errorMessage: string): boolean {
  const msg = String(errorMessage ?? '').trim();
  if (!msg) return false;
  if (/^HTTP\s+\d{3}\b/i.test(msg)) return false;
  if (/^Invalid JSON/i.test(msg)) return false;
  return true;
}

/**
 * Builds a compact plain-text diagnostic report suitable for sharing or pasting.
 */
export function formatDiagnosticReport(
  diag: OtaBundleDiagnostics,
  logs: OtaDiagnosticLog[],
): string {
  const header = [
    'Noobs-Ways OTA Diagnostics',
    `activeVersion=${diag.activeVersion}`,
    `bundleId=${diag.bundleId || 'unknown'}`,
    `bundleVersion=${diag.bundleVersion || 'unknown'}`,
    `nativeVersion=${diag.nativeVersion || 'unknown'}`,
    `manifestSource=${diag.manifestSource}`,
    `manifestUrl=${diag.manifestUrl || '(empty)'}`,
    `historyUrl=${diag.historyUrl || '(none)'}`,
    '---',
  ];
  const lines = logs.map(
    (l) => `${l.timestamp} [${l.level.toUpperCase()}] [${l.tag}] ${l.message}`,
  );
  return [...header, ...(lines.length > 0 ? lines : ['(no logs)'])].join('\n');
}
