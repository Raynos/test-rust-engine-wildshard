import { ShapeUtils, Vector2 } from 'three';
import type { Physics } from '../../core/physics.ts';
import type { Rng } from '../../core/util.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Raw } from '../props.ts';
import { BRASS, CHALK, IRON, OAK } from './millwork.ts';

type Point = [number, number, number];
type Profile = [number, number][];
const beds = [0xa6a291, 0xbab49d, 0xada89a, 0xc3bba8, 0xa69e89];

/** A longitudinal section, taken from quarry floor to crown and back down the
 * spoil side. Separate fractures have different heights, strike and bedding. */
function fault(g: Geo, profile: Profile, z0: number, z1: number, lean: number, batter: number, seed: number) {
  const face = new Raw(g);
  const top = Math.max(...profile.map(p => p[1]));
  const ends = [z0, z1].map((z, side) => profile.map(([x, y], i): Point => {
    const rise = Math.max(0, y / top);
    const shift = side === 0 ? -batter : batter;
    // The outer flanks run out into a talus toe. The jagged diagonal joint
    // between neighbouring blocks is buried at the foot and exposed near the crown.
    return [x + side * 0.095 * Math.sin(i + seed), y,
    z + lean * rise + shift * (1 - rise) + 0.08 * Math.sin(i * 1.7 + seed + side)];
  }));
  const [near, far] = ends;
  const cap = ShapeUtils.triangulateShape(profile.map(([x, y]) => new Vector2(x, y)), []);
  for (const [a, b, c] of cap) {
    face.mat(beds[seed % beds.length], T.ROCK);
    face.flatTri(near[c], near[b], near[a], 0.16);
    face.flatTri(far[a], far[b], far[c], 0.16);
  }
  for (let i = 0; i < profile.length; i++) {
    const j = (i + 1) % profile.length;
    const cut = i === 1 || i === 4;
    face.mat(beds[(i + seed) % beds.length], T.ROCK);
    const uvStart = g.uv.length;
    face.flatQuad(near[i], near[j], far[j], far[i], cut ? 0.25 : 0.19 + (seed % 3) * 0.032);
    if (cut) {
      // The worked face cuts across the veins. Set its strike and origin
      // per fracture so the stone grain turns at a genuinely broken edge.
      const angle = 0.47 * (seed + 1), cos = Math.cos(angle), sin = Math.sin(angle);
      for (let uv = uvStart; uv < g.uv.length; uv += 2) {
        const u = g.uv[uv], v = g.uv[uv + 1];
        g.uv[uv] = u * cos - v * sin + 0.23 * i;
        g.uv[uv + 1] = u * sin + v * cos + 0.17 * seed;
      }
    }
    if (cut && profile[j][1] - profile[i][1] > 0.8) {
      // A partial fan of hand-tool scallops on a few dressed planes. Project
      // them onto the actual triangle so they stay embedded on skew cuts.
      const point = (u: number, v: number, offset: number): Point => {
        const a = near[i], b = far[j], c = v >= u ? near[j] : far[i];
        const t = Math.min(u, v), q = Math.abs(u - v);
        return [a[0] * (1 - t - q) + b[0] * t + c[0] * q + offset, a[1] * (1 - t - q) + b[1] * t + c[1] * q, a[2] * (1 - t - q) + b[2] * t + c[2] * q];
      };
      for (let tool = 0; tool < 4; tool++) {
        const u = .29 + tool * .052, v = .49 + Math.sin(seed + tool) * .029;
        const start = point(u, v, .008), nose = point(u + .047, v + .14 + Math.sin(tool) * .032, .008);
        face.mat(0x938e80, T.ROCK).flatTri(start, point(u + .011, v + .075, .022), nose, .4);
      }
    }
  }
}

export function quarryFace(g: Geo, physics: Physics, practice: boolean, h: number) {
  const vertex = g.pos.length / 3, first = g.idx.length;
  // East is the preserved hand plane. West is the worked-away back of the
  // quarry. The two ends show long, low benches and the break above each one.
  if (practice) {
    fault(g, [[1.17, -0.14], [1.23, .63], [1.01, 1.46], [1.18, 1.61], [1.10, 2.59], [1.15, h],
    [.03, h], [-.26, 2.86], [-.91, 2.69], [-1.23, 1.51], [-1.88, 1.35], [-2.27, -.14]], -2.08, -.48, .03, .39, 0);
    fault(g, [[1.13, -.14], [1.30, .39], [1.14, .88], [1.02, 2.07], [1.24, 2.23], [1.15, h],
    [-.49, h], [-1.03, 2.95], [-1.47, 2.72], [-1.64, 1.85], [-2.09, 1.37], [-2.55, -.14]], -.65, .85, -.06, .12, 3);
    fault(g, [[1.20, -.12], [1.30, .74], [1.08, 1.04], [1.18, 2.23], [1.05, 2.67], [1.14, h],
    [.32, h], [-.18, 2.95], [-.78, 2.83], [-.93, 1.84], [-1.65, 1.66], [-2.20, -.12]], .68, 1.94, .06, .39, 1);
    fault(g, [[.94, -.12], [.71, .70], [.42, 1.09], [-.25, 1.26], [-.72, .78], [-1.49, .63], [-1.76, -.12]], 2.02, 2.92, -.34, .28, 2);
  } else {
    fault(g, [[3.00, -.14], [3.03, 1.38], [2.83, 3.19], [3.04, 3.35], [2.82, 6.75], [3.02, 7.07], [2.92, h],
    [.11, h], [-.55, 8.58], [-1.46, 8.15], [-1.96, 5.11], [-3.50, 4.93], [-4.13, 2.14], [-5.63, 1.81], [-6.51, -.14]],
      -2.67, -1.22, -.06, .76, 2);
    fault(g, [[2.96, -.12], [3.10, .92], [2.83, 2.52], [2.94, 4.88], [3.06, 5.41], [2.83, 7.49], [3.01, h],
    [-1.24, h], [-1.86, 9.01], [-2.27, 6.75], [-3.35, 6.44], [-4.19, 3.21], [-5.38, 2.82], [-6.02, -.12]],
      -1.53, .60, .11, .18, 3);
    fault(g, [[2.99, -.14], [3.12, .64], [2.88, 1.92], [3.04, 2.04], [2.87, 4.53], [3.01, 4.71], [2.86, h],
    [.49, h], [-.05, 8.90], [-1.08, 8.63], [-1.71, 6.06], [-2.91, 5.93], [-3.58, 3.55], [-4.55, 3.21], [-5.72, -.14]],
      .44, 2.68, .02, .34, 0);
    // A shattered outside shoulder on the gallery approach makes a stepped
    // ascent around the corner. Its high end dies into the actual grab face.
    fault(g, [[2.99, -.14], [3.16, 1.20], [2.88, 3.42], [2.91, 6.06], [2.57, 6.67], [1.88, 6.52],
    [1.39, 4.46], [.36, 4.19], [-.23, 2.02], [-1.40, 1.79], [-2.20, -.14]], -4.15, -2.73, .60, .28, 1);
    fault(g, [[2.82, -.14], [2.69, 1.03], [2.01, 1.79], [1.05, 1.62], [.61, .85], [-.52, .67], [-1.07, -.14]],
      -5.25, -3.83, .24, .30, 4);
    fault(g, [[-1.00, -.14], [-1.09, 2.05], [-1.42, 3.65], [-2.34, 3.33], [-2.58, 2.27], [-3.60, 2.11], [-4.66, -.14]],
      2.73, 3.89, -.34, .24, 2);
  }
  // Match every walkable ledge, including the broken corners and sloping toes.
  physics.addTrimesh(new Float32Array(g.pos.slice(vertex * 3)), new Uint32Array(g.idx.slice(first).map(i => i - vertex)));
}

/** A cleft ledge with an embedded root, a chipped nose and a polished upper lip. */
function handLedge(g: Geo, x: number, y: number, width: number, thickness: number, tilt: number, shade: number) {
  g.at(x, y, 0, 0, () => {
    const r = new Raw(g).mat(shade, T.ROCK);
    const root: Point[] = [[-width / 2, 0, -.35], [-width * .18, thickness * .18, -.35], [width / 2, tilt, -.35]];
    const lip: Point[] = [[-width * .46, -.015, .09], [-width * .13, thickness * .13, .22], [width * .46, tilt - .03, .13]];
    const heel: Point[] = [[-width * .36, -thickness, -.31], [-width * .03, -thickness * 1.55, -.32], [width * .40, tilt - thickness, -.33]];
    for (let i = 0; i < 2; i++) {
      r.mat(shade, T.ROCK).flatQuad(root[i], lip[i], lip[i + 1], root[i + 1], .28);
      r.mat(0x97917d, T.ROCK).flatQuad(lip[i], heel[i], heel[i + 1], lip[i + 1], .39);
    }
    r.flatTri(root[0], heel[0], lip[0]); r.flatTri(root[2], lip[2], heel[2]);
  });
}

export function scrambleHolds(g: Geo, w: number, h: number, rng: Rng) {
  const practice = h < 4;
  // Hand-cut stances lead left, back across the joint, then right. Short
  // iron dogs finish the steep pitch where the seam runs out.
  const stances = practice
    ? [[-.28, .14, .36], [.18, .32, .30], [-.06, .53, .48], [.27, .71, .24], [-.22, .83, .33]]
    : [[-.28, .064, .32], [.13, .117, .21], [.25, .20, .34], [-.06, .258, .47], [-.28, .341, .26],
    [-.16, .425, .39], [.18, .475, .32], [.28, .56, .24], [.035, .634, .45], [-.24, .697, .33],
    [-.30, .78, .22], [-.02, .842, .37], [.23, .915, .30]];
  for (const [x, y, width] of stances) {
    handLedge(g, x * w, y * h, width * w, rng.range(.13, .24), rng.range(-.11, .13), rng.pick([CHALK, 0xbdb498, 0xb1aa94]));
  }
  for (const [x, y] of (practice ? [[-.20, .42], [.10, .77]] : [[.22, .32], [-.30, .53], [.17, .73], [-.12, .93]])) {
    for (const side of [-1, 1]) g.box(.052, .058, .43, { at: [x * w + side * .17, y * h, -.02], color: IRON, layer: T.METAL });
    g.cyl(.037, .037, .39, 8, { at: [x * w, y * h, .185], rot: [0, 0, Math.PI / 2], color: BRASS, layer: T.BRASS });
  }
}

/** Three sill beams bear on the flattened crest. The hanging ends are
 * braced back to individual sockets in the cut rear face. */
export function crestSills(g: Geo, deckY: number) {
  const wood = { color: OAK, layer: T.TIMBER, uvScale: .44 };
  for (const [z, back] of [[-2.20, -.28], [0, -1.53], [2.15, .12]]) {
    g.box(7.25, .34, .32, { at: [0, deckY - .39, z], ...wood });
    g.box(.52, .24, .48, { at: [back, deckY - .63, z], color: 0xb6ad96, layer: T.ROCK });
    g.beam([back - .44, deckY - 1.72, z], [-3.32, deckY - .47, z], .24, .26, wood);
    g.box(.43, .39, .48, { at: [back - .44, deckY - 1.72, z], color: IRON, layer: T.METAL });
    g.box(.13, .38, .36, { at: [-3.24, deckY - .39, z], color: IRON, layer: T.METAL });
  }
  // The south ladder stands clear of the battered shoulder on iron straps.
  for (const x of [-.34, .34]) {
    g.box(.17, deckY - .23, .25, { at: [x, (deckY - .23) / 2, 2.83], ...wood });
    for (const y of [1.2, 4.8, 8.2]) g.box(.19, .12, .61, { at: [x, y, 2.67], color: IRON, layer: T.METAL });
  }
}
