import type { CapacitorConfig } from '@capacitor/cli';

// Apps iPhone et Android : voir stores/PUBLIER.md.
const config: CapacitorConfig = {
  appId: 'fr.letempsdunsite.ludotheque',
  appName: 'Ludothèque',
  webDir: 'dist',
  backgroundColor: '#e7e6e1',
  ios: { contentInset: 'never' },
  plugins: {
    SystemBars: { style: 'LIGHT', initialViewportFitValueHint: 'cover' },
    SplashScreen: { launchShowDuration: 400, backgroundColor: '#f6c21c' },
  },
};

export default config;
