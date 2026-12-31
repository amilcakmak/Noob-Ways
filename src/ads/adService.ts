import {BALANCE} from '../config/balance';
import type {AdState} from '../core/types';
import {loadAdMobConfig, type AdMobConfig} from './adConfig';
import {
  createAdMobController,
  type AdMobDiagnostics,
  type NativeAdMobBridge,
  type RewardedShowResult,
} from './admobProvider';

export type BannerPlacement = 'equipment' | 'pvp_entry';
export type RewardedPlacement =
  | 'dungeon_milestone'
  | 'double_offline'
  | 'skill_reset'
  | 'skill_auto'
  | 'ad_butterfly'
  | 'pvp_chest_cooldown';

export interface AdProvider {
  readonly isMock: boolean;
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
  showBanner(placement: BannerPlacement): Promise<boolean>;
  hideBanner(): Promise<void>;
  showInterstitial(reason: string): Promise<boolean>;
  showRewarded(placement: RewardedPlacement): Promise<RewardedShowResult>;
}

/**
 * Safe default when no live native ad SDK is available.
 * Never fakes ad completion!
 */
export const UnavailableAdProvider: AdProvider = {
  isMock: false,
  isLiveNative: false,
  isTesting: false,
  name: 'none',
  configured: {
    appId: false,
    pvpCooldownReducer: false,
    rewarded: false,
    appOpen: false,
    banner: false,
  },
  getDiagnostics: () => ({
    initialized: false,
    isTesting: false,
    bannerVisible: false,
    lastEvent: 'no_provider',
    lastError: null,
    unitIds: {
      appOpen: '',
      banner: '',
      rewarded: '',
      pvpCooldownReducer: '',
    },
  }),
  async initialize() {
    return false;
  },
  async showPrivacyOptionsForm() {
    return false;
  },
  async showAppOpen() {
    return false;
  },
  async showBanner() {
    return false;
  },
  async hideBanner() {
    // no-op
  },
  async showInterstitial() {
    return false;
  },
  async showRewarded() {
    return 'unavailable';
  },
};

export function createAdServiceProvider(
  config: AdMobConfig = loadAdMobConfig(),
  bridgeOverride?: NativeAdMobBridge | null,
): AdProvider {
  const admob = createAdMobController(config, bridgeOverride);

  return {
    isMock: false,
    get isLiveNative() {
      return admob.isLiveNative;
    },
    isTesting: admob.isTesting,
    get name() {
      return admob.name;
    },
    configured: admob.configured,
    getDiagnostics: () => admob.getDiagnostics(),
    initialize: () => admob.initialize(),
    showPrivacyOptionsForm: () => admob.showPrivacyOptionsForm(),
    showAppOpen: (now?: number, force?: boolean) => admob.showAppOpen(now, force),
    showBanner: async (placement: BannerPlacement) => {
      if (!canShowBanner(placement)) return false;
      return admob.showBanner();
    },
    hideBanner: () => admob.hideBanner(),
    async showInterstitial() {
      // Standard interstitial unit is not configured; avoid reusing rewarded/app-open units.
      return false;
    },
    async showRewarded(placement: RewardedPlacement) {
      if (placement === 'pvp_chest_cooldown') {
        return admob.showPvPCooldownRewardedInterstitial();
      }
      return admob.showRewardedVideo();
    },
  };
}

export const adProvider: AdProvider = createAdServiceProvider();

export function canShowBanner(placement: string): placement is BannerPlacement {
  return placement === 'equipment' || placement === 'pvp_entry';
}

export function canShowInterstitial(
  adState: AdState,
  mode: 'dungeon' | 'pvp',
  pvpBattlesSinceAd: number,
  now = Date.now(),
): boolean {
  if (now - adState.lastInterstitialAt < BALANCE.interstitialMinIntervalMs) {
    return false;
  }
  if (mode === 'pvp') {
    return pvpBattlesSinceAd >= BALANCE.interstitialPvPBattleCadence;
  }
  return adState.dungeonBattlesSinceAd >= BALANCE.interstitialDungeonBattleCadence;
}

export function createInitialAdState(): AdState {
  return {
    lastInterstitialAt: 0,
    adsWatchedTotal: 0,
    dungeonBattlesSinceAd: 0,
  };
}
