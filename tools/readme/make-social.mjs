// Renders the GitHub social preview (1280x640) from the lockup. Usage: PW_DIR=<folder with playwright-core> node tools/readme/make-social.mjs
import { createRequire } from "node:module"; import { writeFileSync } from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const { chromium } = createRequire((process.env.PW_DIR || process.cwd()) + "/")("playwright-core");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), U = (p) => pathToFileURL(path.join(root, p)).href;
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 640 } });
const tmp = path.join(os.tmpdir(), "numera-social.html"); writeFileSync(tmp, `<style>@font-face{font-family:Inter;src:url("${U("public/fonts/inter-latin-wght-normal.woff2")}");font-weight:100 900}
body{margin:0;width:1280px;height:640px;background:#0B1020;font-family:Inter,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:0 96px;box-sizing:border-box}
img{width:560px;height:auto}h1{color:#F5F6FA;font-size:46px;font-weight:600;letter-spacing:-.02em;line-height:1.15;margin:48px 0 18px;max-width:1100px}p{color:#9AA0B4;font-size:28px;margin:0;max-width:1000px}.bar{position:absolute;left:96px;bottom:64px;width:96px;height:6px;background:#5546FF;border-radius:3px}</style>
<img src="${U("docs/readme/aeramyd-numera-lockup-horizontal-for-dark-backgrounds.svg")}"><h1>A free spreadsheet that opens and saves .xlsx.</h1><p>Every feature on every device. An app by Æramyd.</p><div class="bar"></div>`); await p.goto(pathToFileURL(tmp).href);
await p.waitForTimeout(600); await p.screenshot({ path: path.join(root, "docs/readme/social-preview.png") }); await b.close();
