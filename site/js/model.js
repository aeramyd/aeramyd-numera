import { formatValue, isDateFormat } from "./numfmt.js";
import { parseDateInput, deviceDateOrder } from "./dates.js";
export const newChartId = () => "c" + Math.random().toString(36).slice(2, 9);
export const DEF_COL = 96, DEF_ROW = 26;
export const colName = (c) => { let s = ""; c++; while (c > 0) {
    const m = (c - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    c = Math.floor((c - 1) / 26);
} return s; };
export const colIndex = (s) => { let n = 0; for (const ch of s.toUpperCase())
    n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
export const addrName = (r, c) => colName(c) + (r + 1);
export const rngName = (g) => (g.r1 === g.r2 && g.c1 === g.c2 ? addrName(g.r1, g.c1) : addrName(g.r1, g.c1) + ":" + addrName(g.r2, g.c2));
export function parseAddr(s) {
    const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(s.trim());
    return m ? { r: +m[2] - 1, c: colIndex(m[1]) } : null;
}
export function parseRange(s) {
    const [a, b] = s.split(":");
    const p = parseAddr(a);
    if (!p)
        return null;
    const q = b ? parseAddr(b) : p;
    if (!q)
        return null;
    return { r1: Math.min(p.r, q.r), c1: Math.min(p.c, q.c), r2: Math.max(p.r, q.r), c2: Math.max(p.c, q.c) };
}
export const norm = (a) => ({ r1: Math.min(a.r1, a.r2), c1: Math.min(a.c1, a.c2), r2: Math.max(a.r1, a.r2), c2: Math.max(a.c1, a.c2) });
export function newMeta(id, name) {
    return { id, name, charts: [], styles: new Map(), merges: [], colW: {}, rowH: {}, hidden: new Set(), freezeR: 0, freezeC: 0, af: null, afh: new Set() };
}
const HF_CONFIG = { licenseKey: "gpl-v3", useColumnIndex: false, maxRows: 100000, maxColumns: 1000, dateFormats: ["MM/DD/YYYY", "MM/DD/YY", "YYYY-MM-DD", "D MMM YYYY"], timeFormats: ["hh:mm", "hh:mm:ss.sss"] };
export function errCode(v) {
    switch (v?.type) {
        case "NAME": return "#NAME?";
        case "VALUE": return "#VALUE!";
        case "DIV_BY_ZERO": return "#DIV/0!";
        case "REF": return "#REF!";
        case "NA": return "#N/A";
        case "NUM": return "#NUM!";
        case "NULL": return "#NULL!";
        case "SPILL": return "#SPILL!";
        case "CYCLE": return "#REF!";
        default: return "#VALUE!";
    }
}
export class Book {
    hf;
    sheets = [];
    active = 0;
    name = "Untitled.xlsx";
    constructor() { this.reset(); }
    reset() {
        this.hf = HyperFormula.buildEmpty(HF_CONFIG);
        const nm = "Sheet1";
        this.hf.addSheet(nm);
        this.sheets = [newMeta(this.hf.getSheetId(nm), nm)];
        this.active = 0;
    }
    get sh() { return this.sheets[this.active]; }
    value(id, r, c) { return this.hf.getCellValue({ sheet: id, row: r, col: c }); }
    raw(id, r, c) {
        const a = { sheet: id, row: r, col: c };
        const f = this.hf.getCellFormula(a);
        if (f)
            return f;
        const v = this.hf.getCellSerialized(a);
        if (v === null || v === undefined)
            return "";
        if (typeof v === "boolean")
            return v ? "TRUE" : "FALSE";
        const st = this.sheets.find((s) => s.id === id)?.styles.get(r + "," + c);
        if (typeof v === "number" && st?.fmt && isDateFormat(st.fmt))
            return formatValue(v, st.fmt).text;
        return String(v);
    }
    isFormula(id, r, c) { return this.hf.doesCellHaveFormula({ sheet: id, row: r, col: c }); }
    cell(sh, r, c) {
        const v = this.value(sh.id, r, c);
        if (v === null || v === undefined)
            return { text: "", num: false, err: false };
        if (typeof v === "object")
            return { text: errCode(v), num: false, err: true };
        const st = sh.styles.get(r + "," + c);
        const f = formatValue(v, st?.fmt);
        return { text: f.text, color: f.color, num: typeof v === "number", err: false };
    }
    formulaProblem(text) {
        if (!text.startsWith("=") || this.hf.validateFormula(text))
            return null;
        let depth = 0, q = false;
        for (const ch of text) {
            if (ch === '"')
                q = !q;
            else if (!q) {
                if (ch === "(")
                    depth++;
                else if (ch === ")")
                    depth--;
            }
        }
        if (q)
            return "This formula has a quote that is not closed. Fix it, or press Esc to cancel.";
        if (depth > 0)
            return "This formula is missing a closing parenthesis. Fix it, or press Esc to cancel.";
        if (depth < 0)
            return "This formula has an extra closing parenthesis. Fix it, or press Esc to cancel.";
        return "This formula is not complete or has a typo. Fix it, or press Esc to cancel.";
    }
    dateOrder = deviceDateOrder();
    textFormat(sh, k) { return sh.styles.get(k)?.fmt === "@"; }
    setRaw(sh, r, c, text) {
        const a = { sheet: sh.id, row: r, col: c };
        const k = r + "," + c;
        const dt = text !== "" && !this.textFormat(sh, k) ? parseDateInput(text, this.dateOrder) : null;
        if (dt) {
            this.hf.setCellContents(a, dt.serial);
            const st = sh.styles.get(k);
            if (!st?.fmt || !isDateFormat(st.fmt))
                sh.styles.set(k, { ...(st || {}), fmt: dt.fmt });
            return;
        }
        this.hf.setCellContents(a, text === "" ? null : text);
        if (text !== "" && !text.startsWith("=")) {
            const t = this.hf.getCellValueDetailedType(a);
            const st = sh.styles.get(k);
            if (!st?.fmt && /DATE|TIME|PERCENT|CURRENCY/.test(t)) {
                const f = this.hf.getCellValueFormat(a);
                if (f)
                    sh.styles.set(k, { ...(st || {}), fmt: f });
            }
        }
    }
    used(sh) {
        const d = this.hf.getSheetDimensions(sh.id);
        let rows = d.height, cols = d.width;
        for (const k of sh.styles.keys()) {
            const [r, c] = k.split(",").map(Number);
            if (r + 1 > rows)
                rows = r + 1;
            if (c + 1 > cols)
                cols = c + 1;
        }
        return { rows, cols };
    }
    style(sh, r, c) { return sh.styles.get(r + "," + c); }
    patch(sh, g, p) {
        const u = this.used(sh);
        const r2 = Math.min(g.r2, Math.max(u.rows + 50, g.r1 + 200)), c2 = Math.min(g.c2, Math.max(u.cols + 10, g.c1 + 60));
        for (let r = g.r1; r <= r2; r++)
            for (let c = g.c1; c <= c2; c++) {
                const k = r + "," + c;
                const n = { ...(sh.styles.get(k) || {}) };
                for (const [key, val] of Object.entries(p)) {
                    if (val === undefined || val === false || val === "")
                        delete n[key];
                    else
                        n[key] = val;
                }
                if (Object.keys(n).length)
                    sh.styles.set(k, n);
                else
                    sh.styles.delete(k);
            }
    }
    clearStyle(sh, g) { for (let r = g.r1; r <= g.r2; r++)
        for (let c = g.c1; c <= g.c2; c++)
            sh.styles.delete(r + "," + c); }
    mergeAt(sh, r, c) { return sh.merges.find((m) => r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2); }
    merge(sh, g) {
        if (g.r1 === g.r2 && g.c1 === g.c2)
            return;
        sh.merges = sh.merges.filter((m) => m.r2 < g.r1 || m.r1 > g.r2 || m.c2 < g.c1 || m.c1 > g.c2);
        for (let r = g.r1; r <= g.r2; r++)
            for (let c = g.c1; c <= g.c2; c++)
                if (r !== g.r1 || c !== g.c1)
                    this.hf.setCellContents({ sheet: sh.id, row: r, col: c }, null);
        sh.merges.push({ ...g });
    }
    unmerge(sh, g) { sh.merges = sh.merges.filter((m) => m.r2 < g.r1 || m.r1 > g.r2 || m.c2 < g.c1 || m.c1 > g.c2); }
    addSheet() {
        let n = this.sheets.length + 1, nm = "Sheet" + n;
        while (this.sheets.some((s) => s.name === nm))
            nm = "Sheet" + ++n;
        this.hf.addSheet(nm);
        this.sheets.push(newMeta(this.hf.getSheetId(nm), nm));
        this.active = this.sheets.length - 1;
        return this.active;
    }
    renameSheet(i, name) {
        name = name.trim();
        if (!name || this.sheets.some((s, j) => j !== i && s.name.toLowerCase() === name.toLowerCase()) || /[\\/?*[\]:]/.test(name))
            return false;
        const old = this.sheets[i].name;
        this.hf.renameSheet(this.sheets[i].id, name);
        this.sheets[i].name = name;
        for (const sh of this.sheets)
            for (const c of sh.charts)
                if ((c.dataSheet ?? sh.name) === old)
                    c.dataSheet = name === sh.name ? undefined : name;
        return true;
    }
    removeSheet(i) {
        if (this.sheets.length < 2)
            return;
        this.hf.removeSheet(this.sheets[i].id);
        this.sheets.splice(i, 1);
        this.active = Math.min(this.active, this.sheets.length - 1);
    }
    duplicateSheet(i) {
        const s = this.sheets[i];
        let nm = s.name + " copy", n = 2;
        while (this.sheets.some((x) => x.name === nm))
            nm = s.name + " copy " + n++;
        const data = this.hf.getSheetSerialized(s.id);
        this.hf.addSheet(nm);
        const id = this.hf.getSheetId(nm);
        this.hf.setSheetContent(id, data);
        const m = newMeta(id, nm);
        m.styles = new Map([...s.styles].map(([k, v]) => [k, { ...v }]));
        m.merges = s.merges.map((g) => ({ ...g }));
        m.colW = { ...s.colW };
        m.rowH = { ...s.rowH };
        m.freezeR = s.freezeR;
        m.freezeC = s.freezeC;
        m.hidden = new Set(s.hidden);
        m.afh = new Set(s.afh);
        m.af = s.af ? JSON.parse(JSON.stringify(s.af)) : null;
        m.tabColor = s.tabColor;
        m.printArea = s.printArea ? { ...s.printArea } : null;
        m.charts = s.charts.map((c) => ({ ...JSON.parse(JSON.stringify(c)), id: newChartId() }));
        this.sheets.splice(i + 1, 0, m);
        this.active = i + 1;
    }
    moveSheet(i, to) { if (to < 0 || to >= this.sheets.length)
        return; const [s] = this.sheets.splice(i, 1); this.sheets.splice(to, 0, s); this.active = to; }
    snapshot() {
        return JSON.stringify({
            name: this.name, active: this.active,
            sheets: this.sheets.map((s) => ({
                name: s.name, cells: this.hf.getSheetSerialized(s.id), styles: [...s.styles], merges: s.merges, colW: s.colW, rowH: s.rowH,
                hidden: [...s.hidden], fr: s.freezeR, fc: s.freezeC, af: s.af, afh: [...s.afh], tc: s.tabColor ?? null, pa: s.printArea ?? null, ch: s.charts,
            })),
        });
    }
    restore(json) {
        const d = JSON.parse(json);
        const sheetsData = {};
        for (const s of d.sheets)
            sheetsData[s.name] = s.cells.map((row) => row.map((x) => (x === undefined ? null : x)));
        this.hf = HyperFormula.buildFromSheets(sheetsData, HF_CONFIG);
        this.sheets = d.sheets.map((s) => {
            const m = newMeta(this.hf.getSheetId(s.name), s.name);
            m.styles = new Map(s.styles.map(([k, v]) => [k, upgradeStyle(v)]));
            m.merges = s.merges;
            m.colW = s.colW;
            m.rowH = s.rowH;
            m.hidden = new Set(s.hidden);
            m.freezeR = s.fr;
            m.freezeC = s.fc;
            m.af = s.af ?? null;
            m.afh = new Set(s.afh ?? []);
            m.tabColor = s.tc ?? undefined;
            m.printArea = s.pa ?? null;
            m.charts = s.ch ?? [];
            return m;
        });
        this.name = d.name;
        this.active = Math.min(d.active ?? 0, this.sheets.length - 1);
    }
}
export function upgradeStyle(st) {
    if (st && (st.bt || st.bb || st.bl || st.br)) {
        const e = { s: "thin" };
        st.bd = { ...(st.bd || {}), ...(st.bt ? { t: e } : {}), ...(st.bb ? { b: e } : {}), ...(st.bl ? { l: e } : {}), ...(st.br ? { r: e } : {}) };
    }
    if (st) {
        delete st.bt;
        delete st.bb;
        delete st.bl;
        delete st.br;
    }
    return st;
}
const OPP = { t: "b", b: "t", l: "r", r: "l" };
const NEXT = { t: [-1, 0], b: [1, 0], l: [0, -1], r: [0, 1] };
export function setEdge(sh, r, c, side, edge) {
    const put = (rr, cc, sd) => {
        if (rr < 0 || cc < 0)
            return;
        const k = rr + "," + cc, st = { ...(sh.styles.get(k) || {}) }, bd = { ...(st.bd || {}) };
        if (edge)
            bd[sd] = { ...edge };
        else
            delete bd[sd];
        if (Object.keys(bd).length)
            st.bd = bd;
        else
            delete st.bd;
        if (Object.keys(st).length)
            sh.styles.set(k, st);
        else
            sh.styles.delete(k);
    };
    put(r, c, side);
    put(r + NEXT[side][0], c + NEXT[side][1], OPP[side]);
}
export function applyBorders(sh, g, kind, line = "thin", color) {
    const E = (s = line) => (color ? { s, c: color } : { s });
    const edge = (r, c, side, e) => setEdge(sh, r, c, side, e);
    const top = (e) => { for (let c = g.c1; c <= g.c2; c++)
        edge(g.r1, c, "t", e); };
    const bottom = (e) => { for (let c = g.c1; c <= g.c2; c++)
        edge(g.r2, c, "b", e); };
    const left = (e) => { for (let r = g.r1; r <= g.r2; r++)
        edge(r, g.c1, "l", e); };
    const right = (e) => { for (let r = g.r1; r <= g.r2; r++)
        edge(r, g.c2, "r", e); };
    const inV = (e) => { for (let r = g.r1; r <= g.r2; r++)
        for (let c = g.c1; c < g.c2; c++)
            edge(r, c, "r", e); };
    const inH = (e) => { for (let r = g.r1; r < g.r2; r++)
        for (let c = g.c1; c <= g.c2; c++)
            edge(r, c, "b", e); };
    switch (kind) {
        case "all":
            top(E());
            bottom(E());
            left(E());
            right(E());
            inV(E());
            inH(E());
            break;
        case "outside":
            top(E());
            bottom(E());
            left(E());
            right(E());
            break;
        case "thickOutside":
            top(E("thick"));
            bottom(E("thick"));
            left(E("thick"));
            right(E("thick"));
            break;
        case "inside":
            inV(E());
            inH(E());
            break;
        case "insideH":
            inH(E());
            break;
        case "insideV":
            inV(E());
            break;
        case "top":
            top(E());
            break;
        case "bottom":
            bottom(E());
            break;
        case "left":
            left(E());
            break;
        case "right":
            right(E());
            break;
        case "clear":
            for (let r = g.r1; r <= g.r2; r++)
                for (let c = g.c1; c <= g.c2; c++)
                    for (const sd of ["t", "b", "l", "r"])
                        edge(r, c, sd, undefined);
            break;
    }
}
export const FILTER_OPS = {
    text: [["contains", "Contains"], ["notcontains", "Does not contain"], ["begins", "Begins with"], ["ends", "Ends with"], ["eq", "Equals"], ["ne", "Does not equal"]],
    number: [["eq", "Equals"], ["ne", "Does not equal"], ["gt", "Greater than"], ["ge", "Greater than or equal to"], ["lt", "Less than"], ["le", "Less than or equal to"], ["between", "Between"]],
    date: [["eq", "Equals"], ["ne", "Is not"], ["gt", "After"], ["ge", "On or after"], ["lt", "Before"], ["le", "On or before"], ["between", "Between"]],
};
const asNum = (s) => { const d = parseDateInput(s); if (d)
    return d.serial; const n = Number(s.replace(/[,\s]/g, "")); return s.trim() !== "" && isFinite(n) ? n : null; };
export function passes(cf, text, value) {
    if (cf.vals && !cf.vals.includes(text))
        return false;
    const k = cf.cond;
    if (!k)
        return true;
    const textOp = k.op === "contains" || k.op === "notcontains" || k.op === "begins" || k.op === "ends", a = asNum(k.a);
    if (!textOp && typeof value === "number" && a !== null) {
        const bb = k.b !== undefined ? asNum(k.b) : null;
        switch (k.op) {
            case "eq": return value === a;
            case "ne": return value !== a;
            case "gt": return value > a;
            case "ge": return value >= a;
            case "lt": return value < a;
            case "le": return value <= a;
            case "between": return bb === null ? true : value >= Math.min(a, bb) && value <= Math.max(a, bb);
        }
    }
    if (!textOp && k.op !== "eq" && k.op !== "ne")
        return false;
    const t = text.toLowerCase(), q = k.a.toLowerCase();
    switch (k.op) {
        case "contains": return t.includes(q);
        case "notcontains": return !t.includes(q);
        case "begins": return t.startsWith(q);
        case "ends": return t.endsWith(q);
        case "eq": return t === q;
        default: return t !== q;
    }
}
export const afActive = (sh) => !!sh.af && Object.keys(sh.af.cols).length > 0;
export function afApply(b, sh) {
    for (const r of sh.afh)
        sh.hidden.delete(r);
    sh.afh.clear();
    const af = sh.af;
    if (!af)
        return;
    const cols = Object.entries(af.cols).map(([c, f]) => [+c, f]);
    if (!cols.length)
        return;
    for (let r = af.r1 + 1; r <= af.r2; r++) {
        if (cols.every(([c, f]) => passes(f, b.cell(sh, r, c).text, b.value(sh.id, r, c))))
            continue;
        if (!sh.hidden.has(r)) {
            sh.hidden.add(r);
            sh.afh.add(r);
        }
    }
}
export function afClear(sh) { for (const r of sh.afh)
    sh.hidden.delete(r); sh.afh.clear(); sh.af = null; }
export function colKind(b, sh, c, r1, r2) {
    let n = 0, t = 0, d = 0;
    for (let r = r1; r <= r2; r++) {
        const v = b.value(sh.id, r, c);
        if (typeof v === "number") {
            n++;
            const f = sh.styles.get(r + "," + c)?.fmt;
            if (f && isDateFormat(f))
                d++;
        }
        else if (typeof v === "string" && v !== "")
            t++;
    }
    return d && d >= n / 2 ? "date" : n > t ? "number" : "text";
}
function spanAfter(lo, hi, at, n) {
    if (n > 0)
        return [lo >= at ? lo + n : lo, hi >= at ? hi + n : hi];
    const e = at - n, keep = (i) => (i < at ? i : i >= e ? i + n : null);
    const a = keep(lo) ?? (lo >= at && lo < e ? at : null), b = keep(hi) ?? (hi >= at && hi < e ? at - 1 : null);
    return a === null || b === null || b < a ? null : [a, b];
}
export function shiftMeta(sh, axis, at, n) {
    const mapIdx = (i) => (i < at ? i : n > 0 ? i + n : i < at - n ? null : i + n);
    const st = new Map();
    for (const [k, v] of sh.styles) {
        const [r, c] = k.split(",").map(Number);
        const a = axis === "row" ? mapIdx(r) : mapIdx(c);
        if (a === null)
            continue;
        st.set(axis === "row" ? a + "," + c : r + "," + a, v);
    }
    sh.styles = st;
    const sizes = axis === "row" ? sh.rowH : sh.colW;
    const ns = {};
    for (const [k, v] of Object.entries(sizes)) {
        const a = mapIdx(+k);
        if (a !== null)
            ns[a] = v;
    }
    if (axis === "row") {
        sh.rowH = ns;
        const mp = (set) => new Set([...set].map(mapIdx).filter((x) => x !== null));
        sh.hidden = mp(sh.hidden);
        sh.afh = mp(sh.afh);
    }
    else
        sh.colW = ns;
    if (sh.af) {
        const af = sh.af, lo = axis === "row" ? af.r1 : af.c1, hi = axis === "row" ? af.r2 : af.c2;
        const sp = spanAfter(lo, hi, at, n);
        if (!sp)
            sh.af = null;
        else {
            if (axis === "row") {
                af.r1 = sp[0];
                af.r2 = sp[1];
            }
            else {
                af.c1 = sp[0];
                af.c2 = sp[1];
                const nc = {};
                for (const [k, v] of Object.entries(af.cols)) {
                    const a = mapIdx(+k);
                    if (a !== null)
                        nc[a] = v;
                }
                af.cols = nc;
            }
        }
    }
    for (const ch of sh.charts) {
        if (ch.dataSheet && ch.dataSheet !== sh.name)
            continue;
        const sp = axis === "row" ? spanAfter(ch.ref.r1, ch.ref.r2, at, n) : spanAfter(ch.ref.c1, ch.ref.c2, at, n);
        if (sp) {
            if (axis === "row") {
                ch.ref.r1 = sp[0];
                ch.ref.r2 = sp[1];
            }
            else {
                ch.ref.c1 = sp[0];
                ch.ref.c2 = sp[1];
            }
        }
    }
    const ms = [];
    for (const m of sh.merges) {
        const lo = axis === "row" ? m.r1 : m.c1, hi = axis === "row" ? m.r2 : m.c2;
        let a, b;
        if (n > 0) {
            a = lo >= at ? lo + n : lo;
            b = hi >= at ? hi + n : hi;
        }
        else {
            const e = at - n;
            const keep = (i) => i < at ? i : i >= e ? i + n : null;
            a = keep(lo) ?? (lo >= at && lo < e ? at : null);
            b = keep(hi) ?? (hi >= at && hi < e ? at - 1 : null);
            if (a === null || b === null || b < a)
                continue;
        }
        const g = { ...m };
        if (axis === "row") {
            g.r1 = a;
            g.r2 = b;
        }
        else {
            g.c1 = a;
            g.c2 = b;
        }
        if (g.r1 !== g.r2 || g.c1 !== g.c2)
            ms.push(g);
    }
    sh.merges = ms;
}
export function insertRows(b, sh, at, n) { b.hf.addRows(sh.id, [at, n]); shiftMeta(sh, "row", at, n); }
export function deleteRows(b, sh, at, n) { b.hf.removeRows(sh.id, [at, n]); shiftMeta(sh, "row", at, -n); }
export function insertCols(b, sh, at, n) { b.hf.addColumns(sh.id, [at, n]); shiftMeta(sh, "col", at, n); }
export function deleteCols(b, sh, at, n) { b.hf.removeColumns(sh.id, [at, n]); shiftMeta(sh, "col", at, -n); }
export function region(b, sh, r, c) {
    const has = (rr, cc) => { const v = b.value(sh.id, rr, cc); return v !== null && v !== undefined; };
    const u = b.used(sh);
    let g = { r1: r, c1: c, r2: r, c2: c };
    let ch = true;
    const rowHas = (rr, c1, c2) => { for (let x = c1; x <= c2; x++)
        if (has(rr, x))
            return true; return false; };
    const colHas = (cc, r1, r2) => { for (let y = r1; y <= r2; y++)
        if (has(y, cc))
            return true; return false; };
    while (ch) {
        ch = false;
        if (g.r1 > 0 && rowHas(g.r1 - 1, Math.max(0, g.c1 - 1), g.c2 + 1)) {
            g.r1--;
            ch = true;
        }
        if (g.r2 < u.rows - 1 && rowHas(g.r2 + 1, Math.max(0, g.c1 - 1), g.c2 + 1)) {
            g.r2++;
            ch = true;
        }
        if (g.c1 > 0 && colHas(g.c1 - 1, Math.max(0, g.r1 - 1), g.r2 + 1)) {
            g.c1--;
            ch = true;
        }
        if (g.c2 < u.cols - 1 && colHas(g.c2 + 1, Math.max(0, g.r1 - 1), g.r2 + 1)) {
            g.c2++;
            ch = true;
        }
    }
    return g;
}
function sortKey(v) {
    if (v === null || v === undefined || v === "")
        return [3, 0];
    if (typeof v === "number")
        return [0, v];
    if (typeof v === "boolean")
        return [2, v ? 1 : 0];
    if (typeof v === "object")
        return [4, 0];
    return [1, String(v).toLowerCase()];
}
export function hasHeader(b, sh, g) {
    if (g.r2 <= g.r1)
        return false;
    let strs = 0;
    for (let c = g.c1; c <= g.c2; c++)
        if (typeof b.value(sh.id, g.r1, c) === "string")
            strs++;
    let nonStr = 0;
    for (let c = g.c1; c <= g.c2; c++) {
        const v = b.value(sh.id, g.r1 + 1, c);
        if (typeof v === "number")
            nonStr++;
    }
    return strs === g.c2 - g.c1 + 1 && (nonStr > 0 || true) && strs > 0 && nonStr >= 0 && (nonStr > 0 || g.r2 - g.r1 >= 1);
}
export function sortRange(b, sh, g, col, asc, header) {
    const r0 = header ? g.r1 + 1 : g.r1;
    if (r0 >= g.r2)
        return;
    const rows = [];
    for (let r = r0; r <= g.r2; r++) {
        const cells = [], styles = [];
        for (let c = g.c1; c <= g.c2; c++) {
            cells.push(b.hf.getCellSerialized({ sheet: sh.id, row: r, col: c }));
            styles.push(sh.styles.get(r + "," + c));
        }
        rows.push({ cells, styles, key: sortKey(b.value(sh.id, r, col)) });
    }
    rows.sort((x, y) => {
        if (x.key[0] === 3 || y.key[0] === 3)
            return x.key[0] === y.key[0] ? 0 : x.key[0] === 3 ? 1 : -1;
        const d = x.key[0] !== y.key[0] ? x.key[0] - y.key[0] : x.key[1] < y.key[1] ? -1 : x.key[1] > y.key[1] ? 1 : 0;
        return asc ? d : -d;
    });
    rows.forEach((row, i) => { const r = r0 + i; row.cells.forEach((v, j) => { b.hf.setCellContents({ sheet: sh.id, row: r, col: g.c1 + j }, v === undefined ? null : v); const k = r + "," + (g.c1 + j); if (row.styles[j])
        sh.styles.set(k, row.styles[j]);
    else
        sh.styles.delete(k); }); });
}
