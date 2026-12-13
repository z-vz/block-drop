import { describe, expect, it } from 'vitest';
import { canPlace, clearRows, countPrefilled, emptyGrid, fitsAnywhere, fullRows, stamp } from './board';
import { Game } from './game';
import { LEVELS, buildStartGrid } from './levels';
import { PIECES, pickDef } from './pieces';
import { createRng } from './rng';

const byId = (id: string) => PIECES.find((p) => p.id === id)!;

describe('board', () => {
  it('rejects placements off the board or on blocks', () => {
    const g = emptyGrid(4, 4);
    expect(canPlace(g, byId('i4-h'), 0, 0)).toBe(true);
    expect(canPlace(g, byId('i4-h'), 0, 1)).toBe(false);
    stamp(g, byId('dot'), 2, 2, 0);
    expect(canPlace(g, byId('sq2'), 1, 1)).toBe(false);
  });

  it('clears full rows and drops everything above as whole rows', () => {
    const g = emptyGrid(4, 3);
    // row 1 has a floating block over a hole; row 3 is full
    g[1][0] = { color: 1, prefilled: false };
    g[3] = [0, 1, 2].map(() => ({ color: 0, prefilled: true }));
    const rows = fullRows(g);
    expect(rows).toEqual([3]);
    expect(clearRows(g, rows)).toBe(3);
    // the block moved down exactly one row, not to the floor
    expect(g[2][0]).not.toBeNull();
    expect(g[3][0]).toBeNull();
    expect(g[0].every((c) => c === null)).toBe(true);
  });
});

describe('levels', () => {
  it('every prefilled row has at least one gap and boards are repeatable', () => {
    for (const lvl of LEVELS) {
      const g = buildStartGrid(lvl);
      expect(fullRows(g)).toEqual([]);
      expect(countPrefilled(g)).toBeGreaterThan(0);
      expect(buildStartGrid(lvl)).toEqual(g);
      // stack never goes above half the board
      expect(lvl.prefillRows).toBeLessThanOrEqual(lvl.rows / 2);
    }
  });

  it('cuts piece-shaped holes of 4+ blocks into the stack', () => {
    for (const lvl of LEVELS) {
      const g = buildStartGrid(lvl);
      const top = lvl.rows - lvl.prefillRows;
      const seen = new Set<string>();
      const sizes: number[] = [];
      for (let r = top; r < lvl.rows; r++)
        for (let c = 0; c < lvl.cols; c++) {
          if (g[r][c] || seen.has(`${r},${c}`)) continue;
          let size = 0;
          const stack = [[r, c]];
          seen.add(`${r},${c}`);
          while (stack.length) {
            const [cr, cc] = stack.pop()!;
            size++;
            for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const nr = cr + dr, nc = cc + dc, k = `${nr},${nc}`;
              if (nr < top || nr >= lvl.rows || nc < 0 || nc >= lvl.cols) continue;
              if (g[nr][nc] || seen.has(k)) continue;
              seen.add(k);
              stack.push([nr, nc]);
            }
          }
          sizes.push(size);
        }
      expect(sizes.filter((s) => s >= 4).length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('game', () => {
  it('deals three pieces and refills once all are used', () => {
    const game = new Game(LEVELS[0], 42);
    expect(game.tray.filter(Boolean)).toHaveLength(3);
    for (let i = 0; i < 3; i++) {
      const piece = game.tray[i]!;
      let placed = false;
      for (let r = 0; r < 8 && !placed; r++)
        for (let c = 0; c < game.level.cols && !placed; c++)
          if (game.canPlaceAt(i, r, c)) placed = game.place(i, r, c).ok;
      expect(placed).toBe(true);
      expect(piece).toBeTruthy();
    }
    expect(game.tray.filter(Boolean)).toHaveLength(3);
  });

  it('tier odds match the level settings', () => {
    const rng = createRng(7);
    const counts = [0, 0, 0, 0, 0];
    const N = 20000;
    for (let i = 0; i < N; i++) counts[pickDef(rng, PIECES, LEVELS[0].tierOdds).tier - 1]++;
    LEVELS[0].tierOdds.forEach((pct, i) => {
      expect(Math.abs((counts[i] / N) * 100 - pct)).toBeLessThan(1.5);
    });
  });

  it('always deals at least one piece that fits, even on a crowded board', () => {
    const game = new Game(LEVELS[3], 5);
    // leave a single empty cell on the board
    for (let r = 0; r < game.level.rows; r++)
      for (let c = 0; c < game.level.cols; c++) game.grid[r][c] = { color: 0, prefilled: false };
    game.grid[0][0] = null;
    for (let i = 0; i < 50; i++) {
      (game as unknown as { dealTray(): void }).dealTray();
      expect(game.tray.some((p) => p && fitsAnywhere(game.grid, p.def))).toBe(true);
    }
  });

  it('wins when all prefilled blocks are cleared', () => {
    const game = new Game(
      { ...LEVELS[0], prefillRows: 1, emptyShare: 0.1, holeOdds: [100, 0, 0, 0, 0] },
      1,
    );
    const bottom = game.level.rows - 1;
    const gap = game.grid[bottom].findIndex((c) => c === null);
    game.tray[0] = { def: byId('dot'), color: 0, uid: 999 };
    const res = game.place(0, bottom, gap);
    expect(res.clearedRows).toEqual([bottom]);
    expect(game.prefilledLeft).toBe(0);
    expect(game.status).toBe('won');
  });
});
