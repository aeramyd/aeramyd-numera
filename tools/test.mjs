// Round-trip test: build with `npm run build` first. Loads the vendored libraries into Node and runs the real model and xlsx code.
import { readFileSync } from "node:fs"; import vm from "node:vm"; import { fileURLToPath, pathToFileURL } from "node:url"; import { join } from "node:path";
const root = fileURLToPath(new URL("..", import.meta.url));
globalThis.self = globalThis; globalThis.window = globalThis;
for (const f of ["hyperformula.min.js", "exceljs.min.js"]) vm.runInThisContext(readFileSync(join(root, "public/vendor", f), "utf8"), { filename: f });
const { Book } = await import(pathToFileURL(join(root, "site/js/model.js")).href);
const { importInto, exportXlsx } = await import(pathToFileURL(join(root, "site/js/xlsx.js")).href);
const { formatValue } = await import(pathToFileURL(join(root, "site/js/numfmt.js")).href);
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
console.log(fail ? `\n${fail} FAILED` : "\nAll passed"); process.exit(fail ? 1 : 0);
