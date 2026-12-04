# Æramyd Numera

A free spreadsheet that opens and saves `.xlsx`. Works offline, installs as an app, no accounts, no ads. An app by Æramyd.

Same layout and full feature set on iPad, iPhone, Android, macOS and Windows.

## Features
- Native `.xlsx`: styles, number formats, merges, formulas, freeze panes, column and row sizes round trip. CSV import and export.
- About 400 formulas (HyperFormula) with an Insert function dialog.
- Canvas grid: virtual scrolling, frozen panes, merged cells, fill handle, copy and paste, undo and redo, find and replace.
- Light (Porcelain) and dark (Midnight) themes, following the device by default.
- Autosave on the device. Save in place on Chrome, Edge and desktop; share sheet ("Save a copy to Files") on iPad; download as the fallback.

## Build
```
npm install
npm run build     # compiles src/ and copies public/ to site/ (the folder Cloudflare Pages serves)
npm test          # builds first, then runs the xlsx round-trip test in Node
npm run serve     # http://localhost:8080
```
Edit `public/` and `src/`, never `site/`. To ship a change to installed copies, bump `APP_VERSION` in `src/config.ts` and rebuild: the build stamps it into `sw.js` and `index.html`.

## Source map
`main.ts` app shell, menus, toolbar, files | `grid.ts` canvas grid and editor | `model.ts` workbook, styles, sort, rows and columns | `numfmt.ts` number formats | `xlsx.ts` .xlsx read and write | `store.ts` autosave, file access, CSV | `functions.ts` function help | `ui.ts` menus and dialogs | `icons.ts` line icons

## Licence
GPL-3.0-only (see `LICENSE`). The Æramyd name and logo are not licensed for reuse. Third-party code is listed in `THIRD-PARTY.md`.
