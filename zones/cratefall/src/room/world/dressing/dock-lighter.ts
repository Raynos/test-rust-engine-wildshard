import { Rng } from '../../core/util.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Raw, barrel, crate } from '../props.ts';
import type { Ctx } from './kit.ts';

type Point = [number, number, number];
const x = 79.6, z = 174.8, yaw = -.24;
const oak = 0x806648, iron = 0x4b514c, pitch = 0x383b35, buff = 0xc1af87;
const redLead = 0x854b3a, green = 0x536d65, brass = 0xad8951;

// The stem rakes forward and the bottom rises at both ends. The centre six
// metres are parallel-sided so a hatch board fits at either end of the hold.
const stations = [
  { z: -8.9, w: .115, sheer: 2.93, rise: .76, rake: 1.17 },
  { z: -8.18, w: .98, sheer: 2.81, rise: .47, rake: .72 },
  { z: -6.75, w: 1.91, sheer: 2.63, rise: .22, rake: .36 },
  { z: -4.72, w: 2.41, sheer: 2.50, rise: .02, rake: .09 },
  { z: -2.85, w: 2.53, sheer: 2.47, rise: 0, rake: 0 },
  { z: .15, w: 2.53, sheer: 2.47, rise: 0, rake: 0 },
  { z: 3.15, w: 2.53, sheer: 2.47, rise: 0, rake: 0 },
  { z: 5.53, w: 2.40, sheer: 2.50, rise: .06, rake: -.11 },
  { z: 7.14, w: 2.05, sheer: 2.58, rise: .22, rake: -.24 },
  { z: 8.17, w: 1.40, sheer: 2.65, rise: .39, rake: -.44 },
];
type Station = typeof stations[number];
function point(s: Station, side: number, height: number, breadth: number): Point {
  const keel = .76 + s.rise;
  return [side * s.w * breadth, keel + (s.sheer - keel) * height, s.z + s.rake * (1 - height)];
}

function box(g: Geo, at: Point, w: number, h: number, d: number, color: number, layer: number = T.METAL, solid = false) {
  g.box(w, h, d, { at, color, layer, uvScale: .54, grad: .82, col: solid });
}
function beam(g: Geo, a: Point, b: Point, w: number, d: number, color: number, layer: number = T.METAL) {
  g.beam(a, b, w, d, { color, layer, uvScale: .56, col: 'none' });
}
function wire(g: Geo, a: Point, b: Point, radius: number, color = pitch) {
  g.tube([a, b], radius, 6, { curve: false, color, layer: T.METAL, col: 'none' });
}

function hull(c: Ctx, g: Geo) {
  const start = g.pos.length / 3, first = g.idx.length, raw = new Raw(g);
  const levels = [[0, .61], [.16, .82], [.38, .95], [.45, .96], [.79, 1], [.865, 1.003], [1, 1]];
  // Caulked sole, red antifouling, a scuffed boot stripe, upper strakes and gunwale.
  const tones = [pitch, redLead, 0x473f34, green, buff, green];
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1], b = stations[i];
    raw.mat(pitch, T.METAL);
    raw.flatQuad(point(a, -1, 0, .61), point(a, 1, 0, .61), point(b, 1, 0, .61), point(b, -1, 0, .61));
    for (const side of [-1, 1]) {
      for (let j = 1; j < levels.length; j++) {
        const [lo, wi] = levels[j - 1], [hi, wo] = levels[j];
        const al = point(a, side, lo, wi), ah = point(a, side, hi, wo), bl = point(b, side, lo, wi), bh = point(b, side, hi, wo);
        raw.mat(tones[j - 1], T.METAL);
        if (side > 0) raw.flatQuad(al, ah, bh, bl, .46);
        else raw.flatQuad(bl, bh, ah, al, .46);
      }
      // Leave a real well for the goods. The coaming sits on this cut edge.
      const halfHold = a.z >= -4.72 && b.z <= 3.15 ? 1.32 : 0;
      const ae = point(a, side, 1, 1), be = point(b, side, 1, 1);
      const ai: Point = [side * halfHold, a.sheer, a.z], bi: Point = [side * halfHold, b.sheer, b.z];
      raw.mat(oak, T.PLANKS);
      if (side > 0) raw.flatQuad(ai, bi, be, ae, .55);
      else raw.flatQuad(ae, be, bi, ai, .55);
    }
  }
  for (const s of [stations[0], stations[stations.length - 1]]) {
    for (let i = 1; i < levels.length; i++) {
      const [lo, wi] = levels[i - 1], [hi, wo] = levels[i];
      const a = point(s, -1, lo, wi), b = point(s, -1, hi, wo), d = point(s, 1, lo, wi), e = point(s, 1, hi, wo);
      raw.mat(tones[i - 1], T.METAL);
      if (s.z < 0) raw.flatQuad(a, b, e, d); else raw.flatQuad(d, e, b, a);
    }
  }
  // Hull collision follows the actual sloping plates and the opening in the deck.
  c.game.physics.addTrimesh(new Float32Array(g.pos.slice(start * 3)), new Uint32Array(g.idx.slice(first).map(i => i - start)));

  for (const side of [-1, 1]) {
    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1], b = stations[i];
      beam(g, point(a, side, .94, 1.008), point(b, side, .94, 1.008), .108, .13, iron);
      beam(g, point(a, side, 1, 1), point(b, side, 1, 1), .135, .115, 0x826744, T.TIMBER);
      if (i % 2 === 0) {
        // Lapped plate ends and the weathered line of rivets on the upper hull.
        beam(g, point(a, side, .47, .968), point(a, side, .92, 1.008), .038, .055, 0x565b4d);
        for (const h of [.51, .66, .83]) {
          const f = (h - .45) / (.865 - .45);
          g.cyl(.028, .034, .032, 6, { at: point(a, side, h, .968 + .042 * f), rot: [0, 0, Math.PI / 2], color: iron, layer: T.METAL, col: 'none' });
        }
      }
    }
  }
  for (const sign of [-1, 1]) {
    for (const s of [stations[2], stations[8]]) {
      const at = point(s, sign, .67, .987);
      // D-shaped rubber fenders hang on two short chains, their lower edge on the paint.
      g.torus(.22, .088, 6, 14, { at, rot: [0, Math.PI / 2, 0], color: 0x343631, layer: T.RUBBER, col: 'none' });
      for (const k of [-1, 1]) wire(g, [at[0], at[1] + .13, at[2] + k * .13], [at[0], s.sheer, at[2] + k * .27], .021);
    }
  }
}

function cargoHold(g: Geo) {
  box(g, [0, 1.47, -.785], 2.72, .18, 8.02, 0x6f614b, T.PLANKS, true);
  for (const side of [-1, 1]) {
    const spans = side < 0 ? [[-4.785, 1.86], [3.04, 3.215]] : [[-4.785, 3.215]];
    for (const [start, end] of spans) {
      box(g, [side * 1.345, 2.11, (start + end) / 2], .11, 1.29, end - start, green, T.METAL, true);
      box(g, [side * 1.345, 2.77, (start + end) / 2], .18, .09, end - start, iron);
    }
  }
  box(g, [-1.345, 1.955, 2.45], .11, .994, 1.18, green, T.METAL, true);
  for (const end of [-4.72, 3.15]) {
    box(g, [0, 2.11, end], 2.74, 1.29, .12, green, T.METAL, true);
    box(g, [0, 2.77, end], 2.82, .09, .17, iron);
  }
  // Half the hatch is open for unloading. The rest carries timber boards
  // on its transverse irons with two tarpaulin battens across their ends.
  for (let i = 0; i < 9; i++)box(g, [0, 2.845, -4.55 + i * .35], 2.73, .09, .333, i % 3 === 0 ? 0x998062 : oak, T.TIMBER, true);
  for (const side of [-1, 1]) box(g, [side * 1.115, 2.913, -3.15], .072, .047, 3.21, iron);
  crate(g, 1.03, { x: -.66, y: 1.56, z: .62, alt: true }); crate(g, .86, { x: .51, y: 1.56, z: 1.28 });
  barrel(g, .84, { x: .53, y: 1.56, z: -.43, color: 0x656d62 });
  // A break in the port coaming takes the companion steps down to the cargo floor.
  for (let i = 0; i < 6; i++)box(g, [.54 - i * .34, 1.61 + i * .16, 2.45], .35, .12, 1.10, 0x84755b, T.TIMBER, true);
}

function wheelhouse(g: Geo) {
  const base = 2.50;
  box(g, [0, base + .40, 5.24], 2.75, .80, 2.68, 0x625b4b, T.TIMBER, true);
  // Corner posts, glazing rails and deep reveals leave daylight across the cabin.
  for (const side of [-1, 1]) {
    for (const end of [3.94, 6.54]) box(g, [side * 1.31, base + 1.35, end], .16, 1.10, .16, buff, T.TIMBER);
    for (const yy of [.85, 1.86]) box(g, [side * 1.32, base + yy, 5.24], .14, .13, 2.68, buff, T.TIMBER);
    box(g, [side * 1.32, base + 1.34, 5.27], .11, .94, .09, buff, T.TIMBER);
    for (const end of [4.57, 5.90]) {
      // The helmsman's forward sash slides into its aft pocket on the port side.
      if (side < 0 && end < 5) continue;
      g.box(.037, .86, 1.15, { at: [side * 1.29, base + 1.38, end], color: 0x61716e, layer: T.METAL, emit: -.18, col: 'none' });
    }
  }
  for (const end of [3.94, 6.54]) {
    for (const yy of [.85, 1.86]) box(g, [0, base + yy, end], 2.75, .13, .14, buff, T.TIMBER);
    for (const dx of [-.44, .44]) box(g, [dx, base + 1.35, end], .085, .97, .13, buff, T.TIMBER);
    for (const dx of [-.88, 0, .88]) {
      if (end < 4 && dx === 0) continue;
      g.box(.76, .87, .035, { at: [dx, base + 1.36, end + .015], color: 0x647470, layer: T.METAL, emit: -.20, col: 'none' });
    }
  }
  box(g, [-.35, base + .96, 4.38], 1.42, .12, .57, oak, T.TIMBER);
  g.torus(.258, .037, 7, 18, { at: [-.35, base + 1.28, 4.58], rot: [-.30, 0, 0], color: 0x9b7951, layer: T.TIMBER, col: 'none' });
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3, dy = Math.cos(a) * .23;
    wire(g, [-.35, base + 1.28, 4.58], [-.35 + Math.sin(a) * .23, base + 1.28 + dy, 4.58 - dy * .31], .019, brass);
  }
  box(g, [0, base + 1.98, 5.24], 3.19, .19, 3.09, 0x544a3c, T.TIMBER, true);
  for (const side of [-1, 1]) g.box(1.67, .095, 3.18, { at: [side * .80, base + 2.10, 5.24], rot: [0, 0, -side * .085], color: green, layer: T.METAL, col: 'none' });
  g.colBox(2.73, 1.1, 2.65, { at: [0, base + 1.35, 5.24] });
  // Raked flue with a copper cap and two stays down to the aft bulkhead.
  const foot: Point = [.69, base + 2.12, 5.66], top: Point = [.69, base + 3.65, 6.12];
  g.tube([foot, top], .205, 14, { curve: false, color: pitch, layer: T.METAL, col: 'none' });
  g.cyl(.30, .21, .21, 12, { at: top, rot: [.29, 0, 0], color: 0x93744d, layer: T.METAL, col: 'none' });
  for (const s of [-1, 1]) wire(g, [.69, base + 3.24, 5.99], [s * 1.21, base + 2.1, 6.51], .014);
  // Four pale canvas grips interrupt the cork ring; its line is carried around the outside.
  g.push().translate(-1.44, base + .58, 4.79).rotateY(Math.PI / 2);
  g.torus(.286, .079, 7, 24, { color: 0xad593a, layer: T.CANVAS, col: 'none' });
  for (let k = 0; k < 4; k++)g.torus(.286, .081, 7, 4, { arc: .35, rot: [0, 0, k * Math.PI / 2], color: buff, layer: T.CANVAS, col: 'none' });
  g.torus(.389, .016, 5, 22, { color: oak, layer: T.TIMBER, col: 'none' });
  g.pop();
}

function derrick(g: Geo) {
  const heel: Point = [.22, 2.54, -5.29], head: Point = [.22, 7.36, -5.75], hook: Point = [.29, 5.93, -.81];
  g.cyl(.35, .40, .18, 10, { at: [heel[0], heel[1] + .04, heel[2]], color: iron, layer: T.METAL, col: 'none' });
  g.beam(heel, head, .245, .28, { color: oak, layer: T.TIMBER, uvScale: .56, col: true });
  const heelPin: Point = [.22, 3.29, -5.21];
  g.beam(heelPin, hook, .19, .215, { color: 0xa18560, layer: T.TIMBER, uvScale: .56, col: true });
  for (const side of [-1, 1]) {
    wire(g, head, [side * 1.43, 2.70, -7.12], .028);
    wire(g, head, [side * 2.14, 2.51, -3.15], .024);
  }
  wire(g, head, hook, .032);
  for (const [a, r] of [[head, .205], [hook, .155]] as const)
    g.cyl(r, r, .24, 12, { at: a, rot: [0, 0, Math.PI / 2], color: iron, layer: T.METAL, col: 'none' });
  wire(g, [hook[0], hook[1] - .10, hook[2]], [.29, 3.51, -.81], .033);
  box(g, [.29, 3.49, -.81], .21, .25, .17, brass);
  g.torus(.118, .033, 6, 13, { at: [.29, 3.31, -.81], arc: 1.60 * Math.PI, color: iron, layer: T.METAL, col: 'none' });
  // A drum on pillow blocks takes the return fall from the head of the spar.
  for (const side of [-1, 1]) box(g, [side * .41, 2.81, -6.13], .17, .53, .55, iron);
  const axle: Point = [0, 0, Math.PI / 2];
  g.cyl(.235, .235, .64, 12, { at: [0, 2.97, -6.13], rot: axle, color: 0x6a6050, layer: T.METAL, col: 'none' });
  for (const flange of [-.36, .36]) {
    g.cyl(.305, .305, .085, 12, { at: [flange, 2.97, -6.13], rot: axle, color: iron, layer: T.METAL, col: 'none' });
  }
  g.colBox(.91, .63, .57, { at: [0, 2.89, -6.13] });
  wire(g, [0, 3.16, -6.13], head, .028);
}

function yardPoint(lx: number, lz: number): [number, number] {
  return [x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z - Math.sin(yaw) * lx + Math.cos(yaw) * lz];
}

function cradle(c: Ctx, g: Geo, base: number) {
  // The stone courses step down into the grade under two continuous rails.
  for (const side of [-1, 1]) {
    const rx = side * 1.49;
    for (let i = 0; i < 12; i++) {
      const rz = -9.35 + i * 1.72;
      const points = [[-.44, -.86], [.44, -.86], [-.44, .86], [.44, .86]];
      const bed = Math.min(...points.map(([dx, dz]) => c.h(...yardPoint(rx + dx, rz + dz)))) - base - .16;
      const depth = Math.max(.20, -bed);
      box(g, [rx, -depth / 2, rz], .96, depth, 1.72, i % 3 === 0 ? 0x948b74 : 0x817e70, T.FREESTONE, true);
      box(g, [rx, .025, rz], .43, .05, 1.71, 0x685e4d, T.METAL);
    }
    box(g, [rx, .077, .11], .095, .068, 20.68, iron);
    box(g, [rx, .124, .11], .165, .038, 20.67, 0x9a998a);
  }
  for (const i of [2, 4, 5, 6, 7]) {
    const s = stations[i];
    for (const side of [-1, 1]) {
      const rx = side * 1.49;
      for (const dz of [-.32, .32]) {
        g.cyl(.21, .21, .19, 12, { at: [rx, .352, s.z + dz], rot: [0, 0, Math.PI / 2], color: iron, layer: T.METAL, col: 'none' });
        g.cyl(.241, .241, .032, 12, { at: [rx - side * .10, .352, s.z + dz], rot: [0, 0, Math.PI / 2], color: pitch, layer: T.METAL, col: 'none' });
      }
      box(g, [rx, .452, s.z], .27, .23, .92, iron);
      // Bilge shores meet the flare at a station whose shape was used for the hull.
      const bearing = point(s, side, .225, .857);
      beam(g, [side * (s.w + .27), .62, s.z], bearing, .27, .27, oak, T.TIMBER);
    }
    box(g, [0, .65, s.z + s.rake * .5], s.w * 2 + .80, .20, .64 + Math.abs(s.rake), oak, T.TIMBER, true);
    const keel = .76 + s.rise;
    box(g, [0, (keel + .75) / 2, s.z + s.rake], .95, keel - .75, .49, 0x61513f, T.TIMBER);
  }
}

function gangway(c: Ctx, g: Geo, base: number) {
  const ax = -7.7, az = 6.9, bx = -2.23, bz = 1.88;
  const toe = c.h(...yardPoint(ax, az)) - base + .035, deck = 2.51;
  const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz), nx = dz / length, nz = -dx / length;
  const at = (t: number, offset = 0, dy = 0): Point => [ax + t * dx + nx * offset, toe + t * (deck - toe) + dy, az + t * dz + nz * offset];
  for (const side of [-1, 1]) {
    beam(g, at(0, side * .63, -.11), at(1, side * .63, -.11), .135, .22, iron);
    for (let n = 0; n <= 4; n++) {
      const t = .04 + .92 * n / 4;
      beam(g, at(t, side * .73), at(t, side * .73, .87), .063, .063, iron);
    }
    g.beam(at(.04, side * .73, .88), at(.96, side * .73, .88), .085, .080, { color: oak, layer: T.TIMBER, uvScale: .56, col: true });
    wire(g, at(.04, side * .73, .47), at(.96, side * .73, .47), .022);
  }
  const raw = new Raw(g), start = g.pos.length / 3, first = g.idx.length;
  for (let n = 0; n < 23; n++) {
    const lo = n / 23, hi = (n + 1) / 23;
    raw.mat(n % 4 === 0 ? 0x968367 : oak, T.TIMBER);
    raw.flatQuad(at(lo, -.77), at(hi, -.77), at(hi, .77), at(lo, .77), .72);
  }
  // A continuous ramp under the planks carries the capsule up the same slope.
  c.game.physics.addTrimesh(new Float32Array(g.pos.slice(start * 3)), new Uint32Array(g.idx.slice(first).map(i => i - start)));
  for (let n = 1; n < 22; n += 2) {
    const t = n / 23;
    beam(g, at(t, -.66, .014), at(t, .66, .014), .040, .028, 0xa28c6c, T.TIMBER);
  }
}

function slipPaving(c: Ctx, g: Geo, base: number) {
  const rng = new Rng(15524), raw = new Raw(g);
  const palette = [0x918772, 0xa79a81, 0x817b6b, 0x999282, 0xa59d8b];
  const top = (lx: number, lz: number): Point => [lx, c.h(...yardPoint(lx, lz)) - base + .032, lz];
  // Stone between the cradle and the gangway continues round the winding engine.
  // Coping and runnel follow the existing grade rather than raising the combat floor.
  const span = (row: number) => {
    const end = Math.max(0, Math.abs(row - 16) - 11);
    return [-7.44 + end * .23, -2.02];
  };
  for (let row = 0; row < 33; row++) {
    const near = -11.7 + row * .64, far = near + .64, [left, right] = span(row);
    for (let lx = left; lx < right - .04;) {
      const width = lx === left && row % 2 ? .57 : rng.range(.88, 1.34);
      const next = right - lx < width + .32 ? right : lx + width;
      const a = lx + .014, b = next - .013, lo = near + .013, hi = far - .013, chip = rng.range(.024, .083);
      const corners = [top(a, lo + chip), top(a, hi), top(b - chip, hi), top(b, hi - chip), top(b, lo), top(a + chip, lo)];
      raw.mat(rng.pick(palette), T.FREESTONE);
      for (let i = 1; i < corners.length - 1; i++)raw.flatTri(corners[0], corners[i], corners[i + 1], .67);
      for (let i = 0; i < corners.length; i++) {
        const q = corners[i], r = corners[(i + 1) % corners.length];
        raw.flatQuad(q, [q[0], q[1] - .047, q[2]], [r[0], r[1] - .047, r[2]], r, .67, .79);
      }
      lx = next;
    }
  }
  // The walking face crosses the narrow joints without catching the player's capsule.
  const start = g.pos.length / 3, first = g.idx.length;
  for (let row = 0; row < 33; row++) {
    const near = -11.7 + row * .64, far = near + .64, [left, right] = span(row);
    for (let i = 0; i < 4; i++) {
      const a = left + (right - left) * i / 4, b = left + (right - left) * (i + 1) / 4;
      raw.mat(0x665f50, T.DIRT);
      const bed = (x: number, z: number): Point => { const p = top(x, z); p[1] -= .015; return p; };
      raw.flatQuad(bed(a, near), bed(a, far), bed(b, far), bed(b, near), .4);
    }
  }
  c.game.physics.addTrimesh(new Float32Array(g.pos.slice(start * 3)), new Uint32Array(g.idx.slice(first).map(i => i - start)));
}

function haulingEngine(c: Ctx, g: Geo, base: number) {
  const wx = -4.55, wz = -7.35, tx = -1.49, tz = -10.80;
  const along = Math.atan2(tx - wx, tz - wz), ground = c.h(...yardPoint(wx, wz)) - base;
  g.at(wx, ground, wz, along, () => {
    box(g, [0, -.065, 0], 2.86, .65, 1.88, 0x8f8b79, T.FREESTONE, true);
    for (const side of [-1, 1]) {
      box(g, [side * .87, .31, 0], .37, .13, 1.57, pitch);
      box(g, [side * .85, .63, -.02], .20, .56, 1.06, green);
      g.cyl(.28, .31, .24, 12, { at: [side * .86, .94, 0], rot: [0, 0, Math.PI / 2], color: green, layer: T.METAL, col: 'none' });
      for (const end of [-.57, .57]) g.cyl(.071, .071, .072, 6, { at: [side * .87, .41, end], color: brass, layer: T.BRASS, col: 'none' });
    }
    g.cyl(.38, .38, 1.13, 18, { at: [0, .93, 0], rot: [0, 0, Math.PI / 2], color: iron, layer: T.METAL, col: 'none' });
    for (const side of [-1, 1]) g.cyl(.475, .475, .077, 16, { at: [side * .59, .93, 0], rot: [0, 0, Math.PI / 2], color: redLead, layer: T.METAL, col: 'none' });
    for (let n = 0; n < 12; n++)g.torus(.394, .028, 5, 17, { at: [-.505 + n * .087, .93, 0], rot: [0, Math.PI / 2, 0], color: 0x656053, layer: T.METAL, col: 'none' });
    const shaft: Point = [-1.17, .93, 0];
    g.torus(.50, .063, 6, 18, { at: shaft, rot: [0, Math.PI / 2, 0], color: green, layer: T.METAL, col: 'none' });
    for (let n = 0; n < 6; n++) {
      const a = n * Math.PI / 3;
      beam(g, shaft, [-1.17, .93 + Math.sin(a) * .477, Math.cos(a) * .477], .066, .057, green);
    }
    g.cyl(.105, .105, .63, 10, { at: [-1.05, .93, 0], rot: [0, 0, Math.PI / 2], color: brass, layer: T.BRASS, col: 'none' });
    g.colBox(2.46, .96, 1.25, { at: [-.08, .85, 0] });
  });
  // A horizontal sheave turns the rope back to the forward bogie's towing eye.
  const fairleadY = .42, offset = .255;
  const bottom = c.h(...yardPoint(tx, tz)) - base - .25;
  box(g, [tx, (.285 + bottom) / 2, tz], .88, .285 - bottom, .94, 0x796e59, T.FREESTONE, true);
  box(g, [tx, .320, tz], .55, .079, .52, iron);
  g.cyl(.31, .31, .12, 14, { at: [tx, fairleadY, tz], color: iron, layer: T.METAL, col: 'none' });
  g.cyl(.077, .077, .12, 8, { at: [tx, fairleadY + .10, tz], color: brass, layer: T.BRASS, col: 'none' });
  const lineX = tx - offset * Math.cos(along), lineZ = tz + offset * Math.sin(along);
  wire(g, [wx + .43 * Math.cos(along), ground + .54, wz - .43 * Math.sin(along)], [lineX, fairleadY, lineZ], .034, 0x595747);
  wire(g, [tx + offset, fairleadY, tz], [tx + offset, .43, -7.22], .034, 0x595747);
  g.torus(.101, .03, 6, 12, { at: [tx + offset, .43, -7.19], rot: [Math.PI / 2, 0, 0], color: iron, layer: T.METAL, col: 'none' });
}

export function claimLighter(c: Ctx) {
  c.keep(x, z, 2.85, 10.2, yaw);
  const [wx, wz] = yardPoint(-4.55, -7.35);
  c.keep(wx, wz, 1.6, 1.35, yaw);
  const [gx, gz] = yardPoint(-4.99, 4.39);
  c.keep(gx, gz, .88, 3.88, yaw + Math.atan2(5.47, -5.02));
}

/** The inland freight lighter sits on the marine railway alongside the north turning yard. */
export function dockLighter(c: Ctx) {
  const [, high] = c.span(x, z, 1.98, 10.2, yaw), base = high + .07;
  c.paintRect(x, z, 3.24, 11.1, yaw, { grass: 0, gravel: .83, k: .58, color: 0x827b6b });
  c.putY(x, base, z, yaw, g => {
    slipPaving(c, g, base); cradle(c, g, base); haulingEngine(c, g, base);
    hull(c, g); cargoHold(g); wheelhouse(g); derrick(g); gangway(c, g, base);
  });
}
