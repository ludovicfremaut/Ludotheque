import type { CapacitorConfig } from '@capacitor/cli';

// App mobile : `npm run cap:sync` puis `npx cap add ios|android` (une seule fois).
const config: CapacitorConfig = {
  appId: 'fr.letempsdunsite.ludotheque',
  appName: 'Ludothèque',
  webDir: 'dist',
  backgroundColor: '#0b1026',
};

export default config;
