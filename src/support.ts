/* Support Numera: an optional PayPal payment of any amount from $1, checked by the shared Æramyd Worker (aeramyd-pay).
   The Worker signs a supporter token; the app accepts only a token whose signature matches LICENSE_PUBLIC_KEY.
   Nothing is locked in Numera. A valid token only means the coffee button is not shown on this device. */
import { LICENSE_PUBLIC_KEY, SUPPORT_APP } from "./config.js";
import { kvGet, kvSet } from "./store.js";

const KEY = "supporter", LS_KEY = "numera.supporter";
export const MIN_AMOUNT = 1;

/** The amount the buyer typed, or null when it is not a number of at least $1. No upper limit here. */
export function validAmount(text: string): number | null {
  const t = text.trim().replace(/^\$/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = parseFloat(t);
  return n >= MIN_AMOUNT ? n : null;
}

const b64d = (s: string) => {
  const t = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const a = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i);
  return a;
};

/** The transaction ID inside a supporter token (no signature check: only for display after verifyToken). */
export function tokenTx(token: string): string {
  try { return String(JSON.parse(new TextDecoder().decode(b64d(token.split(".")[0]))).orderId || ""); } catch { return ""; }
}

/** True only for a token signed with the matching private key, for this app and this kind. */
export async function verifyToken(token: string, jwk: JsonWebKey = LICENSE_PUBLIC_KEY): Promise<boolean> {
  try {
    const [p, sig, extra] = String(token).split(".");
    if (!p || !sig || extra !== undefined || !crypto?.subtle) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    if (!(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, b64d(sig), new TextEncoder().encode(p)))) return false;
    const d = JSON.parse(new TextDecoder().decode(b64d(p)));
    return d.app === SUPPORT_APP && d.kind === "supporter" && typeof d.orderId === "string" && d.orderId.length > 0;
  } catch { return false; }
}

// ---- state
interface Cfg { workerUrl: string; paypalClientId: string }
const cfg = (): Cfg => Object.assign({ workerUrl: "", paypalClientId: "" }, (globalThis as any).AERAMYD_CONFIG || {});
let supporter = false, token = "";
export const isSupporter = () => supporter;
export const supporterTx = () => tokenTx(token);
export const checkoutReady = () => { const c = cfg(); return !!(c.workerUrl && c.paypalClientId); };

export async function saveToken(t: string) {
  if (!(await verifyToken(t))) throw new Error("This purchase could not be checked.");
  token = t; supporter = true;
  try { localStorage.setItem(LS_KEY, t); } catch { /* the IndexedDB copy still works */ }
  await kvSet(KEY, t);
}

/** Load a stored token (IndexedDB first, then localStorage). Also handles the private owner link. */
export async function initSupport(): Promise<boolean> {
  let t = "";
  try { t = (await kvGet<string>(KEY)) || ""; } catch { /* ignore */ }
  if (!t) { try { t = localStorage.getItem(LS_KEY) || ""; } catch { /* ignore */ } }
  if (t && (await verifyToken(t))) { token = t; supporter = true; }
  try {
    // Owner link: open the app once with ?owner=YOUR-KEY. Nothing in the app shows this.
    const owner = new URLSearchParams(location.search).get("owner");
    if (owner) { history.replaceState(null, "", location.pathname + location.hash); if (!supporter) await saveToken((await api("/api/owner", { key: owner })).license).catch(() => {}); }
  } catch { /* ignore */ }
  return supporter;
}

export async function api(path: string, body: Record<string, unknown> = {}): Promise<any> {
  const c = cfg();
  if (!c.workerUrl) throw new Error("Support checkout is being set up. Please check back soon.");
  let r: Response;
  try { r = await fetch(c.workerUrl.replace(/\/$/, "") + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ app: SUPPORT_APP, ...body }) }); }
  catch { throw new Error("Connect to the internet to support Numera."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong. Please try again.");
  return d;
}

export async function restorePurchase(email: string, txid: string) { await saveToken((await api("/api/restore", { email, txid })).license); }

// ---- PayPal (loaded from PayPal when the card opens; never vendored, never cached by the service worker)
let sdk: Promise<void> | null = null;
function loadSDK(): Promise<void> {
  if ((window as any).paypal?.Buttons) return Promise.resolve();
  if (sdk) return sdk;
  sdk = new Promise<void>((res, rej) => {
    const sc = document.createElement("script");
    sc.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(cfg().paypalClientId)}&currency=USD&intent=capture&components=buttons`;
    sc.onload = () => res(); sc.onerror = () => { sdk = null; rej(new Error("PayPal could not load")); };
    document.head.appendChild(sc);
  });
  return sdk;
}

/** Show the PayPal buttons in `box`. `amount()` returns the chosen amount or null (then the click is refused). `paid` runs after the token is saved. */
export async function renderPayPal(box: HTMLElement, amount: () => number | null, bad: () => void, paid: () => void) {
  const msg = (t: string) => { box.innerHTML = ""; const p = document.createElement("p"); p.className = "ppmsg"; p.textContent = t; box.append(p); };
  if (!navigator.onLine) { msg("Connect to the internet to support Numera."); return; }
  if (!checkoutReady()) { msg("Support checkout is being set up. Please check back soon."); return; }
  msg("Loading PayPal...");
  try {
    await loadSDK(); box.innerHTML = "";
    await (window as any).paypal.Buttons({
      style: { layout: "vertical", shape: "rect", label: "pay", height: 44 },
      onClick: (_d: unknown, a: { resolve(): Promise<void>; reject(): Promise<void> }) => { if (amount() === null) { bad(); return a.reject(); } return a.resolve(); },
      createOrder: async () => (await api("/api/order", { amount: amount() })).id,
      onApprove: async (data: { orderID: string }) => {
        msg("Checking your payment...");
        try { await saveToken((await api("/api/capture", { orderID: data.orderID })).license); paid(); }
        catch (e) { msg((e as Error).message); }
      },
      onError: () => msg("PayPal had a problem. Please try again."),
    }).render(box);
  } catch { msg(navigator.onLine ? "PayPal could not load. Try again in a moment." : "Connect to the internet to support Numera."); }
}
