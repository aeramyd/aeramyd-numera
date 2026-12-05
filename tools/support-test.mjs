// Support tests: token verify, amount rules, Worker capture/restore with a mocked PayPal. Needs `npm run build` first.
// Also checks Sketch, Plot and Notes against worker-LIVE-backup.js (the Worker as it was live before Numera was added).
// The Worker lives with the shared Æramyd Pay source in the Plot folder; this test is skipped when that folder is missing.
import { fileURLToPath, pathToFileURL } from "node:url"; import { join } from "node:path"; import { existsSync } from "node:fs";
const root = fileURLToPath(new URL("..", import.meta.url));
globalThis.window = globalThis; globalThis.localStorage = { getItem: () => null, setItem() {} };
const { verifyToken, validAmount, tokenTx } = await import(pathToFileURL(join(root, "site/js/support.js")).href);
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL", m); } else console.log("ok  ", m); };
const b64 = (b) => Buffer.from(b).toString("base64url");
const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const pub = await crypto.subtle.exportKey("jwk", kp.publicKey), priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
const other = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const mk = async (o, key = kp.privateKey) => { const p = b64(JSON.stringify(o)); return p + "." + b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(p))); };
const good = await mk({ app: "numera", kind: "supporter", orderId: "TX123456789", iat: 1 });
ok(await verifyToken(good, pub), "valid token");
ok(tokenTx(good) === "TX123456789", "token carries the transaction id");
ok(!(await verifyToken(await mk({ app: "numera", kind: "supporter", orderId: "TX1" }, other.privateKey), pub)), "forged (other key)");
ok(!(await verifyToken(good.slice(0, -4) + "AAAA", pub)), "tampered signature");
ok(!(await verifyToken((await mk({ app: "numera", kind: "supporter", orderId: "X" })).replace(/^[^.]+/, b64(JSON.stringify({ app: "numera", kind: "supporter", orderId: "Y" }))), pub)), "tampered payload");
ok(!(await verifyToken(await mk({ app: "aeramyd-plot", pro: true, iat: 1 }), pub)), "wrong app (plot licence)");
ok(!(await verifyToken(await mk({ app: "numera", kind: "owner", orderId: "T" }), pub)), "wrong kind");
for (const t of ["", "abc", "a.b.c", "....", good.split(".")[0]]) ok(!(await verifyToken(t, pub)), "malformed token rejected: " + JSON.stringify(t.slice(0, 12)));
ok(validAmount("0.99") === null && validAmount("0") === null && validAmount("") === null && validAmount("abc") === null && validAmount("-5") === null, "amounts below 1 or not numbers are rejected");
ok(validAmount("1") === 1 && validAmount("1.00") === 1 && validAmount("$3") === 3 && validAmount("1250.50") === 1250.5 && validAmount("1000000") === 1000000, "1.00 accepted, no upper limit in the UI");

const wp = join(root, "../../Æramyd Plot/Aeramyd-Plot-v1.2.0/worker/worker.js");
if (!existsSync(wp)) console.log("skip Worker tests: " + wp + " not found");
else {
  const W = (await import(pathToFileURL(wp).href)).default;
  const kv = new Map(); const KV = { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } };
  const env = { LICENSES: KV, PAYPAL_CLIENT_ID: "id", PAYPAL_SECRET: "sec", LICENSE_PRIVATE_JWK: JSON.stringify(priv), OWNER_KEY: "own", PAYPAL_API: "https://pp.test" };
  let orders = {}, calls = [], capCount = 0;
  globalThis.fetch = async (url, init) => { const u = String(url), m = init?.method || "GET"; calls.push(m + " " + u.replace("https://pp.test", ""));
    const R = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
    if (u.endsWith("/v1/oauth2/token")) return R({ access_token: "t" });
    if (u.endsWith("/v2/checkout/orders") && m === "POST") { const b = JSON.parse(init.body), id = "ORD" + (Object.keys(orders).length + 10000000); orders[id] = { b, paid: false }; return R({ id }); }
    const cm = u.match(/orders\/(ORD\d+)\/capture$/); const om = u.match(/orders\/(ORD\d+)$/);
    const view = (id) => { const o = orders[id], pu = o.b.purchase_units[0]; return { status: "COMPLETED", payer: { email_address: o.email || "Buyer@Example.com" }, purchase_units: [{ reference_id: o.ref || pu.reference_id, payments: { captures: [{ id: "CAP" + id.slice(3), status: o.capStatus || "COMPLETED", amount: o.amt || pu.amount }] } }] }; };
    if (cm) { capCount++; if (orders[cm[1]].paid) return R({ message: "ORDER_ALREADY_CAPTURED" }, 422); orders[cm[1]].paid = true; return R(view(cm[1])); }
    if (om) return R(view(om[1]));
    const km = u.match(/payments\/captures\/CAP(\d+)$/); if (km) { const o = orders["ORD" + km[1]]; return R({ status: o.capStatus || "COMPLETED", amount: o.amt || o.b.purchase_units[0].amount }); }
    return R({ message: "unexpected " + u }, 500); };
  const call = (path, body, origin = "https://aeramyd-numera.pages.dev", ip = "1.1.1.1") => W.fetch(new Request("https://w.test" + path, { method: "POST", headers: { Origin: origin, "CF-Connecting-IP": ip }, body: JSON.stringify({ app: "numera", ...body }) }), env).then(async (r) => [r.status, await r.json(), r]);
  for (const [a, good1] of [[0.99, false], [0, false], ["5", false], [NaN, false], [-1, false], [1, true], [1.005, true], [3, true], [250000.5, false], [20000, true]]) { const [s] = await call("/api/order", { amount: a }); ok((s === 200) === good1, `order amount ${a} -> ${s}`); }
  orders = {}; const [, o1] = await call("/api/order", { amount: 12.5 }); ok(orders[o1.id].b.purchase_units[0].amount.value === "12.50" && orders[o1.id].b.purchase_units[0].amount.currency_code === "USD", "order is USD with 2 decimals");
  const [s1, c1] = await call("/api/capture", { orderID: o1.id }); const [s2, c2] = await call("/api/capture", { orderID: o1.id });
  ok(s1 === 200 && s2 === 200 && c1.license === c2.license && capCount === 1, "capture is idempotent (same token, PayPal captured once)");
  ok(await verifyToken(c1.license, pub), "capture token verifies in the app code"); const pl = JSON.parse(Buffer.from(c1.license.split(".")[0], "base64url")); ok(Object.keys(pl).sort().join() === "app,iat,kind,orderId" && pl.orderId === "CAP" + o1.id.slice(3), "token has only app, kind, orderId, iat (no amount, no email)");
  ok(!JSON.stringify(c1).includes("Example"), "no email in response");
  const [, o2] = await call("/api/order", { amount: 5 }); orders[o2.id].amt = { currency_code: "USD", value: "0.50" }; ok((await call("/api/capture", { orderID: o2.id }))[0] === 400, "capture of 0.50 refused");
  const [, o3] = await call("/api/order", { amount: 5 }); orders[o3.id].amt = { currency_code: "EUR", value: "5.00" }; ok((await call("/api/capture", { orderID: o3.id }))[0] === 400, "capture in EUR refused");
  const [, o4] = await call("/api/order", { amount: 5 }); orders[o4.id].capStatus = "PENDING"; ok((await call("/api/capture", { orderID: o4.id }))[0] === 400, "capture not COMPLETED refused");
  const [, o5] = await call("/api/order", { amount: 5 }); orders[o5.id].ref = "aeramyd-plot"; ok((await call("/api/capture", { orderID: o5.id }))[0] === 400, "order for another app refused");
  const txid = pl.orderId, bad = [];
  const [r1, t1] = await call("/api/restore", { email: " buyer@example.com ", txid: txid.toLowerCase() }, undefined, "2.2.2.2"); ok(r1 === 200 && await verifyToken(t1.license, pub), "restore with matching email works");
  const wrong = [await call("/api/restore", { email: "x@y.com", txid }, undefined, "3.3.3.3"), await call("/api/restore", { email: "buyer@example.com", txid: "CAP99999999" }, undefined, "3.3.3.3"), await call("/api/restore", { email: "", txid: "" }, undefined, "3.3.3.3")];
  ok(wrong.every(([s, b]) => s === 400 && b.error === wrong[0][1].error), "restore: wrong email, unknown id, empty all give the same generic error");
  orders[o1.id].capStatus = "REFUNDED"; ok((await call("/api/restore", { email: "buyer@example.com", txid }, undefined, "4.4.4.4"))[0] === 400, "restore refused after a refund");
  let last; for (let i = 0; i < 10; i++) last = await call("/api/restore", { email: "n@n.com", txid }, undefined, "9.9.9.9"); ok(last[0] === 400 && last[1].error === wrong[0][1].error, "restore rate limit gives the same error");
  ok((await call("/api/order", { amount: 5 }, "https://evil.example"))[0] === 403 && (await call("/api/order", { amount: 5 }, "http://localhost:8080"))[0] === 403, "other origins and localhost refused by default");
  env.ALLOW_LOCALHOST = "1"; ok((await call("/api/order", { amount: 5 }, "http://localhost:8080"))[0] === 200 && (await call("/api/order", { amount: 5 }, "http://localhostx:80"))[0] === 403, "localhost only when ALLOW_LOCALHOST=1"); delete env.ALLOW_LOCALHOST;
  const oldSketch = await W.fetch(new Request("https://w.test/api/owner", { method: "POST", headers: { Origin: "https://aeramyd-plot.pages.dev" }, body: JSON.stringify({ app: "aeramyd-plot", key: "own" }) }), env); const ol = (await oldSketch.json()).license; ok(oldSketch.status === 200 && JSON.parse(Buffer.from(ol.split(".")[0], "base64url")).pro === true, "Plot licence format unchanged (pro:true)");
  // ---- Sketch, Plot and Notes: same behaviour as the live Worker, and purchases made on the live code still restore
  const lp = join(root, "../../Æramyd Plot/Aeramyd-Plot-v1.2.0/worker/worker-LIVE-backup.js");
  if (!existsSync(lp)) console.log("skip live-compat tests: " + lp + " not found");
  else {
    const L = (await import(pathToFileURL(lp).href)).default;
    const rec = (Wk, app, path, body, origin, ip = "5.5.5.5") => Wk.fetch(new Request("https://w.test" + path, { method: "POST", headers: { Origin: origin, "CF-Connecting-IP": ip }, body: JSON.stringify({ app, ...body }) }), env).then(async (r) => [r.status, await r.json(), r]);
    const pl2 = (t) => JSON.parse(Buffer.from(t.split(".")[0], "base64url"));
    const APPS = [["aeramyd-sketch", "https://aeramyd-sketch.pages.dev", "", "PRICE"], ["aeramyd-plot", "https://aeramyd-plot.pages.dev", "plot:", "PRICE_PLOT"], ["aeramyd-notes", "https://aeramyd-notes.pages.dev", "notes:", "PRICE_NOTES"]];
    for (const [app, origin, P] of APPS) {
      const email = app.slice(8) + "-buyer@example.com";
      // 1. a purchase made by the LIVE code (its own KV key format) restores with the NEW code
      const [, lo] = await rec(L, app, "/api/order", {}, origin); orders[lo.id].email = email;
      const [lcs, lc] = await rec(L, app, "/api/capture", { orderID: lo.id }, origin); ok(lcs === 200 && orders[lo.id].b.purchase_units[0].amount.value === "1.99", `${app}: live code order is 1.99 and captures`);
      const ltx = pl2(lc.license).tx; ok([...kv.keys()].some((k) => k.startsWith(P + "tx:" + ltx + ":")) && kv.has(P + "order:" + lo.id), `${app}: live code wrote KV keys ${P}order:… and ${P}tx:…`);
      const [rs, rl] = await rec(W, app, "/api/restore", { email: " " + email.toUpperCase() + " ", txid: ltx.toLowerCase() }, origin); ok(rs === 200 && rl.license === lc.license, `${app}: purchase made on the live code restores on the new code (same licence)`);
      ok((await rec(W, app, "/api/capture", { orderID: lo.id }, origin))[1].license === lc.license, `${app}: new code returns the live code's stored licence for the same order`);
      // 2. new code: order, capture, restore, same licence format as live
      const [, no] = await rec(W, app, "/api/order", {}, origin); orders[no.id].email = email; const [ns, nc] = await rec(W, app, "/api/capture", { orderID: no.id }, origin);
      ok(ns === 200 && await verifyToken(nc.license, pub) === false, `${app}: new code capture ok; the app-side Numera check rejects it (not a supporter token)`);
      const a = pl2(nc.license), b = pl2(lc.license); ok(a.app === app && a.pro === true && Object.keys(a).sort().join() === Object.keys(b).sort().join(), `${app}: licence is { ${Object.keys(a).sort()} }, same fields as live, pro:true`);
      ok((await rec(W, app, "/api/restore", { email, txid: a.tx }, origin, "6.6.6.6"))[0] === 200 && (await rec(W, app, "/api/restore", { email: "no@one.com", txid: a.tx }, origin, "6.6.6.6"))[0] === 400, `${app}: new code restore works, wrong email fails`);
      // 3. price, owner, origin
      const [, po] = await rec(W, app, "/api/order", {}, origin); orders[po.id].amt = { currency_code: "USD", value: "0.50" }; ok((await rec(W, app, "/api/capture", { orderID: po.id }, origin))[0] === 400, `${app}: 0.50 paid is refused`);
      const [os, ol] = await rec(W, app, "/api/owner", { key: "own" }, origin); const op = pl2(ol.license || "."); ok(os === 200 && op.app === app && op.pro === true && op.owner === true, `${app}: owner licence unchanged (pro:true, owner:true)`); ok((await rec(W, app, "/api/owner", { key: "bad" }, origin))[0] === 403, `${app}: wrong owner key refused`);
      const ev = await rec(W, app, "/api/order", {}, "https://evil.example"); ok(ev[2].headers.get("Access-Control-Allow-Origin") !== "https://evil.example", `${app}: a foreign origin gets no CORS permission (browser blocks it)`);
      ok((await rec(W, app, "/api/order", {}, origin))[2].headers.get("Access-Control-Allow-Origin") === origin, `${app}: own origin is allowed`);
      ok((await rec(W, app, "/api/order", {}, origin))[0] === (await rec(L, app, "/api/order", {}, origin))[0], `${app}: same status as live for order`);
    }
    ok((await rec(W, "numera", "/api/order", { amount: 5 }, "https://aeramyd-notes.pages.dev"))[0] === 403, "another app's origin cannot call the Numera routes");
    ok((await rec(W, "aeramyd-notes", "/api/redeem", { code: "x" }, "https://aeramyd-notes.pages.dev"))[0] === 400, "redeem is refused for Notes (Plot only), as live");
    env.PRICE_NOTES = "2.49"; const [, pn] = await rec(W, "aeramyd-notes", "/api/order", {}, "https://aeramyd-notes.pages.dev"); ok(orders[pn.id].b.purchase_units[0].amount.value === "2.49", "PRICE_NOTES variable sets the Notes price"); delete env.PRICE_NOTES;
  }
}
console.log(fail ? fail + " FAILED" : "all support tests passed"); process.exit(fail ? 1 : 0);
