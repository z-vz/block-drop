/**
 * Pieces never rotate, so every orientation we want is listed as its own shape.
 * Each shape is a list of [row, col] offsets from its top-left corner.
 */
export type Cell = readonly [number, number];

/** 1 Tiny, 2 Small, 3 Medium, 4 Awkward, 5 Big. */
export type Tier = 1 | 2 | 3 | 4 | 5;
export const TIER_NAMES: Record<Tier, string> = {
  1: 'Tiny',
  2: 'Small',
  3: 'Medium',
  4: 'Awkward',
  5: 'Big',
};

export interface PieceDef {
  id: string;
  cells: readonly Cell[];
  tier: Tier;
}

export interface Piece {
  def: PieceDef;
  color: number;
  /** Unique per dealt piece so the UI can track it. */
  uid: number;
}

function shape(id: string, tier: Tier, rows: string[]): PieceDef {
  const cells: Cell[] = [];
  rows.forEach((line, r) => {
    [...line].forEach((ch, c) => {
      if (ch === '#') cells.push([r, c]);
    });
  });
  return { id, cells, tier };
}

export const PIECES: PieceDef[] = [
  // Tier 1 — Tiny
  shape('dot', 1, ['#']),
  shape('dom-h', 1, ['##']),
  shape('dom-v', 1, ['#', '#']),

  // Tier 2 — Small
  shape('i3-h', 2, ['###']),
  shape('i3-v', 2, ['#', '#', '#']),
  shape('corner-a', 2, ['##', '#.']),
  shape('corner-b', 2, ['##', '.#']),
  shape('corner-c', 2, ['#.', '##']),
  shape('corner-d', 2, ['.#', '##']),

  // Tier 3 — Medium
  shape('i4-h', 3, ['####']),
  shape('i4-v', 3, ['#', '#', '#', '#']),
  shape('sq2', 3, ['##', '##']),
  shape('t-down', 3, ['###', '.#.']),
  shape('t-up', 3, ['.#.', '###']),

  // Tier 4 — Awkward
  shape('l-a', 4, ['#.', '#.', '##']),
  shape('l-b', 4, ['.#', '.#', '##']),
  shape('l-c', 4, ['###', '#..']),
  shape('l-d', 4, ['###', '..#']),
  shape('s-h', 4, ['.##', '##.']),
  shape('z-h', 4, ['##.', '.##']),
  shape('u-up', 4, ['#.#', '###']),
  shape('u-down', 4, ['###', '#.#']),
  shape('u-left', 4, ['##', '#.', '##']),
  shape('u-right', 4, ['##', '.#', '##']),
  shape('plus', 4, ['.#.', '###', '.#.']),

  // Tier 5 — Big
  shape('i5-h', 5, ['#####']),
  shape('i5-v', 5, ['#', '#', '#', '#', '#']),
  shape('sq3', 5, ['###', '###', '###']),
  shape('rect-h', 5, ['###', '###']),
  shape('rect-v', 5, ['##', '##', '##']),
  shape('bigcorner-a', 5, ['###', '#..', '#..']),
  shape('bigcorner-b', 5, ['###', '..#', '..#']),
  shape('bigcorner-c', 5, ['#..', '#..', '###']),
  shape('bigcorner-d', 5, ['..#', '..#', '###']),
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
