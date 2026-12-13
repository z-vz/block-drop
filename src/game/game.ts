import {
  canPlace,
  clearRows,
  countPrefilled,
  fitsAnywhere,
  fullRows,
  stamp,
  type Grid,
} from './board';
import { buildStartGrid, type LevelDef } from './levels';
import { COLOR_COUNT, PIECES, type Piece, type PieceDef } from './pieces';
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

  private dealTray(): void {
    const attempts = this.level.friendlyDeals ? 40 : 1;
    let tray: Piece[] = [];
    for (let i = 0; i < attempts; i++) {
      tray = Array.from({ length: TRAY_SIZE }, () => this.randomPiece());
      if (tray.some((p) => fitsAnywhere(this.grid, p.def))) break;
    }
    this.tray = tray;
  }

  private randomPiece(): Piece {
    const def = pickDef(this.rng, this.level.pieceMix);
    return { def, color: randInt(this.rng, COLOR_COUNT), uid: this.nextUid++ };
  }
}

function pickDef(rng: Rng, mix: LevelDef['pieceMix']): PieceDef {
  const total = mix.small + mix.medium + mix.large;
  let roll = rng() * total;
  const size = roll < mix.small ? 'small' : (roll -= mix.small) < mix.medium ? 'medium' : 'large';
  const pool = PIECES.filter((p) => p.size === size);
  return pool[randInt(rng, pool.length)];
}
