import { describe, expect, it } from 'vitest';
import { blastCells, canPlace, clearRows, countPrefilled, emptyGrid, fitsAnywhere, fullRows, stamp } from './board';
import { Game } from './game';
import { LEVELS, buildStartGrid } from './levels';
import { PIECES, pickDef } from './pieces';
import { createRng } from './rng';
import { quakeDrop, riseRow, windShift } from './events';

const byId = (id: string) => PIECES.find((p) => p.id === id)!;
const NOMODS = { events: [], ice: false, gold: false };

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
    const game = new Game(LEVELS[0], 42, NOMODS);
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
    const game = new Game(LEVELS[3], 5, NOMODS);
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
      { ...LEVELS[0], prefillRows: 1, emptyShare: 0.1, holeOdds: [100, 0, 0, 0, 0], tinyHoles: 0, bombs: 0, rockets: 0 },
      1,
      NOMODS,
    );
    const bottom = game.level.rows - 1;
    const gap = game.grid[bottom].findIndex((c) => c === null);
    game.tray[0] = { def: byId('dot'), color: 0, uid: 999 };
    const res = game.place(0, bottom, gap);
    expect(res.clearedRows).toBe(1);
    expect(game.prefilledLeft).toBe(0);
    expect(game.status).toBe('won');
  });
});

describe('bombs and rockets', () => {
  const plain = { ...LEVELS[0], prefillRows: 0, emptyShare: 0, tinyHoles: 0, bombs: 0, rockets: 0 };

  it('blasted cells let the blocks above drop down in that column', () => {
    const g = emptyGrid(4, 2);
    g[0][0] = { color: 1, prefilled: false };
    g[2][0] = { color: 2, prefilled: false };
    g[3][0] = { color: 3, prefilled: false };
    blastCells(g, [[2, 0]]);
    expect(g[0][0]).toBeNull();
    expect(g[1][0]?.color).toBe(1); // dropped one row, keeping its gap below
    expect(g[2][0]).toBeNull();
    expect(g[3][0]?.color).toBe(3);
  });

  it('a rocket in a cleared row wipes its column', () => {
    const game = new Game(plain, 3, NOMODS);
    const { rows, cols } = game.level;
    for (let r = rows - 5; r < rows; r++) game.grid[r][4] = { color: 0, prefilled: true };
    for (let c = 0; c < cols; c++) if (c !== 0) game.grid[rows - 1][c] = { color: 0, prefilled: true };
    game.grid[rows - 1][4] = { color: 0, prefilled: true, power: 'rocket' };
    game.tray[0] = { def: PIECES.find((p) => p.id === 'dot')!, color: 0, uid: 1 };
    const res = game.place(0, rows - 1, 0);
    expect(res.effects.map((e) => e.kind)).toEqual(['rows', 'rocket']);
    for (let r = 0; r < rows; r++) expect(game.grid[r][4]).toBeNull();
  });

  it('clearing 2, 3 and 4 rows at once sets off a rocket, bomb and ultra bomb', () => {
    for (const [n, kind] of [[2, 'rocket'], [3, 'bomb'], [4, 'ultra']] as const) {
      const game = new Game(plain, 9, NOMODS);
      const { rows, cols } = game.level;
      // a few blocks for the reward to hit
      game.grid[2][2] = { color: 0, prefilled: true };
      for (let r = rows - n; r < rows; r++)
        for (let c = 1; c < cols; c++) game.grid[r][c] = { color: 0, prefilled: false };
      game.tray[0] = { def: PIECES.find((p) => p.id === (n === 2 ? 'dom-v' : n === 3 ? 'i3-v' : 'i4-v'))!, color: 0, uid: 1 };
      const res = game.place(0, rows - n, 0);
      expect(res.clearedRows).toBe(n);
      expect(res.effects[1]?.kind).toBe(kind);
    }
  });

  it('every level hides the right number of bombs and rockets', () => {
    for (const lvl of LEVELS) {
      const g = buildStartGrid(lvl);
      const flat = g.flat();
      expect(flat.filter((c) => c?.power === 'bomb')).toHaveLength(lvl.bombs);
      expect(flat.filter((c) => c?.power === 'rocket')).toHaveLength(lvl.rockets);
    }
  });
});

describe('board events', () => {
  const plain = { ...LEVELS[0], prefillRows: 0, emptyShare: 0, tinyHoles: 0, bombs: 0, rockets: 0 };

  it('rising floor pushes a junk row up and loses if the stack hits the top', () => {
    const g = emptyGrid(3, 4);
    g[2][0] = { color: 0, prefilled: false };
    expect(riseRow(g, createRng(1), 1)).toBe(true);
    expect(g[1][0]).not.toBeNull(); // old block moved up
    expect(g[2].filter(Boolean)).toHaveLength(3); // new junk row with 1 gap
    expect(g[2].every((c) => !c || c.prefilled)).toBe(true);
    g[0][1] = { color: 0, prefilled: true };
    expect(riseRow(g, createRng(2), 1)).toBe(false);
  });

  it('wind slides a row and wraps it round the edge', () => {
    const g = emptyGrid(1, 4);
    g[0][3] = { color: 5, prefilled: false };
    windShift(g, 0, 1);
    expect(g[0][0]?.color).toBe(5);
    windShift(g, 0, -1);
    expect(g[0][3]?.color).toBe(5);
  });

  it('earthquake drops placed blocks but not the starting stack', () => {
    const g = emptyGrid(4, 1);
    g[0][0] = { color: 1, prefilled: false };
    g[1][0] = { color: 2, prefilled: true }; // floating stack block stays
    quakeDrop(g);
    expect(g[0][0]?.color).toBe(1); // sitting on the stack block, can't fall
    expect(g[1][0]?.color).toBe(2);
    const h = emptyGrid(4, 1);
    h[0][0] = { color: 1, prefilled: false };
    quakeDrop(h);
    expect(h[3][0]?.color).toBe(1);
  });

  it('ice needs two clears', () => {
    const game = new Game(plain, 4, NOMODS);
    const { rows, cols } = game.level;
    for (let c = 1; c < cols; c++) game.grid[rows - 1][c] = { color: 0, prefilled: true };
    game.grid[rows - 1][5] = { color: 0, prefilled: true, ice: true };
    game.tray[0] = { def: byId('dot'), color: 0, uid: 1 };
    game.place(0, rows - 1, 0);
    // row stays, only the cracked ice block is left
    expect(game.grid[rows - 1].filter(Boolean)).toHaveLength(1);
    expect(game.grid[rows - 1][5]?.ice).toBeFalsy();
  });

  it('gold fires a free rocket when cleared', () => {
    const game = new Game(plain, 4, NOMODS);
    const { rows, cols } = game.level;
    game.grid[3][3] = { color: 0, prefilled: true }; // something for the rocket to hit
    for (let c = 1; c < cols; c++) game.grid[rows - 1][c] = { color: 0, prefilled: true };
    game.grid[rows - 1][2] = { color: 0, prefilled: true, gold: true };
    game.tray[0] = { def: byId('dot'), color: 0, uid: 1 };
    const res = game.place(0, rows - 1, 0);
    expect(res.effects.map((e) => e.kind)).toContain('rocket');
  });

  it('events count down and fire on schedule', () => {
    const lvl = { ...plain, events: { min: 0, max: 0, every: { rising: 2, wind: 9, quake: 9 } } };
    const game = new Game(lvl, 4, { events: ['rising'], ice: false, gold: false });
    game.grid[15][5] = { color: 0, prefilled: true }; // so the level isn't instantly won
    game.prefilledLeft = 1;
    game.tray = [0, 1, 2].map((i) => ({ def: byId('dot'), color: 0, uid: i }));
    expect(game.place(0, 0, 0).effects.map((e) => e.kind)).not.toContain('rising');
    expect(game.place(1, 0, 2).effects.map((e) => e.kind)).toContain('rising');
    expect(game.countdown.rising).toBe(2);
  });
});
