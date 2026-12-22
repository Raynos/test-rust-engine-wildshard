import type { Game } from '../../../cuts/types.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { PADS } from '../layout.ts';
import { pixelText } from '../props.ts';
import { CREAM, ORANGE, PAINT, TH, chevron, dashes, hatch } from './park-paint.ts';

/**
 * The Physics Yard's floor paint: what a test yard marks on its plate so a load can be placed and
 * a distance read off.
 *
 *   a bracketed bay where each of the three heavy crates is kept
 *   a dashed lane from the stock to each crate plate, chevrons toward the plate
 *   a hatched keep-clear box in front of the lock-up's gate
 *   a ruler down the south edge: a tick a metre, a long tick and a figure every five
 *   a survey cross every five metres across the plate, on the ruler's own stations
 *
 * Paint is 2 cm of flat colour with no collider: a pushed crate slides over it.
 */
const P = PADS.physics;
/** the ruler's zero (the east end of the plate) and the edge it runs along */
const RULE = { x0: -126, len: 25, z: -108.15 };

/** Four corner brackets round a square of side s. */
function bay(g: Geo, y: number, x: number, z: number, s: number, color: number) {
  const h = s / 2, L = s * 0.3, w = 0.18;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.box(L, TH, w, { at: [x + sx * (h - L / 2), y + TH / 2, z + sz * h], color, ...PAINT });
    g.box(w, TH, L, { at: [x + sx * h, y + TH / 2, z + sz * (h - L / 2)], color, ...PAINT });
  }
}
/** Flat lettering read by someone looking across the plate toward the south edge. */
function flat(g: Geo, y: number, x: number, z: number, text: string, cell: number, color = CREAM) {
  g.at(x, y + TH, z, 0, () => { g.rotateX(-Math.PI / 2); pixelText(g, text, cell, { color, layer: T.FLAT, depth: TH }); });
}

export function build(game: Game) {
  const y = P.y + 0.05;
  const g = game.chunks.solid(-141, -100);
  // where the three heavy crates are kept
  for (const [x, z] of [[-143.5, -94.7], [-142.5, -100.5], [-138.6, -97.4]]) bay(g, y, x, z, 1.9, CREAM);
  // a lane from the stock to each crate plate
  for (const z of [-94.2, -101.2]) {
    for (const s of [-1, 1]) dashes(g, y, -144.9, -150.4, z + s * 1.05, CREAM, 0.16, 0.7, 0.5);
    for (const x of [-146.2, -147.4]) chevron(g, y, x, z, ORANGE, 0.9);
  }
  // keep clear of the gate's swing
  hatch(g, y, -156.2, -154.6, -102.1, -97.9, ORANGE);
  // the ruler
  g.box(RULE.len, TH, 0.12, { at: [RULE.x0 - RULE.len / 2, y + TH / 2, RULE.z], color: CREAM, ...PAINT });
  for (let m = 0; m <= RULE.len; m++) {
    const five = m % 5 === 0, L = five ? 0.6 : 0.28;
    g.box(five ? 0.16 : 0.1, TH, L, { at: [RULE.x0 - m, y + TH / 2, RULE.z + L / 2], color: CREAM, ...PAINT });
    if (five) flat(g, y, RULE.x0 - m, RULE.z + 1.15, String(m), 0.09);
  }
  flat(g, y, RULE.x0 - RULE.len - 1.3, RULE.z + 1.15, 'M', 0.09, ORANGE);
  // survey crosses on the five-metre stations, clear of the gear, the plates and the crate bays
  const keep: Array<[number, number, number]> = [[-136, -100, 3.2], [-152, -94.2, 2.4], [-152, -101.2, 2.4], [-143.5, -94.7, 1.8], [-142.5, -100.5, 1.8], [-138.6, -97.4, 1.8], [-155.4, -100, 2.6]];
  for (let m = 0; m <= 30; m += 5) for (const z of [-93, -98, -103]) {
    const x = RULE.x0 - m;
    if (keep.some(([kx, kz, r]) => Math.hypot(x - kx, z - kz) < r)) continue;
    g.box(0.9, TH, 0.14, { at: [x, y + TH / 2, z], color: CREAM, ...PAINT });
    g.box(0.14, TH, 0.9, { at: [x, y + TH / 2, z], color: CREAM, ...PAINT });
  }
}
