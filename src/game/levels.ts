import { emptyGrid, type Grid, type Power } from './board';
import type { EventKind } from './events';
import { COLOR_COUNT, PIECES, pickDef, type TierOdds } from './pieces';
import { createRng, randInt, shuffle, type Rng } from './rng';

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
  /** Extra single-block holes scattered through the stack. */
  tinyHoles: number;
  /** Stack blocks carrying a bomb (clears 3x3) or rocket (clears its column). */
  bombs: number;
  rockets: number;
  /** Board events: how many are picked at random each play, and how often each fires (moves). */
  events: { min: number; max: number; every: Record<EventKind, number> };
  /** Special stack blocks. Each type is switched on at random (chance) each play. */
  ice: { chance: number; count: number };
  gold: { chance: number; count: number };
  /** Gaps in each junk row pushed up by the rising floor. */
  risingGaps: number;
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
//  tinyHoles = single-block holes. bombs / rockets = hidden in the stack.
//  events    = min–max random board events per play, and moves between each.
//  ice/gold  = chance the level gets that block type this play, and how many.
// ======================================================================
const ROWS = 16;
const COLS = 10;

export const LEVELS: LevelDef[] = [
  {
    id: 1, name: 'Easy', rows: ROWS, cols: COLS,
    prefillRows: 4, emptyShare: 0.28, tinyHoles: 2, bombs: 1, rockets: 1,
    holeOdds: [0, 10, 50, 40, 0],
    tierOdds: [25, 35, 30, 10, 0],
    events: { min: 1, max: 1, every: { rising: 9, wind: 6, quake: 7 } },
    ice: { chance: 0.5, count: 3 }, gold: { chance: 0.6, count: 1 }, risingGaps: 3,
    seed: 1001, goal: { type: 'clearPrefilled' },
  },
  {
    id: 2, name: 'Medium', rows: ROWS, cols: COLS,
    prefillRows: 5, emptyShare: 0.26, tinyHoles: 3, bombs: 1, rockets: 1,
    holeOdds: [0, 10, 45, 45, 0],
    tierOdds: [15, 35, 30, 15, 5],
    events: { min: 1, max: 2, every: { rising: 8, wind: 5, quake: 6 } },
    ice: { chance: 0.6, count: 4 }, gold: { chance: 0.6, count: 1 }, risingGaps: 3,
    seed: 2002, goal: { type: 'clearPrefilled' },
  },
  {
    id: 3, name: 'Hard', rows: ROWS, cols: COLS,
    prefillRows: 6, emptyShare: 0.24, tinyHoles: 4, bombs: 1, rockets: 2,
    holeOdds: [0, 5, 40, 45, 10],
    tierOdds: [5, 35, 35, 15, 10],
    events: { min: 2, max: 2, every: { rising: 7, wind: 5, quake: 6 } },
    ice: { chance: 0.6, count: 6 }, gold: { chance: 0.6, count: 2 }, risingGaps: 2,
    seed: 3003, goal: { type: 'clearPrefilled' },
  },
  {
    id: 4, name: 'Extreme', rows: ROWS, cols: COLS,
    prefillRows: 8, emptyShare: 0.22, tinyHoles: 5, bombs: 2, rockets: 2,
    holeOdds: [0, 5, 35, 45, 15],
    tierOdds: [0, 25, 25, 25, 25],
    events: { min: 2, max: 3, every: { rising: 6, wind: 4, quake: 5 } },
    ice: { chance: 0.7, count: 8 }, gold: { chance: 0.6, count: 2 }, risingGaps: 2,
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

  // A few single-block holes, then make sure no row starts full.
  for (let i = 0; i < def.tinyHoles; i++) punchGap(grid, top + randInt(rng, def.prefillRows), top, rng);
  for (let r = top; r < def.rows; r++) {
    if (grid[r].every((cell) => cell !== null)) punchGap(grid, r, top, rng);
  }

  // Hide bombs and rockets in random stack blocks.
  const blocks: [number, number][] = [];
  for (let r = top; r < def.rows; r++)
    for (let c = 0; c < def.cols; c++) if (grid[r][c]) blocks.push([r, c]);
  shuffle(rng, blocks);
  const powers: Power[] = [
    ...Array<Power>(def.bombs).fill('bomb'),
    ...Array<Power>(def.rockets).fill('rocket'),
  ];
  powers.forEach((power, i) => {
    const spot = blocks[i];
    if (spot) grid[spot[0]][spot[1]]!.power = power;
  });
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
