#!/usr/bin/env python3
"""Generates Android launcher icons (adaptive + legacy) into store/android/res. Needs Pillow."""
import glob, os
from PIL import Image, ImageDraw, ImageFont

SRC = "src-tauri/icons/icon.png"          # full-bleed 1024 icon (legacy icons)
OUT = "store/android/res"
BG = (240, 80, 15)                          # adaptive background colour
INNER = (240, 75, 10)

def font(sz):
    for p in glob.glob('/usr/share/fonts/**/*Bold.ttf', recursive=True):
        if 'DejaVuSans-Bold' in p or 'LiberationSans-Bold' in p:
            return ImageFont.truetype(p, sz)
    return ImageFont.load_default()

def foreground(size):
    K = 4; W = size * K
    im = Image.new("RGBA", (W, W), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    s = 0.78 * W / 1024                     # pin height stays inside the 66% safe zone
    X = lambda x: W / 2 + (x - 512) * s
    Y = lambda y: W / 2 + (y - 505) * s
    R = 270 * s; cx, cy = X(512), Y(420)
    d.polygon([(cx - R * .86, cy + R * .5), (cx + R * .86, cy + R * .5), (cx, Y(860))], fill=(255, 255, 255, 255))
    d.ellipse((cx - R, cy - R, cx + R, cy + R), fill=(255, 255, 255, 255))
    d.ellipse((cx - R * .62, cy - R * .62, cx + R * .62, cy + R * .62), fill=INNER + (255,))
    d.text((cx, cy + 8 * s), "S", font=font(int(330 * s)), fill=(255, 255, 255, 255), anchor="mm")
    return im.resize((size, size), Image.LANCZOS)

def legacy(size, round_):
    im = Image.open(SRC).convert("RGBA").resize((size * 4, size * 4), Image.LANCZOS)
    m = Image.new("L", im.size, 0); md = ImageDraw.Draw(m)
    if round_: md.ellipse((0, 0, im.size[0] - 1, im.size[1] - 1), fill=255)
    else: md.rounded_rectangle((0, 0, im.size[0] - 1, im.size[1] - 1), radius=int(im.size[0] * .22), fill=255)
    out = Image.new("RGBA", im.size, (0, 0, 0, 0)); out.paste(im, (0, 0), m)
    return out.resize((size, size), Image.LANCZOS)

dens = {"mdpi": (48, 108), "hdpi": (72, 162), "xhdpi": (96, 216), "xxhdpi": (144, 324), "xxxhdpi": (192, 432)}
for n, (leg, fg) in dens.items():
    d = f"{OUT}/mipmap-{n}"; os.makedirs(d, exist_ok=True)
    legacy(leg, False).save(f"{d}/ic_launcher.png")
    legacy(leg, True).save(f"{d}/ic_launcher_round.png")
    foreground(fg).save(f"{d}/ic_launcher_foreground.png")
os.makedirs(f"{OUT}/mipmap-anydpi-v26", exist_ok=True); os.makedirs(f"{OUT}/values", exist_ok=True)
open(f"{OUT}/mipmap-anydpi-v26/ic_launcher.xml", "w").write(
'''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
  <background android:drawable="@color/ic_launcher_background"/>
</adaptive-icon>
''')
open(f"{OUT}/mipmap-anydpi-v26/ic_launcher_round.xml", "w").write(
open(f"{OUT}/mipmap-anydpi-v26/ic_launcher.xml").read())
open(f"{OUT}/values/ic_launcher_background.xml", "w").write(
'''<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="ic_launcher_background">#%02X%02X%02X</color>
</resources>
''' % BG)
print("icons written to", OUT)
