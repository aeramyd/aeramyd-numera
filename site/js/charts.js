import { newChartId, norm, region } from "./model.js";
import { formatValue, isDateFormat } from "./numfmt.js";
export const PALETTE = ["#5546FF", "#14A38B", "#E8A33D", "#E4577D", "#3AA0E0", "#8A92AD"];
export const CHART_TYPES = [
    { type: "column", label: "Column" }, { type: "stackedColumn", label: "Stacked column" }, { type: "stackedColumn100", label: "100% stacked column" },
    { type: "bar", label: "Bar" }, { type: "stackedBar", label: "Stacked bar" }, { type: "line", label: "Line" }, { type: "lineMarkers", label: "Line with markers" },
    { type: "area", label: "Area" }, { type: "stackedArea", label: "Stacked area" }, { type: "pie", label: "Pie" }, { type: "donut", label: "Donut" },
    { type: "scatter", label: "Scatter" }, { type: "combo", label: "Combo (column + line)" }, { type: "radar", label: "Radar" },
];
export const isPie = (t) => t === "pie" || t === "donut";
export const isHoriz = (t) => t === "bar" || t === "stackedBar";
export const isStackedType = (t) => /^stacked/.test(t);
export function chartData(book, host, ch) {
    const sh = ch.dataSheet ? book.sheets.find((s) => s.name === ch.dataSheet) ?? null : host;
    const out = { cats: [], catNums: [], series: [], sheet: sh };
    if (!sh)
        return out;
    const g = norm(ch.ref), by = ch.byRows;
    const nI = by ? g.c2 - g.c1 + 1 : g.r2 - g.r1 + 1, nJ = by ? g.r2 - g.r1 + 1 : g.c2 - g.c1 + 1;
    const at = (i, j) => (by ? { r: g.r1 + j, c: g.c1 + i } : { r: g.r1 + i, c: g.c1 + j });
    const val = (i, j) => { const p = at(i, j); return book.value(sh.id, p.r, p.c); };
    const rect = (i1, j1, i2, j2) => { const a = at(i1, j1), b = at(i2, j2); return { r1: a.r, c1: a.c, r2: b.r, c2: b.c }; };
    const fmtOf = (i, j) => { const p = at(i, j); return sh.styles.get(p.r + "," + p.c)?.fmt; };
    const i0 = ch.header ? 1 : 0;
    if (nI - i0 < 1)
        return out;
    let hasCats = false;
    if (nJ > 1) {
        if (ch.type === "scatter")
            hasCats = true;
        else {
            let nums = 0, other = 0, date = false;
            for (let i = i0; i < nI; i++) {
                const v = val(i, 0);
                if (typeof v === "number") {
                    nums++;
                    const f = fmtOf(i, 0);
                    if (f && isDateFormat(f))
                        date = true;
                }
                else if (v !== null && v !== undefined)
                    other++;
            }
            hasCats = date || other > 0 || nums === 0;
        }
    }
    const j0 = hasCats ? 1 : 0;
    for (let i = i0; i < nI; i++) {
        if (hasCats) {
            const p = at(i, 0), v = book.value(sh.id, p.r, p.c);
            out.cats.push(book.cell(sh, p.r, p.c).text);
            out.catNums.push(typeof v === "number" ? v : null);
        }
        else {
            out.cats.push(String(i - i0 + 1));
            out.catNums.push(null);
        }
    }
    if (hasCats) {
        out.catRef = rect(i0, 0, nI - 1, 0);
        const f = fmtOf(i0, 0);
        if (f)
            out.xfmt = f;
    }
    for (let j = j0; j < nJ; j++) {
        const vals = [];
        let any = false;
        for (let i = i0; i < nI; i++) {
            const v = val(i, j);
            const n = typeof v === "number" ? v : null;
            if (n !== null)
                any = true;
            vals.push(n);
        }
        if (!any)
            continue;
        const nm = ch.header ? val(0, j) : null;
        out.series.push({ name: nm !== null && nm !== undefined && typeof nm !== "object" && String(nm) !== "" ? String(nm) : "Series " + (out.series.length + 1), vals, valRef: rect(i0, j, nI - 1, j), nameRef: ch.header ? rect(0, j, 0, j) : undefined });
        if (!out.vfmt) {
            const f = fmtOf(i0, j);
            if (f && !isDateFormat(f))
                out.vfmt = f;
        }
    }
    if (isPie(ch.type) && out.series.length > 1)
        out.series.length = 1;
    return out;
}
export function newChart(book, sh, g, type, view) {
    if (g.r1 === g.r2 && g.c1 === g.c2)
        g = region(book, sh, g.r1, g.c1);
    const rows = g.r2 - g.r1 + 1, cols = g.c2 - g.c1 + 1, byRows = cols > rows && rows > 1;
    const nI = byRows ? cols : rows, nJ = byRows ? rows : cols;
    const v = (i, j) => book.value(sh.id, byRows ? g.r1 + j : g.r1 + i, byRows ? g.c1 + i : g.c1 + j);
    let header = false;
    if (nI > 1) {
        for (let j = nJ > 1 ? 1 : 0; j < nJ; j++)
            if (typeof v(0, j) === "string")
                header = true;
    }
    const w = Math.min(520, Math.max(300, view.w - 60)), hh = Math.min(320, Math.max(220, view.h - 60));
    const ch = { id: newChartId(), type, x: Math.round(view.x + 30), y: Math.round(view.y + 30), w: Math.round(w), h: Math.round(hh), ref: { ...g }, byRows, header, title: "", xTitle: "", yTitle: "", legend: "none", labels: false, grid: true, colors: [], style: "solid" };
    const d = chartData(book, sh, ch);
    if (d.series.length > 1 || isPie(type))
        ch.legend = "bottom";
    return ch;
}
export const THEME_LIGHT = { bg: "#FFFFFF", text: "#1E2438", muted: "#6B7186", grid: "#E4E7F0", axis: "#B8BDD0" };
export const THEME_DARK = { bg: "#0B1020", text: "#F5F6FA", muted: "#9AA0B4", grid: "#232A44", axis: "#3A4160" };
const FONT = (s, w = 400) => `${w} ${s}px Inter, system-ui, sans-serif`;
function mix(a, b, t) {
    const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const x = p(a), y = p(b);
    return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
export function seriesColor(ch, i, n) {
    if (ch.colors[i])
        return ch.colors[i];
    if (ch.style === "mono")
        return mix(PALETTE[0], "#FFFFFF", n > 1 ? (i / (n - 1)) * 0.72 : 0);
    return PALETTE[i % PALETTE.length];
}
const alpha = (hex, a) => { const p = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return `rgba(${p[0]},${p[1]},${p[2]},${a})`; };
const lum = (hex) => { const p = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]; };
function niceTicks(lo, hi, n = 5) {
    if (!(hi > lo))
        hi = lo + 1;
    const raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p, step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
    const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step, out = [];
    for (let v = a; v <= b + step / 2; v += step)
        out.push(+v.toFixed(10));
    return out;
}
export function drawChart(ctx, W, H, ch, d, t) {
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const text = (s, x, y, o = {}) => {
        ctx.font = FONT(o.size ?? 11, o.w ?? 400);
        ctx.fillStyle = o.c ?? t.muted;
        ctx.textAlign = o.a ?? "left";
        ctx.textBaseline = o.b ?? "middle";
        if (o.rot) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(o.rot);
            ctx.fillText(s, 0, 0);
            ctx.restore();
        }
        else
            ctx.fillText(s, x, y);
    };
    const tw = (s, size = 11, w = 400) => { ctx.font = FONT(size, w); return ctx.measureText(s).width; };
    const clip = (s, max, size = 11) => { if (tw(s, size) <= max)
        return s; while (s.length > 1 && tw(s + "…", size) > max)
        s = s.slice(0, -1); return s + "…"; };
    const n = d.series.length, pie = isPie(ch.type);
    const fnum = (v) => (d.vfmt ? formatValue(v, d.vfmt).text : v.toLocaleString("en-US", { maximumFractionDigits: 2 }));
    let top = 10, bot = H - 10, left = 12, right = W - 12;
    if (ch.title) {
        text(clip(ch.title, W - 28, 14), 14, 20, { size: 14, w: 600, c: t.text });
        top = 38;
    }
    if (!n || !d.cats.length) {
        text("Select a range that contains numbers.", W / 2, H / 2, { a: "center" });
        ctx.restore();
        return;
    }
    const entries = pie ? d.cats.map((c, i) => ({ name: c, color: seriesColor(ch, i, d.cats.length) })) : d.series.map((s, i) => ({ name: s.name, color: seriesColor(ch, i, n) }));
    if (ch.legend !== "none" && entries.length) {
        const iw = entries.map((e) => 10 + 6 + Math.min(tw(e.name), 160) + 16);
        if (ch.legend === "top" || ch.legend === "bottom") {
            const rowsL = [[]];
            let used = 0;
            iw.forEach((w, i) => { if (used + w > W - 24 && rowsL[rowsL.length - 1].length) {
                rowsL.push([]);
                used = 0;
            } rowsL[rowsL.length - 1].push(i); used += w; });
            const hh = rowsL.length * 18 + 4, y0 = ch.legend === "top" ? top : bot - hh;
            rowsL.forEach((row, ri) => { const wsum = row.reduce((a, i) => a + iw[i], 0) - 16; let x = (W - wsum) / 2; for (const i of row) {
                ctx.fillStyle = entries[i].color;
                ctx.fillRect(x, y0 + ri * 18 + 4, 10, 10);
                text(clip(entries[i].name, 160), x + 16, y0 + ri * 18 + 9, { c: t.text });
                x += iw[i];
            } });
            if (ch.legend === "top")
                top += hh;
            else
                bot -= hh;
        }
        else {
            const wL = Math.max(...iw) - 10, x0 = ch.legend === "left" ? left : right - wL, maxRows = Math.max(1, Math.floor((bot - top) / 18)), shown = entries.slice(0, maxRows);
            const y0 = (top + bot) / 2 - (shown.length * 18) / 2;
            shown.forEach((e, i) => { ctx.fillStyle = e.color; ctx.fillRect(x0, y0 + i * 18 + 4, 10, 10); text(clip(e.name, 160), x0 + 16, y0 + i * 18 + 9, { c: t.text }); });
            if (ch.legend === "left")
                left += wL + 8;
            else
                right -= wL + 8;
        }
    }
    const horiz = isHoriz(ch.type);
    if (ch.xTitle && !pie) {
        text(clip(ch.xTitle, right - left), (left + right) / 2, bot - 8, { a: "center", size: 11, w: 500 });
        bot -= 20;
    }
    if (ch.yTitle && !pie) {
        text(clip(ch.yTitle, bot - top), left + 8, (top + bot) / 2, { a: "center", size: 11, w: 500, rot: -Math.PI / 2 });
        left += 20;
    }
    if (pie) {
        drawPie();
        ctx.restore();
        return;
    }
    if (ch.type === "radar") {
        drawRadar();
        ctx.restore();
        return;
    }
    const scatter = ch.type === "scatter", stacked = isStackedType(ch.type) && ch.type !== "stackedArea", stackedArea = ch.type === "stackedArea", pct = ch.type === "stackedColumn100";
    const nC = d.cats.length;
    const role = d.series.map((_, i) => scatter ? "scatter" : ch.type === "combo" ? (n > 1 && i === n - 1 ? "line" : "bar") : /^(line)/.test(ch.type) ? "line" : /area/i.test(ch.type) ? "area" : "bar");
    const markers = ch.type === "lineMarkers" || ch.type === "combo" || scatter;
    const lay = d.series.map(() => new Array(nC).fill(null));
    let lo = 0, hi = 0, minV = Infinity, maxV = -Infinity;
    const stackIt = stacked || stackedArea;
    for (let i = 0; i < nC; i++) {
        let pos = 0, neg = 0;
        const tot = pct ? d.series.reduce((a, s) => a + Math.abs(s.vals[i] ?? 0), 0) || 1 : 1;
        d.series.forEach((s, k) => {
            let v = s.vals[i];
            if (v === null || v === undefined)
                return;
            if (pct)
                v = v / tot;
            minV = Math.min(minV, v);
            maxV = Math.max(maxV, v);
            if (stackIt && role[k] !== "line") {
                if (v >= 0) {
                    lay[k][i] = [pos, pos + v];
                    pos += v;
                }
                else {
                    lay[k][i] = [neg, neg + v];
                    neg += v;
                }
            }
            else
                lay[k][i] = [role[k] === "line" || scatter ? v : 0, v];
            lo = Math.min(lo, lay[k][i][0], lay[k][i][1]);
            hi = Math.max(hi, lay[k][i][0], lay[k][i][1]);
        });
    }
    if (pct) {
        lo = 0;
        hi = 1;
    }
    if ((scatter || role.every((r) => r === "line")) && minV > 0 && minV > (maxV * 5) / 6)
        lo = minV - (maxV - minV || 1) * 0.5;
    const ticks = niceTicks(lo, hi);
    lo = ticks[0];
    hi = ticks[ticks.length - 1];
    const vt = (v) => (pct ? Math.round(v * 100) + "%" : fnum(v));
    let xs = [], xticks = [], xlo = 0, xhi = 1;
    if (scatter) {
        xs = d.catNums.map((v, i) => v ?? i + 1);
        xticks = niceTicks(Math.min(...xs), Math.max(...xs));
        xlo = xticks[0];
        xhi = xticks[xticks.length - 1];
    }
    const xt = (v) => (d.xfmt ? formatValue(v, d.xfmt).text : v.toLocaleString("en-US", { maximumFractionDigits: 2 }));
    const lw = horiz ? Math.min(110, Math.max(...d.cats.map((c) => tw(c)))) : Math.max(...ticks.map((v) => tw(vt(v))));
    const pl = left + lw + 10, pr = right - 12, pt = top + 8 + (ch.labels ? 6 : 0), pb = bot - 24;
    if (pr - pl < 30 || pb - pt < 30) {
        ctx.restore();
        return;
    }
    const vpos = (v) => (horiz ? pl + ((v - lo) / (hi - lo)) * (pr - pl) : pb - ((v - lo) / (hi - lo)) * (pb - pt));
    const xpos = (v) => pl + ((v - xlo) / (xhi - xlo)) * (pr - pl);
    const cband = (horiz ? pb - pt : pr - pl) / nC;
    const cpos = (i) => (horiz ? pb - (i + 0.5) * cband : pl + (i + 0.5) * cband);
    ctx.lineWidth = 1;
    for (const v of ticks) {
        const p = vpos(v);
        ctx.strokeStyle = v === 0 ? t.axis : t.grid;
        ctx.beginPath();
        if (horiz) {
            ctx.moveTo(p, pt);
            ctx.lineTo(p, pb);
        }
        else {
            ctx.moveTo(pl, p);
            ctx.lineTo(pr, p);
        }
        if (ch.grid || v === 0)
            ctx.stroke();
        if (horiz)
            text(vt(v), p, pb + 12, { a: "center" });
        else
            text(vt(v), pl - 8, p, { a: "right" });
    }
    if (scatter) {
        for (const v of xticks) {
            const p = xpos(v);
            if (ch.grid) {
                ctx.strokeStyle = t.grid;
                ctx.beginPath();
                ctx.moveTo(p, pt);
                ctx.lineTo(p, pb);
                ctx.stroke();
            }
            text(xt(v), p, pb + 12, { a: "center" });
        }
    }
    else {
        ctx.strokeStyle = t.axis;
        ctx.beginPath();
        if (horiz) {
            ctx.moveTo(vpos(Math.max(lo, 0)), pt);
            ctx.lineTo(vpos(Math.max(lo, 0)), pb);
        }
        else {
            ctx.moveTo(pl, vpos(Math.max(lo, 0)));
            ctx.lineTo(pr, vpos(Math.max(lo, 0)));
        }
        ctx.stroke();
        const maxW = horiz ? lw : cband - 4, step = horiz ? Math.max(1, Math.ceil(16 / cband)) : Math.max(1, Math.ceil((Math.max(...d.cats.map((c) => Math.min(tw(c), 90))) + 8) / cband));
        d.cats.forEach((c, i) => { if (i % step)
            return; if (horiz)
            text(clip(c, maxW), pl - 8, cpos(i), { a: "right" });
        else
            text(clip(c, Math.max(30, maxW * step)), cpos(i), pb + 12, { a: "center" }); });
    }
    const nb = stacked ? 1 : role.filter((r) => r === "bar").length;
    const groupW = cband * (stacked ? 0.62 : 0.72), each = groupW / Math.max(1, nb);
    let bi = 0;
    const outline = ch.style === "outline";
    const label = (s, x, y, c, a = "center", b = "alphabetic") => text(s, x, y, { size: 10, c, a, b });
    d.series.forEach((s, k) => {
        if (role[k] !== "bar")
            return;
        const col = seriesColor(ch, k, n), idx = stacked ? 0 : bi++;
        for (let i = 0; i < nC; i++) {
            const L = lay[k][i];
            if (!L)
                continue;
            const off = -groupW / 2 + (horiz ? nb - 1 - idx : idx) * each, a = vpos(L[0]), b = vpos(L[1]);
            const rx = horiz ? Math.min(a, b) : cpos(i) + off, ry = horiz ? cpos(i) + off : Math.min(a, b), rw = horiz ? Math.abs(b - a) : each, rh = horiz ? each : Math.abs(b - a);
            const gap = nb > 1 || stacked ? 1 : 0;
            ctx.fillStyle = outline ? alpha(col, 0.2) : col;
            ctx.fillRect(rx + gap / 2, ry + gap / 2, Math.max(0, rw - gap), Math.max(0, rh - gap));
            if (outline) {
                ctx.strokeStyle = col;
                ctx.lineWidth = 1.5;
                ctx.strokeRect(rx + 0.75, ry + 0.75, Math.max(0, rw - 1.5), Math.max(0, rh - 1.5));
            }
            if (ch.labels) {
                const raw = s.vals[i], txt = pct ? Math.round((L[1] - L[0]) * 100) + "%" : fnum(raw);
                if (stacked)
                    label(txt, rx + rw / 2, ry + rh / 2, outline ? t.text : lum(col) > 0.6 ? "#1E2438" : "#FFFFFF", "center", "middle");
                else if (horiz)
                    label(txt, (raw >= 0 ? rx + rw : rx) + (raw >= 0 ? 4 : -4), ry + rh / 2, t.text, raw >= 0 ? "left" : "right", "middle");
                else
                    label(txt, rx + rw / 2, raw >= 0 ? ry - 4 : ry + rh + 12, t.text);
            }
        }
    });
    d.series.forEach((s, k) => {
        if (role[k] !== "area")
            return;
        const col = seriesColor(ch, k, n);
        const pts = [];
        for (let i = 0; i < nC; i++) {
            const L = lay[k][i];
            if (L)
                pts.push([cpos(i), vpos(L[1]), vpos(L[0])]);
        }
        if (pts.length < 1)
            return;
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        for (let i = pts.length - 1; i >= 0; i--)
            ctx.lineTo(pts[i][0], pts[i][2]);
        ctx.closePath();
        ctx.fillStyle = alpha(col, outline ? 0.15 : 0.55);
        ctx.fill();
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.stroke();
        if (ch.labels)
            pts.forEach((p, i) => label(fnum(s.vals[i] ?? 0), p[0], p[1] - 5, t.text));
    });
    d.series.forEach((s, k) => {
        if (role[k] !== "line" && role[k] !== "scatter")
            return;
        const col = seriesColor(ch, k, n);
        const pts = [];
        for (let i = 0; i < nC; i++) {
            const L = lay[k][i];
            if (L)
                pts.push([scatter ? xpos(xs[i]) : horiz ? vpos(L[1]) : cpos(i), vpos(L[1]), s.vals[i]]);
        }
        if (role[k] === "line") {
            ctx.beginPath();
            let pen = false;
            for (let i = 0; i < nC; i++) {
                const L = lay[k][i];
                if (!L) {
                    pen = false;
                    continue;
                }
                const x = cpos(i), y = vpos(L[1]);
                if (pen)
                    ctx.lineTo(x, y);
                else
                    ctx.moveTo(x, y);
                pen = true;
            }
            ctx.strokeStyle = col;
            ctx.lineWidth = 2.25;
            ctx.stroke();
        }
        if (markers)
            for (const p of pts) {
                ctx.beginPath();
                ctx.arc(p[0], p[1], role[k] === "scatter" ? 4 : 3.5, 0, Math.PI * 2);
                ctx.fillStyle = role[k] === "scatter" && outline ? alpha(col, 0.25) : col;
                ctx.fill();
                if (outline && role[k] === "scatter") {
                    ctx.strokeStyle = col;
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                }
            }
        if (ch.labels)
            for (const p of pts)
                label(fnum(p[2]), p[0], p[1] - 8, t.text);
    });
    function drawPie() {
        const s = d.series[0], total = s.vals.reduce((a, v) => a + Math.max(0, v ?? 0), 0);
        if (total <= 0) {
            text("No positive values to plot.", W / 2, H / 2, { a: "center" });
            return;
        }
        const cx = (left + right) / 2, cy = (top + bot) / 2, R = Math.max(10, Math.min(right - left, bot - top) / 2 - 6), r0 = ch.type === "donut" ? R * 0.58 : 0;
        let a0 = -Math.PI / 2;
        s.vals.forEach((v, i) => {
            const f = Math.max(0, v ?? 0) / total;
            if (f <= 0)
                return;
            const a1 = a0 + f * Math.PI * 2, col = seriesColor(ch, i, d.cats.length);
            ctx.beginPath();
            ctx.arc(cx, cy, R, a0, a1);
            if (r0)
                ctx.arc(cx, cy, r0, a1, a0, true);
            else
                ctx.lineTo(cx, cy);
            ctx.closePath();
            ctx.fillStyle = ch.style === "outline" ? alpha(col, 0.22) : col;
            ctx.fill();
            ctx.strokeStyle = ch.style === "outline" ? col : t.bg;
            ctx.lineWidth = ch.style === "outline" ? 1.5 : 2;
            ctx.stroke();
            if (ch.labels && f > 0.04) {
                const am = (a0 + a1) / 2, rr = r0 ? (R + r0) / 2 : R * 0.65;
                text(Math.round(f * 100) + "%", cx + Math.cos(am) * rr, cy + Math.sin(am) * rr, { a: "center", size: 11, w: 600, c: ch.style === "outline" ? t.text : lum(col) > 0.6 ? "#1E2438" : "#FFFFFF" });
            }
            a0 = a1;
        });
    }
    function drawRadar() {
        const cx = (left + right) / 2, cy = (top + bot) / 2 + 4, R = Math.max(20, Math.min(right - left, bot - top) / 2 - 24), m = d.cats.length;
        let mx = 0;
        d.series.forEach((s) => s.vals.forEach((v) => { if (v !== null && v > mx)
            mx = v; }));
        const tk = niceTicks(0, mx || 1, 4), top2 = tk[tk.length - 1];
        const P = (i, f) => { const a = -Math.PI / 2 + (i / m) * Math.PI * 2; return [cx + Math.cos(a) * R * f, cy + Math.sin(a) * R * f]; };
        ctx.lineWidth = 1;
        ctx.strokeStyle = t.grid;
        for (const v of tk.slice(1)) {
            ctx.beginPath();
            for (let i = 0; i < m; i++) {
                const p = P(i, v / top2);
                i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]);
            }
            ctx.closePath();
            if (ch.grid)
                ctx.stroke();
            text(fnum(v), cx + 3, cy - (v / top2) * R, { size: 9, a: "left" });
        }
        for (let i = 0; i < m; i++) {
            const p = P(i, 1), q = P(i, 1.1);
            if (ch.grid) {
                ctx.beginPath();
                ctx.moveTo(cx, cy);
                ctx.lineTo(p[0], p[1]);
                ctx.stroke();
            }
            text(clip(d.cats[i], 80), q[0], q[1], { a: Math.abs(q[0] - cx) < 6 ? "center" : q[0] > cx ? "left" : "right" });
        }
        d.series.forEach((s, k) => {
            const col = seriesColor(ch, k, n);
            ctx.beginPath();
            for (let i = 0; i < m; i++) {
                const p = P(i, (s.vals[i] ?? 0) / top2);
                i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]);
            }
            ctx.closePath();
            ctx.fillStyle = alpha(col, 0.15);
            ctx.fill();
            ctx.strokeStyle = col;
            ctx.lineWidth = 2;
            ctx.stroke();
            if (ch.labels)
                for (let i = 0; i < m; i++) {
                    const p = P(i, (s.vals[i] ?? 0) / top2);
                    text(fnum(s.vals[i] ?? 0), p[0], p[1] - 6, { size: 10, c: t.text, a: "center" });
                }
        });
    }
    ctx.restore();
}
export function chartImage(book, host, ch, scale = 2) {
    const cv = document.createElement("canvas");
    cv.width = Math.round(ch.w * scale);
    cv.height = Math.round(ch.h * scale);
    const ctx = cv.getContext("2d");
    ctx.scale(scale, scale);
    drawChart(ctx, ch.w, ch.h, ch, chartData(book, host, ch), THEME_LIGHT);
    return cv.toDataURL("image/png");
}
