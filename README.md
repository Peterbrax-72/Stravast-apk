# Trailblaze

Offline-first activity tracker (Tauri v2 + Leaflet/OpenStreetMap). Records walk, run, hike, ride and drive, with distance, pace/speed, climb, splits, goals, stats, awards and GPX import/export. Driving mode shows speed, max speed and a fuel cost estimate.

## Build the APK
1. Create a GitHub repo, put these files at the root, commit and push.
2. Actions tab > "Android APK" > Run workflow (or push a `v0.1.0` tag to also publish a Release).
3. Download the `Trailblaze-Android` artifact, copy the APK to your phone and install it.

Optional signing secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`. Without them a throwaway key is used.

## Test the logic locally
`node tests/core.test.js`

## Background tracking
On Android a foreground service (LocationService) keeps collecting GPS fixes while the screen is off or the app is in the background. A "Trailblaze is recording" notification shows while it runs. The web UI reads the fixes through `window.TBNative` (see store/android/MainActivity.kt). On first launch allow location (choose "While using the app" or "Precise") and notifications.

## Known limits (v0.2)
- Some phones (Xiaomi, Tecno, Infinix, Samsung) kill background apps aggressively. If tracks have gaps, set battery use for Trailblaze to "Unrestricted".
- Map tiles need internet; the route and stats are recorded offline.
