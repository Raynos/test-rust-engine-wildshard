import type { Game } from '../../../cuts/types.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Rng } from '../../core/util.ts';
import { pixelText } from '../props.ts';
import { PARK } from './kitB.ts';

/**
 * The hoverboard park's floor paint: what a club lays on a slab so a rider can read the lines.
 *
 *   the jump line (z = 170)   cream dashes, an orange chevron run into each kicker
 *   the rail line (z = 187.5) teal dashes past the flat bar, the funbox and the snake
 *   a hatched box at the foot of each turn-around wall
 *   the name of each line stencilled where a rider drops in, and the club's ring on the open floor
 *
 * Paint is 2 cm of flat colour on the slab with no collider: the board rides straight over it.
 * Nothing is laid on the stone transfer road (z 177.65 to 181.48), the pipe or the bowl.
 */
export const CREAM = 0xe6dcc4, ORANGE = 0xc2733a, TEAL = 0x4f7f80, TH = 0.02;
export const PAINT = { layer: T.FLAT, col: 'none' } as const;

/** Dashes along x from x0 to x1 (x0 > x1: the lines run west). */
export function dashes(g: Geo, y: number, x0: number, x1: number, z: number, color: number, w = 0.16, len = 1.4, gap = 1.6, skip: Array<[number, number]> = []) {
  for (let x = x0; x - len >= x1; x -= len + gap) {
    if (skip.some(([a, b]) => x - len < a && x > b)) continue;
    g.box(len, TH, w, { at: [x - len / 2, y + TH / 2, z], color, ...PAINT });
  }
}
/** A chevron on the floor pointing west, its tip at (x, z). */
export function chevron(g: Geo, y: number, x: number, z: number, color: number, s = 1) {
  for (const side of [-1, 1])
    g.box(1.25 * s, TH, 0.2 * s, { at: [x + 0.42 * s, y + TH / 2, z + side * 0.42 * s], rot: [0, -side * 0.78, 0], color, ...PAINT });
}
/** A hatched rectangle: a border and diagonal bars. */
export function hatch(g: Geo, y: number, x0: number, x1: number, z0: number, z1: number, color: number) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  for (const s of [-1, 1]) {
    g.box(w, TH, 0.14, { at: [cx, y + TH / 2, cz + s * d / 2], color, ...PAINT });
    g.box(0.14, TH, d, { at: [cx + s * w / 2, y + TH / 2, cz], color, ...PAINT });
  }
  const n = Math.max(2, Math.round(d / 1.5));
  for (let i = 0; i < n; i++) g.box(w * 0.95, TH, 0.14, { at: [cx, y + TH / 2, z0 + (i + 0.5) * d / n], rot: [0, 0.35, 0], color, ...PAINT });
}
/** A word stencilled flat on the slab, read by a rider heading west. */
function stencil(g: Geo, y: number, x: number, z: number, text: string, color = CREAM, cell = 0.2) {
  g.at(x, y + TH, z, Math.PI / 2, () => { g.rotateX(-Math.PI / 2); pixelText(g, text, cell, { color, layer: T.FLAT, depth: TH }); });
}

export function build(game: Game) {
  const y = PARK.base;
  const g = game.chunks.solid((PARK.sx0 + PARK.sx1) / 2, (PARK.sz0 + PARK.sz1) / 2);
  // the jump line: dashes between the features (which stand on the slab and cover their own stretch)
  const jump: Array<[number, number]> = [[-43, -62], [-70, -91]];
  dashes(g, y, -38.6, -101, 170, CREAM, 0.18, 1.4, 1.6, jump);
  for (const x of [-40.4, -41.7, -43, -66.5, -68, -69.5]) chevron(g, y, x, 170, ORANGE);
  for (const z of [167.4, 172.6]) g.box(64, TH, 0.1, { at: [-67, y + TH / 2, z], color: CREAM, ...PAINT });
  hatch(g, y, -103.6, -101.4, 166.6, 173.4, ORANGE);
  hatch(g, y, -33.2, -31, 166.6, 173.4, ORANGE);
  stencil(g, y, -34.7, 170, 'JUMP LINE');
  // the rail line
  dashes(g, y, -31, -108, 185.4, TEAL, 0.16, 1.2, 1.8, [[-56, -78]]);
  for (const x of [-33, -53.6, -88.6]) chevron(g, y, x, 185.4, TEAL, 0.85);
  stencil(g, y, -30.4, 187, 'RAILS', TEAL);
  // drop-in marks for the two sunk pieces, clear of their lips
  stencil(g, y, -60.5, 199.4, 'HALF PIPE', CREAM, 0.17);
  stencil(g, y, -34.4, 201.8, 'BOWL', CREAM, 0.17);
  // the club's ring on the open floor between the rails and the bowl
  for (let i = 0; i < 28; i++) {
    const a = i * Math.PI * 2 / 28;
    g.box(0.5, TH, 0.16, { at: [-50 + 3.3 * Math.cos(a), y + TH / 2, 194.5 + 3.3 * Math.sin(a)], rot: [0, -a + Math.PI / 2, 0], color: i % 2 ? ORANGE : CREAM, ...PAINT });
  }
  stencil(g, y, -50.9, 194.5, 'BOARD', CREAM, 0.2);
  stencil(g, y, -49.1, 194.5, 'CLUB', ORANGE, 0.2);
  wear(g, y);
}

/**
 * Where the boards go, the slab shows it: long scorch streaks from the hover pads down each line, thickest on
 * the run-in to a feature and where riders brake after it, pale scrapes where a deck has touched down, and
 * the turning arcs round the club's ring. Thinner than the paint and under it; no collider.
 */
function wear(g: Geo, y: number) {
  const r = new Rng(5151), SCORCH = [0x6a6e73, 0x74777b, 0x62666b], SCRAPE = 0xb4b1a8;
  const streak = (x: number, z: number, len: number, w: number, yaw: number, color: number) =>
    g.box(len, 0.008, w, { at: [x, y + 0.004, z], rot: [0, yaw, 0], color, ...PAINT });
  // [line's z, east end, west end, how many, the x of the spots where traffic bunches]
  for (const [lz, x0, x1, n, hot] of [[170, -34, -100, 110, [-42, -62, -70, -91]], [186.6, -32, -106, 130, [-55, -66, -79, -90]]] as const) {
    for (let i = 0; i < n; i++) {
      // two in three streaks sit by a bunching spot; the rest anywhere on the line
      const x = r.next() < 0.66 ? r.pick(hot) + r.range(-5, 5) : r.range(x1, x0);
      const off = (r.next() + r.next() + r.next() - 1.5) * 1.5;
      const scrape = r.next() < 0.2;
      streak(x, lz + off, scrape ? r.range(0.4, 1.3) : r.range(1.6, 6.5), scrape ? r.range(0.025, 0.05) : r.range(0.03, 0.08), r.range(-0.05, 0.05) + off * 0.012, scrape ? SCRAPE : r.pick(SCORCH));
    }
  }
  // the run-in to a feature takes every rider on the line: a worn fan of dark tracks closing on it, pale scuffs
  // where decks touched down, and the drips a parked board leaves
  const DARK = [0x54585d, 0x5c6065, 0x4e5257];
  for (const [lz, hot] of [[170, [-42, -62, -70, -91]], [186.6, [-55, -66, -79, -90]]] as const) for (const hx of hot) {
    for (let i = 0; i < 26; i++) {
      const out = r.range(0.5, 8) * (r.next() < 0.5 ? 1 : -1), spread = 0.25 + Math.abs(out) * 0.16;
      const off = (r.next() + r.next() - 1) * spread;
      streak(hx + out, lz + off, r.range(1.4, 4.6), r.range(0.05, 0.13), -off * 0.05 * Math.sign(out), r.pick(DARK));
    }
    for (let i = 0; i < 9; i++) streak(hx + r.range(-6, 6), lz + r.range(-1.2, 1.2), r.range(0.18, 0.4), r.range(0.1, 0.22), r.range(-0.6, 0.6), SCRAPE);
    for (let i = 0; i < 5; i++) {
      const rad = r.range(0.1, 0.32);
      g.cyl(rad, rad, 0.006, 10, { at: [hx + r.range(-7, 7), y + 0.003, lz + r.range(-2.4, 2.4)], color: r.pick(DARK), ...PAINT });
    }
  }
  // riders cut from one line to the other across the open floor, and circle the ring
  for (let i = 0; i < 20; i++) {
    const a = r.range(0, Math.PI * 2), R = r.range(4.4, 8.5), arc = r.range(0.2, 0.5), steps = 6;
    for (let k = 0; k < steps; k++) {
      const t = a + (k / steps) * arc;
      streak(-50 + R * Math.cos(t), 194.5 + R * Math.sin(t), (R * arc) / steps + 0.08, 0.045, -t + Math.PI / 2, SCORCH[i % 3]);
    }
  }
}
