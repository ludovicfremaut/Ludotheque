import type { CapacitorConfig } from '@capacitor/cli';

// Apps iPhone et Android : voir stores/PUBLIER.md.
const config: CapacitorConfig = {
  appId: 'fr.letempsdunsite.ludotheque',
  appName: 'Ludothèque',
  webDir: 'dist',
  backgroundColor: '#070b1d',
  ios: { contentInset: 'never' },
  plugins: {
    SystemBars: { style: 'DARK', initialViewportFitValueHint: 'cover' },
    SplashScreen: { launchShowDuration: 400, backgroundColor: '#070b1d' },
  },
};

export default config;
