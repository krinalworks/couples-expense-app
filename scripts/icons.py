#!/usr/bin/env python3
"""Draws the placeholder app icons from the design tokens (accent and on-accent).

Two linked rings: a plain, original mark for "two people, one account" until
/replica-brand replaces it. Needs ImageMagick (`convert`). Run from the project
root: python3 scripts/icons.py
"""
import json, subprocess, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
c = json.load(open(root / "replica/design/tokens.json"))["color"]
bg, fg = c["accent"], c["on-accent"]
out = root / "public/icons"
out.mkdir(parents=True, exist_ok=True)

def draw(path, size, full_bleed, mark_scale):
    s = size * 4  # draw large, then shrink for smooth edges
    r = s * 0.16 * mark_scale          # ring radius
    w = s * 0.045 * mark_scale         # ring stroke
    cx, cy, gap = s / 2, s / 2, r * 0.62
    bgshape = f"rectangle 0,0 {s},{s}" if full_bleed else f"roundrectangle 0,0 {s-1},{s-1} {s*0.22},{s*0.22}"
    cmd = ["convert", "-size", f"{s}x{s}", "xc:none",
           "-fill", bg, "-draw", bgshape,
           "-fill", "none", "-stroke", fg, "-strokewidth", str(w),
           "-draw", f"circle {cx-gap},{cy} {cx-gap+r},{cy}",
           "-draw", f"circle {cx+gap},{cy} {cx+gap+r},{cy}",
           "-resize", f"{size}x{size}", "-strip", str(path)]
    subprocess.run(cmd, check=True)

draw(out / "icon-192.png", 192, False, 1.0)
draw(out / "icon-512.png", 512, False, 1.0)
draw(out / "maskable-512.png", 512, True, 0.8)  # Android crops to a circle: keep the mark in the middle 80%
draw(out / "apple-touch-icon.png", 180, True, 0.9)  # iOS rounds the corners itself
print("wrote", ", ".join(p.name for p in sorted(out.glob("*.png"))))
