"""Makes the README lockups: the official Æ icon from the logo kit (never redrawn), a gap of 0.3 x the icon height, then "Numera" in Inter SemiBold, outlined to paths.
Needs fontTools + brotli (tooling only, not part of the app).  Usage: python3 tools/readme/make-lockup.py"""
import os, re
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
here = os.path.dirname(__file__); root = os.path.abspath(os.path.join(here, "..", ".."))
kit = os.path.abspath(os.path.join(root, "..", "aeramyd-numera-logo-kit-v1.0", "aeramyd-numera-logo-kit", "svg", "aeramyd-numera-icon.svg"))
font = TTFont(os.path.abspath(os.path.join(root, "..", "..", "shared", "vendor", "inter-latin-wght-normal.woff2")))
font = instantiateVariableFont(font, {"wght": 600})
icon = open(kit, encoding="utf-8").read()
inner = re.search(r"<svg[^>]*>(.*)</svg>", icon, re.S).group(1)
inner = re.sub(r"<title>.*?</title>", "", inner)
gs, cmap, upm = font.getGlyphSet(), font.getBestCmap(), font["head"].unitsPerEm
H = 100; GAP = 0.3 * H; SIZE = 66; k = SIZE / upm
x = 0; d = ""; lo = 1e9; hi = -1e9
for ch in "Numera":
    g = gs[cmap[ord(ch)]]; bp = BoundsPen(gs); g.draw(bp); lo = min(lo, bp.bounds[1]); hi = max(hi, bp.bounds[3]); x += g.width
# centre the ink (baseline to cap height, no descenders) on the icon's middle line
base = H / 2 + (hi + lo) * k / 2
x = 0
for ch in "Numera":
    g = gs[cmap[ord(ch)]]; p = SVGPathPen(gs, lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
    g.draw(TransformPen(p, (k, 0, 0, -k, H + GAP + x * k, base))); d += p.getCommands(); x += g.width
W = H + GAP + x * k
for name, ink in (("light", "#0B1020"), ("dark", "#F5F6FA")):
    svg = (f'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 {W + 8:.1f} {H + 8}" width="{round((W + 8) * 1.2)}" height="{round((H + 8) * 1.2)}" role="img" aria-label="Numera"><title>Numera</title>'
           f'{inner}<path d="{d}" fill="{ink}"/></svg>\n')
    open(os.path.join(root, "docs", "readme", f"aeramyd-numera-lockup-horizontal-for-{name}-backgrounds.svg"), "w", encoding="utf-8").write(svg)
print("lockups written", round(W, 1), "x", H)
