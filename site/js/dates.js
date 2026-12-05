const MON = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const monthOf = (w) => { w = w.toLowerCase(); if (w === "sept")
    return 9; const i = w.length >= 3 ? MON.findIndex((n) => n.startsWith(w)) : -1; return i + 1; };
const year = (s) => { const n = +s; return s.length > 2 ? n : n < 30 ? 2000 + n : 1900 + n; };
export function deviceDateOrder() {
    try {
        const p = new Intl.DateTimeFormat(undefined).formatToParts(new Date(2001, 10, 22)).filter((x) => x.type !== "literal").map((x) => x.type);
        return p.indexOf("day") < p.indexOf("month") ? "dmy" : "mdy";
    }
    catch {
        return "mdy";
    }
}
const serial = (y, m, d) => {
    const t = new Date(Date.UTC(2000, m - 1, d));
    t.setUTCFullYear(y);
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d || y < 1900 || y > 9999)
        return null;
    return Math.round((t.getTime() - Date.UTC(1899, 11, 30)) / 86400000);
};
export function parseDateInput(text, order = deviceDateOrder(), today = new Date()) {
    const t = text.trim();
    if (!t || t.length > 24 || t[0] === "'" || t[0] === "=")
        return null;
    let m, y, mo, d;
    const out = (s, fmt) => (s === null ? null : { serial: s, fmt });
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t)))
        return out(serial(+m[1], +m[2], +m[3]), "yyyy-mm-dd");
    if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t))) {
        let a = +m[1], b = +m[2];
        y = year(m[3]);
        let dayFirst = order === "dmy";
        if (a > 12)
            dayFirst = true;
        else if (b > 12)
            dayFirst = false;
        d = dayFirst ? a : b;
        mo = dayFirst ? b : a;
        return out(serial(y, mo, d), dayFirst ? "d/m/yyyy" : "m/d/yyyy");
    }
    if ((m = /^(\d{1,2})[\s.-]*([A-Za-z]{3,9})\.?(?:[\s.,-]*(\d{2}|\d{4}))?$/.exec(t)) && (mo = monthOf(m[2]))) {
        y = m[3] ? year(m[3]) : today.getFullYear();
        return out(serial(y, mo, +m[1]), "d-mmm-yy");
    }
    if ((m = /^([A-Za-z]{3,9})\.?[\s.-]*(\d{1,2})(?:(?:st|nd|rd|th)?[\s,.-]+(\d{2}|\d{4}))?$/.exec(t)) && (mo = monthOf(m[1]))) {
        y = m[3] ? year(m[3]) : today.getFullYear();
        return out(serial(y, mo, +m[2]), "d-mmm-yy");
    }
    return null;
}
