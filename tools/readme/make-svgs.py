"""Writes the README SVGs (badges, feature icons, install cards, coffee button) into docs/readme/.
Brand: Midnight #0B1020, Ink #1E2438, Mist #9AA0B4, Porcelain #F5F6FA, Iris #5546FF (accent). No outside services."""
import os
out = os.path.join(os.path.dirname(__file__), "..", "..", "docs", "readme"); os.makedirs(out, exist_ok=True)
FONT = "Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"
def w(name, s): open(os.path.join(out, name), "w", encoding="utf-8").write(s)

# ---- badges
def badge(file, text, label):
    width = round(36 + len(text) * 7.3 + 12)
    w(file, f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="28" viewBox="0 0 {width} 28" role="img" aria-label="{label}"><title>{label}</title>'
      f'<rect x="0.5" y="0.5" width="{width-1}" height="27" rx="7" fill="#0B1020" stroke="#1E2438"/><circle cx="16" cy="14" r="4" fill="#5546FF"/>'
      f'<text x="28" y="18.5" font-family="{FONT}" font-size="12.5" font-weight="600" fill="#F5F6FA">{text}</text></svg>')
badge("badge-gpl3.svg", "GPL-3.0", "Licence: GPL-3.0"); badge("badge-pwa.svg", "PWA", "Installable app (PWA)")
badge("badge-offline.svg", "Works offline", "Works offline"); badge("badge-free.svg", "Free, no ads", "Free, no ads")

# ---- feature icons (48 px, mid-tone Iris so they read on light and dark)
C = "#8F85FF"
def icon(file, body, label):
    w(file, f'<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="{C}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="{label}"><title>{label}</title>{body}</svg>')
icon("icon-xlsx.svg", '<path d="M12 5h17l9 9v29H12z"/><path d="M29 5v9h9"/><path d="M18 24h14M18 30h14M18 36h14M25 22v16"/>', "Spreadsheet file")
icon("icon-formulas.svg", '<path d="M15 40c3.500 0 4.500-2 5.500-6l4-17c1-4 2-6 6-6"/><path d="M14 23h15"/><path d="M29 29l9 11M38 29l-9 11"/>', "Formula")
icon("icon-offline.svg", '<path d="M6 19a26 26 0 0 1 8-4.500M42 19a26 26 0 0 0-14-6.500"/><path d="M13 27a16 16 0 0 1 5-3.500M35 27a16 16 0 0 0-7-4"/><path d="M20 34.500a6.500 6.500 0 0 1 8 0"/><circle cx="24" cy="40" r="1.500"/><path d="M8 7l32 34"/>', "Works offline")
icon("icon-devices.svg", '<rect x="4" y="9" width="28" height="21" rx="3"/><path d="M12 38h12M18 30v8"/><rect x="34" y="18" width="10" height="20" rx="3"/>', "Desktop and phone")
icon("icon-themes.svg", f'<circle cx="24" cy="24" r="16"/><path d="M24 8a16 16 0 0 1 0 32z" fill="{C}"/>', "Light and dark themes")
icon("icon-private.svg", '<path d="M24 5l15 6v12c0 9-6 15-15 20-9-5-15-11-15-20V11z"/><path d="M17 24l5 5 9-10"/>', "No accounts, no ads")

icon("icon-charts.svg", '<path d="M6 41h36"/><rect x="10" y="26" width="7" height="15"/><rect x="21" y="11" width="7" height="30"/><rect x="32" y="19" width="7" height="22"/>', "Charts")
icon("icon-filter.svg", '<path d="M6 10h36L28 26v12l-8 4V26z"/>', "Filter and sort")
icon("icon-borders.svg", '<rect x="7" y="7" width="34" height="34" rx="3"/><path d="M24 7v34M7 24h34"/>', "Borders and formatting")
icon("icon-print.svg", '<path d="M14 18V7h20v11"/><rect x="6" y="18" width="36" height="16" rx="3"/><path d="M14 28h20v13H14z"/>', "Print and PDF")
icon("icon-shortcuts.svg", '<rect x="4" y="12" width="40" height="24" rx="4"/><path d="M11 20h2M17 20h2M23 20h2M29 20h2M35 20h2M11 28h2M35 28h2M18 28h12"/>', "Keyboard shortcuts")
icon("icon-numbers.svg", '<path d="M19 8l-4 32M33 8l-4 32M9 18h32M7 30h32"/>', "Date and number formats")

# ---- install cards
def card(file, title, steps, glyph, label):
    lines = "".join(f'<text x="24" y="{104 + i*28}" font-family="{FONT}" font-size="13.5" fill="#9AA0B4"><tspan fill="#8F85FF" font-weight="700">{i+1}</tspan>  {s}</text>' for i, s in enumerate(steps))
    w(file, f'<svg xmlns="http://www.w3.org/2000/svg" width="380" height="200" viewBox="0 0 380 200" role="img" aria-label="{label}"><title>{label}</title>'
      f'<rect x="0.5" y="0.5" width="379" height="199" rx="16" fill="#0B1020" stroke="#1E2438"/>'
      f'<circle cx="44" cy="44" r="20" fill="#1E2438"/><g transform="translate(32 32)" fill="none" stroke="#8F85FF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{glyph}</g>'
      f'<text x="76" y="50" font-family="{FONT}" font-size="17" font-weight="600" fill="#F5F6FA">{title}</text>{lines}</svg>')
card("install-ios.svg", "iPad and iPhone", ["Open Numera in Safari.", "Tap the Share button.", "Choose Add to Home Screen."],
     '<path d="M12 15V4M8.500 7.500L12 4l3.500 3.500"/><path d="M7 11H6v9h12v-9h-1"/>', "Install on iPad and iPhone: Share, then Add to Home Screen")
card("install-desktop.svg", "Mac and Windows", ["Open Numera in Chrome or Edge.", "Click the install icon in the address bar.", "Click Install."],
     '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><path d="M12 6.500v5M9.500 9.500l2.500 2.500 2.500-2.500"/>', "Install on Mac and Windows with the install icon in Chrome or Edge")
card("install-android.svg", "Android", ["Open Numera in Chrome.", "Open the browser menu.", "Tap Install app."],
     '<rect x="6.500" y="2.500" width="11" height="19" rx="3"/><path d="M12 8v6M9.500 11.500L12 14l2.500-2.500"/>', "Install on Android: browser menu, then Install app")

# ---- coffee button
w("coffee-button.svg", '<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72" role="img" aria-label="Round Iris coffee button"><title>Grab me a coffee</title>'
  '<circle cx="36" cy="36" r="34" fill="#5546FF" fill-opacity="0.18"/><circle cx="36" cy="36" r="26" fill="#5546FF"/>'
  '<g transform="translate(20.500 20.500) scale(1.290)" fill="none" stroke="#FFFFFF" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10h1.500a2.500 2.500 0 0 1 0 5H16"/><path d="M8 3v2M12 3v2"/></g></svg>')
print(sorted(f for f in os.listdir(out) if f.endswith(".svg")))
