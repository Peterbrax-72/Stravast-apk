# Stravast

Offline-first activity tracker (Tauri v2 + Leaflet/OpenStreetMap). Records walk, run, hike, ride and drive, with distance, pace/speed, climb, splits, goals, stats, awards and GPX import/export. Driving mode shows speed, max speed and a fuel cost estimate.

## Build the APK (GitHub Actions)
1. Create a new GitHub repo, put these files at the root (keep `.github/workflows/android-apk.yml` in place), commit and push.
2. Open the repo's **Actions** tab > **Android APK** > **Run workflow**. The build takes roughly 10 to 20 minutes the first time.
3. When it finishes, open the run and download the **Stravast-Android** artifact (a zip containing `Stravast-Android.apk`). Copy the APK to your phone and install it (allow "Install unknown apps").
4. To get a permanent download link, run the workflow with a `release_tag` such as `v0.2.0`, or push a tag starting with `v`. The link appears in the run summary.

If a run fails, open the red step, copy the last error lines and send them. A failed run also uploads an `android-diagnostics` artifact.

Optional signing secrets (Settings > Secrets and variables > Actions): `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`. Without them a throwaway key is used, so you must uninstall before installing a build signed with a different key.

## Test the logic locally
`node tests/core.test.js`

## Background tracking
On Android a foreground service (LocationService) keeps collecting GPS fixes while the screen is off or the app is in the background. A "Stravast is recording" notification shows while it runs. The web UI reads the fixes through `window.TBNative` (see store/android/MainActivity.kt). On first launch allow location (choose "While using the app" or "Precise") and notifications.

## Known limits (v0.2)
- Some phones (Xiaomi, Tecno, Infinix, Samsung) kill background apps aggressively. If tracks have gaps, set battery use for Stravast to "Unrestricted".
- Map tiles need internet; the route and stats are recorded offline.
