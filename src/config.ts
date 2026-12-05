// Æramyd Numera: public constants. Free for everyone: no Pro, nothing is locked. Supporting it is optional (see support.ts).
export const APP_VERSION = "1.3.0";
export const GITHUB_URL = "https://github.com/aeramyd";
export const ABOUT_TAGLINE = "is this tool useful for you? grab me a coffee :)";
export const MAX_ROWS = 10000;
export const MAX_COLS = 200;
/** Token app id checked inside every supporter token. */
export const SUPPORT_APP = "numera";
/** Public half of the shared Æramyd signing key (same as Sketch and Plot). It can only check tokens, never make them. */
export const LICENSE_PUBLIC_KEY: JsonWebKey = { kty: "EC", crv: "P-256", x: "HH5JGedd8HVO8DDzohmsM-WzGRSFPMwjmzEFtneZsio", y: "Yh6SvXyEYL8FT13zZTz_hfQI_sYDxXvtp68I9vz1Ng8" };
