#!/usr/bin/env python3
"""Run after `tauri android init --ci`: adds location permissions and the runtime permission prompt."""
import pathlib, re, sys

root = pathlib.Path("src-tauri/gen/android/app/src/main")
manifest = root / "AndroidManifest.xml"
if not manifest.exists():
    sys.exit("::error::AndroidManifest.xml not found - did `tauri android init` run?")

xml = manifest.read_text()
perms = [
    "android.permission.INTERNET",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_COARSE_LOCATION",
    "android.permission.WAKE_LOCK",
    "android.permission.VIBRATE",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_LOCATION",
]
add = "".join(
    f'    <uses-permission android:name="{p}" />\n' for p in perms if p not in xml
)
if add:
    xml = xml.replace("<application", add + "\n    <application", 1)
if "android.hardware.location.gps" not in xml:
    xml = xml.replace(
        "<application",
        '    <uses-feature android:name="android.hardware.location.gps" android:required="false" />\n\n    <application',
        1,
    )
if "LocationService" not in xml:
    svc = '        <service android:name=".LocationService" android:exported="false" android:foregroundServiceType="location" />\n    '
    if "</application>" not in xml:
        sys.exit("::error::</application> not found in manifest")
    xml = xml.replace("</application>", svc + "</application>", 1)
manifest.write_text(xml)

# Find the package of the generated MainActivity and overwrite it with our template.
mains = list(root.rglob("MainActivity.kt"))
if not mains:
    sys.exit("::error::MainActivity.kt not found")
main = mains[0]
pkg = re.search(r"^package\s+([\w.]+)", main.read_text(), re.M).group(1)
tpl = pathlib.Path("store/android/MainActivity.kt").read_text().replace("__PACKAGE__", pkg)
main.write_text(tpl)
svc_tpl = pathlib.Path("store/android/LocationService.kt").read_text().replace("__PACKAGE__", pkg)
(main.parent / "LocationService.kt").write_text(svc_tpl)
print(f"Patched manifest, MainActivity and LocationService ({pkg})")
