import type {CapacitorConfig} from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.noobsways.game',
  appName: 'Noobs-Ways',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#090512',
  },
  plugins: {
    AdMob: {
      // AndroidManifest.xml also declares com.google.android.gms.ads.APPLICATION_ID
    },
    CapacitorUpdater: {
      autoUpdate: false,
      statsUrl: '',
    },
  },
};

export default config;
