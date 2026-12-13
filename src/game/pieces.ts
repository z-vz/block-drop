/**
 * Pieces never rotate, so every orientation we want is listed as its own shape.
 * Each shape is a list of [row, col] offsets from its top-left corner.
 */
export type Cell = readonly [number, number];

export interface PieceDef {
  id: string;
  cells: readonly Cell[];
  /** Rough size class, used to make early levels hand out smaller pieces. */
  size: 'small' | 'medium' | 'large';
}

export interface Piece {
  def: PieceDef;
  color: number;
  /** Unique per dealt piece so the UI can track it. */
  uid: number;
}

function shape(id: string, rows: string[]): PieceDef {
  const cells: Cell[] = [];
  rows.forEach((line, r) => {
    [...line].forEach((ch, c) => {
      if (ch === '#') cells.push([r, c]);
    });
  });
  const size = cells.length <= 2 ? 'small' : cells.length <= 4 ? 'medium' : 'large';
  return { id, cells, size };
}

export const PIECES: PieceDef[] = [
  shape('dot', ['#']),
  shape('dom-h', ['##']),
  shape('dom-v', ['#', '#']),
  shape('i3-h', ['###']),
  shape('i3-v', ['#', '#', '#']),
  shape('i4-h', ['####']),
  shape('i4-v', ['#', '#', '#', '#']),
  shape('i5-h', ['#####']),
  shape('sq2', ['##', '##']),
  shape('corner-a', ['##', '#.']),
  shape('corner-b', ['##', '.#']),
  shape('corner-c', ['#.', '##']),
  shape('corner-d', ['.#', '##']),
  shape('l-a', ['#.', '#.', '##']),
  shape('l-b', ['.#', '.#', '##']),
  shape('l-c', ['###', '#..']),
  shape('l-d', ['###', '..#']),
  shape('t-down', ['###', '.#.']),
  shape('t-up', ['.#.', '###']),
  shape('s-h', ['.##', '##.']),
  shape('z-h', ['##.', '.##']),
  shape('sq3', ['###', '###', '###']),
];

export function pieceBounds(def: PieceDef): { rows: number; cols: number } {
  let rows = 0;
  let cols = 0;
  for (const [r, c] of def.cells) {
    rows = Math.max(rows, r + 1);
    cols = Math.max(cols, c + 1);
  }
  return { rows, cols };
}

export const COLOR_COUNT = 6;
