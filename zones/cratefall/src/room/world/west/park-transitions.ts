import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Raw, face } from '../props.ts';
import type { Feat } from './kitB.ts';

type Point = [number, number, number];
const pi = Math.PI;
const concrete = [0xb8ad99, 0xb4ab98, 0xbab09c, 0xb6ac98];
const stones = [0xb2a58b, 0xaaa18c, 0xb5a991, 0xa49b89, 0xb3a68c];
const metal = { color: 0x686e62, layer: T.METAL, col: false };
const bronze = { ...metal, color: 0xa59676 };

function profile(xs: number[], height: (x: number) => number) {
  let distance = 0;
  return xs.map((x, i) => {
    const y = height(x);
    if (i) distance += Math.hypot(x - xs[i - 1], y - height(xs[i - 1]));
    const a = xs[Math.max(0, i - 1)], b = xs[Math.min(xs.length - 1, i + 1)];
    const dx = b - a, dy = height(b) - height(a), length = Math.hypot(dx, dy);
    return { x, y, distance, nx: -dy / length, ny: dx / length };
  });
}

/** UV distance follows the actual curve from the flat to the coping. A
 * change of projection axis half-way up the wall used to leave a broad band. */
export function pouredTransition(g: Geo, f: Feat, xs: number[]) {
  const path = profile(xs, x => f.f(x, 0)), raw = new Raw(g);
  const count = Math.round(2 * f.hz / 3.35), span = 2 * f.hz / count;
  function strip(z0: number, z1: number, color: number, seed: number) {
    raw.mat(color, T.YARD_CONCRETE);
    const rows = [z0, z1].map(z => path.map(p => raw.v(p.x, p.y < 0.004 ? -0.025 : p.y, z,
      p.nx, p.ny, 0, z * 0.23 + seed, p.distance * 0.23 + seed * 0.46)));
    for (let i = 1; i < xs.length; i++) raw.quad(rows[0][i - 1], rows[1][i - 1], rows[1][i], rows[0][i]);
  }
  for (let j = 0; j < count; j++) {
    const z = -f.hz + j * span, end = z + span;
    strip(z + (j ? 0.014 : 0), end - (j + 1 < count ? 0.014 : 0), concrete[(j * 3) % concrete.length], j * 0.41);
    if (j) strip(z - 0.014, z + 0.014, 0x8e897b, 0.17);
  }
}

/** The bowl's side was poured in radial sections. Its bottom remains level
 * across the old slab. The centre drain and both coping rings keep their datum. */
export function bowlTransition(g: Geo, f: Feat, radii: number[]) {
  const flat = f.p.F, raw = new Raw(g), slices = 44;
  const wall = profile(radii.filter(r => r >= flat), r => f.f(r, 0));
  const center = (a: number) => raw.v(flat * Math.cos(a), 0.007, flat * Math.sin(a),
    0, 1, 0, flat * Math.cos(a) * 0.23, flat * Math.sin(a) * 0.23);
  raw.mat(0xb4a995, T.YARD_CONCRETE);
  const hub = raw.v(0, 0.007, 0, 0, 1, 0, 0, 0);
  for (let i = 0; i < slices; i++) raw.tri(hub, center((i + 1) * 2 * pi / slices), center(i * 2 * pi / slices));
  for (let j = 0; j < 11; j++) {
    const start = j * 2 * pi / 11, step = 2 * pi / slices;
    // The first two columns in each mould make the narrow radial joint.
    for (let k = 0; k < 5; k++) {
      const a = k === 0 ? start : start + (k - 1) * step + (k === 1 ? 0.005 : 0);
      const b = k === 0 ? start + 0.005 : start + k * step;
      raw.mat(k === 0 ? 0x928c7c : concrete[j % 4], T.YARD_CONCRETE);
      const cols = [a, b].map(theta => wall.map(p => raw.v(p.x * Math.cos(theta), Math.max(0.007, p.y), p.x * Math.sin(theta),
        p.nx * Math.cos(theta), p.ny, p.nx * Math.sin(theta), theta * (flat + f.p.run / 2) * 0.23 + j * 0.29, p.distance * 0.23 + j * 0.13)));
      for (let i = 1; i < wall.length; i++) raw.quad(cols[0][i - 1], cols[1][i - 1], cols[1][i], cols[0][i]);
    }
  }
}

export function returnWall(g: Geo, f: Feat) {
  const raw = new Raw(g), h = f.p.H, back = f.hx, depth = f.p.deck;
  const rows = Math.ceil(h / 0.34), pitch = h / rows;
  // Bonded retaining face behind the flat deck.
  for (let row = 0; row < rows; row++) {
    const low = row * pitch + 0.012, high = (row + 1) * pitch - 0.011;
    let left = -f.hz;
    for (let j = 0; left < f.hz - 0.015; j++) {
      const end = Math.min(f.hz, left + (j === 0 && row % 2 ? 0.49 : 0.98 + ((row + 2 * j) % 4) * 0.094));
      const a = left + 0.010, b = end - 0.010, x = back + 0.017 + ((row + j) % 3) * 0.005;
      raw.mat(stones[(row + j * 2) % 5], T.FREESTONE);
      face(raw, [[x, low, b], [x, low, a], [x, high, a], [x, high, b]], 0.79, 1, 0.33 * j, row * 0.51);
      left = end;
    }
    // Cutter's bedding turns the corner and dies into the concrete slope.
    for (const sign of [-1, 1]) {
      let a = -back;
      for (let j = 0; a < back - 0.015; j++) {
        const b = Math.min(back, a + (j === 0 && row % 2 ? 0.38 : 0.91 + ((j + row) % 3) * 0.079));
        const z = sign * (f.hz + 0.019 + ((row + j) % 3) * 0.005);
        raw.mat(stones[(row * 2 + j) % 5], T.FREESTONE);
        for (let k = 0; k < 4; k++) {
          const l = a + 0.010 + (b - a - 0.02) * k / 4, r = a + 0.010 + (b - a - 0.02) * (k + 1) / 4;
          const yl = Math.min(high, f.f(l, 0) - 0.032), yr = Math.min(high, f.f(r, 0) - 0.032);
          if (Math.max(yl, yr) < low) continue;
          const q: Point[] = [[l, low, z], [r, low, z], [r, Math.max(low + 0.001, yr), z], [l, Math.max(low + 0.001, yl), z]];
          face(raw, sign > 0 ? q : q.reverse(), 0.84, 1, j * 0.45 + k * 0.20, row * 0.37);
        }
        a = b;
      }
    }
  }
  // The coping stones are seated across the deck. Their tails carry the iron
  // railing, so the kiln and clerk's house stay visible through its open bays.
  const n = Math.round(2 * f.hz / 1.30), length = 2 * f.hz / n;
  for (let i = 0; i < n; i++) {
    const z = -f.hz + (i + 0.5) * length;
    g.box(depth - 0.11, 0.10, length - 0.014, { at: [back - depth / 2 + 0.024, h - 0.035, z],
      color: stones[(i * 2) % 5], layer: T.FREESTONE, uvScale: 0.81, bevel: 0.015, col: false });
  }
  const x = back - 0.087;
  for (let j = 0; j <= 5; j++) {
    const z = -f.hz + 0.15 + j * (f.hz * 2 - 0.30) / 5;
    g.box(0.21, 0.09, 0.22, { ...metal, at: [x, h + 0.062, z], bevel: 0.015 });
    g.cyl(0.045, 0.056, 1.03, 8, { ...metal, at: [x, h + 0.58, z] });
    for (const y of [0.47, 1.085])
      g.cyl(0.070, 0.073, 0.12, 8, { ...bronze, at: [x, h + y, z], rot: [pi / 2, 0, 0] });
  }
  for (const [y, r] of [[0.47, 0.026], [1.085, 0.046]])
    g.cyl(r, r, 2 * f.hz - 0.20, 10, { ...metal, at: [x, h + y, 0], rot: [pi / 2, 0, 0] });
  for (const s of [-1, 1]) {
    // A short enamel end plate marks the lip without covering the view across it.
    const z = s * (f.hz - 1.3);
    g.box(0.085, 0.33, 0.89, { ...metal, at: [x, h + 0.79, z], color: 0x805e48, bevel: 0.026 });
    for (const dz of [-0.19, 0.15]) g.box(0.092, 0.28, 0.11, { ...bronze, at: [x, h + 0.79, z + dz], rot: [s * 0.45, 0, 0] });
  }
}
