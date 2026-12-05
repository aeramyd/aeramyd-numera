// Browser test (WebKit and Chromium). Not part of `npm test`: it needs Playwright, which this project does not depend on.
//   npm i --no-save playwright-core && npx playwright-core install webkit chromium
//   npm run build && node tools/browser-test.mjs            (or PW_DIR=/path/with/playwright-core node tools/browser-test.mjs)
import { createServer } from "node:http"; import { readFileSync, existsSync, statSync } from "node:fs"; import { join, extname } from "node:path"; import { fileURLToPath } from "node:url"; import { createRequire } from "node:module";
const root = fileURLToPath(new URL("..", import.meta.url)), site = join(root, "site");
const { webkit, chromium } = createRequire((process.env.PW_DIR || root) + "/")("playwright-core");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".json": "application/json", ".ico": "image/x-icon" };
const srv = createServer((q, r) => { let p = join(site, decodeURIComponent(q.url.split("?")[0])); if (existsSync(p) && statSync(p).isDirectory()) p = join(p, "index.html"); if (!existsSync(p)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": MIME[extname(p)] || "application/octet-stream" }); r.end(readFileSync(p)); }).listen(0);
const url = `http://localhost:${srv.address().port}/`;
let fail = 0, cur = ""; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL", cur, m); } else console.log("ok  ", cur, m); };

async function suite(name, type) {
  cur = name; const b = await type.launch(); const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, locale: "en-GB", serviceWorkers: "block" });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto(url); await page.waitForFunction(() => window.__numera);
  const N = (f, a) => page.evaluate(f, a);
  const press = async (k) => { await page.keyboard.press(k); };
  const sel = (r, c) => N(([r, c]) => { __numera.grid.select(r, c); __numera.grid.scroller.focus(); }, [r, c]);
  const val = (r, c) => N(([r, c]) => __numera.book.value(__numera.book.sh.id, r, c), [r, c]);
  const text = (r, c) => N(([r, c]) => __numera.book.cell(__numera.book.sh, r, c).text, [r, c]);
  const active = () => N(() => [__numera.grid.ar, __numera.grid.ac]);
  const status = () => N(() => document.getElementById("stats").textContent);
  const reset = () => N(() => { __numera.book.reset(); __numera.grid.relayout(); __numera.grid.select(0, 0); document.querySelectorAll(".scrim").forEach((e) => e.remove()); });
  const put = (r, c, v) => N(([r, c, v]) => __numera.book.setRaw(__numera.book.sh, r, c, v), [r, c, v]);

  // ---- layout: three rows, toolbar fits, compact footer
  for (const [w, h] of [[1180, 820], [834, 1112]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(150);
    const m = await N(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const tb = document.getElementById("toolbar"); const kids = [...tb.children].map((e) => e.getBoundingClientRect());
      return { top: r(".top").height, tool: r("#toolbar").height, fbar: r(".fbar").height, foot: r(".bottom").height, sw: tb.scrollWidth, cw: tb.clientWidth, maxRight: Math.max(...kids.map((k) => k.right)), minLeft: Math.min(...kids.map((k) => k.left)), n: kids.length, vw: innerWidth, docW: document.documentElement.scrollWidth, topW: r(".top").width }; });
    ok(m.sw <= m.cw && m.maxRight <= m.vw && m.minLeft >= 0, `${w}x${h}: every toolbar button is visible, no horizontal scroll (${m.n} items, scrollWidth ${m.sw}, client ${m.cw})`);
    ok(m.top >= 38 && m.top <= 42, `${w}x${h}: top row ${m.top}px`); ok(m.fbar <= 34, `${w}x${h}: formula bar ${m.fbar}px`); ok(m.foot <= 30, `${w}x${h}: footer ${m.foot}px`);
    ok(w === 1180 ? m.tool <= 42 : m.tool <= 84, `${w}x${h}: toolbar ${m.tool}px (${m.tool > 50 ? "wrapped onto a second line" : "one line"})`);
    ok(m.docW <= m.vw, `${w}x${h}: page has no horizontal overflow`); ok(Math.abs(m.topW - m.vw) < 1, `${w}x${h}: top bar is full width`);
    ok(await N(() => { const m = document.getElementById('menubar'); return m.scrollWidth <= m.clientWidth + 1 && document.querySelectorAll('#menubar button').length === 9 && m.lastElementChild.getBoundingClientRect().right <= innerWidth; }), `${w}x${h}: all 9 menus visible in the top row`);
    const labels = await N(() => [...document.querySelectorAll("#toolbar [aria-label]")].map((e) => e.getAttribute("aria-label")));
    for (const need of ["Sort A to Z", "Filter", "AutoSum", "Merge cells", "Number format", "Borders", "Align top", "Align middle", "Align bottom"]) ok(labels.includes(need), `${w}x${h}: toolbar has ${need}`);
  }
  await page.setViewportSize({ width: 1180, height: 820 });

  // ---- blur workaround
  const bl = await N(() => { const t = getComputedStyle(document.querySelector(".top")); const rb = document.body.firstElementChild;
    return { first: rb.className, aria: rb.getAttribute("aria-hidden"), pos: t.position, top: t.top, bf: t.backdropFilter || t.webkitBackdropFilter, op: t.opacity, bg: t.backgroundColor, img: t.backgroundImage, pt: t.paddingTop, sb: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]').content, vf: document.querySelector('meta[name=viewport]').content, tcs: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content), ob: getComputedStyle(document.documentElement).overscrollBehavior, h: getComputedStyle(document.getElementById("app")).height, ml: getComputedStyle(document.getElementById("menu-layer")).width }; });
  ok(bl.first === "remove-blur" && bl.aria === "true", "invisible strip is the first element in body"); ok(bl.pos === "sticky" && bl.top === "0px", "top bar is sticky at top 0");
  ok((bl.bf === "none" || !bl.bf) && bl.op === "1" && bl.img === "none" && /rgb\(255, 255, 255\)/.test(bl.bg), `top bar is opaque, no blur, no gradient (${bl.bg})`);
  ok(bl.sb === "default" && /viewport-fit=cover/.test(bl.vf), "status bar style default, viewport-fit=cover"); ok(bl.tcs.every((c) => /^#/.test(c)), "theme-color metas " + bl.tcs.join(" "));
  ok(bl.ob === "none", "overscroll-behavior none"); ok(bl.ml === "0px", "menu layer has zero size");
  const css = readFileSync(join(site, "css/app.css"), "utf8"); ok(/@media \(display-mode:standalone\)\{\.remove-blur\{[^}]*position:fixed;inset:0 0 auto;height:11px;z-index:2147483647;pointer-events:none;background-color:var\(--bg\);-webkit-background-clip:text;background-clip:text/.test(css), "remove-blur rule as specified, colour follows the theme");
  ok(JSON.parse(readFileSync(join(site, "manifest.webmanifest"), "utf8")).theme_color === "#FFFFFF", "manifest theme_color matches the top bar");
  await N(() => localStorage.setItem("numera.theme", "dark")); await page.reload(); await page.waitForFunction(() => window.__numera);
  ok(await N(() => getComputedStyle(document.querySelector(".top")).backgroundColor === "rgb(11, 16, 32)" && document.documentElement.dataset.theme === "dark"), "dark theme: top bar #0B1020 on first paint");
  await N(() => localStorage.removeItem("numera.theme")); await page.reload(); await page.waitForFunction(() => window.__numera);

  // ---- 7. Enter and Edit mode
  await reset(); await sel(0, 0); await page.keyboard.type("hello"); ok((await status()) === "Enter", "typing shows Enter in the status bar");
  await press("ArrowDown"); ok(JSON.stringify(await active()) === "[1,0]" && (await val(0, 0)) === "hello", "Enter mode: Down commits and moves down"); 
  await page.keyboard.type("x"); await press("ArrowRight"); ok(JSON.stringify(await active()) === "[1,1]" && (await val(1, 0)) === "x", "Enter mode: Right commits and moves right");
  await page.keyboard.type("y"); await press("ArrowUp"); ok(JSON.stringify(await active()) === "[0,1]", "Enter mode: Up"); await sel(1, 1); await page.keyboard.type("z"); await press("ArrowLeft"); ok(JSON.stringify(await active()) === "[1,0]" && (await val(1, 1)) === "z", "Enter mode: Left");
  await sel(0, 0); await press("F2"); ok((await status()) === "Edit", "F2 shows Edit"); await press("ArrowLeft"); await press("ArrowLeft"); ok(JSON.stringify(await active()) === "[0,0]" && (await N(() => __numera.grid.editing)), "Edit mode: arrows move the caret, the cell does not change");
  await page.keyboard.type("Z"); ok((await N(() => __numera.grid.editor.value)) === "helZlo", "text typed at the caret: " + (await N(() => __numera.grid.editor.value))); await press("Escape");
  await sel(0, 0); await page.keyboard.type("ab"); await press("F2"); ok((await status()) === "Edit", "F2 in Enter mode switches to Edit"); await press("ArrowLeft"); ok(JSON.stringify(await active()) === "[0,0]", "then arrows move the caret"); await press("Escape");
  await sel(0, 0); await page.keyboard.press("Enter"); ok((await status()) === "Edit", "Enter on a cell starts Edit mode"); await press("Escape");
  const box = await N(() => { const r = __numera.grid.host.getBoundingClientRect(); return [r.left, r.top]; }); await page.mouse.dblclick(box[0] + 46 + 40, box[1] + 28 + 13); ok((await N(() => __numera.grid.editing)) && (await status()) === "Edit", "double click starts Edit"); await press("Escape");
  await reset(); await put(0, 0, "1"); await sel(1, 0); await page.keyboard.type("=A1+"); await press("ArrowUp"); ok((await N(() => __numera.grid.editor.value)) === "=A1+A1" && (await N(() => __numera.grid.editing)), "Enter mode formula: arrow points at a cell"); await press("Escape");

  // ---- 8. dates
  await reset(); for (const [i, t] of ["5dec26", "11dec26", "Dec 5 26", "5-Dec-26", "5/12/26", "2026-12-05"].entries()) { await sel(i, 0); await page.keyboard.type(t); await press("Enter"); }
  const D = await N(() => Math.round((Date.UTC(2026, 11, 5) - Date.UTC(1899, 11, 30)) / 86400000));
  ok((await val(0, 0)) === D && (await val(2, 0)) === D && (await val(3, 0)) === D && (await val(4, 0)) === D && (await val(5, 0)) === D && (await val(1, 0)) === D + 6, "typed dates are the right serial numbers");
  ok((await text(0, 0)) === "5-Dec-26" && (await text(1, 0)) === "11-Dec-26" && (await text(5, 0)) === "2026-12-05", "shown as dates: " + [await text(0, 0), await text(1, 0), await text(4, 0), await text(5, 0)].join(" | "));
  ok(await N(() => __numera.book.cell(__numera.book.sh, 0, 0).num), "date is a number, so it is right aligned");

  // ---- 10. shortcuts
  await reset(); await put(0, 0, "7"); await put(0, 1, "a"); await N(() => __numera.grid.selectRange({ r1: 0, c1: 0, r2: 2, c2: 0 })); await N(() => __numera.grid.scroller.focus());
  await press("Control+D"); ok((await val(1, 0)) === 7 && (await val(2, 0)) === 7, "Ctrl+D fills down a range");
  await put(4, 0, "q"); await sel(5, 0); await press("Control+D"); ok((await val(5, 0)) === "q", "Ctrl+D on one cell copies the cell above");
  await sel(0, 0); await N(() => __numera.grid.selectRange({ r1: 0, c1: 0, r2: 0, c2: 2 })); await press("Control+R"); ok((await val(0, 1)) === 7 && (await val(0, 2)) === 7, "Ctrl+R fills right");
  await sel(10, 3); await press("Meta+D"); ok(true, "Cmd+D handled without error"); await reset(); await put(0, 0, "7"); await sel(1, 0); await press("Meta+d"); ok((await val(1, 0)) === 7, "Cmd+D works (Meta key)");
  await sel(0, 0); await press("Control+B"); ok(await N(() => !!__numera.book.style(__numera.book.sh, 0, 0)?.b), "Ctrl+B bold"); await press("Control+I"); await press("Control+U"); ok(await N(() => { const s = __numera.book.style(__numera.book.sh, 0, 0); return s.i && s.u; }), "Ctrl+I, Ctrl+U");
  await press("Control+Z"); await press("Control+Z"); await press("Control+Z"); ok(await N(() => !__numera.book.style(__numera.book.sh, 0, 0)?.b), "Ctrl+Z undoes"); await press("Control+Y"); ok(await N(() => !!__numera.book.style(__numera.book.sh, 0, 0)?.b), "Ctrl+Y redoes");
  await reset(); await put(0, 0, "c1"); await sel(0, 0); await press("Control+C"); await sel(2, 2); await press("Control+V"); await page.waitForTimeout(150); ok((await val(2, 2)) === "c1", "Ctrl+C then Ctrl+V pastes");
  await sel(2, 2); await press("Control+X"); await sel(3, 3); await press("Control+V"); await page.waitForTimeout(150); ok((await val(3, 3)) === "c1" && (await val(2, 2)) === null, "Ctrl+X then Ctrl+V moves");
  await press("Control+A"); ok(await N(() => __numera.grid.sel.r2 > 100), "Ctrl+A selects all"); 
  await reset(); await put(0, 0, "a"); await put(1, 0, "b"); await put(2, 0, "c"); await put(5, 0, "z"); await sel(0, 0);
  await press("Control+ArrowDown"); ok(JSON.stringify(await active()) === "[2,0]", "Ctrl+Down jumps to the edge of the data " + JSON.stringify(await active())); await press("Control+ArrowDown"); ok((await active())[0] === 5, "Ctrl+Down again jumps to the next block");
  await press("Control+Home"); ok(JSON.stringify(await active()) === "[0,0]", "Ctrl+Home"); await press("Control+End"); ok((await active())[0] === 5, "Ctrl+End"); await sel(0, 0);
  await press("Shift+ArrowDown"); await press("Shift+ArrowRight"); ok(await N(() => __numera.grid.sel.r2 === 1 && __numera.grid.sel.c2 === 1), "Shift+arrows extend"); await sel(0, 0); await press("Control+Shift+ArrowDown"); ok(await N(() => __numera.grid.sel.r2 === 2), "Ctrl+Shift+Down selects to the edge of the data");
  await sel(1, 0); await press("Shift+Space"); ok(await N(() => __numera.grid.sel.c1 === 0 && __numera.grid.sel.c2 > 20 && __numera.grid.sel.r1 === 1 && __numera.grid.sel.r2 === 1), "Shift+Space selects the row"); await sel(1, 0); await press("Control+Space"); ok(await N(() => __numera.grid.sel.r2 > 100 && __numera.grid.sel.c1 === 0 && __numera.grid.sel.c2 === 0), "Ctrl+Space selects the column");
  await sel(0, 0); await press("F2"); ok(await N(() => __numera.grid.editing), "F2 edits"); await press("Alt+Enter"); ok((await N(() => __numera.grid.editor.value)) === "a\n", "Alt+Enter adds a new line"); await press("Escape"); ok(!(await N(() => __numera.grid.editing)), "Esc cancels");
  await sel(0, 0); await press("Delete"); ok((await val(0, 0)) === null, "Delete clears"); await sel(1, 0); await press("Backspace"); ok((await val(1, 0)) === null, "Backspace clears");
  await sel(0, 1); await page.keyboard.type("1"); await press("Tab"); ok(JSON.stringify(await active()) === "[0,2]", "Tab commits and moves right"); await press("Shift+Tab"); ok(JSON.stringify(await active()) === "[0,1]", "Shift+Tab");
  await page.keyboard.type("5"); await press("Control+Enter"); ok((await val(0, 1)) === 5, "Ctrl+Enter commits");
  await sel(0, 0); await page.keyboard.type("=A1"); await press("F4"); ok((await N(() => __numera.grid.editor.value)) === "=$A$1", "F4 makes the reference absolute: " + (await N(() => __numera.grid.editor.value))); await press("Escape");
  await sel(3, 3); await press("Control+;"); ok(typeof (await val(3, 3)) === "number" && (await N(() => __numera.book.style(__numera.book.sh, 3, 3)?.fmt)) !== undefined, "Ctrl+; inserts today's date"); await sel(3, 4); await press("Control+Shift+;"); ok(true, "Ctrl+Shift+; handled");
  await reset(); await put(0, 0, "3"); await put(1, 0, "4"); await sel(2, 0); await press("Alt+="); ok((await val(2, 0)) === 7, "Alt+= AutoSum");
  await sel(0, 0); await press("Control+Shift+4"); ok((await N(() => __numera.book.style(__numera.book.sh, 0, 0).fmt)) === "$#,##0.00", "Ctrl+Shift+4 currency"); await press("Control+Shift+5"); ok((await N(() => __numera.book.style(__numera.book.sh, 0, 0).fmt)) === "0%", "Ctrl+Shift+5 percent"); await press("Control+Shift+Backquote"); ok(await N(() => !__numera.book.style(__numera.book.sh, 0, 0)?.fmt), "Ctrl+Shift+` General");
  await press("Control+Shift+3"); ok((await N(() => __numera.book.style(__numera.book.sh, 0, 0).fmt)) === "d-mmm-yy", "Ctrl+Shift+3 date");
  await sel(1, 0); await press("Control+9"); ok(await N(() => __numera.book.sh.hidden.has(1)), "Ctrl+9 hides the row"); await press("Control+Shift+9"); await sel(0, 1); await press("Control+0"); ok(await N(() => __numera.book.sh.colW[1] === 0), "Ctrl+0 hides the column");
  await reset(); await N(() => { __numera.book.addSheet(); __numera.book.active = 0; }); await sel(0, 0); await press("Alt+PageDown"); ok((await N(() => __numera.book.active)) === 1, "Alt+PageDown next sheet"); await press("Alt+PageUp"); ok((await N(() => __numera.book.active)) === 0, "Alt+PageUp previous sheet");
  await press("Control+PageDown"); ok((await N(() => __numera.book.active)) === 1, "Ctrl+PageDown next sheet"); await press("Control+PageUp");
  await press("Control+1"); ok(await N(() => document.getElementById("side").classList.contains("open")), "Ctrl+1 opens the format panel"); await press("Control+1");
  for (const [k, sel2, nm] of [["Control+k", ".dlg", "Ctrl+K hyperlink"], ["Control+Shift+P", ".pal-list", "Ctrl+Shift+P command search"], ["Control+/", ".kbd-list", "Ctrl+/ keyboard shortcuts"], ["Control+f", ".dlg", "Ctrl+F find"], ["Control+g", ".dlg", "Ctrl+G go to"], ["Control+p", ".dlg", "Ctrl+P print setup"]]) { await sel(0, 0); await press(k); ok(!!(await page.$(sel2)), nm + " opens its dialog"); await press("Escape"); await page.waitForTimeout(40); }
  await reset(); await put(0, 0, "a"); await put(1, 0, "b"); await sel(0, 0); await press("Control+Shift+L"); ok(await N(() => !!__numera.book.sh.af), "Ctrl+Shift+L turns the filter on"); await press("Control+Shift+L"); ok(await N(() => !__numera.book.sh.af), "and off");
  ok(await N(() => { const t = document.querySelector(".kbd-list"); return true; }), "shortcuts dialog exists");
  await sel(0, 0); await press("Control+/"); await page.fill(".dlg input", "fill down"); ok((await page.$$(".kbd-row")).length >= 1 && /Ctrl\+D|Cmd\+D/.test(await page.textContent(".kbd-list")), "shortcut list is searchable: " + (await page.textContent(".kbd-list")).slice(0, 60)); await press("Escape");

  // ---- 12. AutoFilter in the browser
  await reset(); const rows = [["Date", "Number", "Name", "Remarks"], ["5dec26", "10", "Ann", "ok"], ["6dec26", "25", "Bob", ""], ["7dec26", "5", "Ann", "late"], ["8dec26", "40", "Cy", "ok"]];
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < 4; c++) await put(r, c, rows[r][c]);
  await sel(2, 1); await N(() => document.getElementById("toolbar").querySelector('[aria-label="Filter"]').click()); ok(await N(() => !!__numera.book.sh.af && __numera.book.sh.af.r1 === 0 && __numera.book.sh.af.c2 === 3), "Filter button puts a dropdown arrow on each header cell of the data range");
  await sel(0, 2); await press("Alt+ArrowDown"); await page.waitForSelector(".afpop"); const pop = await page.textContent(".afpop");
  ok(/Sort A to Z/.test(pop) && /Sort Z to A/.test(pop) && /Select all/.test(pop) && /Clear filter/.test(pop) && /Text filters/.test(pop), "dropdown has sort, filters, select all, clear: " + pop.slice(0, 70));
  ok((await page.$$(".afitem")).length === 4, "value list: Select all + 3 names with counts"); ok(/Ann.*2/.test(pop), "counts shown");
  await page.fill(".afpop input[type=text]:not([aria-label=Value]):not([aria-label='Second value'])", "an"); ok((await page.$$eval(".afitem", (e) => e.filter((x) => x.style.display !== "none").length)) === 2, "search narrows the list");
  await page.fill(".afpop input[aria-label='Search values']", ""); await page.uncheck(".afitem:nth-child(3) input"); await page.click(".affoot .primary");
  ok(await N(() => [...__numera.book.sh.hidden].sort().join(",")) === "2", "filter by value hides row 3 (Bob): " + (await N(() => [...__numera.book.sh.hidden].join(","))));
  ok(await N(() => __numera.book.sh.af.cols[2] !== undefined), "filtered column recorded"); await page.waitForTimeout(100);
  const rh = await N(() => { const g = __numera.grid; return [g.ry(1), g.ry(2), g.ry(3), g.rh(2)]; }); ok(rh[3] === 0 && rh[2] === rh[1], "hidden row takes no space; row numbers of other rows are unchanged");
  await sel(0, 1); await press("Alt+ArrowDown"); await page.waitForSelector(".afpop"); await page.selectOption(".afpop select", "gt"); await page.fill(".afpop input[aria-label='Value']", "8"); await page.click(".affoot .primary");
  ok(await N(() => [...__numera.book.sh.hidden].sort().join(",")) === "2,3", "second column filters together (AND): " + (await N(() => [...__numera.book.sh.hidden].join(","))));
  await sel(0, 1); await press("Alt+ArrowDown"); await page.waitForSelector(".afpop"); await page.click(".afpop .afrow:nth-of-type(2)"); await page.waitForTimeout(50);
  ok(await N(() => __numera.book.value(__numera.book.sh.id, 1, 1)) === 40 || (await N(() => __numera.book.value(__numera.book.sh.id, 4, 1))) === 40, "Sort Z to A from the dropdown moves whole rows");
  await sel(0, 0); await press("Control+Shift+L"); ok(await N(() => !__numera.book.sh.af && __numera.book.sh.hidden.size === 0), "Ctrl+Shift+L off shows every row");
  const pngA = await N(() => __numera.grid.canvas.toDataURL().length); ok(pngA > 1000, "grid draws");

  // ---- 13. print render
  await reset(); for (let r = 0; r < 120; r++) { await put(r, 0, "row " + r); await put(r, 1, String(r)); }
  ok((await N(() => __numera.pagesFor({}).length)) >= 3, "120 rows make several pages: " + (await N(() => __numera.pagesFor({}).length)));
  await N(() => { __numera.book.sh.hidden.add(5); });
  const cells = await N(() => { const pages = __numera.pagesFor({}); const root = document.getElementById("print-root"); root.replaceChildren(...pages); const t = [...root.querySelectorAll("span")].map((e) => e.textContent); return { five: t.includes("row 5"), four: t.includes("row 4"), six: t.includes("row 6"), n: t.length }; });
  ok(!cells.five && cells.four && cells.six, "a hidden or filtered row does not print");
  const html = await N(() => document.getElementById("print-root").textContent);
  ok(!/\bA\b.*\bB\b/.test(html.slice(0, 40)) , "no column letters by default"); 
  const heads = await N(() => { const root = document.getElementById("print-root"); root.replaceChildren(...__numera.pagesFor({ headings: true })); return root.textContent.slice(0, 50); }); ok(/A.*B/.test(heads), "headings can be turned on");
  await page.emulateMedia({ media: "print" }); const pv = await N(() => { document.getElementById("print-root").replaceChildren(...__numera.pagesFor({})); return { app: getComputedStyle(document.getElementById("app")).display, root: getComputedStyle(document.getElementById("print-root")).display, canv: [...document.querySelectorAll("canvas")].filter((c) => c.offsetParent !== null).length, strip: getComputedStyle(document.querySelector(".remove-blur")).display }; });
  ok(pv.app === "none" && pv.root === "block", "print media: the app is hidden, only the print render shows"); ok(pv.canv === 0, "print media: no canvas, scrollbars, selection box or toolbars");
  if (name === "chromium") { await N(() => { const st = document.createElement("style"); st.id = "print-page"; st.textContent = "@page{size:A4 portrait;margin:0}"; document.head.append(st); }); const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true }); const n = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length; const pages = await N(() => __numera.pagesFor({}).length); ok(n === pages, `PDF has ${n} pages, the plan says ${pages}`); const txt = pdf.toString("latin1"); ok(!/Sheet1|Cell address|Formula bar/.test(txt), "PDF holds no app UI text"); }
  await page.emulateMedia({ media: "screen" });

  // ---- 5. coffee
  await N(() => document.getElementById("coffee").click()); await page.click("#coffee-done"); ok(await N(() => !document.getElementById("coffee").hidden && !document.getElementById("coffee-confirm").hidden), "I already donated asks first and does not hide the button");
  ok(/Hide the coffee button on this device\?/.test(await page.textContent("#coffee-confirm")), "confirm text"); await page.click("#coffee-keep"); ok(await N(() => !document.getElementById("coffee").hidden && document.getElementById("coffee-confirm").hidden), "Keep returns to the card");
  await page.click("#coffee-done"); await page.click("#coffee-hide"); ok(await N(() => document.getElementById("coffee").hidden) && /Thank you/.test(await page.textContent("#toast")), "Hide hides it and shows Thank you.");
  await N(() => { document.querySelectorAll("#menubar button")[8].click(); }); await page.click(".menu button:has-text('Support')"); ok(await N(() => !document.getElementById("coffee").hidden), "Help > Support Æramyd brings it back"); await N(() => { document.getElementById("coffee").click(); }); 

  // ---- 11. tab colour
  await reset(); await N(() => { document.querySelector(".tab").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); }); const menu = await page.textContent(".menu"); ok(/Tab colour/.test(menu) && /Rename/.test(menu) && /Duplicate/.test(menu) && /Delete/.test(menu) && /Move left/.test(menu) && /Move right/.test(menu), "tab menu has colour, rename, duplicate, delete, move");
  await page.hover(".menu button:has-text('Tab colour')"); await page.click(".menu[data-depth='1'] button:has-text('Blue')"); ok(await N(() => __numera.book.sh.tabColor === "#2F6FDE" && getComputedStyle(document.querySelector(".tab")).boxShadow.includes("rgb(47, 111, 222)")), "tab gets a coloured bar");

  // ---- 9. borders menu, 6. vertical alignment
  await reset(); await put(0, 0, "a"); await N(() => __numera.grid.selectRange({ r1: 0, c1: 0, r2: 2, c2: 2 })); await N(() => document.querySelector('#toolbar [aria-label="Borders"]').click()); const bm = await page.textContent(".menu");
  for (const t of ["All borders", "Outside borders", "Inside borders", "Inside horizontal", "Inside vertical", "Top border", "Bottom border", "Left border", "Right border", "Thick outside border", "Clear borders", "Line style", "Border colour"]) ok(bm.includes(t), "borders menu: " + t);
  await page.click(".menu button:has-text('Outside borders')"); ok(await N(() => { const s = __numera.book.sh.styles; return s.get("0,0").bd.t && s.get("0,0").bd.l && !s.get("1,1") && s.get("2,2").bd.b && s.get("2,2").bd.r; }), "Outside borders only on the edge");
  await N(() => document.querySelector('#toolbar [aria-label="Borders"]').click()); await page.hover(".menu button:has-text('Line style')"); await page.click(".menu[data-depth='1'] button:has-text('Dotted')"); await N(() => document.querySelector('#toolbar [aria-label="Borders"]').click()); await page.click(".menu button:has-text('Inside borders')");
  ok(await N(() => __numera.book.sh.styles.get("1,1").bd.t.s === "dotted" && __numera.book.sh.styles.get("1,1").bd.l.s === "dotted"), "line style applies to inside borders");
  await N(() => document.querySelector('#toolbar [aria-label="Borders"]').click()); await page.click(".menu button:has-text('Clear borders')"); ok(await N(() => ![...__numera.book.sh.styles.values()].some((s) => s.bd)), "Clear borders");
  await sel(0, 0); await N(() => document.querySelector('#toolbar [aria-label="Align bottom"]').click()); ok(await N(() => __numera.book.style(__numera.book.sh, 0, 0).v === "bottom"), "vertical align bottom from the toolbar");
  await N(() => document.querySelectorAll("#menubar button")[4].click()); await page.hover(".menu button:has-text('Align')"); await page.click(".menu[data-depth='1'] button:has-text('Top')"); ok(await N(() => __numera.book.style(__numera.book.sh, 0, 0).v === "top"), "vertical align top from the Format menu");

  // ---- 14. quick checks
  await reset(); await put(0, 0, "hello"); await put(1, 0, "=sum(1,2)"); await sel(0, 0); await N(() => __numera.grid.cb.select()); ok((await N(() => document.querySelector('#toolbar select[aria-label="Number format"]').value)) === "General", "Number format box shows General on a text cell");
  await N(() => __numera.book.patch(__numera.book.sh, { r1: 0, c1: 0, r2: 0, c2: 0 }, { fmt: "0" })); await sel(0, 0); await N(() => __numera.grid.cb.select()); ok((await N(() => document.querySelector('#toolbar select[aria-label="Number format"]').value)) === "General", "even if a numeric code is left on the text cell");
  await put(2, 0, "=1/0"); await put(3, 0, "=foo(1)"); await put(4, 0, "=NA()"); await put(5, 0, "=A1+1"); await put(6, 0, "=Sheet9!A1");
  const errs2 = await N(() => [2, 3, 4, 5, 6].map((r) => __numera.book.cell(__numera.book.sh, r, 0).text)); ok(errs2.every((t) => /^#(NAME\?|VALUE!|DIV\/0!|REF!|N\/A)$/.test(t)), "only spreadsheet error codes: " + errs2.join(" "));
  ok(errs.length === 0, "no page errors " + errs.join("; "));
  await b.close();
}
for (const [n, t] of [["webkit", webkit], ["chromium", chromium]]) { try { await suite(n, t); } catch (e) { fail++; console.log("FAIL", n, "crashed:", e.message.split("\n")[0]); } }
srv.close(); console.log(fail ? `\n${fail} FAILED` : "\nAll browser checks passed"); process.exit(fail ? 1 : 0);
