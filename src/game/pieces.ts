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
  /** How likely this shape is within its tier (1 = normal). */
  weight: number;
}

export interface Piece {
  def: PieceDef;
  color: number;
  /** Unique per dealt piece so the UI can track it. */
  uid: number;
}

// T, U and plus shapes are much rarer than the traditional shapes.
const RARE = 0.25;

function shape(id: string, tier: Tier, rows: string[], weight = 1): PieceDef {
  const cells: Cell[] = [];
  rows.forEach((line, r) => {
    [...line].forEach((ch, c) => {
      if (ch === '#') cells.push([r, c]);
    });
  });
  return { id, cells, tier, weight };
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
  shape('t-down', 3, ['###', '.#.'], RARE),
  shape('t-up', 3, ['.#.', '###'], RARE),

  // Tier 4 — Awkward
  shape('l-a', 4, ['#.', '#.', '##']),
  shape('l-b', 4, ['.#', '.#', '##']),
  shape('l-c', 4, ['###', '#..']),
  shape('l-d', 4, ['###', '..#']),
  shape('s-h', 4, ['.##', '##.']),
  shape('z-h', 4, ['##.', '.##']),
  shape('u-up', 4, ['#.#', '###'], RARE),
  shape('u-down', 4, ['###', '#.#'], RARE),
  shape('u-left', 4, ['##', '#.', '##'], RARE),
  shape('u-right', 4, ['##', '.#', '##'], RARE),
  shape('plus', 4, ['.#.', '###', '.#.'], RARE),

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

/** Percent chance of each tier: [Tiny, Small, Medium, Awkward, Big]. */
export type TierOdds = [number, number, number, number, number];

/** Picks a tier by the odds, then a random piece from that tier. */
export function pickDef(rng: () => number, pool: PieceDef[], odds: TierOdds): PieceDef {
  const tiers = ([1, 2, 3, 4, 5] as Tier[]).filter((t) => pool.some((p) => p.tier === t));
  const weights = tiers.map((t) => odds[t - 1]);
  const total = weights.reduce((a, b) => a + b, 0);
  let tier: Tier;
  if (total <= 0) {
    tier = tiers[Math.floor(rng() * tiers.length)];
  } else {
    let roll = rng() * total;
    let i = 0;
    while (i < tiers.length - 1 && roll >= weights[i]) roll -= weights[i++];
    tier = tiers[i];
  }
  const inTier = pool.filter((p) => p.tier === tier);
  let pick = rng() * inTier.reduce((a, p) => a + p.weight, 0);
  for (const p of inTier) {
    if ((pick -= p.weight) < 0) return p;
  }
  return inTier[inTier.length - 1];
}
