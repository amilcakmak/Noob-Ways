import {describe, expect, it, vi} from 'vitest';
import {isValidAdMobAppId, isValidAdMobUnitId, parseAdMobConfig} from '../ads/adConfig';
import {APP_OPEN_MIN_INTERVAL_MS, isValidPvPCooldownReward, isValidRewardedVideoReward, type NativeAdMobBridge} from '../ads/admobProvider';
import {createAdServiceProvider} from '../ads/adService';

const SAMPLE_CONFIG = parseAdMobConfig({
  VITE_ADMOB_APP_ID: 'ca-app-pub-1234567890123456~1234567890',
  VITE_ADMOB_REWARDED_INTERSTITIAL_PVP_COOLDOWN: 'ca-app-pub-1234567890123456/1111111111',
  VITE_ADMOB_REWARDED_ID: 'ca-app-pub-1234567890123456/4444444444',
  VITE_ADMOB_APP_OPEN_ID: 'ca-app-pub-1234567890123456/2222222222',
  VITE_ADMOB_BANNER_ID: 'ca-app-pub-1234567890123456/3333333333',
  VITE_ADMOB_TESTING: 'true',
});

describe('AdMob config validation & runtime adapter', () => {
  it('validates AdMob App ID and Ad Unit ID formats strictly', () => {
    expect(isValidAdMobAppId('ca-app-pub-1234567890123456~1234567890')).toBe(true);
    expect(isValidAdMobAppId('ca-app-pub-1234567890123456/1234567890')).toBe(false);
    expect(isValidAdMobUnitId('ca-app-pub-1234567890123456/1111111111')).toBe(true);
    expect(isValidAdMobUnitId('ca-app-pub-1234567890123456~1111111111')).toBe(false);
    expect(SAMPLE_CONFIG.pvpCooldownReducer.rewardType).toBe('azaltici');
    expect(SAMPLE_CONFIG.pvpCooldownReducer.rewardAmount).toBe(1);
    expect(SAMPLE_CONFIG.isTesting).toBe(true);
  });

  it('never fakes ad completion when native AdMob bridge is absent (web browser)', async () => {
    const provider = createAdServiceProvider(SAMPLE_CONFIG, null);
    expect(provider.isLiveNative).toBe(false);
    expect(provider.configured.appId).toBe(true);
    expect(provider.configured.pvpCooldownReducer).toBe(true);
    expect(provider.configured.rewarded).toBe(true);
    expect(provider.configured.appOpen).toBe(true);
    expect(provider.configured.banner).toBe(true);
    expect(await provider.initialize()).toBe(false);
    expect(await provider.showAppOpen(10_000)).toBe(false);
    expect(await provider.showBanner('pvp_entry')).toBe(false);
    expect(await provider.showRewarded('pvp_chest_cooldown')).toBe('unavailable');
    expect(await provider.showRewarded('ad_butterfly')).toBe('unavailable');
  });

  it('verifies earned reward payload (azaltici x1) for PvP cooldown rewarded interstitial', async () => {
    expect(isValidPvPCooldownReward({type: 'azaltici', amount: 1})).toBe(true);
    expect(isValidPvPCooldownReward({type: 'azaltici', amount: 0})).toBe(false);
    expect(isValidPvPCooldownReward({type: 'other', amount: 1})).toBe(false);
    expect(isValidPvPCooldownReward(null)).toBe(false);

    const bridge: NativeAdMobBridge = {
      initialize: vi.fn(async () => {}),
      prepareRewardInterstitialAd: vi.fn(async () => {}),
      showRewardInterstitialAd: vi
        .fn()
        .mockResolvedValueOnce({type: 'azaltici', amount: 1})
        .mockResolvedValueOnce(null),
    };
    const provider = createAdServiceProvider(SAMPLE_CONFIG, bridge);
    expect(provider.isLiveNative).toBe(true);
    expect(await provider.showRewarded('pvp_chest_cooldown')).toBe('completed');
    expect(bridge.prepareRewardInterstitialAd).toHaveBeenCalledWith({
      adId: SAMPLE_CONFIG.pvpCooldownReducer.id,
      isTesting: true,
      immersiveMode: true,
    });
    expect(await provider.showRewarded('pvp_chest_cooldown')).toBe('cancelled');
    // Without reward video bridge methods, butterfly stays unavailable and never reuses PvP unit.
    expect(await provider.showRewarded('ad_butterfly')).toBe('unavailable');
  });

  it('routes butterfly and other rewarded placements to the dedicated Rewarded Video unit', async () => {
    expect(isValidRewardedVideoReward({type: 'coins', amount: 1})).toBe(true);
    expect(isValidRewardedVideoReward({type: 'coins', amount: 0})).toBe(false);
    expect(isValidRewardedVideoReward(null)).toBe(false);

    const bridge: NativeAdMobBridge = {
      initialize: vi.fn(async () => {}),
      prepareRewardVideoAd: vi.fn(async () => {}),
      showRewardVideoAd: vi
        .fn()
        .mockResolvedValueOnce({type: 'coins', amount: 10})
        .mockResolvedValueOnce(null),
      showRewardInterstitialAd: vi.fn(),
    };
    const provider = createAdServiceProvider(SAMPLE_CONFIG, bridge);
    expect(await provider.showRewarded('ad_butterfly')).toBe('completed');
    expect(bridge.prepareRewardVideoAd).toHaveBeenCalledWith({
      adId: SAMPLE_CONFIG.rewarded.id,
      isTesting: true,
      immersiveMode: true,
    });
    expect(bridge.showRewardInterstitialAd).not.toHaveBeenCalled();
    expect(await provider.showRewarded('dungeon_milestone')).toBe('cancelled');
  });

  it('enforces App Open cooldown and Banner placement rules on native bridge', async () => {
    const bridge: NativeAdMobBridge = {
      initialize: vi.fn(async () => {}),
      loadAppOpen: vi.fn(async () => {}),
      showAppOpen: vi.fn(async () => {}),
      showBanner: vi.fn(async () => {}),
      removeBanner: vi.fn(async () => {}),
    };
    const provider = createAdServiceProvider(SAMPLE_CONFIG, bridge);

    const t0 = 1_000_000;
    expect(await provider.showAppOpen(t0)).toBe(true);
    expect(bridge.loadAppOpen).toHaveBeenCalledWith({
      adId: SAMPLE_CONFIG.appOpen.id,
      isTesting: true,
    });
    expect(await provider.showAppOpen(t0 + 60_000)).toBe(false);
    expect(await provider.showAppOpen(t0 + APP_OPEN_MIN_INTERVAL_MS + 1000)).toBe(true);

    expect(await provider.showBanner('equipment')).toBe(true);
    expect(bridge.showBanner).toHaveBeenCalledTimes(1);
    await provider.hideBanner();
    expect(bridge.removeBanner).toHaveBeenCalledTimes(1);
    // Unauthorized placement never shows banner.
    expect(await provider.showBanner('dungeon' as never)).toBe(false);
  });
});
