import { chartData, drawChart, THEME_DARK, THEME_LIGHT } from "./charts.js";
export const HW = 46, HH = 28;
const MIN_W = 160, MIN_H = 110;
const DIRS = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
export class ChartView {
    g;
    items = new Map();
    constructor(g) {
        this.g = g;
    }
    find(id) { return id ? this.g.sh.charts.find((c) => c.id === id) : undefined; }
    render() {
        const g = this.g, z = g.zoom, live = new Set();
        if (g.selChart && !g.sh.charts.some((c) => c.id === g.selChart))
            g.selChart = null;
        for (const ch of g.sh.charts) {
            live.add(ch.id);
            let it = this.items.get(ch.id);
            if (!it) {
                it = this.make(ch);
                this.items.set(ch.id, it);
                g.scroller.append(it.el);
            }
            const { el, cv } = it;
            el.style.left = HW + ch.x * z + "px";
            el.style.top = HH + ch.y * z + "px";
            el.style.width = ch.w * z + "px";
            el.style.height = ch.h * z + "px";
            el.classList.toggle("sel", g.selChart === ch.id);
            el.setAttribute("aria-label", (ch.title || "Chart") + (g.selChart === ch.id ? ", selected" : ""));
            const d = chartData(g.book, g.sh, ch);
            const sig = JSON.stringify({ ...ch, x: 0, y: 0 }) + "|" + z + "|" + g.dark + "|" + g.dpr + "|" + d.cats.join("\u0001") + "|" + d.series.map((s) => s.name + ":" + s.vals.join(",")).join(";") + "|" + (d.vfmt ?? "");
            if (sig !== it.sig) {
                it.sig = sig;
                const px = z * g.dpr;
                cv.width = Math.max(1, Math.round(ch.w * px));
                cv.height = Math.max(1, Math.round(ch.h * px));
                cv.style.width = ch.w * z + "px";
                cv.style.height = ch.h * z + "px";
                const ctx = cv.getContext("2d");
                ctx.setTransform(px, 0, 0, px, 0, 0);
                drawChart(ctx, ch.w, ch.h, ch, d, g.dark ? THEME_DARK : THEME_LIGHT);
            }
        }
        for (const [id, it] of this.items)
            if (!live.has(id)) {
                it.el.remove();
                this.items.delete(id);
            }
        this.place();
    }
    place() {
        const g = this.g, z = g.zoom, minX = HW + (g.sx > 0 ? g.frozenW : 0), minY = HH + (g.sy > 0 ? g.frozenH : 0);
        for (const ch of g.sh.charts) {
            const it = this.items.get(ch.id);
            if (!it)
                continue;
            const sx = HW + ch.x * z - g.sx, sy = HH + ch.y * z - g.sy, l = Math.max(0, minX - sx), t = Math.max(0, minY - sy);
            it.el.style.clipPath = l > 0 || t > 0 ? `inset(${t}px 0 0 ${l}px)` : "none";
            it.el.style.visibility = l >= ch.w * z || t >= ch.h * z ? "hidden" : "visible";
        }
    }
    make(ch) {
        const el = document.createElement("div");
        el.className = "chart";
        el.dataset.id = ch.id;
        el.setAttribute("role", "img");
        const cv = document.createElement("canvas");
        el.append(cv);
        for (const d of DIRS) {
            const h = document.createElement("div");
            h.className = "ch-h";
            h.dataset.d = d;
            el.append(h);
        }
        el.addEventListener("pointerdown", (e) => this.down(e, ch.id));
        el.addEventListener("dblclick", (e) => { e.stopPropagation(); this.g.cb.chartOpen?.(ch.id); });
        return { el, cv, sig: "" };
    }
    down(e, id) {
        if (e.pointerType === "mouse" && e.button !== 0)
            return;
        e.stopPropagation();
        const g = this.g, ch = this.find(id), it = this.items.get(id);
        if (!ch || !it)
            return;
        const dir = e.target.closest(".ch-h")?.dataset.d ?? "move";
        const was = g.selChart === id;
        if (!was)
            g.selectChart(id);
        g.scroller.focus({ preventScroll: true });
        if (e.pointerType === "touch" && !was)
            return;
        e.preventDefault();
        const el = it.el, z = g.zoom, x0 = e.clientX, y0 = e.clientY, o = { x: ch.x, y: ch.y, w: ch.w, h: ch.h };
        let before = null;
        try {
            el.setPointerCapture(e.pointerId);
        }
        catch { }
        const move = (ev) => {
            if (ev.pointerId !== e.pointerId)
                return;
            const dx = (ev.clientX - x0) / z, dy = (ev.clientY - y0) / z;
            if (before === null) {
                if (Math.hypot(dx, dy) * z < 3)
                    return;
                before = g.book.snapshot();
            }
            let { x, y, w, h } = o;
            if (dir === "move") {
                x = o.x + dx;
                y = o.y + dy;
            }
            else {
                if (dir.includes("e"))
                    w = Math.max(MIN_W, o.w + dx);
                if (dir.includes("s"))
                    h = Math.max(MIN_H, o.h + dy);
                if (dir.includes("w")) {
                    w = Math.max(MIN_W, o.w - dx);
                    x = o.x + o.w - w;
                }
                if (dir.includes("n")) {
                    h = Math.max(MIN_H, o.h - dy);
                    y = o.y + o.h - h;
                }
            }
            ch.x = Math.max(0, Math.round(x));
            ch.y = Math.max(0, Math.round(y));
            ch.w = Math.round(w);
            ch.h = Math.round(h);
            this.render();
        };
        const up = (ev) => {
            if (ev.pointerId !== e.pointerId)
                return;
            el.removeEventListener("pointermove", move);
            el.removeEventListener("pointerup", up);
            el.removeEventListener("pointercancel", up);
            el.removeEventListener("lostpointercapture", up);
            if (before !== null)
                g.cb.chartChanged?.(before);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
        el.addEventListener("pointercancel", up);
        el.addEventListener("lostpointercapture", up);
    }
}
