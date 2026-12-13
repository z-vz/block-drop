import {
  canPlace,
  clearRows,
  countPrefilled,
  fitsAnywhere,
  fullRows,
  stamp,
  type Grid,
} from './board';
import { buildStartGrid, type LevelDef, type TierOdds } from './levels';
import { COLOR_COUNT, PIECES, type Piece, type PieceDef, type Tier } from './pieces';
import { createRng, randInt, type Rng } from './rng';

export type Status = 'playing' | 'won' | 'lost';

export interface PlaceResult {
  ok: boolean;
  clearedRows: number[];
  points: number;
  /** The board just before full rows were removed, for the clear animation. */
  preClearGrid?: Grid;
}

const TRAY_SIZE = 3;
const LINE_POINTS = [0, 100, 300, 600, 1000, 1500];

/**
 * All game rules live here with no drawing code, so the same logic can run
 * in the browser now and inside a native wrapper later.
 */
export class Game {
  readonly level: LevelDef;
  grid: Grid;
  tray: (Piece | null)[] = [];
  score = 0;
  linesCleared = 0;
  prefilledLeft: number;
  status: Status = 'playing';
  private rng: Rng;
  private nextUid = 1;

  constructor(level: LevelDef, seed = Date.now()) {
    this.level = level;
    this.grid = buildStartGrid(level);
    this.prefilledLeft = countPrefilled(this.grid);
    this.rng = createRng(seed);
    this.dealTray();
  }

  canPlaceAt(trayIndex: number, row: number, col: number): boolean {
    const piece = this.tray[trayIndex];
    return !!piece && this.status === 'playing' && canPlace(this.grid, piece.def, row, col);
  }

  place(trayIndex: number, row: number, col: number): PlaceResult {
    const piece = this.tray[trayIndex];
    if (!piece || !this.canPlaceAt(trayIndex, row, col)) {
      return { ok: false, clearedRows: [], points: 0 };
    }
    stamp(this.grid, piece.def, row, col, piece.color);
    this.tray[trayIndex] = null;

    const cleared = fullRows(this.grid);
    const preClearGrid = cleared.length ? this.grid.map((line) => line.slice()) : undefined;
    this.prefilledLeft -= clearRows(this.grid, cleared);
    this.linesCleared += cleared.length;
    const points =
      piece.def.cells.length * 10 + LINE_POINTS[Math.min(cleared.length, LINE_POINTS.length - 1)];
    this.score += points;

    if (this.tray.every((p) => p === null)) this.dealTray();
    this.updateStatus();
    return { ok: true, clearedRows: cleared, points, preClearGrid };
  }

  private updateStatus(): void {
    const goal = this.level.goal;
    const won =
      (goal.type === 'clearPrefilled' && this.prefilledLeft === 0) ||
      (goal.type === 'score' && this.score >= goal.target) ||
      (goal.type === 'lines' && this.linesCleared >= goal.target);
    if (won) {
      this.status = 'won';
      return;
    }
    const anyFits = this.tray.some((p) => p && fitsAnywhere(this.grid, p.def));
    if (!anyFits) this.status = 'lost';
  }

  /**
   * Three independent random picks using the level's tier odds. If none of
   * them fits, one is swapped for a random piece that does fit, so the player
   * always has at least one move.
   */
  private dealTray(): void {
    const tray = Array.from({ length: TRAY_SIZE }, () => this.randomPiece());
    if (!tray.some((p) => fitsAnywhere(this.grid, p.def))) {
      const fitting = PIECES.filter((d) => fitsAnywhere(this.grid, d));
      if (fitting.length) {
        const slot = randInt(this.rng, TRAY_SIZE);
        // same tier odds, but only among pieces that fit
        tray[slot] = this.makePiece(pickDef(this.rng, fitting, this.level.tierOdds));
      }
    }
    this.tray = tray;
  }

  private randomPiece(): Piece {
    return this.makePiece(pickDef(this.rng, PIECES, this.level.tierOdds));
  }

  private makePiece(def: PieceDef): Piece {
    return { def, color: randInt(this.rng, COLOR_COUNT), uid: this.nextUid++ };
  }
}

/** Picks a tier by the odds, then a random piece from that tier. */
export function pickDef(rng: Rng, pool: PieceDef[], odds: TierOdds): PieceDef {
  const tiers = ([1, 2, 3, 4, 5] as Tier[]).filter((t) => pool.some((p) => p.tier === t));
  const weights = tiers.map((t) => odds[t - 1]);
  const total = weights.reduce((a, b) => a + b, 0);
  let tier: Tier;
  if (total <= 0) {
    tier = tiers[randInt(rng, tiers.length)];
  } else {
    let roll = rng() * total;
    let i = 0;
    while (i < tiers.length - 1 && roll >= weights[i]) roll -= weights[i++];
    tier = tiers[i];
  }
  const inTier = pool.filter((p) => p.tier === tier);
  return inTier[randInt(rng, inTier.length)];
}