export interface AdMobUnitConfig {
  readonly id: string;
  readonly name: string;
  readonly format: 'rewarded_interstitial' | 'rewarded' | 'app_open' | 'banner';
  readonly rewardAmount?: number;
  readonly rewardType?: string;
}

export interface AdMobConfig {
  readonly appId: string;
  readonly isTesting: boolean;
  readonly isAppIdValid: boolean;
  readonly pvpCooldownReducer: AdMobUnitConfig;
  readonly rewarded: AdMobUnitConfig;
  readonly appOpen: AdMobUnitConfig;
  readonly banner: AdMobUnitConfig;
}

const ADMOB_APP_ID_RE = /^ca-app-pub-\d{16}~\d{10}$/;
const ADMOB_UNIT_ID_RE = /^ca-app-pub-\d{16}\/\d{10}$/;
const TEST_AD_UNITS = {
  pvpCooldownReducer: 'ca-app-pub-3940256099942544/5354046379',
  rewarded: 'ca-app-pub-3940256099942544/5224354917',
  appOpen: 'ca-app-pub-3940256099942544/9257395921',
  banner: 'ca-app-pub-3940256099942544/9214589741',
} as const;

export function isValidAdMobAppId(value: string): boolean {
  return ADMOB_APP_ID_RE.test(value.trim());
}

export function isValidAdMobUnitId(value: string): boolean {
  return ADMOB_UNIT_ID_RE.test(value.trim());
}

export function parseAdMobConfig(env: Record<string, string | boolean | undefined>): AdMobConfig {
  const str = (key: string): string => {
    const raw = env[key];
    return typeof raw === 'string' ? raw.trim() : '';
  };

  const appId = str('VITE_ADMOB_APP_ID');
  const rawTesting = env.VITE_ADMOB_TESTING;
  const isTesting = rawTesting === undefined || rawTesting === ''
    ? env.DEV === true
    : rawTesting === true || String(rawTesting).toLowerCase() === 'true';

  return {
    appId,
    isTesting,
    isAppIdValid: isValidAdMobAppId(appId),
    pvpCooldownReducer: {
      id: str('VITE_ADMOB_REWARDED_INTERSTITIAL_PVP_COOLDOWN') || (isTesting ? TEST_AD_UNITS.pvpCooldownReducer : ''),
      name: 'Noob Ways PVP Süre Azaltıcı',
      format: 'rewarded_interstitial',
      rewardAmount: 1,
      rewardType: 'azaltici',
    },
    rewarded: {
      id: str('VITE_ADMOB_REWARDED_ID') || (isTesting ? TEST_AD_UNITS.rewarded : ''),
      name: 'Noob Ways Ödüllü Video',
      format: 'rewarded',
    },
    appOpen: {
      id: str('VITE_ADMOB_APP_OPEN_ID') || (isTesting ? TEST_AD_UNITS.appOpen : ''),
      name: 'Noob Ways Uygulama Açıldı',
      format: 'app_open',
    },
    banner: {
      id: str('VITE_ADMOB_BANNER_ID') || (isTesting ? TEST_AD_UNITS.banner : ''),
      name: 'Noob Ways Banner',
      format: 'banner',
    },
  };
}

export function loadAdMobConfig(): AdMobConfig {
  const metaEnv = (import.meta as unknown as {env?: Record<string, string | boolean | undefined>}).env ?? {};
  return parseAdMobConfig(metaEnv);
}
