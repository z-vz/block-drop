# Block Drop

A phone puzzle game: drop non-rotating pieces anywhere on a tall board to clear a prefilled stack.

## How it plays

- 10 x 16 board. Each level starts with the bottom rows already filled, with gaps.
- You get 3 pieces at a time. Drag one anywhere it fits. Pieces never rotate.
- A full row clears, and everything above drops down by whole rows (single blocks don't fall into holes).
- Win: clear every starting block (other goal types — score, lines — are already supported per level).
- Lose: none of your remaining pieces fits.

## Project layout

```
src/game/      pure game rules, no drawing (reused when we go native)
  board.ts     grid, placement, row clearing
  pieces.ts    piece shapes (every orientation is its own piece)
  levels.ts    level list and starting-board generator
  game.ts      game state: tray, score, win/lose
src/main.ts    canvas drawing, drag-and-drop, menus
```

## Run it

```
npm install
npm run dev      # open the printed URL on your phone (same Wi-Fi)
npm test
npm run build
```

## Play on your phone

Pushing to `main` builds and publishes to GitHub Pages. One-time setup:
repo **Settings → Pages → Source: GitHub Actions**.

## Later: native app

The plan is to wrap the web build with [Capacitor](https://capacitorjs.com/) for iOS and Android.
