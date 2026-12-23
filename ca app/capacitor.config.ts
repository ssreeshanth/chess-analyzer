import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ssreeshanth.chessanalyzer',
  appName: 'Chess Analyzer',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
