import type { PieceDef } from './pieces';

export interface BoardCell {
  color: number;
  /** True for blocks that were part of the level's starting stack. */
  prefilled: boolean;
}

export type Grid = (BoardCell | null)[][];

export function emptyGrid(rows: number, cols: number): Grid {
  return Array.from({ length: rows }, () => Array<BoardCell | null>(cols).fill(null));
}

export function canPlace(grid: Grid, def: PieceDef, row: number, col: number): boolean {
  const rows = grid.length;
  const cols = grid[0].length;
  for (const [dr, dc] of def.cells) {
    const r = row + dr;
    const c = col + dc;
    if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
    if (grid[r][c]) return false;
  }
  return true;
}

export function fitsAnywhere(grid: Grid, def: PieceDef): boolean {
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[0].length; c++) {
      if (canPlace(grid, def, r, c)) return true;
    }
  }
  return false;
}

/** Writes the piece into the grid. Caller must check canPlace first. */
export function stamp(grid: Grid, def: PieceDef, row: number, col: number, color: number): void {
  for (const [dr, dc] of def.cells) {
    grid[row + dr][col + dc] = { color, prefilled: false };
  }
}

export function fullRows(grid: Grid): number[] {
  const out: number[] = [];
  grid.forEach((line, r) => {
    if (line.every((cell) => cell !== null)) out.push(r);
  });
  return out;
}

/**
 * Removes the given rows. Everything above each cleared row drops down as a
 * solid block (whole rows shift); single blocks do not fall into holes.
 * Returns how many prefilled blocks were removed.
 */
export function clearRows(grid: Grid, rowsToClear: number[]): number {
  if (rowsToClear.length === 0) return 0;
  const cols = grid[0].length;
  const clearSet = new Set(rowsToClear);
  let prefilledRemoved = 0;
  const kept: (BoardCell | null)[][] = [];
  grid.forEach((line, r) => {
    if (clearSet.has(r)) {
      prefilledRemoved += line.filter((cell) => cell?.prefilled).length;
    } else {
      kept.push(line);
    }
  });
  const fresh = Array.from({ length: rowsToClear.length }, () =>
    Array<BoardCell | null>(cols).fill(null),
  );
  const next = [...fresh, ...kept];
  for (let r = 0; r < grid.length; r++) grid[r] = next[r];
  return prefilledRemoved;
}

export function countPrefilled(grid: Grid): number {
  let n = 0;
  for (const line of grid) for (const cell of line) if (cell?.prefilled) n++;
  return n;
}
