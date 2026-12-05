// Printing: a dedicated print render. Cells are laid out as absolutely positioned boxes on real pages,
// so the printout holds only the sheet content (no row numbers, column letters, selection box or app UI) and breaks between pages.
import { Book, SheetMeta, Rng, Style, Edge, DEF_COL, DEF_ROW, colName } from "./model.js";
import { chartImage } from "./charts.js";
import { toAnchor } from "./chartxml.js";

export const PAPER = { A4: [793.7, 1122.5], A3: [1122.5, 1587.4], Letter: [816, 1056], Legal: [816, 1344] } as const;
export type PaperName = keyof typeof PAPER;
export const MARGINS = { normal: { t: 72, b: 72, l: 67, r: 67 }, narrow: { t: 24, b: 24, l: 24, r: 24 }, wide: { t: 96, b: 96, l: 96, r: 96 } } as const;
export interface PrintOpts { paper: PaperName; landscape: boolean; fitWidth: boolean; margin: keyof typeof MARGINS; gridlines: boolean; headings: boolean; repeatHeader: boolean; selectionOnly: boolean }
export const DEFAULT_PRINT: PrintOpts = { paper: "A4", landscape: false, fitWidth: true, margin: "normal", gridlines: false, headings: false, repeatHeader: false, selectionOnly: false };
const HEAD_W = 36, HEAD_H = 20;

/** Greedy page breaks: [first, last] index pairs into `sizes`. A single item taller than a page gets its own page. `repeat` px are reserved on every page after the first. */
export function bands(sizes: number[], avail: number, repeat = 0): [number, number][] {
  const out: [number, number][] = []; let s = 0, used = 0;
  for (let i = 0; i < sizes.length; i++) {
    const room = out.length === 0 ? avail : avail - repeat;
    if (i > s && used + sizes[i] > room + 0.01) { out.push([s, i - 1]); s = i; used = 0; }
    used += sizes[i];
  }
  if (sizes.length) out.push([s, sizes.length - 1]);
  return out;
}
export interface PagePlan { scale: number; rows: [number, number][]; cols: [number, number][]; pages: { row: number; col: number }[] }
/** Scale (fit to one page wide) and the grid of pages, in Excel's default order: down first, then across. */
export function plan(colW: number[], rowH: number[], areaW: number, areaH: number, fitWidth: boolean, repeatRows = 0): PagePlan {
  const total = colW.reduce((a, b) => a + b, 0), scale = fitWidth && total > areaW ? areaW / total : 1;
  const cw = colW.map((w) => w * scale), rh = rowH.map((h) => h * scale);
  const rep = repeatRows > 0 ? rh.slice(0, repeatRows).reduce((a, b) => a + b, 0) : 0;
  const rowB = bands(rh, areaH, rep < areaH / 2 ? rep : 0), colB = bands(cw, areaW);
  const pages: { row: number; col: number }[] = []; colB.forEach((_, c) => rowB.forEach((__, r) => pages.push({ row: r, col: c })));
  return { scale, rows: rowB, cols: colB, pages };
}
/** Indexes of rows (or columns) in [a, b] that are not hidden. */
const visible = (a: number, b: number, hidden: (i: number) => boolean) => { const o: number[] = []; for (let i = a; i <= b; i++) if (!hidden(i)) o.push(i); return o; };

const LINE_PX: Record<string, string> = { thin: "1px solid", medium: "2px solid", thick: "3px solid", dashed: "1px dashed", dotted: "1px dotted", double: "3px double" };
const cssEdge = (e: Edge | undefined, dark: string) => (e ? `${LINE_PX[e.s]} ${e.c ?? dark}` : "");
let measureCtx: CanvasRenderingContext2D | null = null;

/** Pages for the range, as DOM nodes ready to put in #print-root. Returns [] when there is nothing to print. */
export function buildPages(book: Book, sh: SheetMeta, g: Rng, o: PrintOpts): HTMLElement[] {
  const hiddenCol = (c: number) => (sh.colW[c] ?? DEF_COL) <= 2;
  const rowsI = visible(g.r1, g.r2, (r) => sh.hidden.has(r)), colsI = visible(g.c1, g.c2, hiddenCol);
  if (!rowsI.length || !colsI.length) return [];
  const [pw0, ph0] = PAPER[o.paper], pw = o.landscape ? ph0 : pw0, ph = o.landscape ? pw0 : ph0, m = MARGINS[o.margin];
  const availW = pw - m.l - m.r - (o.headings ? HEAD_W : 0), availH = ph - m.t - m.b - (o.headings ? HEAD_H : 0) - 2;
  const P = plan(colsI.map((c) => sh.colW[c] ?? DEF_COL), rowsI.map((r) => sh.rowH[r] ?? DEF_ROW), availW, availH, o.fitWidth, o.repeatHeader ? 1 : 0);
  const k = P.scale, ink = "#1E2438";
  const colPx = colsI.map((c) => (sh.colW[c] ?? DEF_COL) * k), rowPx = rowsI.map((r) => (sh.rowH[r] ?? DEF_ROW) * k);
  const repeat = o.repeatHeader && P.rows.length > 1 && rowPx[0] < availH / 2;
  measureCtx ??= document.createElement("canvas").getContext("2d");
  const empty = (r: number, c: number) => { const v = book.value(sh.id, r, c); return v === null || v === undefined; };
  // charts: where each one sits in the printed (scaled, hidden rows and columns removed) layout
  const cx = [0], cy = [0]; colPx.forEach((w) => cx.push(cx[cx.length - 1] + w)); rowPx.forEach((w) => cy.push(cy[cy.length - 1] + w));
  const mapAxis = (px: number, axis: "col" | "row", end: boolean): number | null => {
    const a = toAnchor(sh, px, axis), lst = axis === "col" ? colsI : rowsI, arr = axis === "col" ? cx : cy, lo = axis === "col" ? g.c1 : g.r1, hi = axis === "col" ? g.c2 : g.r2;
    if (a.i > hi) return end ? arr[arr.length - 1] : null; if (a.i < lo) return end ? null : 0;
    const idx = lst.findIndex((v) => v >= a.i); return idx < 0 ? arr[arr.length - 1] : arr[idx] + (lst[idx] === a.i ? (a.off / 9525) * k : 0);
  };
  const placed = sh.charts.map((ch) => ({ ch, X: mapAxis(ch.x, "col", false), X2: mapAxis(ch.x + ch.w, "col", true), Y: mapAxis(ch.y, "row", false), Y2: mapAxis(ch.y + ch.h, "row", true), src: "" }))
    .filter((p) => p.X !== null && p.X2 !== null && p.Y !== null && p.Y2 !== null && p.X2 > p.X! && p.Y2 > p.Y!);
  const pages: HTMLElement[] = [];
  for (const pg of P.pages) {
    const [ca, cb] = P.cols[pg.col], [ra, rb] = P.rows[pg.row];
    const page = document.createElement("section"); page.className = "pp";
    page.style.cssText = `width:${pw}px;height:${ph - 1}px;position:relative;overflow:hidden;break-after:${pg === P.pages[P.pages.length - 1] ? "auto" : "page"};page-break-after:${pg === P.pages[P.pages.length - 1] ? "auto" : "always"};background:#fff`;
    const box = document.createElement("div"); box.style.cssText = `position:absolute;left:${m.l}px;top:${m.t}px;width:${availW + (o.headings ? HEAD_W : 0)}px;height:${availH + (o.headings ? HEAD_H : 0)}px;overflow:hidden`;
    page.append(box);
    const x0 = o.headings ? HEAD_W : 0; let y = o.headings ? HEAD_H : 0;
    const xs: number[] = []; { let x = x0; for (let i = ca; i <= cb; i++) { xs[i] = x; x += colPx[i]; } }
    const place = (idx: number, yy: number) => {
      const r = rowsI[idx], h = rowPx[idx];
      if (o.headings) box.append(mk(0, yy, HEAD_W, h, String(r + 1), `background:#F5F6FA;color:#6B7186;justify-content:center;font-size:${10}px;border-right:1px solid #D5D9E6;border-bottom:1px solid #D5D9E6`));
      for (let i = ca; i <= cb; i++) {
        const c = colsI[i], mg = book.mergeAt(sh, r, c);
        if (mg && (mg.r1 !== r || mg.c1 !== c)) continue; // a merged block is drawn once, from its first cell
        const st = sh.styles.get(r + "," + c);
        let w = colPx[i], hh = h;         if (mg) { w = 0; for (let j = ca; j <= cb; j++) if (colsI[j] >= mg.c1 && colsI[j] <= mg.c2) w += colPx[j]; hh = 0; for (let j = 0; j < rowsI.length; j++) if (rowsI[j] >= mg.r1 && rowsI[j] <= mg.r2) hh += rowPx[j]; }
        const cell = book.cell(sh, r, c);
        const el = cellBox(xs[i], yy, w, hh, cell, st, k, o.gridlines, ink);
        if (cell.text && !st?.wrap && !cell.num && !cell.err && (st?.h ?? "left") === "left" && measureCtx) { // text spills into empty cells to the right, like the screen
          measureCtx.font = `${st?.b ? "600" : "400"} ${(st?.size ?? 12) * k}px Inter, system-ui, sans-serif`;
          const need = measureCtx.measureText(cell.text).width + 12 * k; let extra = 0, j = i + 1;
          while (w + extra < need && j <= cb && empty(r, colsI[j]) && !book.mergeAt(sh, r, colsI[j])) { extra += colPx[j]; j++; }
          if (extra) { el.style.width = w + extra + "px"; el.style.boxShadow = ""; }
        }
        box.append(el);
      }
    };
    if (o.headings) for (let i = ca; i <= cb; i++) box.append(mk(xs[i], 0, colPx[i], HEAD_H, colName(colsI[i]), `background:#F5F6FA;color:#6B7186;justify-content:center;font-size:10px;border-right:1px solid #D5D9E6;border-bottom:1px solid #D5D9E6`));
    if (repeat && pg.row > 0) { place(0, y); y += rowPx[0]; }
    for (let idx = ra; idx <= rb; idx++) { if (repeat && pg.row > 0 && idx === 0) continue; place(idx, y); y += rowPx[idx]; }
    const px0 = cx[ca], px1 = cx[cb + 1], py0 = cy[ra], py1 = cy[rb + 1], baseY = (o.headings ? HEAD_H : 0) + (repeat && pg.row > 0 ? rowPx[0] : 0);
    for (const p of placed) {
      if (p.X2! <= px0 || p.X! >= px1 || p.Y2! <= py0 || p.Y! >= py1) continue;
      p.src ||= chartImage(book, sh, p.ch, 2);
      const clip = document.createElement("div"); clip.style.cssText = `position:absolute;left:${o.headings ? HEAD_W : 0}px;top:${baseY}px;width:${px1 - px0}px;height:${py1 - py0}px;overflow:hidden`;
      const img = document.createElement("img"); img.src = p.src; img.alt = p.ch.title || "Chart";
      img.style.cssText = `position:absolute;left:${p.X! - px0}px;top:${p.Y! - py0}px;width:${p.X2! - p.X!}px;height:${p.Y2! - p.Y!}px;-webkit-print-color-adjust:exact;print-color-adjust:exact`;
      clip.append(img); box.append(clip);
    }
    pages.push(page);
  }
  return pages;
}
function mk(x: number, y: number, w: number, h: number, text: string, css: string): HTMLElement {
  const d = document.createElement("div"); d.textContent = text;
  d.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;box-sizing:border-box;display:flex;align-items:center;overflow:hidden;font:12px Inter,system-ui,sans-serif;${css}`; return d;
}
function cellBox(x: number, y: number, w: number, h: number, cell: { text: string; color?: string; num: boolean; err: boolean }, st: Style | undefined, k: number, grid: boolean, ink: string): HTMLElement {
  const d = document.createElement("div"), size = (st?.size ?? 12) * k, align = st?.h ?? (cell.num ? "right" : cell.err ? "center" : "left");
  const v = st?.v ?? (st?.wrap ? "bottom" : "middle");
  const col = cell.err ? "#C23B3B" : (({ red: "#D12C2C", green: "#1E8A4C", blue: "#2748D6" } as any)[cell.color ?? ""] ?? (st?.lk ? "#2F6FDE" : st?.color ?? ink));
  const fill = st?.fill && st.fill.toUpperCase() !== "#FFFFFF" ? `background:${st.fill};` : "";
  const bd = st?.bd, sides = bd ? `${bd.t ? "border-top:" + cssEdge(bd.t, ink) + ";" : ""}${bd.b ? "border-bottom:" + cssEdge(bd.b, ink) + ";" : ""}${bd.l ? "border-left:" + cssEdge(bd.l, ink) + ";" : ""}${bd.r ? "border-right:" + cssEdge(bd.r, ink) + ";" : ""}` : "";
  const deco = [st?.u || st?.lk ? "underline" : "", st?.s ? "line-through" : ""].filter(Boolean).join(" ");
  d.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;box-sizing:border-box;padding:0 ${6 * k}px;display:flex;overflow:hidden;`
    + `align-items:${v === "top" ? "flex-start" : v === "bottom" ? "flex-end" : "center"};justify-content:${align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center"};`
    + `font:${st?.i ? "italic " : ""}${st?.b ? 600 : 400} ${size}px/1.3 ${st?.font ? `"${st.font}",` : ""}Inter,system-ui,sans-serif;color:${col};${fill}`
    + `${grid ? "box-shadow:inset -1px -1px 0 #D5D9E6;" : ""}${sides}-webkit-print-color-adjust:exact;print-color-adjust:exact;`;
  const t = document.createElement("span"); t.textContent = cell.text;
  t.style.cssText = `white-space:${st?.wrap ? "pre-wrap" : "pre"};text-align:${align};${st?.wrap ? "word-break:break-word;max-width:100%;" : ""}${deco ? "text-decoration:" + deco + ";" : ""}`;
  d.append(t); return d;
}
