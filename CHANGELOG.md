# Changelog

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
