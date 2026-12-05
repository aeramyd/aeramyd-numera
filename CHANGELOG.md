# Changelog

## 1.3.0
- Support Numera replaces the old coffee card. The round coffee button opens a card with $1, $3, $5 or Other (any amount from $1, no maximum) and PayPal checkout, through the shared Æramyd Worker (`aeramyd-pay`). Nothing in Numera is locked, and there are no accounts.
- After a payment the card shows the transaction ID with a Copy button, and the coffee button is hidden on that device. It is stored as a signed supporter token (checked offline with the public key) in IndexedDB with a localStorage fallback.
- Help menu: Support Numera (hidden once supported) and Restore purchase (PayPal email and transaction ID, to restore on another device).
- Removed: "I already donated", the Hide / Keep question, and the Help item that put the button back. The button can no longer be hidden without paying. Devices that hid it before will show it again.
- New `public/config.js` (Worker URL and PayPal Client ID, public by design). It is not in the offline cache; the PayPal script is loaded from PayPal and is never cached.
- Worker (`worker/` in Aeramyd Plot 1.2.0, the shared source): Numera order, capture and restore routes. Other apps' licences are unchanged.
- Tests: `tools/support-test.mjs` (token, amounts, idempotent capture, restore) and the browser test.

## 1.2.0
- Charts. Insert, Chart (or the chart button at the end of the toolbar) turns the selected cells into a chart: Column, Stacked column, 100% stacked column, Bar, Stacked bar, Line, Line with markers, Area, Stacked area, Pie, Donut, Scatter, Combo (column + line) and Radar.
- Move a chart by dragging it and resize it from the handles (mouse, finger or Apple Pencil: a finger first selects, then drags, so the sheet still scrolls). Charts update live when cells change. Delete, Cmd or Ctrl+D duplicates, copy and paste, undo and redo.
- Chart editor in the Properties sidebar: chart type, data range, series in columns or rows, first row as header, title, axis titles, legend position, data labels, gridlines, colours and chart style (Solid, Outline, Single colour).
- Default palette of six colours, Iris first, readable on light and dark. No gradients, no 3D. Chart menus and the editor sit below the top bar.
- .xlsx: charts are saved as real Excel charts (DrawingML, written with the vendored fflate, MIT) and charts in files you open are read. Charts of a kind Numera cannot draw (bubble, stock, surface, 3D) are left out and Numera says so. Excel formatting that Numera does not model (fonts, secondary axes, trendlines) is dropped when you save.
- Print and PDF include the charts. Autosave on the device keeps them. A chart's data range follows rows and columns that you insert or delete.
- New vendored file: `vendor/fflate.min.js` (fflate 0.8.2, MIT).

## 1.1.5
- iPad top blur (iPadOS 27 draws a system blur over the top of Home Screen apps): status bar style stays "default" with viewport-fit=cover; theme-color and the manifest theme_color match the top bar; the top bar is in the HTML on first paint, sticky at top 0, fully opaque (no backdrop-filter, no gradient, opacity 1), with env(safe-area-inset-top) padding; an invisible fixed 11px strip (class remove-blur, first in body, standalone only, colour follows the theme) covers the edge; menus, dialogs, the filter dropdown and the coffee card all sit below the top bar and are kept clear of its edge; overscroll-behavior none on the page and the grid; 100dvh. To get this, delete the icon from the Home Screen and add it again.
- Compact layout: three rows (top bar 40px, toolbar 40px, formula bar 32px) and a one-row footer (28px) with tabs, status and zoom. Smaller buttons and narrower dropdowns. Every toolbar button is visible with no horizontal scrolling: one line at 1180 wide, wrapped onto a second line in portrait (834 wide).
- Coffee: "I already donated" asks "Hide the coffee button on this device?" (Hide, Keep). Hide shows "Thank you." and Help has "Support Æramyd" to bring it back.
- Vertical alignment (top, middle, bottom) in the toolbar, Format menu and Properties; saved in .xlsx.
- Enter and Edit modes like Excel: typing starts Enter (arrows commit and move); F2, Enter on a cell or double click start Edit (arrows move the caret); F2 toggles; the status bar shows which.
- Typed dates (5dec26, Dec 5 26, 5-Dec-26, 5/12/26, 2026-12-05) become real dates with a date format. Slash dates follow the device order (day first or month first), unless a number above 12 decides.
- Borders menu: all, outside, inside, inside horizontal and vertical, top, bottom, left, right, thick outside, clear; line style (thin, medium, thick, dashed, dotted, double) and colour. Saved to and read from .xlsx.
- Shortcuts: Cmd or Ctrl+D (copies the cell above when one cell is selected) and +R, copy, cut and paste from the keyboard, Cmd+Shift+L filter, Cmd+K hyperlink (Cmd or Ctrl click opens), General, time, date and scientific formats. Help shows Cmd and Option on Mac. Tested in WebKit and Chromium.
- Sheet tab colours (right-click or long-press a tab), saved as tabColor.
- AutoFilter like Excel: Filter puts a dropdown arrow in each header cell; sort, text, number and date filters, value list with search and counts, Clear filter; columns filter together; filtered rows keep their numbers and the row numbers of the range turn blue; the filter follows row and column inserts and deletes. Saved as autoFilter (the range; the chosen values are not stored in the file).
- Printing: a dedicated print render of the used range, selection or print area with no row numbers, column letters, selection box or app UI. Page setup: paper, orientation, margins, fit to 1 page wide, gridlines (off), headings (off), repeat first row. Filtered and hidden rows do not print. File menu: Set print area, Clear print area.
- The Number format box shows General on a text cell.
- Tests: dates, AutoFilter, print pagination and xlsx round trips in npm test; tools/browser-test.mjs runs the layout, blur and keyboard checks in WebKit and Chromium.

## 1.1.4
- Fix (iPad Home Screen app): a washed-out band covered the top bar. Our CSS has no blur, filter or transparency, so the cause was a full-screen invisible layer that menus use (position fixed over the whole window) plus no status bar setting. The layer now has zero size, the top bar has its own solid background, and the page declares apple-mobile-web-app-status-bar-style "default". To get the status bar change, delete the icon from the Home Screen and add it again.
- Fix: a cell showed "#ERROR!" for a formula that cannot be read, such as "=sum(" or "=A2 A3". Such a formula is now refused: the editor stays open with a red outline and a message (missing parenthesis, extra parenthesis, open quote, or typo). Cells only show spreadsheet codes: #NAME?, #VALUE!, #DIV/0!, #REF!, #N/A, #NUM!. A circular reference shows #REF!.
- Fix: saving a file never writes "#ERROR!" or an unreadable formula into the .xlsx.

## 1.1.3
- Fix (root cause of the tall box): the in-cell editor read its line height from the start of the CSS font string, so it took the font weight (400 or 600) as a size and grew to about 550 px. The editor now matches the cell and grows only for new lines or wrapped cells. Typing, F2, Enter or a double click starts editing; one click only selects.
- Fix: clicking outside an open menu now closes it. The Insert row/column shortcut works for whole-row and whole-column selections regardless of grid growth. "Offline" now shows when the app loads without a connection.
- Formula autocomplete: type "=" and a function list filters as you type (Up, Down, Tab, Enter, Esc), with a one-line description. A tooltip shows the signature with the current argument highlighted. Accepting a function closes the parenthesis.
- Point mode: click, drag or use arrow keys while typing a formula to insert a reference. Each reference gets a colour in the grid and in the formula text. F4 cycles $A$1, A$1, $A1, A1.
- Menus: hover switches menus once one is open; Left and Right move between menus, Up and Down through items; every item shows its shortcut.
- Status bar: Sum, Average, Count, Min, Max and the range size (for example A1:C5, 5R x 3C); function hint while typing a formula; "Ready" otherwise.
- Keyboard shortcuts like Excel (Cmd on Mac and iPad, Ctrl elsewhere): select, fill, date and time, number formats, strikethrough, AutoSum (Alt+= or Cmd+Shift+T), show formulas, insert and delete, hide and show rows and columns, paste special, sheet switching, find, replace, go to. Help > Keyboard shortcuts (Cmd/Ctrl+/) is searchable. Search commands: Cmd/Ctrl+Shift+P.
- Header shows the Æ logo and "Numera". The full name stays in the browser title, manifest and About.
- Not built: hyperlinks (Ctrl+K only shows a notice).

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
