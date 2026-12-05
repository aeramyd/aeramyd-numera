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

export interface MenuItem { label?: string; swatch?: string; key?: string; run?: () => void; sub?: MenuItem[]; disabled?: boolean; sep?: boolean; check?: boolean }
const layer = () => document.getElementById("menu-layer")!;
let closers: (() => void)[] = [];
export function closeMenus() { closers.forEach((f) => f()); closers = []; layer().replaceChildren(); layer().style.pointerEvents = "none"; }
/** Set by the menu bar: switch to the neighbouring top-level menu (-1 left, +1 right). */
let menuNav: ((d: number) => void) | null = null;
export function setMenuNav(fn: (d: number) => void) { menuNav = fn; }
export const menuIsOpen = () => !!layer().querySelector(".menu");

export function openMenu(anchor: DOMRect, items: MenuItem[], depth = 0, opener?: HTMLElement, viaKeyboard = false) {
  if (depth === 0) closeMenus();
  const m = h("div", { class: "menu", role: "menu" });
  const L = layer();
  const build = () => {
    for (const it of items) {
      if (it.sep) { m.append(h("hr")); continue; }
      const b = h("button", { role: "menuitem", disabled: it.disabled, type: "button" }, h("span", { class: "mi" }, (it.check ? "\u2713  " : ""), it.swatch ? h("i", { class: "msw", style: { background: it.swatch } }) : null, it.label ?? ""), it.sub ? h("span", { class: "k" }, "\u203a") : it.key ? h("span", { class: "k" }, it.key) : null);
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        if (it.sub) { trimTo(depth + 1); const r = b.getBoundingClientRect(); openMenu(r, it.sub, depth + 1, b); return; }
        closeMenus(); it.run?.();
      });
      // hover: highlight, and open or close submenus like a desktop menu
      b.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "touch" || it.disabled) return;
        trimTo(depth + 1); b.focus({ preventScroll: true });
        if (it.sub) openMenu(b.getBoundingClientRect(), it.sub, depth + 1, b);
      });
      if (it.sub) b.dataset.sub = "1";
      m.append(b);
    }
  };
  build(); L.append(m);
  const mr = m.getBoundingClientRect(); const vw = innerWidth, vh = innerHeight;
  const topEdge = ((document.querySelector(".top") as HTMLElement | null)?.getBoundingClientRect().bottom ?? 0) + 6; // menus never cover the top bar
  if (mr.height > vh - topEdge - 8) m.style.maxHeight = vh - topEdge - 8 + "px";
  let x = depth ? anchor.right - 4 : anchor.left, y = depth ? anchor.top - 8 : anchor.bottom + 4;
  if (x + mr.width > vw - 8) x = depth ? Math.max(8, anchor.left - mr.width + 4) : Math.max(8, vw - mr.width - 8);
  if (y + mr.height > vh - 8) y = vh - Math.min(mr.height, vh - topEdge - 8) - 8;
  y = Math.max(topEdge, y);
  m.style.left = x + "px"; m.style.top = y + "px"; m.dataset.depth = String(depth);
  if (depth === 0) {
    // click outside closes (the layer itself lets clicks through so the menu bar stays hoverable)
    const out = (e: PointerEvent) => { const t = e.target as HTMLElement; if (!t.closest(".menu") && !t.closest("#menubar")) closeMenus(); };
    document.addEventListener("pointerdown", out, true); closers.push(() => document.removeEventListener("pointerdown", out, true));
    const key = (e: KeyboardEvent) => {
      const menus = [...L.querySelectorAll<HTMLElement>(".menu")]; const cur = menus[menus.length - 1]; if (!cur) return;
      const btns = [...cur.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
      const i = btns.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenus(); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); btns[(i + 1) % btns.length]?.focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); btns[(i - 1 + btns.length) % btns.length]?.focus(); }
      else if (e.key === "ArrowRight") {
        e.preventDefault(); e.stopPropagation();
        const f = btns[i]; if (f?.dataset.sub) { f.click(); const sm = [...L.querySelectorAll<HTMLElement>(".menu")].pop(); sm?.querySelector<HTMLElement>("button:not([disabled])")?.focus(); } else menuNav?.(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault(); e.stopPropagation();
        if (menus.length > 1) { const d = menus.length - 1; trimTo(d); (L.querySelector<HTMLElement>(".menu:last-child button[data-sub]:focus") ?? [...L.querySelectorAll<HTMLElement>(".menu")].pop()?.querySelector<HTMLElement>("button[data-sub]"))?.focus(); } else menuNav?.(-1);
      } else if (e.key === "Home") { e.preventDefault(); btns[0]?.focus(); } else if (e.key === "End") { e.preventDefault(); btns[btns.length - 1]?.focus(); }
    };
    document.addEventListener("keydown", key, true); closers.push(() => document.removeEventListener("keydown", key, true));
    if (viaKeyboard || true) (m.querySelector("button:not([disabled])") as HTMLElement | null)?.focus({ preventScroll: true });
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
