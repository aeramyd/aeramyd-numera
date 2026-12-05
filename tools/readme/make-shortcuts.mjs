// Prints the README shortcut tables from the app's own list (src/keys.ts, via the built site/js/keys.js).
// Usage: node tools/readme/make-shortcuts.mjs            (prints Markdown)
//        node tools/readme/make-shortcuts.mjs --write    (replaces the block between the shortcuts markers in README.md)
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
globalThis.navigator ??= {}; Object.defineProperty(globalThis, "navigator", { value: { platform: "Win32", userAgent: "Windows", maxTouchPoints: 0 }, configurable: true });
const { SHORTCUTS } = await import(path.join(dir, "site/js/keys.js"));
const show = (combo, mac) => combo.replace(/Mod\+?/, mac ? "Cmd+" : "Ctrl+").replace(mac ? /Alt\+/ : /^$/, "Option+").replace(/Arrow(?=Up|Down|Left|Right)/g, "").replace("Escape", "Esc");
// Inline code that holds a backtick needs a longer fence, so the key is not cut in two.
const code = (t) => (t.includes("`") ? "`` " + t + " ``" : "`" + t + "`");
const cell = (keys, mac) => keys.map((k) => code(show(k, mac))).join(", ");
let md = "", last = "", open = false;
for (const s of SHORTCUTS) {
  if (s.group !== last) { if (open) md += "\n"; md += `**${s.group}**\n\n| Action | Mac and iPad | Windows |\n|---|---|---|\n`; last = s.group; open = true; }
  md += `| ${s.label.replace(/\|/g, "/")} | ${cell(s.keys, true)} | ${cell(s.keys, false)} |\n`;
}
const notes = SHORTCUTS.filter((s) => s.note).map((s) => `- **${s.label}:** ${s.note}`);
md += "\n" + [...new Set(notes)].join("\n") + "\n";
if (process.argv.includes("--write")) {
  const f = path.join(dir, "README.md"), t = fs.readFileSync(f, "utf8");
  const a = "<!-- shortcuts:start -->", b = "<!-- shortcuts:end -->";
  fs.writeFileSync(f, t.slice(0, t.indexOf(a) + a.length) + "\n\n" + md + "\n" + t.slice(t.indexOf(b)));
  console.log("README.md updated");
} else console.log(md);
