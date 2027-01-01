import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it, vi} from 'vitest';
import {isValidAdMobAppId, isValidAdMobUnitId, parseAdMobConfig, TEST_AD_UNITS} from '../ads/adConfig';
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

const LIVE_CONFIG = parseAdMobConfig({
  VITE_ADMOB_APP_ID: 'ca-app-pub-1234567890123456~1234567890',
  VITE_ADMOB_REWARDED_INTERSTITIAL_PVP_COOLDOWN: 'ca-app-pub-1234567890123456/1111111111',
  VITE_ADMOB_REWARDED_ID: '',
  VITE_ADMOB_APP_OPEN_ID: 'ca-app-pub-1234567890123456/2222222222',
  VITE_ADMOB_BANNER_ID: 'ca-app-pub-1234567890123456/3333333333',
  VITE_ADMOB_TESTING: 'false',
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

  it('forces Google official demo test unit IDs whenever test mode is active', () => {
    expect(SAMPLE_CONFIG.pvpCooldownReducer.id).toBe(TEST_AD_UNITS.pvpCooldownReducer);
    expect(SAMPLE_CONFIG.rewarded.id).toBe(TEST_AD_UNITS.rewarded);
    expect(SAMPLE_CONFIG.appOpen.id).toBe(TEST_AD_UNITS.appOpen);
    expect(SAMPLE_CONFIG.banner.id).toBe(TEST_AD_UNITS.banner);

    expect(LIVE_CONFIG.isTesting).toBe(false);
    expect(LIVE_CONFIG.pvpCooldownReducer.id).toBe('ca-app-pub-1234567890123456/1111111111');
    expect(LIVE_CONFIG.appOpen.id).toBe('ca-app-pub-1234567890123456/2222222222');
    expect(LIVE_CONFIG.banner.id).toBe('ca-app-pub-1234567890123456/3333333333');
    // Blank unit stays disabled in live mode instead of falling back to test units.
    expect(LIVE_CONFIG.rewarded.id).toBe('');
  });

  it('never fakes ad completion when native AdMob bridge is absent (web browser)', async () => {
    const provider = createAdServiceProvider(SAMPLE_CONFIG, null);
    expect(provider.isLiveNative).toBe(false);
    expect(provider.isTesting).toBe(true);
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
    expect(provider.getDiagnostics().lastEvent).toBe('rewarded_no_bridge');
  });

  it('verifies earned reward payload for PvP cooldown rewarded interstitial in live vs test mode', async () => {
    expect(isValidPvPCooldownReward({type: 'azaltici', amount: 1}, false)).toBe(true);
    expect(isValidPvPCooldownReward({type: 'azaltici', amount: 0}, false)).toBe(false);
    expect(isValidPvPCooldownReward({type: 'other', amount: 1}, false)).toBe(false);
    expect(isValidPvPCooldownReward({type: 'Reward', amount: 1}, true)).toBe(true);
    expect(isValidPvPCooldownReward({type: 'coins', amount: 1}, true)).toBe(true);
    expect(isValidPvPCooldownReward({type: 'coins', amount: 0}, true)).toBe(false);
    expect(isValidPvPCooldownReward(null, true)).toBe(false);

    const bridge: NativeAdMobBridge = {
      initialize: vi.fn(async () => {}),
      prepareRewardInterstitialAd: vi.fn(async () => {}),
      showRewardInterstitialAd: vi
        .fn()
        .mockResolvedValueOnce({type: 'Reward', amount: 1})
        .mockResolvedValueOnce(null),
    };
    const provider = createAdServiceProvider(SAMPLE_CONFIG, bridge);
    expect(provider.isLiveNative).toBe(true);
    expect(await provider.showRewarded('pvp_chest_cooldown')).toBe('completed');
    expect(bridge.prepareRewardInterstitialAd).toHaveBeenCalledWith({
      adId: TEST_AD_UNITS.pvpCooldownReducer,
      isTesting: true,
      immersiveMode: true,
    });
    expect(provider.getDiagnostics().lastEvent).toBe('pvp_ri_completed');
    expect(await provider.showRewarded('pvp_chest_cooldown')).toBe('cancelled');
    expect(provider.getDiagnostics().lastEvent).toBe('pvp_ri_cancelled');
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
      adId: TEST_AD_UNITS.rewarded,
      isTesting: true,
      immersiveMode: true,
    });
    expect(bridge.showRewardInterstitialAd).not.toHaveBeenCalled();
    expect(await provider.showRewarded('dungeon_milestone')).toBe('cancelled');
  });

  it('handles UMP NOT_REQUIRED cleanly and blocks ad init on explicit consent denial', async () => {
    const allowedBridge: NativeAdMobBridge = {
      requestConsentInfo: vi.fn(async () => ({status: 'NOT_REQUIRED'})),
      initialize: vi.fn(async () => {}),
    };
    const allowedProvider = createAdServiceProvider(SAMPLE_CONFIG, allowedBridge);
    expect(await allowedProvider.initialize()).toBe(true);
    expect(allowedProvider.getDiagnostics().initialized).toBe(true);

    const blockedBridge: NativeAdMobBridge = {
      requestConsentInfo: vi.fn(async () => ({status: 'REQUIRED', canRequestAds: false})),
      initialize: vi.fn(async () => {}),
    };
    const blockedProvider = createAdServiceProvider(SAMPLE_CONFIG, blockedBridge);
    expect(await blockedProvider.initialize()).toBe(false);
    expect(blockedProvider.getDiagnostics().lastEvent).toBe('consent_blocked:REQUIRED');
    expect(blockedBridge.initialize).not.toHaveBeenCalled();

    // Test mode proceeds when UMP network request throws, while live mode stays blocked.
    const throwingTestBridge: NativeAdMobBridge = {
      requestConsentInfo: vi.fn(async () => {
        throw new Error('Error making request.');
      }),
      initialize: vi.fn(async () => {}),
    };
    const throwingTestProvider = createAdServiceProvider(SAMPLE_CONFIG, throwingTestBridge);
    expect(await Promise.all([throwingTestProvider.initialize(), throwingTestProvider.initialize()])).toEqual([true, true]);
    expect(throwingTestBridge.requestConsentInfo).toHaveBeenCalledTimes(1);
    expect(throwingTestBridge.initialize).toHaveBeenCalledWith({initializeForTesting: true});

    const throwingLiveBridge: NativeAdMobBridge = {
      requestConsentInfo: vi.fn(async () => {
        throw new Error('Error making request.');
      }),
      initialize: vi.fn(async () => {}),
    };
    const throwingLiveProvider = createAdServiceProvider(LIVE_CONFIG, throwingLiveBridge);
    expect(await throwingLiveProvider.initialize()).toBe(false);
    expect(throwingLiveProvider.getDiagnostics().lastEvent).toBe('init_error');
    expect(throwingLiveBridge.initialize).not.toHaveBeenCalled();
  });

  it('enforces App Open cooldown (with force override for debug tests) and Banner placement rules', async () => {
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
      adId: TEST_AD_UNITS.appOpen,
      isTesting: true,
    });
    expect(await provider.showAppOpen(t0 + 60_000)).toBe(false);
    expect(provider.getDiagnostics().lastEvent).toBe('app_open_cooldown');
    expect(await provider.showAppOpen(t0 + 60_000, true)).toBe(true);
    expect(await provider.showAppOpen(t0 + 60_000 + APP_OPEN_MIN_INTERVAL_MS + 1000)).toBe(true);

    expect(await provider.showBanner('equipment')).toBe(true);
    expect(bridge.showBanner).toHaveBeenCalledTimes(1);
    expect(provider.getDiagnostics().bannerVisible).toBe(true);
    await provider.hideBanner();
    expect(bridge.removeBanner).toHaveBeenCalledTimes(1);
    expect(provider.getDiagnostics().bannerVisible).toBe(false);
    // Unauthorized placement never shows banner.
    expect(await provider.showBanner('dungeon' as never)).toBe(false);
  });

  it('keeps Android APK GitHub Actions workflow configured safely for testing', () => {
    const workflow = readFileSync(resolve(process.cwd(), '.github/workflows/android-apk.yml'), 'utf8');
    expect(workflow).toContain('VITE_ADMOB_REWARDED_ID:');
    expect(workflow).toContain('VITE_ADMOB_APP_OPEN_ID:');
    expect(workflow).toContain('VITE_ADMOB_BANNER_ID:');
    expect(workflow).toContain('VITE_ADMOB_REWARDED_INTERSTITIAL_PVP_COOLDOWN:');
    expect(workflow).toContain("VITE_ADMOB_TESTING: ${{ github.event.inputs.admob_testing || 'true' }}");
    expect(workflow).toContain("VITE_ENABLE_DEBUG_PANEL: ${{ github.event.inputs.VITE_ENABLE_DEBUG_PANEL || 'true' }}");
    expect(workflow).toContain('npm run lint');
    expect(workflow).toContain('npm test');
  });
});
