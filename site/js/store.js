const DB = "aeramyd-numera", STORE = "kv";
function open() {
    return new Promise((res, rej) => {
        const q = indexedDB.open(DB, 1);
        q.onupgradeneeded = () => q.result.createObjectStore(STORE);
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error);
    });
}
export async function kvGet(key) {
    try {
        const db = await open();
        return await new Promise((res, rej) => { const r = db.transaction(STORE).objectStore(STORE).get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    }
    catch {
        return undefined;
    }
}
export async function kvSet(key, val) {
    try {
        const db = await open();
        await new Promise((res, rej) => { const t = db.transaction(STORE, "readwrite"); t.objectStore(STORE).put(val, key); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
        return true;
    }
    catch {
        return false;
    }
}
export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const w = window;
export const canSaveInPlace = typeof w.showSaveFilePicker === "function";
export const canOpenPicker = typeof w.showOpenFilePicker === "function";
export async function pickOpen() {
    if (canOpenPicker) {
        try {
            const [h] = await w.showOpenFilePicker({ types: [{ description: "Spreadsheet", accept: { [XLSX_MIME]: [".xlsx"], "text/csv": [".csv"] } }] });
            return { file: await h.getFile(), handle: h };
        }
        catch (e) {
            if (e?.name === "AbortError")
                return null;
        }
    }
    return new Promise((res) => {
        const i = document.createElement("input");
        i.type = "file";
        i.accept = ".xlsx,.csv,text/csv," + XLSX_MIME;
        i.style.display = "none";
        i.onchange = () => { const f = i.files?.[0]; i.remove(); res(f ? { file: f, handle: null } : null); };
        i.addEventListener("cancel", () => { i.remove(); res(null); });
        document.body.appendChild(i);
        i.click();
    });
}
export async function writeHandle(handle, bytes) {
    try {
        if ((await handle.queryPermission?.({ mode: "readwrite" })) !== "granted" && (await handle.requestPermission?.({ mode: "readwrite" })) !== "granted")
            return false;
        const ws = await handle.createWritable();
        await ws.write(bytes);
        await ws.close();
        return true;
    }
    catch {
        return false;
    }
}
export async function saveBytes(bytes, name, mime, handle, forceAs) {
    const ext = name.toLowerCase().endsWith(".csv") ? ".csv" : ".xlsx";
    if (canSaveInPlace) {
        if (handle && !forceAs && (await writeHandle(handle, bytes)))
            return { how: "handle", handle, name: handle.name };
        try {
            const h = await w.showSaveFilePicker({ suggestedName: name, types: [{ description: ext === ".csv" ? "CSV" : "Excel workbook", accept: { [mime]: [ext] } }] });
            if (await writeHandle(h, bytes))
                return { how: "picker", handle: h, name: h.name };
            return { how: "cancel" };
        }
        catch (e) {
            if (e?.name === "AbortError")
                return { how: "cancel" };
        }
    }
    const file = new File([bytes], name, { type: mime });
    const touch = navigator.maxTouchPoints > 1 && /iPad|iPhone|Macintosh|Android/.test(navigator.userAgent);
    if (touch && navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file] });
            return { how: "share", name };
        }
        catch (e) {
            if (e?.name === "AbortError")
                return { how: "cancel" };
        }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return { how: "download", name };
}
export function parseCSV(text) {
    const rows = [];
    let row = [], cur = "", q = false;
    const delim = (text.split("\n", 1)[0].match(/;/g)?.length ?? 0) > (text.split("\n", 1)[0].match(/,/g)?.length ?? 0) ? ";" : ",";
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
            if (c === '"') {
                if (text[i + 1] === '"') {
                    cur += '"';
                    i++;
                }
                else
                    q = false;
            }
            else
                cur += c;
        }
        else if (c === '"')
            q = true;
        else if (c === delim) {
            row.push(cur);
            cur = "";
        }
        else if (c === "\n" || c === "\r") {
            if (c === "\r" && text[i + 1] === "\n")
                i++;
            row.push(cur);
            rows.push(row);
            row = [];
            cur = "";
        }
        else
            cur += c;
    }
    if (cur !== "" || row.length) {
        row.push(cur);
        rows.push(row);
    }
    return rows;
}
export function toCSV(rows) { return rows.map((r) => r.map((v) => (/[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v)).join(",")).join("\r\n"); }
