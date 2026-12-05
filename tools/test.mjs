// Round-trip test: build with `npm run build` first. Loads the vendored libraries into Node and runs the real model and xlsx code.
import { readFileSync } from "node:fs"; import vm from "node:vm"; import { fileURLToPath, pathToFileURL } from "node:url"; import { join } from "node:path";
const root = fileURLToPath(new URL("..", import.meta.url));
globalThis.self = globalThis; globalThis.window = globalThis;
for (const f of ["hyperformula.min.js", "exceljs.min.js", "fflate.min.js"]) vm.runInThisContext(readFileSync(join(root, "public/vendor", f), "utf8"), { filename: f });
const { Book } = await import(pathToFileURL(join(root, "site/js/model.js")).href);
const { importInto, exportXlsx } = await import(pathToFileURL(join(root, "site/js/xlsx.js")).href);
const { formatValue } = await import(pathToFileURL(join(root, "site/js/numfmt.js")).href);
const { parseDateInput } = await import(pathToFileURL(join(root, "site/js/dates.js")).href);
const M = await import(pathToFileURL(join(root, "site/js/model.js")).href);
const { plan, bands, PAPER, MARGINS } = await import(pathToFileURL(join(root, "site/js/print.js")).href);
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL", m); } else console.log("ok  ", m); };

// number formats
const F = (v, f) => formatValue(v, f).text;
ok(F(1234.5, "#,##0.00") === "1,234.50", "#,##0.00");
ok(F(36000, "[$₱-3409] #,##0") === "₱ 36,000", "peso");
ok(F(0.125, "0.0%") === "12.5%", "percent");
ok(F(-5, "#,##0;(#,##0)") === "(5)", "negative section");
ok(F(46000, "yyyy-mm-dd") === "2025-12-09", "date " + F(46000, "yyyy-mm-dd"));
ok(F(0.5729166667, "hh:mm AM/PM") === "01:45 PM", "time " + F(0.5729166667, "hh:mm AM/PM"));
ok(F(1234, "0.00E+00") === "1.23E+03", "scientific " + F(1234, "0.00E+00"));
ok(F(0.1 + 0.2, "General") === "0.3", "general float noise");

// build a workbook, export, import, compare
const b = new Book(); const s = b.sh;
b.setRaw(s, 0, 0, "Item"); b.setRaw(s, 0, 1, "Qty"); b.setRaw(s, 1, 0, "Rent"); b.setRaw(s, 1, 1, "12000");
b.setRaw(s, 2, 1, "=SUM(B2:B2)*2"); b.setRaw(s, 3, 0, "'00123"); b.setRaw(s, 4, 0, "2026-12-04");
b.patch(s, { r1: 1, c1: 1, r2: 2, c2: 1 }, { fmt: "[$₱-3409] #,##0", b: true, fill: "#E7E5FF", color: "#5546FF", h: "right" });
b.merge(s, { r1: 6, c1: 0, r2: 6, c2: 2 }); s.colW[0] = 150; s.freezeR = 1;
b.addSheet(); b.setRaw(b.sh, 0, 0, "=Sheet1!B3");
const bytes = await exportXlsx(b);
ok(bytes.length > 1000 && bytes[0] === 0x50, "xlsx bytes (" + bytes.length + ")");
const b2 = new Book(); await importInto(b2, bytes.buffer, "t.xlsx");
const t = b2.sheets[0];
ok(b2.sheets.length === 2, "two sheets");
ok(b2.value(t.id, 2, 1) === 24000, "formula value " + b2.value(t.id, 2, 1));
ok(b2.hf.getCellFormula({ sheet: t.id, row: 2, col: 1 }) === "=SUM(B2:B2)*2", "formula kept");
const st = b2.style(t, 1, 1);
ok(st?.b && st.fill === "#E7E5FF" && st.color === "#5546FF" && st.h === "right", "style kept " + JSON.stringify(st));
ok(st?.fmt === "[$₱-3409] #,##0", "numFmt kept " + st?.fmt);
ok(b2.cell(t, 1, 1).text === "₱ 12,000", "display " + b2.cell(t, 1, 1).text);
ok(t.merges.length === 1 && t.merges[0].c2 === 2, "merge kept");
ok(t.freezeR === 1, "freeze kept");
ok(Math.abs((t.colW[0] ?? 0) - 150) <= 2, "col width " + t.colW[0]);
ok(b2.value(t.id, 3, 0) === "00123", "text number kept: " + b2.value(t.id, 3, 0));
ok(typeof b2.value(t.id, 4, 0) === "number" && b2.cell(t, 4, 0).text === "2026-12-04", "date kept: " + b2.cell(t, 4, 0).text);
ok(b2.value(b2.sheets[1].id, 0, 0) === 24000, "cross-sheet ref");
// undo snapshot
const snap = b2.snapshot(); const b3 = new Book(); b3.restore(snap);
ok(b3.value(b3.sheets[0].id, 2, 1) === 24000 && b3.sheets[0].styles.size === b2.sheets[0].styles.size, "snapshot restore");

// ---- item 8: typed dates become real dates (all of these are 5 Dec 2026)
const D26 = Math.round((Date.UTC(2026, 11, 5) - Date.UTC(1899, 11, 30)) / 86400000), today = new Date(2026, 11, 5);
for (const t of ["5dec26", "5DEC26", "5 dec 26", "Dec 5 26", "Dec 5, 2026", "5-Dec-26", "5-Dec-2026", "5 December 2026", "2026-12-05", "2026/12/5", "5/12/26", "5/12/2026", "5.12.26", "Dec 5"]) {
  const d = parseDateInput(t, "dmy", today); ok(d && d.serial === D26, "date '" + t + "' -> " + (d ? d.serial + " " + d.fmt : "null"));
}
ok(parseDateInput("11dec26", "dmy", today)?.serial === D26 + 6, "11dec26");
ok(parseDateInput("5/12/26", "mdy")?.serial === Math.round((Date.UTC(2026, 4, 12) - Date.UTC(1899, 11, 30)) / 86400000), "5/12/26 follows the device order (month first = 12 May)");
ok(parseDateInput("25/12/26", "mdy")?.fmt === "d/m/yyyy", "25/12/26 can only be day first");
ok(parseDateInput("13/12/26", "mdy")?.serial === parseDateInput("13/12/26", "dmy")?.serial, "unambiguous slash date ignores the order");
for (const t of ["", "hello", "12", "1/2", "32/1/26", "31/2/26", "'5dec26", "=5dec26", "5 dex 26", "march", "3.5", "1,000", "abc 5 def", "2026-13-01"]) ok(parseDateInput(t, "dmy", today) === null, "not a date: '" + t + "'");
ok(parseDateInput("1/1/29", "dmy")?.serial === Math.round((Date.UTC(2029, 0, 1) - Date.UTC(1899, 11, 30)) / 86400000) && parseDateInput("1/1/30", "dmy")?.serial === Math.round((Date.UTC(1930, 0, 1) - Date.UTC(1899, 11, 30)) / 86400000), "two-digit years: 29 is 2029, 30 is 1930");
{ // typed into a cell: a real number, a date format, shown like Excel, right aligned (num)
  const bk = new Book(); bk.dateOrder = "dmy"; const sh = bk.sh;
  for (const [i, t] of ["5dec26", "11dec26", "Dec 5 26", "5-Dec-26", "5/12/26", "2026-12-05"].entries()) bk.setRaw(sh, i, 0, t);
  ok([0, 4, 2, 3].every((r) => bk.value(sh.id, r, 0) === (r === 0 || r === 2 || r === 3 || r === 4 ? D26 : 0)), "typed dates are numbers: " + [0, 1, 2, 3, 4, 5].map((r) => bk.value(sh.id, r, 0)).join(","));
  ok(bk.cell(sh, 0, 0).text === "5-Dec-26" && bk.cell(sh, 0, 0).num, "5dec26 shows 5-Dec-26 and is a number: " + bk.cell(sh, 0, 0).text);
  ok(bk.cell(sh, 1, 0).text === "11-Dec-26", "11dec26 shows " + bk.cell(sh, 1, 0).text);
  ok(bk.cell(sh, 4, 0).text === "5/12/2026" && bk.cell(sh, 5, 0).text === "2026-12-05", "slash and ISO keep their style: " + bk.cell(sh, 4, 0).text + " " + bk.cell(sh, 5, 0).text);
  ok(bk.raw(sh.id, 0, 0) === "5-Dec-26", "editing a date shows it as typed: " + bk.raw(sh.id, 0, 0));
  bk.setRaw(sh, 6, 0, "'5dec26"); ok(typeof bk.value(sh.id, 6, 0) === "string", "apostrophe keeps it text");
  bk.patch(sh, { r1: 7, c1: 0, r2: 7, c2: 0 }, { fmt: "@" }); bk.setRaw(sh, 7, 0, "5dec26"); ok(bk.value(sh.id, 7, 0) === "5dec26", "a Text-formatted cell keeps the text");
}

// ---- item 12: AutoFilter
{
  const bk = new Book(); const sh = bk.sh;
  const rows = [["Date", "Number", "Name", "Remarks"], ["5dec26", 10, "Ann", "ok"], ["6dec26", 25, "Bob", ""], ["7dec26", 5, "Ann", "late"], ["8dec26", 40, "Cy", "ok"], ["9dec26", 25, "bob", "ok"]];
  rows.forEach((row, r) => row.forEach((v, c) => bk.setRaw(sh, r, c, String(v))));
  sh.af = { r1: 0, c1: 0, r2: 5, c2: 3, cols: {} };
  const hid = () => [...sh.hidden].sort().join(",");
  sh.af.cols[2] = { vals: ["Ann"] }; M.afApply(bk, sh); ok(hid() === "2,4,5", "value filter hides other rows: " + hid());
  sh.af.cols[1] = { cond: { op: "gt", a: "5" } }; M.afApply(bk, sh); ok(hid() === "2,3,4,5", "two columns filter together (AND): " + hid());
  ok(M.afActive(sh), "filter is active");
  delete sh.af.cols[2]; M.afApply(bk, sh); ok(hid() === "3", "clearing one column keeps the other: " + hid());
  sh.hidden.add(1); sh.af.cols[1] = { cond: { op: "between", a: "10", b: "30" } }; M.afApply(bk, sh); ok(sh.hidden.has(1) && sh.hidden.has(3) && sh.hidden.has(4) && !sh.hidden.has(2) && !sh.hidden.has(5), "between; a row hidden by hand stays hidden: " + hid());
  M.afClear(sh); ok(hid() === "1" && sh.af === null, "turning the filter off shows filtered rows but not hand-hidden ones: " + hid());
  sh.af = { r1: 0, c1: 0, r2: 5, c2: 3, cols: { 2: { cond: { op: "begins", a: "a" } } } }; sh.hidden.clear(); M.afApply(bk, sh); ok(hid() === "2,4,5", "text begins with (any case): " + hid());
  sh.af.cols = { 2: { cond: { op: "contains", a: "o" } } }; M.afApply(bk, sh); ok(hid() === "1,3,4", "text contains: " + hid());
  sh.af.cols = { 0: { cond: { op: "gt", a: "6dec26" } } }; M.afApply(bk, sh); ok(hid() === "1,2", "date filter: after 6 Dec 2026: " + hid());
  sh.af.cols = { 3: { vals: [""] } }; M.afApply(bk, sh); ok(hid() === "1,3,4,5", "blanks filter: " + hid());
  sh.af.cols = {}; M.afApply(bk, sh);
  // sorting moves whole rows and the filter follows
  M.sortRange(bk, sh, { r1: 0, c1: 0, r2: 5, c2: 3 }, 1, false, true);
  ok(bk.value(sh.id, 1, 1) === 40 && bk.value(sh.id, 1, 2) === "Cy" && bk.value(sh.id, 5, 1) === 5 && bk.value(sh.id, 5, 2) === "Ann", "sort Z to A moves whole rows");
  ok(M.colKind(bk, sh, 0, 1, 5) === "date" && M.colKind(bk, sh, 1, 1, 5) === "number" && M.colKind(bk, sh, 2, 1, 5) === "text", "column kinds");
  // the filter range follows row inserts and deletes
  sh.af = { r1: 0, c1: 0, r2: 5, c2: 3, cols: { 1: { vals: ["5"] } } }; M.insertRows(bk, sh, 2, 2); ok(sh.af.r2 === 7 && sh.af.r1 === 0, "insert rows inside the range extends it");
  M.deleteRows(bk, sh, 0, 1); ok(sh.af === null || sh.af.r1 === 0, "delete header row: " + JSON.stringify(sh.af?.r1));
}
// ---- item 13: printing (pagination)
{
  const A4 = PAPER.A4, m = MARGINS.normal, W = A4[0] - m.l - m.r, H = A4[1] - m.t - m.b;
  const colW = Array(4).fill(96), rowH = Array(100).fill(26);
  const p = plan(colW, rowH, W, H, true);
  ok(p.scale === 1 && p.cols.length === 1, "4 columns fit one page wide");
  const per = Math.floor(H / 26); ok(p.rows.length === Math.ceil(100 / per) && p.rows[0][1] === per - 1 && p.rows[1][0] === per, "100 rows break into " + p.rows.length + " pages of " + per + " rows");
  ok(p.pages.length === p.rows.length, "one page per row band: " + p.pages.length);
  ok(p.rows.every(([a, b], i) => a === (i ? p.rows[i - 1][1] + 1 : 0) && b >= a), "no row is split or lost");
  const wide = plan(Array(30).fill(96), rowH.slice(0, 10), W, H, true); ok(wide.scale < 0.3 && wide.cols.length === 1, "fit to 1 page wide scales a wide sheet: " + wide.scale.toFixed(2));
  const wide2 = plan(Array(30).fill(96), rowH.slice(0, 10), W, H, false); ok(wide2.scale === 1 && wide2.cols.length > 1, "without fit it breaks across pages: " + wide2.cols.length + " pages wide");
  ok(wide2.pages[1].row === 1 || wide2.pages[1].col === 1, "pages go down first, then across");
  const rep = plan(colW, rowH, W, H, true, 1); ok(rep.rows[1][0] === rep.rows[0][1] + 1 && rep.rows[1][1] - rep.rows[1][0] + 1 === per - 1, "repeat header leaves room on later pages: " + (rep.rows[1][1] - rep.rows[1][0] + 1) + " rows");
  ok(bands([500], 100).length === 1, "an item taller than a page gets its own page"); ok(bands([], 100).length === 0, "empty");
  const L = plan(colW, rowH, A4[1] - m.l - m.r, A4[0] - m.t - m.b, true); ok(L.rows.length > p.rows.length, "landscape has more pages for a tall sheet");
}
// ---- borders, tab colour, vertical alignment, link, autofilter survive .xlsx
{
  const bk = new Book(); const sh = bk.sh; ["a", "b", "c"].forEach((v, c) => bk.setRaw(sh, 0, c, v)); bk.setRaw(sh, 1, 0, "x");
  M.applyBorders(sh, { r1: 0, c1: 0, r2: 1, c2: 2 }, "all", "dashed", "#C23B3B"); M.applyBorders(sh, { r1: 0, c1: 0, r2: 1, c2: 2 }, "thickOutside");
  bk.patch(sh, { r1: 1, c1: 0, r2: 1, c2: 0 }, { v: "top", lk: "https://example.com" }); bk.patch(sh, { r1: 0, c1: 1, r2: 0, c2: 1 }, { v: "middle" }); bk.patch(sh, { r1: 0, c1: 2, r2: 0, c2: 2 }, { v: "bottom" });
  sh.tabColor = "#2F6FDE"; sh.af = { r1: 0, c1: 0, r2: 1, c2: 2, cols: {} };
  const bytes = await exportXlsx(bk); const b2 = new Book(); await importInto(b2, bytes.buffer, "t.xlsx"); const t = b2.sheets[0];
  ok(t.styles.get("0,0")?.bd?.t?.s === "thick" && t.styles.get("0,0")?.bd?.l?.s === "thick", "thick outside border kept");
  ok(t.styles.get("0,1")?.bd?.b?.s === "dashed" && t.styles.get("0,1")?.bd?.b?.c === "#C23B3B", "dashed red inside border kept: " + JSON.stringify(t.styles.get("0,1")?.bd?.b));
  ok(t.styles.get("1,0")?.v === "top" && t.styles.get("0,1")?.v === "middle" && t.styles.get("0,2")?.v === "bottom", "vertical alignment kept: " + ["1,0", "0,1", "0,2"].map((k) => t.styles.get(k)?.v));
  ok(t.styles.get("1,0")?.lk === "https://example.com" && b2.cell(t, 1, 0).text === "x", "hyperlink kept");
  ok(t.tabColor === "#2F6FDE", "tab colour kept: " + t.tabColor);
  ok(t.af && t.af.r1 === 0 && t.af.c2 === 2 && t.af.r2 === 1, "autoFilter kept: " + JSON.stringify(t.af));
  const snap = bk.snapshot(); const b3 = new Book(); b3.restore(snap); ok(b3.sheets[0].tabColor === "#2F6FDE" && b3.sheets[0].af?.r2 === 1 && b3.sheets[0].styles.get("0,1")?.bd?.b?.s === "dashed", "snapshot keeps tab colour, filter, borders");
  const old = JSON.parse(bk.snapshot()); old.sheets[0].styles = [["0,0", { bt: true, bl: true }]]; const b4 = new Book(); b4.restore(JSON.stringify(old)); ok(b4.sheets[0].styles.get("0,0")?.bd?.t?.s === "thin", "old autosave (bt/bl flags) upgrades to the new border model");
}

// ---- charts: every type, saved to .xlsx and read back
{
  const { newChart, chartData, drawChart, CHART_TYPES } = await import(pathToFileURL(join(root, "site/js/charts.js")).href);
  const { chartXml, readCharts } = await import(pathToFileURL(join(root, "site/js/chartxml.js")).href);
  const { execFileSync } = await import("node:child_process"); const { writeFileSync, mkdirSync, rmSync } = await import("node:fs"); const os = await import("node:os");
  const tmp = join(os.tmpdir(), "numera-chart-test"); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  const bk = new Book(); const sh = bk.sh;
  [["Date", "Number", "Name"], ["2026-01-05", 12, "Rent"], ["2026-02-05", 18.5, "Power"], ["2026-03-05", 9, "Water"], ["2026-04-05", 25, "Food"], ["2026-05-05", 14, "Fuel"]].forEach((row, r) => row.forEach((v, c) => bk.setRaw(sh, r, c, String(v))));
  bk.setRaw(sh, 0, 3, "Second"); [3, 8, 6, 11, 5].forEach((v, i) => bk.setRaw(sh, i + 1, 3, String(v)));
  const g = { r1: 0, c1: 0, r2: 5, c2: 3 };
  const d0 = chartData(bk, sh, newChart(bk, sh, g, "column", { x: 0, y: 0, w: 800, h: 600 }));
  ok(d0.series.length === 2 && d0.series[0].name === "Number" && d0.cats[0] === "2026-01-05" && d0.series[1].vals[2] === 6, "chart data: Date as labels, Number and Second as series, Name skipped");
  const types = CHART_TYPES.map((t) => t.type);
  ok(types.length === 14, "14 chart types: " + types.join(","));
  types.forEach((t, i) => { const ch = newChart(bk, sh, g, t, { x: 0, y: 0, w: 800, h: 600 }); ch.title = "T " + t; ch.xTitle = "X & <axis>"; ch.yTitle = "Y"; ch.labels = i % 2 === 0; ch.legend = ["bottom", "right", "top", "left"][i % 4]; ch.x = 30 + i * 10; ch.y = 40 + i * 20; ch.colors = i === 3 ? ["#112233"] : []; sh.charts.push(ch); });
  const bytes = await exportXlsx(bk);
  const { unzipSync } = globalThis.fflate; const files = unzipSync(bytes);
  ok(Object.keys(files).filter((f) => /^xl\/charts\/chart\d+\.xml$/.test(f)).length === 14 && files["xl/drawings/drawing1.xml"] && files["xl/drawings/_rels/drawing1.xml.rels"], "xlsx has 14 chart parts and a drawing");
  ok(/drawing\+xml/.test(Buffer.from(files["[Content_Types].xml"]).toString()) && /drawingml\.chart\+xml/.test(Buffer.from(files["[Content_Types].xml"]).toString()), "content types list drawing and charts");
  let bad = 0; for (const [f, data] of Object.entries(files)) if (/\.(xml|rels)$/.test(f)) { const p = join(tmp, f.replace(/[\/\[\]]/g, "_")); writeFileSync(p, data); try { execFileSync("xmllint", ["--noout", p], { stdio: "pipe" }); } catch (e) { bad++; console.log("xml error in", f, String(e.stderr).slice(0, 200)); } }
  ok(bad === 0, "every XML part is well formed (xmllint)");
  writeFileSync(join(tmp, "charts.xlsx"), bytes);
  const b2 = new Book(); const res = await importInto(b2, bytes.buffer, "c.xlsx"); const got = b2.sheets[0].charts;
  ok(got.length === 14 && res.skippedCharts === 0, "14 charts read back: " + got.length);
  types.forEach((t, i) => { const a = sh.charts[i], c = got[i]; if (!c) return;
    ok(c.type === t && c.title === a.title && (t === "pie" || t === "donut" || (c.xTitle === a.xTitle && c.yTitle === a.yTitle)) && c.legend === a.legend && c.labels === a.labels, `round trip ${t}: type, title, axis titles, legend, labels` + (c.type !== t ? " got " + c.type : ""));
    ok(Math.abs(c.x - a.x) <= 1 && Math.abs(c.y - a.y) <= 1 && Math.abs(c.w - a.w) <= 1 && Math.abs(c.h - a.h) <= 1, `round trip ${t}: position and size ` + [c.x, c.y, c.w, c.h] + " vs " + [a.x, a.y, a.w, a.h]);
    ok(c.ref.r1 === 0 && c.ref.r2 === 5 && c.ref.c1 === 0 && c.ref.c2 === (t === "pie" || t === "donut" ? 1 : 3) && c.header && !c.byRows, `round trip ${t}: data range ` + JSON.stringify(c.ref));
  });
  ok(got[3].colors[0] === "#112233", "custom colour kept");
  const d1 = chartData(b2, b2.sheets[0], got[0]); ok(d1.series.length === 2 && d1.series[1].name === "Second", "read-back chart plots the same series");
  ok(b2.cell(b2.sheets[0], 2, 1).text === "18.5", "cells intact beside charts");
  // series in rows, chart on another sheet, row insert moves the range, snapshot, duplicate sheet
  const bk3 = new Book(); const s1 = bk3.sh; bk3.addSheet(); const s2 = bk3.sheets[1]; bk3.active = 0;
  [["", "Q1", "Q2", "Q3"], ["North", 4, 6, 8], ["South", 3, 5, 9]].forEach((row, r) => row.forEach((v, c) => v !== "" && bk3.setRaw(s1, r, c, String(v))));
  const cr = newChart(bk3, s1, { r1: 0, c1: 0, r2: 2, c2: 3 }, "line", { x: 0, y: 0, w: 800, h: 600 }); ok(cr.byRows && cr.header, "wide range defaults to series in rows with a header");
  const dr = chartData(bk3, s1, cr); ok(dr.series.length === 2 && dr.series[0].name === "North" && dr.cats.join() === "Q1,Q2,Q3", "series in rows: names and labels " + dr.cats);
  cr.dataSheet = s1.name; s2.charts.push(cr); s1.charts = [];
  const by3 = await exportXlsx(bk3), b5 = new Book(); await importInto(b5, by3.buffer, "d.xlsx");
  const c5 = b5.sheets[1].charts[0]; ok(c5 && c5.dataSheet === "Sheet1" && c5.byRows && c5.header && c5.type === "line", "chart on another sheet: data sheet and rows kept " + JSON.stringify(c5 && [c5.dataSheet, c5.byRows, c5.header]));
  M.insertRows(bk3, s1, 0, 2); const own = newChart(bk3, s1, { r1: 2, c1: 0, r2: 4, c2: 3 }, "column", { x: 0, y: 0, w: 800, h: 600 }); s1.charts.push(own); M.insertRows(bk3, s1, 0, 3); ok(own.ref.r1 === 5 && own.ref.r2 === 7, "inserting rows moves the chart data range");
  const bs = new Book(); bs.restore(bk3.snapshot()); ok(bs.sheets[0].charts.length === 1 && bs.sheets[1].charts.length === 1, "snapshot (undo and autosave) keeps charts");
  bk3.duplicateSheet(0); ok(bk3.sheets[1].charts.length === 1 && bk3.sheets[1].charts[0].id !== own.id, "duplicating a sheet copies charts with new ids");
  // drawing runs on a stub canvas without error for every type
  const calls = []; const ctx = new Proxy({}, { get: (t, k) => (k === "measureText" ? () => ({ width: 30 }) : typeof k === "string" ? (...a) => { calls.push(k); } : undefined), set: () => true });
  let drew = 0; for (const c of sh.charts) { try { drawChart(ctx, c.w, c.h, c, chartData(bk, sh, c), { bg: "#fff", text: "#000", muted: "#666", grid: "#eee", axis: "#ccc" }); drew++; } catch (e) { console.log("draw error", c.type, e.message); } }
  ok(drew === 14, "renderer draws all 14 types without error");
  console.log("saved sample:", join(tmp, "charts.xlsx"));
}
console.log(fail ? `\n${fail} FAILED` : "\nAll passed"); process.exit(fail ? 1 : 0);
