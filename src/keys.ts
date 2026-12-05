// Keyboard shortcuts: one table drives the key handler, the menus and the Keyboard shortcuts dialog.
export const isApple = /Mac|iPhone|iPad/.test(navigator.platform) && !/Windows/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** scope: global = works anywhere outside dialogs, grid = grid focused and not editing, edit = while editing a cell, info = listed only (handled by the grid itself). */
export interface Sc { id: string; group: string; label: string; keys: string[]; scope: "global" | "grid" | "edit" | "info"; note?: string }

const S = (id: string, group: string, label: string, keys: string[], scope: Sc["scope"] = "grid", note?: string): Sc => ({ id, group, label, keys, scope, note });
const RES = "Browsers keep this in a normal tab; it works in the installed app. Use the second shortcut or the menu in a tab.";

export const SHORTCUTS: Sc[] = [
  S("nav-arrows", "Navigate", "Move one cell", ["ArrowUp / Down / Left / Right"], "info"),
  S("nav-edge", "Navigate", "Jump to the edge of the data", ["Mod+ArrowUp / Down / Left / Right"], "info"),
  S("nav-home", "Navigate", "Start of the row", ["Home"], "info"),
  S("nav-top", "Navigate", "First cell, A1", ["Mod+Home"], "info"),
  S("nav-end", "Navigate", "Last used cell", ["Mod+End"], "info"),
  S("nav-page", "Navigate", "Page up, page down", ["PageUp", "PageDown"], "info"),
  S("nav-tab", "Navigate", "Next, previous cell in the row", ["Tab", "Shift+Tab"], "info"),
  S("nav-enter", "Navigate", "Edit the cell. After editing, Enter moves down and Shift+Enter up", ["Enter", "Shift+Enter"], "info"),
  S("goto", "Navigate", "Go to cell", ["Mod+G", "F5"], "global"),

  S("sel-extend", "Select", "Extend the selection", ["Shift+ArrowUp / Down / Left / Right"], "info"),
  S("sel-edge", "Select", "Extend to the edge of the data", ["Mod+Shift+ArrowUp / Down / Left / Right"], "info"),
  S("sel-all", "Select", "Select all", ["Mod+A"], "info"),
  S("sel-col", "Select", "Select the column", ["Ctrl+Space"]),
  S("sel-row", "Select", "Select the row", ["Shift+Space"]),

  S("edit", "Edit", "Edit the active cell", ["F2", "Enter"], "info"),
  S("edit-cancel", "Edit", "Cancel editing", ["Escape"], "info"),
  S("edit-nl", "Edit", "New line inside a cell", ["Alt+Enter"], "info"),
  S("edit-clear", "Edit", "Clear the selected cells", ["Delete", "Backspace"], "info"),
  S("fill-down", "Edit", "Fill down", ["Mod+D"]),
  S("fill-right", "Edit", "Fill right", ["Mod+R"]),
  S("fill-sel", "Edit", "Enter the text into every selected cell", ["Mod+Enter"], "info"),
  S("today", "Edit", "Insert today's date", ["Mod+;"], "edit"),
  S("now", "Edit", "Insert the current time", ["Mod+Shift+;"], "edit"),

  S("copy", "Clipboard and history", "Copy", ["Mod+C"]), S("cut", "Clipboard and history", "Cut", ["Mod+X"]), S("paste", "Clipboard and history", "Paste", ["Mod+V"]),
  S("paste-special", "Clipboard and history", "Paste special", ["Mod+Alt+V"]),
  S("undo", "Clipboard and history", "Undo", ["Mod+Z"], "global"), S("redo", "Clipboard and history", "Redo", ["Mod+Y", "Mod+Shift+Z"], "global"),

  S("bold", "Format", "Bold", ["Mod+B"]), S("italic", "Format", "Italic", ["Mod+I"]), S("underline", "Format", "Underline", ["Mod+U"]),
  S("strike", "Format", "Strikethrough", ["Mod+5"]),
  S("fmt-general", "Format", "General format", ["Mod+Shift+`"]), S("fmt-number", "Format", "Number format", ["Mod+Shift+1"]), S("fmt-time", "Format", "Time format", ["Mod+Shift+2"]), S("fmt-date", "Format", "Date format", ["Mod+Shift+3"]),
  S("fmt-currency", "Format", "Currency format", ["Mod+Shift+4"]), S("fmt-percent", "Format", "Percent format", ["Mod+Shift+5"]), S("fmt-sci", "Format", "Scientific format", ["Mod+Shift+6"]),
  S("props", "Format", "Format cells (Properties sidebar)", ["Mod+1"], "global"),

  S("f4", "Formulas", "Cycle absolute and relative references while editing", ["F4"], "info"),
  S("autosum", "Formulas", "AutoSum", ["Alt+=", "Mod+Shift+T"]),
  S("show-formulas", "Formulas", "Show formulas instead of values", ["Mod+`"]),
  S("point", "Formulas", "Pick cells while typing a formula", ["Click or drag a cell", "Arrow keys"], "info"),

  S("ins", "Rows and columns", "Insert row or column", ["Mod++"]), S("del", "Rows and columns", "Delete row or column", ["Mod+-"]),
  S("hide-row", "Rows and columns", "Hide the row", ["Mod+9"]), S("hide-col", "Rows and columns", "Hide the column", ["Mod+0"]),
  S("show-row", "Rows and columns", "Show hidden rows in the selection", ["Mod+Shift+9"]), S("show-col", "Rows and columns", "Show hidden columns in the selection", ["Mod+Shift+0"]),

  S("save", "File and find", "Save", ["Mod+S"], "global"), S("open", "File and find", "Open", ["Mod+O"], "global"),
  S("new", "File and find", "New", ["Mod+N", "Mod+Alt+N"], "global", RES), S("print", "File and find", "Print", ["Mod+P"], "global"),
  S("find", "File and find", "Find", ["Mod+F"], "global"), S("replace", "File and find", "Find and replace", ["Mod+H"], "global", "On Mac the system keeps Cmd+H; use Edit, Find and replace."),

  S("sheet-next", "Sheets", "Next sheet", ["Mod+PageDown", "Alt+PageDown"], "global", RES), S("sheet-prev", "Sheets", "Previous sheet", ["Mod+PageUp", "Alt+PageUp"], "global", RES),
  S("sheet-new", "Sheets", "New sheet", ["Shift+F11"], "global"),

  S("link", "More", "Insert or edit a hyperlink", ["Mod+K"], "global"), S("filter", "Data", "Turn the filter on or off", ["Mod+Shift+L"]),
  S("palette", "More", "Search commands", ["Mod+Shift+P"], "global"),
  S("shortcuts", "More", "Keyboard shortcuts", ["Mod+/"], "global"),
];

const KEYMAP: Record<string, (e: KeyboardEvent) => boolean> = {
  ";": (e) => e.code === "Semicolon", "=": (e) => e.code === "Equal" || e.key === "=", "-": (e) => e.code === "Minus" || e.key === "-" || e.code === "NumpadSubtract",
  "+": (e) => e.key === "+" || e.code === "NumpadAdd" || (e.code === "Equal" && e.shiftKey), "`": (e) => e.code === "Backquote", "/": (e) => e.code === "Slash" || e.key === "/",
  Space: (e) => e.key === " " || e.code === "Space",
};

/** Does the keyboard event match a combo such as "Mod+Shift+;"? Mod is Cmd on Mac and iPad, Ctrl elsewhere (either is accepted). */
export function matches(e: KeyboardEvent, combo: string): boolean {
  const parts = combo.split("+"); let key = parts.pop()!; if (key === "" && parts.length) { key = "+"; parts.pop(); } // "Mod++"
  if (combo.endsWith("++")) key = "+";
  const want = new Set(parts); const mod = want.has("Mod"), ctrl = want.has("Ctrl");
  const hasMod = e.metaKey || e.ctrlKey;
  if (mod && !hasMod) return false; if (ctrl && !e.ctrlKey) return false;
  if (!mod && !ctrl && hasMod) return false;
  if (want.has("Alt") !== e.altKey) return false;
  if (key !== "+" && want.has("Shift") !== e.shiftKey) return false;
  if (key === "+" && !e.shiftKey && !(e.code === "NumpadAdd")) return false;
  if (KEYMAP[key]) return KEYMAP[key](e);
  if (/^[0-9]$/.test(key)) return e.code === "Digit" + key || e.code === "Numpad" + key;
  if (key.length === 1) return e.key.toLowerCase() === key.toLowerCase();
  return e.key === key;
}

/** Display text for a combo on this platform. */
export function fmt(combo: string): string { return combo.replace(/Mod\+?/, isApple ? "Cmd+" : "Ctrl+").replace("Alt+", isApple ? "Option+" : "Alt+").replace(/\+\+$/, "++").replace("Arrow", "").replace("Escape", "Esc").replace("Backspace", "Backspace"); }
export const keyOf = (id: string): string | undefined => { const s = SHORTCUTS.find((x) => x.id === id); return s ? fmt(s.keys[0].split(" / ")[0]).replace(/\+(Up|Down|Left|Right)$/, "+$1") : undefined; };
export const byId = (id: string) => SHORTCUTS.find((x) => x.id === id)!;
