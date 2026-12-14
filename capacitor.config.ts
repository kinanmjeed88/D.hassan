import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Android shell configuration.
 *
 * `appId` must stay stable: changing it makes Android treat the new build as a
 * different app and the clinician's stored reports disappear.
 */
const config: CapacitorConfig = {
  appId: 'iq.drhassan.echoreport',
  appName: 'Echo Report',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    // The app is fully offline: no external origin is ever loaded.
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 700,
      backgroundColor: '#0f766e',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#ffffff',
    },
  },
};

export default config;
