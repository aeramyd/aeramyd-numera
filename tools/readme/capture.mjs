// Captures README screenshots and demo frames from the built app (site/).
// Needs: npm i playwright-core (not a dependency of the app), Google Chrome, and a prior `npm run build`.
// Usage: node tools/readme/capture.mjs <outDir>
import { chromium } from "playwright-core";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../site");
const out = path.resolve(process.argv[2] || "./readme-raw"); fs.mkdirSync(out, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon" };
const srv = http.createServer((q, s) => { let f = path.join(root, decodeURIComponent(q.url.split("?")[0])); if (f.endsWith("/")) f += "index.html"; fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); s.end(); } else { s.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); s.end(d); } }); }).listen(0);
const URL = "http://localhost:" + srv.address().port + "/";
const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });

// Sample data: a monthly budget, numbers only, real formulas. demo=true leaves the Total row empty for the animation.
const seed = (demo) => {
  const n = window.__numera, b = n.book, sh = b.sh;
  const rows = [["Category", "Jan", "Feb", "Mar", "Total"], ["Rent", 1200, 1200, 1200], ["Utilities", 180, 165, 172], ["Groceries", 420, 455, 438], ["Transport", 130, 120, 145], ["Savings", 300, 300, 350]];
  rows.forEach((r, i) => r.forEach((v, c) => b.setRaw(sh, i, c, String(v))));
  for (let r = 1; r <= 5; r++) b.setRaw(sh, r, 4, `=SUM(B${r + 1}:D${r + 1})`);
  b.setRaw(sh, 6, 0, "Total");
  if (!demo) for (let c = 1; c <= 4; c++) { const L = "ABCDE"[c]; b.setRaw(sh, 6, c, `=SUM(${L}2:${L}6)`); }
  b.patch(sh, { r1: 0, c1: 0, r2: 0, c2: 4 }, { b: true, bb: true });
  b.patch(sh, { r1: 0, c1: 1, r2: 0, c2: 4 }, { h: "right" });
  b.patch(sh, { r1: 6, c1: 0, r2: 6, c2: 4 }, { b: true, bt: true });
  b.patch(sh, { r1: 1, c1: 1, r2: 6, c2: 4 }, { fmt: "#,##0" });
  sh.colW[0] = 130; n.grid.relayout();
};
async function open(opts, theme, { demo = false, side = false, sel = [1, 4] } = {}) {
  const ctx = await browser.newContext({ ...opts, colorScheme: theme });
  await ctx.addInitScript(([t, s]) => { localStorage.setItem("numera.theme", t); localStorage.setItem("numera.side", s ? "1" : "0"); localStorage.setItem("numera.coffee", "x"); }, [theme, side]);
  const p = await ctx.newPage(); await p.goto(URL); await p.waitForSelector(".grid-scroller"); await p.waitForTimeout(600);
  await p.evaluate(seed, demo); await p.evaluate(([r, c]) => { const g = window.__numera.grid; g.select(r, c); g.scroller.scrollLeft = 0; g.scroller.scrollTop = 0; }, sel); await p.waitForTimeout(300);
  return { ctx, p };
}
const shots = [
  ["desktop", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, { side: true }],
  ["desktop-plain", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, { side: false, sel: [2, 1] }],
  ["ipad-landscape", { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true }, { sel: [1, 4] }],
  ["ipad-portrait", { viewport: { width: 834, height: 1112 }, deviceScaleFactor: 2, hasTouch: true }, { sel: [1, 4] }],
  ["iphone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, { sel: [6, 1] }],
];
for (const theme of ["light", "dark"]) for (const [name, opts, o] of shots) {
  const { ctx, p } = await open(opts, theme, o); await p.screenshot({ path: path.join(out, `${name}-${theme}.png`) }); await ctx.close();
}
// Function wizard is not needed; demo frames (light theme): type =SU, pick SUM, drag B2:B6, Enter.
{
  const { ctx, p } = await open({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 2 }, "light", { demo: true, sel: [6, 1] });
  await p.evaluate(() => { const c = document.createElement("div"); c.id = "fakecursor"; c.style.cssText = "position:fixed;z-index:9999;pointer-events:none;width:22px;height:22px;left:-40px;top:-40px"; c.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2l15 9-6.5 1.5L9 19z" fill="#0B1020" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>'; document.body.append(c); document.addEventListener("mousemove", (e) => { c.style.left = e.clientX - 3 + "px"; c.style.top = e.clientY - 2 + "px"; }, true); });
  const bb = await p.locator(".grid-scroller").boundingBox(); const at = (r, c) => [bb.x + 46 + 96 * c + (c > 0 ? 34 : 0) + 48, bb.y + 28 + 26 * r + 13].map((v, i) => i === 0 ? v : v);
  const colX = (c) => bb.x + 46 + (c === 0 ? 0 : 130 + 96 * (c - 1)) + (c === 0 ? 65 : 48);
  const cell = (r, c) => [colX(c), bb.y + 28 + 26 * r + 13];
  const frames = []; let i = 0; const snap = async (ms) => { const f = `frame-${String(i++).padStart(2, "0")}.png`; await p.screenshot({ path: path.join(out, f) }); frames.push({ f, ms }); };
  const clip = { x: 0, y: 0, width: 1000, height: 540 }; void clip;
  let [x, y] = cell(8, 2); await p.mouse.move(x, y); await snap(500);
  [x, y] = cell(6, 1); await p.mouse.move(x, y, { steps: 6 }); await snap(300); await p.mouse.click(x, y); await snap(500);
  for (const ch of "=SU") { await p.keyboard.type(ch); await p.waitForTimeout(80); await snap(ch === "U" ? 1300 : 260); }
  await p.keyboard.type("M"); await p.waitForTimeout(80); await snap(700);
  await p.keyboard.press("Tab"); await p.waitForTimeout(100); await snap(1300);
  const [sx, sy] = cell(1, 1), [ex, ey] = cell(5, 1);
  await p.mouse.move(sx + 20, sy - 40, { steps: 4 }); await p.mouse.move(sx, sy, { steps: 4 }); await snap(250); await p.mouse.down(); await snap(250);
  for (let k = 1; k <= 4; k++) { await p.mouse.move(sx, sy + (ey - sy) * k / 4, { steps: 3 }); await p.waitForTimeout(60); await snap(260); }
  await p.mouse.up(); await snap(1200);
  await p.keyboard.press("Enter"); await p.waitForTimeout(150); await p.mouse.move(ex + 200, ey + 60, { steps: 4 }); await snap(1700);
  fs.writeFileSync(path.join(out, "frames.json"), JSON.stringify(frames)); await ctx.close();
}
// Facts used in the README
const page = await (await browser.newContext()).newPage(); await page.goto(URL); await page.waitForSelector(".grid-scroller");
const facts = await page.evaluate(() => ({ functions: HyperFormula.getRegisteredFunctionNames("enGB").length }));
fs.writeFileSync(path.join(out, "facts.json"), JSON.stringify(facts)); console.log(facts);
await browser.close(); srv.close();
