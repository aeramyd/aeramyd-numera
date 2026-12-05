import { APP_VERSION, GITHUB_URL, ABOUT_TAGLINE } from "./config.js";
import { initSupport, isSupporter, supporterTx, validAmount, renderPayPal, restorePurchase } from "./support.js";
import { Book, addrName, rngName, parseRange, region, insertRows, deleteRows, insertCols, deleteCols, sortRange, hasHeader, colName, applyBorders, afApply, afClear, afActive, colKind, FILTER_OPS, DEF_COL, DEF_ROW } from "./model.js";
import { Grid } from "./grid.js";
import { newChartId } from "./model.js";
import { CHART_TYPES, newChart, chartData } from "./charts.js";
import { ChartPanel } from "./chartpanel.js";
import { HW, HH } from "./chartview.js";
import { toAnchor } from "./chartxml.js";
import { FORMAT_PRESETS, formatValue } from "./numfmt.js";
import { ICON } from "./icons.js";
import { h, openMenu, closeMenus, dialog, askText, confirmDlg, toast, setMenuNav, menuIsOpen } from "./ui.js";
import { Assist } from "./assist.js";
import { SHORTCUTS, matches, fmt as fmtKey, keyOf, isApple } from "./keys.js";
import { importInto, exportXlsx } from "./xlsx.js";
import { buildPages, PAPER, MARGINS, DEFAULT_PRINT } from "./print.js";
import { kvGet, kvSet, pickOpen, saveBytes, XLSX_MIME, parseCSV, toCSV, canSaveInPlace } from "./store.js";
import { CATEGORIES, FUNCTIONS } from "./functions.js";
window.__icon = ICON;
const $ = (id) => document.getElementById(id);
const book = new Book();
let fileHandle = null;
let dirty = false, lastSavedFile = true;
const undoStack = [], redoStack = [];
const sheetSel = new Map();
let clip = null;
let editingNow = false;
const grid = new Grid($("grid"), book, {
    select: () => refreshUI(),
    chartSelect: () => { if (grid.selChart && !sideOpen()) {
        $("side").classList.add("open");
        if (!sideBuilt)
            buildSide();
        grid.resize();
    } refreshUI(); },
    chartChanged: (before) => pushUndo(before),
    chartOpen: () => { if (!sideOpen()) {
        $("side").classList.add("open");
        if (!sideBuilt)
            buildSide();
        grid.resize();
    } refreshUI(); },
    commit: (r, c, text) => mutate(() => book.setRaw(book.sh, r, c, text)),
    validate: (text) => book.formulaProblem(text),
    notify: (msg) => toast(msg, 4200),
    key: (e) => shortcut(e),
    clear: () => (grid.selChart ? chartDelete() : clearContents()),
    fill: (src, dst) => fillRange(src, dst),
    resized: () => { markDirty(); },
    editing: (on) => { editingNow = on; if (!on) {
        assist.reset();
        refreshUI();
    }
    else
        stats(); },
    textChanged: (el) => assist.update(el),
    commitAll: (text) => mutate(() => { eachCell(sel(), (r, c) => { if (!book.mergeAt(book.sh, r, c) || (book.mergeAt(book.sh, r, c).r1 === r && book.mergeAt(book.sh, r, c).c1 === c))
        book.setRaw(book.sh, r, c, text); }); }),
    editInput: (t) => { if (document.activeElement !== formulaEl)
        formulaEl.value = t; },
    filterMenu: (col, r) => openFilterPop(col, r),
    openLink: (url) => { if (/^(https?:|mailto:)/i.test(url))
        window.open(url, "_blank", "noopener");
    else
        toast("Only web and email links open."); },
    dblHeader: (kind, i) => mutate(() => { if (kind === "col") {
        book.sh.colW[i] = grid.fitCol(i);
    }
    else {
        book.sh.rowH[i] = grid.fitRow(i);
    } }, true),
});
const formulaEl = $("formula"), nameEl = $("namebox");
let fnHint = null;
const assist = new Assist();
grid.altInput = formulaEl;
assist.bind(grid.editor, grid.mirror, () => grid.editor.getBoundingClientRect());
assist.bind(formulaEl, $("fmirror"), () => formulaEl.getBoundingClientRect());
assist.onText = (el) => { if (el === formulaEl)
    grid.setEditorText(formulaEl.value);
else
    grid.refreshEditor(); };
assist.onRefs = (refs) => grid.setRefs(refs.filter((r) => r.g && (!r.sheet || r.sheet.toLowerCase() === book.sh.name.toLowerCase())).map((r) => ({ g: r.g, color: r.color })));
assist.onHint = (hnt) => { fnHint = hnt; stats(); };
function mutate(fn, relayout = false) {
    undoStack.push(book.snapshot());
    if (undoStack.length > 60)
        undoStack.shift();
    redoStack.length = 0;
    fn();
    markDirty();
    if (relayout)
        grid.relayout();
    else
        grid.draw();
    refreshUI();
}
function markDirty() { dirty = true; lastSavedFile = false; $("savestate").textContent = "Saving"; scheduleAutosave(); }
let asT = 0;
function scheduleAutosave() { clearTimeout(asT); asT = window.setTimeout(autosave, 700); }
async function autosave() {
    const ok = await kvSet("current", { snapshot: book.snapshot(), at: Date.now(), hasHandle: !!fileHandle });
    if (fileHandle)
        await kvSet("handle", fileHandle);
    $("savestate").textContent = ok ? (lastSavedFile ? savedLabel : "Saved on this device") : "Autosave unavailable";
    if (ok)
        dirty = false;
}
let savedLabel = "Saved on this device";
function undo() { const s = undoStack.pop(); if (!s)
    return; redoStack.push(book.snapshot()); applySnap(s); }
function redo() { const s = redoStack.pop(); if (!s)
    return; undoStack.push(book.snapshot()); applySnap(s); }
function applySnap(s) { book.restore(s); markDirty(); afterSheetChange(); }
function afterSheetChange() { grid.relayout(); const sel = sheetSel.get(book.sh.id); if (sel) {
    grid.ar = sel.ar;
    grid.ac = sel.ac;
    grid.fr = sel.fr;
    grid.fc = sel.fc;
}
else {
    grid.ar = grid.ac = grid.fr = grid.fc = 0;
} grid.scroller.scrollTo(0, 0); buildTabs(); refreshUI(); }
const sel = () => grid.sel;
const eachCell = (g, fn, cap = 200000) => { let n = 0; for (let r = g.r1; r <= g.r2; r++)
    for (let c = g.c1; c <= g.c2; c++) {
        if (++n > cap)
            return;
        fn(r, c);
    } };
function applyStyle(p, toggle) {
    const g = sel();
    let patch = p;
    if (toggle) {
        const cur = !!book.style(book.sh, grid.ar, grid.ac)?.[toggle];
        patch = { [toggle]: cur ? undefined : true };
    }
    mutate(() => book.patch(book.sh, g, patch));
    if ("wrap" in p || toggle === "wrap")
        mutate(() => { for (let r = g.r1; r <= Math.min(g.r2, g.r1 + 500); r++) {
            const hgt = grid.fitRow(r);
            if (hgt > DEF_ROW || book.sh.rowH[r])
                book.sh.rowH[r] = hgt;
        } }, true);
}
function clearContents() { const g = sel(); mutate(() => { eachCell(g, (r, c) => { if (!book.mergeAt(book.sh, r, c) || (book.mergeAt(book.sh, r, c).r1 === r && book.mergeAt(book.sh, r, c).c1 === c))
    book.hf.setCellContents({ sheet: book.sh.id, row: r, col: c }, null); }); }); }
function ensureRegion() { const g = sel(); if (g.r1 === g.r2 && g.c1 === g.c2)
    return region(book, book.sh, g.r1, g.c1); return g; }
function rangeTSV(g) {
    const rows = [];
    for (let r = g.r1; r <= g.r2; r++) {
        const cells = [];
        for (let c = g.c1; c <= g.c2; c++)
            cells.push(book.cell(book.sh, r, c).text.replace(/[\t\n\r]/g, " "));
        rows.push(cells.join("\t"));
    }
    return rows.join("\n");
}
function doCopy(cut, e) {
    if (grid.selChart) {
        chartCopy(cut, e);
        return;
    }
    chartClip = null;
    const g = sel();
    const tsv = rangeTSV(g);
    const styles = new Map();
    eachCell(g, (r, c) => { const s = book.style(book.sh, r, c); if (s)
        styles.set(r - g.r1 + "," + (c - g.c1), { ...s }); });
    const A = { sheet: book.sh.id, row: g.r1, col: g.c1 }, B = { sheet: book.sh.id, row: g.r2, col: g.c2 };
    try {
        cut ? book.hf.cut({ start: A, end: B }) : book.hf.copy({ start: A, end: B });
    }
    catch { }
    clip = { sheet: book.sh.id, g, cut, tsv, styles };
    grid.ants = { sheet: book.sh.id, g };
    grid.draw();
    if (e?.clipboardData) {
        e.clipboardData.setData("text/plain", tsv);
        e.preventDefault();
    }
    else
        navigator.clipboard?.writeText(tsv).catch(() => { });
}
function internalPaste(valuesOnly = false) {
    if (!clip)
        return false;
    const c = clip;
    const dst = { r: grid.sel.r1, c: grid.sel.c1 };
    const src = c.g;
    mutate(() => {
        if (valuesOnly) {
            for (let r = 0; r <= src.r2 - src.r1; r++)
                for (let k = 0; k <= src.c2 - src.c1; k++) {
                    const v = book.hf.getCellValue({ sheet: c.sheet, row: src.r1 + r, col: src.c1 + k });
                    book.hf.setCellContents({ sheet: book.sh.id, row: dst.r + r, col: dst.c + k }, typeof v === "object" && v ? null : v ?? null);
                }
        }
        else {
            try {
                book.hf.paste({ sheet: book.sh.id, row: dst.r, col: dst.c });
            }
            catch {
                return;
            }
            for (let r = 0; r <= src.r2 - src.r1; r++)
                for (let k = 0; k <= src.c2 - src.c1; k++) {
                    const key = dst.r + r + "," + (dst.c + k), s = c.styles.get(r + "," + k);
                    if (s)
                        book.sh.styles.set(key, { ...s });
                    else
                        book.sh.styles.delete(key);
                }
            if (c.cut) {
                const srcSh = book.sheets.find((s) => s.id === c.sheet);
                if (srcSh)
                    eachCell(src, (r, k) => { if (!(srcSh === book.sh && r >= dst.r && r < dst.r + (src.r2 - src.r1 + 1) && k >= dst.c && k < dst.c + (src.c2 - src.c1 + 1)))
                        srcSh.styles.delete(r + "," + k); });
                clip = null;
                grid.ants = null;
            }
        }
    });
    grid.selectRange({ r1: dst.r, c1: dst.c, r2: dst.r + (src.r2 - src.r1), c2: dst.c + (src.c2 - src.c1) });
    return true;
}
function externalPaste(text) {
    const rows = /\t/.test(text) || !/,/.test(text.split("\n")[0]) ? text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n").map((l) => l.split("\t")) : parseCSV(text);
    const r0 = grid.sel.r1, c0 = grid.sel.c1;
    mutate(() => rows.forEach((row, i) => row.forEach((v, j) => book.setRaw(book.sh, r0 + i, c0 + j, v))));
    grid.selectRange({ r1: r0, c1: c0, r2: r0 + rows.length - 1, c2: c0 + Math.max(...rows.map((r) => r.length)) - 1 });
}
function doPaste(text, valuesOnly = false) {
    if (chartClip && (text === null || text.startsWith(CHART_MARK))) {
        chartPaste();
        return;
    }
    if (text !== null && clip && text.replace(/\r/g, "") === clip.tsv) {
        internalPaste(valuesOnly);
        return;
    }
    if (text === null && clip) {
        internalPaste(valuesOnly);
        return;
    }
    if (text)
        externalPaste(text);
}
document.addEventListener("copy", (e) => { if (isGridTarget(e))
    doCopy(false, e); });
document.addEventListener("cut", (e) => { if (isGridTarget(e))
    doCopy(true, e); });
document.addEventListener("paste", (e) => { if (isGridTarget(e)) {
    e.preventDefault();
    doPaste(e.clipboardData?.getData("text/plain") ?? "");
} });
function isGridTarget(e) { const t = e.target; return !editingNow && !(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) && !document.querySelector(".scrim"); }
async function menuPaste(valuesOnly = false) {
    try {
        const t = await navigator.clipboard.readText();
        doPaste(t, valuesOnly);
    }
    catch {
        if (chartClip)
            chartPaste();
        else if (clip)
            internalPaste(valuesOnly);
        else
            toast("Use Ctrl+V or Cmd+V to paste.");
    }
}
function fillRange(src, dst, copyOnly = false) {
    const down = dst.r2 > src.r2, right = dst.c2 > src.c2;
    if (!down && !right)
        return;
    mutate(() => {
        const sh = book.sh, id = sh.id;
        const target = down ? { r1: src.r2 + 1, r2: dst.r2, c1: src.c1, c2: src.c2 } : { r1: src.r1, r2: src.r2, c1: src.c2 + 1, c2: dst.c2 };
        const len = down ? src.r2 - src.r1 + 1 : src.c2 - src.c1 + 1;
        const lines = down ? src.c2 - src.c1 + 1 : src.r2 - src.r1 + 1;
        for (let ln = 0; ln < lines; ln++) {
            const cellAt = (i) => (down ? { r: src.r1 + i, c: src.c1 + ln } : { r: src.r1 + ln, c: src.c1 + i });
            const nums = [];
            let allNum = !copyOnly && len >= 2;
            for (let i = 0; i < len; i++) {
                const p = cellAt(i);
                const v = book.value(id, p.r, p.c);
                if (typeof v === "number" && !book.isFormula(id, p.r, p.c))
                    nums.push(v);
                else
                    allNum = false;
            }
            const total = down ? target.r2 - target.r1 + 1 : target.c2 - target.c1 + 1;
            for (let k = 0; k < total; k++) {
                const to = down ? { r: target.r1 + k, c: src.c1 + ln } : { r: src.r1 + ln, c: target.c1 + k };
                const from = cellAt(k % len);
                if (allNum) {
                    const step = (nums[nums.length - 1] - nums[0]) / (nums.length - 1);
                    book.hf.setCellContents({ sheet: id, row: to.r, col: to.c }, nums[nums.length - 1] + step * (k + 1));
                }
                else if (!copyOnly && len === 1 && typeof book.value(id, from.r, from.c) === "string") {
                    const s = String(book.value(id, from.r, from.c));
                    const m = /^(.*?)(\d+)$/.exec(s);
                    if (m && !book.isFormula(id, from.r, from.c))
                        book.hf.setCellContents({ sheet: id, row: to.r, col: to.c }, m[1] + (parseInt(m[2], 10) + k + 1));
                    else
                        copyCell(from, to);
                }
                else
                    copyCell(from, to);
                const st = book.style(sh, from.r, from.c);
                const key = to.r + "," + to.c;
                if (st)
                    sh.styles.set(key, { ...st });
                else
                    sh.styles.delete(key);
            }
        }
    });
}
function copyCell(from, to) {
    const id = book.sh.id;
    try {
        book.hf.copy({ start: { sheet: id, row: from.r, col: from.c }, end: { sheet: id, row: from.r, col: from.c } });
        book.hf.paste({ sheet: id, row: to.r, col: to.c });
    }
    catch {
        book.hf.setCellContents({ sheet: id, row: to.r, col: to.c }, book.hf.getCellSerialized({ sheet: id, row: from.r, col: from.c }));
    }
}
function fillDir(dir) {
    const g = sel();
    if (dir === "down") {
        if (g.r1 === g.r2) {
            if (g.r1 === 0)
                return;
            fillRange({ ...g, r1: g.r1 - 1, r2: g.r1 - 1 }, { ...g, r1: g.r1 - 1 }, true);
        }
        else
            fillRange({ ...g, r2: g.r1 }, g, true);
    }
    else if (g.c1 === g.c2) {
        if (g.c1 === 0)
            return;
        fillRange({ ...g, c1: g.c1 - 1, c2: g.c1 - 1 }, { ...g, c1: g.c1 - 1 }, true);
    }
    else
        fillRange({ ...g, c2: g.c1 }, g, true);
}
const stepSheet = (d) => { const i = book.active + d; if (i >= 0 && i < book.sheets.length)
    switchSheet(i); };
const newSheet = () => { mutate(() => book.addSheet()); afterSheetChange(); };
const finishEdit = (fn) => () => { if (grid.editing && !grid.endEdit(true, 0, 0))
    return; fn(); };
function selectCols() { const g = sel(); grid.selectRange({ r1: 0, c1: g.c1, r2: grid.nRows - 1, c2: g.c2 }); }
function selectRows() { const g = sel(); grid.selectRange({ r1: g.r1, c1: 0, r2: g.r2, c2: grid.nCols - 1 }); }
function insDel(op) {
    const g = sel(), allCols = g.r1 === 0 && g.r2 >= Math.min(grid.nRows - 1, 199), allRows = g.c1 === 0 && g.c2 >= Math.min(grid.nCols - 1, 25);
    const go = (k) => structure(k, op === "ins" ? "before" : "delete");
    if (allCols)
        return go("cols");
    if (allRows)
        return go("rows");
    dialog({ title: op === "ins" ? "Insert" : "Delete", body: h("p", { style: { color: "var(--fg)" } }, (op === "ins" ? "Insert" : "Delete") + " entire rows or columns for the selection?"), buttons: [{ label: "Cancel" }, { label: "Columns", run: () => { go("cols"); } }, { label: "Rows", primary: true, run: () => { go("rows"); } }] });
}
function hideRows(on) { const g = sel(); mutate(() => { for (let r = g.r1; r <= g.r2; r++)
    on ? book.sh.hidden.add(r) : book.sh.hidden.delete(r); }, true); }
function hideCols(on) { const g = sel(); mutate(() => { for (let c = g.c1; c <= g.c2; c++) {
    if (on)
        book.sh.colW[c] = 0;
    else if (book.sh.colW[c] === 0)
        delete book.sh.colW[c];
} }, true); }
function toggleFormulas() { grid.showFormulas = !grid.showFormulas; grid.draw(); toast(grid.showFormulas ? "Showing formulas" : "Showing values"); }
function stampNow(time) { const d = new Date(), p2 = (n) => String(n).padStart(2, "0"); mutate(() => book.setRaw(book.sh, grid.ar, grid.ac, time ? `${p2(d.getHours())}:${p2(d.getMinutes())}` : `${p2(d.getMonth() + 1)}/${p2(d.getDate())}/${d.getFullYear()}`)); }
function pasteSpecial() {
    const go = (kind) => (close) => { close(); if (kind === "formats")
        pasteFormats();
    else
        menuPaste(kind === "values"); return false; };
    dialog({ title: "Paste special", body: h("p", { style: { color: "var(--fg)" } }, "Choose what to paste from the last copy."), buttons: [{ label: "Formats only", run: go("formats") }, { label: "Values only", run: go("values") }, { label: "All", primary: true, run: go("all") }] });
}
function pasteFormats() {
    if (!clip) {
        toast("Copy some cells first.");
        return;
    }
    const c = clip, dst = grid.sel, src = c.g;
    mutate(() => { for (let r = 0; r <= src.r2 - src.r1; r++)
        for (let k = 0; k <= src.c2 - src.c1; k++) {
            const key = dst.r1 + r + "," + (dst.c1 + k), st = c.styles.get(r + "," + k);
            if (st)
                book.sh.styles.set(key, { ...st });
            else
                book.sh.styles.delete(key);
        } });
}
const run = {
    goto: finishEdit(gotoDialog), undo: finishEdit(undo), redo: finishEdit(redo), props: () => toggleSide(), save: finishEdit(() => saveFile(false)), open: finishEdit(openFile), new: finishEdit(newFile),
    print: () => printDialog(), find: finishEdit(findDialog), replace: finishEdit(findDialog), "sheet-next": finishEdit(() => stepSheet(1)), "sheet-prev": finishEdit(() => stepSheet(-1)), "sheet-new": finishEdit(newSheet),
    link: () => linkDialog(), filter: () => toggleFilter(), copy: () => doCopy(false), cut: () => doCopy(true), paste: () => { menuPaste(false); }, palette: finishEdit(commandPalette), shortcuts: finishEdit(shortcutsDialog),
    "sel-col": selectCols, "sel-row": selectRows, "fill-down": () => fillDir("down"), "fill-right": () => fillDir("right"), "paste-special": pasteSpecial,
    bold: () => applyStyle({}, "b"), italic: () => applyStyle({}, "i"), underline: () => applyStyle({}, "u"), strike: () => applyStyle({}, "s"),
    "fmt-general": () => applyStyle({ fmt: undefined }), "fmt-time": () => applyStyle({ fmt: "h:mm AM/PM" }), "fmt-date": () => applyStyle({ fmt: "d-mmm-yy" }), "fmt-sci": () => applyStyle({ fmt: "0.00E+00" }),
    "fmt-number": () => applyStyle({ fmt: "#,##0.00" }), "fmt-currency": () => applyStyle({ fmt: "$#,##0.00" }), "fmt-percent": () => applyStyle({ fmt: "0%" }),
    autosum: autoSum, "show-formulas": toggleFormulas, ins: () => insDel("ins"), del: () => insDel("del"),
    "hide-row": () => hideRows(true), "hide-col": () => hideCols(true), "show-row": () => hideRows(false), "show-col": () => hideCols(false),
    today: () => stampNow(false), now: () => stampNow(true),
};
function dispatch(e, scopes) {
    for (const sc of SHORTCUTS) {
        if (!scopes.includes(sc.scope) || !run[sc.id])
            continue;
        if (sc.keys.some((k) => matches(e, k))) {
            e.preventDefault();
            e.stopPropagation();
            run[sc.id]();
            return true;
        }
    }
    return false;
}
function shortcut(e) { if (grid.selChart && chartKey(e))
    return true; return dispatch(e, ["global", "grid", "edit"]); }
document.addEventListener("keydown", (e) => {
    if (document.querySelector(".scrim") || e.isComposing)
        return;
    const t = e.target, inField = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;
    for (const sc of SHORTCUTS) {
        if (sc.scope !== "global" || !run[sc.id])
            continue;
        if (inField && (sc.id === "undo" || sc.id === "redo"))
            continue;
        if (sc.keys.some((k) => matches(e, k))) {
            e.preventDefault();
            e.stopPropagation();
            run[sc.id]();
            return;
        }
    }
}, true);
function baseName() { return book.name.replace(/\.(xlsx|csv)$/i, ""); }
async function exportBytes() { return exportXlsx(book); }
async function saveFile(asCopy) {
    if (grid.editing && !grid.endEdit(true, 0, 0))
        return;
    try {
        const bytes = await exportBytes();
        const name = baseName() + ".xlsx";
        book.name = name;
        $("docname").value = name;
        const res = await saveBytes(bytes, name, XLSX_MIME, fileHandle, asCopy);
        if (res.how === "cancel")
            return;
        if (res.handle) {
            fileHandle = res.handle;
            if (res.name) {
                book.name = res.name;
                $("docname").value = res.name;
            }
        }
        lastSavedFile = true;
        savedLabel = res.how === "handle" || res.how === "picker" ? "Saved to " + (res.name ?? name) : res.how === "share" ? "Copy saved to Files" : "Downloaded " + name;
        $("savestate").textContent = savedLabel;
        autosave();
        toast(res.how === "download" ? "Downloaded " + name : res.how === "share" ? "Saved a copy" : "Saved");
    }
    catch (err) {
        console.error(err);
        toast("Could not save: " + (err?.message ?? err));
    }
}
async function saveCSV() {
    const u = book.used(book.sh);
    const rows = [];
    for (let r = 0; r < u.rows; r++) {
        const row = [];
        for (let c = 0; c < u.cols; c++)
            row.push(book.cell(book.sh, r, c).text);
        rows.push(row);
    }
    const bytes = new TextEncoder().encode("﻿" + toCSV(rows));
    const res = await saveBytes(bytes, baseName() + ".csv", "text/csv", null, true);
    if (res.how !== "cancel")
        toast("Exported CSV");
}
async function openFile() {
    if (dirty && !lastSavedFile && !(await confirmDlg("Open another file", "Your current work is autosaved on this device, but it is not saved to a file. Open another file anyway?", "Open")))
        return;
    const f = await pickOpen();
    if (!f)
        return;
    await loadFile(f.file, f.handle);
}
async function loadFile(file, handle) {
    try {
        toast("Opening " + file.name);
        undoStack.length = 0;
        redoStack.length = 0;
        if (/\.csv$/i.test(file.name)) {
            const rows = parseCSV(await file.text());
            book.reset();
            rows.forEach((row, r) => row.forEach((v, c) => { if (v !== "")
                book.setRaw(book.sh, r, c, v); }));
            book.name = file.name.replace(/\.csv$/i, ".xlsx");
        }
        else {
            const r = await importInto(book, await file.arrayBuffer(), file.name);
            if (r.skippedCharts)
                setTimeout(() => toast(r.skippedCharts + (r.skippedCharts === 1 ? " chart in this file is a kind Numera cannot show, so it was left out." : " charts in this file are a kind Numera cannot show, so they were left out."), 6000), 1200);
        }
        fileHandle = handle;
        sheetSel.clear();
        $("docname").value = book.name;
        afterSheetChange();
        lastSavedFile = true;
        savedLabel = handle ? "Opened " + file.name : "Opened " + file.name + ". Saved on this device";
        $("savestate").textContent = savedLabel;
        autosave();
        if (!handle && canSaveInPlace === false)
            toast("Opened. Use File, Save a copy to save your changes.");
    }
    catch (err) {
        console.error(err);
        toast("Could not open this file: " + (err?.message ?? "unsupported"));
    }
}
async function newFile() {
    if (!lastSavedFile && dirty && !(await confirmDlg("New spreadsheet", "Start a new spreadsheet? Your current work stays autosaved until you make changes.", "New")))
        return;
    book.reset();
    book.name = "Untitled.xlsx";
    fileHandle = null;
    undoStack.length = 0;
    redoStack.length = 0;
    sheetSel.clear();
    $("docname").value = book.name;
    afterSheetChange();
    lastSavedFile = true;
    savedLabel = "Saved on this device";
    $("savestate").textContent = savedLabel;
    autosave();
}
$("docname").addEventListener("change", () => { let n = $("docname").value.trim() || "Untitled"; if (!/\.xlsx$/i.test(n))
    n = n.replace(/\.[a-z0-9]{1,4}$/i, "") + ".xlsx"; book.name = n; $("docname").value = n; fileHandle = null; markDirty(); });
$("docname").addEventListener("keydown", (e) => { if (e.key === "Enter")
    $("docname").blur(); });
function gotoDialog() {
    askText("Go to", "Cell or range, such as B2 or A1:C10", "", "Go").then((v) => { if (v)
        goTo(v); });
}
function goTo(text) {
    const t = text.trim();
    const sheetSplit = t.includes("!") ? t.split("!") : null;
    if (sheetSplit) {
        const i = book.sheets.findIndex((s) => s.name.toLowerCase() === sheetSplit[0].replace(/'/g, "").toLowerCase());
        if (i >= 0)
            switchSheet(i);
    }
    const g = parseRange(sheetSplit ? sheetSplit[1] : t);
    if (!g) {
        toast("That is not a cell address.");
        return false;
    }
    grid.selectRange(g);
    grid.ensureVisible(g.r1, g.c1);
    grid.scroller.focus();
    return true;
}
function findDialog() {
    const f = h("input", { type: "text", placeholder: "Find", spellcheck: "false" }), rep = h("input", { type: "text", placeholder: "Replace with", spellcheck: "false" });
    const cs = h("input", { type: "checkbox" }), whole = h("input", { type: "checkbox" }), info = h("p", {}, "");
    let pos = { r: grid.ar, c: grid.ac - 1 };
    const matches = (r, c) => {
        const raw = book.raw(book.sh.id, r, c);
        const shown = book.cell(book.sh, r, c).text;
        if (!f.value)
            return false;
        const a = cs.checked ? f.value : f.value.toLowerCase();
        const t = (s) => (cs.checked ? s : s.toLowerCase());
        return whole.checked ? t(shown) === a || t(raw) === a : t(shown).includes(a) || t(raw).includes(a);
    };
    const next = () => {
        const u = book.used(book.sh);
        const total = u.rows * u.cols;
        if (!total)
            return false;
        let r = pos.r, c = pos.c;
        for (let i = 0; i < total; i++) {
            c++;
            if (c >= u.cols) {
                c = 0;
                r++;
            }
            if (r >= u.rows)
                r = 0;
            if (matches(r, c)) {
                pos = { r, c };
                grid.select(r, c);
                return true;
            }
        }
        return false;
    };
    const doNext = () => { info.textContent = next() ? "" : "Not found."; };
    const replaceOne = () => { if (matches(grid.ar, grid.ac)) {
        const cur = book.raw(book.sh.id, grid.ar, grid.ac);
        const re = new RegExp(f.value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), cs.checked ? "g" : "gi");
        mutate(() => book.setRaw(book.sh, grid.ar, grid.ac, whole.checked ? rep.value : cur.replace(re, () => rep.value)));
    } doNext(); };
    const replaceAll = () => {
        const u = book.used(book.sh);
        let n = 0;
        const re = new RegExp(f.value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), cs.checked ? "g" : "gi");
        mutate(() => { for (let r = 0; r < u.rows; r++)
            for (let c = 0; c < u.cols; c++)
                if (matches(r, c)) {
                    const cur = book.raw(book.sh.id, r, c);
                    book.setRaw(book.sh, r, c, whole.checked ? rep.value : cur.replace(re, () => rep.value));
                    n++;
                } });
        info.textContent = n + " replaced.";
    };
    dialog({ title: "Find and replace", body: h("div", {}, h("label", {}, "Find"), f, h("label", {}, "Replace with"), rep, h("label", { class: "chk" }, cs, "Match case"), h("label", { class: "chk" }, whole, "Match entire cell"), info),
        buttons: [{ label: "Replace all", run: (c) => { replaceAll(); return false; } }, { label: "Replace", run: () => { replaceOne(); return false; } }, { label: "Find next", primary: true, run: () => { doNext(); return false; } }, { label: "Close" }] });
    f.addEventListener("keydown", (e) => { if (e.key === "Enter")
        doNext(); });
}
function sizeDialog(kind) {
    const g = sel();
    const cur = kind === "col" ? book.sh.colW[g.c1] ?? DEF_COL : book.sh.rowH[g.r1] ?? DEF_ROW;
    askText(kind === "col" ? "Column width" : "Row height", "Size in pixels", String(Math.round(cur)), "Apply").then((v) => {
        const n = parseInt(v ?? "", 10);
        if (!n || n < 4 || n > 800)
            return;
        mutate(() => { if (kind === "col")
            for (let c = g.c1; c <= g.c2; c++)
                book.sh.colW[c] = n;
        else
            for (let r = g.r1; r <= g.r2; r++) {
                book.sh.rowH[r] = n;
                book.sh.hidden.delete(r);
            } }, true);
    });
}
function customFormatDialog() {
    const st = book.style(book.sh, grid.ar, grid.ac);
    const inp = h("input", { type: "text", value: st?.fmt ?? "General", spellcheck: "false" });
    const prev = h("p", {});
    const upd = () => { const v = book.value(book.sh.id, grid.ar, grid.ac); try {
        prev.textContent = "Preview: " + (v === null || v === undefined || typeof v === "object" ? "(empty)" : formatValue(v, inp.value).text);
    }
    catch {
        prev.textContent = "Preview unavailable";
    } };
    inp.addEventListener("input", upd);
    upd();
    dialog({ title: "Custom number format", body: h("div", {}, h("label", {}, "Format code"), inp, prev, h("p", {}, "Examples: #,##0.00   0.0%   yyyy-mm-dd   [$₱-3409] #,##0   0.00E+00")),
        buttons: [{ label: "Cancel" }, { label: "Apply", primary: true, run: () => { applyStyle({ fmt: inp.value === "General" ? undefined : inp.value }); } }] });
}
function toggleFilter() {
    const sh = book.sh;
    if (sh.af) {
        mutate(() => afClear(sh), true);
        toast("Filter off");
        return;
    }
    let g = sel();
    if (g.r1 === g.r2 && g.c1 === g.c2)
        g = region(book, sh, g.r1, g.c1);
    if (g.r1 === g.r2 && g.c1 === g.c2 && (book.value(sh.id, g.r1, g.c1) ?? "") === "") {
        toast("Select a cell in your table first.");
        return;
    }
    if (g.r2 === g.r1) {
        toast("The table needs a header row and at least one row of data.");
        return;
    }
    mutate(() => { sh.af = { r1: g.r1, c1: g.c1, r2: g.r2, c2: g.c2, cols: {} }; }, true);
}
function clearFilters() { mutate(() => { const af = book.sh.af; if (af)
    af.cols = {}; afApply(book, book.sh); }, true); }
function reapplyFilter() { mutate(() => afApply(book, book.sh), true); }
let closePop = null;
function openFilterPop(col, anchor) {
    closePop?.();
    closeMenus();
    const sh = book.sh, af = sh.af;
    if (!af)
        return;
    const r1 = af.r1 + 1, r2 = af.r2, kind = colKind(book, sh, col, r1, r2), title = book.cell(sh, af.r1, col).text || "column " + colName(col);
    const counts = new Map();
    for (let r = r1; r <= r2; r++) {
        const t = book.cell(sh, r, col).text, e = counts.get(t);
        if (e)
            e.n++;
        else
            counts.set(t, { n: 1, v: book.value(sh.id, r, col) });
    }
    const keyOf2 = (v) => (v === null || v === undefined || v === "" ? [3, 0] : typeof v === "number" ? [0, v] : [1, String(v).toLowerCase()]);
    const items = [...counts.entries()].sort((a, b) => { const x = keyOf2(a[1].v), y = keyOf2(b[1].v); return x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0); }).map(([t, e]) => ({ t, n: e.n }));
    const cf = af.cols[col];
    const on = new Set(cf?.vals ?? items.map((i) => i.t));
    const pop = h("div", { class: "afpop", role: "dialog", "aria-label": "Filter " + title });
    const sortBtn = (label, asc) => h("button", { type: "button", class: "afrow", onclick: () => { close(); mutate(() => { sortRange(book, sh, { r1: af.r1, c1: af.c1, r2: af.r2, c2: af.c2 }, col, asc, true); afApply(book, sh); }, true); } }, label);
    const search = h("input", { type: "text", placeholder: "Search", spellcheck: "false", autocomplete: "off", "aria-label": "Search values" });
    const all = h("input", { type: "checkbox", "aria-label": "Select all" });
    const list = h("div", { class: "aflist" });
    const boxes = items.map((it) => { const cb = h("input", { type: "checkbox" }); cb.checked = on.has(it.t); cb.addEventListener("change", () => { cb.checked ? on.add(it.t) : on.delete(it.t); syncAll(); }); const row = h("label", { class: "afitem" }, cb, h("span", { class: "aft" }, it.t === "" ? "(Blanks)" : it.t), h("span", { class: "afn" }, String(it.n))); return { it, cb, row }; });
    const shown = () => boxes.filter((b) => b.row.style.display !== "none");
    const syncAll = () => { const v = shown(); const n = v.filter((b) => b.cb.checked).length; all.checked = !!v.length && n === v.length; all.indeterminate = n > 0 && n < v.length; };
    search.addEventListener("input", () => { const q = search.value.trim().toLowerCase(); for (const b of boxes)
        b.row.style.display = !q || (b.it.t || "(blanks)").toLowerCase().includes(q) ? "" : "none"; syncAll(); });
    all.addEventListener("change", () => { for (const b of shown()) {
        b.cb.checked = all.checked;
        all.checked ? on.add(b.it.t) : on.delete(b.it.t);
    } syncAll(); });
    list.append(h("label", { class: "afitem" }, all, h("span", { class: "aft" }, "(Select all)")), ...boxes.map((b) => b.row));
    syncAll();
    const ops = FILTER_OPS[kind], opSel = h("select", { "aria-label": "Condition" }, h("option", { value: "" }, "(no condition)"), ...ops.map(([v, l]) => h("option", { value: v }, l)));
    const va = h("input", { type: "text", "aria-label": "Value", spellcheck: "false", autocomplete: "off", placeholder: kind === "date" ? "Date, e.g. 5 Dec 2026" : "Value" }), vb = h("input", { type: "text", "aria-label": "Second value", spellcheck: "false", autocomplete: "off", placeholder: "and" });
    if (cf?.cond) {
        opSel.value = cf.cond.op;
        va.value = cf.cond.a;
        vb.value = cf.cond.b ?? "";
    }
    const syncVb = () => { vb.style.display = opSel.value === "between" ? "" : "none"; };
    opSel.addEventListener("change", syncVb);
    syncVb();
    const ok = () => {
        const cond = opSel.value && va.value.trim() !== "" ? { op: opSel.value, a: va.value.trim(), b: opSel.value === "between" ? vb.value.trim() : undefined } : undefined;
        const vals = items.every((i) => on.has(i.t)) ? undefined : items.filter((i) => on.has(i.t)).map((i) => i.t);
        close();
        mutate(() => { if (!vals && !cond)
            delete af.cols[col];
        else
            af.cols[col] = { ...(vals ? { vals } : {}), ...(cond ? { cond } : {}) }; afApply(book, sh); }, true);
        const n = sh.afh.size;
        if (afActive(sh))
            toast(n + (n === 1 ? " row" : " rows") + " hidden by the filter");
    };
    const clearBtn = h("button", { type: "button", class: "afrow", disabled: !cf, onclick: () => { close(); mutate(() => { delete af.cols[col]; afApply(book, sh); }, true); } }, 'Clear filter from "' + title + '"');
    pop.append(sortBtn("Sort A to Z", true), sortBtn("Sort Z to A", false), h("hr"), clearBtn, h("hr"), h("div", { class: "afcond" }, h("div", { class: "aflabel" }, kind === "date" ? "Date filters" : kind === "number" ? "Number filters" : "Text filters"), opSel, va, vb), h("hr"), h("div", { class: "afsearch" }, search), list, h("div", { class: "affoot" }, h("button", { type: "button", class: "btn small", onclick: () => close() }, "Cancel"), h("button", { type: "button", class: "btn small primary", onclick: ok }, "OK")));
    document.body.append(pop);
    const top = document.querySelector(".top").getBoundingClientRect().bottom;
    const pr = pop.getBoundingClientRect();
    let x = Math.min(anchor.left, innerWidth - pr.width - 8);
    x = Math.max(8, x);
    let y = anchor.bottom + 4;
    const maxH = innerHeight - top - 16;
    pop.style.maxHeight = maxH + "px";
    if (y + Math.min(pr.height, maxH) > innerHeight - 8)
        y = Math.max(top + 8, innerHeight - Math.min(pr.height, maxH) - 8);
    pop.style.left = x + "px";
    pop.style.top = y + "px";
    const outside = (e) => { if (!pop.contains(e.target))
        close(); };
    const keyEsc = (e) => { if (e.key === "Escape") {
        e.stopPropagation();
        close();
    }
    else if (e.key === "Enter" && e.target.tagName !== "BUTTON") {
        e.preventDefault();
        ok();
    } };
    setTimeout(() => document.addEventListener("pointerdown", outside, true), 0);
    document.addEventListener("keydown", keyEsc, true);
    function close() { document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", keyEsc, true); pop.remove(); closePop = null; grid.scroller.focus({ preventScroll: true }); }
    closePop = close;
    search.focus();
}
function removeDuplicates() {
    const g = ensureRegion();
    const header = hasHeader(book, book.sh, g);
    const r0 = header ? g.r1 + 1 : g.r1;
    const seen = new Set();
    const keep = [];
    let removed = 0;
    for (let r = r0; r <= g.r2; r++) {
        const row = [];
        for (let c = g.c1; c <= g.c2; c++)
            row.push(book.hf.getCellSerialized({ sheet: book.sh.id, row: r, col: c }));
        const key = JSON.stringify(row.map((v) => (typeof v === "string" ? v.toLowerCase() : v)));
        if (seen.has(key))
            removed++;
        else {
            seen.add(key);
            keep.push(row);
        }
    }
    if (!removed) {
        toast("No duplicates found.");
        return;
    }
    mutate(() => { for (let r = r0; r <= g.r2; r++)
        for (let c = g.c1; c <= g.c2; c++)
            book.hf.setCellContents({ sheet: book.sh.id, row: r, col: c }, keep[r - r0]?.[c - g.c1] ?? null); });
    toast(removed + " duplicate " + (removed === 1 ? "row" : "rows") + " removed");
}
function sortSel(asc) {
    const af = book.sh.af, inAf = af && grid.ar >= af.r1 && grid.ar <= af.r2 && grid.ac >= af.c1 && grid.ac <= af.c2;
    const g = inAf ? { r1: af.r1, c1: af.c1, r2: af.r2, c2: af.c2 } : ensureRegion();
    const col = Math.min(Math.max(grid.ac, g.c1), g.c2);
    mutate(() => { sortRange(book, book.sh, g, col, asc, inAf ? true : hasHeader(book, book.sh, g)); afApply(book, book.sh); }, !!inAf);
}
function autoSum() {
    const g = sel();
    const sh = book.sh;
    if (g.r1 === g.r2 && g.c1 === g.c2) {
        const r = g.r1, c = g.c1;
        let top = r - 1;
        while (top >= 0 && typeof book.value(sh.id, top, c) === "number")
            top--;
        top++;
        if (top < r) {
            mutate(() => book.setRaw(sh, r, c, `=SUM(${addrName(top, c)}:${addrName(r - 1, c)})`));
            return;
        }
        let left = c - 1;
        while (left >= 0 && typeof book.value(sh.id, r, left) === "number")
            left--;
        left++;
        if (left < c) {
            mutate(() => book.setRaw(sh, r, c, `=SUM(${addrName(r, left)}:${addrName(r, c - 1)})`));
            return;
        }
        grid.startEdit("=SUM()", true, "edit");
        grid.editor.setSelectionRange(5, 5);
        return;
    }
    const below = g.r2 + 1;
    mutate(() => { for (let c = g.c1; c <= g.c2; c++)
        book.setRaw(sh, below, c, `=SUM(${addrName(g.r1, c)}:${addrName(g.r2, c)})`); });
}
const recentFns = JSON.parse(localStorage.getItem("numera.recent") || "[]");
function functionDialog() {
    const all = [...FUNCTIONS];
    const known = new Set(all.map((f) => f.name));
    try {
        for (const n of HyperFormula.getRegisteredFunctionNames("enGB"))
            if (!known.has(n) && !n.includes(".") && !/^_/.test(n))
                all.push({ name: n, cat: "Other", desc: "Built-in function.", args: [], ex: "=" + n + "()" });
    }
    catch { }
    all.sort((a, b) => Number(a.cat === "Other") - Number(b.cat === "Other") || a.name.localeCompare(b.name));
    const cats = [...CATEGORIES, ...(all.some((f) => f.cat === "Other") ? ["Other"] : [])];
    let cat = "All", cur = null;
    const q = h("input", { type: "text", placeholder: "Search functions", autocomplete: "off", spellcheck: "false" });
    const catEl = h("div", { class: "fncat" }), listEl = h("div", { class: "fnlist" }), docEl = h("div", { class: "fndoc" });
    const filtered = () => { const s = q.value.trim().toLowerCase(); let a = all; if (cat === "Recent")
        a = recentFns.map((n) => all.find((f) => f.name === n)).filter(Boolean);
    else if (cat !== "All")
        a = all.filter((f) => f.cat === cat); if (s)
        a = all.filter((f) => (cat === "All" || cat === "Recent" || f.cat === cat) && (f.name.toLowerCase().includes(s) || f.desc.toLowerCase().includes(s))).sort((x, y) => Number(y.name.toLowerCase().startsWith(s)) - Number(x.name.toLowerCase().startsWith(s))); return a; };
    const renderDoc = () => {
        docEl.replaceChildren();
        if (!cur)
            return;
        const syn = cur.name + "(" + cur.args.map((a, i) => (a[0].includes("...") || a[1].startsWith("Optional") ? "[" + a[0].replace(", ...", "") + "]" : a[0]) + (a[0].includes("...") ? ", …" : "")).join(", ") + ")";
        let val = "";
        if (!/\b[A-Z]{1,2}\d+\b/.test(cur.ex.replace(/"[^"]*"/g, ""))) {
            try {
                const t = HyperFormula.buildFromArray([[0]], { licenseKey: "gpl-v3" });
                const sid = t.getSheetId(t.getSheetNames()[0]);
                t.setCellContents({ sheet: sid, row: 0, col: 0 }, cur.ex);
                const v = t.getCellValue({ sheet: sid, row: 0, col: 0 });
                val = typeof v === "object" ? "" : String(v);
            }
            catch { }
        }
        docEl.append(h("h3", {}, cur.name), h("div", { class: "syn ex" }, syn), h("p", {}, cur.desc));
        if (cur.args.length)
            docEl.append(h("h4", {}, "Arguments"), ...cur.args.map(([n, d]) => h("div", { class: "arg" }, h("b", {}, n), h("span", {}, d))));
        if (cur.ex)
            docEl.append(h("h4", {}, "Example"), h("div", { class: "ex" }, h("span", {}, cur.ex), h("b", {}, val)));
    };
    const renderList = () => {
        const a = filtered();
        if (!cur || !a.includes(cur))
            cur = a[0] ?? null;
        listEl.replaceChildren(...a.map((f) => { const b = h("button", { type: "button", "aria-current": f === cur ? "true" : "false", onclick: () => { cur = f; renderList(); }, ondblclick: () => insert() }, h("b", {}, f.name), h("span", {}, f.desc)); return b; }));
        if (!a.length)
            listEl.append(h("p", { style: { padding: "12px" } }, "No functions found."));
        renderDoc();
    };
    const renderCats = () => catEl.replaceChildren(...cats.map((c) => h("button", { type: "button", "aria-current": c === cat ? "true" : "false", onclick: () => { cat = c; renderCats(); renderList(); } }, c)));
    let close;
    const insert = () => {
        if (!cur)
            return;
        close();
        recentFns.unshift(cur.name);
        const uniq = [...new Set(recentFns)].slice(0, 12);
        localStorage.setItem("numera.recent", JSON.stringify(uniq));
        recentFns.length = 0;
        recentFns.push(...uniq);
        setTimeout(() => {
            if (grid.editing) {
                grid.editor.focus();
                grid.insertRef(cur.name + "()");
                const p = grid.editor.selectionStart - 1;
                grid.editor.setSelectionRange(p, p);
            }
            else {
                grid.startEdit("=" + cur.name + "()", true, "edit");
                const p = grid.editor.value.length - 1;
                grid.editor.setSelectionRange(p, p);
            }
        }, 0);
    };
    q.addEventListener("input", () => { cat = cat === "Recent" ? "All" : cat; renderCats(); renderList(); });
    q.addEventListener("keydown", (e) => { if (e.key === "Enter")
        insert(); if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const a = filtered();
        const i = cur ? a.indexOf(cur) : -1;
        cur = a[Math.max(0, Math.min(a.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))] ?? cur;
        renderList();
        e.preventDefault();
    } });
    const body = h("div", { class: "fnwrap" }, h("div", { class: "fnsearch" }, q), h("div", { class: "fncols" }, catEl, listEl, docEl));
    close = dialog({ title: "Insert function", body, wide: true, buttons: [{ label: "Cancel" }, { label: "Insert", primary: true, run: (c) => { insert(); } }] });
    body.parentElement.style.padding = "0";
    renderCats();
    renderList();
    q.focus();
}
function shortcutsDialog() {
    const q = h("input", { type: "text", placeholder: "Search shortcuts", spellcheck: "false", autocomplete: "off" });
    const box = h("div", { class: "kbd-list" });
    const draw = () => {
        box.replaceChildren();
        const f = q.value.trim().toLowerCase();
        let last = "";
        for (const sc of SHORTCUTS) {
            const keys = sc.keys.map((k) => k.split(" / ").length > 1 ? fmtKey(k.split(" / ")[0]) + " / " + k.split(" / ").slice(1).join(" / ") : fmtKey(k));
            if (f && !(sc.label.toLowerCase().includes(f) || sc.group.toLowerCase().includes(f) || keys.join(" ").toLowerCase().includes(f)))
                continue;
            if (sc.group !== last) {
                box.append(h("h3", {}, sc.group));
                last = sc.group;
            }
            box.append(h("div", { class: "kbd-row" }, h("span", { class: "kbd-l" }, sc.label, sc.note ? h("small", {}, sc.note) : null), h("span", { class: "kbd-k" }, ...keys.map((k) => h("kbd", {}, k)))));
        }
        if (!box.childElementCount)
            box.append(h("p", {}, "No shortcut matches."));
    };
    q.addEventListener("input", draw);
    draw();
    dialog({ title: "Keyboard shortcuts", wide: true, body: h("div", {}, q, h("p", { class: "kbd-note" }, (isApple ? "Cmd is the Command key. Works with an iPad Magic Keyboard." : "Ctrl is the Control key.") + " Some browser-reserved combinations only work in the installed app; the note under them says which."), box), buttons: [{ label: "Close", primary: true }] });
    setTimeout(() => q.focus(), 0);
}
function commandPalette() {
    const cmds = [];
    const walk = (items, path) => { for (const it of items) {
        if (it.sep)
            continue;
        if (it.sub)
            walk(it.sub, path + it.label + " > ");
        else if (it.label && !it.disabled)
            cmds.push({ label: path + it.label, key: it.key, run: it.run });
    } };
    for (const m of menus)
        walk(m.items(), m.name + " > ");
    const q = h("input", { type: "text", placeholder: "Search commands", spellcheck: "false", autocomplete: "off" });
    const list = h("div", { class: "pal-list" });
    let idx = 0, shown = [];
    let close = () => { };
    const draw = () => {
        const f = q.value.trim().toLowerCase();
        shown = cmds.filter((c) => !f || f.split(/\s+/).every((w) => c.label.toLowerCase().includes(w))).slice(0, 40);
        idx = Math.min(idx, Math.max(0, shown.length - 1));
        list.replaceChildren();
        shown.forEach((c, i) => { const row = h("button", { type: "button", class: "pal-row" + (i === idx ? " on" : "") }, h("span", {}, c.label), c.key ? h("kbd", {}, c.key) : null); row.addEventListener("click", () => { close(); c.run?.(); }); list.append(row); });
        list.querySelector(".on")?.scrollIntoView({ block: "nearest" });
    };
    q.addEventListener("input", () => { idx = 0; draw(); });
    q.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") {
        e.preventDefault();
        idx = Math.min(shown.length - 1, idx + 1);
        draw();
    }
    else if (e.key === "ArrowUp") {
        e.preventDefault();
        idx = Math.max(0, idx - 1);
        draw();
    }
    else if (e.key === "Enter") {
        e.preventDefault();
        const c = shown[idx];
        close();
        c?.run?.();
    } });
    draw();
    close = dialog({ title: "Search commands", body: h("div", {}, q, list), buttons: [{ label: "Close", primary: true }] });
    setTimeout(() => q.focus(), 0);
}
function linkDialog() {
    if (grid.editing && !grid.endEdit(true, 0, 0))
        return;
    const r = grid.ar, c = grid.ac, st = book.style(book.sh, r, c), isF = book.isFormula(book.sh.id, r, c);
    const txt = h("input", { type: "text", value: book.cell(book.sh, r, c).text, spellcheck: "false", autocomplete: "off", disabled: isF });
    const url = h("input", { type: "text", value: st?.lk ?? "", placeholder: "https://example.com or name@example.com", spellcheck: "false", autocomplete: "off", autocapitalize: "off" });
    const apply = (close) => {
        let u = url.value.trim();
        if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u))
            u = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u) ? "mailto:" + u : "https://" + u;
        if (u && !/^(https?:|mailto:)/i.test(u)) {
            toast("Use a web address or an email address.");
            return false;
        }
        mutate(() => { if (!isF && txt.value !== book.cell(book.sh, r, c).text)
            book.setRaw(book.sh, r, c, txt.value || u);
        else if (!isF && !book.cell(book.sh, r, c).text && u)
            book.setRaw(book.sh, r, c, u); book.patch(book.sh, { r1: r, c1: c, r2: r, c2: c }, { lk: u || undefined }); });
        close();
        return true;
    };
    dialog({ title: "Hyperlink", body: h("div", {}, h("label", {}, "Text to show"), txt, h("label", {}, "Address"), url, h("p", {}, "Cmd or Ctrl and click the cell to open the link.")),
        buttons: [{ label: "Cancel" }, ...(st?.lk ? [{ label: "Remove link", run: (cl) => { mutate(() => book.patch(book.sh, { r1: r, c1: c, r2: r, c2: c }, { lk: undefined })); cl(); } }] : []), { label: "OK", primary: true, run: (cl) => apply(cl) }] });
}
const PRINT_KEY = "numera.print";
const loadPrint = () => { try {
    return { ...DEFAULT_PRINT, ...JSON.parse(localStorage.getItem(PRINT_KEY) || "{}") };
}
catch {
    return { ...DEFAULT_PRINT };
} };
async function doPrint(o) {
    const sh = book.sh, u = book.used(sh), g = sel();
    const range = o.selectionOnly && (g.r1 !== g.r2 || g.c1 !== g.c2) ? g : sh.printArea ?? chartExtent(sh, { r1: 0, c1: 0, r2: Math.max(0, u.rows - 1), c2: Math.max(0, u.cols - 1) });
    const pages = buildPages(book, sh, range, o);
    if (!pages.length || (!u.rows && !u.cols)) {
        toast("There is nothing to print.");
        return;
    }
    $("print-root").replaceChildren(...pages);
    let st = document.getElementById("print-page");
    if (!st) {
        st = document.createElement("style");
        st.id = "print-page";
        document.head.append(st);
    }
    st.textContent = `@page{size:${o.paper === "Letter" ? "letter" : o.paper === "Legal" ? "legal" : o.paper} ${o.landscape ? "landscape" : "portrait"};margin:0}`;
    try {
        await document.fonts?.ready;
    }
    catch { }
    window.print();
}
addEventListener("afterprint", () => $("print-root").replaceChildren());
function printDialog() {
    if (grid.editing && !grid.endEdit(true, 0, 0))
        return;
    const o = loadPrint(), many = sel().r1 !== sel().r2 || sel().c1 !== sel().c2;
    const sel2 = (opts, v) => { const e = h("select", {}, ...opts.map(([a, b]) => h("option", { value: a }, b))); e.value = v; return e; };
    const paper = sel2(Object.keys(PAPER).map((k) => [k, k]), o.paper), orient = sel2([["portrait", "Portrait"], ["landscape", "Landscape"]], o.landscape ? "landscape" : "portrait");
    const marg = sel2([["normal", "Normal"], ["narrow", "Narrow"], ["wide", "Wide"]], o.margin);
    const chk = (label, v, disabled = false) => { const i = h("input", { type: "checkbox", disabled }); i.checked = v && !disabled; return { i, row: h("label", { class: "chk" }, i, label) }; };
    const fit = chk("Fit to 1 page wide", o.fitWidth), grd = chk("Print gridlines", o.gridlines), head = chk("Print row numbers and column letters", o.headings), rep = chk("Repeat the first row on every page", o.repeatHeader), only = chk("Selection only", o.selectionOnly, !many);
    const body = h("div", {}, h("label", {}, "Paper size"), paper, h("label", {}, "Orientation"), orient, h("label", {}, "Margins"), marg, fit.row, grd.row, head.row, rep.row, only.row, h("p", {}, book.sh.printArea ? "A print area is set: " + rngName(book.sh.printArea) + ". Only that area prints (File, Clear print area to remove it)." : "Prints the used range of this sheet. Filtered and hidden rows do not print."));
    dialog({ title: "Print and page setup", body, buttons: [{ label: "Cancel" }, { label: "Print", primary: true, run: (close) => {
                    const n = { paper: paper.value, landscape: orient.value === "landscape", margin: marg.value, fitWidth: fit.i.checked, gridlines: grd.i.checked, headings: head.i.checked, repeatHeader: rep.i.checked, selectionOnly: only.i.checked };
                    localStorage.setItem(PRINT_KEY, JSON.stringify(n));
                    close();
                    setTimeout(() => doPrint(n), 50);
                } }] });
}
void MARGINS;
function aboutDialog() {
    dialog({ title: "About Æramyd Numera", body: h("div", {}, h("p", { style: { color: "var(--fg)" } }, "A free spreadsheet that opens and saves .xlsx files. It works offline, has no accounts and no ads. Version " + APP_VERSION + "."), h("p", {}, ABOUT_TAGLINE), isSupporter() ? null : h("button", { class: "btn primary about-coffee", type: "button", onclick: () => { document.querySelector(".scrim .dlg .tb")?.click(); showSupport(); } }, h("span", { html: ICON.coffee }), "Buy me a coffee"), h("p", {}, "An app by Æramyd. Source code is GPL-3.0 and on ", h("a", { href: GITHUB_URL, target: "_blank", rel: "noopener" }, "GitHub"), "."), h("p", {}, "Built with HyperFormula (GPL-3.0), ExcelJS (MIT) and Inter (SIL OFL). Your files never leave your device.")), buttons: [{ label: "Close", primary: true }] });
}
let chartClip = null, chartClipFrom = "";
const CHART_MARK = "Æramyd chart";
const selChart = () => book.sh.charts.find((c) => c.id === grid.selChart);
function pushUndo(before) { undoStack.push(before); if (undoStack.length > 60)
    undoStack.shift(); redoStack.length = 0; markDirty(); refreshUI(); }
function chartItems() { return CHART_TYPES.map((t) => ({ label: t.label, run: () => chartInsert(t.type) })); }
function chartExtent(sh, g) {
    const o = { ...g };
    for (const c of sh.charts) {
        o.r2 = Math.max(o.r2, toAnchor(sh, c.y + c.h - 1, "row").i);
        o.c2 = Math.max(o.c2, toAnchor(sh, c.x + c.w - 1, "col").i);
    }
    return o;
}
function chartInsert(type) {
    if (grid.editing && !grid.endEdit(true, 0, 0))
        return;
    const z = grid.zoom, view = { x: grid.sx / z, y: grid.sy / z, w: (grid.W - HW) / z, h: (grid.H - HH) / z };
    const ch = newChart(book, book.sh, sel(), type, view);
    if (!chartData(book, book.sh, ch).series.length) {
        toast("Select cells that contain numbers, then insert a chart.");
        return;
    }
    const px = (a, i) => a[Math.min(i, a.length - 1)] / z;
    const right = px(grid.colX, ch.ref.c2 + 1) + 24;
    if (right + ch.w <= view.x + view.w) {
        ch.x = Math.round(right);
        ch.y = Math.round(Math.max(view.y + 20, px(grid.rowY, ch.ref.r1)));
    }
    else {
        ch.x = Math.round(view.x + 24);
        ch.y = Math.round(px(grid.rowY, ch.ref.r2 + 1) + 24);
    }
    mutate(() => { book.sh.charts.push(ch); });
    const bottom = HH + (ch.y + ch.h) * z - grid.sy;
    if (bottom > grid.H)
        grid.scroller.scrollTop += bottom - grid.H + 16;
    grid.selectChart(ch.id);
}
function chartEdit(fn) { const c = selChart(); if (c)
    mutate(() => fn(c)); }
let liveBefore = null;
function chartLive(fn, commit) {
    const c = selChart();
    if (!c)
        return;
    if (!commit) {
        if (liveBefore === null)
            liveBefore = book.snapshot();
        fn(c);
        markDirty();
        grid.cv.render();
    }
    else if (liveBefore !== null) {
        const b = liveBefore;
        liveBefore = null;
        pushUndo(b);
    }
}
function chartDelete() { const id = grid.selChart; if (!id)
    return; mutate(() => { book.sh.charts = book.sh.charts.filter((c) => c.id !== id); }); grid.selectChart(null); grid.scroller.focus({ preventScroll: true }); }
function chartPlace(src, from) {
    const n = { ...JSON.parse(JSON.stringify(src)), id: newChartId() };
    n.x += 24;
    n.y += 24;
    src.x += 24;
    src.y += 24;
    if (from !== book.sh.name && !n.dataSheet)
        n.dataSheet = from;
    mutate(() => { book.sh.charts.push(n); });
    grid.selectChart(n.id);
}
function chartDuplicate() { const c = selChart(); if (c)
    chartPlace({ ...c }, book.sh.name); }
function chartCopy(cut, e) {
    const c = selChart();
    if (!c)
        return;
    chartClip = JSON.parse(JSON.stringify(c));
    chartClipFrom = book.sh.name;
    clip = null;
    grid.ants = null;
    grid.draw();
    const t = CHART_MARK + " " + c.id;
    if (e?.clipboardData) {
        e.clipboardData.setData("text/plain", t);
        e.preventDefault();
    }
    else
        navigator.clipboard?.writeText(t).catch(() => { });
    if (cut)
        chartDelete();
}
function chartPaste() { if (chartClip)
    chartPlace(chartClip, chartClipFrom); }
function chartKey(e) {
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        chartDelete();
        return true;
    }
    if (e.key === "Escape") {
        e.preventDefault();
        grid.selectChart(null);
        return true;
    }
    if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        chartDuplicate();
        return true;
    }
    return false;
}
const menus = [
    { name: "File", items: () => [
            { label: "New", key: keyOf("new"), run: newFile }, { label: "Open...", key: keyOf("open"), run: openFile }, { sep: true },
            { label: canSaveInPlace ? "Save" : "Save a copy to Files", key: keyOf("save"), run: () => saveFile(false) },
            ...(canSaveInPlace ? [{ label: "Save as...", run: () => saveFile(true) }] : [{ label: "Download .xlsx", run: () => saveFile(true) }]),
            { label: "Export CSV (this sheet)", run: saveCSV }, { label: "Print...", key: keyOf("print"), run: printDialog }, { label: "Set print area", run: () => { const g = sel(); mutate(() => { book.sh.printArea = g; }); toast("Print area set to " + rngName(g)); } }, { label: "Clear print area", run: () => mutate(() => { book.sh.printArea = null; }), disabled: !book.sh.printArea }, { sep: true },
            { label: "Rename", run: () => { $("docname").focus(); $("docname").select(); } }
        ] },
    { name: "Edit", items: () => [
            { label: "Undo", key: keyOf("undo"), run: undo, disabled: !undoStack.length }, { label: "Redo", key: keyOf("redo"), run: redo, disabled: !redoStack.length }, { sep: true },
            { label: "Cut", key: keyOf("cut"), run: () => doCopy(true) }, { label: "Copy", key: keyOf("copy"), run: () => doCopy(false) }, { label: "Paste", key: keyOf("paste"), run: () => menuPaste(false) }, { label: "Paste values only", run: () => menuPaste(true) }, { sep: true },
            { label: "Clear contents", key: "Del", run: clearContents }, { label: "Clear formatting", run: () => mutate(() => book.clearStyle(book.sh, sel())) }, { sep: true },
            { label: "Paste special...", key: keyOf("paste-special"), run: pasteSpecial }, { sep: true },
            { label: "Find and replace...", key: keyOf("find"), run: findDialog }, { label: "Go to...", key: keyOf("goto"), run: gotoDialog }
        ] },
    { name: "View", items: () => [
            { label: "Theme", sub: [{ label: "Match device", check: theme() === "system", run: () => setTheme("system") }, { label: "Porcelain (light)", check: theme() === "light", run: () => setTheme("light") }, { label: "Midnight (dark)", check: theme() === "dark", run: () => setTheme("dark") }] },
            { label: "Properties panel", key: keyOf("props"), check: sideOpen(), run: () => toggleSide() }, { label: "Show formulas", key: keyOf("show-formulas"), check: grid.showFormulas, run: toggleFormulas }, { sep: true },
            { label: "Zoom in", run: () => setZoom(grid.zoom + 0.1) }, { label: "Zoom out", run: () => setZoom(grid.zoom - 0.1) }, { label: "Zoom 100%", run: () => setZoom(1) }
        ] },
    { name: "Insert", items: () => [
            { label: "Function...", run: functionDialog }, { label: "AutoSum", key: keyOf("autosum"), run: autoSum }, { sep: true },
            { label: "Chart", sub: chartItems() }, { sep: true },
            { label: "Row above", key: keyOf("ins"), run: () => structure("rows", "before") }, { label: "Row below", run: () => structure("rows", "after") },
            { label: "Column left", run: () => structure("cols", "before") }, { label: "Column right", run: () => structure("cols", "after") }, { sep: true },
            { label: "New sheet", key: keyOf("sheet-new"), run: newSheet }
        ] },
    { name: "Format", items: () => [
            { label: "Bold", key: keyOf("bold"), run: () => applyStyle({}, "b") }, { label: "Italic", key: keyOf("italic"), run: () => applyStyle({}, "i") }, { label: "Underline", key: keyOf("underline"), run: () => applyStyle({}, "u") }, { label: "Strikethrough", key: keyOf("strike"), run: () => applyStyle({}, "s") }, { sep: true },
            { label: "Number format", sub: [...FORMAT_PRESETS.map((p) => ({ label: p.label, run: () => applyStyle({ fmt: p.fmt === "General" ? undefined : p.fmt }) })), { sep: true }, { label: "Custom...", run: customFormatDialog }] },
            { label: "Borders", sub: bordersItems() },
            { label: "Align", sub: [{ label: "Left", run: () => applyStyle({ h: "left" }) }, { label: "Centre", run: () => applyStyle({ h: "center" }) }, { label: "Right", run: () => applyStyle({ h: "right" }) }, { sep: true }, { label: "Top", check: cur().v === "top", run: () => applyStyle({ v: "top" }) }, { label: "Middle", check: cur().v === "middle", run: () => applyStyle({ v: "middle" }) }, { label: "Bottom", check: cur().v === "bottom", run: () => applyStyle({ v: "bottom" }) }] }, { sep: true },
            { label: "Merge cells", run: mergeToggle }, { label: "Wrap text", run: () => applyStyle({}, "wrap") }, { sep: true },
            { label: "Hide rows", key: keyOf("hide-row"), run: () => hideRows(true) }, { label: "Hide columns", key: keyOf("hide-col"), run: () => hideCols(true) }, { label: "Show hidden rows", key: keyOf("show-row"), run: () => hideRows(false) }, { label: "Show hidden columns", key: keyOf("show-col"), run: () => hideCols(false) }, { sep: true },
            { label: "Column width...", run: () => sizeDialog("col") }, { label: "Row height...", run: () => sizeDialog("row") },
            { label: "Fit column to data", run: () => mutate(() => { const g = sel(); for (let c = g.c1; c <= g.c2; c++)
                    book.sh.colW[c] = grid.fitCol(c); }, true) },
            { label: "Fit row to data", run: () => mutate(() => { const g = sel(); for (let r = g.r1; r <= g.r2; r++)
                    book.sh.rowH[r] = grid.fitRow(r); }, true) }, { sep: true },
            { label: "Delete row(s)", key: keyOf("del"), run: () => structure("rows", "delete") }, { label: "Delete column(s)", run: () => structure("cols", "delete") }, { label: "Clear formatting", run: () => mutate(() => book.clearStyle(book.sh, sel())) }
        ] },
    { name: "Sheet", items: () => [
            { label: "Tab colour", sub: [{ label: "No colour", check: !book.sh.tabColor, run: () => setTabColor(undefined) }, ...[...BORDER_COLORS.filter(([n]) => n !== "Ink"), ["Yellow", "#F2D13A"], ["Ink", "#1E2438"]].map(([n, c]) => ({ label: n, swatch: c, check: book.sh.tabColor === c, run: () => setTabColor(c) }))] }, { sep: true },
            { label: "New sheet", run: () => { mutate(() => book.addSheet()); afterSheetChange(); } }, { label: "Rename...", run: () => renameSheet(book.active) },
            { label: "Duplicate", run: () => { mutate(() => book.duplicateSheet(book.active)); afterSheetChange(); } },
            { label: "Move left", run: () => moveSheet(-1), disabled: book.active === 0 }, { label: "Move right", run: () => moveSheet(1), disabled: book.active === book.sheets.length - 1 },
            { label: "Delete", run: deleteSheet, disabled: book.sheets.length < 2 }
        ] },
    { name: "Data", items: () => [
            { label: "Sort ascending (A to Z)", run: () => sortSel(true) }, { label: "Sort descending (Z to A)", run: () => sortSel(false) }, { sep: true },
            { label: "Filter", key: keyOf("filter"), check: !!book.sh.af, run: toggleFilter }, { label: "Clear filters", run: clearFilters, disabled: !afActive(book.sh) }, { label: "Reapply filter", run: reapplyFilter, disabled: !book.sh.af }, { label: "Remove duplicates", run: removeDuplicates }, { sep: true },
            { label: "Fill down", key: keyOf("fill-down"), run: () => fillDir("down") }, { label: "Fill right", key: keyOf("fill-right"), run: () => fillDir("right") }, { sep: true },
            { label: "Freeze panes", sub: [
                    { label: "Freeze first row", run: () => freeze(1, 0) }, { label: "Freeze first column", run: () => freeze(0, 1) }, { label: "Freeze up to current cell", run: () => freeze(grid.ar, grid.ac) }, { label: "Unfreeze", run: () => freeze(0, 0) }
                ] }
        ] },
    { name: "Tools", items: () => [{ label: "Search commands...", key: keyOf("palette"), run: commandPalette }, { sep: true }, { label: "AutoSum", key: keyOf("autosum"), run: autoSum }, { label: "Insert function...", run: functionDialog }, { label: "Find and replace...", key: keyOf("find"), run: findDialog }, { label: "Go to...", key: keyOf("goto"), run: gotoDialog }] },
    { name: "Help", items: () => [{ label: "Install app", run: installApp }, { label: "Keyboard shortcuts", key: keyOf("shortcuts"), run: shortcutsDialog }, ...(isSupporter() ? [] : [{ label: "Support Numera", run: showSupport }]), { label: "Restore purchase", run: restoreDialog }, { label: "About Æramyd Numera", run: aboutDialog }, { label: "Source code on GitHub", run: () => window.open(GITHUB_URL, "_blank", "noopener") }] },
];
let openTop = -1;
function openMenuAt(i) {
    const bar = $("menubar"), btns = [...bar.querySelectorAll("button")];
    const b = btns[i];
    if (!b)
        return;
    btns.forEach((x) => x.setAttribute("aria-expanded", "false"));
    b.setAttribute("aria-expanded", "true");
    openTop = i;
    b.scrollIntoView({ inline: "nearest", block: "nearest" });
    openMenu(b.getBoundingClientRect(), menus[i].items());
    b.setAttribute("aria-expanded", "true");
}
function buildMenubar() {
    const bar = $("menubar");
    bar.replaceChildren();
    menus.forEach((m, i) => {
        const b = h("button", { type: "button", "aria-haspopup": "menu", "aria-expanded": "false" }, m.name);
        b.addEventListener("click", () => { if (b.getAttribute("aria-expanded") === "true" && menuIsOpen()) {
            closeMenus();
            return;
        } openMenuAt(i); });
        b.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch" && menuIsOpen() && openTop !== i)
            openMenuAt(i); });
        bar.append(b);
    });
    setMenuNav((d) => openMenuAt((openTop + d + menus.length) % menus.length));
    new MutationObserver(() => { if (!menuIsOpen()) {
        openTop = -1;
        bar.querySelectorAll("button").forEach((x) => x.setAttribute("aria-expanded", "false"));
    } }).observe($("menu-layer"), { childList: true });
}
function structure(kind, op) {
    const g = sel();
    const sh = book.sh;
    mutate(() => {
        if (kind === "rows") {
            const n = g.r2 - g.r1 + 1;
            if (op === "delete")
                deleteRows(book, sh, g.r1, n);
            else
                insertRows(book, sh, op === "before" ? g.r1 : g.r2 + 1, n);
        }
        else {
            const n = g.c2 - g.c1 + 1;
            if (op === "delete")
                deleteCols(book, sh, g.c1, n);
            else
                insertCols(book, sh, op === "before" ? g.c1 : g.c2 + 1, n);
        }
    }, true);
}
function freeze(r, c) { mutate(() => { book.sh.freezeR = r; book.sh.freezeC = c; }, true); }
let bLine = "thin", bColor;
const BORDER_COLORS = [["Ink", "#1E2438"], ["Midnight", "#0B1020"], ["Slate", "#6B7186"], ["Mist", "#9AA0B4"], ["Iris", "#5546FF"], ["Red", "#C23B3B"], ["Orange", "#E08A1E"], ["Green", "#2E9B5B"], ["Blue", "#2F6FDE"]];
const LINE_NAMES = [["thin", "Thin"], ["medium", "Medium"], ["thick", "Thick"], ["dashed", "Dashed"], ["dotted", "Dotted"], ["double", "Double"]];
function borders(kind) { const g = sel(); mutate(() => applyBorders(book.sh, g, kind, bLine, bColor)); }
function bordersItems() {
    const b = (label, kind) => ({ label, run: () => borders(kind) });
    return [b("All borders", "all"), b("Outside borders", "outside"), b("Inside borders", "inside"), b("Inside horizontal", "insideH"), b("Inside vertical", "insideV"), { sep: true },
        b("Top border", "top"), b("Bottom border", "bottom"), b("Left border", "left"), b("Right border", "right"), { sep: true }, b("Thick outside border", "thickOutside"), b("Clear borders", "clear"), { sep: true },
        { label: "Line style", sub: LINE_NAMES.map(([v, l]) => ({ label: l, check: bLine === v, run: () => { bLine = v; toast("Line style: " + l.toLowerCase()); } })) },
        { label: "Border colour", sub: [{ label: "Automatic", check: !bColor, run: () => { bColor = undefined; } }, ...BORDER_COLORS.map(([n, c]) => ({ label: n, swatch: c, check: bColor === c, run: () => { bColor = c; } })),
                { label: "Custom...", run: () => { const i = h("input", { type: "color", value: bColor ?? "#1E2438", style: { position: "fixed", opacity: "0", pointerEvents: "none" } }); document.body.append(i); i.addEventListener("input", () => { bColor = i.value.toUpperCase(); }); i.addEventListener("change", () => i.remove()); i.click(); } }] }];
}
function mergeToggle() { const g = sel(); const m = book.mergeAt(book.sh, g.r1, g.c1); if (m && m.r1 === g.r1 && m.c1 === g.c1 && m.r2 === g.r2 && m.c2 === g.c2)
    mutate(() => book.unmerge(book.sh, g));
else if (g.r1 === g.r2 && g.c1 === g.c2)
    return;
else
    mutate(() => book.merge(book.sh, g)); }
function switchSheet(i) { if (grid.editing && !grid.endEdit(true, 0, 0))
    return; sheetSel.set(book.sh.id, { ar: grid.ar, ac: grid.ac, fr: grid.fr, fc: grid.fc }); book.active = i; afterSheetChange(); }
async function renameSheet(i) { const v = await askText("Rename sheet", "Sheet name", book.sheets[i].name, "Rename"); if (v === null)
    return; mutate(() => { if (!book.renameSheet(i, v))
    toast("That name is not allowed or already used."); }); buildTabs(); }
function setTabColor(c) { mutate(() => { book.sh.tabColor = c; }); buildTabs(); }
function moveSheet(d) { mutate(() => book.moveSheet(book.active, book.active + d)); buildTabs(); }
async function deleteSheet() { if (book.sheets.length < 2)
    return; if (!(await confirmDlg("Delete sheet", `Delete "${book.sh.name}"? You can undo this.`, "Delete")))
    return; mutate(() => book.removeSheet(book.active)); afterSheetChange(); }
function buildTabs() {
    const el = $("tabs");
    el.replaceChildren();
    book.sheets.forEach((s, i) => {
        const b = h("button", { class: "tab" + (s.tabColor ? " tc" : ""), role: "tab", type: "button", "aria-selected": i === book.active ? "true" : "false", style: s.tabColor ? "--tc:" + s.tabColor : null }, s.name);
        b.addEventListener("click", () => { if (i !== book.active)
            switchSheet(i); });
        b.addEventListener("dblclick", () => renameSheet(i));
        b.addEventListener("contextmenu", (e) => { e.preventDefault(); if (i !== book.active)
            switchSheet(i); openMenu(b.getBoundingClientRect(), menus.find((m) => m.name === "Sheet").items()); });
        let lp = 0;
        b.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch")
            lp = window.setTimeout(() => { if (i !== book.active)
                switchSheet(i); openMenu(b.getBoundingClientRect(), menus.find((m) => m.name === "Sheet").items()); }, 520); });
        ["pointerup", "pointermove", "pointercancel"].forEach((t) => b.addEventListener(t, () => clearTimeout(lp)));
        el.append(b);
    });
    el.children[book.active]?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
$("addsheet").innerHTML = ICON.plus;
$("addsheet").addEventListener("click", () => { mutate(() => book.addSheet()); afterSheetChange(); });
const COLORS = ["#0B1020", "#1E2438", "#6B7186", "#9AA0B4", "#E4E7F0", "#F5F6FA", "#FFFFFF", "#5546FF", "#E7E5FF", "#C23B3B", "#F4D4D4", "#E08A1E", "#FBE7C6", "#2E9B5B", "#D3EEDD", "#2F6FDE", "#D5E3FA", "#F2D13A", "#FBF1B8"];
const FONTS = ["Inter", "Arial", "Helvetica", "Times New Roman", "Georgia", "Courier New", "Verdana", "Calibri"];
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48];
const refreshers = [];
function toolBtn(icon, label, run, opts = {}) {
    const b = h("button", { class: "tb " + (opts.cls ?? ""), type: "button", "aria-label": label, title: label });
    b.innerHTML = icon || opts.text || "";
    b.addEventListener("pointerdown", (e) => e.preventDefault());
    b.addEventListener("click", () => { run(); if (!grid.editing)
        grid.scroller.focus({ preventScroll: true }); });
    if (opts.pressed)
        refreshers.push(() => b.setAttribute("aria-pressed", String(opts.pressed())));
    return b;
}
const cur = () => book.style(book.sh, grid.ar, grid.ac) ?? {};
const shownFmt = () => { const f = cur().fmt ?? "General"; if (f === "@")
    return f; const v = book.value(book.sh.id, grid.ar, grid.ac); return typeof v === "string" || typeof v === "boolean" ? "General" : f; };
function select(options, cls, label, onchange, get) {
    const s = h("select", { class: "sel " + cls, "aria-label": label }, ...options.map(([v, t]) => h("option", { value: v }, t)));
    s.addEventListener("change", () => { onchange(s.value); grid.scroller.focus({ preventScroll: true }); });
    refreshers.push(() => { const v = get(); if (![...s.options].some((o) => o.value === v))
        s.append(h("option", { value: v }, v)); s.value = v; });
    return s;
}
function colorPicker(kind, icon, label) {
    const bar = h("span", { class: "bar" });
    const b = toolBtn("", label, () => { }, {});
    b.innerHTML = icon;
    b.append(bar);
    b.style.flexDirection = "column";
    b.style.display = "inline-flex";
    b.style.justifyContent = "center";
    b.style.alignItems = "center";
    let last = kind === "fill" ? "#E7E5FF" : "#5546FF";
    refreshers.push(() => { bar.style.background = cur()[kind] ?? last; });
    b.onclick = (e) => {
        const r = b.getBoundingClientRect();
        const items = [];
        const pal = h("div", { class: "swatches", style: { padding: "8px", maxWidth: "260px" } }, ...COLORS.map((c) => { const x = h("button", { class: "sw", style: { background: c }, "aria-label": c, type: "button" }); x.onclick = () => { last = c; applyStyle({ [kind]: c }); closeMenus(); }; return x; }), h("button", { class: "sw none", type: "button", "aria-label": "None", onclick: () => { applyStyle({ [kind]: undefined }); closeMenus(); } }), h("label", { class: "sw custom", "aria-label": "Custom colour" }, "+", h("input", { type: "color", oninput: (ev) => { last = ev.target.value.toUpperCase(); applyStyle({ [kind]: last }); } })));
        void items;
        openMenu(r, []);
        const m = $("menu-layer").querySelector(".menu");
        m.append(pal);
        const mr = m.getBoundingClientRect();
        if (mr.right > innerWidth - 8)
            m.style.left = innerWidth - mr.width - 8 + "px";
        e.stopPropagation();
    };
    return b;
}
function bordersBtn() { const b = toolBtn(ICON.borders, "Borders", () => { }); b.onclick = (e) => { e.stopPropagation(); openMenu(b.getBoundingClientRect(), bordersItems()); }; b.setAttribute("aria-haspopup", "menu"); return b; }
function chartBtn() { const b = toolBtn(ICON.chart, "Insert chart", () => { }); b.onclick = (e) => { e.stopPropagation(); openMenu(b.getBoundingClientRect(), chartItems()); }; b.setAttribute("aria-haspopup", "menu"); return b; }
function buildToolbar() {
    const t = $("toolbar");
    t.replaceChildren();
    const vs = () => h("span", { class: "vs" });
    const nf = select([...FORMAT_PRESETS.map((p) => [p.fmt, p.label]), ["__custom", "Custom..."]], "nf", "Number format", (v) => { if (v === "__custom")
        customFormatDialog();
    else
        applyStyle({ fmt: v === "General" ? undefined : v }); }, shownFmt);
    t.append(toolBtn(ICON.undo, "Undo", undo), toolBtn(ICON.redo, "Redo", redo), vs(), select(FONTS.map((f) => [f, f]), "font", "Font", (v) => applyStyle({ font: v === "Inter" ? undefined : v }), () => cur().font ?? "Inter"), select(SIZES.map((s) => [String(s), String(s)]), "size", "Font size", (v) => applyStyle({ size: +v === 12 ? undefined : +v }), () => String(cur().size ?? 12)), vs(), toolBtn("", "Bold", () => applyStyle({}, "b"), { pressed: () => !!cur().b, text: "B" }), toolBtn("", "Italic", () => applyStyle({}, "i"), { pressed: () => !!cur().i, cls: "i", text: "I" }), toolBtn("", "Underline", () => applyStyle({}, "u"), { pressed: () => !!cur().u, cls: "u", text: "U" }), vs(), colorPicker("color", ICON.textColor, "Text colour"), colorPicker("fill", ICON.fillColor, "Fill colour"), bordersBtn(), vs(), toolBtn(ICON.left, "Align left", () => applyStyle({ h: cur().h === "left" ? undefined : "left" }), { pressed: () => cur().h === "left" }), toolBtn(ICON.center, "Align centre", () => applyStyle({ h: cur().h === "center" ? undefined : "center" }), { pressed: () => cur().h === "center" }), toolBtn(ICON.right, "Align right", () => applyStyle({ h: cur().h === "right" ? undefined : "right" }), { pressed: () => cur().h === "right" }), toolBtn(ICON.top, "Align top", () => applyStyle({ v: cur().v === "top" ? undefined : "top" }), { pressed: () => cur().v === "top" }), toolBtn(ICON.middle, "Align middle", () => applyStyle({ v: cur().v === "middle" ? undefined : "middle" }), { pressed: () => cur().v === "middle" }), toolBtn(ICON.bottom, "Align bottom", () => applyStyle({ v: cur().v === "bottom" ? undefined : "bottom" }), { pressed: () => cur().v === "bottom" }), toolBtn(ICON.wrap, "Wrap text", () => applyStyle({}, "wrap"), { pressed: () => !!cur().wrap }), toolBtn(ICON.merge, "Merge cells", mergeToggle, { pressed: () => !!book.mergeAt(book.sh, grid.ar, grid.ac) }), vs(), nf, toolBtn("", "Percent", () => applyStyle({ fmt: "0%" }), { text: "%" }), toolBtn("", "More decimals", () => decimals(1), { text: "+.0" }), toolBtn("", "Fewer decimals", () => decimals(-1), { text: "−.0" }), vs(), toolBtn(ICON.sort, "Sort A to Z", () => sortSel(true)), toolBtn(ICON.filter, "Filter", toggleFilter, { pressed: () => !!book.sh.af }), vs(), toolBtn(ICON.sigma, "AutoSum", autoSum), chartBtn());
}
function decimals(d) {
    const f = cur().fmt;
    let fmt = f && f !== "General" ? f : "0";
    const m = /0\.(0+)/.exec(fmt);
    if (d > 0)
        fmt = m ? fmt.replace(/0\.(0+)/, "0." + m[1] + "0") : fmt.replace(/0(?!.*0)/, "0.0");
    else if (m)
        fmt = m[1].length > 1 ? fmt.replace(/0\.(0+)/, "0." + m[1].slice(1)) : fmt.replace(/0\.0/, "0");
    if (!/[0#]/.test(fmt))
        fmt = "0.0";
    applyStyle({ fmt });
}
let sideBuilt = false, chartPanel = null;
const sideOpen = () => $("side").classList.contains("open");
function toggleSide(force) { const on = force ?? !sideOpen(); $("side").classList.toggle("open", on); localStorage.setItem("numera.side", on ? "1" : "0"); if (on && !sideBuilt)
    buildSide(); grid.resize(); refreshUI(); }
function section(title, ...kids) { return h("details", { class: "sec", open: "" }, h("summary", {}, title), ...kids); }
function buildSide() {
    sideBuilt = true;
    const s = $("side");
    s.replaceChildren(h("div", { class: "shead" }, "Properties", h("button", { class: "tb", "aria-label": "Close panel", onclick: () => toggleSide(false), html: ICON.close })));
    chartPanel = new ChartPanel({ book, grid, edit: chartEdit, live: chartLive, duplicate: chartDuplicate, remove: chartDelete, toast: (m) => toast(m), section });
    s.append(chartPanel.el);
    const toggles = (items) => h("div", { class: "row" }, ...items.map(([ic, lb, run, pr, cls]) => toolBtn(ic, lb, run, { pressed: pr, cls, text: ic.startsWith("<svg") ? undefined : ic })));
    const fs = select(FONTS.map((f) => [f, f]), "wide", "Font", (v) => applyStyle({ font: v === "Inter" ? undefined : v }), () => cur().font ?? "Inter");
    const sz = select(SIZES.map((x) => [String(x), String(x)]), "", "Font size", (v) => applyStyle({ size: +v === 12 ? undefined : +v }), () => String(cur().size ?? 12));
    const nf = select([...FORMAT_PRESETS.map((p) => [p.fmt, p.label]), ["__custom", "Custom..."]], "wide", "Number format", (v) => { if (v === "__custom")
        customFormatDialog();
    else
        applyStyle({ fmt: v === "General" ? undefined : v }); }, shownFmt);
    const sw = (kind) => {
        const wrap = h("div", { class: "swatches" });
        const list = ["", "#F5F6FA", "#E4E7F0", "#E7E5FF", "#9AA0B4", "#0B1020", "#FBE7C6", "#D3EEDD", "#F4D4D4"];
        list.forEach((c) => { const b = h("button", { class: "sw" + (c ? "" : " none"), type: "button", style: c ? { background: c } : {}, "aria-label": c ? "Fill " + c : "No fill" }); b.onclick = () => applyStyle({ fill: c || undefined }); refreshers.push(() => b.setAttribute("aria-pressed", String((cur()[kind] ?? "").toUpperCase() === c.toUpperCase()))); wrap.append(b); });
        wrap.append(h("label", { class: "sw custom", "aria-label": "Custom fill" }, "+", h("input", { type: "color", oninput: (e) => applyStyle({ fill: e.target.value.toUpperCase() }) })));
        return wrap;
    };
    s.append(section("Character", fs, h("div", { class: "row" }, sz, ...[["B", "Bold", "b", ""], ["I", "Italic", "i", "i"], ["U", "Underline", "u", "u"], ["S", "Strikethrough", "s", "s"]].map(([l, n, k, c]) => toolBtn("", n, () => applyStyle({}, k), { pressed: () => !!cur()[k], cls: c, text: l })))), section("Alignment", toggles([[ICON.left, "Align left", () => applyStyle({ h: cur().h === "left" ? undefined : "left" }), () => cur().h === "left"], [ICON.center, "Align centre", () => applyStyle({ h: cur().h === "center" ? undefined : "center" }), () => cur().h === "center"], [ICON.right, "Align right", () => applyStyle({ h: cur().h === "right" ? undefined : "right" }), () => cur().h === "right"],
        [ICON.top, "Align top", () => applyStyle({ v: cur().v === "top" ? undefined : "top" }), () => cur().v === "top"], [ICON.middle, "Align middle", () => applyStyle({ v: cur().v === "middle" ? undefined : "middle" }), () => cur().v === "middle"], [ICON.bottom, "Align bottom", () => applyStyle({ v: cur().v === "bottom" ? undefined : "bottom" }), () => cur().v === "bottom"]]), h("div", { class: "row" }, ...[["Wrap text", () => applyStyle({}, "wrap"), () => !!cur().wrap], ["Merge cells", mergeToggle, () => !!book.mergeAt(book.sh, grid.ar, grid.ac)]].map(([l, run, pr]) => { const b = h("button", { class: "btn", type: "button", onclick: run }, l); b.style.flex = "1"; refreshers.push(() => b.style.borderColor = pr() ? "var(--iris)" : ""); return b; }))), section("Number format", nf, h("div", { class: "row" }, toolBtn("", "Percent", () => applyStyle({ fmt: "0%" }), { text: "%" }), toolBtn("", "Thousands", () => applyStyle({ fmt: "#,##0.00" }), { text: "1,0" }), toolBtn("", "More decimals", () => decimals(1), { text: "+.0" }), toolBtn("", "Fewer decimals", () => decimals(-1), { text: "−.0" }))), section("Cell appearance", sw("fill"), h("div", { class: "row" }, toolBtn(ICON.borders, "All borders", () => borders("all")), toolBtn(ICON.borderOuter, "Outside borders", () => borders("outside")), toolBtn(ICON.borderNone, "Clear borders", () => borders("clear")), (() => { const m = toolBtn("", "More borders", () => { }, { text: "More" }); m.onclick = () => openMenu(m.getBoundingClientRect(), bordersItems()); return m; })())));
}
function buildRail() {
    const r = $("rail");
    r.replaceChildren(toolBtn(ICON.sliders, "Properties", () => toggleSide(), { pressed: sideOpen }), toolBtn("", "Insert function", functionDialog, { text: "fx", cls: "i" }), toolBtn(ICON.search, "Find and replace", findDialog));
}
function refreshUI() {
    grid.cv.render();
    chartPanel?.sync();
    const g = sel();
    nameEl.value = rngName(g);
    if (!grid.editing)
        formulaEl.value = book.raw(book.sh.id, grid.ar, grid.ac);
    refreshers.forEach((f) => f());
    stats();
    $("tabs").querySelectorAll(".tab").forEach((t, i) => t.setAttribute("aria-selected", String(i === book.active)));
}
function stats() {
    const st = $("stats");
    st.replaceChildren();
    if (editingNow && fnHint) {
        st.append(h("span", { class: "hint" }, h("b", {}, fnHint.name), fnHint.desc ? "  " + fnHint.desc : "", fnHint.argName ? "   " : "", fnHint.argName ? h("em", {}, fnHint.argName) : null, fnHint.argDesc ? ": " + fnHint.argDesc : ""));
        return;
    }
    if (editingNow) {
        st.append(h("span", {}, grid.editMode === "enter" ? "Enter" : "Edit"));
        return;
    }
    const g = sel();
    const rows = g.r2 - g.r1 + 1, cols = g.c2 - g.c1 + 1;
    if (rows * cols <= 1) {
        st.append(h("span", {}, "Ready"));
        return;
    }
    let sum = 0, n = 0, mn = Infinity, mx = -Infinity;
    const u = book.used(book.sh);
    const r2 = Math.min(g.r2, u.rows - 1), c2 = Math.min(g.c2, u.cols - 1);
    for (let r = g.r1; r <= r2; r++) {
        if (book.sh.hidden.has(r))
            continue;
        for (let c = g.c1; c <= c2; c++) {
            const v = book.value(book.sh.id, r, c);
            if (typeof v === "number") {
                sum += v;
                n++;
                if (v < mn)
                    mn = v;
                if (v > mx)
                    mx = v;
            }
        }
    }
    const f = (x) => formatValue(x, "#,##0.####").text;
    const sub = (l, v) => h("span", {}, l + " ", h("b", {}, v));
    if (n)
        st.append(sub("Sum", f(sum)), sub("Average", f(sum / n)), sub("Count", String(n)), sub("Min", f(mn)), sub("Max", f(mx)));
    else
        st.append(h("span", {}, "Ready"));
    st.append(h("span", {}, rngName(g) + ", " + (g.r2 >= grid.nRows - 1 && g.r1 === 0 ? "all" : rows) + "R x " + (g.c2 >= grid.nCols - 1 && g.c1 === 0 ? "all" : cols) + "C"));
    if (book.sh.hidden.size)
        st.append(h("span", {}, book.sh.hidden.size + " rows hidden"));
}
function setZoom(z) { grid.setZoom(z); $("zoom").value = String(Math.round(grid.zoom * 100)); $("zlabel").textContent = Math.round(grid.zoom * 100) + "%"; }
$("zoom").addEventListener("input", (e) => setZoom(+e.target.value / 100));
$("zin").addEventListener("click", () => setZoom(grid.zoom + 0.1));
$("zout").addEventListener("click", () => setZoom(grid.zoom - 0.1));
formulaEl.addEventListener("focus", () => { if (!grid.editing)
    grid.startEdit(undefined, false); });
formulaEl.addEventListener("input", () => { if (!grid.editing)
    grid.startEdit(undefined, false); grid.setEditorText(formulaEl.value); });
formulaEl.addEventListener("keydown", (e) => { if (e.key === "Enter") {
    e.preventDefault();
    grid.setEditorText(formulaEl.value);
    if (grid.endEdit(true, 1, 0))
        grid.scroller.focus();
}
else if (e.key === "Escape") {
    grid.endEdit(false, 0, 0);
    formulaEl.blur();
    grid.scroller.focus();
} });
nameEl.addEventListener("keydown", (e) => { if (e.key === "Enter") {
    if (goTo(nameEl.value))
        grid.scroller.focus();
} if (e.key === "Escape") {
    refreshUI();
    grid.scroller.focus();
} });
nameEl.addEventListener("focus", () => nameEl.select());
$("fx").innerHTML = '<i class="fxi">fx</i>';
$("fx").addEventListener("click", functionDialog);
$("autosum").innerHTML = ICON.sigma;
$("autosum").addEventListener("click", autoSum);
$("coffee").innerHTML = ICON.coffee;
const theme = () => localStorage.getItem("numera.theme") || "system";
function setTheme(t) { localStorage.setItem("numera.theme", t); applyTheme(); }
function applyTheme() {
    const t = theme();
    const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    grid.setTheme(dark);
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => (m.content = dark ? "#0B1020" : "#FFFFFF"));
    $("logo").src = dark ? "icons/aeramyd-numera-mark-for-dark-backgrounds.svg" : "icons/aeramyd-numera-mark-for-light-backgrounds.svg";
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (theme() === "system")
    applyTheme(); });
let deferred = null;
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; });
async function installApp() {
    if (standalone) {
        toast("Already installed on this device");
        return;
    }
    if (deferred) {
        deferred.prompt();
        await deferred.userChoice;
        deferred = null;
        return;
    }
    const li = (t) => h("li", {}, t);
    dialog({ title: "Install Æramyd Numera", body: h("div", { style: { color: "var(--fg)" } }, h("p", {}, isApple ? "On iPad or iPhone, use Safari:" : "iPad and iPhone have no install button, so use Safari:"), h("ol", { style: { margin: "0 0 10px", paddingLeft: "20px" } }, li("Tap the Share button."), li("Choose Add to Home Screen."), li("Tap Add.")), h("p", {}, "On Chrome or Edge for desktop and Android, use the install icon in the address bar, or the browser menu, then Install app.")), buttons: [{ label: "Got it", primary: true }] });
}
const coffeeBtn = $("coffee"), coffeeCard = $("coffee-card");
let spAmount = 3, ppBox = $("sp-pay"), ppDrawn = false;
const spErr = $("sp-err"), spOther = $("sp-other");
const spValue = () => (spAmount === "other" ? validAmount(spOther.value) : spAmount);
const spBad = () => { spErr.textContent = "Please enter at least $1."; spErr.hidden = false; spOther.focus(); };
function spChoose(v) {
    spAmount = v === "other" ? "other" : +v;
    spErr.hidden = true;
    coffeeCard.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-checked", String(c.dataset.amt === v)));
    $("sp-other-wrap").hidden = v !== "other";
    if (v === "other")
        spOther.focus();
}
coffeeCard.querySelectorAll(".chip").forEach((c) => c.addEventListener("click", () => spChoose(c.dataset.amt)));
spOther.addEventListener("input", () => { spErr.hidden = validAmount(spOther.value) !== null || !spOther.value; if (!spErr.hidden)
    spErr.textContent = "Please enter at least $1."; });
function applySupporter() { coffeeBtn.hidden = isSupporter() && coffeeCard.hidden; }
function closeCoffee() { coffeeCard.hidden = true; coffeeBtn.setAttribute("aria-expanded", "false"); $("sp-main").hidden = false; $("sp-thanks").hidden = true; applySupporter(); }
function openCoffee() {
    if (isSupporter())
        return;
    closeMenus();
    $("sp-main").hidden = false;
    $("sp-thanks").hidden = true;
    spErr.hidden = true;
    coffeeBtn.hidden = false;
    const r = coffeeBtn.getBoundingClientRect();
    coffeeCard.hidden = false;
    coffeeBtn.setAttribute("aria-expanded", "true");
    coffeeCard.style.top = r.bottom + 10 + "px";
    coffeeCard.style.left = Math.max(8, Math.min(innerWidth - 280, r.right - 272)) + "px";
    if (!ppDrawn || !navigator.onLine) {
        ppDrawn = true;
        void renderPayPal(ppBox, spValue, spBad, () => { $("sp-txid").textContent = supporterTx(); $("sp-main").hidden = true; $("sp-thanks").hidden = false; $("sp-done").focus(); }).then(() => { if (!navigator.onLine)
            ppDrawn = false; });
    }
}
coffeeBtn.addEventListener("click", (e) => { e.stopPropagation(); if (!coffeeCard.hidden)
    closeCoffee();
else
    openCoffee(); });
document.addEventListener("pointerdown", (e) => { if (!coffeeCard.hidden && $("sp-thanks").hidden && !coffeeCard.contains(e.target) && !coffeeBtn.contains(e.target))
    closeCoffee(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && !coffeeCard.hidden) {
    closeCoffee();
    coffeeBtn.focus();
} });
$("sp-done").addEventListener("click", closeCoffee);
$("sp-copy").addEventListener("click", async () => { try {
    await navigator.clipboard.writeText($("sp-txid").textContent || "");
    toast("Copied");
}
catch {
    toast("Select the ID and copy it");
} });
$("sp-restore").addEventListener("click", () => { closeCoffee(); restoreDialog(); });
function showSupport() { openCoffee(); }
function restoreDialog() {
    const email = h("input", { type: "email", autocomplete: "email", spellcheck: "false", "aria-label": "PayPal email" });
    const tx = h("input", { type: "text", autocomplete: "off", spellcheck: "false", "aria-label": "Transaction ID" });
    const err = h("p", { class: "sp-err", role: "alert", hidden: "" });
    dialog({ title: "Restore purchase", body: h("div", { class: "sp-restore" }, h("label", {}, "PayPal email", email), h("label", {}, "Transaction ID", tx), err), buttons: [{ label: "Cancel" }, { label: "Restore", primary: true, run: (close) => {
                    err.hidden = true;
                    restorePurchase(email.value, tx.value).then(() => { close(); applySupporter(); toast("Purchase restored. Thank you."); }, (e) => { err.textContent = e.message; err.hidden = false; });
                    return false;
                } }] });
}
const setOnline = () => { const o = $("offline"); if (o)
    o.textContent = navigator.onLine ? "Ready offline" : "Offline"; };
addEventListener("online", setOnline);
addEventListener("offline", setOnline);
setOnline();
if ("serviceWorker" in navigator && location.protocol !== "file:")
    navigator.serviceWorker.register("sw.js").catch(() => { });
window.launchQueue?.setConsumer?.(async (p) => { const hd = p.files?.[0]; if (hd)
    await loadFile(await hd.getFile(), hd); });
addEventListener("beforeunload", () => { if (dirty) {
    try {
        kvSet("current", { snapshot: book.snapshot(), at: Date.now() });
    }
    catch { }
} });
addEventListener("pagehide", () => { if (dirty)
    kvSet("current", { snapshot: book.snapshot(), at: Date.now() }); });
addEventListener("keydown", (e) => { if (e.key === "Escape")
    closeMenus(); });
async function boot() {
    buildMenubar();
    buildToolbar();
    buildRail();
    applyTheme();
    await initSupport();
    applySupporter();
    const saved = await kvGet("current");
    if (saved?.snapshot) {
        try {
            book.restore(saved.snapshot);
            if (saved.hasHandle)
                fileHandle = (await kvGet("handle")) ?? null;
            $("docname").value = book.name;
        }
        catch (e) {
            console.warn("restore failed", e);
        }
    }
    if (localStorage.getItem("numera.side") === "1" && innerWidth > 900)
        toggleSide(true);
    grid.relayout();
    grid.resize();
    buildTabs();
    refreshUI();
    grid.scroller.focus({ preventScroll: true });
    dirty = false;
    lastSavedFile = true;
    if (!saved?.snapshot)
        seedDemo();
}
function seedDemo() { }
const w = window;
w.__numera = { book, grid, mutate, setZoom, undo, redo, loadFile, exportBytes, undoStack, redoStack,
    pagesFor: (o) => { const u = book.used(book.sh); return buildPages(book, book.sh, chartExtent(book.sh, { r1: 0, c1: 0, r2: Math.max(0, u.rows - 1), c2: Math.max(0, u.cols - 1) }), { ...DEFAULT_PRINT, ...o }); } };
boot();
