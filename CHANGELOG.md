# Changelog

## 1.1.2
- Fix: the selection box could stretch into a tall rectangle. A mouse drag whose release was lost (released outside the window, gesture cancelled, capture lost) stayed active and followed the pointer. Drags now end on lost capture, cancel, or a move with no button held.
- Install banner removed. "Install app" is now in the Help menu, with a Share, Add to Home Screen guide for iPad and iPhone.
- Coffee button: soft Iris pulse (2.4 s, off with reduced motion). It opens a small card with Buy me a coffee and "I already donated". The choice is stored locally; About has "Show coffee button again".
- One top row: Æ icon, menus, file name and save state, Ready offline and the coffee button. Saves about 48 px of height.

## 1.1.1
First release of Æramyd Numera.
- Canvas spreadsheet with HyperFormula, native .xlsx open and save through ExcelJS, CSV import and export.
- Calc-style menu bar, formatting toolbar, formula bar, Properties panel, Insert function dialog.
- Porcelain and Midnight themes. Offline PWA. Autosave, save in place, share sheet save on iPad.
- Free for everyone. Donation link: paypal.me/aeramyd.
