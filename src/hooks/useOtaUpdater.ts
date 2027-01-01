import {useCallback, useEffect, useRef, useState} from 'react';
import {
  OTA_CURRENT_VERSION,
  OTA_MANIFEST_URL,
  OTA_STARTUP_DELAY_MS,
  OTA_STORAGE_KEY_DEFERRED,
  type OtaManifest,
  type OtaStatus,
} from '../ota/otaConfig';
import {isUpdateAvailable, isUpdateMandatory} from '../ota/otaLogic';
import {
  applyOtaBundle,
  downloadOtaBundle,
  fetchOtaManifest,
  getActiveBundleVersion,
  isNativeOtaSupported,
  notifyOtaAppReady,
  readReadyBundleCache,
} from '../ota/otaService';

export interface OtaUpdaterState {
  status: OtaStatus;
  currentVersion: string;
  availableRelease: OtaManifest | null;
  progressPct: number;
  isForced: boolean;
  previewMode: boolean;
  deferredVersion: string | null;
  errorMessage: string | null;
  lastCheckedAt: number | null;
  isNativeOta: boolean;
  manifestConfigured: boolean;
  promptVisible: boolean;
  updatingScreenVisible: boolean;
  checkForUpdates: (opts?: {manual?: boolean}) => Promise<OtaStatus>;
  applyReadyUpdate: () => Promise<void>;
  deferUpdate: () => void;
  openPreview: () => void;
  closePreview: () => void;
}

function readDeferredVersion(): string | null {
  try {
    return window.sessionStorage.getItem(OTA_STORAGE_KEY_DEFERRED);
  } catch {
    return null;
  }
}

function writeDeferredVersion(version: string | null): void {
  try {
    if (!version) window.sessionStorage.removeItem(OTA_STORAGE_KEY_DEFERRED);
    else window.sessionStorage.setItem(OTA_STORAGE_KEY_DEFERRED, version);
  } catch {
    // Ignore storage errors
  }
}

export function useOtaUpdater(): OtaUpdaterState {
  const isNativeOta = isNativeOtaSupported();
  const manifestConfigured = OTA_MANIFEST_URL.length > 0;

  const [status, setStatus] = useState<OtaStatus>('idle');
  const [currentVersion, setCurrentVersion] = useState<string>(OTA_CURRENT_VERSION);
  const [availableRelease, setAvailableRelease] = useState<OtaManifest | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const [isForced, setIsForced] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [deferredVersion, setDeferredVersion] = useState<string | null>(() => readDeferredVersion());
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const readyBundleIdRef = useRef<string | null>(null);
  const checkingRef = useRef(false);
  const previewTimerRef = useRef<number | null>(null);

  const applyReadyUpdate = useCallback(async () => {
    const bundleId = readyBundleIdRef.current;
    if (!bundleId || !isNativeOta) return;
    setStatus('applying');
    setProgressPct(100);
    try {
      await applyOtaBundle(bundleId);
    } catch (err) {
      setStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'Failed to apply update.');
    }
  }, [isNativeOta]);

  const checkForUpdates = useCallback(async (opts?: {manual?: boolean}): Promise<OtaStatus> => {
    if (checkingRef.current) return status;
    checkingRef.current = true;
    setErrorMessage(null);

    try {
      const activeVer = await getActiveBundleVersion();
      setCurrentVersion(activeVer);

      if (!manifestConfigured) {
        setLastCheckedAt(Date.now());
        const nextStatus: OtaStatus = isNativeOta ? 'upToDate' : 'unsupported';
        setStatus(nextStatus);
        return nextStatus;
      }

      setStatus('checking');
      const manifest = await fetchOtaManifest();
      setLastCheckedAt(Date.now());

      if (!manifest || !isUpdateAvailable(activeVer, manifest)) {
        setAvailableRelease(null);
        setIsForced(false);
        setStatus('upToDate');
        return 'upToDate';
      }

      const mandatory = isUpdateMandatory(activeVer, manifest);
      setAvailableRelease(manifest);
      setIsForced(mandatory);

      if (opts?.manual) {
        setDeferredVersion(null);
        writeDeferredVersion(null);
      }

      if (!isNativeOta) {
        setStatus('unsupported');
        return 'unsupported';
      }

      // Reuse already-downloaded bundle for the exact same version
      const cached = readReadyBundleCache();
      if (cached && cached.version === manifest.version) {
        readyBundleIdRef.current = cached.bundleId;
        setProgressPct(100);
        if (mandatory) {
          setStatus('applying');
          await applyOtaBundle(cached.bundleId);
          return 'applying';
        }
        setStatus('ready');
        return 'ready';
      }

      // Auto-download in background (optional) or immediately show full-screen (forced)
      setProgressPct(0);
      setStatus('downloading');
      const downloaded = await downloadOtaBundle(manifest, (pct) => {
        setProgressPct(pct);
      });
      readyBundleIdRef.current = downloaded.bundleId;

      if (mandatory) {
        setStatus('applying');
        await applyOtaBundle(downloaded.bundleId);
        return 'applying';
      }

      setStatus('ready');
      return 'ready';
    } catch (err) {
      setStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'Update check failed.');
      return 'error';
    } finally {
      checkingRef.current = false;
    }
  }, [isNativeOta, manifestConfigured, status]);

  // Confirm app readiness early so Capgo doesn't roll back, then run silent background check
  useEffect(() => {
    void notifyOtaAppReady();
    void getActiveBundleVersion().then((v) => setCurrentVersion(v));

    if (!isNativeOta || !manifestConfigured) return;

    const timer = window.setTimeout(() => {
      void checkForUpdates({manual: false});
    }, OTA_STARTUP_DELAY_MS);
    return () => window.clearTimeout(timer);
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Simulated progress loop strictly for the user-requested Settings preview mode
  useEffect(() => {
    if (!previewMode) {
      if (previewTimerRef.current !== null) {
        window.clearInterval(previewTimerRef.current);
        previewTimerRef.current = null;
      }
      return;
    }

    setProgressPct(4);
    previewTimerRef.current = window.setInterval(() => {
      setProgressPct((prev) => {
        if (prev >= 100) return 0;
        const step = prev < 35 ? 2.1 : prev < 75 ? 1.4 : 1.0;
        return Math.min(100, Number((prev + step).toFixed(1)));
      });
    }, 180);

    return () => {
      if (previewTimerRef.current !== null) {
        window.clearInterval(previewTimerRef.current);
        previewTimerRef.current = null;
      }
    };
  }, [previewMode]);

  const deferUpdate = useCallback(() => {
    if (isForced || !availableRelease) return;
    setDeferredVersion(availableRelease.version);
    writeDeferredVersion(availableRelease.version);
  }, [availableRelease, isForced]);

  const openPreview = useCallback(() => {
    setPreviewMode(true);
  }, []);

  const closePreview = useCallback(() => {
    setPreviewMode(false);
    setProgressPct(0);
  }, []);

  const promptVisible =
    !previewMode &&
    !isForced &&
    status === 'ready' &&
    Boolean(availableRelease) &&
    deferredVersion !== availableRelease?.version;

  const updatingScreenVisible =
    previewMode ||
    (isForced && (status === 'downloading' || status === 'applying')) ||
    status === 'applying';

  return {
    status,
    currentVersion,
    availableRelease,
    progressPct,
    isForced,
    previewMode,
    deferredVersion,
    errorMessage,
    lastCheckedAt,
    isNativeOta,
    manifestConfigured,
    promptVisible,
    updatingScreenVisible,
    checkForUpdates,
    applyReadyUpdate,
    deferUpdate,
    openPreview,
    closePreview,
  };
}
