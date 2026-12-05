import { LICENSE_PUBLIC_KEY, SUPPORT_APP } from "./config.js";
import { kvGet, kvSet } from "./store.js";
const KEY = "supporter", LS_KEY = "numera.supporter";
export const MIN_AMOUNT = 1;
export function validAmount(text) {
    const t = text.trim().replace(/^\$/, "");
    if (!/^\d+(\.\d{1,2})?$/.test(t))
        return null;
    const n = parseFloat(t);
    return n >= MIN_AMOUNT ? n : null;
}
const b64d = (s) => {
    const t = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    const a = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++)
        a[i] = t.charCodeAt(i);
    return a;
};
export function tokenTx(token) {
    try {
        return String(JSON.parse(new TextDecoder().decode(b64d(token.split(".")[0]))).orderId || "");
    }
    catch {
        return "";
    }
}
export async function verifyToken(token, jwk = LICENSE_PUBLIC_KEY) {
    try {
        const [p, sig, extra] = String(token).split(".");
        if (!p || !sig || extra !== undefined || !crypto?.subtle)
            return false;
        const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
        if (!(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, b64d(sig), new TextEncoder().encode(p))))
            return false;
        const d = JSON.parse(new TextDecoder().decode(b64d(p)));
        return d.app === SUPPORT_APP && d.kind === "supporter" && typeof d.orderId === "string" && d.orderId.length > 0;
    }
    catch {
        return false;
    }
}
const cfg = () => Object.assign({ workerUrl: "", paypalClientId: "" }, globalThis.AERAMYD_CONFIG || {});
let supporter = false, token = "";
export const isSupporter = () => supporter;
export const supporterTx = () => tokenTx(token);
export const checkoutReady = () => { const c = cfg(); return !!(c.workerUrl && c.paypalClientId); };
export async function saveToken(t) {
    if (!(await verifyToken(t)))
        throw new Error("This purchase could not be checked.");
    token = t;
    supporter = true;
    try {
        localStorage.setItem(LS_KEY, t);
    }
    catch { }
    await kvSet(KEY, t);
}
export async function initSupport() {
    let t = "";
    try {
        t = (await kvGet(KEY)) || "";
    }
    catch { }
    if (!t) {
        try {
            t = localStorage.getItem(LS_KEY) || "";
        }
        catch { }
    }
    if (t && (await verifyToken(t))) {
        token = t;
        supporter = true;
    }
    try {
        const owner = new URLSearchParams(location.search).get("owner");
        if (owner) {
            history.replaceState(null, "", location.pathname + location.hash);
            if (!supporter)
                await saveToken((await api("/api/owner", { key: owner })).license).catch(() => { });
        }
    }
    catch { }
    return supporter;
}
export async function api(path, body = {}) {
    const c = cfg();
    if (!c.workerUrl)
        throw new Error("Support checkout is being set up. Please check back soon.");
    let r;
    try {
        r = await fetch(c.workerUrl.replace(/\/$/, "") + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ app: SUPPORT_APP, ...body }) });
    }
    catch {
        throw new Error("Connect to the internet to support Numera.");
    }
    const d = await r.json().catch(() => ({}));
    if (!r.ok)
        throw new Error(d.error || "Something went wrong. Please try again.");
    return d;
}
export async function restorePurchase(email, txid) { await saveToken((await api("/api/restore", { email, txid })).license); }
let sdk = null;
function loadSDK() {
    if (window.paypal?.Buttons)
        return Promise.resolve();
    if (sdk)
        return sdk;
    sdk = new Promise((res, rej) => {
        const sc = document.createElement("script");
        sc.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(cfg().paypalClientId)}&currency=USD&intent=capture&components=buttons`;
        sc.onload = () => res();
        sc.onerror = () => { sdk = null; rej(new Error("PayPal could not load")); };
        document.head.appendChild(sc);
    });
    return sdk;
}
export async function renderPayPal(box, amount, bad, paid) {
    const msg = (t) => { box.innerHTML = ""; const p = document.createElement("p"); p.className = "ppmsg"; p.textContent = t; box.append(p); };
    if (!navigator.onLine) {
        msg("Connect to the internet to support Numera.");
        return;
    }
    if (!checkoutReady()) {
        msg("Support checkout is being set up. Please check back soon.");
        return;
    }
    msg("Loading PayPal...");
    try {
        await loadSDK();
        box.innerHTML = "";
        await window.paypal.Buttons({
            style: { layout: "vertical", shape: "rect", label: "pay", height: 44 },
            onClick: (_d, a) => { if (amount() === null) {
                bad();
                return a.reject();
            } return a.resolve(); },
            createOrder: async () => (await api("/api/order", { amount: amount() })).id,
            onApprove: async (data) => {
                msg("Checking your payment...");
                try {
                    await saveToken((await api("/api/capture", { orderID: data.orderID })).license);
                    paid();
                }
                catch (e) {
                    msg(e.message);
                }
            },
            onError: () => msg("PayPal had a problem. Please try again."),
        }).render(box);
    }
    catch {
        msg(navigator.onLine ? "PayPal could not load. Try again in a moment." : "Connect to the internet to support Numera.");
    }
}
