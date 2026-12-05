// Charts in .xlsx. ExcelJS cannot write or read charts, so this module post-processes the zip (fflate, MIT):
// it adds xl/charts/chartN.xml and xl/drawings/drawingN.xml (DrawingML) on save, and reads the same parts on open.
import { Book, SheetMeta, Chart, ChartType, Rng, newChartId, colName, colIndex, DEF_COL, DEF_ROW } from "./model.js";
import { chartData, seriesColor, PALETTE, isPie, isHoriz, ChartData, Series } from "./charts.js";
declare const fflate: any;

const NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart", NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", NS_XDR = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const NS_REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const EMU = 9525;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const hex = (c: string) => c.replace("#", "").toUpperCase();

// ---------------------------------------------------------------- write
const qn = (name: string) => "'" + name.replace(/'/g, "''") + "'";
const a1 = (g: Rng) => "$" + colName(g.c1) + "$" + (g.r1 + 1) + (g.r1 === g.r2 && g.c1 === g.c2 ? "" : ":$" + colName(g.c2) + "$" + (g.r2 + 1));
const fill = (c: string, a?: number) => `<a:solidFill><a:srgbClr val="${hex(c)}">${a ? `<a:alpha val="${a}"/>` : ""}</a:srgbClr></a:solidFill>`;
const rich = (text: string, sz: number, bold: boolean) => `<c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="${bold ? 1 : 0}"/></a:pPr><a:r><a:rPr lang="en-US" sz="${sz}" b="${bold ? 1 : 0}"/><a:t>${esc(text)}</a:t></a:r></a:p></c:rich></c:tx>`;
const title = (text: string, sz: number, bold: boolean) => (text ? `<c:title>${rich(text, sz, bold)}<c:overlay val="0"/></c:title>` : "");
const numCache = (v: (number | null)[], fmt: string) => `<c:numCache><c:formatCode>${esc(fmt)}</c:formatCode><c:ptCount val="${v.length}"/>${v.map((x, i) => (x === null ? "" : `<c:pt idx="${i}"><c:v>${x}</c:v></c:pt>`)).join("")}</c:numCache>`;
const strCache = (v: string[]) => `<c:strCache><c:ptCount val="${v.length}"/>${v.map((x, i) => `<c:pt idx="${i}"><c:v>${esc(x)}</c:v></c:pt>`).join("")}</c:strCache>`;

type Role = "bar" | "line" | "area" | "scatter" | "pie" | "radar";
function serXml(ch: Chart, d: ChartData, sheet: string, s: Series, k: number, role: Role): string {
  const n = d.series.length, col = seriesColor(ch, k, n), outline = ch.style === "outline";
  let x = `<c:idx val="${k}"/><c:order val="${k}"/>`;
  x += s.nameRef ? `<c:tx><c:strRef><c:f>${esc(qn(sheet) + "!" + a1(s.nameRef))}</c:f>${strCache([s.name])}</c:strRef></c:tx>` : `<c:tx><c:v>${esc(s.name)}</c:v></c:tx>`;
  const ln = (w: number) => `<a:ln w="${w}" cap="rnd">${fill(col)}<a:round/></a:ln>`;
  if (role === "bar" || role === "area" || role === "radar") x += `<c:spPr>${role === "radar" ? `<a:noFill/>${ln(28575)}` : outline ? fill(col, 20000) + `<a:ln w="19050">${fill(col)}</a:ln>` : fill(col, role === "area" ? 55000 : undefined)}</c:spPr>`;
  else if (role === "line") x += `<c:spPr>${ln(28575)}</c:spPr>`;
  else if (role === "scatter") x += `<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr>`;
  else x += `<c:spPr><a:ln w="19050">${fill(ch.style === "outline" ? col : "FFFFFF")}</a:ln></c:spPr>`;
  if (role === "bar") x += `<c:invertIfNegative val="0"/>`;
  if (role === "line" || role === "scatter" || role === "radar") {
    const m = role === "line" && !(ch.type === "lineMarkers" || ch.type === "combo") || role === "radar";
    x += m ? `<c:marker><c:symbol val="none"/></c:marker>` : `<c:marker><c:symbol val="circle"/><c:size val="${role === "scatter" ? 8 : 7}"/><c:spPr>${fill(col)}<a:ln><a:noFill/></a:ln></c:spPr></c:marker>`;
  }
  if (role === "pie") for (let i = 0; i < d.cats.length; i++) x += `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr>${ch.style === "outline" ? fill(seriesColor(ch, i, d.cats.length), 22000) : fill(seriesColor(ch, i, d.cats.length))}<a:ln w="19050">${fill(ch.style === "outline" ? seriesColor(ch, i, d.cats.length) : "FFFFFF")}</a:ln></c:spPr></c:dPt>`;
  const fmt = d.vfmt ?? "General";
  const numCats = role === "scatter" || (d.catNums.length > 0 && d.catNums.every((v) => v !== null)); // dates and numbers keep their number format
  const catX = (tag: string) => (d.catRef ? `<c:${tag}><c:${numCats ? "numRef" : "strRef"}><c:f>${esc(qn(sheet) + "!" + a1(d.catRef))}</c:f>${numCats ? numCache(d.catNums, d.xfmt ?? "General") : strCache(d.cats)}</c:${numCats ? "numRef" : "strRef"}></c:${tag}>` : "");
  const val = (tag: string) => `<c:${tag}><c:numRef><c:f>${esc(qn(sheet) + "!" + a1(s.valRef))}</c:f>${numCache(s.vals, fmt)}</c:numRef></c:${tag}>`;
  if (role === "scatter") x += catX("xVal") + val("yVal") + `<c:smooth val="0"/>`;
  else { x += catX("cat") + val("val"); if (role === "line") x += `<c:smooth val="0"/>`; }
  return `<c:ser>${x}</c:ser>`;
}

export function chartXml(book: Book, host: SheetMeta, ch: Chart): string {
  const d = chartData(book, host, ch), sheet = d.sheet?.name ?? host.name, n = d.series.length, t = ch.type;
  const role = (k: number): Role => (t === "scatter" ? "scatter" : t === "radar" ? "radar" : isPie(t) ? "pie" : t === "combo" ? (n > 1 && k === n - 1 ? "line" : "bar") : t === "line" || t === "lineMarkers" ? "line" : t === "area" || t === "stackedArea" ? "area" : "bar");
  const sers = (r: Role) => d.series.map((s, k) => (role(k) === r ? serXml(ch, d, sheet, s, k, r) : "")).join("");
  const dl = ch.labels ? `<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:showLegendKey val="0"/><c:showVal val="${isPie(t) ? 0 : 1}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="${isPie(t) ? 1 : 0}"/><c:showBubbleSize val="0"/></c:dLbls>` : "";
  const AX1 = 111111, AX2 = 222222, axIds = `<c:axId val="${AX1}"/><c:axId val="${AX2}"/>`;
  const stacked = /^stacked/.test(t), pct = t === "stackedColumn100";
  let plot = "";
  const bars = () => `<c:barChart><c:barDir val="${isHoriz(t) ? "bar" : "col"}"/><c:grouping val="${pct ? "percentStacked" : stacked ? "stacked" : "clustered"}"/><c:varyColors val="0"/>${sers("bar")}${dl}<c:gapWidth val="${stacked ? 60 : 50}"/>${stacked || pct ? '<c:overlap val="100"/>' : ""}${axIds}</c:barChart>`;
  const lines = () => `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers("line")}${dl}<c:marker val="1"/>${axIds}</c:lineChart>`;
  if (t === "combo") plot = (d.series.length > 1 ? bars() + lines() : bars());
  else if (t === "line" || t === "lineMarkers") plot = lines();
  else if (t === "area" || t === "stackedArea") plot = `<c:areaChart><c:grouping val="${t === "stackedArea" ? "stacked" : "standard"}"/><c:varyColors val="0"/>${sers("area")}${dl}${axIds}</c:areaChart>`;
  else if (t === "pie") plot = `<c:pieChart><c:varyColors val="1"/>${sers("pie")}${dl}<c:firstSliceAng val="0"/></c:pieChart>`;
  else if (t === "donut") plot = `<c:doughnutChart><c:varyColors val="1"/>${sers("pie")}${dl}<c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart>`;
  else if (t === "scatter") plot = `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${sers("scatter")}${dl}${axIds}</c:scatterChart>`;
  else if (t === "radar") plot = `<c:radarChart><c:radarStyle val="marker"/><c:varyColors val="0"/>${sers("radar")}${dl}${axIds}</c:radarChart>`;
  else plot = bars();
  const line = `<c:spPr><a:ln w="9525">${fill("E4E7F0")}</a:ln></c:spPr>`;
  const grid = (on: boolean) => (on ? `<c:majorGridlines><c:spPr><a:ln w="9525">${fill("E4E7F0")}</a:ln></c:spPr></c:majorGridlines>` : "");
  const tick = `<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln w="9525">${fill("B8BDD0")}</a:ln></c:spPr>`;
  const txt = `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900">${fill("6B7186")}</a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;
  const catNumeric = d.catNums.length > 0 && d.catNums.every((v) => v !== null), catTick = catNumeric && d.xfmt ? tick.replace('<c:numFmt formatCode="General" sourceLinked="1"/>', `<c:numFmt formatCode="${esc(d.xfmt)}" sourceLinked="0"/>`) : tick;
  let axes = "";
  if (!isPie(t)) {
    const horiz = isHoriz(t), hz = (axPos: string) => axPos === "b" || axPos === "t";
    const catPos = horiz ? "l" : "b", valPos = horiz ? "b" : "l";
    const ttl = (pos: string) => title(hz(pos) ? ch.xTitle : ch.yTitle, 1000, true);
    const valFmt = d.vfmt ? `<c:numFmt formatCode="${esc(d.vfmt)}" sourceLinked="0"/>` : `<c:numFmt formatCode="General" sourceLinked="1"/>`;
    if (t === "scatter") {
      const xfmt = d.xfmt ? `<c:numFmt formatCode="${esc(d.xfmt)}" sourceLinked="0"/>` : `<c:numFmt formatCode="General" sourceLinked="1"/>`;
      axes = `<c:valAx><c:axId val="${AX1}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/>${grid(ch.grid)}${ttl("b")}${xfmt}<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${line}${txt}<c:crossAx val="${AX2}"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>`
        + `<c:valAx><c:axId val="${AX2}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>${grid(ch.grid)}${ttl("l")}${valFmt}<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${line}${txt}<c:crossAx val="${AX1}"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>`;
    } else {
      axes = `<c:catAx><c:axId val="${AX1}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${catPos}"/>${ttl(catPos)}${catTick}${txt}<c:crossAx val="${AX2}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`
        + `<c:valAx><c:axId val="${AX2}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${valPos}"/>${grid(ch.grid)}${ttl(valPos)}${valFmt}<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${txt}<c:crossAx val="${AX1}"/><c:crosses val="autoZero"/><c:crossBetween val="${t === "area" || t === "stackedArea" ? "midCat" : "between"}"/></c:valAx>`;
    }
  }
  const lp: Record<string, string> = { top: "t", bottom: "b", left: "l", right: "r" };
  const legend = ch.legend !== "none" ? `<c:legend><c:legendPos val="${lp[ch.legend]}"/><c:overlay val="0"/>${txt}</c:legend>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}"><c:roundedCorners val="0"/><c:chart>${title(ch.title, 1400, true)}<c:autoTitleDeleted val="${ch.title ? 0 : 1}"/><c:plotArea><c:layout/>${plot}${axes}</c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>`
    + `<c:spPr>${fill("FFFFFF")}<a:ln w="9525">${fill("E4E7F0")}</a:ln></c:spPr></c:chartSpace>`;
}

/** Cell and offset (EMU) under a pixel position, given the sheet's column widths or row heights. */
export function toAnchor(sh: SheetMeta, px: number, axis: "col" | "row"): { i: number; off: number } {
  let acc = 0;
  for (let i = 0; i < 100000; i++) {
    const sz = axis === "col" ? sh.colW[i] ?? DEF_COL : sh.hidden.has(i) ? 0 : sh.rowH[i] ?? DEF_ROW;
    if (px < acc + sz) return { i, off: Math.round((px - acc) * EMU) };
    acc += sz;
  }
  return { i: 0, off: 0 };
}
function fromAnchor(sh: SheetMeta, i: number, off: number, axis: "col" | "row"): number {
  let acc = 0; for (let k = 0; k < i; k++) acc += axis === "col" ? sh.colW[k] ?? DEF_COL : sh.hidden.has(k) ? 0 : sh.rowH[k] ?? DEF_ROW;
  return acc + off / EMU;
}

const rel = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="${NS_R}/${type}" Target="${target}"/>`;
const rels = (items: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${NS_REL}">${items}</Relationships>`;

/** Add the charts of every sheet to an .xlsx written by ExcelJS. Returns the input untouched when there are none. */
export function addCharts(bytes: Uint8Array, book: Book): Uint8Array {
  if (!book.sheets.some((s) => s.charts.length)) return bytes;
  const files: Record<string, Uint8Array> = fflate.unzipSync(bytes), td = new TextDecoder(), te = new TextEncoder();
  const get = (p: string) => (files[p] ? td.decode(files[p]) : null), put = (p: string, s: string) => { files[p] = te.encode(s); };
  const wb = get("xl/workbook.xml") ?? "", wrels = get("xl/_rels/workbook.xml.rels") ?? "";
  const target = new Map<string, string>(); for (const m of wrels.matchAll(/<Relationship\b[^>]*>/g)) { const id = /\bId="([^"]*)"/.exec(m[0])?.[1], tg = /\bTarget="([^"]*)"/.exec(m[0])?.[1]; if (id && tg) target.set(id, tg); }
  const sheetPath = new Map<string, string>();
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) { const nm = /\bname="([^"]*)"/.exec(m[0])?.[1], rid = /\br:id="([^"]*)"/.exec(m[0])?.[1], tg = rid ? target.get(rid) : undefined; if (nm && tg) sheetPath.set(unesc(nm), tg.startsWith("/") ? tg.slice(1) : "xl/" + tg); }
  let ct = get("[Content_Types].xml") ?? "", nChart = 0, nDraw = 0;
  for (const sh of book.sheets) {
    const sp = sheetPath.get(sh.name); if (!sp || !sh.charts.length) continue;
    nDraw++; const anchors: string[] = [], drels: string[] = [];
    sh.charts.forEach((ch, i) => {
      nChart++; put(`xl/charts/chart${nChart}.xml`, chartXml(book, sh, ch));
      ct = ct.replace("</Types>", `<Override PartName="/xl/charts/chart${nChart}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`);
      drels.push(rel("rId" + (i + 1), "chart", `../charts/chart${nChart}.xml`));
      const f = toAnchor(sh, ch.x, "col"), fr = toAnchor(sh, ch.y, "row"), to = toAnchor(sh, ch.x + ch.w, "col"), tr = toAnchor(sh, ch.y + ch.h, "row");
      anchors.push(`<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${f.i}</xdr:col><xdr:colOff>${f.off}</xdr:colOff><xdr:row>${fr.i}</xdr:row><xdr:rowOff>${fr.off}</xdr:rowOff></xdr:from><xdr:to><xdr:col>${to.i}</xdr:col><xdr:colOff>${to.off}</xdr:colOff><xdr:row>${tr.i}</xdr:row><xdr:rowOff>${tr.off}</xdr:rowOff></xdr:to>`
        + `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Chart ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" xmlns:r="${NS_R}" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`);
    });
    put(`xl/drawings/drawing${nDraw}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="${NS_XDR}" xmlns:a="${NS_A}">${anchors.join("")}</xdr:wsDr>`);
    put(`xl/drawings/_rels/drawing${nDraw}.xml.rels`, rels(drels.join("")));
    ct = ct.replace("</Types>", `<Override PartName="/xl/drawings/drawing${nDraw}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);
    // the sheet: a relationship to the drawing and a <drawing> element in the right place
    const dir = sp.slice(0, sp.lastIndexOf("/")), base = sp.slice(sp.lastIndexOf("/") + 1), rp = `${dir}/_rels/${base}.rels`;
    const drel = rel("rIdDrawing" + nDraw, "drawing", `../drawings/drawing${nDraw}.xml`), cur = get(rp);
    put(rp, cur ? cur.replace("</Relationships>", drel + "</Relationships>") : rels(drel));
    let x = get(sp) ?? ""; if (!/<worksheet\b[^>]*xmlns:r=/.test(x)) x = x.replace("<worksheet", `<worksheet xmlns:r="${NS_R}"`);
    const el = `<drawing r:id="rIdDrawing${nDraw}"/>`, at = x.search(/<(legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b/);
    x = at >= 0 ? x.slice(0, at) + el + x.slice(at) : x.replace("</worksheet>", el + "</worksheet>"); put(sp, x);
  }
  put("[Content_Types].xml", ct);
  return fflate.zipSync(files, { level: 6 });
}

// ---------------------------------------------------------------- read
interface Node { n: string; a: Record<string, string>; k: Node[]; t: string }
/** A small XML reader (elements, attributes, text); namespaces are dropped from names. */
function xml(s: string): Node {
  const root: Node = { n: "", a: {}, k: [], t: "" }, stack = [root];
  for (const m of s.matchAll(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) { stack[stack.length - 1].t += unesc(m[5]); continue; }
    if (!m[2]) continue;
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    const a: Record<string, string> = {}; for (const x of (m[3] || "").matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[x[1].replace(/^.*:/, "")] = unesc(x[2] ?? x[3]);
    const node: Node = { n: m[2].replace(/^.*:/, ""), a, k: [], t: "" }; stack[stack.length - 1].k.push(node); if (!m[4]) stack.push(node);
  }
  return root.k[0] ?? root;
}
const kid = (n: Node | undefined, name: string) => n?.k.find((x) => x.n === name);
const kids = (n: Node | undefined, name: string) => n?.k.filter((x) => x.n === name) ?? [];
const deep = (n: Node | undefined, name: string): Node[] => (n ? n.k.flatMap((x) => (x.n === name ? [x, ...deep(x, name)] : deep(x, name))) : []);
const text = (n: Node | undefined) => deep(n, "t").map((x) => x.t).join("");
const av = (n: Node | undefined, name: string) => kid(n, name)?.a.val;

function parseRef(f: string | undefined): { sheet: string; g: Rng } | null {
  if (!f) return null; const m = /^(?:'((?:[^']|'')+)'|([^!']+))!\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/.exec(f.trim()); if (!m) return null;
  const c1 = colIndex(m[3]), r1 = +m[4] - 1, c2 = m[5] ? colIndex(m[5]) : c1, r2 = m[6] ? +m[6] - 1 : r1;
  return { sheet: (m[1] ?? m[2]).replace(/''/g, "'"), g: { r1: Math.min(r1, r2), c1: Math.min(c1, c2), r2: Math.max(r1, r2), c2: Math.max(c1, c2) } };
}
const colorOf = (sp: Node | undefined): string | undefined => { const c = deep(sp, "srgbClr")[0]; return c?.a.val && /^[0-9A-Fa-f]{6}$/.test(c.a.val) ? "#" + c.a.val.toUpperCase() : undefined; };

export interface ReadChart { sheet: string; chart: Chart }
/** Charts found in an .xlsx. `skipped` counts charts of a kind this app does not draw, or without cell references. */
export function readCharts(bytes: Uint8Array, sheetOf: (name: string) => SheetMeta | undefined): { found: ReadChart[]; skipped: number } {
  const out = { found: [] as ReadChart[], skipped: 0 };
  let files: Record<string, Uint8Array>; try { files = fflate.unzipSync(bytes, { filter: (f: any) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/_rels\/|drawings\/|charts\/chart)/.test(f.name) }); } catch { return out; }
  const td = new TextDecoder(), get = (p: string) => (files[p] ? td.decode(files[p]) : null);
  const wbx = get("xl/workbook.xml"); if (!wbx) return out;
  const relMap = (p: string): Map<string, string> => { const mp = new Map<string, string>(); const s = get(p); if (s) for (const m of s.matchAll(/<Relationship\b[^>]*>/g)) { const id = /\bId="([^"]*)"/.exec(m[0])?.[1], tg = /\bTarget="([^"]*)"/.exec(m[0])?.[1]; if (id && tg) mp.set(id, tg); } return mp; };
  const resolve = (dir: string, tg: string) => { if (tg.startsWith("/")) return tg.slice(1); const parts = (dir + "/" + tg).split("/"), o: string[] = []; for (const p of parts) { if (p === "..") o.pop(); else if (p && p !== ".") o.push(p); } return o.join("/"); };
  const wrel = relMap("xl/_rels/workbook.xml.rels");
  for (const m of wbx.matchAll(/<sheet\b[^>]*>/g)) {
    const nm = /\bname="([^"]*)"/.exec(m[0])?.[1], rid = /\br:id="([^"]*)"/.exec(m[0])?.[1]; if (!nm || !rid || !wrel.get(rid)) continue;
    const name = unesc(nm), sp = resolve("xl", wrel.get(rid)!), dir = sp.slice(0, sp.lastIndexOf("/")), srel = relMap(`${dir}/_rels/${sp.slice(sp.lastIndexOf("/") + 1)}.rels`);
    const host = sheetOf(name); const drawingRel = [...srel].find(([, t]) => /drawings\/[^/]+\.xml$/.test(t)); if (!drawingRel) continue;
    const dp = resolve(dir, drawingRel[1]), dx = get(dp); if (!dx) continue; if (!host) continue;
    const drel = relMap(`${dp.slice(0, dp.lastIndexOf("/"))}/_rels/${dp.slice(dp.lastIndexOf("/") + 1)}.rels`), root = xml(dx);
    for (const an of root.k) {
      const gf = kid(an, "graphicFrame"), cref = deep(gf, "chart")[0]; if (!cref) continue;
      const cp = drel.get(cref.a.id); const cx = cp ? get(resolve(dp.slice(0, dp.lastIndexOf("/")), cp)) : null; if (!cx) { out.skipped++; continue; }
      let x = 40, y = 40, w = 480, h = 300;
      const pt = (n: Node | undefined, ax: "col" | "row") => fromAnchor(host, +(kid(n, ax)?.t ?? 0), +(kid(n, ax + "Off")?.t ?? 0) , ax);
      if (an.n === "twoCellAnchor") { const f = kid(an, "from"), t = kid(an, "to"); x = pt(f, "col"); y = pt(f, "row"); w = pt(t, "col") - x; h = pt(t, "row") - y; }
      else if (an.n === "oneCellAnchor") { const f = kid(an, "from"), e = kid(an, "ext"); x = pt(f, "col"); y = pt(f, "row"); w = +(e?.a.cx ?? 0) / EMU; h = +(e?.a.cy ?? 0) / EMU; }
      else if (an.n === "absoluteAnchor") { const p = kid(an, "pos"), e = kid(an, "ext"); x = +(p?.a.x ?? 0) / EMU; y = +(p?.a.y ?? 0) / EMU; w = +(e?.a.cx ?? 0) / EMU; h = +(e?.a.cy ?? 0) / EMU; }
      if (!(w >= 60 && h >= 60)) { w = 480; h = 300; }
      const ch = parseChart(cx, name); if (!ch) { out.skipped++; continue; }
      ch.x = Math.max(0, Math.round(x)); ch.y = Math.max(0, Math.round(y)); ch.w = Math.round(w); ch.h = Math.round(h);
      out.found.push({ sheet: name, chart: ch });
    }
  }
  return out;
}

function parseChart(src: string, hostName: string): Chart | null {
  const root = xml(src), chart = kid(root, "chart"), plot = kid(chart, "plotArea"); if (!plot) return null;
  const groups = plot.k.filter((n) => /Chart$/.test(n.n));
  const names = groups.map((g) => g.n);
  if (!groups.length || names.some((n) => !/^(bar|line|area|pie|doughnut|scatter|radar)Chart$/.test(n))) return null;
  let type: ChartType; const g0 = groups[0], grouping = av(g0, "grouping") ?? "standard";
  const serNodes = groups.flatMap((g) => kids(g, "ser"));
  if (names.includes("barChart") && names.includes("lineChart")) type = "combo";
  else if (g0.n === "barChart") { const horiz = av(g0, "barDir") === "bar"; type = horiz ? (grouping === "clustered" ? "bar" : "stackedBar") : grouping === "percentStacked" ? "stackedColumn100" : grouping === "stacked" ? "stackedColumn" : "column"; }
  else if (g0.n === "lineChart") type = serNodes.some((s) => { const m = kid(s, "marker"); return !m || av(m, "symbol") !== "none"; }) ? "lineMarkers" : "line";
  else if (g0.n === "areaChart") type = grouping === "standard" ? "area" : "stackedArea";
  else type = g0.n === "pieChart" ? "pie" : g0.n === "doughnutChart" ? "donut" : g0.n === "scatterChart" ? "scatter" : "radar";
  // series references
  let sheet = "", box: Rng | null = null, byRows = false, header = false; const colors: string[] = [];
  const add = (r: { sheet: string; g: Rng } | null, role: "val" | "name" | "cat") => {
    if (!r) return; if (!sheet) sheet = r.sheet; if (r.sheet !== sheet) return;
    if (role === "val" && !box && r.g.r1 === r.g.r2 && r.g.c2 > r.g.c1) byRows = true;
    box = box ? { r1: Math.min(box.r1, r.g.r1), c1: Math.min(box.c1, r.g.c1), r2: Math.max(box.r2, r.g.r2), c2: Math.max(box.c2, r.g.c2) } : { ...r.g };
    if (role === "name") header = true;
  };
  const fOf = (n: Node | undefined) => deep(n, "f")[0]?.t;
  serNodes.forEach((s, i) => {
    const vn = kid(s, "val") ?? kid(s, "yVal"); const v = parseRef(fOf(vn)); add(v, "val");
    add(parseRef(fOf(kid(s, "tx"))), "name"); add(parseRef(fOf(kid(s, "cat") ?? kid(s, "xVal"))), "cat");
    const c = colorOf(kid(s, "spPr")); if (c && !isPie(type)) colors[i] = c;
    if (isPie(type) && i === 0) for (const p of kids(s, "dPt")) { const ix = +(av(p, "idx") ?? -1), pc = colorOf(kid(p, "spPr")); if (ix >= 0 && ix < 6 && pc) colors[ix] = pc; }
  });
  if (!box || !sheet) return null;
  const ch: Chart = { id: newChartId(), type, x: 0, y: 0, w: 480, h: 300, ref: box, byRows, header, title: "", xTitle: "", yTitle: "", legend: "none", labels: false, grid: false, colors: [], style: "solid" };
  if (sheet !== hostName) ch.dataSheet = sheet;
  for (let i = 0; i < 6; i++) ch.colors[i] = colors[i] && colors[i] !== PALETTE[i] ? colors[i] : "";
  while (ch.colors.length && !ch.colors[ch.colors.length - 1]) ch.colors.pop();
  const tt = kid(chart, "title"); if (tt && av(chart, "autoTitleDeleted") !== "1") ch.title = text(tt).trim();
  const lg = kid(chart, "legend"); if (lg && !kid(lg, "delete")) ch.legend = ({ t: "top", b: "bottom", l: "left", r: "right", tr: "right" } as any)[av(lg, "legendPos") ?? "r"] ?? "right";
  ch.labels = deep(plot, "dLbls").some((d) => (av(d, "showVal") === "1" || av(d, "showPercent") === "1") && !kid(d, "delete"));
  for (const ax of plot.k.filter((n) => /^(catAx|valAx|dateAx|serAx)$/.test(n.n))) {
    if (ax.n !== "catAx" && ax.n !== "dateAx" && kid(ax, "majorGridlines")) ch.grid = true;
    const tl = text(kid(ax, "title")).trim(), pos = av(ax, "axPos");
    if (tl) { if (pos === "b" || pos === "t") ch.xTitle = tl; else ch.yTitle = tl; }
  }
  if (type === "radar") ch.grid = true;
  return ch;
}
