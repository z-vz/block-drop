import { emptyGrid, type Grid } from './board';
import { COLOR_COUNT } from './pieces';
import { createRng, randInt, shuffle } from './rng';

export type Goal =
  | { type: 'clearPrefilled' }
  | { type: 'score'; target: number }
  | { type: 'lines'; target: number };

/** Percent chance of each tier: [Tiny, Small, Medium, Awkward, Big]. */
export type TierOdds = [number, number, number, number, number];

export interface LevelDef {
  id: number;
  name: string;
  rows: number;
  cols: number;
  /** How many rows of the starting stack are filled in from the bottom. */
  prefillRows: number;
  /** Empty cells per prefilled row, picked between min and max. */
  gapsMin: number;
  gapsMax: number;
  seed: number;
  goal: Goal;
  tierOdds: TierOdds;
}

// ======================================================================
//  TUNING — tweak these numbers while testing.
//  tierOdds = % chance of [Tiny, Small, Medium, Awkward, Big] per piece.
//  Every set of 3 always includes at least one piece that fits.
// ======================================================================
const ROWS = 16;
const COLS = 10;

export const LEVELS: LevelDef[] = [
  {
    id: 1, name: 'Easy', rows: ROWS, cols: COLS,
    prefillRows: 3, gapsMin: 3, gapsMax: 4,
    tierOdds: [25, 35, 30, 10, 0],
    seed: 1001, goal: { type: 'clearPrefilled' },
  },
  {
    id: 2, name: 'Medium', rows: ROWS, cols: COLS,
    prefillRows: 5, gapsMin: 2, gapsMax: 4,
    tierOdds: [15, 35, 30, 15, 5],
    seed: 2002, goal: { type: 'clearPrefilled' },
  },
  {
    id: 3, name: 'Hard', rows: ROWS, cols: COLS,
    prefillRows: 7, gapsMin: 2, gapsMax: 3,
    tierOdds: [5, 30, 30, 20, 15],
    seed: 3003, goal: { type: 'clearPrefilled' },
  },
  {
    id: 4, name: 'Extreme', rows: ROWS, cols: COLS,
    prefillRows: 8, gapsMin: 1, gapsMax: 3,
    tierOdds: [0, 25, 25, 25, 25],
    seed: 4004, goal: { type: 'clearPrefilled' },
  },
];

/** Builds the starting board: bottom rows filled with random gaps in each. */
export function buildStartGrid(def: LevelDef): Grid {
  const rng = createRng(def.seed);
  const grid = emptyGrid(def.rows, def.cols);
  for (let i = 0; i < def.prefillRows; i++) {
    const r = def.rows - 1 - i;
    const gaps = def.gapsMin + randInt(rng, def.gapsMax - def.gapsMin + 1);
    const cols = shuffle(rng, Array.from({ length: def.cols }, (_, c) => c));
    const gapCols = new Set(cols.slice(0, Math.max(1, gaps)));
    for (let c = 0; c < def.cols; c++) {
      if (!gapCols.has(c)) {
        grid[r][c] = { color: randInt(rng, COLOR_COUNT), prefilled: true };
      }
    }
  }
  return grid;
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
