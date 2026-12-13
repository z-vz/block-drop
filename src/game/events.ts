import type { BoardCell, Grid } from './board';
import { COLOR_COUNT } from './pieces';
import { randInt, shuffle, type Rng } from './rng';

/** Board events that happen every few moves. */
export type EventKind = 'rising' | 'wind' | 'quake';

export const EVENT_LABEL: Record<EventKind, string> = {
  rising: '⬆️ Rising floor',
  wind: '🌬️ Wind',
  quake: '🌋 Earthquake',
};

/**
 * Pushes a new junk row up from the bottom. Junk counts as starting stack.
 * Returns false if something was pushed off the top (the player loses).
 */
export function riseRow(grid: Grid, rng: Rng, gaps: number, iceChance = 0): boolean {
  const cols = grid[0].length;
  const overflow = grid[0].some((cell) => cell !== null);
  grid.shift();
  const holes = new Set(shuffle(rng, [...Array(cols).keys()]).slice(0, Math.max(1, gaps)));
  const row: (BoardCell | null)[] = [];
  for (let c = 0; c < cols; c++) {
    row.push(
      holes.has(c)
        ? null
        : { color: randInt(rng, COLOR_COUNT), prefilled: true, ice: rng() < iceChance || undefined },
    );
  }
  grid.push(row);
  return !overflow;
}

/** Slides one row a cell left (-1) or right (+1), wrapping round the edge. */
export function windShift(grid: Grid, row: number, dir: 1 | -1): void {
  const line = grid[row];
  if (dir === 1) line.unshift(line.pop()!);
  else line.push(line.shift()!);
}

/** Picks a row that has some blocks in it, for wind to blow. */
export function pickWindRow(grid: Grid, rng: Rng): number | null {
  const rows = grid
    .map((line, r) => (line.some((c) => c) && line.some((c) => !c) ? r : -1))
    .filter((r) => r >= 0);
  return rows.length ? rows[randInt(rng, rows.length)] : null;
}

/**
 * Blocks the player placed fall straight down as far as they can.
 * The original stack stays put. Returns how many blocks moved.
 */
export function quakeDrop(grid: Grid): number {
  let moved = 0;
  const rows = grid.length;
  for (let c = 0; c < grid[0].length; c++) {
    for (let r = rows - 2; r >= 0; r--) {
      const cell = grid[r][c];
      if (!cell || cell.prefilled) continue;
      let to = r;
      while (to + 1 < rows && grid[to + 1][c] === null) to++;
      if (to !== r) {
        grid[to][c] = cell;
        grid[r][c] = null;
        moved++;
      }
    }
  }
  return moved;
}
