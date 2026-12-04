// Small UI helpers: element builder, menus with submenus, dialogs, toast.
type Child = Node | string | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, any> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v; else if (k === "html") el.innerHTML = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v); else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export interface MenuItem { label?: string; key?: string; run?: () => void; sub?: MenuItem[]; disabled?: boolean; sep?: boolean; check?: boolean }
const layer = () => document.getElementById("menu-layer")!;
let closers: (() => void)[] = [];
export function closeMenus() { closers.forEach((f) => f()); closers = []; layer().replaceChildren(); layer().style.pointerEvents = "none"; }

export function openMenu(anchor: DOMRect, items: MenuItem[], depth = 0, opener?: HTMLElement) {
  if (depth === 0) closeMenus();
  const m = h("div", { class: "menu", role: "menu" });
  const L = layer(); L.style.pointerEvents = "auto";
  const build = () => {
    for (const it of items) {
      if (it.sep) { m.append(h("hr")); continue; }
      const b = h("button", { role: "menuitem", disabled: it.disabled, type: "button" }, h("span", {}, (it.check ? "✓  " : "") + (it.label ?? "")), it.sub ? h("span", { class: "k" }, "›") : it.key ? h("span", { class: "k" }, it.key) : null);
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        if (it.sub) { trimTo(depth + 1); const r = b.getBoundingClientRect(); openMenu(r, it.sub, depth + 1, b); return; }
        closeMenus(); it.run?.();
      });
      m.append(b);
    }
  };
  build(); L.append(m);
  const mr = m.getBoundingClientRect(); const vw = innerWidth, vh = innerHeight;
  let x = depth ? anchor.right - 4 : anchor.left, y = depth ? anchor.top - 8 : anchor.bottom + 4;
  if (x + mr.width > vw - 8) x = depth ? Math.max(8, anchor.left - mr.width + 4) : Math.max(8, vw - mr.width - 8);
  if (y + mr.height > vh - 8) y = Math.max(8, vh - mr.height - 8);
  m.style.left = x + "px"; m.style.top = y + "px"; m.dataset.depth = String(depth);
  if (depth === 0) {
    L.onpointerdown = (e) => { if (!(e.target as HTMLElement).closest(".menu")) { closeMenus(); } };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") closeMenus(); };
    document.addEventListener("keydown", esc, true); closers.push(() => document.removeEventListener("keydown", esc, true));
    (m.querySelector("button:not([disabled])") as HTMLElement | null)?.focus();
  }
  void opener;
}
function trimTo(depth: number) { [...layer().querySelectorAll<HTMLElement>(".menu")].forEach((el) => { if (+(el.dataset.depth ?? 0) >= depth) el.remove(); }); }

export interface DlgOpts { title: string; body: Node | string; buttons?: { label: string; primary?: boolean; run?: (close: () => void) => void | boolean }[]; wide?: boolean; onClose?: () => void; noHead?: boolean }
export function dialog(o: DlgOpts): () => void {
  const prev = document.activeElement as HTMLElement | null;
  const close = () => { scrim.remove(); document.removeEventListener("keydown", key, true); o.onClose?.(); prev?.focus?.(); };
  const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  const dlg = h("div", { class: "dlg" + (o.wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": o.title },
    o.noHead ? null : h("h2", {}, o.title, h("button", { class: "tb", "aria-label": "Close", type: "button", onclick: close, html: (window as any).__icon?.close ?? "&times;" })),
    h("div", { class: "body" }, o.body),
    o.buttons ? h("div", { class: "foot" }, ...o.buttons.map((b) => h("button", { class: "btn" + (b.primary ? " primary" : ""), type: "button", onclick: () => { if (!b.run) return close(); const r = b.run(close); if (r !== false && !b.run.length) close(); } }, b.label))) : null);
  const scrim = h("div", { class: "scrim", onpointerdown: (e: Event) => { if (e.target === scrim) close(); } }, dlg);
  document.body.append(scrim); document.addEventListener("keydown", key, true);
  (dlg.querySelector("input,select,textarea,.btn.primary") as HTMLElement | null)?.focus();
  return close;
}
export function askText(title: string, label: string, value = "", okLabel = "OK"): Promise<string | null> {
  return new Promise((res) => {
    const inp = h("input", { type: "text", value, spellcheck: "false", autocomplete: "off" }); let done = false;
    const fin = (v: string | null, close?: () => void) => { if (done) return; done = true; res(v); close?.(); };
    const close = dialog({ title, body: h("div", {}, h("label", {}, label), inp), onClose: () => fin(null),
      buttons: [{ label: "Cancel" }, { label: okLabel, primary: true, run: (c) => { fin(inp.value, c); } }] });
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { fin(inp.value, close); } });
    setTimeout(() => { inp.focus(); inp.select(); }, 0);
  });
}
export function confirmDlg(title: string, msg: string, okLabel = "OK"): Promise<boolean> {
  return new Promise((res) => { let done = false; dialog({ title, body: h("p", {}, msg), onClose: () => { if (!done) res(false); }, buttons: [{ label: "Cancel" }, { label: okLabel, primary: true, run: (c) => { done = true; res(true); c(); } }] }); });
}
let tt = 0;
export function toast(msg: string, ms = 2600) {
  const t = document.getElementById("toast")!; t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = window.setTimeout(() => (t.hidden = true), ms);
}
