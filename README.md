# Trailblaze

Offline-first activity tracker (Tauri v2 + Leaflet/OpenStreetMap). Records walk, run, hike, ride and drive, with distance, pace/speed, climb, splits, goals, stats, awards and GPX import/export. Driving mode shows speed, max speed and a fuel cost estimate.

## Build the APK
1. Create a GitHub repo, put these files at the root, commit and push.
2. Actions tab > "Android APK" > Run workflow (or push a `v0.1.0` tag to also publish a Release).
3. Download the `Trailblaze-Android` artifact, copy the APK to your phone and install it.

Optional signing secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`. Without them a throwaway key is used.

## Test the logic locally
`node tests/core.test.js`

## Known limits (v0.1)
- Tracking runs while the app is open on screen (screen is kept on). A background foreground-service tracker is the next step.
- Map tiles need internet; the route and stats are recorded offline.
