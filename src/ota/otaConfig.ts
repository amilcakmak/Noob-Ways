export interface OtaManifest {
  version: string;
  zipUrl: string;
  sha256?: string;
  sizeBytes?: number;
  forceUpdate: boolean;
  minSupportedVersion?: string;
  notesTr?: string;
  notesEn?: string;
  publishedAt?: string;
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

const env = import.meta.env ?? {};

export const OTA_CURRENT_VERSION: string =
  typeof env.VITE_APP_VERSION === 'string' && env.VITE_APP_VERSION.trim().length > 0
    ? env.VITE_APP_VERSION.trim()
    : '1.0.0';

/**
 * URL to the ota-manifest.json file published as a GitHub Release asset.
 * Example: https://github.com/<owner>/<repo>/releases/latest/download/ota-manifest.json
 */
export const OTA_MANIFEST_URL: string =
  typeof env.VITE_OTA_MANIFEST_URL === 'string' ? env.VITE_OTA_MANIFEST_URL.trim() : '';

export const OTA_STARTUP_DELAY_MS = 1800;
export const OTA_REQUEST_TIMEOUT_MS = 10_000;
export const OTA_STORAGE_KEY_DEFERRED = 'noobsways_ota_deferred_version';
export const OTA_STORAGE_KEY_READY = 'noobsways_ota_ready_bundle';
