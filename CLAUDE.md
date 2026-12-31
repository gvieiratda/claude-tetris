# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Browser Tetris in vanilla JavaScript (HTML5 Canvas + CSS). No dependencies, `package.json`, bundler or transpiler; keep it that way unless asked otherwise. The README, UI strings (`PAUSA`, `Reiniciar`, `Puntuación`) and `<html lang="es">` are in Spanish, while the HUD labels (`SCORE`, `LINES`, `LEVEL`) and code comments are in English.

## Commands

There is no build, lint or test setup. Verify changes by playing the game in a browser.

```powershell
start index.html              # open directly
python -m http.server 8000    # or serve at http://localhost:8000
node --check game.js          # syntax check only, if Node is installed
```

## Architecture

All logic is in `game.js`, a single classic script (no modules) loaded at the end of `<body>`. It looks up DOM elements by ID at load time and calls `showStartScreen()` immediately. Game state lives in module-level `let` globals, reset by `init()`, which is both the start and restart handler.

- **Color index is the piece identity.** A piece type `1–7` indexes both `PIECES` and `COLORS`, and the nonzero cells inside each shape matrix hold that same number. `merge()` copies those values into `board`, where `0` means empty. Adding a piece means updating `PIECES`, `COLORS` and the hardcoded `7` in `randomPiece()`.
- **Lock pipeline.** Gravity (`loop`), `softDrop` and `hardDrop` all end in `lockPiece()` → `merge()` → `clearLines()` → `spawn()`. Game over is detected only in `spawn()`, when the new piece already collides.
- **Collision is the only movement guard.** Every move or rotation checks `collide(shape, x, y)` before mutating `current`. `ghostY()` reuses it, and `tryRotate()` uses it to try horizontal kicks (clockwise rotation only).
- **HUD is updated manually.** `score`, `lines` and `level` reach the DOM only through `updateHUD()`. `hardDrop` relies on the `updateHUD()` at the end of the `keydown` handler.
- **Loop control.** Pause and game over work by cancelling `animId`. `loop()` reschedules itself at the end of each frame unless `gameOver` is set, because cancelling from code that runs inside `loop()` does not stop it.
- **One overlay for three states.** `#overlay` shows the start screen, pause and game over. Open it with `showOverlay()`, and whatever leaves any of those states must hide it.
- **Records.** Top 5, best combo and max lines are one JSON object in `localStorage` (`tetris.records`), accessed only through `loadRecords()`/`saveRecords()`. Render player names with `textContent`.

## Dimensions

Changing `COLS`, `ROWS` or `BLOCK` also requires updating `width`/`height` on `<canvas id="board">` in `index.html` (`COLS × BLOCK` by `ROWS × BLOCK`). The next-piece preview is sized separately: a 4×4 grid of 30px cells (`NB` in `drawNext`, 120×120 canvas).
