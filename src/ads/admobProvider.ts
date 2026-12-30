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

export function isValidPvPCooldownReward(reward: AdMobRewardItem | null | undefined): boolean {
  if (!reward) return false;
  const amount = typeof reward.amount === 'number' ? reward.amount : 0;
  const type = typeof reward.type === 'string' ? reward.type.trim().toLowerCase() : '';
  // Accept configured reward item (`azaltici` >= 1) strictly from the SDK callback.
  return amount >= 1 && (type === 'azaltici' || type === 'reward');
}

export function isValidRewardedVideoReward(reward: AdMobRewardItem | null | undefined): boolean {
  if (!reward) return false;
  const amount = typeof reward.amount === 'number' ? reward.amount : 0;
  return Number.isFinite(amount) && amount >= 1;
}

export type RewardedShowResult = 'completed' | 'cancelled' | 'unavailable';

export interface AdMobRuntimeController {
  readonly isLiveNative: boolean;
  readonly name: string;
  readonly configured: {
    readonly appId: boolean;
    readonly pvpCooldownReducer: boolean;
    readonly rewarded: boolean;
    readonly appOpen: boolean;
    readonly banner: boolean;
  };
  initialize(): Promise<boolean>;
  showPrivacyOptionsForm(): Promise<boolean>;
  showAppOpen(now?: number): Promise<boolean>;
  showBanner(): Promise<boolean>;
  hideBanner(): Promise<void>;
  showPvPCooldownRewardedInterstitial(): Promise<RewardedShowResult>;
  showRewardedVideo(): Promise<RewardedShowResult>;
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
  let lastAppOpenAt = 0;
  let bannerVisible = false;

  const getBridge = (): NativeAdMobBridge | null =>
    bridgeOverride !== undefined ? bridgeOverride : detectNativeAdMobBridge();

  const canUseLiveSdk = (): boolean => Boolean(getBridge());

  const initialize = async (): Promise<boolean> => {
    const bridge = getBridge();
    if (!bridge) return false;
    if (initialized) return true;
    try {
      if (bridge.requestConsentInfo) {
        let consent = await bridge.requestConsentInfo();
        if (consent.isConsentFormAvailable && consent.status === 'REQUIRED') {
          if (!bridge.showConsentForm) return false;
          consent = await bridge.showConsentForm();
        }
        if (consent.canRequestAds !== true) return false;
      }
      if (typeof bridge.initialize === 'function') {
        await bridge.initialize({initializeForTesting: config.isTesting});
      }
      initialized = true;
      return true;
    } catch {
      return false;
    }
  };

  const showPrivacyOptionsForm = async (): Promise<boolean> => {
    const bridge = getBridge();
    if (!bridge?.showPrivacyOptionsForm) return false;
    try {
      if (bridge.requestConsentInfo) await bridge.requestConsentInfo();
      await bridge.showPrivacyOptionsForm();
      return true;
    } catch {
      return false;
    }
  };

  const showAppOpen = async (now = Date.now()): Promise<boolean> => {
    if (!configured.appOpen) return false;
    if (now - lastAppOpenAt < APP_OPEN_MIN_INTERVAL_MS) return false;
    const bridge = getBridge();
    if (!bridge || typeof bridge.showAppOpen !== 'function') return false;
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
      return true;
    } catch {
      return false;
    }
  };

  const showBanner = async (): Promise<boolean> => {
    if (!configured.banner) return false;
    const bridge = getBridge();
    if (!bridge || typeof bridge.showBanner !== 'function') return false;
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
      return true;
    } catch {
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
    } catch {
      // Never crash gameplay when cleaning up a native banner.
    }
  };

  const showPvPCooldownRewardedInterstitial = async (): Promise<RewardedShowResult> => {
    if (!configured.pvpCooldownReducer) return 'unavailable';
    const bridge = getBridge();
    if (!bridge || typeof bridge.showRewardInterstitialAd !== 'function') return 'unavailable';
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
      return isValidPvPCooldownReward(reward) ? 'completed' : 'cancelled';
    } catch {
      return 'unavailable';
    }
  };

  const showRewardedVideo = async (): Promise<RewardedShowResult> => {
    if (!configured.rewarded) return 'unavailable';
    const bridge = getBridge();
    if (!bridge || typeof bridge.showRewardVideoAd !== 'function') return 'unavailable';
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
      return isValidRewardedVideoReward(reward) ? 'completed' : 'cancelled';
    } catch {
      return 'unavailable';
    }
  };

  return {
    get isLiveNative() {
      return canUseLiveSdk();
    },
    get name() {
      return canUseLiveSdk() ? 'admob-native' : 'admob-web-unavailable';
    },
    configured,
    initialize,
    showPrivacyOptionsForm,
    showAppOpen,
    showBanner,
    hideBanner,
    showPvPCooldownRewardedInterstitial,
    showRewardedVideo,
  };
}
