"""Turns the raw captures into the optimized WebP files in docs/readme/.
Usage: python3 tools/readme/assemble.py <rawDir>   (needs Pillow with WebP support)"""
import json, sys, os
from PIL import Image, ImageDraw
raw = sys.argv[1]; out = os.path.join(os.path.dirname(__file__), "..", "..", "docs", "readme"); os.makedirs(out, exist_ok=True)

def rounded(im, radius, border):
    """Rounded corners with a 1px border, antialiased by supersampling. Corners are transparent."""
    im = im.convert("RGBA"); w, h = im.size; k = 4
    mask = Image.new("L", (w * k, h * k), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, w * k - 1, h * k - 1), radius * k, fill=255)
    mask = mask.resize((w, h), Image.LANCZOS)
    ring = Image.new("L", (w * k, h * k), 0); d = ImageDraw.Draw(ring); d.rounded_rectangle((0, 0, w * k - 1, h * k - 1), radius * k, outline=255, width=2 * k)
    ring = ring.resize((w, h), Image.LANCZOS)
    im.putalpha(mask)
    b = Image.new("RGBA", (w, h), border); b.putalpha(ring.point(lambda v: v * 0.9))
    im = Image.alpha_composite(im, b); return im

def save(name, src, width, display_h=None):
    im = Image.open(os.path.join(raw, src)); r = width / im.width; im = im.resize((width, round(im.height * r)), Image.LANCZOS)
    radius = round(im.height * (10 / (display_h or 190))) if display_h else round(width * 0.012)
    border = (42, 49, 80, 255) if "dark" in src else (213, 217, 230, 255)
    rounded(im, radius, border).save(os.path.join(out, name), "WEBP", quality=90, method=6)
    print(name, os.path.getsize(os.path.join(out, name)) // 1024, "KB", im.size)

for t in ("light", "dark"):
    save(f"hero-{t}.webp", f"desktop-{t}.png", 1000, display_h=520)
    save(f"device-desktop-{t}.webp", f"desktop-plain-{t}.png", 780)
    save(f"device-ipad-landscape-{t}.webp", f"ipad-landscape-{t}.png", 700)
    save(f"device-ipad-portrait-{t}.webp", f"ipad-portrait-{t}.png", 360)
    save(f"device-iphone-{t}.webp", f"iphone-{t}.png", 226)

# chart gallery (every type from src/charts.ts, drawn by the app) and the same-sheet-on-every-device row
types = json.load(open(os.path.join(raw, "chart-types.json")))
for t in ("light", "dark"):
    cw, chh, gap, cols = 420, 260, 16, 4; rows = -(-len(types) // cols)
    W = cols * cw + (cols - 1) * gap; Hh = rows * chh + (rows - 1) * gap
    sheet = Image.new("RGBA", (W, Hh), (0, 0, 0, 0)); border = (42, 49, 80, 255) if t == "dark" else (213, 217, 230, 255)
    for i in range(len(types)):
        im = Image.open(os.path.join(raw, f"chart-{i:02d}-{t}.png")).convert("RGB").resize((cw, chh), Image.LANCZOS)
        r, c = divmod(i, cols); n_in_row = min(cols, len(types) - r * cols); x0 = (W - (n_in_row * cw + (n_in_row - 1) * gap)) // 2
        sheet.alpha_composite(rounded(im, 8, border), (x0 + c * (cw + gap) if r == rows - 1 else c * (cw + gap), r * (chh + gap)))
    p = os.path.join(out, f"charts-{t}.webp"); sheet.save(p, "WEBP", quality=90, method=6); print(os.path.basename(p), os.path.getsize(p) // 1024, "KB", sheet.size)
    # same sheet, same chart, three devices
    items = [(f"desktop-plain-{t}.png", "laptop"), (f"ipad-landscape-{t}.png", "ipad"), (f"iphone-{t}.png", "iphone")]; hgt = 330; gp = 22
    ims = []
    for f, _ in items:
        im = Image.open(os.path.join(raw, f)).convert("RGB"); ims.append(rounded(im.resize((round(im.width * hgt / im.height), hgt), Image.LANCZOS), 12, border))
    row = Image.new("RGBA", (sum(i.width for i in ims) + gp * 2, hgt), (0, 0, 0, 0)); x = 0
    for im in ims: row.alpha_composite(im, (x, 0)); x += im.width + gp
    p = os.path.join(out, f"same-on-every-device-{t}.webp"); row.save(p, "WEBP", quality=90, method=6); print(os.path.basename(p), os.path.getsize(p) // 1024, "KB", row.size)

# chart demo
cf = json.load(open(os.path.join(raw, "cframes.json"))); ims = []; dur = []
for fr in cf:
    im = Image.open(os.path.join(raw, fr["f"])).convert("RGB"); ims.append(im.resize((800, round(im.height * 800 / im.width)), Image.LANCZOS)); dur.append(fr["ms"])
p = os.path.join(out, "demo-chart.webp")
ims[0].save(p, "WEBP", save_all=True, append_images=ims[1:], duration=dur, loop=0, quality=80, method=6, minimize_size=True)
print("demo-chart.webp", os.path.getsize(p) // 1024, "KB", sum(dur) / 1000, "s", len(ims), "frames")

# demo animation
frames = json.load(open(os.path.join(raw, "frames.json"))); ims = []; dur = []
for fr in frames:
    im = Image.open(os.path.join(raw, fr["f"])).convert("RGB"); im = im.resize((800, round(im.height * 800 / im.width)), Image.LANCZOS); ims.append(im); dur.append(fr["ms"])
p = os.path.join(out, "demo-sum.webp")
ims[0].save(p, "WEBP", save_all=True, append_images=ims[1:], duration=dur, loop=0, quality=85, method=6, minimize_size=True)
print("demo-sum.webp", os.path.getsize(p) // 1024, "KB", sum(dur) / 1000, "s", len(ims), "frames")
