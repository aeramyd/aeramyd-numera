import { addCharts, readCharts } from "./chartxml.js";
import { errCode, newMeta, colName, colIndex, DEF_COL, DEF_ROW } from "./model.js";
const THEME = ["FFFFFF", "000000", "E7E6E6", "44546A", "4472C4", "ED7D31", "A5A5A5", "FFC000", "5B9BD5", "70AD47"];
function tint(hex, t) {
    const ch = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return "#" + ch.map((v) => { const n = t < 0 ? v * (1 + t) : v + (255 - v) * t; return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"); }).join("").toUpperCase();
}
function color(c) {
    if (!c)
        return undefined;
    if (c.argb && c.argb.length === 8) {
        return "#" + c.argb.slice(2).toUpperCase();
    }
    if (typeof c.theme === "number" && THEME[c.theme])
        return tint(THEME[c.theme], c.tint || 0);
    return undefined;
}
const argb = (hex) => ({ argb: "FF" + hex.replace("#", "").toUpperCase() });
const LINES = { thin: "thin", hair: "dotted", dotted: "dotted", dashed: "dashed", dashDot: "dashed", dashDotDot: "dashed", mediumDashed: "dashed", mediumDashDot: "dashed", mediumDashDotDot: "dashed", slantDashDot: "dashed", medium: "medium", thick: "thick", double: "double" };
const edgeIn = (e) => { if (!e?.style || !LINES[e.style])
    return undefined; const c = color(e.color); return c && c !== "#000000" ? { s: LINES[e.style], c } : { s: LINES[e.style] }; };
const edgeOut = (e) => ({ style: e.s, color: argb(e.c ?? "#1E2438") });
const looksParsable = (s) => /^[\s=+\-.$€£₱%\d]/.test(s) || /^(true|false)$/i.test(s.trim()) || /\d.*[/:-].*\d/.test(s);
export async function importInto(book, buf, fileName) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const data = {};
    const metas = [];
    const names = [];
    const orig = new Map();
    wb.eachSheet((ws) => {
        if (ws.state && ws.state !== "visible")
            return;
        let name = String(ws.name).slice(0, 31);
        while (names.includes(name))
            name += "_";
        names.push(name);
        const m = newMeta(-1, name);
        const rows = [];
        ws.eachRow({ includeEmpty: false }, (row, rn) => {
            if (row.hidden)
                m.hidden.add(rn - 1);
            if (row.height && Math.abs(row.height / 0.75 - DEF_ROW) > 1.5)
                m.rowH[rn - 1] = Math.round(row.height / 0.75);
            row.eachCell({ includeEmpty: true }, (cell, cn) => {
                const r = rn - 1, c = cn - 1;
                let v = cell.value;
                let out = null;
                if (v !== null && v !== undefined) {
                    if (v instanceof Date)
                        out = v.getTime() / 86400000 + 25569;
                    else if (typeof v === "object") {
                        if ("formula" in v || "sharedFormula" in v) {
                            const f = cell.formula;
                            const res = v.result;
                            if (f)
                                out = "=" + f;
                            else
                                out = res instanceof Date ? res.getTime() / 86400000 + 25569 : res ?? null;
                        }
                        else if (v.richText)
                            out = v.richText.map((t) => t.text).join("");
                        else if (v.text !== undefined)
                            out = typeof v.text === "object" && v.text.richText ? v.text.richText.map((t) => t.text).join("") : String(v.text);
                        else if (v.error)
                            out = String(v.error);
                    }
                    else
                        out = v;
                    if (typeof out === "string" && !out.startsWith("=") || (typeof v === "object" && v && "formula" in v === false && typeof out === "string" && out.startsWith("="))) {
                        if (typeof out === "string" && looksParsable(out))
                            out = "'" + out;
                    }
                }
                if (out !== null) {
                    (rows[r] ??= [])[c] = out;
                }
                const st = {};
                const f = cell.font;
                if (f) {
                    if (f.bold)
                        st.b = true;
                    if (f.italic)
                        st.i = true;
                    if (f.underline)
                        st.u = true;
                    if (f.strike)
                        st.s = true;
                    const col = color(f.color);
                    if (col && col !== "#000000")
                        st.color = col;
                    if (f.size && f.size !== 11)
                        st.size = f.size;
                    if (f.name && !/^(calibri|aptos|inter)/i.test(f.name))
                        st.font = f.name;
                }
                const fl = cell.fill;
                if (fl && fl.type === "pattern" && fl.pattern === "solid") {
                    const col = color(fl.fgColor);
                    if (col && col !== "#FFFFFF")
                        st.fill = col;
                }
                const al = cell.alignment;
                if (al) {
                    if (al.horizontal === "left" || al.horizontal === "center" || al.horizontal === "right")
                        st.h = al.horizontal;
                    if (al.vertical === "top" || al.vertical === "bottom")
                        st.v = al.vertical;
                    else if (al.vertical === "middle" || al.vertical === "center")
                        st.v = "middle";
                    if (al.wrapText)
                        st.wrap = true;
                }
                const bd = cell.border;
                if (bd) {
                    const o = {};
                    const T = edgeIn(bd.top), B = edgeIn(bd.bottom), L = edgeIn(bd.left), R = edgeIn(bd.right);
                    if (T)
                        o.t = T;
                    if (B)
                        o.b = B;
                    if (L)
                        o.l = L;
                    if (R)
                        o.r = R;
                    if (Object.keys(o).length)
                        st.bd = o;
                }
                if (v && typeof v === "object" && typeof v.hyperlink === "string")
                    st.lk = v.hyperlink;
                const nf = cell.numFmt;
                if (nf && nf !== "General")
                    st.fmt = nf;
                if (Object.keys(st).length)
                    m.styles.set(r + "," + c, st);
            });
        });
        const cols = ws.columnCount || 0;
        for (let c = 1; c <= cols; c++) {
            const col = ws.getColumn(c);
            if (col.hidden)
                m.colW[c - 1] = 0.01 * 0 + 2;
            else if (col.width && Math.abs(col.width * 7 + 5 - DEF_COL) > 2)
                m.colW[c - 1] = Math.round(col.width * 7 + 5);
        }
        for (const mg of ws.model.merges || []) {
            const [a, b] = String(mg).split(":");
            const pa = /([A-Z]+)(\d+)/.exec(a), pb = /([A-Z]+)(\d+)/.exec(b || a);
            if (pa && pb) {
                const ci = (s) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
                m.merges.push({ r1: +pa[2] - 1, c1: ci(pa[1]), r2: +pb[2] - 1, c2: ci(pb[1]) });
            }
        }
        const tc = color(ws.properties?.tabColor);
        if (tc)
            m.tabColor = tc;
        const afr = ws.autoFilter;
        if (afr) {
            let a, b;
            if (typeof afr === "string") {
                const [x, y] = afr.split(":");
                a = /^([A-Z]+)(\d+)$/.exec(x);
                b = /^([A-Z]+)(\d+)$/.exec(y || x);
            }
            else if (afr.from && afr.to) {
                const f = (z) => (typeof z === "string" ? /^([A-Z]+)(\d+)$/.exec(z) : [0, colName((z.column ?? z.col) - 1), String(z.row)]);
                a = f(afr.from);
                b = f(afr.to);
            }
            if (a && b)
                m.af = { r1: +a[2] - 1, c1: colIndex(a[1]), r2: +b[2] - 1, c2: colIndex(b[1]), cols: {} };
        }
        const v0 = (ws.views && ws.views[0]) || {};
        if (v0.state === "frozen") {
            m.freezeC = v0.xSplit || 0;
            m.freezeR = v0.ySplit || 0;
        }
        for (let r = 0; r < rows.length; r++)
            if (rows[r])
                for (let c = 0; c < rows[r].length; c++)
                    if (rows[r][c] === undefined)
                        rows[r][c] = null;
        for (let r = 0; r < rows.length; r++)
            rows[r] = rows[r] ?? [];
        data[name] = rows;
        metas.push(m);
        orig.set(String(ws.name), m);
    });
    if (!metas.length) {
        data["Sheet1"] = [];
        metas.push(newMeta(-1, "Sheet1"));
    }
    book.hf = HyperFormula.buildFromSheets(data, { licenseKey: "gpl-v3", dateFormats: ["MM/DD/YYYY", "MM/DD/YY", "YYYY-MM-DD", "D MMM YYYY"], timeFormats: ["hh:mm", "hh:mm:ss.sss"] });
    metas.forEach((m) => (m.id = book.hf.getSheetId(m.name)));
    book.sheets = metas;
    book.active = 0;
    book.name = fileName;
    const rc = readCharts(new Uint8Array(buf), (n) => orig.get(n));
    for (const f of rc.found) {
        const m = orig.get(f.sheet);
        if (f.chart.dataSheet)
            f.chart.dataSheet = orig.get(f.chart.dataSheet)?.name ?? f.chart.dataSheet;
        m.charts.push(f.chart);
    }
    return { skippedCharts: rc.skipped };
}
export async function exportXlsx(book) {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Æramyd Numera";
    wb.created = new Date();
    for (const sh of book.sheets) {
        const ws = wb.addWorksheet(sh.name, { views: sh.freezeR || sh.freezeC ? [{ state: "frozen", xSplit: sh.freezeC, ySplit: sh.freezeR }] : [], properties: sh.tabColor ? { tabColor: argb(sh.tabColor) } : {} });
        if (sh.af)
            ws.autoFilter = colName(sh.af.c1) + (sh.af.r1 + 1) + ":" + colName(sh.af.c2) + (sh.af.r2 + 1);
        const u = book.used(sh);
        for (let r = 0; r < u.rows; r++)
            for (let c = 0; c < u.cols; c++) {
                const k = r + "," + c, st = sh.styles.get(k), a = { sheet: sh.id, row: r, col: c };
                const cell = ws.getCell(r + 1, c + 1);
                const f = book.hf.getCellFormula(a), v = book.hf.getCellValue(a);
                const isErr = v && typeof v === "object";
                if (f && isErr && v.type === "ERROR")
                    cell.value = f;
                else if (f)
                    cell.value = { formula: f.slice(1), result: isErr ? { error: errCode(v) } : v ?? undefined };
                else if (v !== null && v !== undefined)
                    cell.value = isErr ? { error: errCode(v) } : v;
                if (st?.lk && cell.value !== null && cell.value !== undefined && typeof cell.value !== "object")
                    cell.value = { text: String(cell.value), hyperlink: st.lk };
                if (st) {
                    const font = { name: st.font ?? "Calibri", size: st.size ?? 11 };
                    if (st.b)
                        font.bold = true;
                    if (st.i)
                        font.italic = true;
                    if (st.u)
                        font.underline = true;
                    if (st.s)
                        font.strike = true;
                    if (st.color)
                        font.color = argb(st.color);
                    cell.font = font;
                    if (st.fill)
                        cell.fill = { type: "pattern", pattern: "solid", fgColor: argb(st.fill) };
                    if (st.h || st.v || st.wrap)
                        cell.alignment = { horizontal: st.h, vertical: st.v, wrapText: st.wrap || undefined };
                    if (st.bd) {
                        const e = (sd) => (st.bd[sd] ? edgeOut(st.bd[sd]) : undefined);
                        cell.border = { top: e("t"), bottom: e("b"), left: e("l"), right: e("r") };
                    }
                    if (st.fmt && st.fmt !== "General")
                        cell.numFmt = st.fmt;
                }
            }
        for (const [c, w] of Object.entries(sh.colW))
            ws.getColumn(+c + 1).width = Math.max(0.5, (w - 5) / 7);
        for (const [r, h] of Object.entries(sh.rowH))
            ws.getRow(+r + 1).height = h * 0.75;
        for (const r of sh.hidden)
            ws.getRow(r + 1).hidden = true;
        for (const m of sh.merges)
            ws.mergeCells(m.r1 + 1, m.c1 + 1, m.r2 + 1, m.c2 + 1);
    }
    return addCharts(new Uint8Array(await wb.xlsx.writeBuffer()), book);
}
