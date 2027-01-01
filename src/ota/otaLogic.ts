import type {OtaManifest} from './otaConfig';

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
  const bNumA = Number.parseInt(buildA.replace(/\D+/g, ''), 10);
  const bNumB = Number.parseInt(buildB.replace(/\D+/g, ''), 10);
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
