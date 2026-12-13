import type { PieceDef } from './pieces';

export type Power = 'bomb' | 'rocket';

export interface BoardCell {
  color: number;
  /** True for blocks that were part of the level's starting stack. */
  prefilled: boolean;
  /** A bomb or rocket hidden in this block; it goes off when the block is cleared. */
  power?: Power;
  /** Ice needs two clears: the first just cracks it into a normal block. */
  ice?: boolean;
  /** Gold fires a free rocket when cleared. */
  gold?: boolean;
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

/**
 * Removes the given cells. In each column, everything above the removed cells
 * drops down to fill the space (other holes in the column move down with it).
 */
export function blastCells(grid: Grid, cells: readonly (readonly [number, number])[]): void {
  const byCol = new Map<number, Set<number>>();
  for (const [r, c] of cells) {
    if (!byCol.has(c)) byCol.set(c, new Set());
    byCol.get(c)!.add(r);
  }
  for (const [c, rows] of byCol) {
    const kept: (BoardCell | null)[] = [];
    for (let r = 0; r < grid.length; r++) if (!rows.has(r)) kept.push(grid[r][c]);
    const column = [...Array<BoardCell | null>(rows.size).fill(null), ...kept];
    for (let r = 0; r < grid.length; r++) grid[r][c] = column[r];
  }
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map((line) => line.slice());
}

export function countPrefilled(grid: Grid): number {
  let n = 0;
  for (const line of grid) for (const cell of line) if (cell?.prefilled) n++;
  return n;
}
