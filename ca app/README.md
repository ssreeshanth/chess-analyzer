# Chess Analyzer Mobile (`ca app`)

Mobile-first **PWA + Capacitor Android** version of Chess Analyzer (`com.ssreeshanth.chessanalyzer`).

## Features Added for Mobile
- **Offline PWA Support:** [manifest.webmanifest](./public/manifest.webmanifest), [sw.js](./public/sw.js), and [registerSw.ts](./src/pwa/registerSw.ts) cache the app shell and Stockfish 19 WASM (`stockfish.js` / `stockfish.wasm`) for offline browser play/review (automatically bypassed inside Capacitor native WebViews).
- **Mobile Touch & Safe-Area UI:**
  - `viewport-fit=cover` in [index.html](./index.html) and `.safe-top` / `.safe-bottom` + `overscroll-behavior-y: contain` in [index.css](./src/index.css).
  - `touch-none` on the chessboard wrapper so dragging pieces never scrolls the screen, plus `min-h-[44px]` touch targets on transport buttons and the fixed mobile bottom navigation bar (`Board` / `Moves` / `Summary`).
- **Capacitor Android + GitHub Actions APK:**
  - Configured in [capacitor.config.ts](./capacitor.config.ts) with `android/` platform ready (`android:allowBackup="false"` in [AndroidManifest.xml](./android/app/src/main/AndroidManifest.xml)).
  - Automated debug `.apk` builds configured in [android-apk.yml](../.github/workflows/android-apk.yml).

## Running on Mobile

### Option 1: Install Instantly as a Phone App (PWA)
1. Start the dev/preview server on your PC:
   ```bash
   cd "ca app"
   npm install
   npm run build
   npm run preview -- --host
   ```
2. Open the printed LAN URL on your phone (over HTTPS/tunnel or local network), then tap **Add to Home Screen / Install App** in Chrome (Android) or Safari (iOS).

### Option 2: Download Android `.apk` from GitHub Actions
1. Open the **Actions** tab on GitHub (`Build Android APK (ca app)`).
2. Download the `chess-analyzer-debug-apk` artifact and install `app-debug.apk` on your Android phone.
3. Or build locally with Android Studio / Android SDK installed:
   ```bash
   npm run build
   npx cap sync android
   npx cap open android
   ```
