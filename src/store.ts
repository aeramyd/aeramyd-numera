// Autosave (IndexedDB) and file I/O: save in place where the browser allows it, share sheet on iPad, download otherwise.
const DB = "aeramyd-numera", STORE = "kv";
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => q.result.createObjectStore(STORE);
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
}
export async function kvGet<T = any>(key: string): Promise<T | undefined> {
  try { const db = await open(); return await new Promise((res, rej) => { const r = db.transaction(STORE).objectStore(STORE).get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); } catch { return undefined; }
}
export async function kvSet(key: string, val: any): Promise<boolean> {
  try { const db = await open(); await new Promise<void>((res, rej) => { const t = db.transaction(STORE, "readwrite"); t.objectStore(STORE).put(val, key); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); return true; } catch { return false; }
}

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const w: any = window;
export const canSaveInPlace = typeof w.showSaveFilePicker === "function";
export const canOpenPicker = typeof w.showOpenFilePicker === "function";

export type FileHandle = any;
export async function pickOpen(): Promise<{ file: File; handle: FileHandle | null } | null> {
  if (canOpenPicker) {
    try {
      const [h] = await w.showOpenFilePicker({ types: [{ description: "Spreadsheet", accept: { [XLSX_MIME]: [".xlsx"], "text/csv": [".csv"] } }] });
      return { file: await h.getFile(), handle: h };
    } catch (e: any) { if (e?.name === "AbortError") return null; }
  }
  return new Promise((res) => {
    const i = document.createElement("input"); i.type = "file"; i.accept = ".xlsx,.csv,text/csv," + XLSX_MIME; i.style.display = "none";
    i.onchange = () => { const f = i.files?.[0]; i.remove(); res(f ? { file: f, handle: null } : null); };
    i.addEventListener("cancel", () => { i.remove(); res(null); });
    document.body.appendChild(i); i.click();
  });
}

/** Write to an existing handle. Returns false if permission was refused. */
export async function writeHandle(handle: FileHandle, bytes: Uint8Array): Promise<boolean> {
  try {
    if ((await handle.queryPermission?.({ mode: "readwrite" })) !== "granted" && (await handle.requestPermission?.({ mode: "readwrite" })) !== "granted") return false;
    const ws = await handle.createWritable(); await ws.write(bytes); await ws.close(); return true;
  } catch { return false; }
}
export type SaveResult = { how: "handle" | "picker" | "share" | "download" | "cancel"; handle?: FileHandle; name?: string };

export async function saveBytes(bytes: Uint8Array, name: string, mime: string, handle: FileHandle | null, forceAs: boolean): Promise<SaveResult> {
  const ext = name.toLowerCase().endsWith(".csv") ? ".csv" : ".xlsx";
  if (canSaveInPlace) {
    if (handle && !forceAs && (await writeHandle(handle, bytes))) return { how: "handle", handle, name: handle.name };
    try {
      const h = await w.showSaveFilePicker({ suggestedName: name, types: [{ description: ext === ".csv" ? "CSV" : "Excel workbook", accept: { [mime]: [ext] } }] });
      if (await writeHandle(h, bytes)) return { how: "picker", handle: h, name: h.name };
      return { how: "cancel" };
    } catch (e: any) { if (e?.name === "AbortError") return { how: "cancel" }; }
  }
  const file = new File([bytes as BlobPart], name, { type: mime });
  const touch = navigator.maxTouchPoints > 1 && /iPad|iPhone|Macintosh|Android/.test(navigator.userAgent);
  if (touch && (navigator as any).canShare?.({ files: [file] })) {
    try { await (navigator as any).share({ files: [file] }); return { how: "share", name }; } catch (e: any) { if (e?.name === "AbortError") return { how: "cancel" }; }
  }
  const url = URL.createObjectURL(file); const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return { how: "download", name };
}

// ---- CSV
export function parseCSV(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cur = "", q = false;
  const delim = (text.split("\n", 1)[0].match(/;/g)?.length ?? 0) > (text.split("\n", 1)[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
export function toCSV(rows: string[][]): string { return rows.map((r) => r.map((v) => (/[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v)).join(",")).join("\r\n"); }
