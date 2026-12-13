#!/usr/bin/env python3
"""Cut the Higgsfield sheets into single drawings and trace them to SVG.

Run from the repo root:  python3 scripts/slice-sheets.py

Each source sheet (design/source/higgsfield/*.png) is a 2x2 grid of ink
drawings on white. For every cell this script:
  1. blanks any stray text the model drew (fixed boxes, listed below);
  2. finds the drawing's bounding box and pads it to a margin;
  3. splits the pixels into two layers: orange (the spot colour) and black ink;
  4. traces each layer with potrace (the pure-Python `potracer` package);
  5. writes assets/illustrations/<name>.svg, where the ink uses currentColor
     (so it follows light and dark mode) and the orange uses
     var(--colour-signal).

The white background simply isn't traced, so the SVGs are transparent.
Needs: pip install pillow numpy potracer
"""
import os
import sys

import numpy as np
import potrace
from PIL import Image

SRC = "design/source/higgsfield"
OUT = "assets/illustrations"

# sheet -> (cells top-left, top-right, bottom-left, bottom-right)
SHEETS = {
    "01-section-plates.png": ["plate-companies", "plate-placements", "plate-events", "plate-for-you"],
    "03-specimens-a.png": ["field-ther", "field-ind", "field-dx", "field-ai"],
    "04-specimens-b.png": ["field-gene", "field-tools", "field-other", "field-micro"],
    "05-states.png": ["state-empty", "state-error", "state-offline", "state-offer"],
}

# Text the model drew although the prompt said "no text": blank these boxes
# (x0, y0, x1, y1 in sheet pixels) before anything else.
BLANK = {
    "05-states.png": [(0, 0, 260, 70)],          # "UK Biotech Tracker" caption
    "03-specimens-a.png": [(352, 792, 392, 818)],  # "A" mark on the test cassette
}

TRACE_SIZE = 360   # longest side of each piece when traced, in px
Q = 1             # coordinate grid: 1 = whole trace pixels
TURD = 4          # drop ink specks smaller than this many px
PAD = 0.04         # empty margin around each drawing, as a share of its size


def masks(rgb):
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    orange = (r > 170) & (r - g > 70) & (r - b > 110)
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    ink = (lum < 150) & ~orange
    return ink, orange


def bbox(mask, min_count=2):
    rows = np.where(mask.sum(1) >= min_count)[0]
    cols = np.where(mask.sum(0) >= min_count)[0]
    if not len(rows) or not len(cols):
        return None
    return cols[0], rows[0], cols[-1] + 1, rows[-1] + 1


def trace(mask, turdsize, q):
    """Trace a boolean mask to compact path data: relative commands, coordinates
    rounded to 1/q px."""
    if not mask.any():
        return ""
    bm = potrace.Bitmap(~mask)  # potracer traces the False (dark) pixels
    paths = bm.trace(turdsize=turdsize, turnpolicy=potrace.POTRACE_TURNPOLICY_MINORITY,
                     alphamax=1.0, opticurve=True, opttolerance=0.4)
    out = []
    cur = [0, 0]

    def pt(p):
        return round(p.x * q), round(p.y * q)

    def rel(*pts):
        # pts are absolute integer points; emit them relative to the current point
        parts = []
        for x, y in pts:
            parts.append(f"{x - cur[0]} {y - cur[1]}")
        cur[0], cur[1] = pts[-1]
        return " ".join(parts).replace(" -", "-")

    for curve in paths:
        x, y = pt(curve.start_point)
        out.append(f"M{x} {y}".replace(" -", "-") if not out else "m" + rel((x, y)))
        cur[0], cur[1] = x, y
        start = (x, y)
        for seg in curve.segments:
            if seg.is_corner:
                c, e = pt(seg.c), pt(seg.end_point)
                out.append("l" + rel(c) + " " + rel(e))
            else:
                c1, c2, e = pt(seg.c1), pt(seg.c2), pt(seg.end_point)
                a = (c1[0] - cur[0], c1[1] - cur[1])
                b = (c2[0] - cur[0], c2[1] - cur[1])
                d = (e[0] - cur[0], e[1] - cur[1])
                cur[0], cur[1] = e
                out.append(("c%d %d %d %d %d %d" % (*a, *b, *d)).replace(" -", "-"))
        out.append("z")
        cur[0], cur[1] = start
    return "".join(out)


def piece(sheet_rgb, cell, name):
    h, w, _ = sheet_rgb.shape
    cx, cy = cell % 2, cell // 2
    x0, y0 = cx * w // 2, cy * h // 2
    crop = sheet_rgb[y0:y0 + h // 2, x0:x0 + w // 2]
    ink, orange = masks(crop)
    box = bbox(ink | orange)
    if box is None:
        raise SystemExit(f"{name}: empty cell")
    bx0, by0, bx1, by1 = box
    pad = int(max(bx1 - bx0, by1 - by0) * PAD)
    bx0, by0 = max(0, bx0 - pad), max(0, by0 - pad)
    bx1, by1 = min(crop.shape[1], bx1 + pad), min(crop.shape[0], by1 + pad)
    img = Image.fromarray(crop[by0:by1, bx0:bx1])
    scale = TRACE_SIZE / max(img.size)
    if scale < 1:
        img = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
    ink, orange = masks(np.asarray(img))
    vw, vh = img.size
    ink_d = trace(ink, turdsize=TURD, q=Q)
    org_d = trace(orange, turdsize=6, q=Q)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vw * Q} {vh * Q}" '
           f'width="{vw}" height="{vh}" fill="currentColor" aria-hidden="true">'
           + (f'<path fill="var(--colour-signal, #FF4F00)" d="{org_d}"/>' if org_d else "")
           + f'<path d="{ink_d}"/></svg>\n')
    with open(os.path.join(OUT, name + ".svg"), "w") as fh:
        fh.write(svg)
    return vw, vh, len(svg)


def main():
    os.makedirs(OUT, exist_ok=True)
    only = set(sys.argv[1:])
    total = 0
    for sheet, names in SHEETS.items():
        rgb = np.asarray(Image.open(os.path.join(SRC, sheet)).convert("RGB")).copy()
        for x0, y0, x1, y1 in BLANK.get(sheet, []):
            rgb[y0:y1, x0:x1] = 255
        for i, name in enumerate(names):
            if only and name not in only:
                continue
            vw, vh, size = piece(rgb, i, name)
            total += size
            print(f"{name:18} {vw}x{vh}  {size / 1024:6.1f} KB")
    print(f"total {total / 1024:.1f} KB")


if __name__ == "__main__":
    main()
