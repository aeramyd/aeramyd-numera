// Build Æramyd Numera into ./site (the folder Cloudflare Pages serves).
// Usage: npm install -D typescript   (once)
//        node tools/build.mjs
import { execSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const site = join(root, "site");
const version = (readFileSync(join(root, "src/config.ts"), "utf8").match(/APP_VERSION = "([^"]+)"/) || [])[1] || "dev";

rmSync(join(root, "build"), { recursive: true, force: true });
execSync("tsc -p tsconfig.json", { cwd: root, stdio: "inherit" });

rmSync(site, { recursive: true, force: true });
cpSync(join(root, "public"), site, { recursive: true });
cpSync(join(root, "build/js"), join(site, "js"), { recursive: true });

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const shell = ["./", ...walk(site)
  .map((f) => relative(site, f))
  .filter((f) => !f.startsWith("_") && f !== "sw.js" && f !== "config.js" && !f.endsWith(".map"))
  .sort()];

for (const f of ["index.html", "sw.js"]) {
  const p = join(site, f);
  let s = readFileSync(p, "utf8").replaceAll("__VERSION__", version);
  if (f === "sw.js") s = s.replace("__SHELL__", JSON.stringify(shell, null, 2));
  writeFileSync(p, s);
}
if (existsSync(join(root, "build"))) rmSync(join(root, "build"), { recursive: true, force: true });
console.log(`Built Æramyd Numera ${version} → site/ (${shell.length} files cached for offline)`);
