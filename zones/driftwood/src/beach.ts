// Where the sea ends. The room's goes on to the horizon; a zone's has to stop before the road round it. So past the room's own ground, which ends at
// 250 m, a beach of its own sand climbs out of the water to the road's verge. All of it lies outside those 250 m.
import { Color, LinearSRGBColorSpace, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import { ashore, cornerOf, edgeAt, GAP, readEdge, SIDE, slope, vergeAt, type Edge } from '../../roads/bend.ts';
import { uneven } from '../../roads/parts/shape.ts';
import { CEIL, SEA } from '../shaders/common.ts';
import { rng } from './chance.ts';
import { upperColor } from './room/render/terrainMesh.ts';
import { vnoise } from './room/world/noise.ts';
import type { Terrain } from './room/world/terrain.ts';

/** The road's verge starts this deep at the zone's edge: the ring has to be laid with the same number (`world.ts ring --shore -3.2`). With it the still
 * water ends 12 m out, and a swimmer feels the ground 7 m out. */
export const SHORE = -3.2;
/** The sea is drawn this far past the edge, where the sand is over the highest wave, and one can swim in it so far. */
export const SEA_PAST = 14;
/** The sand lies this much over the verge's line and over its humps at the least, and in low swells up to so much more. Closer than 20 cm the two flicker from afar. */
const OVER = .35, HUMPS = .3, SWELLS = .25;
/** Under water the sand and the rock's last `BROW` metres stand right on the zone's edge: whoever stands under them close to the wall and looks straight up
 * would see past them if they stood only 2 cm further out. */
export const BROW = .9;
/** It ends where the verge is this high, in a small brim that dips under the grass, up to so many metres sooner here and there. Where the land comes down to
 * the edge the beach ends sideways, in the same brim: run out flat over a whole step, it would lie in the grass's plane. */
const END = -.15, UNEVEN = 2.6, BRIM = .4;
/** Metres: from the room's own bed the sand gets to its full height within this. */
const RISE = .45;
/** Where the room's bed ends some metres under the sand, neither closed over by the water nor as high as the sand, one sees the sand's edge as a level step.
 * There the sand goes over into the look of the rock under it, which looks into the zone: its colour (edge.ts NEAR), and no sun and no net of light from
 * above. By the depth of the room's bed at the edge, from the first number to the second and from the third to the fourth, and over so many metres of sand. */
const LEDGE = [2.45, 3.2, 14, 20] as const, FADES = 8, ROCK = [.1144, .2051, .2747] as const;
/** The step along the shore, the ring's own, and how many rows of sand lie between its two ends. */
const STEP = 2.5, ROWS = 10, FAN = 10;
/** Nothing but sand lies in the way of whoever comes down from the road's mouth, this far to both sides. */
const MOUTH = 9;

type Side = 'north' | 'east' | 'south' | 'west';
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const held = (v: number): number => Math.max(-SIDE, Math.min(SIDE, v));
/** How far outside the room's ground a place is. */
export const past = (x: number, z: number): number => Math.max(Math.abs(x), Math.abs(z)) - SIDE;
/** Whether all of a shape stands outside the room's square, and so may be ours. */
export function outside(g: BufferGeometry, m?: Matrix4): boolean { const P = g.attributes.position, v = new Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (m) v.applyMatrix4(m); if (past(v.x, v.z) < 0) return false; } return true; }

/** Something that grows or lies on the beach: a copy of what the room has on its own shores. */
export interface Sown { type: string; variant: number; m: Matrix4; c: Color; ours: true }
type Lists = Iterable<{ m: Matrix4[]; c: Color[]; type: string; variant: number; layer: string }>;
/** What lies where: so many metres of shore to one, how far from the brim (0) towards the water (1), how high its likes stand in the room, and how many stand together. */
const SOWS: readonly { type: string; every: number; from: number; to: number; likes: [number, number]; group?: number }[] = [
  { type: 'palm', every: 21, from: .02, to: .22, likes: [1.4, 5], group: 2 }, { type: 'grassTall', every: 1.1, from: -.07, to: .1, likes: [1.8, 4.6], group: 4 }, { type: 'spear', every: 9, from: 0, to: .2, likes: [1.6, 3], group: 2 },
  { type: 'log', every: 60, from: .15, to: .4, likes: [.8, 3] }, { type: 'shell', every: 7, from: .1, to: .5, likes: [.2, 3] }, { type: 'starfish', every: 22, from: .3, to: .75, likes: [-2.6, 2] },
];

export interface Beach {
  /** The bed and the land: the room's own to 250 m, the beach past it. */
  bed(x: number, z: number): number;
  /** How deep the sea looks, up to `most` metres: the room's own to 250 m. The bed breaks off there, and paint that followed it would show the zone's square. */
  looks(x: number, z: number, most: number): number;
  /** Whether there is sand of ours beside this place on the zone's edge. */
  sandy(x: number, z: number): boolean;
  /** The height at which the sand starts at the zone's edge. */
  start(x: number, z: number): number;
  /** Lays the sand: place, normal, colour, and no stone. */
  sand(row: (r: number[]) => void): void;
  /** What grows and lies on it, taken from the room's own shores, and where boulders lie. */
  sow(lists: Lists): Sown[];
  boulders(): Matrix4[];
}

const made = new WeakMap<Terrain, Beach>();
export function beachOf(land: Terrain): Beach {
  const ready = made.get(land); if (ready) return ready;
  const raw = (x: number, z: number): number => Math.max(land.upperRawAt(x, z), CEIL), ground = (x: number, z: number): number | null => { const y = land.upperAt(x, z); return y > CEIL ? y : null; };
  // the verge as the road's ring works it out (tools/world/src/ring.ts `lift`)
  const E = Object.fromEntries((['north', 'east', 'south', 'west'] as const).map((s) => [s, ashore(readEdge(ground, s), SHORE)])) as Record<Side, Edge>;
  const nw = cornerOf(E.west, -1, E.north, -1), ne = cornerOf(E.east, -1, E.north, 1), sw = cornerOf(E.west, 1, E.south, -1), se = cornerOf(E.east, 1, E.south, 1), ends: Record<Side, [number, number]> = { north: [nw, ne], south: [sw, se], west: [nw, sw], east: [ne, se] };
  // (between two of the ring's columns the verge is straight)
  const along = (side: Side, s: number): number => { const u = (s + SIDE) / STEP, k = Math.min(2 * SIDE / STEP - 1, Math.max(0, Math.floor(u))), at = (i: number): number => vergeAt(E[side], ends[side], i * STEP - SIDE); return mix(at(k), at(k + 1), u - k); };
  const verge = (x: number, z: number): number => {
    const ax = Math.abs(x), az = Math.abs(z), far = SIDE + GAP;
    if (ax > SIDE && az > SIDE) return (z < 0 ? (x < 0 ? nw : ne) : x < 0 ? sw : se) * slope(far - ax) * slope(far - az);
    return ax > az ? along(x < 0 ? 'west' : 'east', z) * slope(far - ax) : along(z < 0 ? 'north' : 'south', x) * slope(far - az);
  };
  // (the road's pieces lie as in tools/world/src/ring.ts STRIPS; their corners have no humps)
  const MID = SIDE + GAP, humps = (x: number, z: number): number => { const ax = Math.abs(x), az = Math.abs(z); return ax > SIDE && az > SIDE ? 0 : ax > az ? uneven(x - Math.sign(x) * MID, z) : uneven(z - Math.sign(z) * MID, -x); };
  const over = (x: number, z: number): number => Math.max(OVER, humps(x, z) + HUMPS) + SWELLS * smooth(-.2, .9, vnoise(x / 9, z / 9, 611));
  /** The room's bed comes up to the sand here, so the sand starts in it. */
  const flush = (x: number, z: number): boolean => raw(held(x), held(z)) > SHORE - .5;
  const start = (x: number, z: number): number => { const own = raw(held(x), held(z)), top = verge(held(x), held(z)) + over(held(x), held(z)); return flush(x, z) ? Math.min(own, top) : top; };
  const bed = (x: number, z: number): number => { const d = past(x, z); if (d <= 0) return raw(x, z); const v = verge(x, z); if (v > END) return v; const full = v + over(x, z); return flush(x, z) ? mix(Math.min(full, start(x, z)), full, Math.min(1, d / RISE)) : full; };

  /** How much the sand here looks like the rock under its edge: 1 on the edge over a ledge, 0 elsewhere. */
  const ledge = (x: number, z: number): number => { const d = past(x, z), [a, b, c, e] = LEDGE; if (d >= FADES || flush(x, z)) return 0; const deep = SEA - raw(held(x), held(z)); return smooth(a, b, deep) * (1 - smooth(c, e, deep)) * (1 - smooth(0, FADES, d)); };

  // the shore, once round: places on the zone's edge, and the way out from each; at a corner the ways fan out
  const round: { x: number; z: number; dx: number; dz: number; end: number; mouth: boolean }[] = [], reaches = new Map<string, number>(), spot = (x: number, z: number): string => `${Math.round(x / STEP)} ${Math.round(z / STEP)}`;
  const put = (x: number, z: number, dx: number, dz: number, mouth: boolean): void => {
    let low = 0, high = 26; if (verge(x, z) >= END) high = 0; else for (let i = 0; i < 40; i++) { const d = (low + high) / 2; if (verge(x + dx * d, z + dz * d) < END) low = d; else high = d; }
    const end = high - UNEVEN * smooth(-.4, .8, vnoise((x + dx * high) / 14, (z + dz * high) / 14, 613)); round.push({ x, z, dx, dz, end: end < 1.5 ? 0 : end, mouth }); if (dx === 0 || dz === 0) reaches.set(spot(x, z), Math.max(reaches.get(spot(x, z)) ?? 0, end < 1.5 ? 0 : end));
  };
  const n = 2 * SIDE / STEP; [[-1, -1, 1, 0], [1, -1, 0, 1], [1, 1, -1, 0], [-1, 1, 0, -1]].forEach(([x, z, sx, sz]) => {
    for (let i = 0; i <= n; i++) { const s = i * STEP; put(x * SIDE + sx * s, z * SIDE + sz * s, sz, -sx, Math.abs(s - SIDE) < MOUTH); }
    for (let k = 1; k < FAN; k++) { const a = k / FAN * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); put(x * SIDE + sx * 2 * SIDE, z * SIDE + sz * 2 * SIDE, sz * c + sx * s, -sx * c + sz * s, false); }
  });

  /** Between two places on the ring's step the sand lies as far as their sides' brims. */
  const sandy = (x: number, z: number): boolean => {
    const wide = Math.abs(x) > Math.abs(z), s = wide ? z : x, low = Math.floor(s / STEP) * STEP, has = (v: number): boolean => (reaches.get(wide ? spot(Math.sign(x) * SIDE, v) : spot(v, Math.sign(z) * SIDE)) ?? 0) > 0, a = has(low), b = has(Math.min(SIDE, low + STEP));
    return a && b ? true : a ? s - low < BRIM : b ? low + STEP - s < BRIM : false;
  };
  const tint = new Color(), beach: Beach = {
    bed, start, sandy,
    looks: (x, z, most) => { const d = past(x, z), here = Math.min(most, SEA - bed(x, z)); return d <= 0 ? here : mix(Math.min(most, SEA - raw(held(x), held(z))), here, smooth(0, 10, d + 1.6 * vnoise(x / 11, z / 11, 617) * Math.min(1, d / 3))); },
    sand: (row) => {
      type P = [number, number, number];
      const line = ({ x, z, dx, dz, end }: typeof round[number]): P[] => {
        const at = (d: number, y?: number): P => { const px = x + dx * d, pz = z + dz * d; return [px, y ?? bed(px, pz), pz]; }, first = start(x, z), full = Math.max(RISE, end - BRIM);
        // (none of it goes in under the room's land: the road's ring would take it for the land's edge)
        const rises = flush(x, z) && raw(held(x), held(z)) <= first + 1e-6, under = at(0, first - (rises ? .15 : .4)); if (!end) return Array.from({ length: ROWS + 4 }, () => at(.02, first - .1));
        const last = at(end); last[1] = verge(last[0], last[2]) + Math.min(0, humps(last[0], last[2])) - .15; return [under, at(0, first), ...Array.from({ length: ROWS + 1 }, (_, j) => at(mix(RISE, full, j / ROWS))), last];
      };
      const corner = ([x, y, z]: P): number[] => {
        const e = .6, gx = (bed(x + e, z) - bed(x - e, z)) / (2 * e), gz = (bed(x, z + e) - bed(x, z - e)) / (2 * e), near = past(x, z) < 1 || Math.hypot(gx, gz) > .6, l = Math.hypot(gx, 1, gz), up = near ? [0, 1, 0] : [-gx / l, 1 / l, -gz / l];
        upperColor(x, z, Math.max(y, -3.3), up[1], -1, tint);
        const k = ledge(x, z); if (k > 0) {
          const ox = x - held(x), oz = z - held(z), o = Math.hypot(ox, oz), side = Math.abs(x) >= Math.abs(z), into = o > 1e-6 ? [-ox / o, -oz / o] : side ? [-Math.sign(x), 0] : [0, -Math.sign(z)];
          const n = [mix(up[0], into[0], k), mix(up[1], 0, k), mix(up[2], into[1], k)], long = Math.hypot(...n); n.forEach((v, i) => { up[i] = v / long; });
          tint.setRGB(mix(tint.r, ROCK[0], k), mix(tint.g, ROCK[1], k), mix(tint.b, ROCK[2], k), LinearSRGBColorSpace);
        }
        return [x, y, z, ...up, tint.r, tint.g, tint.b, 0, 0, 0, 0];
      };
      const tri = (a: P, b: P, c: P): void => { const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), size = Math.hypot((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny, (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); if (size < 1e-6) return; for (const p of ny >= 0 ? [a, b, c] : [a, c, b]) row(corner(p)); };
      /** The sand's side: the same rows, a brim's width on towards `to`, where no sand lies, and under the grass and its humps. */
      const side = (o: typeof round[number], rows: P[], to: typeof round[number]): P[] => {
        const l = Math.hypot(to.x - o.x, to.z - o.z), ux = (to.x - o.x) / l * BRIM, uz = (to.z - o.z) / l * BRIM;
        return rows.map(([x, , z], j) => { const px = x + ux, pz = z + uz; return [px, Math.min(verge(px, pz) + Math.min(0, humps(px, pz)) - .3, j < 2 ? rows[0][1] : Infinity), pz]; });
      };
      const lines = round.map(line);
      lines.forEach((l, i) => { const k = (i + 1) % lines.length, a = round[i], b = round[k]; if (!a.end && !b.end) return; const p = a.end ? l : side(b, lines[k], a), q = b.end ? lines[k] : side(a, l, b); for (let j = 0; j + 1 < p.length; j++) if ((i + j) % 2) { tri(p[j], q[j], q[j + 1]); tri(p[j], q[j + 1], p[j + 1]); } else { tri(p[j], q[j], p[j + 1]); tri(q[j], q[j + 1], p[j + 1]); } });
    },
    sow: (lists) => {
      const chance = rng('driftwood beach'), out: Sown[] = [], up = new Vector3(0, 1, 0), wide = round.length * STEP, all = [...lists].filter((l) => l.layer === 'upper');
      for (const s of SOWS) {
        const likes = all.filter((l) => l.type === s.type).flatMap((l) => l.m.map((m, i) => ({ m, c: l.c[i] ?? new Color(1, 1, 1), variant: l.variant }))).filter(({ m }) => m.elements[13] > s.likes[0] && m.elements[13] < s.likes[1]); if (!likes.length) throw new Error(`driftwood: the room has no ${s.type} on its shores`);
        for (let k = Math.round(wide / s.every / (s.group ?? 1)); k > 0; k--) {
          const o = round[Math.floor(chance() * round.length)], t = mix(s.from, s.to, chance()), spread = chance() * 6; if (o.end < 9 || (o.mouth && s.type !== 'shell')) continue;
          for (let g = 0; g < (s.group ?? 1); g++) {
            const d = o.end - (o.end - 2) * t - (g ? chance() * 1.6 : 0), a = g ? (chance() - .5) * (4 + spread) : 0, x = o.x + o.dx * d - o.dz * a, z = o.z + o.dz * d + o.dx * a, like = likes[Math.floor(chance() * likes.length)], at = new Vector3(), q = new Quaternion(), size = new Vector3();
            if (past(x, z) < 2) continue; like.m.decompose(at, q, size); q.premultiply(new Quaternion().setFromAxisAngle(up, chance() * Math.PI * 2)); out.push({ type: s.type, variant: like.variant, m: new Matrix4().compose(at.set(x, bed(x, z) - .02, z), q, size), c: like.c, ours: true });
          }
        }
      }
      return out;
    },
    // (in loose groups along the sand and in the shallows, as on the camp's beach)
    boulders: () => {
      const chance = rng('driftwood boulders'), out: Matrix4[] = []; for (let k = 0; k < 26; k++) {
        const o = round[Math.floor(chance() * round.length)], first = 5 + chance() * 9; if (o.end < 12 || o.mouth) continue;
        for (let g = 0, many = 1 + Math.floor(chance() * 3); g < many; g++) { const d = first + (g ? (chance() - .5) * 4 : 0), a = g ? (chance() - .5) * 7 : 0, size = (g ? .4 : .75) + chance() * .45, x = o.x + o.dx * d - o.dz * a, z = o.z + o.dz * d + o.dx * a; if (past(x, z) < 3) continue; out.push(new Matrix4().makeRotationY(chance() * 6.283).multiply(new Matrix4().makeScale(size, size, size)).setPosition(x, bed(x, z) - .14 * size, z)); }
      }
      return out;
    },
  };
  made.set(land, beach); return beach;
}
