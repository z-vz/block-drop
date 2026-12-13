import { emptyGrid, type Grid } from './board';
import { COLOR_COUNT } from './pieces';
import { createRng, randInt, shuffle } from './rng';

export type Goal =
  | { type: 'clearPrefilled' }
  | { type: 'score'; target: number }
  | { type: 'lines'; target: number };

export interface LevelDef {
  id: number;
  rows: number;
  cols: number;
  /** How many rows of the starting stack are filled in from the bottom. */
  prefillRows: number;
  /** Empty cells per prefilled row, picked between min and max. */
  gapsMin: number;
  gapsMax: number;
  seed: number;
  goal: Goal;
  /** Relative chance of dealing small / medium / large pieces. */
  pieceMix: { small: number; medium: number; large: number };
  /** If true, each new set of 3 always contains at least one piece that fits. */
  friendlyDeals: boolean;
}

const ROWS = 16;
const COLS = 10;

function level(id: number, overrides: Partial<LevelDef>): LevelDef {
  return {
    id,
    rows: ROWS,
    cols: COLS,
    prefillRows: 4,
    gapsMin: 3,
    gapsMax: 4,
    seed: 1000 + id * 7919,
    goal: { type: 'clearPrefilled' },
    pieceMix: { small: 3, medium: 4, large: 1 },
    friendlyDeals: true,
    ...overrides,
  };
}

/**
 * Difficulty climbs slowly: the stack gets taller (up to about half the board),
 * rows get fewer gaps, and bigger pieces show up more often.
 */
export const LEVELS: LevelDef[] = [
  level(1, { prefillRows: 3, gapsMin: 3, gapsMax: 4, pieceMix: { small: 4, medium: 4, large: 0 } }),
  level(2, { prefillRows: 4, gapsMin: 3, gapsMax: 4, pieceMix: { small: 4, medium: 4, large: 0 } }),
  level(3, { prefillRows: 5, gapsMin: 3, gapsMax: 4 }),
  level(4, { prefillRows: 5, gapsMin: 2, gapsMax: 4 }),
  level(5, { prefillRows: 6, gapsMin: 2, gapsMax: 4 }),
  level(6, { prefillRows: 6, gapsMin: 2, gapsMax: 3, pieceMix: { small: 3, medium: 4, large: 2 } }),
  level(7, { prefillRows: 7, gapsMin: 2, gapsMax: 3, pieceMix: { small: 3, medium: 4, large: 2 } }),
  level(8, { prefillRows: 7, gapsMin: 2, gapsMax: 3, pieceMix: { small: 2, medium: 4, large: 2 } }),
  level(9, { prefillRows: 8, gapsMin: 2, gapsMax: 3, pieceMix: { small: 2, medium: 4, large: 2 } }),
  level(10, { prefillRows: 8, gapsMin: 1, gapsMax: 3, pieceMix: { small: 2, medium: 4, large: 3 } }),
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
