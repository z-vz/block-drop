import {
  blastCells,
  canPlace,
  clearRows,
  cloneGrid,
  countPrefilled,
  fitsAnywhere,
  fullRows,
  stamp,
  type BoardCell,
  type Grid,
} from './board';
import { buildStartGrid, type LevelDef } from './levels';
import { pickWindRow, quakeDrop, riseRow, windShift, type EventKind } from './events';
import { COLOR_COUNT, PIECES, pickDef, type Piece, type PieceDef } from './pieces';
import { createRng, randInt, shuffle, type Rng } from './rng';

export type Status = 'playing' | 'won' | 'lost';

export type BlastKind = 'bomb' | 'rocket' | 'ultra';

/** What this play of the level got, picked at random at the start. */
export interface Mods {
  events: EventKind[];
  ice: boolean;
  gold: boolean;
}

/** One step of what happened after a move, so the UI can animate it in order. */
export interface Effect {
  kind: 'rows' | BlastKind | EventKind;
  /** For wind: which row and which way. */
  row?: number;
  dir?: 1 | -1;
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
  lostReason: 'stuck' | 'overflow' | null = null;
  readonly mods: Mods;
  /** Moves left until each active event fires. */
  countdown: Partial<Record<EventKind, number>> = {};
  /** The row wind will blow next, shown as a warning arrow. */
  windPlan: { row: number; dir: 1 | -1 } | null = null;
  private rng: Rng;
  private nextUid = 1;

  constructor(level: LevelDef, seed = Date.now(), mods?: Partial<Mods>) {
    this.level = level;
    this.rng = createRng(seed);
    this.grid = buildStartGrid(level);
    this.mods = { ...this.rollMods(), ...mods };
    this.placeSpecials();
    for (const e of this.mods.events) this.countdown[e] = level.events.every[e];
    this.prefilledLeft = countPrefilled(this.grid);
    this.dealTray();
  }

  /** Random events and special blocks for this play, within the level's settings. */
  private rollMods(): Mods {
    const { min, max } = this.level.events;
    const n = min + randInt(this.rng, max - min + 1);
    const all: EventKind[] = ['rising', 'wind', 'quake'];
    return {
      events: shuffle(this.rng, all).slice(0, n),
      ice: this.rng() < this.level.ice.chance,
      gold: this.rng() < this.level.gold.chance,
    };
  }

  private placeSpecials(): void {
    const spots: BoardCell[] = shuffle(
      this.rng,
      this.grid.flat().filter((c): c is BoardCell => !!c && c.prefilled && !c.power),
    );
    if (this.mods.gold) spots.splice(0, this.level.gold.count).forEach((c) => (c.gold = true));
    if (this.mods.ice) spots.splice(0, this.level.ice.count).forEach((c) => (c.ice = true));
  }

  /** Upcoming events, soonest first. */
  upcoming(): { kind: EventKind; in: number }[] {
    return (Object.entries(this.countdown) as [EventKind, number][])
      .map(([kind, n]) => ({ kind, in: n }))
      .sort((a, b) => a.in - b.in);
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
    const effects: Effect[] = [];
    const clearedRows = this.resolve(effects);
    this.tickEvents(effects);
    this.prefilledLeft = countPrefilled(this.grid);

    if (this.tray.every((p) => p === null)) this.dealTray();
    this.updateStatus();
    return { ok: true, clearedRows, points: this.score - before, effects };
  }

  /** Counts down each active event and fires the ones that reach zero. */
  private tickEvents(effects: Effect[]): void {
    for (const kind of this.mods.events) {
      const left = (this.countdown[kind] ?? 0) - 1;
      this.countdown[kind] = left;
      if (kind === 'wind' && left <= 2 && left > 0 && !this.windPlan) this.planWind();
      if (left > 0) continue;
      this.countdown[kind] = this.level.events.every[kind];
      this.fireEvent(kind, effects);
      this.resolve(effects);
    }
  }

  /** Fires one event right away (also used by tests). */
  fireEvent(kind: EventKind, effects: Effect[] = []): void {
    const snapshot = cloneGrid(this.grid);
    if (kind === 'rising') {
      const iceChance = this.mods.ice ? 0.15 : 0;
      if (!riseRow(this.grid, this.rng, this.level.risingGaps, iceChance)) {
        this.lostReason = 'overflow';
      }
      effects.push({ kind, before: snapshot, cells: [] });
    } else if (kind === 'wind') {
      if (!this.windPlan || !this.grid[this.windPlan.row].some((c) => c)) this.planWind();
      const plan = this.windPlan;
      this.windPlan = null;
      if (!plan) return;
      windShift(this.grid, plan.row, plan.dir);
      effects.push({ kind, before: snapshot, cells: [], row: plan.row, dir: plan.dir });
    } else {
      quakeDrop(this.grid);
      effects.push({ kind, before: snapshot, cells: [] });
    }
  }

  private planWind(): void {
    const row = pickWindRow(this.grid, this.rng);
    this.windPlan = row === null ? null : { row, dir: this.rng() < 0.5 ? -1 : 1 };
  }

  /**
   * Clears full rows, then sets off any bombs/rockets that were in them plus
   * any combo reward, repeating until nothing else happens (chain reactions).
   */
  private resolve(effects: Effect[]): number {
    const queue: Trigger[] = [];
    let clearedRows = 0;

    const clearFullRows = () => {
      const rows = fullRows(this.grid);
      if (!rows.length) return;
      const snapshot = cloneGrid(this.grid);
      const cells: [number, number][] = [];
      // Rows with ice don't disappear: the ice cracks, everything else goes.
      let goldHits = 0;
      const iceRows = rows.filter((r) => this.grid[r].some((c) => c?.ice));
      const normalRows = rows.filter((r) => !iceRows.includes(r));
      for (const r of rows) {
        // rows below this one that are removing push it down
        const shift = normalRows.filter((x) => x > r).length;
        for (let c = 0; c < this.grid[0].length; c++) {
          const b = this.grid[r][c]!;
          if (b.ice) {
            this.grid[r][c] = { ...b, ice: undefined };
            continue;
          }
          cells.push([r, c]);
          if (b.power) queue.push({ kind: b.power, row: r + shift, col: c });
          if (b.gold) goldHits++;
          if (iceRows.includes(r)) this.grid[r][c] = null;
        }
      }
      clearRows(this.grid, normalRows);
      // gold rewards aim at what's left after the clear
      for (let i = 0; i < goldHits; i++) this.queueReward('rocket', queue);
      effects.push({ kind: 'rows', before: snapshot, cells });
      clearedRows += rows.length;
      this.linesCleared += rows.length;
      this.score += LINE_POINTS[Math.min(rows.length, LINE_POINTS.length - 1)];
      const reward = COMBO_REWARD[Math.min(rows.length, 4)];
      if (reward) this.queueReward(reward, queue);
    };

    clearFullRows();
    for (let guard = 0; queue.length && guard < 50; guard++) {
      const t = queue.shift()!;
      const cells = this.blastArea(t).filter(([r, c]) => this.grid[r][c]);
      if (!cells.length) continue;
      const snapshot = cloneGrid(this.grid);
      let goldHits = 0;
      for (const [r, c] of cells) {
        const b = this.grid[r][c];
        if (b?.power) queue.push({ kind: b.power, row: r, col: c });
        if (b?.gold) goldHits++;
      }
      blastCells(this.grid, cells);
      for (let i = 0; i < goldHits; i++) this.queueReward('rocket', queue);
      this.score += cells.length * BLAST_POINTS_PER_BLOCK;
      effects.push({ kind: t.kind, before: snapshot, cells, origin: [t.row, t.col] });
      clearFullRows();
    }
    return clearedRows;
  }

  private queueReward(kind: BlastKind, queue: Trigger[]): void {
    const target = this.randomTarget();
    if (target) queue.push({ kind, row: target[0], col: target[1] });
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
    if (this.lostReason === 'overflow') {
      this.status = 'lost';
      return;
    }
    if (won) {
      this.status = 'won';
      return;
    }
    const anyFits = this.tray.some((p) => p && fitsAnywhere(this.grid, p.def));
    if (!anyFits) {
      this.status = 'lost';
      this.lostReason = 'stuck';
    }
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
