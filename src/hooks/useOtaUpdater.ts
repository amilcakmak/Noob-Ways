import {useCallback, useEffect, useRef, useState} from 'react';
import {
  OTA_CURRENT_VERSION,
  OTA_HISTORY_LIMIT,
  OTA_MANIFEST_URL,
  OTA_STARTUP_DELAY_MS,
  OTA_STORAGE_KEY_DEFERRED,
  type OtaManifest,
  type OtaReleaseEntry,
  type OtaStatus,
} from '../ota/otaConfig';
import {compareVersions, isUpdateAvailable, isUpdateMandatory} from '../ota/otaLogic';
import {
  applyOtaBundle,
  downloadOtaBundle,
  fetchOtaManifest,
  fetchOtaReleaseHistory,
  getActiveBundleVersion,
  isNativeOtaSupported,
  notifyOtaAppReady,
  readReadyBundleCache,
} from '../ota/otaService';

export interface OtaUpdaterState {
  status: OtaStatus;
  currentVersion: string;
  availableRelease: OtaManifest | null;
  releaseHistory: OtaReleaseEntry[];
  historyLoading: boolean;
  historyError: string | null;
  selectedVersion: string | null;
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
  refreshReleaseHistory: () => Promise<OtaReleaseEntry[]>;
  selectRelease: (version: string) => void;
  installRelease: (entry: OtaReleaseEntry) => Promise<boolean>;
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
  const [releaseHistory, setReleaseHistory] = useState<OtaReleaseEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const [isForced, setIsForced] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [deferredVersion, setDeferredVersion] = useState<string | null>(() => readDeferredVersion());
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const readyBundleIdRef = useRef<string | null>(null);
  const checkingRef = useRef(false);
  const installingRef = useRef(false);
  const historyLoadingRef = useRef(false);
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

  const refreshReleaseHistory = useCallback(async (): Promise<OtaReleaseEntry[]> => {
    if (!manifestConfigured) {
      setReleaseHistory([]);
      setHistoryError(null);
      return [];
    }
    if (historyLoadingRef.current) return releaseHistory;
    historyLoadingRef.current = true;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const entries = await fetchOtaReleaseHistory(OTA_MANIFEST_URL, undefined, OTA_HISTORY_LIMIT);
      setReleaseHistory(entries);
      setLastCheckedAt(Date.now());
      setSelectedVersion((prev) => {
        if (prev && entries.some((e) => e.version === prev)) return prev;
        return entries[0]?.version ?? null;
      });
      return entries;
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Failed to load release history.');
      return [];
    } finally {
      historyLoadingRef.current = false;
      setHistoryLoading(false);
    }
  }, [manifestConfigured, releaseHistory]);

  const selectRelease = useCallback((version: string) => {
    setSelectedVersion(version);
  }, []);

  const installRelease = useCallback(async (entry: OtaReleaseEntry): Promise<boolean> => {
    if (!isNativeOta || installingRef.current) return false;
    if (compareVersions(entry.version, currentVersion) === 0) return false;
    installingRef.current = true;
    setErrorMessage(null);
    setIsForced(false);

    try {
      // Reuse already-downloaded bundle if it matches the selected version exactly
      const cached = readReadyBundleCache();
      if (cached && cached.version === entry.version) {
        readyBundleIdRef.current = cached.bundleId;
        setProgressPct(100);
        setStatus('applying');
        await applyOtaBundle(cached.bundleId);
        return true;
      }

      setProgressPct(0);
      setStatus('downloading');
      const downloaded = await downloadOtaBundle(entry, (pct) => {
        setProgressPct(pct);
      });
      readyBundleIdRef.current = downloaded.bundleId;
      setCurrentVersion(entry.version);
      setStatus('applying');
      await applyOtaBundle(downloaded.bundleId);
      return true;
    } catch (err) {
      setStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'Failed to install selected version.');
      return false;
    } finally {
      installingRef.current = false;
    }
  }, [currentVersion, isNativeOta]);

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
      // Refresh selectable release history alongside checking the latest manifest
      const [manifest] = await Promise.all([
        fetchOtaManifest(),
        refreshReleaseHistory(),
      ]);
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
  }, [isNativeOta, manifestConfigured, refreshReleaseHistory, status]);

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
    releaseHistory,
    historyLoading,
    historyError,
    selectedVersion,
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
    refreshReleaseHistory,
    selectRelease,
    installRelease,
    applyReadyUpdate,
    deferUpdate,
    openPreview,
    closePreview,
  };
}
