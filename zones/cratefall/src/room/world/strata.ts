// engine2: this file stays as it was in the room at eef6244d. Not taken from V4, the rock beds: the room is about to cut its new ones again.
import * as THREE from 'three';
import { Rng } from '../core/util.ts';
import type { Game } from '../../cuts/types.ts';
import { T } from '../gfx/textures.ts';
import { jointBlock, mixHex } from './flora.ts';
import { HALF } from './layout.ts';
import { beyondH } from './vista/beyond.ts';

/**
 * Outcrops on the Slagworks' cliffs: beds of jointed rock standing proud of the face, course over course.
 *
 * The walls round the works are the zone's rim and the mountain behind it, 70 degrees and steeper, and from
 * the works floor each was one surface with a painted grain. A face that size wants a middle scale: ledges
 * that take the light on top and hold shade beneath. Each outcrop is a run of blocks lying on the strike,
 * broken along its joints, its top on the same bedding line as the painted shelves (terrain.ts),
 * so paint and stone agree. A face is found by walking the ground east, west, north and south and stopping
 * wherever it climbs steeply that way, so cliffs of every bearing carry them.
 *
 * None of it can be stood on: an outcrop is only set on the zone's own walls where the ground is out of a
 * player's reach, so it has no collider. (The far land carries none: on its coarser ground a bed sat proud.)
 */
const BED = 11, LIP = 0.88;
const Z0 = -70, Z1 = 246, X0 = 150, X1 = 318;
// (the wall's own stone: a bed is part of the face it stands out of. Paler and bluer, it was a slab laid against it)
const STONE = [0x6e695f, 0x655f56, 0x777166, 0x6a655c];

export function build(game: Game) {
  const t = game.terrain, r = new Rng(9091);
  const inZone = (x: number, z: number) => Math.abs(x) < HALF - 1 && Math.abs(z) < HALF - 1;
  const H = (x: number, z: number) => (inZone(x, z) ? t.h(x, z) : beyondH(x, z));
  const reach = (x: number, z: number) => inZone(x, z) && t.reachable(x, z);
  const strike = (x: number, z: number) => 2.6 * Math.sin(x * 0.021 + z * 0.013) + 3.1 * Math.sin(z * 0.017 - x * 0.009) + 0.13 * z - 0.08 * x;
  const size = new THREE.Vector3(), set: Array<[number, number, number]> = [];
  let n = 0;
  // walk from (x, z) in the direction (dx, dz); at each bedding line crossed on a face that climbs that way, an outcrop may stand
  const walk = (x0: number, z0: number, dx: number, dz: number, steps: number) => {
    let last = -1e9;
    for (let i = 0; i < steps; i++) {
      const x = x0 + dx * i, z = z0 + dz * i, y = H(x, z), y1 = H(x + dx, z + dz);
      if (y1 - y < 0.72) continue;                                          // only on a face (36 degrees and up)
      // and only where the face climbs this way more than across it: the other walks own the rest
      if (Math.abs(H(x - dz, z + dx) - H(x + dz, z - dx)) * 0.5 > (y1 - y) * 1.5) continue;
      const s = strike(x, z), q = Math.floor((y1 - s) / BED - LIP), lip = (q + LIP) * BED + s;
      if (lip < y || lip > y1 || lip - last < BED * 0.7 || lip < 9) continue;
      // not on a crest or a narrow peak: the wall must go on up behind it, or the bed hangs off it like a claw
      if (H(x + dx * 6, z + dz * 6) < lip + 3 || H(x + dx * 14, z + dz * 14) < lip + 5) continue;
      last = lip;
      if (r.next() > 0.8) continue;
      const f = (lip - y) / (y1 - y), px = x + dx * f, pz = z + dz * f;
      if (reach(px, pz)) continue;
      // (and only on the zone's own walls: on the far land's coarser ground a bed sits proud, and reads as a slab hung there)
      if (!inZone(px, pz)) continue;
      // near ground a player walks, only a bed well over their head
      const near = reach(px - dx * 6, pz - dz * 6) || reach(px - dx * 3 - dz * 5, pz - dz * 3 + dx * 5) || reach(px - dx * 3 + dz * 5, pz - dz * 3 - dx * 5);
      if (near && lip - H(px - dx * 6, pz - dz * 6) < 10) continue;
      if (set.some(([ax, ay, az]) => Math.hypot(ax - px, az - pz) < 11 && Math.abs(ay - lip) < 6)) continue;
      const far = inZone(px, pz) ? 1 : 1.25;
      // the hill must be there at both ends of the block, or it hangs in the air off a flank
      let len = r.range(10, 20) * far;
      const held = (e: number) => H(px + dx * 2 - dz * e, pz + dz * 2 + dx * e) >= lip - 1.5;
      while (len > 5 && !(held(len * 0.45) && held(-len * 0.45))) len *= 0.7;
      if (len <= 5) continue;
      set.push([px, lip, pz]);
      const tall = r.range(4.2, 6.8) * far, deep = r.range(6, 8.5) * far;
      const g = game.chunks.solid(Math.max(-HALF + 2, Math.min(px, HALF - 2)), Math.max(-HALF + 2, Math.min(pz, HALF - 2)));
      // the block's long side lies on the strike and its face looks down the slope; most of it is inside the hill
      const yaw = Math.atan2(-dx, -dz) + r.range(-0.1, 0.1), dip = r.range(-0.04, 0.04);
      g.mat(STONE[0], T.ROCK).uvScale(0.16).sway(0);
      g.at(px + dx * deep * 0.26, lip - tall * 0.92, pz + dz * deep * 0.26, yaw, () => {
        // a bed is not one slab: it is a run of blocks broken along its joints, each its own height and
        // depth, here and there one fallen away, and a second course set back on top of some of them
        const put = (u: number, y: number, w: number, h: number, d: number, back: number) => {
          size.set(w, h, d);
          g.add(jointBlock(r.int(0, 15), true), {
            at: [u, y, -back], rot: [dip + r.range(-0.04, 0.04), r.range(-0.16, 0.16), r.range(-0.04, 0.04)],
            color: mixHex(r.pick(STONE), 0x57524a, r.range(0, 0.34)), grad: 0.72, col: 'none',
          }, size);
          n++;
        };
        for (let u = -len / 2; u < len / 2 - 1.4;) {
          const w = Math.min(len / 2 - u, r.range(2.8, 5.4) * far);
          if (r.next() > 0.12) {
            const h = tall * r.range(0.72, 1.04), d = deep * r.range(0.72, 1);
            put(u + w / 2, 0, w * 1.12, h, d, (deep - d) * 0.5);
            if (r.next() < 0.42) put(u + w / 2 + r.range(-0.6, 0.6), h * 0.82, w * r.range(0.7, 0.95), tall * r.range(0.3, 0.5), d * 0.7, deep * 0.24);
          }
          u += w;
        }
      });
      // what has broken off a bed lies under it: stones a metre or so across, strewn down the slope from its foot.
      // (a face carrying only blocks of one size has one outline at every distance)
      for (let k = r.int(4, 8); k > 0; k--) {
        const f = r.range(deep * 0.6, deep * 0.6 + 7), u = r.range(-len * 0.5, len * 0.5);
        const tx = px - dx * f - dz * u, tz = pz - dz * f + dx * u;
        if (reach(tx, tz)) continue;
        const s = r.range(0.7, 1.9) * far;
        size.set(s * r.range(1, 1.6), s * r.range(0.6, 1), s * r.range(0.8, 1.2));
        g.add(jointBlock(r.int(0, 15), true), { at: [tx, H(tx, tz) - size.y * 0.3, tz], rot: [r.range(-0.3, 0.3), r.range(0, 6.28), r.range(-0.3, 0.3)], color: mixHex(r.pick(STONE), 0x57524a, r.range(0, 0.34)), grad: 0.72, col: 'none' }, size);
        n++;
      }
    }
  };
  for (let z = Z0; z <= Z1; z += r.range(7, 12)) { walk(X0, z, 1, 0, X1 - X0); walk(X1, z, -1, 0, X1 - X0); }
  for (let x = X0; x <= X1; x += r.range(7, 12)) { walk(x, Z0, 0, 1, Z1 - Z0); walk(x, Z1, 0, -1, Z1 - Z0); }
  STRATA.blocks = n;
}
/** what the last build set down */
export const STRATA = { blocks: 0 };
