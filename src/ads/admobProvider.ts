import {Capacitor} from '@capacitor/core';
import {AdMob, BannerAdPosition, BannerAdSize} from '@capacitor-community/admob';
import {isValidAdMobUnitId, type AdMobConfig} from './adConfig';

export interface AdMobRewardItem {
  type?: string;
  amount?: number;
}

/**
 * Runtime contract matching @capacitor-community/admob v8+
 * or a native Android/iOS WebView bridge exposing Google Mobile Ads SDK.
 */
export interface NativeAdMobBridge {
  initialize?(options?: {initializeForTesting?: boolean; testingDevices?: string[]}): Promise<void>;
  requestConsentInfo?(): Promise<{
    status?: string;
    isConsentFormAvailable?: boolean;
    canRequestAds?: boolean;
  }>;
  showConsentForm?(): Promise<{canRequestAds?: boolean}>;
  showPrivacyOptionsForm?(): Promise<void>;
  showBanner?(options: {
    adId: string;
    adSize?: BannerAdSize;
    position?: BannerAdPosition;
    margin?: number;
    isTesting?: boolean;
  }): Promise<void>;
  hideBanner?(): Promise<void>;
  removeBanner?(): Promise<void>;
  loadAppOpen?(options: {adId: string; isTesting?: boolean}): Promise<unknown>;
  showAppOpen?(options?: {adId?: string}): Promise<void>;
  prepareRewardInterstitialAd?(options: {
    adId: string;
    isTesting?: boolean;
    immersiveMode?: boolean;
  }): Promise<unknown>;
  showRewardInterstitialAd?(options?: {adId?: string}): Promise<AdMobRewardItem | null | undefined>;
  prepareRewardVideoAd?(options: {
    adId: string;
    isTesting?: boolean;
    immersiveMode?: boolean;
  }): Promise<unknown>;
  showRewardVideoAd?(options?: {adId?: string}): Promise<AdMobRewardItem | null | undefined>;
}

declare global {
  interface Window {
    NoobsWaysNativeAdMob?: NativeAdMobBridge;
  }
}

export const APP_OPEN_MIN_INTERVAL_MS = 4 * 60_000;

export function detectNativeAdMobBridge(): NativeAdMobBridge | null {
  if (typeof window !== 'undefined' && window.NoobsWaysNativeAdMob) {
    return window.NoobsWaysNativeAdMob;
  }
  try {
    if (Capacitor.isNativePlatform()) {
      return AdMob as unknown as NativeAdMobBridge;
    }
  } catch {
    // Non-Capacitor runtime (standard web browser / unit test)
  }
  return null;
}

export function isValidPvPCooldownReward(
  reward: AdMobRewardItem | null | undefined,
  isTesting = false,
): boolean {
  if (!reward) return false;
  const amount = typeof reward.amount === 'number' ? reward.amount : 0;
  if (!Number.isFinite(amount) || amount < 1) return false;
  // Google's official Rewarded Interstitial demo unit returns a generic reward type
  // (e.g. 'Reward' or 'coins') instead of the publisher-configured 'azaltici'.
  if (isTesting) return true;
  const type = typeof reward.type === 'string' ? reward.type.trim().toLowerCase() : '';
  return type === 'azaltici' || type === 'reward';
}

export function isValidRewardedVideoReward(reward: AdMobRewardItem | null | undefined): boolean {
  if (!reward) return false;
  const amount = typeof reward.amount === 'number' ? reward.amount : 0;
  return Number.isFinite(amount) && amount >= 1;
}

export type RewardedShowResult = 'completed' | 'cancelled' | 'unavailable';

export interface AdMobDiagnostics {
  readonly initialized: boolean;
  readonly isTesting: boolean;
  readonly bannerVisible: boolean;
  readonly lastEvent: string;
  readonly lastError: string | null;
  readonly unitIds: {
    readonly appOpen: string;
    readonly banner: string;
    readonly rewarded: string;
    readonly pvpCooldownReducer: string;
  };
}

export interface AdMobRuntimeController {
  readonly isLiveNative: boolean;
  readonly isTesting: boolean;
  readonly name: string;
  readonly configured: {
    readonly appId: boolean;
    readonly pvpCooldownReducer: boolean;
    readonly rewarded: boolean;
    readonly appOpen: boolean;
    readonly banner: boolean;
  };
  getDiagnostics(): AdMobDiagnostics;
  initialize(): Promise<boolean>;
  showPrivacyOptionsForm(): Promise<boolean>;
  showAppOpen(now?: number, force?: boolean): Promise<boolean>;
  showBanner(): Promise<boolean>;
  hideBanner(): Promise<void>;
  showPvPCooldownRewardedInterstitial(): Promise<RewardedShowResult>;
  showRewardedVideo(): Promise<RewardedShowResult>;
}

function formatError(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err.trim();
  return 'unknown_error';
}

export function createAdMobController(
  config: AdMobConfig,
  bridgeOverride?: NativeAdMobBridge | null,
): AdMobRuntimeController {
  const configured = {
    appId: config.isAppIdValid,
    pvpCooldownReducer: isValidAdMobUnitId(config.pvpCooldownReducer.id),
    rewarded: isValidAdMobUnitId(config.rewarded.id),
    appOpen: isValidAdMobUnitId(config.appOpen.id),
    banner: isValidAdMobUnitId(config.banner.id),
  };

  let initialized = false;
  let initPromise: Promise<boolean> | null = null;
  let lastAppOpenAt = 0;
  let bannerVisible = false;
  let lastEvent = 'idle';
  let lastError: string | null = null;

  const getBridge = (): NativeAdMobBridge | null =>
    bridgeOverride !== undefined ? bridgeOverride : detectNativeAdMobBridge();

  const canUseLiveSdk = (): boolean => Boolean(getBridge());

  const record = (event: string, err?: unknown) => {
    lastEvent = event;
    lastError = err === undefined ? null : formatError(err);
  };

  const initialize = async (): Promise<boolean> => {
    const bridge = getBridge();
    if (!bridge) {
      record('init_no_bridge');
      return false;
    }
    if (initialized) return true;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      try {
        if (bridge.requestConsentInfo) {
          let consent:
            | {
                status?: string;
                isConsentFormAvailable?: boolean;
                canRequestAds?: boolean;
              }
            | undefined;
          try {
            consent = await bridge.requestConsentInfo();
          } catch (consentErr) {
            if (!config.isTesting) {
              record('init_error', consentErr);
              return false;
            }
            // In test mode, allow official demo test ads to initialize even if UMP
            // consent info fails (e.g., no published consent message or emulator error).
            record('consent_test_fallback', consentErr);
          }

          if (consent) {
            if (consent.isConsentFormAvailable && consent.status === 'REQUIRED') {
              if (!bridge.showConsentForm) {
                record('consent_form_missing');
                return false;
              }
              consent = await bridge.showConsentForm();
            }
            const canRequest =
              consent.canRequestAds === true ||
              (consent.canRequestAds === undefined && consent.status === 'NOT_REQUIRED');
            if (!canRequest) {
              record(`consent_blocked:${consent.status ?? 'unknown'}`);
              return false;
            }
          }
        }
        if (typeof bridge.initialize === 'function') {
          await bridge.initialize({initializeForTesting: config.isTesting});
        }
        initialized = true;
        record('initialized');
        return true;
      } catch (err) {
        record('init_error', err);
        return false;
      } finally {
        initPromise = null;
      }
    })();

    return initPromise;
  };

  const showPrivacyOptionsForm = async (): Promise<boolean> => {
    const bridge = getBridge();
    if (!bridge?.showPrivacyOptionsForm) {
      record('privacy_unavailable');
      return false;
    }
    try {
      if (bridge.requestConsentInfo) await bridge.requestConsentInfo();
      await bridge.showPrivacyOptionsForm();
      record('privacy_opened');
      return true;
    } catch (err) {
      record('privacy_error', err);
      return false;
    }
  };

  const showAppOpen = async (now = Date.now(), force = false): Promise<boolean> => {
    if (!configured.appOpen) {
      record('app_open_unconfigured');
      return false;
    }
    if (!force && now - lastAppOpenAt < APP_OPEN_MIN_INTERVAL_MS) {
      record('app_open_cooldown');
      return false;
    }
    const bridge = getBridge();
    if (!bridge || typeof bridge.showAppOpen !== 'function') {
      record('app_open_no_bridge');
      return false;
    }
    const ready = await initialize();
    if (!ready) return false;
    try {
      if (typeof bridge.loadAppOpen === 'function') {
        await bridge.loadAppOpen({
          adId: config.appOpen.id,
          isTesting: config.isTesting,
        });
      }
      await bridge.showAppOpen({adId: config.appOpen.id});
      lastAppOpenAt = now;
      record('app_open_shown');
      return true;
    } catch (err) {
      record('app_open_error', err);
      return false;
    }
  };

  const showBanner = async (): Promise<boolean> => {
    if (!configured.banner) {
      record('banner_unconfigured');
      return false;
    }
    const bridge = getBridge();
    if (!bridge || typeof bridge.showBanner !== 'function') {
      record('banner_no_bridge');
      return false;
    }
    const ready = await initialize();
    if (!ready) return false;
    try {
      await bridge.showBanner({
        adId: config.banner.id,
        adSize: BannerAdSize.ADAPTIVE_BANNER,
        position: BannerAdPosition.TOP_CENTER,
        margin: 0,
        isTesting: config.isTesting,
      });
      bannerVisible = true;
      record('banner_shown');
      return true;
    } catch (err) {
      record('banner_error', err);
      return false;
    }
  };

  const hideBanner = async (): Promise<void> => {
    const bridge = getBridge();
    if (!bridge || !bannerVisible) return;
    bannerVisible = false;
    try {
      if (typeof bridge.removeBanner === 'function') {
        await bridge.removeBanner();
      } else if (typeof bridge.hideBanner === 'function') {
        await bridge.hideBanner();
      }
      record('banner_hidden');
    } catch (err) {
      record('banner_hide_error', err);
    }
  };

  const showPvPCooldownRewardedInterstitial = async (): Promise<RewardedShowResult> => {
    if (!configured.pvpCooldownReducer) {
      record('pvp_ri_unconfigured');
      return 'unavailable';
    }
    const bridge = getBridge();
    if (!bridge || typeof bridge.showRewardInterstitialAd !== 'function') {
      record('pvp_ri_no_bridge');
      return 'unavailable';
    }
    const ready = await initialize();
    if (!ready) return 'unavailable';
    try {
      if (typeof bridge.prepareRewardInterstitialAd === 'function') {
        await bridge.prepareRewardInterstitialAd({
          adId: config.pvpCooldownReducer.id,
          isTesting: config.isTesting,
          immersiveMode: true,
        });
      }
      const reward = await bridge.showRewardInterstitialAd({
        adId: config.pvpCooldownReducer.id,
      });
      const valid = isValidPvPCooldownReward(reward, config.isTesting);
      record(valid ? 'pvp_ri_completed' : 'pvp_ri_cancelled');
      return valid ? 'completed' : 'cancelled';
    } catch (err) {
      record('pvp_ri_error', err);
      return 'unavailable';
    }
  };

  const showRewardedVideo = async (): Promise<RewardedShowResult> => {
    if (!configured.rewarded) {
      record('rewarded_unconfigured');
      return 'unavailable';
    }
    const bridge = getBridge();
    if (!bridge || typeof bridge.showRewardVideoAd !== 'function') {
      record('rewarded_no_bridge');
      return 'unavailable';
    }
    const ready = await initialize();
    if (!ready) return 'unavailable';
    try {
      if (typeof bridge.prepareRewardVideoAd === 'function') {
        await bridge.prepareRewardVideoAd({
          adId: config.rewarded.id,
          isTesting: config.isTesting,
          immersiveMode: true,
        });
      }
      const reward = await bridge.showRewardVideoAd({
        adId: config.rewarded.id,
      });
      const valid = isValidRewardedVideoReward(reward);
      record(valid ? 'rewarded_completed' : 'rewarded_cancelled');
      return valid ? 'completed' : 'cancelled';
    } catch (err) {
      record('rewarded_error', err);
      return 'unavailable';
    }
  };

  return {
    get isLiveNative() {
      return canUseLiveSdk();
    },
    isTesting: config.isTesting,
    get name() {
      return canUseLiveSdk() ? 'admob-native' : 'admob-web-unavailable';
    },
    configured,
    getDiagnostics: () => ({
      initialized,
      isTesting: config.isTesting,
      bannerVisible,
      lastEvent,
      lastError,
      unitIds: {
        appOpen: config.appOpen.id,
        banner: config.banner.id,
        rewarded: config.rewarded.id,
        pvpCooldownReducer: config.pvpCooldownReducer.id,
      },
    }),
    initialize,
    showPrivacyOptionsForm,
    showAppOpen,
    showBanner,
    hideBanner,
    showPvPCooldownRewardedInterstitial,
    showRewardedVideo,
  };
}
