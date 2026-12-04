import { FUNCTIONS } from "./functions.js";
export const REF_COLORS = ["#4F6BED", "#E5484D", "#8E4EC6", "#2FA36B", "#E58A1F", "#14A3B8", "#C2417A", "#7A8B1F"];
const DOCS = new Map(FUNCTIONS.map((f) => [f.name, f]));
const colNum = (s) => { let n = 0; for (const ch of s.toUpperCase())
    n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const REF = /(?:(?:'[^']+'|[A-Za-z_][A-Za-z0-9_.]*)!)?\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?/y;
function inString(t, i) { let q = false; for (let k = 0; k < i; k++)
    if (t[k] === '"')
        q = !q; return q; }
export function refsIn(text) {
    const out = [];
    if (!text.startsWith("="))
        return out;
    let q = false;
    const seen = new Map();
    for (let i = 1; i < text.length; i++) {
        const ch = text[i];
        if (ch === '"') {
            q = !q;
            continue;
        }
        if (q)
            continue;
        if (!/[A-Za-z$'_]/.test(ch))
            continue;
        const prev = text[i - 1];
        if (prev && /[A-Za-z0-9_.$]/.test(prev))
            continue;
        REF.lastIndex = i;
        const m = REF.exec(text);
        if (!m)
            continue;
        const end = i + m[0].length;
        if (text[end] === "(" || /[A-Za-z0-9_]/.test(text[end] ?? "")) {
            i = end - 1;
            continue;
        }
        let sheet, body = m[0];
        const bang = body.lastIndexOf("!");
        if (bang >= 0) {
            sheet = body.slice(0, bang).replace(/^'|'$/g, "");
            body = body.slice(bang + 1);
        }
        const parts = body.replace(/\$/g, "").split(":").map((p) => /^([A-Za-z]+)(\d+)$/.exec(p));
        const a = parts[0], b = parts[1] ?? parts[0];
        const g = { r1: Math.min(+a[2], +b[2]) - 1, c1: Math.min(colNum(a[1]), colNum(b[1])), r2: Math.max(+a[2], +b[2]) - 1, c2: Math.max(colNum(a[1]), colNum(b[1])) };
        const key = m[0].replace(/\$/g, "").toUpperCase();
        if (!seen.has(key))
            seen.set(key, REF_COLORS[seen.size % REF_COLORS.length]);
        out.push({ start: i, end, text: m[0], sheet, g, color: seen.get(key) });
        i = end - 1;
    }
    return out;
}
export function cycleRef(text, caret) {
    const refs = refsIn(text);
    const r = refs.find((x) => caret >= x.start && caret <= x.end) ?? [...refs].reverse().find((x) => x.end <= caret);
    if (!r)
        return null;
    const bang = r.text.lastIndexOf("!");
    const pre = bang >= 0 ? r.text.slice(0, bang + 1) : "";
    const body = bang >= 0 ? r.text.slice(bang + 1) : r.text;
    const cells = body.split(":").map((p) => /^(\$?)([A-Za-z]+)(\$?)(\d+)$/.exec(p));
    const first = cells[0];
    const state = (first[1] ? 2 : 0) + (first[3] ? 1 : 0);
    const next = state === 3 ? 1 : state === 1 ? 2 : state === 2 ? 0 : 3;
    const nc = cells.map((m) => (next & 2 ? "$" : "") + m[2] + (next & 1 ? "$" : "") + m[4]).join(":");
    const t = text.slice(0, r.start) + pre + nc + text.slice(r.end);
    return { text: t, caret: r.start + pre.length + nc.length };
}
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
export class Assist {
    names = [];
    binds = [];
    list;
    tip;
    items = [];
    idx = 0;
    src = null;
    onRefs = () => { };
    onHint = () => { };
    onText = () => { };
    constructor() {
        try {
            this.names = HyperFormula.getRegisteredFunctionNames("enGB").filter((n) => /^[A-Z][A-Z0-9.]*$/.test(n)).sort();
        }
        catch {
            this.names = FUNCTIONS.map((f) => f.name).sort();
        }
        this.list = document.createElement("div");
        this.list.className = "fnac";
        this.list.hidden = true;
        this.list.setAttribute("role", "listbox");
        this.tip = document.createElement("div");
        this.tip.className = "fntip";
        this.tip.hidden = true;
        document.body.append(this.list, this.tip);
        this.list.addEventListener("pointerdown", (e) => e.preventDefault());
    }
    bind(el, mirror, anchor) {
        this.binds.push({ el, mirror, anchor });
        el.addEventListener("keydown", (e) => this.key(el, e), true);
        el.addEventListener("input", () => this.update(el));
        el.addEventListener("keyup", (e) => { if (!["ArrowUp", "ArrowDown", "Tab", "Enter", "Escape"].includes(e.key))
            this.update(el, true); });
        el.addEventListener("click", () => this.update(el, true));
        el.addEventListener("scroll", () => { if (mirror)
            mirror.scrollLeft = el.scrollLeft; });
        el.addEventListener("blur", () => setTimeout(() => { if (!this.binds.some((b) => b.el === document.activeElement))
            this.hide(); }, 120));
    }
    get open() { return !this.list.hidden; }
    hide() { this.list.hidden = true; this.tip.hidden = true; this.items = []; }
    reset() { this.hide(); for (const b of this.binds) {
        b.el.classList.remove("fx-on");
        if (b.mirror) {
            b.mirror.innerHTML = "";
            b.mirror.classList.remove("on");
        }
    } this.onRefs([]); this.onHint(null); }
    update(el, caretOnly = false) {
        this.src = el;
        const t = el.value;
        const caret = el.selectionStart ?? t.length;
        const isF = t.startsWith("=");
        const refs = isF ? refsIn(t) : [];
        for (const b of this.binds) {
            b.el.classList.toggle("fx-on", isF);
            if (b.mirror) {
                b.mirror.classList.toggle("on", isF);
                if (isF) {
                    let h = "", p = 0;
                    for (const r of refs) {
                        h += esc(t.slice(p, r.start)) + `<span style="color:${r.color};font-weight:600">${esc(t.slice(r.start, r.end))}</span>`;
                        p = r.end;
                    }
                    h += esc(t.slice(p));
                    b.mirror.innerHTML = h + "\n";
                    b.mirror.scrollLeft = b.el.scrollLeft;
                }
            }
        }
        this.onRefs(refs);
        if (!isF) {
            this.hide();
            this.onHint(null);
            return;
        }
        this.suggest(el, t, caret, caretOnly);
        this.tooltip(el, t, caret);
    }
    suggest(el, t, caret, caretOnly) {
        const m = /([A-Za-z][A-Za-z0-9._]*)$/.exec(t.slice(0, caret));
        if (!m) {
            this.list.hidden = true;
            return;
        }
        const start = caret - m[1].length;
        const before = t.slice(0, start).trimEnd().slice(-1);
        if (inString(t, start) || !(before === "" || "=+-*/^&<>(,;%".includes(before)) || /[A-Za-z0-9_.$!:'"]/.test(t[start - 1] ?? "")) {
            this.list.hidden = true;
            return;
        }
        const q = m[1].toUpperCase();
        const hit = this.names.filter((n) => n.startsWith(q));
        if (!hit.length || (hit.length === 1 && hit[0] === q && t[caret] === "(")) {
            this.list.hidden = true;
            return;
        }
        hit.sort((a, b) => (DOCS.has(b) ? 1 : 0) - (DOCS.has(a) ? 1 : 0) || a.localeCompare(b));
        const keep = caretOnly && !this.list.hidden ? this.items[this.idx] : undefined;
        this.items = hit.slice(0, 8);
        this.idx = keep && this.items.includes(keep) ? this.items.indexOf(keep) : 0;
        this.renderList(q);
        this.place(el);
    }
    renderList(q) {
        this.list.replaceChildren();
        this.items.forEach((n, i) => {
            const row = document.createElement("div");
            row.className = "fnac-row" + (i === this.idx ? " on" : "");
            row.setAttribute("role", "option");
            const nm = document.createElement("b");
            nm.innerHTML = `<u>${esc(n.slice(0, q.length))}</u>${esc(n.slice(q.length))}`;
            const ds = document.createElement("span");
            ds.textContent = DOCS.get(n)?.desc ?? "";
            row.append(nm, ds);
            row.addEventListener("pointerdown", (e) => { e.preventDefault(); this.accept(i); });
            this.list.append(row);
        });
        this.list.hidden = false;
    }
    place(el) {
        const a = this.binds.find((b) => b.el === el).anchor();
        this.list.style.left = Math.max(8, Math.min(a.left, innerWidth - 360)) + "px";
        this.list.style.top = a.bottom + 4 + "px";
    }
    accept(i = this.idx) {
        const el = this.src;
        if (!el || !this.items[i])
            return;
        const t = el.value, caret = el.selectionStart ?? t.length;
        const m = /([A-Za-z][A-Za-z0-9._]*)$/.exec(t.slice(0, caret));
        if (!m)
            return;
        const start = caret - m[1].length;
        const name = this.items[i];
        const after = t.slice(caret);
        const hasParen = after.startsWith("(");
        const ins = hasParen ? name : name + "()";
        el.value = t.slice(0, start) + ins + after;
        const pos = start + name.length + 1;
        el.setSelectionRange(pos, pos);
        this.list.hidden = true;
        this.onText(el);
        this.update(el);
    }
    tooltip(el, t, caret) {
        const st = [];
        let q = false;
        for (let i = 0; i < caret; i++) {
            const c = t[i];
            if (c === '"') {
                q = !q;
                continue;
            }
            if (q)
                continue;
            if (c === "(") {
                const m = /([A-Za-z][A-Za-z0-9._]*)$/.exec(t.slice(0, i));
                st.push({ name: (m?.[1] ?? "").toUpperCase(), n: 0 });
            }
            else if (c === ")")
                st.pop();
            else if ((c === "," || c === ";") && st.length)
                st[st.length - 1].n++;
        }
        let f;
        for (let k = st.length - 1; k >= 0; k--)
            if (st[k].name) {
                f = st[k];
                break;
            }
        const doc = f && DOCS.get(f.name);
        if (!f || !doc) {
            this.tip.hidden = true;
            this.onHint(f && this.names.includes(f.name) ? { name: f.name, desc: "", sig: f.name + "(...)", arg: f.n, argName: "", argDesc: "" } : null);
            return;
        }
        const args = doc.args;
        const last = args.length - 1;
        const variadic = /\.\.\./.test(args[last]?.[0] ?? "");
        const ai = f.n <= last ? f.n : variadic ? last : -1;
        this.tip.replaceChildren();
        const sig = document.createElement("div");
        sig.className = "fntip-sig";
        sig.append(document.createTextNode(doc.name + "("));
        args.forEach(([n], k) => { if (k)
            sig.append(document.createTextNode(", ")); const s = document.createElement("span"); s.textContent = n; if (k === ai)
            s.className = "cur"; sig.append(s); });
        sig.append(document.createTextNode(")"));
        this.tip.append(sig);
        const d = document.createElement("div");
        d.className = "fntip-d";
        d.textContent = ai >= 0 ? args[ai][1] : doc.desc;
        this.tip.append(d);
        const a = this.binds.find((b) => b.el === el).anchor();
        this.tip.hidden = false;
        this.tip.style.left = Math.max(8, Math.min(a.left, innerWidth - 380)) + "px";
        if (!this.list.hidden)
            this.tip.style.top = Math.max(8, a.top - this.tip.offsetHeight - 6) + "px";
        else
            this.tip.style.top = a.bottom + 4 + "px";
        this.onHint({ name: doc.name, desc: doc.desc, sig: doc.name + "(" + args.map((x) => x[0]).join(", ") + ")", arg: f.n, argName: ai >= 0 ? args[ai][0] : "", argDesc: ai >= 0 ? args[ai][1] : "" });
    }
    key(el, e) {
        if (this.open) {
            const n = this.items.length;
            if (e.key === "ArrowDown") {
                e.preventDefault();
                e.stopImmediatePropagation();
                this.idx = (this.idx + 1) % n;
                this.renderList((/([A-Za-z][A-Za-z0-9._]*)$/.exec(el.value.slice(0, el.selectionStart ?? 0))?.[1] ?? "").toUpperCase());
                return;
            }
            if (e.key === "ArrowUp") {
                e.preventDefault();
                e.stopImmediatePropagation();
                this.idx = (this.idx - 1 + n) % n;
                this.renderList((/([A-Za-z][A-Za-z0-9._]*)$/.exec(el.value.slice(0, el.selectionStart ?? 0))?.[1] ?? "").toUpperCase());
                return;
            }
            if (e.key === "Tab" || e.key === "Enter") {
                e.preventDefault();
                e.stopImmediatePropagation();
                this.src = el;
                this.accept();
                return;
            }
            if (e.key === "Escape") {
                e.preventDefault();
                e.stopImmediatePropagation();
                this.list.hidden = true;
                return;
            }
        }
        if (e.key === "F4" && el.value.startsWith("=")) {
            e.preventDefault();
            e.stopImmediatePropagation();
            const r = cycleRef(el.value, el.selectionStart ?? el.value.length);
            if (r) {
                el.value = r.text;
                el.setSelectionRange(r.caret, r.caret);
                this.onText(el);
                this.update(el);
            }
        }
    }
}
