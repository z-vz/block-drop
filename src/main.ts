import { Game, type Effect } from './game/game';
import { LEVELS, goalText } from './game/levels';
import { pieceBounds } from './game/pieces';
import { fitsAnywhere, type Grid, type Power } from './game/board';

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

// Effects from the last move (row clears, blasts) play one after another.
let fxQueue: Effect[] = [];
let fxStart = 0;
const CLEAR_MS = 260;
const BLAST_MS = 380;
const fxDuration = (e: Effect) => (e.kind === 'rows' ? CLEAR_MS : BLAST_MS);
const FLASH: Record<Effect['kind'], string> = {
  rows: '#ffffff',
  rocket: '#7fe3ff',
  bomb: '#ffb04a',
  ultra: '#ff5df2',
};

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

function drawBlock(
  x: number,
  y: number,
  size: number,
  color: string,
  stone: boolean,
  alpha = 1,
  power?: Power,
): void {
  const inset = Math.max(1, size * 0.06);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  roundRect(x + inset, y + inset, size - inset * 2, size - inset * 2, size * 0.18);
  ctx.fill();
  // top highlight for a bit of depth
  ctx.fillStyle = stone ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.28)';
  roundRect(x + inset * 2, y + inset * 2, size - inset * 4, (size - inset * 4) * 0.35, size * 0.12);
  ctx.fill();
  if (power === 'bomb') {
    drawBombIcon(x + size / 2, y + size * 0.55, size * 0.62);
  } else if (power === 'rocket') {
    drawRocketIcon(x + size / 2, y + size * 0.52, size * 0.7);
  } else if (stone) {
    // small marker so the starting stack is easy to tell apart
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size * 0.6, size * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawGrid(grid: Grid, fx?: { cells: Set<string>; color: string; t: number }): void {
  const { rows, cols } = game.level;
  ctx.fillStyle = '#100e19';
  roundRect(boardX - 4, boardY - 4, cols * cell + 8, rows * cell + 8, 10);
  ctx.fill();

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = boardX + c * cell;
      const y = boardY + r * cell;
      const b = grid[r][c];
      if (!b) {
        // each empty cell is a visible slot so gaps at the edges stand out
        const inset = Math.max(1, cell * 0.06);
        ctx.fillStyle = '#2b2742';
        roundRect(x + inset, y + inset, cell - inset * 2, cell - inset * 2, cell * 0.18);
        ctx.fill();
        continue;
      }
      if (fx?.cells.has(`${r},${c}`)) {
        drawBlock(x, y, cell, fx.color, false, 1 - fx.t);
      } else {
        drawBlock(x, y, cell, b.prefilled ? STONE[b.color] : COLORS[b.color], b.prefilled, 1, b.power);
      }
    }
  }
}

function drawShockwave(fx: Effect, t: number): void {
  const [r, c] = fx.origin!;
  const cx = boardX + (c + 0.5) * cell;
  const cy = boardY + (r + 0.5) * cell;
  ctx.globalAlpha = 1 - t;
  ctx.strokeStyle = FLASH[fx.kind];
  ctx.lineWidth = cell * 0.25 * (1 - t) + 2;
  ctx.beginPath();
  if (fx.kind === 'rocket') {
    const x = boardX + c * cell;
    ctx.rect(x - t * cell * 0.4, boardY, cell + t * cell * 0.8, game.level.rows * cell);
  } else {
    const reach = fx.kind === 'ultra' ? 2.5 : 1.5;
    ctx.arc(cx, cy, cell * reach * (0.4 + t), 0, Math.PI * 2);
  }
  ctx.stroke();
  if (fx.kind === 'rocket') {
    // rocket shoots up its column
    const travel = game.level.rows * cell * t;
    drawRocketIcon(cx, cy - travel, cell * 1.1);
  }
  ctx.globalAlpha = 1;
}

/** Round black bomb with a fuse and a spark. (cx, cy) is the centre, s the size. */
function drawBombIcon(cx: number, cy: number, s: number): void {
  const r = s * 0.36;
  ctx.fillStyle = '#16131f';
  ctx.beginPath();
  ctx.arc(cx, cy + s * 0.06, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.arc(cx - r * 0.35, cy - r * 0.25, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c9b48a';
  ctx.lineWidth = Math.max(1.5, s * 0.07);
  ctx.beginPath();
  ctx.moveTo(cx + r * 0.5, cy - r * 0.6);
  ctx.quadraticCurveTo(cx + r * 0.9, cy - r * 1.3, cx + r * 1.2, cy - r * 1.1);
  ctx.stroke();
  ctx.fillStyle = '#ffcf4a';
  ctx.beginPath();
  ctx.arc(cx + r * 1.2, cy - r * 1.1, s * 0.08, 0, Math.PI * 2);
  ctx.fill();
}

/** Upright rocket with fins and a flame. (cx, cy) is the centre, s the size. */
function drawRocketIcon(cx: number, cy: number, s: number): void {
  const w = s * 0.3;
  const top = cy - s * 0.45;
  const bottom = cy + s * 0.25;
  // flame
  ctx.fillStyle = '#ffb04a';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.35, bottom);
  ctx.lineTo(cx, bottom + s * 0.22);
  ctx.lineTo(cx + w * 0.35, bottom);
  ctx.fill();
  // fins
  ctx.fillStyle = '#ff5d73';
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, bottom - s * 0.2);
  ctx.lineTo(cx - w, bottom + s * 0.05);
  ctx.lineTo(cx - w / 2, bottom);
  ctx.moveTo(cx + w / 2, bottom - s * 0.2);
  ctx.lineTo(cx + w, bottom + s * 0.05);
  ctx.lineTo(cx + w / 2, bottom);
  ctx.fill();
  // body with pointed nose
  ctx.fillStyle = '#e9f6ff';
  ctx.beginPath();
  ctx.moveTo(cx, top);
  ctx.quadraticCurveTo(cx + w * 0.75, top + s * 0.2, cx + w / 2, bottom);
  ctx.lineTo(cx - w / 2, bottom);
  ctx.quadraticCurveTo(cx - w * 0.75, top + s * 0.2, cx, top);
  ctx.fill();
  // window
  ctx.fillStyle = '#4cb8ff';
  ctx.beginPath();
  ctx.arc(cx, top + s * 0.28, w * 0.22, 0, Math.PI * 2);
  ctx.fill();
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

  while (fxQueue.length && now - fxStart >= fxDuration(fxQueue[0])) {
    fxStart += fxDuration(fxQueue.shift()!);
  }
  const fx = fxQueue[0];
  if (fx) {
    const t = (now - fxStart) / fxDuration(fx);
    drawGrid(fx.before, {
      cells: new Set(fx.cells.map(([r, c]) => `${r},${c}`)),
      color: FLASH[fx.kind],
      t,
    });
    if (fx.origin && fx.kind !== 'rows') drawShockwave(fx, t);
  } else {
    drawGrid(game.grid);
  }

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
  const blasts = result.effects.some((e) => e.kind !== 'rows');
  buzz(blasts ? [40, 40, 60] : result.clearedRows ? 30 : 8);
  if (result.effects.length) {
    fxQueue = [...result.effects];
    fxStart = performance.now();
  }
  const fxTotal = result.effects.reduce((a, e) => a + fxDuration(e), 0);
  refreshFitCache();
  updateHud();
  if (game.status !== 'playing') setTimeout(showEndOverlay, fxTotal + 250);
}
canvas.addEventListener('pointerup', (e) => endDrag(e, false));
canvas.addEventListener('pointercancel', (e) => endDrag(e, true));

function buzz(ms: number | number[]): void {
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
  fxQueue = [];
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
