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
  source?: 'r2' | 'api' | 'manifest';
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
  historyUrl: string;
  manifestSource: 'env' | 'default';
}

const env = import.meta.env ?? {};

export const OTA_DEFAULT_BASE_URL =
  'https://github.com/amilcakmak/Noob-Ways/releases/latest/download';
export const OTA_DEFAULT_MANIFEST_URL = `${OTA_DEFAULT_BASE_URL}/ota-manifest.json`;
export const OTA_DEFAULT_HISTORY_URL = `${OTA_DEFAULT_BASE_URL}/ota-history.json`;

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

const envHistoryUrl =
  typeof env.VITE_OTA_HISTORY_URL === 'string' ? env.VITE_OTA_HISTORY_URL.trim() : '';

/**
 * URL to ota-manifest.json served over HTTPS from GitHub Releases (primary default).
 * Can be overridden with VITE_OTA_MANIFEST_URL (e.g. for a custom domain or R2 mirror).
 */
export const OTA_MANIFEST_URL: string = envManifestUrl || OTA_DEFAULT_MANIFEST_URL;
export const OTA_MANIFEST_SOURCE: 'env' | 'default' = envManifestUrl ? 'env' : 'default';

/**
 * Optional override URL for ota-history.json (rate-limit-safe release history fallback).
 * When blank, derived automatically next to OTA_MANIFEST_URL.
 */
export const OTA_HISTORY_URL: string = envHistoryUrl;

/**
 * Optional override URL for GitHub Releases history API (primary history source when
 * manifestUrl points to github.com/.../releases/...).
 */
export const OTA_RELEASES_API_URL: string =
  typeof env.VITE_OTA_RELEASES_API_URL === 'string' ? env.VITE_OTA_RELEASES_API_URL.trim() : '';

export const OTA_HISTORY_LIMIT = 10;
export const OTA_MAX_DIAGNOSTIC_LOGS = 40;
export const OTA_STARTUP_DELAY_MS = 1800;
export const OTA_REQUEST_TIMEOUT_MS = 10_000;
export const OTA_STORAGE_KEY_DEFERRED = 'noobsways_ota_deferred_version';
export const OTA_STORAGE_KEY_READY = 'noobsways_ota_ready_bundle';
