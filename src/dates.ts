// Typed-date recognition: "5dec26", "Dec 5 26", "5-Dec-26", "5/12/26", "2026-12-05" become a real date (serial number) plus a date format.
const MON = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const monthOf = (w: string): number => { w = w.toLowerCase(); if (w === "sept") return 9; const i = w.length >= 3 ? MON.findIndex((n) => n.startsWith(w)) : -1; return i + 1; };
const year = (s: string): number => { const n = +s; return s.length > 2 ? n : n < 30 ? 2000 + n : 1900 + n; }; // Excel: 00-29 is 20xx, 30-99 is 19xx

export type DateOrder = "dmy" | "mdy";
/** Day-first or month-first for numeric slash dates, taken from the device (like Excel does). */
export function deviceDateOrder(): DateOrder {
  try { const p = new Intl.DateTimeFormat(undefined).formatToParts(new Date(2001, 10, 22)).filter((x) => x.type !== "literal").map((x) => x.type); return p.indexOf("day") < p.indexOf("month") ? "dmy" : "mdy"; } catch { return "mdy"; }
}
const serial = (y: number, m: number, d: number): number | null => {
  const t = new Date(Date.UTC(2000, m - 1, d)); t.setUTCFullYear(y); // setUTCFullYear so years below 100 are not mapped to 19xx
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d || y < 1900 || y > 9999) return null;
  return Math.round((t.getTime() - Date.UTC(1899, 11, 30)) / 86400000);
};

/** Returns the serial number and the number format to give the cell, or null when the text is not a date. */
export function parseDateInput(text: string, order: DateOrder = deviceDateOrder(), today = new Date()): { serial: number; fmt: string } | null {
  const t = text.trim(); if (!t || t.length > 24 || t[0] === "'" || t[0] === "=") return null;
  let m: RegExpExecArray | null, y: number, mo: number, d: number;
  const out = (s: number | null, fmt: string) => (s === null ? null : { serial: s, fmt });
  // 2026-12-05, 2026/12/05
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t))) return out(serial(+m[1], +m[2], +m[3]), "yyyy-mm-dd");
  // 5/12/26, 5-12-2026, 5.12.26
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t))) {
    let a = +m[1], b = +m[2]; y = year(m[3]);
    let dayFirst = order === "dmy"; if (a > 12) dayFirst = true; else if (b > 12) dayFirst = false;
    d = dayFirst ? a : b; mo = dayFirst ? b : a;
    return out(serial(y, mo, d), dayFirst ? "d/m/yyyy" : "m/d/yyyy");
  }
  // 5dec26, 5 Dec 26, 5-Dec-26, 05-December-2026, 5 dec
  if ((m = /^(\d{1,2})[\s.-]*([A-Za-z]{3,9})\.?(?:[\s.,-]*(\d{2}|\d{4}))?$/.exec(t)) && (mo = monthOf(m[2]))) {
    y = m[3] ? year(m[3]) : today.getFullYear(); return out(serial(y, mo, +m[1]), "d-mmm-yy");
  }
  // Dec 5 26, Dec 5, 2026, December 5
  if ((m = /^([A-Za-z]{3,9})\.?[\s.-]*(\d{1,2})(?:(?:st|nd|rd|th)?[\s,.-]+(\d{2}|\d{4}))?$/.exec(t)) && (mo = monthOf(m[1]))) {
    y = m[3] ? year(m[3]) : today.getFullYear(); return out(serial(y, mo, +m[2]), "d-mmm-yy");
  }
  return null;
}
