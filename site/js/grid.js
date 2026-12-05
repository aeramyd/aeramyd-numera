import { DEF_COL, DEF_ROW, norm, rngName, addrName, afActive } from "./model.js";
import { MAX_ROWS, MAX_COLS } from "./config.js";
import { ChartView, HW, HH } from "./chartview.js";
const PAL = {
    light: { bg: "#FFFFFF", grid: "#E4E7F0", hbg: "#F5F6FA", htx: "#6B7186", hsel: "#E7E5FF", text: "#1E2438", sel: "rgba(85,70,255,.10)", hline: "#D5D9E6" },
    dark: { bg: "#0B1020", grid: "#1A2036", hbg: "#0B1020", htx: "#9AA0B4", hsel: "#2B2A6B", text: "#F5F6FA", sel: "rgba(85,70,255,.22)", hline: "#1E2438" },
};
const IRIS = "#5546FF", FILTER_BLUE = "#2F6FDE";
export class Grid {
    book;
    cb;
    host;
    scroller;
    spacer;
    canvas;
    ctx;
    editor;
    mirror;
    handle;
    altInput = null;
    showFormulas = false;
    refHi = [];
    pointSpan = null;
    pointAnchor = null;
    pointCur = null;
    edPx = 12;
    W = 0;
    H = 0;
    dpr = 1;
    nRows = 200;
    nCols = 26;
    colX = new Float64Array(2);
    rowY = new Float64Array(2);
    ar = 0;
    ac = 0;
    fr = 0;
    fc = 0;
    zoom = 1;
    dark = false;
    pal = PAL.light;
    editing = false;
    editCell = { r: 0, c: 0 };
    editMode = "edit";
    ants = null;
    drag = null;
    raf = 0;
    touch = false;
    measure;
    constructor(host, book, cb) {
        this.host = host;
        this.book = book;
        this.cb = cb;
        host.classList.add("grid");
        this.canvas = document.createElement("canvas");
        this.canvas.className = "grid-canvas";
        this.scroller = document.createElement("div");
        this.scroller.className = "grid-scroller";
        this.scroller.tabIndex = 0;
        this.scroller.setAttribute("role", "grid");
        this.scroller.setAttribute("aria-label", "Spreadsheet");
        this.spacer = document.createElement("div");
        this.scroller.appendChild(this.spacer);
        this.editor = document.createElement("textarea");
        this.editor.className = "grid-editor";
        this.editor.hidden = true;
        this.editor.rows = 1;
        this.editor.spellcheck = false;
        this.mirror = document.createElement("div");
        this.mirror.className = "grid-mirror";
        this.handle = document.createElement("div");
        this.handle.className = "grid-handle";
        this.handle.hidden = true;
        host.append(this.canvas, this.scroller, this.mirror, this.editor, this.handle);
        this.ctx = this.canvas.getContext("2d");
        this.measure = document.createElement("canvas").getContext("2d");
        new ResizeObserver(() => this.resize()).observe(host);
        this.scroller.addEventListener("scroll", () => { this.growIfNeeded(); this.hideEditorPos(); this.draw(); });
        this.scroller.addEventListener("pointerdown", (e) => this.down(e));
        this.scroller.addEventListener("pointermove", (e) => this.move(e));
        this.scroller.addEventListener("pointerup", (e) => this.up(e));
        this.scroller.addEventListener("pointercancel", (e) => this.up(e));
        this.scroller.addEventListener("lostpointercapture", (e) => this.up(e));
        this.scroller.addEventListener("dblclick", (e) => this.dbl(e));
        this.scroller.addEventListener("keydown", (e) => this.keydown(e));
        this.editor.addEventListener("keydown", (e) => this.editKey(e));
        this.editor.addEventListener("input", () => { this.endPoint(); this.autoSizeEditor(); this.cb.editInput(this.editor.value); this.cb.textChanged?.(this.editor); });
        this.editor.addEventListener("pointerdown", () => { this.endPoint(); this.setMode("edit"); });
        this.editor.addEventListener("blur", () => { if (this.editing && !this.keepEdit)
            this.endEdit(true, 0, 0); });
        this.handle.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); this.handle.setPointerCapture(e.pointerId); this.drag = { kind: "sel" }; });
        this.handle.addEventListener("pointermove", (e) => { if (this.drag?.kind === "sel")
            this.extendTo(e); });
        this.handle.addEventListener("pointerup", () => { this.drag = null; });
        this.handle.addEventListener("pointercancel", () => { this.drag = null; });
        this.handle.addEventListener("lostpointercapture", () => { this.drag = null; });
        this.cv = new ChartView(this);
        this.relayout();
    }
    keepEdit = false;
    cv;
    selChart = null;
    selectChart(id) { if (id === this.selChart)
        return; this.selChart = id; this.cv.render(); this.cb.chartSelect?.(); }
    get sh() { return this.book.sh; }
    get sel() { return this.expandMerges(norm({ r1: this.ar, c1: this.ac, r2: this.fr, c2: this.fc })); }
    get frozenW() { return this.colX[this.sh.freezeC] || 0; }
    get frozenH() { return this.rowY[this.sh.freezeR] || 0; }
    get sx() { return this.scroller.scrollLeft; }
    get sy() { return this.scroller.scrollTop; }
    setTheme(dark) { this.dark = dark; this.pal = dark ? PAL.dark : PAL.light; this.draw(); this.cv.render(); }
    setZoom(z) { this.zoom = Math.max(0.5, Math.min(2, z)); this.relayout(); }
    relayout() {
        const sh = this.sh, z = this.zoom;
        const { rows, cols } = this.book.used(sh);
        this.nRows = Math.min(MAX_ROWS, Math.max(this.nRows, rows + 60, this.ar + 40, this.fr + 40));
        this.nCols = Math.min(MAX_COLS, Math.max(this.nCols, cols + 8, 26, this.ac + 4, this.fc + 4));
        this.colX = new Float64Array(this.nCols + 1);
        this.rowY = new Float64Array(this.nRows + 1);
        for (let c = 0; c < this.nCols; c++)
            this.colX[c + 1] = this.colX[c] + (sh.colW[c] ?? DEF_COL) * z;
        for (let r = 0; r < this.nRows; r++)
            this.rowY[r + 1] = this.rowY[r] + (sh.hidden.has(r) ? 0 : (sh.rowH[r] ?? DEF_ROW) * z);
        this.spacer.style.width = HW + this.colX[this.nCols] + 120 + "px";
        this.spacer.style.height = HH + this.rowY[this.nRows] + 120 + "px";
        this.draw();
        if (this.selChart && !sh.charts.some((c) => c.id === this.selChart))
            this.selChart = null;
        this.cv.render();
    }
    growIfNeeded() {
        const vr = this.rowAtY(this.sy + this.H), vc = this.colAtX(this.sx + this.W);
        let g = false;
        if (vr >= this.nRows - 10 && this.nRows < MAX_ROWS) {
            this.nRows = Math.min(MAX_ROWS, this.nRows + 100);
            g = true;
        }
        if (vc >= this.nCols - 3 && this.nCols < MAX_COLS) {
            this.nCols = Math.min(MAX_COLS, this.nCols + 10);
            g = true;
        }
        if (g)
            this.relayout();
    }
    resize() {
        const r = this.host.getBoundingClientRect();
        this.W = r.width;
        this.H = r.height;
        this.dpr = window.devicePixelRatio || 1;
        this.canvas.width = Math.round(this.W * this.dpr);
        this.canvas.height = Math.round(this.H * this.dpr);
        this.canvas.style.width = this.W + "px";
        this.canvas.style.height = this.H + "px";
        this.draw();
    }
    bs(a, v) { let lo = 0, hi = a.length - 2; while (lo < hi) {
        const m = (lo + hi + 1) >> 1;
        if (a[m] <= v)
            lo = m;
        else
            hi = m - 1;
    } return lo; }
    colAtX(content) { return this.bs(this.colX, content); }
    rowAtY(content) { return this.bs(this.rowY, content); }
    cx(c) { const fc = this.sh.freezeC; return c < fc ? HW + this.colX[c] : HW + this.frozenW + this.colX[c] - this.colX[fc] - this.sx; }
    ry(r) { const fr = this.sh.freezeR; return r < fr ? HH + this.rowY[r] : HH + this.frozenH + this.rowY[r] - this.rowY[fr] - this.sy; }
    cw(c) { return this.colX[c + 1] - this.colX[c]; }
    rh(r) { return this.rowY[r + 1] - this.rowY[r]; }
    hitCol(x) {
        if (x < HW)
            return -1;
        if (x < HW + this.frozenW)
            return this.colAtX(x - HW);
        return this.colAtX(x - HW - this.frozenW + this.colX[this.sh.freezeC] + this.sx);
    }
    hitRow(y) {
        if (y < HH)
            return -1;
        if (y < HH + this.frozenH)
            return this.rowAtY(y - HH);
        return this.rowAtY(y - HH - this.frozenH + this.rowY[this.sh.freezeR] + this.sy);
    }
    rectOf(g) {
        const x = this.cx(g.c1), y = this.ry(g.r1);
        return { x, y, w: this.cx(g.c2) + this.cw(g.c2) - x, h: this.ry(g.r2) + this.rh(g.r2) - y };
    }
    expandMerges(g) {
        let ch = true;
        g = { ...g };
        while (ch) {
            ch = false;
            for (const m of this.sh.merges) {
                if (m.r2 < g.r1 || m.r1 > g.r2 || m.c2 < g.c1 || m.c1 > g.c2)
                    continue;
                if (m.r1 < g.r1) {
                    g.r1 = m.r1;
                    ch = true;
                }
                if (m.r2 > g.r2) {
                    g.r2 = m.r2;
                    ch = true;
                }
                if (m.c1 < g.c1) {
                    g.c1 = m.c1;
                    ch = true;
                }
                if (m.c2 > g.c2) {
                    g.c2 = m.c2;
                    ch = true;
                }
            }
        }
        return g;
    }
    draw() { if (!this.raf)
        this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); }); }
    font(st) {
        const size = (st?.size ?? 12) * this.zoom;
        const fam = st?.font && !/^(calibri|inter|aptos)/i.test(st.font) ? `"${st.font}", Inter, system-ui, sans-serif` : `Inter, system-ui, -apple-system, "Segoe UI", sans-serif`;
        return `${st?.i ? "italic " : ""}${st?.b ? "600" : "400"} ${size}px ${fam}`;
    }
    colorFix(c, isFill) {
        if (!c)
            return undefined;
        if (this.dark) {
            const u = c.toUpperCase();
            if (isFill && (u === "#FFFFFF"))
                return undefined;
            if (!isFill && (u === "#000000"))
                return undefined;
        }
        else if (isFill && c.toUpperCase() === "#FFFFFF")
            return undefined;
        return c;
    }
    paint() {
        this.cv.place();
        const ctx = this.ctx, p = this.pal, sh = this.sh, W = this.W, H = this.H;
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.fillStyle = p.bg;
        ctx.fillRect(0, 0, W, H);
        const fcN = sh.freezeC, frN = sh.freezeR, fw = this.frozenW, fh = this.frozenH;
        const c0 = this.colAtX(this.colX[fcN] + this.sx), r0 = this.rowAtY(this.rowY[frN] + this.sy);
        let c1 = c0;
        while (c1 < this.nCols - 1 && this.cx(c1 + 1) < W)
            c1++;
        let r1 = r0;
        while (r1 < this.nRows - 1 && this.ry(r1 + 1) < H)
            r1++;
        const regions = [
            [r0, r1, c0, c1, HW + fw, HH + fh, W, H],
            [0, frN - 1, c0, c1, HW + fw, HH, W, HH + fh],
            [r0, r1, 0, fcN - 1, HW, HH + fh, HW + fw, H],
            [0, frN - 1, 0, fcN - 1, HW, HH, HW + fw, HH + fh],
        ];
        for (const [ra, rb, ca, cb, x0, y0, x1, y1] of regions) {
            if (rb < ra || cb < ca)
                continue;
            ctx.save();
            ctx.beginPath();
            ctx.rect(x0, y0, x1 - x0, y1 - y0);
            ctx.clip();
            this.paintCells(ra, rb, ca, cb);
            this.paintFilterArrows(ra, rb, ca, cb);
            ctx.restore();
        }
        if (fcN || frN) {
            ctx.strokeStyle = p.hline;
            ctx.lineWidth = 2;
            ctx.beginPath();
            if (fcN) {
                ctx.moveTo(HW + fw, HH);
                ctx.lineTo(HW + fw, H);
            }
            if (frN) {
                ctx.moveTo(HW, HH + fh);
                ctx.lineTo(W, HH + fh);
            }
            ctx.stroke();
        }
        this.paintSelection();
        this.paintHeaders(c0, c1, r0, r1);
        this.placeHandle();
    }
    paintHeaders(c0, c1, r0, r1) {
        const ctx = this.ctx, p = this.pal, sel = this.sel, fcN = this.sh.freezeC, frN = this.sh.freezeR;
        ctx.fillStyle = p.hbg;
        ctx.fillRect(0, 0, this.W, HH);
        ctx.fillRect(0, 0, HW, this.H);
        ctx.font = `500 ${12 * Math.min(1.15, this.zoom)}px Inter, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const colHead = (c) => {
            const x = this.cx(c), w = this.cw(c);
            if (w <= 0 || x + w < HW || x > this.W)
                return;
            const on = c >= sel.c1 && c <= sel.c2;
            if (on) {
                ctx.fillStyle = p.hsel;
                ctx.fillRect(x, 0, w, HH);
            }
            ctx.fillStyle = on ? (this.dark ? "#F5F6FA" : IRIS) : p.htx;
            ctx.fillText(colLetter(c), x + w / 2, HH / 2 + 1);
            ctx.fillStyle = p.hline;
            ctx.fillRect(x + w - 1, 0, 1, HH);
        };
        const rowHead = (r) => {
            const y = this.ry(r), h = this.rh(r);
            if (h <= 0 || y + h < HH || y > this.H)
                return;
            const on = r >= sel.r1 && r <= sel.r2;
            if (on) {
                ctx.fillStyle = p.hsel;
                ctx.fillRect(0, y, HW, h);
            }
            const af = this.sh.af, filt = afActive(this.sh) && af && r >= af.r1 && r <= af.r2;
            ctx.fillStyle = filt ? FILTER_BLUE : on ? (this.dark ? "#F5F6FA" : IRIS) : p.htx;
            ctx.fillText(String(r + 1), HW / 2, y + h / 2 + 1);
            ctx.fillStyle = p.hline;
            ctx.fillRect(0, y + h - 1, HW, 1);
        };
        ctx.save();
        ctx.beginPath();
        ctx.rect(HW + this.frozenW, 0, this.W, HH);
        ctx.clip();
        for (let c = c0; c <= c1; c++)
            colHead(c);
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.rect(HW, 0, this.frozenW, HH);
        ctx.clip();
        for (let c = 0; c < fcN; c++)
            colHead(c);
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, HH + this.frozenH, HW, this.H);
        ctx.clip();
        for (let r = r0; r <= r1; r++)
            rowHead(r);
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, HH, HW, this.frozenH);
        ctx.clip();
        for (let r = 0; r < frN; r++)
            rowHead(r);
        ctx.restore();
        ctx.fillStyle = p.hline;
        ctx.fillRect(0, HH - 1, this.W, 1);
        ctx.fillRect(HW - 1, 0, 1, this.H);
    }
    paintCells(ra, rb, ca, cb) {
        const ctx = this.ctx, p = this.pal, sh = this.sh, book = this.book;
        const covered = (r, c) => { const m = book.mergeAt(sh, r, c); return m && (m.r1 !== r || m.c1 !== c) ? m : undefined; };
        ctx.strokeStyle = p.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let c = ca; c <= cb + 1 && c <= this.nCols; c++) {
            const x = Math.round(this.cx(c === cb + 1 ? cb : c) + (c === cb + 1 ? this.cw(cb) : 0)) - 0.5;
            ctx.moveTo(x, 0);
            ctx.lineTo(x, this.H);
        }
        for (let r = ra; r <= rb + 1 && r <= this.nRows; r++) {
            const y = Math.round(this.ry(r === rb + 1 ? rb : r) + (r === rb + 1 ? this.rh(rb) : 0)) - 0.5;
            ctx.moveTo(0, y);
            ctx.lineTo(this.W, y);
        }
        ctx.stroke();
        for (let r = ra; r <= rb; r++) {
            if (this.rh(r) <= 0)
                continue;
            for (let c = ca; c <= cb; c++) {
                if (covered(r, c))
                    continue;
                const st = sh.styles.get(r + "," + c);
                const fill = this.colorFix(st?.fill, true);
                if (!fill)
                    continue;
                const m = book.mergeAt(sh, r, c);
                const g = m ?? { r1: r, c1: c, r2: r, c2: c };
                const R = this.rectOf(g);
                ctx.fillStyle = fill;
                ctx.fillRect(R.x, R.y, R.w - 1, R.h - 1);
            }
        }
        for (let r = ra; r <= rb; r++) {
            if (this.rh(r) <= 0)
                continue;
            for (let c = ca; c <= cb; c++) {
                if (covered(r, c))
                    continue;
                const m = book.mergeAt(sh, r, c);
                const g = m ?? { r1: r, c1: c, r2: r, c2: c };
                const st = sh.styles.get(r + "," + c);
                const R = this.rectOf(g);
                this.paintBorders(R, m ? this.mergedBorders(m) : st?.bd);
                if (this.editing && this.editCell.r === r && this.editCell.c === c)
                    continue;
                let cell = book.cell(sh, r, c);
                if (cell.text === "")
                    continue;
                if (this.showFormulas) {
                    const raw = book.raw(sh.id, r, c);
                    if (raw.startsWith("="))
                        cell = { ...cell, text: raw, num: false, err: false, color: undefined };
                }
                this.paintText(r, c, g, R, cell, st);
            }
        }
    }
    paintBorders(R, bd) {
        if (!bd)
            return;
        const ctx = this.ctx, dflt = this.dark ? "#C9CEDD" : "#1E2438";
        const x0 = Math.round(R.x) - 0.5, x1 = Math.round(R.x + R.w) - 0.5, y0 = Math.round(R.y) - 0.5, y1 = Math.round(R.y + R.h) - 0.5;
        const line = (e, ax, ay, bx, by) => {
            if (!e)
                return;
            ctx.strokeStyle = e.c ?? dflt;
            ctx.setLineDash(e.s === "dashed" ? [4, 3] : e.s === "dotted" ? [1.5, 2] : []);
            const w = e.s === "medium" ? 2 : e.s === "thick" ? 3 : 1, vert = ax === bx;
            const off = (d) => (vert ? [ax + d, ay, bx + d, by] : [ax, ay + d, bx, by + d]);
            const seg = (d, lw) => { ctx.lineWidth = lw; const [a1, a2, b1, b2] = off(d); ctx.beginPath(); ctx.moveTo(a1, a2); ctx.lineTo(b1, b2); ctx.stroke(); };
            if (e.s === "double") {
                seg(-1, 1);
                seg(1, 1);
            }
            else
                seg(0, w);
        };
        ctx.save();
        line(bd.t, x0, y0, x1, y0);
        line(bd.b, x0, y1, x1, y1);
        line(bd.l, x0, y0, x0, y1);
        line(bd.r, x1, y0, x1, y1);
        ctx.restore();
    }
    mergedBorders(m) {
        const at = (r, c) => this.sh.styles.get(r + "," + c)?.bd;
        const o = {};
        for (let c = m.c1; c <= m.c2 && !o.t; c++)
            o.t = at(m.r1, c)?.t;
        for (let c = m.c1; c <= m.c2 && !o.b; c++)
            o.b = at(m.r2, c)?.b;
        for (let r = m.r1; r <= m.r2 && !o.l; r++)
            o.l = at(r, m.c1)?.l;
        for (let r = m.r1; r <= m.r2 && !o.r; r++)
            o.r = at(r, m.c2)?.r;
        return o.t || o.b || o.l || o.r ? o : undefined;
    }
    afArrow(r, c) {
        const af = this.sh.af;
        if (!af || r !== af.r1 || c < af.c1 || c > af.c2)
            return null;
        const w = this.cw(c), h = this.rh(r), s = Math.min(18, Math.max(12, h - 6), w - 4);
        if (s < 10 || h <= 0)
            return null;
        return { x: this.cx(c) + w - s - 2, y: this.ry(r) + h - s - 2, s };
    }
    paintFilterArrows(ra, rb, ca, cb) {
        const af = this.sh.af;
        if (!af || af.r1 < ra || af.r1 > rb)
            return;
        const ctx = this.ctx;
        for (let c = Math.max(ca, af.c1); c <= Math.min(cb, af.c2); c++) {
            const a = this.afArrow(af.r1, c);
            if (!a)
                continue;
            const on = !!af.cols[c];
            ctx.fillStyle = this.pal.bg;
            ctx.strokeStyle = on ? IRIS : this.pal.hline;
            ctx.lineWidth = 1;
            ctx.fillRect(a.x, a.y, a.s, a.s);
            ctx.strokeRect(a.x + 0.5, a.y + 0.5, a.s - 1, a.s - 1);
            const cx = a.x + a.s / 2, cy = a.y + a.s / 2, u = a.s / 18;
            ctx.beginPath();
            if (on) {
                ctx.fillStyle = IRIS;
                ctx.moveTo(cx - 5 * u, cy - 4 * u);
                ctx.lineTo(cx + 5 * u, cy - 4 * u);
                ctx.lineTo(cx + 1 * u, cy + 0.5 * u);
                ctx.lineTo(cx + 1 * u, cy + 5 * u);
                ctx.lineTo(cx - 1 * u, cy + 3.5 * u);
                ctx.lineTo(cx - 1 * u, cy + 0.5 * u);
                ctx.closePath();
                ctx.fill();
            }
            else {
                ctx.strokeStyle = this.pal.htx;
                ctx.lineWidth = 1.5;
                ctx.moveTo(cx - 3.5 * u, cy - 1.5 * u);
                ctx.lineTo(cx, cy + 2 * u);
                ctx.lineTo(cx + 3.5 * u, cy - 1.5 * u);
                ctx.stroke();
            }
        }
    }
    paintText(r, c, g, R, cell, st) {
        const ctx = this.ctx, z = this.zoom, pad = 6 * z;
        ctx.font = this.font(st);
        let color = this.colorFix(st?.color, false) ?? this.pal.text;
        if (st?.lk)
            color = FILTER_BLUE;
        if (cell.err)
            color = this.dark ? "#FF8A8A" : "#C23B3B";
        if (cell.color)
            color = { red: "#D12C2C", green: "#1E8A4C", blue: "#2748D6" }[cell.color] ?? color;
        ctx.fillStyle = color;
        ctx.textBaseline = "alphabetic";
        const size = (st?.size ?? 12) * z;
        let text = cell.text;
        const h = st?.h ?? (cell.num ? "right" : cell.err ? "center" : "left");
        let width = ctx.measureText(text).width;
        ctx.save();
        let clipX = R.x, clipW = R.w;
        if (st?.wrap) {
            const lines = this.wrap(text, R.w - pad * 2);
            const lh = size * 1.3;
            const total = lines.length * lh;
            let y0 = (st.v === "top" ? R.y + 4 * z : st.v === "middle" ? R.y + (R.h - total) / 2 : R.y + R.h - total - 4 * z) + size * 0.95;
            if (!st.v)
                y0 = R.y + R.h - total - 4 * z + size * 0.95;
            ctx.beginPath();
            ctx.rect(R.x, R.y, R.w - 1, R.h - 1);
            ctx.clip();
            ctx.textAlign = h;
            const tx = h === "left" ? R.x + pad : h === "right" ? R.x + R.w - pad : R.x + R.w / 2;
            lines.forEach((ln, i) => { ctx.fillText(ln, tx, y0 + i * lh); this.deco(st, tx, y0 + i * lh, ctx.measureText(ln).width, h, size); });
            ctx.restore();
            return;
        }
        if (cell.num && width > R.w - pad * 2) {
            const n = Math.max(1, Math.floor((R.w - pad * 2) / ctx.measureText("#").width));
            text = "#".repeat(n);
            width = ctx.measureText(text).width;
        }
        else if (!cell.num && width > R.w - pad * 2 && h !== "center") {
            const dir = h === "left" ? 1 : -1;
            let extra = 0, cc = dir > 0 ? g.c2 + 1 : g.c1 - 1;
            while (extra + R.w < width + pad * 2 && cc >= 0 && cc < this.nCols) {
                const v = this.book.value(this.sh.id, r, cc);
                if (v !== null && v !== undefined)
                    break;
                extra += this.cw(cc);
                cc += dir;
            }
            if (dir > 0)
                clipW = R.w + extra;
            else {
                clipX = R.x - extra;
                clipW = R.w + extra;
            }
        }
        ctx.beginPath();
        ctx.rect(clipX, R.y, clipW - 1, R.h - 1);
        ctx.clip();
        ctx.textAlign = h;
        const tx = h === "left" ? R.x + pad : h === "right" ? R.x + R.w - pad : R.x + R.w / 2;
        const base = st?.v === "top" ? R.y + 4 * z + size * 0.95 : st?.v === "middle" ? R.y + R.h / 2 + size * 0.36 : R.y + R.h - 7 * z;
        const y = st?.v ? base : R.y + R.h / 2 + size * 0.36;
        ctx.fillText(text, tx, y);
        this.deco(st, tx, y, width, h, size);
        ctx.restore();
    }
    deco(st, tx, y, w, h, size) {
        if (!st?.u && !st?.s && !st?.lk)
            return;
        const ctx = this.ctx;
        const x0 = h === "left" ? tx : h === "right" ? tx - w : tx - w / 2;
        if (st.u || st.lk)
            ctx.fillRect(x0, y + 2, w, 1);
        if (st.s)
            ctx.fillRect(x0, y - size * 0.3, w, 1);
    }
    wrap(text, maxW) {
        const out = [];
        for (const para of text.split("\n")) {
            let line = "";
            for (const word of para.split(" ")) {
                const t = line ? line + " " + word : word;
                if (this.ctx.measureText(t).width > maxW && line) {
                    out.push(line);
                    line = word;
                }
                else
                    line = t;
            }
            out.push(line);
        }
        return out;
    }
    paintSelection() {
        const ctx = this.ctx, g = this.sel, fcN = this.sh.freezeC, frN = this.sh.freezeR;
        const clipRects = [
            [HW + this.frozenW, HH + this.frozenH, this.W, this.H], [HW, HH + this.frozenH, HW + this.frozenW, this.H],
            [HW + this.frozenW, HH, this.W, HH + this.frozenH], [HW, HH, HW + this.frozenW, HH + this.frozenH],
        ];
        const R = this.rectOf(g);
        for (const [x0, y0, x1, y1] of clipRects) {
            if (x1 <= x0 || y1 <= y0)
                continue;
            ctx.save();
            ctx.beginPath();
            ctx.rect(x0, y0, x1 - x0, y1 - y0);
            ctx.clip();
            for (const h of this.refHi) {
                const Q = this.rectOf(h.g);
                ctx.fillStyle = h.color + "22";
                ctx.fillRect(Q.x, Q.y, Q.w, Q.h);
                ctx.strokeStyle = h.color;
                ctx.lineWidth = 2;
                ctx.strokeRect(Q.x + 1, Q.y + 1, Q.w - 2, Q.h - 2);
            }
            const single = g.r1 === g.r2 && g.c1 === g.c2 || (this.book.mergeAt(this.sh, this.ar, this.ac) && JSON.stringify(this.book.mergeAt(this.sh, this.ar, this.ac)) === JSON.stringify(g));
            if (!single) {
                ctx.fillStyle = this.pal.sel;
                ctx.fillRect(R.x, R.y, R.w, R.h);
            }
            ctx.strokeStyle = IRIS;
            ctx.lineWidth = 2;
            ctx.strokeRect(R.x + 0.5, R.y + 0.5, R.w - 1, R.h - 1);
            if (!single) {
                const a = this.rectOf(this.book.mergeAt(this.sh, this.ar, this.ac) ?? { r1: this.ar, c1: this.ac, r2: this.ar, c2: this.ac });
                ctx.lineWidth = 1;
                ctx.strokeStyle = IRIS;
                ctx.strokeRect(a.x + 1.5, a.y + 1.5, a.w - 3, a.h - 3);
            }
            if (!this.editing) {
                ctx.fillStyle = IRIS;
                ctx.fillRect(R.x + R.w - 4, R.y + R.h - 4, 7, 7);
            }
            if (this.ants && this.ants.sheet === this.sh.id) {
                const A = this.rectOf(this.ants.g);
                ctx.setLineDash([5, 4]);
                ctx.strokeStyle = this.dark ? "#C9CEDD" : "#1E2438";
                ctx.lineWidth = 1.5;
                ctx.strokeRect(A.x + 0.5, A.y + 0.5, A.w - 1, A.h - 1);
                ctx.setLineDash([]);
            }
            ctx.restore();
        }
        void fcN;
        void frN;
    }
    placeHandle() {
        this.handle.hidden = !(this.touch && !this.editing);
        if (this.handle.hidden)
            return;
        const R = this.rectOf(this.sel);
        this.handle.style.left = R.x + R.w - 11 + "px";
        this.handle.style.top = R.y + R.h - 11 + "px";
    }
    select(r, c, extend = false, quiet = false) {
        r = Math.max(0, Math.min(MAX_ROWS - 1, r));
        c = Math.max(0, Math.min(MAX_COLS - 1, c));
        if (!extend) {
            this.ar = r;
            this.ac = c;
        }
        this.fr = r;
        this.fc = c;
        if (r + 20 > this.nRows || c + 3 > this.nCols)
            this.relayout();
        this.ensureVisible(r, c);
        this.draw();
        if (!quiet)
            this.cb.select();
    }
    selectRange(g) { this.ar = g.r1; this.ac = g.c1; this.fr = g.r2; this.fc = g.c2; this.draw(); this.cb.select(); }
    ensureVisible(r, c) {
        const sc = this.scroller, sh = this.sh;
        if (c >= sh.freezeC) {
            const left = this.colX[c] - this.colX[sh.freezeC], right = this.colX[c + 1] - this.colX[sh.freezeC];
            const vw = this.W - HW - this.frozenW;
            if (left < sc.scrollLeft)
                sc.scrollLeft = left;
            else if (right > sc.scrollLeft + vw)
                sc.scrollLeft = right - vw;
        }
        if (r >= sh.freezeR) {
            const top = this.rowY[r] - this.rowY[sh.freezeR], bot = this.rowY[r + 1] - this.rowY[sh.freezeR];
            const vh = this.H - HH - this.frozenH;
            if (top < sc.scrollTop)
                sc.scrollTop = top;
            else if (bot > sc.scrollTop + vh)
                sc.scrollTop = bot - vh;
        }
    }
    pos(e) { const b = this.host.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
    nearEdge(x, y) {
        if (y < HH && x > HW) {
            const c = this.hitCol(x);
            if (c >= 0) {
                if (Math.abs(this.cx(c) + this.cw(c) - x) < 5)
                    return { kind: "col", i: c };
                if (c > 0 && Math.abs(this.cx(c) - x) < 5 && this.cw(c - 1) > 0)
                    return { kind: "col", i: c - 1 };
            }
        }
        if (x < HW && y > HH) {
            const r = this.hitRow(y);
            if (r >= 0) {
                if (Math.abs(this.ry(r) + this.rh(r) - y) < 5)
                    return { kind: "row", i: r };
                if (r > 0 && Math.abs(this.ry(r) - y) < 5)
                    return { kind: "row", i: r - 1 };
            }
        }
        return null;
    }
    down(e) {
        if (e.button !== 0 && e.pointerType === "mouse")
            return;
        const { x, y } = this.pos(e);
        if (x > this.W - 16 || y > this.H - 16)
            return;
        this.touch = e.pointerType === "touch";
        if (this.selChart)
            this.selectChart(null);
        if (this.editing) {
            if (y > HH && x > HW && this.canPoint()) {
                const r = this.hitRow(y), c = this.hitCol(x);
                if (r >= 0 && c >= 0) {
                    e.preventDefault();
                    this.keepEdit = true;
                    const el = this.tx();
                    this.pointAnchor = { r, c };
                    this.pointCur = { r, c };
                    this.putRef(addrName(r, c));
                    this.drag = { kind: "point" };
                    this.scroller.setPointerCapture(e.pointerId);
                    setTimeout(() => { this.keepEdit = false; el.focus(); }, 0);
                    return;
                }
            }
            if (!this.endEdit(true, 0, 0)) {
                e.preventDefault();
                return;
            }
        }
        this.scroller.focus({ preventScroll: true });
        const edge = this.nearEdge(x, y);
        if (edge && e.pointerType !== "touch") {
            this.scroller.setPointerCapture(e.pointerId);
            this.drag = { kind: edge.kind, i: edge.i, x0: edge.kind === "col" ? e.clientX : e.clientY, w0: edge.kind === "col" ? this.cw(edge.i) / this.zoom : this.rh(edge.i) / this.zoom };
            return;
        }
        if (e.pointerType !== "touch" && y > HH && x > HW) {
            const R = this.rectOf(this.sel);
            if (Math.abs(x - (R.x + R.w)) < 7 && Math.abs(y - (R.y + R.h)) < 7) {
                this.scroller.setPointerCapture(e.pointerId);
                this.drag = { kind: "fill", src: this.sel };
                return;
            }
        }
        if (y < HH && x < HW) {
            this.selectRange({ r1: 0, c1: 0, r2: this.nRows - 1, c2: this.nCols - 1 });
            return;
        }
        if (y < HH) {
            const c = this.hitCol(x);
            if (c < 0)
                return;
            this.scroller.setPointerCapture(e.pointerId);
            this.drag = { kind: "colsel" };
            if (e.shiftKey) {
                this.fc = c;
                this.fr = this.nRows - 1;
            }
            else {
                this.ar = 0;
                this.ac = c;
                this.fr = this.nRows - 1;
                this.fc = c;
            }
            this.draw();
            this.cb.select();
            return;
        }
        if (x < HW) {
            const r = this.hitRow(y);
            if (r < 0)
                return;
            this.scroller.setPointerCapture(e.pointerId);
            this.drag = { kind: "rowsel" };
            if (e.shiftKey) {
                this.fr = r;
                this.fc = this.nCols - 1;
            }
            else {
                this.ar = r;
                this.ac = 0;
                this.fr = r;
                this.fc = this.nCols - 1;
            }
            this.draw();
            this.cb.select();
            return;
        }
        const r = this.hitRow(y), c = this.hitCol(x);
        if (r < 0 || c < 0)
            return;
        const ar = this.afArrow(r, c);
        if (ar && x >= ar.x - 3 && x <= ar.x + ar.s + 3 && y >= ar.y - 3 && y <= ar.y + ar.s + 3) {
            e.preventDefault();
            const hb = this.host.getBoundingClientRect();
            this.cb.filterMenu?.(c, new DOMRect(hb.left + ar.x, hb.top + ar.y, ar.s, ar.s));
            return;
        }
        const lk = this.sh.styles.get(r + "," + c)?.lk;
        if (lk && (e.metaKey || e.ctrlKey) && this.cb.openLink) {
            e.preventDefault();
            this.cb.openLink(lk);
            return;
        }
        if (e.pointerType !== "touch")
            this.scroller.setPointerCapture(e.pointerId);
        this.drag = { kind: "sel" };
        if (e.pointerType === "touch") {
            const now = Date.now(), same = this.lastTap && this.lastTap.r === r && this.lastTap.c === c && now - this.lastTap.t < 380;
            this.lastTap = { r, c, t: now };
            if (same) {
                this.select(r, c);
                this.drag = null;
                this.startEdit();
                return;
            }
        }
        this.select(r, c, e.shiftKey);
    }
    lastTap = null;
    move(e) {
        const { x, y } = this.pos(e);
        if (!this.drag) {
            const edge = this.nearEdge(x, y);
            this.scroller.style.cursor = edge ? (edge.kind === "col" ? "col-resize" : "row-resize") : "";
            if (!edge && y > HH && x > HW) {
                const R = this.rectOf(this.sel);
                if (Math.abs(x - (R.x + R.w)) < 7 && Math.abs(y - (R.y + R.h)) < 7)
                    this.scroller.style.cursor = "crosshair";
            }
            return;
        }
        const d = this.drag;
        if (e.pointerType === "mouse" && e.buttons === 0) {
            this.up(e);
            return;
        }
        if (d.kind === "col") {
            this.sh.colW[d.i] = Math.max(16, Math.round(d.w0 + (e.clientX - d.x0) / this.zoom));
            this.relayout();
        }
        else if (d.kind === "row") {
            this.sh.rowH[d.i] = Math.max(10, Math.round(d.w0 + (e.clientY - d.x0) / this.zoom));
            this.relayout();
        }
        else if (d.kind === "point") {
            const r = this.hitRow(Math.max(HH + 1, Math.min(this.H - 1, y))), c = this.hitCol(Math.max(HW + 1, Math.min(this.W - 1, x)));
            if (r >= 0 && c >= 0 && this.pointAnchor) {
                this.pointCur = { r, c };
                this.putRange();
            }
        }
        else if (d.kind === "sel" || d.kind === "fill")
            this.extendTo(e);
        else if (d.kind === "colsel") {
            const c = this.hitCol(Math.max(HW + 1, x));
            if (c >= 0) {
                this.fc = c;
                this.draw();
                this.cb.select();
            }
        }
        else if (d.kind === "rowsel") {
            const r = this.hitRow(Math.max(HH + 1, y));
            if (r >= 0) {
                this.fr = r;
                this.draw();
                this.cb.select();
            }
        }
    }
    extendTo(e) {
        const { x, y } = this.pos(e);
        let r = this.hitRow(Math.max(HH + 1, Math.min(this.H - 1, y))), c = this.hitCol(Math.max(HW + 1, Math.min(this.W - 1, x)));
        if (r < 0 || c < 0)
            return;
        if (y > this.H - 20)
            r = Math.min(MAX_ROWS - 1, r + 1);
        if (x > this.W - 20)
            c = Math.min(MAX_COLS - 1, c + 1);
        if (this.drag?.kind === "fill") {
            const s = this.drag.src;
            const down = r > s.r2, right = c > s.c2;
            if (down || !right) {
                this.fr = Math.max(r, s.r2);
                this.fc = s.c2;
                this.ar = s.r1;
                this.ac = s.c1;
            }
            else {
                this.fc = Math.max(c, s.c2);
                this.fr = s.r2;
                this.ar = s.r1;
                this.ac = s.c1;
            }
            this.draw();
            return;
        }
        this.fr = r;
        this.fc = c;
        this.ensureVisible(r, c);
        this.draw();
        this.cb.select();
    }
    up(e) {
        const d = this.drag;
        this.drag = null;
        if (!d)
            return;
        if (d.kind === "point") {
            this.keepEdit = true;
            const el = this.tx();
            setTimeout(() => { this.keepEdit = false; el.focus(); }, 0);
        }
        if (d.kind === "fill") {
            const src = d.src, dst = this.sel;
            this.ar = src.r1;
            this.ac = src.c1;
            this.fr = dst.r2;
            this.fc = dst.c2;
            this.cb.fill(src, dst);
            this.cb.select();
            this.draw();
        }
        if (d.kind === "col")
            this.cb.resized("col");
        if (d.kind === "row")
            this.cb.resized("row");
        try {
            this.scroller.releasePointerCapture(e.pointerId);
        }
        catch { }
    }
    dbl(e) {
        const b = this.host.getBoundingClientRect();
        const x = e.clientX - b.left, y = e.clientY - b.top;
        const edge = this.nearEdge(x, y);
        if (edge) {
            this.cb.dblHeader(edge.kind, edge.i);
            return;
        }
        if (x > HW && y > HH)
            this.startEdit();
    }
    jump(r, c, dr, dc) {
        const has = (rr, cc) => { const v = this.book.value(this.sh.id, rr, cc); return v !== null && v !== undefined; };
        const inb = (rr, cc) => rr >= 0 && cc >= 0 && rr < MAX_ROWS && cc < MAX_COLS;
        let rr = r + dr, cc = c + dc;
        if (!inb(rr, cc))
            return [r, c];
        if (has(r, c) && has(rr, cc)) {
            while (inb(rr + dr, cc + dc) && has(rr + dr, cc + dc)) {
                rr += dr;
                cc += dc;
            }
            return [rr, cc];
        }
        const lim = this.book.used(this.sh);
        while (inb(rr, cc) && !has(rr, cc) && rr <= lim.rows && cc <= lim.cols) {
            rr += dr;
            cc += dc;
        }
        if (!inb(rr, cc) || rr > lim.rows || cc > lim.cols)
            return [dr > 0 ? Math.max(0, Math.min(lim.rows - 1, rr - dr)) || r : dr < 0 ? 0 : r, dc > 0 ? Math.max(0, Math.min(lim.cols - 1, cc - dc)) || c : dc < 0 ? 0 : c];
        return [rr, cc];
    }
    pageRows() { return Math.max(1, Math.floor((this.H - HH - 16) / (DEF_ROW * this.zoom)) - 1); }
    keydown(e) {
        if (this.editing)
            return;
        const mod = e.metaKey || e.ctrlKey;
        if (this.cb.key(e)) {
            e.preventDefault();
            return;
        }
        if (this.selChart && !mod && e.key !== "Shift" && e.key !== "Tab")
            this.selectChart(null);
        const mv = (dr, dc) => {
            e.preventDefault();
            const base = e.shiftKey ? { r: this.fr, c: this.fc } : { r: this.ar, c: this.ac };
            let r = base.r, c = base.c;
            if (!e.shiftKey) {
                const m = this.book.mergeAt(this.sh, r, c);
                if (m) {
                    if (dr > 0)
                        r = m.r2;
                    if (dc > 0)
                        c = m.c2;
                }
            }
            if (mod)
                [r, c] = this.jump(r, c, dr, dc);
            else {
                r += dr;
                c += dc;
            }
            this.select(r, c, e.shiftKey);
        };
        if (e.altKey && e.key === "ArrowDown" && this.sh.af && this.ar === this.sh.af.r1 && this.ac >= this.sh.af.c1 && this.ac <= this.sh.af.c2) {
            e.preventDefault();
            const a = this.afArrow(this.ar, this.ac), hb = this.host.getBoundingClientRect();
            if (a)
                this.cb.filterMenu?.(this.ac, new DOMRect(hb.left + a.x, hb.top + a.y, a.s, a.s));
            return;
        }
        switch (e.key) {
            case "ArrowUp": return mv(-1, 0);
            case "ArrowDown": return mv(1, 0);
            case "ArrowLeft": return mv(0, -1);
            case "ArrowRight": return mv(0, 1);
            case "Tab":
                e.preventDefault();
                return this.select(this.ar, this.ac + (e.shiftKey ? -1 : 1));
            case "Enter":
                e.preventDefault();
                return e.shiftKey ? this.select(this.ar - 1, this.ac) : this.startEdit();
            case "PageDown":
                e.preventDefault();
                return this.select(this.ar + this.pageRows(), this.ac, e.shiftKey);
            case "PageUp":
                e.preventDefault();
                return this.select(this.ar - this.pageRows(), this.ac, e.shiftKey);
            case "Home":
                e.preventDefault();
                return this.select(mod ? 0 : this.ar, 0, e.shiftKey);
            case "End": {
                e.preventDefault();
                const u = this.book.used(this.sh);
                return mod ? this.select(Math.max(0, u.rows - 1), Math.max(0, u.cols - 1), e.shiftKey) : this.select(this.ar, Math.max(0, u.cols - 1), e.shiftKey);
            }
            case "Delete":
            case "Backspace":
                e.preventDefault();
                return this.cb.clear();
            case "F2":
                e.preventDefault();
                return this.startEdit();
            case "Escape":
                if (this.ants) {
                    this.ants = null;
                    this.draw();
                }
                return;
        }
        if (mod && e.key.toLowerCase() === "a") {
            e.preventDefault();
            this.selectRange({ r1: 0, c1: 0, r2: this.nRows - 1, c2: this.nCols - 1 });
            return;
        }
        if (!mod && !e.altKey && e.key.length === 1) {
            e.preventDefault();
            this.startEdit(e.key);
        }
    }
    startEdit(initial, focusEditor = true, mode) {
        const r = this.ar, c = this.ac;
        this.editMode = mode ?? (initial === undefined ? "edit" : "enter");
        const m = this.book.mergeAt(this.sh, r, c);
        const base = m ? { r: m.r1, c: m.c1 } : { r, c };
        this.editCell = base;
        this.editing = true;
        const ed = this.editor, st = this.book.style(this.sh, base.r, base.c);
        ed.value = initial ?? this.book.raw(this.sh.id, base.r, base.c);
        this.endPoint();
        this.edPx = (st?.size ?? 12) * this.zoom;
        ed.hidden = false;
        ed.style.font = this.font(st);
        ed.style.textAlign = st?.h ?? (this.book.cell(this.sh, base.r, base.c).num ? "right" : "left");
        ed.style.color = "";
        this.placeEditor();
        if (focusEditor) {
            ed.focus();
            if (initial === undefined)
                ed.setSelectionRange(ed.value.length, ed.value.length);
        }
        this.cb.editing(true);
        this.cb.editInput(ed.value);
        this.cb.textChanged?.(ed);
        this.draw();
    }
    placeEditor() {
        const R = this.rectOf({ r1: this.editCell.r, c1: this.editCell.c, r2: this.editCell.r, c2: this.editCell.c });
        const m = this.book.mergeAt(this.sh, this.editCell.r, this.editCell.c);
        const RR = m ? this.rectOf(m) : R;
        const s = this.editor.style;
        s.left = RR.x + "px";
        s.top = RR.y + "px";
        s.minWidth = RR.w + "px";
        s.width = RR.w + "px";
        s.height = RR.h + "px";
        this.editBox = { w: RR.w, h: RR.h };
        this.autoSizeEditor();
    }
    editBox = { w: 96, h: 26 };
    autoSizeEditor() {
        const ed = this.editor, st = this.book.style(this.sh, this.editCell.r, this.editCell.c), size = this.edPx, lh = size * 1.3;
        this.measure.font = ed.style.font || "12px Inter";
        let lines = ed.value.split("\n");
        const wrapped = !!st?.wrap;
        let w = this.editBox.w;
        if (!wrapped) {
            const tw = Math.max(...lines.map((l) => this.measure.measureText(l).width)) + 22;
            w = Math.min(Math.max(w, tw), Math.max(w, this.W - parseFloat(ed.style.left || "0") - 4));
        }
        else {
            this.ctx.font = ed.style.font;
            lines = this.wrap(ed.value, w - 12);
        }
        ed.style.width = w + "px";
        ed.style.height = (lines.length > 1 ? Math.max(this.editBox.h, lines.length * lh + 8) : this.editBox.h) + "px";
        this.syncMirror();
    }
    syncMirror() {
        const ed = this.editor, m = this.mirror.style, s = ed.style;
        m.left = s.left;
        m.top = s.top;
        m.width = s.width;
        m.height = s.height;
        m.font = s.font;
        m.textAlign = s.textAlign;
        this.mirror.style.whiteSpace = this.book.style(this.sh, this.editCell.r, this.editCell.c)?.wrap ? "pre-wrap" : "pre";
        this.mirror.hidden = ed.hidden;
    }
    setMode(m) { if (this.editing && this.editMode !== m) {
        this.editMode = m;
        this.cb.editing(true);
    } }
    hideEditorPos() { if (this.editing)
        this.placeEditor(); }
    setEditorText(t) { if (this.editing) {
        this.editor.value = t;
        this.autoSizeEditor();
    } }
    insertRef(ref) {
        const ed = this.editor, a = ed.selectionStart, b = ed.selectionEnd;
        ed.value = ed.value.slice(0, a) + ref + ed.value.slice(b);
        ed.setSelectionRange(a + ref.length, a + ref.length);
        this.endPoint();
        this.autoSizeEditor();
        this.cb.editInput(ed.value);
        this.cb.textChanged?.(ed);
    }
    refreshEditor() { if (this.editing) {
        this.autoSizeEditor();
        this.cb.editInput(this.editor.value);
    } }
    setRefs(list) { this.refHi = list; this.draw(); }
    tx() { return this.altInput && document.activeElement === this.altInput ? this.altInput : this.editor; }
    endPoint() { this.pointSpan = null; this.pointAnchor = null; this.pointCur = null; }
    canPoint() {
        const el = this.tx(), t = el.value;
        if (!t.startsWith("="))
            return false;
        const a = el.selectionStart ?? t.length;
        if (this.pointSpan && a === this.pointSpan.e)
            return true;
        let q = false;
        for (let i = 0; i < a; i++)
            if (t[i] === '"')
                q = !q;
        if (q)
            return false;
        const prev = t.slice(0, a).trimEnd().slice(-1);
        return prev !== "" && "=+-*/^&<>(,;".includes(prev);
    }
    putRef(ref) {
        const el = this.tx(), t = el.value;
        let s0, e0;
        if (this.pointSpan) {
            s0 = this.pointSpan.s;
            e0 = this.pointSpan.e;
        }
        else {
            s0 = el.selectionStart ?? t.length;
            e0 = el.selectionEnd ?? s0;
        }
        el.value = t.slice(0, s0) + ref + t.slice(e0);
        const pos = s0 + ref.length;
        el.setSelectionRange(pos, pos);
        this.pointSpan = { s: s0, e: pos };
        if (el !== this.editor)
            this.editor.value = el.value;
        else
            this.cb.editInput(el.value);
        this.autoSizeEditor();
        this.cb.textChanged?.(el);
    }
    putRange() {
        if (!this.pointAnchor || !this.pointCur)
            return;
        const a = this.pointAnchor, b = this.pointCur;
        const g = this.expandMerges(norm({ r1: a.r, c1: a.c, r2: b.r, c2: b.c }));
        this.putRef(g.r1 === g.r2 && g.c1 === g.c2 ? addrName(g.r1, g.c1) : rngName(g));
        this.ensureVisible(b.r, b.c);
    }
    pointKey(e) {
        const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
        if (!d || this.editMode !== "enter" || e.altKey || e.ctrlKey || e.metaKey || this.altInput === document.activeElement || !this.canPoint())
            return false;
        e.preventDefault();
        if (!this.pointCur) {
            this.pointCur = { ...this.editCell };
            this.pointAnchor = { ...this.editCell };
        }
        this.pointCur = { r: Math.max(0, Math.min(MAX_ROWS - 1, this.pointCur.r + d[0])), c: Math.max(0, Math.min(MAX_COLS - 1, this.pointCur.c + d[1])) };
        if (!e.shiftKey)
            this.pointAnchor = { ...this.pointCur };
        this.putRange();
        return true;
    }
    endEdit(commit, dr, dc) {
        if (!this.editing)
            return true;
        const { r, c } = this.editCell, text = this.editor.value;
        if (commit) {
            const bad = this.cb.validate?.(text);
            if (bad) {
                this.cb.notify?.(bad);
                this.editor.classList.add("bad");
                if (document.activeElement !== this.altInput && !this.editor.hidden)
                    this.editor.focus({ preventScroll: true });
                return false;
            }
        }
        this.editor.classList.remove("bad");
        this.editing = false;
        this.editor.hidden = true;
        this.mirror.hidden = true;
        this.refHi = [];
        this.endPoint();
        this.cb.editing(false);
        if (commit)
            this.cb.commit(r, c, text);
        if (dr || dc)
            this.select(this.ar + dr, this.ac + dc);
        else
            this.draw();
        this.scroller.focus({ preventScroll: true });
        return true;
    }
    editKey(e) {
        if (this.pointKey(e))
            return;
        if (e.key === "F2") {
            e.preventDefault();
            this.setMode(this.editMode === "enter" ? "edit" : "enter");
            return;
        }
        if (this.editMode === "enter" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
            const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
            if (d) {
                e.preventDefault();
                this.endEdit(true, d[0], d[1]);
                return;
            }
        }
        if ((e.ctrlKey || e.metaKey) && e.code === "Semicolon") {
            e.preventDefault();
            const d = new Date(), p2 = (n) => String(n).padStart(2, "0");
            this.insertRef(e.shiftKey ? `${p2(d.getHours())}:${p2(d.getMinutes())}` : `${p2(d.getMonth() + 1)}/${p2(d.getDate())}/${d.getFullYear()}`);
            return;
        }
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            const text = this.editor.value;
            const bad = this.cb.validate?.(text);
            if (bad) {
                this.cb.notify?.(bad);
                this.editor.classList.add("bad");
                return;
            }
            this.endEdit(false, 0, 0);
            this.cb.commitAll?.(text);
            return;
        }
        if (e.key === "Enter" && !e.altKey) {
            e.preventDefault();
            this.endEdit(true, e.shiftKey ? -1 : 1, 0);
        }
        else if (e.key === "Enter" && e.altKey) {
            e.preventDefault();
            const ed = this.editor, a = ed.selectionStart;
            ed.value = ed.value.slice(0, a) + "\n" + ed.value.slice(ed.selectionEnd);
            ed.setSelectionRange(a + 1, a + 1);
            this.autoSizeEditor();
            this.cb.editInput(ed.value);
        }
        else if (e.key === "Tab") {
            e.preventDefault();
            this.endEdit(true, 0, e.shiftKey ? -1 : 1);
        }
        else if (e.key === "Escape") {
            e.preventDefault();
            this.endEdit(false, 0, 0);
        }
    }
    fitCol(c) {
        const sh = this.sh, u = this.book.used(sh);
        let w = 40;
        for (let r = 0; r < u.rows; r++) {
            const cell = this.book.cell(sh, r, c);
            if (!cell.text)
                continue;
            this.measure.font = this.font(sh.styles.get(r + "," + c)).replace(/[\d.]+px/, (m) => parseFloat(m) / this.zoom + "px");
            w = Math.max(w, this.measure.measureText(cell.text).width + 18);
        }
        return Math.min(500, Math.ceil(w));
    }
    fitRow(r) {
        const sh = this.sh, u = this.book.used(sh);
        let h = DEF_ROW;
        for (let c = 0; c < u.cols; c++) {
            const st = sh.styles.get(r + "," + c);
            const size = st?.size ?? 12;
            if (!st?.wrap) {
                h = Math.max(h, size * 1.35 + 10);
                continue;
            }
            const cell = this.book.cell(sh, r, c);
            if (!cell.text)
                continue;
            this.measure.font = this.font(st).replace(/[\d.]+px/, size + "px");
            const m = this.book.mergeAt(sh, r, c);
            let wd = 0;
            for (let k = m ? m.c1 : c; k <= (m ? m.c2 : c); k++)
                wd += sh.colW[k] ?? DEF_COL;
            const lines = [];
            for (const para of cell.text.split("\n")) {
                let line = "";
                for (const word of para.split(" ")) {
                    const t = line ? line + " " + word : word;
                    if (this.measure.measureText(t).width > wd - 12 && line) {
                        lines.push(line);
                        line = word;
                    }
                    else
                        line = t;
                }
                lines.push(line);
            }
            h = Math.max(h, lines.length * size * 1.3 + 10);
        }
        return Math.ceil(h);
    }
    describe() { return rngName(this.sel); }
}
export function colLetter(c) { let s = ""; c++; while (c > 0) {
    const m = (c - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    c = Math.floor((c - 1) / 26);
} return s; }
