const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function generalFormat(v) {
    if (!isFinite(v))
        return String(v);
    if (v === 0)
        return "0";
    const a = Math.abs(v);
    if (a >= 1e11 || a < 1e-9)
        return v.toExponential(5).replace(/\.?0+e/, "E").replace("e", "E").replace(/E([+-])(\d)$/, "E$10$2");
    return String(parseFloat(v.toPrecision(10)));
}
function splitSections(fmt) {
    const out = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < fmt.length; i++) {
        const c = fmt[i];
        if (c === '"')
            q = !q;
        if (c === "\\" && !q) {
            cur += c + (fmt[++i] ?? "");
            continue;
        }
        if (c === ";" && !q) {
            out.push(cur);
            cur = "";
            continue;
        }
        cur += c;
    }
    out.push(cur);
    return out;
}
function tokenize(sec) {
    const toks = [];
    let color;
    for (let i = 0; i < sec.length; i++) {
        const c = sec[i];
        if (c === '"') {
            const j = sec.indexOf('"', i + 1);
            const e = j < 0 ? sec.length : j;
            toks.push({ t: "lit", s: sec.slice(i + 1, e) });
            i = e;
            continue;
        }
        if (c === "\\") {
            toks.push({ t: "lit", s: sec[++i] ?? "" });
            continue;
        }
        if (c === "_") {
            toks.push({ t: "lit", s: " " });
            i++;
            continue;
        }
        if (c === "*") {
            i++;
            continue;
        }
        if (c === "[") {
            const j = sec.indexOf("]", i);
            const e = j < 0 ? sec.length : j;
            const inner = sec.slice(i + 1, e);
            if (inner[0] === "$") {
                toks.push({ t: "lit", s: inner.slice(1).split("-")[0] });
            }
            else if (/^(red|green|blue|black|white|cyan|magenta|yellow)$/i.test(inner))
                color = inner.toLowerCase();
            i = e;
            continue;
        }
        if ((c === "A" || c === "a") && /^am\/pm/i.test(sec.slice(i, i + 5))) {
            toks.push({ t: "ampm", s: sec.slice(i, i + 5) });
            i += 4;
            continue;
        }
        if ((c === "A" || c === "a") && /^a\/p/i.test(sec.slice(i, i + 3))) {
            toks.push({ t: "ampm", s: sec.slice(i, i + 3) });
            i += 2;
            continue;
        }
        toks.push({ t: "ch", s: c });
    }
    return { toks, color };
}
const isDateTok = (t) => t.t === "ampm" || (t.t === "ch" && /[ydhsYDHS]/.test(t.s)) || (t.t === "ch" && /[mM]/.test(t.s));
export function isDateFormat(fmt) {
    const sec = splitSections(fmt)[0];
    const { toks } = tokenize(sec);
    const hasNum = toks.some((t) => t.t === "ch" && /[0#?]/.test(t.s));
    if (hasNum)
        return false;
    return toks.some((t) => t.t === "ch" && /[ydhsmYDHSM]/.test(t.s)) || toks.some((t) => t.t === "ampm");
}
export function serialToDate(n) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400000));
}
export function dateToSerial(d) {
    return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) - Date.UTC(1899, 11, 30)) / 86400000;
}
function formatDate(serial, toks) {
    const total = Math.round(serial * 86400);
    const dt = new Date(Date.UTC(1899, 11, 30) + total * 1000);
    const Y = dt.getUTCFullYear(), M = dt.getUTCMonth(), D = dt.getUTCDate(), W = dt.getUTCDay();
    const H = dt.getUTCHours(), mi = dt.getUTCMinutes(), se = dt.getUTCSeconds();
    const ampm = toks.some((t) => t.t === "ampm");
    const runs = [];
    for (const t of toks) {
        if (t.t === "lit")
            runs.push({ k: "lit", n: 0, lit: t.s });
        else if (t.t === "ampm")
            runs.push({ k: "ampm", n: 0, lit: t.s });
        else {
            const k = t.s.toLowerCase();
            const last = runs[runs.length - 1];
            if (/[ymdhs]/.test(k) && last && last.k === k)
                last.n++;
            else
                runs.push({ k: /[ymdhs]/.test(k) ? k : "lit", n: 1, lit: t.s });
        }
    }
    const pad = (n, w) => String(n).padStart(w, "0");
    let out = "";
    runs.forEach((r, i) => {
        switch (r.k) {
            case "lit":
                out += r.lit;
                break;
            case "ampm":
                out += (H < 12 ? "AM" : "PM").slice(0, r.lit.length === 3 ? 1 : 2);
                break;
            case "y":
                out += r.n <= 2 ? pad(Y % 100, 2) : pad(Y, 4);
                break;
            case "d":
                out += r.n === 1 ? D : r.n === 2 ? pad(D, 2) : r.n === 3 ? DAYS[W].slice(0, 3) : DAYS[W];
                break;
            case "h": {
                const h = ampm ? (H % 12 === 0 ? 12 : H % 12) : H;
                out += r.n === 1 ? h : pad(h, 2);
                break;
            }
            case "s":
                out += r.n === 1 ? se : pad(se, 2);
                break;
            case "m": {
                const prev = runs.slice(0, i).reverse().find((x) => x.k !== "lit");
                const next = runs.slice(i + 1).find((x) => x.k !== "lit");
                if ((prev && prev.k === "h") || (next && next.k === "s"))
                    out += r.n === 1 ? mi : pad(mi, 2);
                else
                    out += r.n === 1 ? M + 1 : r.n === 2 ? pad(M + 1, 2) : r.n === 3 ? MONTHS[M].slice(0, 3) : r.n === 4 ? MONTHS[M] : MONTHS[M][0];
                break;
            }
        }
    });
    return out;
}
function group(s) { return s.replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
function formatNumber(v, toks, showSign) {
    const chs = toks.map((t) => (t.t === "ch" ? t.s : ""));
    let percent = 0;
    chs.forEach((c) => { if (c === "%")
        percent++; });
    const eIdx = chs.findIndex((c, i) => (c === "E" || c === "e") && (chs[i + 1] === "+" || chs[i + 1] === "-"));
    let intPat = "", decPat = "", seenDot = false, thousands = false, lastDigitIdx = -1;
    const lim = eIdx >= 0 ? eIdx : chs.length;
    chs.slice(0, lim).forEach((c, i) => {
        if (/[0#?]/.test(c)) {
            if (seenDot)
                decPat += c;
            else
                intPat += c;
            lastDigitIdx = i;
        }
        else if (c === ".")
            seenDot = true;
    });
    let trailingCommas = 0;
    for (let i = lastDigitIdx + 1; i < lim; i++) {
        if (chs[i] === ",")
            trailingCommas++;
        else if (!/[\s]/.test(chs[i]) && chs[i] !== "")
            break;
    }
    chs.slice(0, lastDigitIdx + 1).forEach((c, i) => { if (c === "," && /[0#?]/.test(chs.slice(0, i).join("")) && /[0#?]/.test(chs.slice(i).join("")))
        thousands = true; });
    let x = Math.abs(v) * Math.pow(100, percent ? 1 : 0) / Math.pow(1000, trailingCommas);
    const decN = decPat.length;
    const reqDec = (decPat.match(/0/g) || []).length;
    let body;
    if (eIdx >= 0) {
        const expDigits = chs.slice(eIdx + 2).filter((c) => c === "0").length || 2;
        let exp = x === 0 ? 0 : Math.floor(Math.log10(x));
        let m = x === 0 ? 0 : x / Math.pow(10, exp);
        let ms = m.toFixed(decN);
        if (parseFloat(ms) >= 10) {
            exp++;
            m /= 10;
            ms = m.toFixed(decN);
        }
        body = ms + "E" + (exp < 0 ? "-" : chs[eIdx + 1] === "+" ? "+" : "") + String(Math.abs(exp)).padStart(expDigits, "0");
    }
    else {
        const fixed = x.toFixed(Math.min(decN, 20));
        let [ip, fp = ""] = fixed.split(".");
        const minInt = (intPat.match(/0/g) || []).length;
        if (ip === "0" && minInt === 0)
            ip = decN > 0 || intPat.length ? "" : "0";
        ip = ip.padStart(minInt, "0");
        if (thousands)
            ip = group(ip);
        let keep = fp.length;
        while (keep > reqDec && fp[keep - 1] === "0")
            keep--;
        fp = fp.slice(0, keep);
        body = ip + (decN > 0 && (fp.length > 0 || false) ? "." + fp : "");
        if (decN > 0 && fp.length === 0 && ip === "")
            body = "";
    }
    let out = "";
    let placed = false;
    toks.forEach((t, i) => {
        if (t.t === "lit") {
            out += t.s;
            return;
        }
        if (t.t === "ampm")
            return;
        const c = t.s;
        if (/[0#?]/.test(c) || c === "." || c === ",") {
            if (!placed && (/[0#?]/.test(c))) {
                out += body;
                placed = true;
            }
            return;
        }
        if (eIdx >= 0 && i >= eIdx)
            return;
        if (c === "%") {
            out += "%";
            return;
        }
        if (c === "E" || c === "e" || c === "+" || c === "-" || c === "(" || c === ")" || c === " " || c === "/" || c === ":" || c === "$" || c === "€" || c === "£" || c === "¥" || c === "₱") {
            out += c;
            return;
        }
        out += c;
    });
    if (!placed)
        out = body + out;
    return (showSign && v < 0 && x !== 0 ? "-" : "") + out;
}
export function formatValue(v, fmt) {
    if (typeof v === "boolean")
        return { text: v ? "TRUE" : "FALSE" };
    if (!fmt || fmt === "General")
        return { text: typeof v === "number" ? generalFormat(v) : String(v) };
    const secs = splitSections(fmt);
    if (typeof v === "string") {
        const ts = secs[3] ?? (secs.length === 1 && secs[0].includes("@") ? secs[0] : "");
        if (!ts)
            return { text: v };
        return { text: tokenize(ts).toks.map((t) => (t.t === "ch" && t.s === "@" ? v : t.s)).join("") };
    }
    let idx = 0, showSign = true;
    if (secs.length >= 2) {
        if (v < 0) {
            idx = 1;
            showSign = false;
        }
        else if (v === 0 && secs.length >= 3)
            idx = 2;
    }
    const { toks, color } = tokenize(secs[idx]);
    if (toks.some(isDateTok) && !toks.some((t) => t.t === "ch" && /[0#?]/.test(t.s)))
        return { text: formatDate(Math.abs(v) === v ? v : v, toks), color };
    return { text: formatNumber(v, toks, showSign), color };
}
export const FORMAT_PRESETS = [
    { label: "General", fmt: "General" },
    { label: "Number  1,234.00", fmt: "#,##0.00" },
    { label: "Integer  1,234", fmt: "#,##0" },
    { label: "Percent  12.5%", fmt: "0.0%" },
    { label: "Peso  ₱ 1,234", fmt: "[$₱-3409] #,##0" },
    { label: "Dollar  $1,234.00", fmt: "$#,##0.00" },
    { label: "Euro  €1,234.00", fmt: "€#,##0.00" },
    { label: "Pound  £1,234.00", fmt: "£#,##0.00" },
    { label: "Date  2026-12-04", fmt: "yyyy-mm-dd" },
    { label: "Date  12/04/2026", fmt: "mm/dd/yyyy" },
    { label: "Date  4 Dec 2026", fmt: "d mmm yyyy" },
    { label: "Time  13:45", fmt: "hh:mm" },
    { label: "Scientific  1.23E+03", fmt: "0.00E+00" },
    { label: "Text", fmt: "@" },
];
