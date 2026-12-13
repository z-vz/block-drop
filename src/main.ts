import { Game } from './game/game';
import { LEVELS, goalText } from './game/levels';
import { pieceBounds } from './game/pieces';
import { fitsAnywhere, type Grid } from './game/board';

// Bright colours for pieces you place; the starting stack is drawn in stone tones.
const COLORS = ['#ff5d73', '#ffb547', '#ffe45c', '#4fd18b', '#4cb8ff', '#a77bff'];
const STONE = ['#5a5470', '#625b7a', '#544e69', '#5e5873', '#57516d', '#605a77'];

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const $ = (id: string) => document.getElementById(id)!;

// ---------- saved progress ----------
const SAVE_KEY = 'block-drop:unlocked';
function loadUnlocked(): number {
  try {
    return Math.max(1, Number(localStorage.getItem(SAVE_KEY)) || 1);
  } catch {
    return 1;
  }
}
function saveUnlocked(n: number): void {
  try {
    localStorage.setItem(SAVE_KEY, String(n));
  } catch {
    /* storage unavailable, progress just won't persist */
  }
}
let unlocked = loadUnlocked();

// ---------- state ----------
let levelIndex = Math.min(unlocked, LEVELS.length) - 1;
let game = new Game(LEVELS[levelIndex]);

interface Drag {
  index: number;
  x: number;
  y: number;
  pointerId: number;
}
let drag: Drag | null = null;

interface ClearFx {
  grid: Grid;
  rows: number[];
  start: number;
}
let clearFx: ClearFx | null = null;
const CLEAR_MS = 260;

// ---------- layout ----------
let W = 0;
let H = 0;
let cell = 0;
let boardX = 0;
let boardY = 0;
let trayY = 0;
let trayH = 0;

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  W = rect.width;
  H = rect.height;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const { rows, cols } = game.level;
  const pad = 12;
  trayH = Math.max(110, H * 0.2);
  cell = Math.floor(Math.min((W - pad * 2) / cols, (H - trayH - pad * 2) / rows));
  boardX = Math.round((W - cell * cols) / 2);
  boardY = pad;
  trayY = boardY + cell * rows + pad;
  trayH = H - trayY;
}

// ---------- drawing ----------
function roundRect(x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawBlock(x: number, y: number, size: number, color: string, stone: boolean, alpha = 1): void {
  const inset = Math.max(1, size * 0.06);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  roundRect(x + inset, y + inset, size - inset * 2, size - inset * 2, size * 0.18);
  ctx.fill();
  // top highlight for a bit of depth
  ctx.fillStyle = stone ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.28)';
  roundRect(x + inset * 2, y + inset * 2, size - inset * 4, (size - inset * 4) * 0.35, size * 0.12);
  ctx.fill();
  if (stone) {
    // small marker so the starting stack is easy to tell apart
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size * 0.6, size * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawGrid(grid: Grid, flashRows?: Set<number>, flashT = 0): void {
  const { rows, cols } = game.level;
  ctx.fillStyle = '#1b1829';
  roundRect(boardX - 4, boardY - 4, cols * cell + 8, rows * cell + 8, 10);
  ctx.fill();

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = boardX + c * cell;
      const y = boardY + r * cell;
      const b = grid[r][c];
      if (!b) {
        ctx.fillStyle = (r + c) % 2 ? '#231f35' : '#252138';
        ctx.fillRect(x, y, cell, cell);
        continue;
      }
      if (flashRows?.has(r)) {
        drawBlock(x, y, cell, '#ffffff', false, 1 - flashT);
      } else {
        drawBlock(x, y, cell, b.prefilled ? STONE[b.color] : COLORS[b.color], b.prefilled);
      }
    }
  }
}

/** Where the dragged piece's top-left sits, in pixels. Lifted above the finger. */
function dragOrigin(d: Drag): { px: number; py: number } {
  const piece = game.tray[d.index]!;
  const b = pieceBounds(piece.def);
  return { px: d.x - (b.cols * cell) / 2, py: d.y - b.rows * cell - cell * 1.4 };
}

function dragCell(d: Drag): { row: number; col: number } {
  const { px, py } = dragOrigin(d);
  return { row: Math.round((py - boardY) / cell), col: Math.round((px - boardX) / cell) };
}

function traySlot(i: number): { cx: number; cy: number; w: number } {
  const w = W / 3;
  return { cx: w * i + w / 2, cy: trayY + trayH / 2, w };
}

function trayScale(): number {
  return Math.min(0.55, (W / 3 - 16) / (5 * cell), (trayH - 16) / (5 * cell));
}

function draw(now: number): void {
  ctx.clearRect(0, 0, W, H);

  if (clearFx) {
    const t = (now - clearFx.start) / CLEAR_MS;
    if (t >= 1) clearFx = null;
    else drawGrid(clearFx.grid, new Set(clearFx.rows), t);
  }
  if (!clearFx) drawGrid(game.grid);

  // ghost preview where the piece would land
  if (drag) {
    const piece = game.tray[drag.index]!;
    const { row, col } = dragCell(drag);
    if (game.canPlaceAt(drag.index, row, col)) {
      for (const [dr, dc] of piece.def.cells) {
        drawBlock(boardX + (col + dc) * cell, boardY + (row + dr) * cell, cell, COLORS[piece.color], false, 0.35);
      }
    }
  }

  // tray
  const s = cell * trayScale();
  game.tray.forEach((piece, i) => {
    if (!piece || drag?.index === i) return;
    const { cx, cy } = traySlot(i);
    const b = pieceBounds(piece.def);
    const fits = game.status === 'playing' && fitsAnywhereCached(i);
    const ox = cx - (b.cols * s) / 2;
    const oy = cy - (b.rows * s) / 2;
    for (const [dr, dc] of piece.def.cells) {
      drawBlock(ox + dc * s, oy + dr * s, s, COLORS[piece.color], false, fits ? 1 : 0.3);
    }
  });

  // piece under the finger
  if (drag) {
    const piece = game.tray[drag.index]!;
    const { px, py } = dragOrigin(drag);
    for (const [dr, dc] of piece.def.cells) {
      drawBlock(px + dc * cell, py + dr * cell, cell, COLORS[piece.color], false, 0.95);
    }
  }

  requestAnimationFrame(draw);
}

// Recomputed after each move so the tray can grey out pieces that can't fit.
let fitCache: boolean[] = [];
function refreshFitCache(): void {
  fitCache = game.tray.map((p) => !!p && fitsAnywhere(game.grid, p.def));
}
function fitsAnywhereCached(i: number): boolean {
  return fitCache[i] ?? false;
}

// ---------- input ----------
function pointerPos(e: PointerEvent): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

canvas.addEventListener('pointerdown', (e) => {
  if (drag || game.status !== 'playing') return;
  const { x, y } = pointerPos(e);
  if (y < trayY - 10) return;
  const i = Math.min(2, Math.max(0, Math.floor(x / (W / 3))));
  if (!game.tray[i]) return;
  drag = { index: i, x, y, pointerId: e.pointerId };
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const { x, y } = pointerPos(e);
  drag.x = x;
  drag.y = y;
});

function endDrag(e: PointerEvent, cancelled: boolean): void {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const d = drag;
  drag = null;
  if (cancelled) return;
  const { row, col } = dragCell(d);
  const result = game.place(d.index, row, col);
  if (!result.ok) return;
  buzz(result.clearedRows.length ? 30 : 8);
  if (result.preClearGrid) {
    clearFx = { grid: result.preClearGrid, rows: result.clearedRows, start: performance.now() };
  }
  refreshFitCache();
  updateHud();
  if (game.status !== 'playing') setTimeout(showEndOverlay, CLEAR_MS + 200);
}
canvas.addEventListener('pointerup', (e) => endDrag(e, false));
canvas.addEventListener('pointercancel', (e) => endDrag(e, true));

function buzz(ms: number): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported */
  }
}

// ---------- HUD & overlays ----------
function updateHud(): void {
  $('level-num').textContent = String(game.level.id);
  $('score-num').textContent = String(game.score);
  const goal = game.level.goal;
  $('left-num').textContent =
    goal.type === 'clearPrefilled'
      ? String(game.prefilledLeft)
      : goal.type === 'score'
        ? String(Math.max(0, goal.target - game.score))
        : String(Math.max(0, goal.target - game.linesCleared));
}

interface OverlayButton {
  label: string;
  onClick: () => void;
  secondary?: boolean;
  disabled?: boolean;
}

function showOverlay(title: string, text: string, buttons: OverlayButton[], grid = false): void {
  $('overlay-title').textContent = title;
  $('overlay-text').textContent = text;
  const box = $('overlay-buttons');
  box.className = grid ? 'levels' : '';
  box.replaceChildren(
    ...buttons.map((b) => {
      const el = document.createElement('button');
      el.textContent = b.label;
      if (b.secondary) el.classList.add('secondary');
      el.disabled = !!b.disabled;
      el.addEventListener('click', () => {
        hideOverlay();
        b.onClick();
      });
      return el;
    }),
  );
  $('overlay').classList.remove('hidden');
}

function hideOverlay(): void {
  $('overlay').classList.add('hidden');
}

function startLevel(index: number): void {
  levelIndex = index;
  game = new Game(LEVELS[index]);
  drag = null;
  clearFx = null;
  resize();
  refreshFitCache();
  updateHud();
}

function showIntro(): void {
  showOverlay(`Level ${game.level.id}: ${game.level.name}`, goalText(game.level.goal), [{ label: 'Play', onClick: () => {} }]);
}

function showEndOverlay(): void {
  if (game.status === 'won') {
    const next = levelIndex + 1;
    if (next < LEVELS.length && next + 1 > unlocked) {
      unlocked = next + 1;
      saveUnlocked(unlocked);
    }
    const buttons: OverlayButton[] = [{ label: 'Replay', secondary: true, onClick: () => startLevel(levelIndex) }];
    if (next < LEVELS.length) {
      buttons.push({ label: 'Next level', onClick: () => { startLevel(next); showIntro(); } });
    }
    const text = next < LEVELS.length ? `Score ${game.score}` : `Score ${game.score}. That's every level for now!`;
    showOverlay('Level complete!', text, buttons);
  } else {
    showOverlay('No moves left', `None of your pieces fit. Score ${game.score}`, [
      { label: 'Levels', secondary: true, onClick: showLevelSelect },
      { label: 'Try again', onClick: () => startLevel(levelIndex) },
    ]);
  }
}

function showLevelSelect(): void {
  showOverlay(
    'Levels',
    `Pick a level · build ${__BUILD__}`,
    LEVELS.map((lvl, i) => ({
      label: String(lvl.id),
      disabled: lvl.id > unlocked,
      secondary: i !== levelIndex,
      onClick: () => { startLevel(i); showIntro(); },
    })),
    true,
  );
}

$('restart-btn').addEventListener('click', () => startLevel(levelIndex));
$('menu-btn').addEventListener('click', showLevelSelect);
window.addEventListener('resize', resize);

startLevel(levelIndex);
showIntro();
requestAnimationFrame(draw);
