# Contributing to Æramyd Numera

Thank you for helping. Numera is free software under the GPL-3.0 licence (see `LICENSE`).

## Report a bug
Open an issue and choose **Bug report**. It asks for your device, your browser or the installed app, the steps, and what you expected.

Please keep private data out of reports. Do not attach real spreadsheets that hold personal or business information. If a file is needed to show the problem, make a small sample with made-up values.

## Ask for a feature
Open an issue and choose **Feature request**. Say what you are trying to do, not only what you want added.

## Send a change
1. Open an issue first for anything larger than a small fix, so we agree on the direction.
2. Edit `src/` and `public/`, never `site/`. Run `npm install`, then `npm run build` and `npm test`.
3. Keep the design simple: Midnight, Ink, Mist and Porcelain, with Iris as an accent, the Inter font, line icons and no emoji in the interface.
4. Do not add libraries that load at runtime. Third-party code ships as one vendored file in `public/vendor/` with its licence in `licenses/`, and it must be compatible with GPL-3.0.

## Licence of contributions
By sending a change you agree that it is released under GPL-3.0, like the rest of the code. The Æramyd name and logo are not licensed for reuse.
