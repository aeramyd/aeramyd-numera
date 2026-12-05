# Third-party code

Each library ships as one vendored file in `public/vendor/` (licence texts are in `licenses/`). Nothing is fetched at runtime.

| Library | Version | Licence | File |
|---|---|---|---|
| HyperFormula (Handsoncode) | 3.5.0 | GPL-3.0-only, used with `licenseKey: "gpl-v3"` | `vendor/hyperformula.min.js` |
| ExcelJS | 4.4.0 | MIT | `vendor/exceljs.min.js` |
| fflate (zip, for charts in .xlsx) | 0.8.2 | MIT | `vendor/fflate.min.js` |
| Inter (variable, latin and latin-ext) | via @fontsource-variable/inter | SIL OFL 1.1 (`fonts/Inter-OFL.txt`) | `fonts/*.woff2` |

HyperFormula 4.0.0 (2 December 2026) changed to a proprietary licence. Do not upgrade past 3.5.0 without a commercial licence.
Licence texts: `licenses/hyperformula-3.5.0.LICENSE.txt`, `licenses/exceljs-4.4.0.LICENSE.txt`, `licenses/fflate-0.8.2.LICENSE.txt`.

Charts are drawn by Numera's own canvas renderer (`src/charts.ts`); no chart library is used.
