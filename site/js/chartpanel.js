import { parseRange, rngName } from "./model.js";
import { CHART_TYPES, PALETTE, isPie, chartData } from "./charts.js";
import { h } from "./ui.js";
export class ChartPanel {
    c;
    el = h("div", { class: "chartpanel" });
    id = null;
    updaters = [];
    constructor(c) {
        this.c = c;
        this.el.hidden = true;
    }
    sync() {
        const sel = this.c.grid.selChart, ch = this.c.grid.sh.charts.find((x) => x.id === sel);
        if (!ch) {
            this.id = null;
            this.el.hidden = true;
            return;
        }
        this.el.hidden = false;
        if (this.id !== ch.id) {
            this.id = ch.id;
            this.build();
        }
        this.updaters.forEach((u) => u());
    }
    get ch() { return this.c.grid.sh.charts.find((x) => x.id === this.id); }
    build() {
        const c = this.c, up = this.updaters;
        up.length = 0;
        const field = (label, input) => h("label", { class: "cfield" }, h("span", {}, label), input);
        const sel = (opts, get, set, label) => {
            const s = h("select", { class: "sel wide", "aria-label": label }, ...opts.map(([v, t]) => h("option", { value: v }, t)));
            s.addEventListener("change", () => c.edit((ch) => set(ch, s.value)));
            up.push(() => { const ch = this.ch; if (ch)
                s.value = get(ch); });
            return s;
        };
        const text = (label, get, set, ph = "") => {
            const i = h("input", { type: "text", class: "ctext", "aria-label": label, placeholder: ph, spellcheck: "false", autocomplete: "off" });
            i.addEventListener("input", () => c.live((ch) => set(ch, i.value), false));
            i.addEventListener("change", () => c.live((ch) => set(ch, i.value), true));
            up.push(() => { const ch = this.ch; if (ch && document.activeElement !== i)
                i.value = get(ch); });
            return i;
        };
        const check = (label, get, set, dyn) => {
            const i = h("input", { type: "checkbox" }), t = h("span", {}, label);
            i.addEventListener("change", () => c.edit((ch) => set(ch, i.checked)));
            up.push(() => { const ch = this.ch; if (!ch)
                return; i.checked = get(ch); if (dyn)
                t.textContent = dyn(ch); });
            return h("label", { class: "chk" }, i, t);
        };
        const type = sel(CHART_TYPES.map((t) => [t.type, t.label]), (ch) => ch.type, (ch, v) => { ch.type = v; }, "Chart type");
        const range = h("input", { type: "text", class: "ctext", "aria-label": "Data range", spellcheck: "false", autocomplete: "off" });
        const applyRange = () => {
            const g = parseRange(range.value.replace(/\$/g, ""));
            const ch = this.ch;
            if (!ch)
                return;
            if (!g) {
                c.toast("That is not a range. Use a form like A1:C10.");
                range.value = rngName(ch.ref);
                return;
            }
            c.edit((x) => { x.ref = g; });
        };
        range.addEventListener("change", applyRange);
        range.addEventListener("keydown", (e) => { if (e.key === "Enter") {
            e.preventDefault();
            applyRange();
        } });
        up.push(() => { const ch = this.ch; if (ch && document.activeElement !== range)
            range.value = (ch.dataSheet ? ch.dataSheet + "!" : "") + rngName(ch.ref); });
        const useSel = h("button", { type: "button", class: "btn small", onclick: () => { const g = c.grid.sel; c.edit((x) => { x.ref = { ...g }; x.dataSheet = undefined; }); } }, "Use selected cells");
        const by = sel([["cols", "Columns"], ["rows", "Rows"]], (ch) => (ch.byRows ? "rows" : "cols"), (ch, v) => { ch.byRows = v === "rows"; }, "Series in");
        const hdr = check("First row as header", (ch) => ch.header, (ch, v) => { ch.header = v; }, (ch) => (ch.byRows ? "First column as header" : "First row as header"));
        const legend = sel([["none", "None"], ["bottom", "Bottom"], ["right", "Right"], ["top", "Top"], ["left", "Left"]], (ch) => ch.legend, (ch, v) => { ch.legend = v; }, "Legend position");
        const style = sel([["solid", "Solid"], ["outline", "Outline"], ["mono", "Single colour (Iris tints)"]], (ch) => ch.style, (ch, v) => { ch.style = v; }, "Chart style");
        const sw = h("div", { class: "swatches chcolors" });
        for (let i = 0; i < 6; i++) {
            const inp = h("input", { type: "color", "aria-label": "Colour " + (i + 1) }), b = h("label", { class: "sw custom", title: "Colour " + (i + 1) }, inp);
            inp.addEventListener("input", () => c.live((ch) => { while (ch.colors.length < 6)
                ch.colors.push(""); ch.colors[i] = inp.value.toUpperCase(); }, false));
            inp.addEventListener("change", () => c.live(() => { }, true));
            up.push(() => { const ch = this.ch; if (!ch)
                return; const d = chartData(c.book, c.grid.sh, ch), n = isPie(ch.type) ? d.cats.length : d.series.length; b.style.display = i < Math.max(1, Math.min(6, n)) ? "" : "none"; const col = ch.colors[i] || PALETTE[i]; b.style.background = col; inp.value = col.toLowerCase(); b.title = (isPie(ch.type) ? d.cats[i] : d.series[i]?.name) ?? "Colour " + (i + 1); });
            sw.append(b);
        }
        const reset = h("button", { type: "button", class: "btn small", onclick: () => c.edit((ch) => { ch.colors = []; ch.style = "solid"; }) }, "Reset colours");
        const xT = field("Horizontal axis title", text("Horizontal axis title", (ch) => ch.xTitle, (ch, v) => { ch.xTitle = v; }));
        const yT = field("Vertical axis title", text("Vertical axis title", (ch) => ch.yTitle, (ch, v) => { ch.yTitle = v; }));
        up.push(() => { const ch = this.ch; if (ch)
            xT.hidden = yT.hidden = isPie(ch.type); });
        const lbl = check("Data labels", (ch) => ch.labels, (ch, v) => { ch.labels = v; }), grd = check("Gridlines", (ch) => ch.grid, (ch, v) => { ch.grid = v; });
        this.el.replaceChildren(h("div", { class: "shead sub" }, "Chart"), c.section("Type and data", field("Chart type", type), field("Data range", range), useSel, field("Series in", by), hdr), c.section("Titles", field("Title", text("Title", (ch) => ch.title, (ch, v) => { ch.title = v; })), xT, yT), c.section("Legend and labels", field("Legend position", legend), lbl, grd), c.section("Colours and style", sw, reset, field("Chart style", style)), h("div", { class: "sec chactions" }, h("button", { type: "button", class: "btn", onclick: () => c.duplicate() }, "Duplicate"), h("button", { type: "button", class: "btn danger", onclick: () => c.remove() }, "Delete chart")));
    }
}
