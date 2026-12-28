# Mobile App Wrappers (Capacitor & Android TWA)

PlayDeck already ships as an installable PWA. Use either path below to package it without duplicating your game engines:

## Android TWA (Fastest for Google Play)
1. Install **Android Studio** and JDK 17+.
2. Scaffold a TWA wrapper with **Bubblewrap** pointing at your live `manifest.webmanifest`.
3. Build a signed Android App Bundle (`.aab`) and publish `.well-known/assetlinks.json` with your signing key SHA-256 fingerprint so Chrome hides the address bar.

## Capacitor (Android + iOS WebView shell)
1. Install the Capacitor packages in the repo:
   ```powershell
   npm install --no-save @capacitor/core @capacitor/cli @capacitor/android
   ```
2. Stage web assets into `www/` and sync Android:
   ```powershell
   npm run cap:sync
   npm run cap:open
   ```
3. Set `server.url` in `capacitor.config.json` to your live hosted URL if you want remote updates, or leave it out to bundle the local `www/` snapshot offline.
