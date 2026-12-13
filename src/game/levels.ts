import { emptyGrid, type Grid } from './board';
import { COLOR_COUNT, PIECES, pickDef, type TierOdds } from './pieces';
import { createRng, randInt, type Rng } from './rng';

export type { TierOdds } from './pieces';

export type Goal =
  | { type: 'clearPrefilled' }
  | { type: 'score'; target: number }
  | { type: 'lines'; target: number };

export interface LevelDef {
  id: number;
  name: string;
  rows: number;
  cols: number;
  /** How many rows of the starting stack are filled in from the bottom. */
  prefillRows: number;
  /** Roughly what share of the stack starts empty (0.3 = 30%). */
  emptyShare: number;
  /** Odds for the shapes of holes carved into the stack, by tier. */
  holeOdds: TierOdds;
  /** Odds for the pieces you're dealt, by tier. */
  tierOdds: TierOdds;
  seed: number;
  goal: Goal;
}

// ======================================================================
//  TUNING — tweak these numbers while testing.
//  Odds are % chance of [Tiny, Small, Medium, Awkward, Big].
//  holeOdds  = shapes of the holes cut into the starting stack.
//  tierOdds  = pieces you're dealt. Every set of 3 has at least one that fits.
// ======================================================================
const ROWS = 16;
const COLS = 10;

export const LEVELS: LevelDef[] = [
  {
    id: 1, name: 'Easy', rows: ROWS, cols: COLS,
    prefillRows: 4, emptyShare: 0.35,
    holeOdds: [0, 30, 45, 25, 0],
    tierOdds: [25, 35, 30, 10, 0],
    seed: 1001, goal: { type: 'clearPrefilled' },
  },
  {
    id: 2, name: 'Medium', rows: ROWS, cols: COLS,
    prefillRows: 5, emptyShare: 0.32,
    holeOdds: [0, 20, 45, 35, 0],
    tierOdds: [15, 35, 30, 15, 5],
    seed: 2002, goal: { type: 'clearPrefilled' },
  },
  {
    id: 3, name: 'Hard', rows: ROWS, cols: COLS,
    prefillRows: 6, emptyShare: 0.3,
    holeOdds: [0, 15, 40, 40, 5],
    tierOdds: [5, 35, 35, 15, 10],
    seed: 3003, goal: { type: 'clearPrefilled' },
  },
  {
    id: 4, name: 'Extreme', rows: ROWS, cols: COLS,
    prefillRows: 8, emptyShare: 0.28,
    holeOdds: [0, 10, 35, 40, 15],
    tierOdds: [0, 25, 25, 25, 25],
    seed: 4004, goal: { type: 'clearPrefilled' },
  },
];

/**
 * Builds the starting board. The stack starts solid, then piece-shaped holes
 * (L's, zigzags, T's, 4-longs…) are cut into it. Holes don't touch each other,
 * so each one is a clean shape a real piece can drop straight into — you don't
 * have to dig down from the top.
 */
export function buildStartGrid(def: LevelDef): Grid {
  const rng = createRng(def.seed);
  const grid = emptyGrid(def.rows, def.cols);
  const top = def.rows - def.prefillRows;
  for (let r = top; r < def.rows; r++) {
    for (let c = 0; c < def.cols; c++) {
      grid[r][c] = { color: randInt(rng, COLOR_COUNT), prefilled: true };
    }
  }

  const stackCells = def.prefillRows * def.cols;
  const target = Math.round(stackCells * def.emptyShare);
  let empty = 0;
  for (let attempt = 0; attempt < 600 && empty < target; attempt++) {
    const shape = pickDef(rng, PIECES, def.holeOdds);
    const cells = shape.cells;
    const h = Math.max(...cells.map(([r]) => r)) + 1;
    const w = Math.max(...cells.map(([, c]) => c)) + 1;
    if (h > def.prefillRows) continue;
    const row = top + randInt(rng, def.prefillRows - h + 1);
    const col = randInt(rng, def.cols - w + 1);
    const spots = cells.map(([dr, dc]) => [row + dr, col + dc] as const);
    if (spots.every(([r, c]) => grid[r][c] && !touchesHole(grid, r, c, spots, top))) {
      for (const [r, c] of spots) grid[r][c] = null;
      empty += spots.length;
    }
  }

  // No row may start full — give any full row a single gap.
  for (let r = top; r < def.rows; r++) {
    if (grid[r].every((cell) => cell !== null)) punchGap(grid, r, top, rng);
  }
  return grid;
}

/** True if (r,c) is next to an existing hole that isn't part of this shape. */
function touchesHole(
  grid: Grid,
  r: number,
  c: number,
  shape: readonly (readonly [number, number])[],
  top: number,
): boolean {
  for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < top || nr >= grid.length || nc < 0 || nc >= grid[0].length) continue;
    if (shape.some(([sr, sc]) => sr === nr && sc === nc)) continue;
    if (grid[nr][nc] === null) return true;
  }
  return false;
}

function punchGap(grid: Grid, r: number, top: number, rng: Rng): void {
  const cols = Array.from({ length: grid[0].length }, (_, c) => c);
  const clean = cols.filter((c) => !touchesHole(grid, r, c, [[r, c]], top));
  const pool = clean.length ? clean : cols;
  grid[r][pool[randInt(rng, pool.length)]] = null;
}

export function goalText(goal: Goal): string {
  switch (goal.type) {
    case 'clearPrefilled':
      return 'Clear every starting block';
    case 'score':
      return `Reach ${goal.target} points`;
    case 'lines':
      return `Clear ${goal.target} rows`;
  }
}
