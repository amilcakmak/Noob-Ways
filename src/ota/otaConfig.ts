export interface OtaManifest {
  version: string;
  releaseDate?: string;
  displayVersion?: string;
  zipUrl: string;
  sha256?: string;
  sizeBytes?: number;
  forceUpdate: boolean;
  minSupportedVersion?: string;
  notesTr?: string;
  notesEn?: string;
  publishedAt?: string;
}

export interface OtaReleaseEntry extends OtaManifest {
  tagName?: string;
  manifestUrl?: string;
  source?: 'api' | 'manifest';
}

export type OtaStatus =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'ready'
  | 'applying'
  | 'upToDate'
  | 'error'
  | 'unsupported';

export type OtaLogLevel = 'info' | 'warn' | 'error';

export interface OtaDiagnosticLog {
  id: number;
  timestamp: string;
  level: OtaLogLevel;
  tag: string;
  message: string;
}

export interface OtaBundleDiagnostics {
  bundleId: string;
  bundleVersion: string;
  nativeVersion: string;
  activeVersion: string;
  manifestUrl: string;
  releasesApiUrl: string;
  manifestSource: 'env' | 'default';
}

const env = import.meta.env ?? {};

export const OTA_DEFAULT_MANIFEST_URL =
  'https://github.com/amilcakmak/Noob-Ways/releases/latest/download/ota-manifest.json';

export const OTA_CURRENT_VERSION: string =
  typeof env.VITE_APP_VERSION === 'string' && env.VITE_APP_VERSION.trim().length > 0
    ? env.VITE_APP_VERSION.trim()
    : '1.1.0';

export const OTA_CURRENT_RELEASE_DATE: string =
  typeof env.VITE_APP_RELEASE_DATE === 'string' && env.VITE_APP_RELEASE_DATE.trim().length > 0
    ? env.VITE_APP_RELEASE_DATE.trim()
    : '2027-01-01';

const envManifestUrl =
  typeof env.VITE_OTA_MANIFEST_URL === 'string' ? env.VITE_OTA_MANIFEST_URL.trim() : '';

/**
 * URL to the ota-manifest.json file published as a GitHub Release asset.
 * Uses VITE_OTA_MANIFEST_URL when provided; otherwise falls back to the
 * built-in amilcakmak/Noob-Ways repository release manifest so local
 * Android Studio / cap sync builds still receive live OTA updates.
 */
export const OTA_MANIFEST_URL: string = envManifestUrl || OTA_DEFAULT_MANIFEST_URL;
export const OTA_MANIFEST_SOURCE: 'env' | 'default' = envManifestUrl ? 'env' : 'default';

/**
 * Optional override URL for GitHub Releases history API.
 * When blank, derived automatically from OTA_MANIFEST_URL.
 */
export const OTA_RELEASES_API_URL: string =
  typeof env.VITE_OTA_RELEASES_API_URL === 'string' ? env.VITE_OTA_RELEASES_API_URL.trim() : '';

export const OTA_HISTORY_LIMIT = 10;
export const OTA_MAX_DIAGNOSTIC_LOGS = 40;
export const OTA_STARTUP_DELAY_MS = 1800;
export const OTA_REQUEST_TIMEOUT_MS = 10_000;
export const OTA_STORAGE_KEY_DEFERRED = 'noobsways_ota_deferred_version';
export const OTA_STORAGE_KEY_READY = 'noobsways_ota_ready_bundle';
