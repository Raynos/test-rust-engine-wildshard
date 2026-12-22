// Mature underground fruiting bodies. All growths seat on the same surface
// used for their parent's cap, including the more steeply domed market roofs.
import * as THREE from 'three';
import type { Geo } from '../art/geo.ts';
import type { PropSet } from '../art/kit.ts';
import { mulberry32 } from '../core/math.ts';

export type FungusHue = 'red' | 'amber' | 'teal' | 'blue' | 'violet' | 'pale';

interface Cap {
  radius: number;
  crown: number;
  edge: number;
  neck: number;
  collar: number;
  seed: number;
  colors: [number, number, number];
  hue: FungusHue;
  market: boolean;
  house?: boolean;
}
const turn = Math.PI * 2;
type Point = [number, number, number];

export function matureCap(ps: PropSet, o: Cap): void {
  const W = ps.wood,
    r = o.radius,
    phase = o.seed * 1.53,
    rand = mulberry32(o.seed + 28017);
  const red = o.hue === 'red',
    warm = red || o.hue === 'amber';
  const folded = !o.market && (o.hue === 'violet' || o.hue === 'blue' || o.hue === 'teal');
  const lamella = o.hue === 'violet' ? 0xba80e4 : o.hue === 'blue' ? 0x8298e6 : 0x76c3b0;
  const ellipse = o.house ? 0.93 : 1;
  const wrinkled = (a: number) =>
    0.53 * Math.sin(5 * a + phase) + 0.26 * Math.cos(3 * a - phase * 0.7) + 0.16 * Math.sin(8 * a + phase * 0.5);
  const reach = (a: number) => 1 + 0.029 * Math.cos(3 * a - phase) + 0.018 * Math.sin(5 * a + phase);
  function surface(a: number, u: number): Point {
    const w = wrinkled(a),
      d = r * u * (1 + u * (reach(a) - 1));
    const y =
      o.edge +
      (o.crown - o.edge) * Math.pow(Math.max(0, 1 - u ** 1.8), o.house ? 0.85 : 1) +
      r * (0.048 * w * u * u + 0.025 * Math.cos(a - phase) * u);
    return [Math.cos(a) * d + (o.house ? 0.32 : 0) * (1 - u), y, Math.sin(a) * d * ellipse];
  }
  function ceiling(a: number, u: number): Point {
    const p = surface(a, u),
      edge = surface(a, 1)[1] - r * 0.063;
    const rise = (u - o.collar) / (1 - o.collar);
    p[1] = o.neck + (edge - o.neck) * rise + r * 0.024 * Math.sin(rise * Math.PI);
    return p;
  }

  const positions: number[] = [],
    colors: number[] = [],
    faces: number[] = [];
  const c = new THREE.Color(),
    low = new THREE.Color(o.colors[0]),
    top = new THREE.Color(o.colors[1]);
  const flesh = new THREE.Color(warm ? 0xe9b17b : folded ? lamella : 0xb6bada),
    lip = new THREE.Color(warm ? 0xe88b64 : o.colors[1]);
  const sides = o.house ? 34 : red ? 30 : 20;
  // The last rows turn below the cap, exposing a ledge of warm inner flesh
  // between the red skin above and the vaulted gill chamber below.
  const rings = [0, 0.26, 0.52, 0.74, 0.89, 0.971, 1, 0.988, 0.949, 0.89, 0.69, 0.43, o.collar];
  for (const [ring, u] of rings.entries())
    for (let j = 0; j < sides; j++) {
      const a = (j * turn) / sides,
        w = wrinkled(a);
      const p = ring < 7 ? surface(a, u) : ceiling(a, u);
      if (ring === 7) p[1] = surface(a, 1)[1] - (red && o.market ? 0.045 : 0.023) * r;
      if (ring === 8) p[1] = surface(a, 1)[1] - (red && o.market ? 0.105 : 0.058) * r;
      positions.push(...p);
      if (ring < 6) {
        c.copy(low).lerp(
          top,
          0.45 + 0.35 * (1 - u) + 0.14 * Math.cos(a * 4 + phase) * u + 0.065 * Math.sin(9 * a + 3 * u),
        );
        c.multiplyScalar(0.94 + 0.085 * w);
      } else if (ring === 6) c.copy(low).lerp(lip, 0.62 + 0.15 * w);
      else if (ring === 7) {
        c.copy(low).multiplyScalar(0.61 + 0.1 * w);
        if (red && o.market) c.lerp(flesh, 0.22 + 0.22 * Math.cos(j * Math.PI));
      } else if (ring === 8) c.copy(lip).lerp(flesh, 0.23);
      else c.copy(flesh).multiplyScalar((warm ? 1.45 : 1.2) + 0.12 * Math.sin(a * 3 + phase));
      colors.push(c.r, c.g, c.b);
      if (ring) {
        const b = ring * sides,
          k = (j + 1) % sides;
        if (ring > 1) faces.push(b - sides + j, b - sides + k, b + k);
        faces.push(b - sides + j, b + k, b + j);
      }
    }
  function skin(g: Geo, p: number[], col: number[], ix: number[]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(ix);
    geo.computeVertexNormals();
    g.add(geo, { painted: true, plain: true });
    geo.dispose();
  }
  skin(W, positions, colors, faces);

  // Each lamella is an actual folded slab that thickens in mid-span and
  // curves into the margin. Shorter gills branch between the primary plates.
  const gp: number[] = [],
    gc: number[] = [],
    gi: number[] = [];
  const gillCount = o.house ? 28 : red ? Math.max(16, Math.min(24, Math.round(r * 10))) : 16;
  if (folded) {
    // The cavern species have pleated flesh. Each fold shares its edges
    // with its neighbours and thins into the cap margin, like a fan.
    const folds = Math.max(18, Math.min(30, Math.round(r * 9)));
    const inner = new THREE.Color(o.hue === 'violet' ? 0xe9b895 : 0xe1d6c4);
    const tip = new THREE.Color(lamella);
    const pleat = [
      [0, 0.12, 0.74],
      [0.18, 0.76, 1.23],
      [0.43, 1, 1.45],
      [0.58, 0.7, 1.16],
      [1, 0.12, 0.74],
    ];
    const radii = [o.collar * 0.83, 0.4, 0.63, 0.82, 0.952];
    for (let fold = 0; fold < folds; fold++) {
      const base = gp.length / 3;
      for (let k = 0; k < radii.length; k++) {
        const u = radii[k],
          t = k / (radii.length - 1);
        for (let i = 0; i < pleat.length; i++) {
          const [fraction, ridge, value] = pleat[i];
          const a = phase + (turn * (fold + fraction)) / folds + 0.042 * Math.sin(3 * u + phase);
          const p = ceiling(a, u);
          p[1] -= r * (0.012 + 0.065 * ridge * Math.sin(Math.PI * (0.1 + 0.85 * t)));
          gp.push(...p);
          c.copy(inner)
            .lerp(tip, 0.2 + 0.8 * Math.min(1, t * 1.58))
            .multiplyScalar(value * 1.37);
          gc.push(c.r, c.g, c.b);
          if (i && k) {
            const v = base + k * pleat.length + i,
              prev = v - pleat.length;
            gi.push(prev - 1, v - 1, prev, prev, v - 1, v);
          }
        }
      }
    }
  } else
    for (let j = 0; j < gillCount; j++) {
      const a0 = (j * turn) / gillCount + phase;
      const short = j % 4 === 1;
      const from = short ? 0.49 + 0.1 * rand() : o.collar - 0.012;
      const bias = (rand() - 0.5) * 0.09,
        depth = r * (short ? 0.052 : 0.08) * (0.82 + 0.3 * rand());
      const base = gp.length / 3;
      for (let k = 0; k < 4; k++) {
        const t = k / 3,
          u = from + (0.948 - from) * t,
          angle = a0 + bias * Math.sin(t * Math.PI);
        const spread = ((0.108 + 0.16 * Math.sin(t * Math.PI)) * turn) / gillCount;
        const length = depth * (0.3 + 0.75 * Math.sin(t * Math.PI)) * (1 - 0.38 * t);
        for (const [da, drop, value] of [
          [-spread, 0, 0.74],
          [0, length, 1.13],
          [spread, 0, 0.51],
        ]) {
          const p = ceiling(angle + da, u);
          p[1] -= drop;
          gp.push(...p);
          c.copy(flesh).multiplyScalar(value * (warm ? 1.78 : 1.43) * (0.93 + 0.07 * t));
          gc.push(c.r, c.g, c.b);
        }
        if (k) {
          const v = base + k * 3;
          for (let z = 0; z < 2; z++) gi.push(v - 3 + z, v + z, v - 2 + z, v - 2 + z, v + z, v + 1 + z);
        }
      }
    }
  skin(W, gp, gc, gi);

  if (red && o.market) {
    // At the turned margin the cream and ochre ends of the gills face out.
    // The rolled lip still shows its flesh when seen from above the crown.
    const mp: number[] = [],
      mc: number[] = [],
      mi: number[] = [];
    const teeth = gillCount * 6,
      ochre = new THREE.Color(0xeaa977);
    for (let j = 0; j < teeth; j++) {
      const a = phase + (turn * j) / teeth,
        rib = j % 3 === 1 ? 1 : 0;
      const edge = surface(a, 1),
        scallop = 0.01 * Math.cos(a * 5 + phase) + 0.011 * rib;
      for (const [width, dip, value] of [
        [1.001, 0.039, 0.61],
        [1.006, 0.060, 1.72],
        [1.002, 0.092 + scallop, 1.62],
        [0.97, 0.106 + scallop, 1.34],
      ]) {
        mp.push(edge[0] * width, edge[1] - r * dip, edge[2] * width);
        c.copy(ochre).multiplyScalar(value * (rib ? 1.06 : 0.955));
        mc.push(c.r, c.g, c.b);
      }
      const b = j * 4,
        n = ((j + 1) % teeth) * 4;
      for (let row = 0; row < 3; row++) mi.push(b + row, n + row, n + row + 1, b + row, n + row + 1, b + row + 1);
    }
    skin(W, mp, mc, mi);
  }

  // Young caps are ivory beneath a honey-gold skin. Their stems continue
  // down into the parent skin, so the attachment also reads in profile.
  if (red && o.market) {
    const count = o.house ? 5 : 7;
    const start = rand() * turn;
    for (let i = 0; i < count; i++) {
      const a = start + (i * turn) / count + 0.2 * rand(),
        u = o.house ? 0.17 + 0.45 * rand() : i === 0 ? 0.15 : 0.46 + 0.27 * rand();
      const [x, y, z] = surface(a, u);
      const height = r * (i === 0 ? 0.25 : 0.16 + 0.095 * rand()),
        width = r * (0.098 + 0.05 * rand());
      const bend = width * (0.12 + 0.25 * rand());
      W.sweep(
        [
          [x, y - 0.06 * r, z, width * 0.22],
          [x + bend * 0.21, y + 0.42 * height, z, width * 0.16],
          [x + bend, y + height, z + width * 0.15, width * 0.13],
        ],
        7,
        { color: 0xa97945, colorTop: 0xf5d8a0, glow: 0.035, plain: true },
      );
      W.lathe(
        [
          [0, -0.08 * width],
          [0.72 * width, -0.06 * width],
          [width, 0.035 * width],
          [0.93 * width, 0.15 * width],
          [0.62 * width, 0.42 * width],
          [0.25 * width, 0.54 * width],
          [0, 0.55 * width],
        ],
        9,
        [x + bend, y + height, z + width * 0.15, 0.08 * Math.sin(a), a, 0.09 * Math.cos(a)],
        { color: 0xdaa051, colorTop: 0xffcf67, glow: 0.085, plain: true },
      );
      W.lathe(
        [
          [0.13 * width, -0.14 * width],
          [0.72 * width, -0.08 * width],
          [0.98 * width, 0.024 * width],
        ],
        9,
        [x + bend, y + height, z + width * 0.15, 0.08 * Math.sin(a), a, 0.09 * Math.cos(a)],
        { color: 0xc19062, colorTop: 0xffde9b, plain: true },
      );
    }
  }
  // The outer skin splits into low, irregular plates, rising only a few
  // millimetres above the dome. They catch the same warm or cool cave light.
  const markColor = new THREE.Color(o.colors[1]).lerp(new THREE.Color(o.colors[2]), red ? 0.23 : 0.42).getHex();
  for (let i = 0; i < (o.house ? 11 : 6); i++) {
    const a = phase + i * 2.37,
      u = 0.35 + 0.5 * rand(),
      width = 0.042 + 0.035 * rand();
    const pts: number[] = [],
      idx: number[] = [];
    const mid = surface(a, u);
    mid[1] += 0.01 * r;
    pts.push(...mid);
    const n = 6;
    for (let j = 0; j < n; j++) {
      const angle = (j * turn) / n,
        p = surface(a + (Math.cos(angle) * width * 1.39) / u, u + Math.sin(angle) * width * 0.65);
      p[1] += 0.006 * r;
      pts.push(...p);
      idx.push(0, 1 + j, 1 + ((j + 1) % n));
    }
    const scale = new THREE.BufferGeometry();
    scale.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    scale.setIndex(idx);
    scale.computeVertexNormals();
    W.add(scale, { color: markColor, plain: true });
    scale.dispose();
  }
}
