# Third-party code

Each library ships as one vendored file in `public/vendor/` (copies and licence texts also in the studio `shared/vendor/`). Nothing is fetched at runtime.

| Library | Version | Licence | File |
|---|---|---|---|
| HyperFormula (Handsoncode) | 3.5.0 | GPL-3.0-only, used with `licenseKey: "gpl-v3"` | `vendor/hyperformula.min.js` |
| ExcelJS | 4.4.0 | MIT | `vendor/exceljs.min.js` |
| Inter (variable, latin and latin-ext) | via @fontsource-variable/inter | SIL OFL 1.1 (`fonts/Inter-OFL.txt`) | `fonts/*.woff2` |

HyperFormula 4.0.0 (2 December 2026) changed to a proprietary licence. Do not upgrade past 3.5.0 without a commercial licence.
Licence texts: `shared/vendor/hyperformula-3.5.0.LICENSE.txt`, `shared/vendor/exceljs-4.4.0.LICENSE.txt`.
