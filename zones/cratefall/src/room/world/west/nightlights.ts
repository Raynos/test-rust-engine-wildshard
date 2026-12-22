import * as THREE from 'three';
import type { Game } from '../../../cuts/types.ts';
import type { Geo } from '../../gfx/geo.ts';
import { addPool } from '../../gfx/lighting.ts';
import { T } from '../../gfx/textures.ts';
import { PADS } from '../layout.ts';
import { TRACK } from './kitB.ts';

/**
 * The west after dark. Each course keeps its own light, so at midnight the yards read as different
 * places and not one blue field (docs/LOOK.md, "Night in the west"):
 *
 *   Weapon Range     amber floods down the lanes
 *   Physics Yard     cold white work lights
 *   Climb Yard       warm white on the wall
 *   Movers Run       the coolant's teal
 *   Hoverboard Park  white stadium floods down both long sides
 *   Grapple Course   pale blue
 *   Riding Course    a ring of low amber lanterns round the lake
 *
 * A flood is a mast with a bank of lit lamp heads. The lamp bake turns any glowing face into a
 * lantern's worth of light; a flood throws far more than its lit face is worth, so each mast also
 * registers the pool it throws, some metres into the yard (`addPool`: ground light only). The masts stand just outside each
 * yard's edge and have no collider: nothing here can stop a run.
 */
const IRON = 0x30353d;
/** the pool one flood mast throws: its strength (a street lantern is 0.6), how far into the yard it is centred, its radius, the height it is baked from */
const THROW = 24, INTO = 9, REACH = 34, FROM = 14;
const _c = new THREE.Color();

/** A flood mast at the builder's origin, its heads facing +Z and tipped down at the yard. */
function floodMast(g: Geo, h: number, color: number, heads = 2) {
  g.cylUp(0.16, 0.22, 0.5, 8, { layer: T.CONCRETE, color: 0x8d8a84, col: 'none' });
  g.cylUp(0.07, 0.11, h, 6, { at: [0, 0.4, 0], layer: T.METAL, color: IRON, col: 'none' });
  const w = 0.62 * heads;
  g.box(w + 0.3, 0.08, 0.08, { at: [0, h + 0.36, 0.06], layer: T.METAL, color: IRON, col: 'none' });
  for (let i = 0; i < heads; i++) {
    const x = (i - (heads - 1) / 2) * 0.62;
    g.push().translate(x, h + 0.1, 0.16).rotateX(0.62);
    g.box(0.5, 0.36, 0.2, { layer: T.METAL, color: IRON, col: 'none' });
    g.box(0.44, 0.3, 0.03, { at: [0, 0, 0.11], layer: T.FLAT, color, emit: 3, col: 'none' });
    g.pop();
  }
}

/** A knee-high track lantern. */
function trackLantern(g: Geo, color: number) {
  g.cylUp(0.07, 0.09, 0.7, 6, { layer: T.METAL, color: IRON, col: 'none' });
  g.cyl(0.14, 0.11, 0.26, 6, { at: [0, 0.84, 0], layer: T.FLAT, color, emit: 2.6, col: 'none' });
  g.cone(0.19, 0.1, 6, { at: [0, 1.03, 0], layer: T.METAL, color: IRON, col: 'none' });
}

type Side = 'x0' | 'x1' | 'z0' | 'z1';
/**
 * [pad, light colour, mast height, heads, masts as (side, how far along it 0..1), how far in its pools lie if not at INTO,
 *  the pool's own (height it is baked from, strength, radius) if not FROM, THROW, REACH]
 */
const YARDS: Array<[string, number, number, number, Array<[Side, number]>, number[]?, [number, number, number]?]> = [
  ['range', 0xffb866, 7.5, 2, [['x1', 0.3], ['x1', 0.72], ['z1', 0.5]]],
  ['physics', 0xd6ecff, 8.5, 3, [['x0', 0.5], ['x1', 0.5], ['z0', 0.5]]],
  ['climb', 0xffe0b4, 9, 3, [['x1', 0.3], ['x1', 0.7], ['z1', 0.45]]],
  ['movers', 0x7fe3cf, 7.5, 2, [['x0', 0.5], ['x1', 0.5], ['z1', 0.5]]],
  ['hover', 0xffd49a, 11, 3, [['z0', 0.2], ['z0', 0.5], ['z0', 0.8], ['z1', 0.2], ['z1', 0.5], ['z1', 0.8]], [9, 21, 33], [9, 34, 13]],
  ['grapple', 0xa9d4ff, 7.5, 2, [['x0', 0.5], ['x1', 0.5]]],
];

export function build(game: Game) {
  const { chunks, terrain } = game;
  const OUT = 1.4;
  for (const [id, color, h, heads, masts, into = [INTO], [from, power, reach] = [FROM, THROW, REACH]] of YARDS) {
    const p = PADS[id];
    if (!p) continue;
    for (const [side, t] of masts) {
      const alongX = side === 'z0' || side === 'z1';
      const x = alongX ? p.x0 + (p.x1 - p.x0) * t : side === 'x0' ? p.x0 - OUT : p.x1 + OUT;
      const z = alongX ? (side === 'z0' ? p.z0 - OUT : p.z1 + OUT) : p.z0 + (p.z1 - p.z0) * t;
      // turned to face the middle of the yard
      const ry = Math.atan2((p.x0 + p.x1) / 2 - x, (p.z0 + p.z1) / 2 - z);
      const g = chunks.solid(x, z);
      const y = terrain.h(x, z);
      g.at(x, y, z, ry, () => floodMast(g, h, color, heads));
      _c.setHex(color);
      for (const d of into) addPool(x + Math.sin(ry) * d, y + from, z + Math.cos(ry) * d, _c.r, _c.g, _c.b, power, reach);
    }
  }
  // the board park's far end: the drying shed's two lanterns light its deck and posts, and the kiln's stoking
  // mouth throws its fire out onto the slab, so at night the shed, the kiln and the cliff behind them are three
  // things and not one blue band
  {
    const sy = terrain.h(-116, 190);
    for (const dz of [-4.8, 4.8]) addPool(-116.2, sy + 3.6, 190.28 + dz, 1, 0.72, 0.42, 16, 9);
    addPool(-118.4, sy + 5.4, 190.28, 1, 0.74, 0.46, 9, 10);
    addPool(-113.6, terrain.h(-113.6, 174.8) + 1.1, 174.8, 1, 0.45, 0.16, 15, 7.5);
  }
  // the physics yard's lock-up: its amber sign and the three status lamps under it light the paving at the gate,
  // the one warm place in a yard of cold work lights
  addPool(-155.4, terrain.h(-155.4, -100) + 4.4, -100, 1, 0.66, 0.3, 16, 15);
  for (const [x, z] of [[-156.5, -112.5], [-121, -90]] as const) addPool(x, terrain.h(x, z) + 4.2, z, 1, 0.66, 0.3, 9, 11);
  // the board park's two lines: a knee-high lantern every ten metres, on alternate sides, each lighting its own
  // few metres of slab. The floods light the features; between them the slab was one moonlit blue.
  for (const lz of [170, 186.6]) for (let x = -34, k = 0; x >= -104; x -= 10, k++) {
    const z = lz + (k % 2 ? 2.7 : -2.7);
    if (Math.hypot(x + 50, z - 194.5) < 10) continue;                        // the ring keeps its floor
    const g = chunks.solid(x, z), y = terrain.h(x, z);
    g.at(x, y, z, 0, () => trackLantern(g, 0xffb866));
    addPool(x, y + 1.0, z, 1, 0.68, 0.36, 13, 7.5);
  }
  // the riding course: a lantern every 12 m on the outside of the track
  for (let i = 0; i < TRACK.length; i += 12) {
    const q = TRACK[i], x = q.x + q.dz * 3.4, z = q.z - q.dx * 3.4;
    const g = chunks.solid(x, z);
    g.at(x, terrain.h(x, z), z, 0, () => trackLantern(g, 0xffb866));
  }
}
