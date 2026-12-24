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
# ---- launcher icons: replace the default Tauri icons with Stravast's ----
import shutil
res_src = pathlib.Path("store/android/res")
res_dst = root / "res"
if not res_src.is_dir():
    sys.exit("::error::store/android/res is missing (run store/android/make-icons.py)")
removed = 0
for pat in ["mipmap-*/ic_launcher*", "drawable*/ic_launcher*", "values/ic_launcher*"]:
    for f in res_dst.glob(pat):
        if f.is_file():
            f.unlink(); removed += 1
shutil.copytree(res_src, res_dst, dirs_exist_ok=True)
leftover = [str(f) for f in res_dst.glob("mipmap-*/ic_launcher*.webp")]
if leftover:
    sys.exit("::error::Default launcher icons still present: " + ", ".join(leftover))
print(f"Launcher icons replaced (removed {removed} default files, copied {sum(1 for _ in res_src.rglob('*') if _.is_file())})")

print(f"Patched manifest, MainActivity and LocationService ({pkg})")
