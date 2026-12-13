import {
  blastCells,
  canPlace,
  clearRows,
  cloneGrid,
  countPrefilled,
  fitsAnywhere,
  fullRows,
  stamp,
  type Grid,
} from './board';
import { buildStartGrid, type LevelDef } from './levels';
import { COLOR_COUNT, PIECES, pickDef, type Piece, type PieceDef } from './pieces';
import { createRng, randInt, type Rng } from './rng';

export type Status = 'playing' | 'won' | 'lost';

export type BlastKind = 'bomb' | 'rocket' | 'ultra';

/** One step of what happened after a move, so the UI can animate it in order. */
export interface Effect {
  kind: 'rows' | BlastKind;
  /** Board just before this step. */
  before: Grid;
  /** Cells removed in this step. */
  cells: [number, number][];
  /** Where a blast came from, for drawing. */
  origin?: [number, number];
}

export interface PlaceResult {
  ok: boolean;
  clearedRows: number;
  points: number;
  effects: Effect[];
}

interface Trigger {
  kind: BlastKind;
  row: number;
  col: number;
}

const TRAY_SIZE = 3;
const LINE_POINTS = [0, 100, 300, 600, 1000, 1500];
const BLAST_POINTS_PER_BLOCK = 5;

/** What clearing several rows in one go earns you. */
const COMBO_REWARD: Record<number, BlastKind> = { 2: 'rocket', 3: 'bomb', 4: 'ultra' };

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
      return { ok: false, clearedRows: 0, points: 0, effects: [] };
    }
    stamp(this.grid, piece.def, row, col, piece.color);
    this.tray[trayIndex] = null;

    const before = this.score;
    this.score += piece.def.cells.length * 10;
    const { effects, clearedRows } = this.resolve();
    this.prefilledLeft = countPrefilled(this.grid);

    if (this.tray.every((p) => p === null)) this.dealTray();
    this.updateStatus();
    return { ok: true, clearedRows, points: this.score - before, effects };
  }

  /**
   * Clears full rows, then sets off any bombs/rockets that were in them plus
   * any combo reward, repeating until nothing else happens (chain reactions).
   */
  private resolve(): { effects: Effect[]; clearedRows: number } {
    const effects: Effect[] = [];
    const queue: Trigger[] = [];
    let clearedRows = 0;

    const clearFullRows = () => {
      const rows = fullRows(this.grid);
      if (!rows.length) return;
      const snapshot = cloneGrid(this.grid);
      const cells: [number, number][] = [];
      for (const r of rows) {
        for (let c = 0; c < this.grid[0].length; c++) {
          cells.push([r, c]);
          const power = this.grid[r][c]?.power;
          // rows below this one that are also clearing push it down
          const shift = rows.filter((x) => x > r).length;
          if (power) queue.push({ kind: power, row: r + shift, col: c });
        }
      }
      clearRows(this.grid, rows);
      effects.push({ kind: 'rows', before: snapshot, cells });
      clearedRows += rows.length;
      this.linesCleared += rows.length;
      this.score += LINE_POINTS[Math.min(rows.length, LINE_POINTS.length - 1)];
      const reward = COMBO_REWARD[Math.min(rows.length, 4)];
      if (reward) {
        const target = this.randomTarget();
        if (target) queue.push({ kind: reward, row: target[0], col: target[1] });
      }
    };

    clearFullRows();
    for (let guard = 0; queue.length && guard < 50; guard++) {
      const t = queue.shift()!;
      const cells = this.blastArea(t).filter(([r, c]) => this.grid[r][c]);
      if (!cells.length) continue;
      const snapshot = cloneGrid(this.grid);
      for (const [r, c] of cells) {
        const power = this.grid[r][c]?.power;
        if (power) queue.push({ kind: power, row: r, col: c });
      }
      blastCells(this.grid, cells);
      this.score += cells.length * BLAST_POINTS_PER_BLOCK;
      effects.push({ kind: t.kind, before: snapshot, cells, origin: [t.row, t.col] });
      clearFullRows();
    }
    return { effects, clearedRows };
  }

  private blastArea(t: Trigger): [number, number][] {
    const rows = this.grid.length;
    const cols = this.grid[0].length;
    const out: [number, number][] = [];
    if (t.kind === 'rocket') {
      for (let r = 0; r < rows; r++) out.push([r, t.col]);
      return out;
    }
    const reach = t.kind === 'ultra' ? 2 : 1;
    for (let r = t.row - reach; r <= t.row + reach; r++)
      for (let c = t.col - reach; c <= t.col + reach; c++)
        if (r >= 0 && r < rows && c >= 0 && c < cols) out.push([r, c]);
    return out;
  }

  /** A random starting-stack block (or any block if none are left). */
  private randomTarget(): [number, number] | null {
    const stack: [number, number][] = [];
    const any: [number, number][] = [];
    this.grid.forEach((line, r) =>
      line.forEach((cell, c) => {
        if (!cell) return;
        any.push([r, c]);
        if (cell.prefilled) stack.push([r, c]);
      }),
    );
    const pool = stack.length ? stack : any;
    return pool.length ? pool[randInt(this.rng, pool.length)] : null;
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
