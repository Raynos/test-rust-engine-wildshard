// Pine Hollow — the zone plan. Pure math (no three.js) so tools and game logic can share it.
// Coordinates: x east, z south, y up. The zone cube spans [-250, 250] on every axis.
// Forest floor sits around y = 0..40 (the crag rises to ~90), the elven realm lives at
// y = 95..160 in the giant firs, the dwarven realm runs from y = -15 down to y = -245.
import { fbm2, noise2, ridged2, smoothstep, clamp, lerp, mulberry32 } from '../core/noise.ts';

export const WORLD_HALF = 250;
export const GRID_HALF = 330; // baked terrain extends past the playable cube so the forest never ends in a void
export const GRID_N = GRID_HALF * 2 + 1;

export const MANA = { x: 0, z: 0, trunkR: 21, rootR: 50, top: 250 };
export const CRAG = { x: -152, z: -146, h: 76, topR: 15 };
export const POND = { x: -88, z: 168, r: 34 };

export interface PathDef { id: string; pts: [number, number][]; w: number; closed?: boolean; kind: 'track' | 'trail'; /** graded height the last point must meet (a landing stage on the water) */ endY?: number }
export interface Poi { id: string; name: string; x: number; z: number; r: number; flatten?: boolean; clear?: boolean }

const ring: [number, number][] = [];
for (let i = 0; i < 40; i++) {
  const a = (i / 40) * Math.PI * 2;
  const r = 78 + 5 * Math.sin(a * 3 + 1) + 3 * Math.sin(a * 7);
  ring.push([Math.sin(a) * r, Math.cos(a) * r]);
}

export const PATHS: PathDef[] = [
  { id: 'south', kind: 'track', w: 2.6, pts: [[0, 330], [1, 262], [2, 236], [-3, 205], [4, 182], [2, 160], [-2, 136], [3, 110], [0, 84]] },
  { id: 'north', kind: 'track', w: 2.6, pts: [[0, -330], [0, -262], [-4, -225], [5, -190], [-3, -150], [2, -112], [0, -82]] },
  { id: 'east', kind: 'track', w: 2.6, pts: [[330, 0], [262, 2], [225, -4], [190, 3], [158, -1], [125, 4], [98, -2], [80, 0]] },
  { id: 'west', kind: 'track', w: 2.6, pts: [[-330, 0], [-262, 0], [-228, 5], [-195, -3], [-160, 4], [-125, -2], [-98, 2], [-80, 0]] },
  { id: 'ring', kind: 'track', w: 2.4, pts: ring, closed: true },
  { id: 'lodge', kind: 'trail', w: 1.5, pts: [[-2, 136], [-22, 131], [-42, 124], [-54, 121]] },
  { id: 'dock', kind: 'trail', w: 1.1, pts: [[-54, 124], [-60, 134], [-64, 141]], endY: 0.62 },
  { id: 'camp1', kind: 'trail', w: 1.0, pts: [[4, 182], [30, 196], [52, 203], [72, 198]] },
  { id: 'cabin', kind: 'trail', w: 1.0, pts: [[3, 110], [28, 104], [48, 96], [62, 92]] },
  { id: 'sawmill', kind: 'trail', w: 1.8, pts: [[-160, 4], [-166, 18], [-174, 32]] },
  { id: 'mill', kind: 'trail', w: 1.4, pts: [[125, 4], [130, 12], [127.8, 21], [126.3, 28.6], [129.5, 31.6], [132, 31.7]] }, // round to the door (it ran into the back wall)
  // (falls and cragfoot go round the Brakkenhold crag and the Ashcloak palisade, past its gate, not through them)
  { id: 'falls', kind: 'trail', w: 1.0, pts: [[142, 2], [138, -40], [137, -80], [143.5, -100], [144, -116], [141, -132], [142, -148]] },
  { id: 'cragfoot', kind: 'trail', w: 1.2, pts: [[-125, -2], [-120, -36], [-101, -48], [-93, -64], [-97, -84], [-104, -98]] },
  // Spiral ramp up the crag to the lookout.
  { id: 'crag', kind: 'trail', w: 1.5, pts: cragSpiral() },
  { id: 'maw', kind: 'trail', w: 1.0, pts: [[-3, -150], [-22, -164], [-42.6, -175.2]] }, // (ended on the pit's rim)
  // The old survey trail takes the high side of the Maw. The direct line ran into the lip of the pit.
  { id: 'hush', kind: 'trail', w: 1.35, pts: [[-4, -234], [-17, -241], [-36, -239], [-55, -230]] },
  { id: 'greywood', kind: 'trail', w: 1.0, pts: [[5, -190], [40, -200], [78, -206], [104, -196]] },
  { id: 'gate', kind: 'trail', w: 1.4, pts: [[98, -2], [104, -38], [112, -76], [118, -104]] },
];

function cragSpiral(): [number, number][] {
  const pts: [number, number][] = [[-104, -98]];
  // one and a quarter turns, radius shrinking as it climbs
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    const a = 0.75 + t * Math.PI * 2.55; // start on the south-east flank
    const r = lerp(54, 12, Math.pow(t, 0.85));
    pts.push([CRAG.x + Math.sin(a) * r, CRAG.z + Math.cos(a) * r]);
  }
  return pts;
}

// River: [x, z, waterY, halfWidth]
export const RIVER_UPPER: [number, number, number, number][] = [
  [226, -330, 31.4, 3.5], [216, -262, 31.2, 3.5], [198, -214, 31.0, 3.5], [181, -188, 30.8, 3.8], [170, -175, 30.6, 4.2],
];
export const RIVER_LOWER: [number, number, number, number][] = [
  [160, -164, 6.6, 10], [152, -148, 6.5, 8], [149, -120, 6.1, 4.5], [166, -72, 5.3, 4.5], [162, -22, 4.5, 4.8],
  [150, 16, 4.0, 5.2], [128, 62, 3.1, 5.2], [92, 108, 2.3, 5.5], [46, 142, 1.5, 5.5], [5, 160, 1.0, 6],
  [-28, 166, 0.5, 7], [-58, 168, 0.0, 22], [-88, 168, 0.0, 34], [-116, 180, 0.0, 16], [-150, 197, -0.5, 6],
  [-195, 216, -1.1, 6], [-262, 236, -1.8, 6], [-330, 250, -2.2, 6],
];
/** Castor Weir, the beaver dam in the lower river (src/world/sites2.ts): centre, yaw, water level.
 *  Its log pile lies down the middle of the channel, `half` m each way along the river. The Alder
 *  Canoe passes it on the wide (+yaw-normal) side, its keel `pass` m off the pile's middle
 *  (src/game/director.ts). */
export const WEIR = { x: 110, z: 85, yaw: 0.66, y: 2.75, half: 7.5, pass: 3.0 };
export const WATERFALL ={ top: [170, -175, 30.6] as const, bottom: [161, -165, 6.6] as const, width: 8 };

export const POIS: Poi[] = [
  { id: 'start', name: 'South Track', x: 2, z: 226, r: 15, clear: true },
  { id: 'lodge', name: 'Hollow Lodge', x: -58, z: 116, r: 21, flatten: true, clear: true },
  { id: 'dock', name: 'Stillwater Dock', x: -65, z: 142, r: 5, clear: true },
  { id: 'camp1', name: "Tanner's Camp", x: 74, z: 198, r: 10, flatten: true, clear: true },
  { id: 'cabin', name: "Ranger's Cabin", x: 66, z: 90, r: 10, flatten: true, clear: true },
  { id: 'mill', name: 'Alder Watermill', x: 134, z: 26, r: 13, flatten: true, clear: true },
  { id: 'sawmill', name: 'Barrow Sawmill', x: -178, z: 40, r: 24, flatten: true, clear: true },
  { id: 'poachers', name: 'Ashcloak Camp', x: -112, z: -62, r: 16, flatten: true, clear: true }, // (r 13 left its palisade, at 14.5, among the trees)
  { id: 'lookout', name: 'Cinder Lookout', x: CRAG.x, z: CRAG.z, r: 13, clear: true },
  { id: 'falls', name: 'Mossfall', x: 150, z: -150, r: 10, clear: true },
  { id: 'gate', name: 'Brakkenhold Gate', x: 121, z: -110, r: 14, flatten: true, clear: true },
  { id: 'maw', name: 'The Maw', x: -48, z: -180, r: 12, clear: true },
  { id: 'stones', name: 'The Listening Stones', x: 106, z: -196, r: 11, flatten: true, clear: true },
  { id: 'mana', name: 'The Heartpine', x: 0, z: 0, r: 46, clear: true },
  { id: 'camp2', name: 'Elk Meadow', x: -60, z: 40, r: 16, clear: true },
  { id: 'liftbase', name: 'The Whisper Lift', x: 62, z: -48, r: 9, flatten: true, clear: true },
];
export const poi = (id: string): Poi => { const p = POIS.find((q) => q.id === id); if (!p) throw new Error('poi ' + id); return p; };

/** Catmull-Rom resample of a polyline with extra per-point channels. Returns flat arrays per sample. */
export function resample(pts: number[][], step: number, closed = false): number[][] {
  const out: number[][] = [];
  const n = pts.length;
  const get = (i: number) => (closed ? pts[((i % n) + n) % n] : pts[clamp(i, 0, n - 1)]);
  const segs = closed ? n : n - 1;
  for (let s = 0; s < segs; s++) {
    const p0 = get(s - 1), p1 = get(s), p2 = get(s + 1), p3 = get(s + 2);
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const k = Math.max(1, Math.ceil(len / step));
    for (let i = 0; i < k; i++) {
      const t = i / k, t2 = t * t, t3 = t2 * t;
      const o: number[] = [];
      for (let c = 0; c < p1.length; c++) {
        o.push(c < 2
          ? 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)
          : lerp(p1[c], p2[c], t));
      }
      out.push(o);
    }
  }
  if (!closed) out.push(pts[n - 1].slice());
  return out;
}

/** Natural terrain before rivers, paths and clearings are cut in. */
export function rawHeight(x: number, z: number): number {
  let h = 7 + fbm2(x * 0.0075 + 3.1, z * 0.0075 - 1.7, 4) * 11 + fbm2(x * 0.035, z * 0.035, 3) * 1.6;
  // The high crag (north-west): granite dome with broken terraces.
  {
    const dx = x - CRAG.x, dz = z - CRAG.z;
    const d = Math.hypot(dx, dz);
    if (d < 130) {
      const ang = Math.atan2(dx, dz);
      const wob = 1 + 0.16 * Math.sin(ang * 3 + 0.6) + 0.08 * Math.sin(ang * 7 + 2.0);
      const r = d / wob;
      let c = Math.pow(1 - smoothstep(CRAG.topR, 112, r), 1.55) * CRAG.h;
      const rough = ridged2(x * 0.02 + 9, z * 0.02 + 4, 3);
      c *= 0.86 + 0.2 * rough;
      // terraces
      const step = 13;
      const k = c / step, f = k - Math.floor(k);
      const terr = (Math.floor(k) + smoothstep(0.32, 0.68, f)) * step;
      const tm = smoothstep(-0.2, 0.35, noise2(x * 0.018 - 4, z * 0.018 + 8));
      c = lerp(c, terr, 0.75 * tm);
      c = lerp(c, CRAG.h, smoothstep(CRAG.topR + 9, CRAG.topR - 1, d));
      h += c;
    }
  }
  // North-east highland with a cliff edge facing south-west (the falls drop over it).
  {
    const d = (x - z) * 0.7071 - 236 + noise2(x * 0.02, z * 0.02) * 16 + noise2(x * 0.07, z * 0.07) * 3;
    const m = smoothstep(-9, 6, d);
    h = lerp(h, 32 + fbm2(x * 0.02, z * 0.02, 3) * 3.5 + smoothstep(0, 120, d) * 14, m);
  }
  // Heartpine root mound.
  {
    const d = Math.hypot(x - MANA.x, z - MANA.z);
    h += 5.5 * smoothstep(74, 24, d);
  }
  // The south track enters over a low rise: the first view looks down the valley to the Heartpine.
  {
    const d = Math.hypot(x - 2, z - 270);
    h += 12.5 * smoothstep(100, 28, d);
  }
  // Border ridges so the world closes in beyond the playable cube.
  {
    const e = Math.max(Math.abs(x), Math.abs(z));
    h += smoothstep(255, 330, e) * (16 + 14 * fbm2(x * 0.02, z * 0.02, 2));
  }
  return h;
}

/** Paths are graded from samples this far apart (m). */
const PATH_STEP = 1.2;
/** Ground this close to a river bank (or in it) is left to the river: a bridge spans it. */
export const BRIDGE_DIST = 2.5;
/** A path's steepest grade, rise over run (0.6 is 31 degrees: well inside the 46 degree walk limit). */
export const MAX_GRADE = 0.6;
/** Metres over which a trail is brought to the height of the path it joins. */
const JOIN_BLEND = 14;

/** Samples over water take the straight line between the dry samples either side (the bridge line). */
function bridgeWater(hs: number[], wet: boolean[]): void {
  for (let i = 0; i < hs.length; i++) {
    if (!wet[i]) continue;
    let j = i; while (j < hs.length && wet[j]) j++;
    const a = i - 1, b = j;
    for (let k = i; k < j; k++) {
      if (a >= 0 && b < hs.length) hs[k] = hs[a] + (hs[b] - hs[a]) * ((k - a) / (b - a));
      else if (a >= 0) hs[k] = hs[a];
      else if (b < hs.length) hs[k] = hs[b];
    }
    i = j;
  }
}

/** Hold the rise between consecutive samples to `grade` times their distance. `fixed` are the indices
 *  that keep their height (the ends where a trail joins another path); none for a free path or a loop. */
export function limitGrade(sm: number[], pts: number[][], grade: number, fixed: number[], closed = false): void {
  const n = sm.length;
  // the rise allowed between sample i - 1 and i
  const st = pts.map((q, i) => grade * Math.hypot(q[0] - pts[(i + n - 1) % n][0], q[1] - pts[(i + n - 1) % n][1]));
  const keep = new Set(fixed);
  const fwd = (): void => { for (let i = 1; i < n; i++) if (!keep.has(i)) sm[i] = clamp(sm[i], sm[i - 1] - st[i], sm[i - 1] + st[i]); if (closed) sm[0] = clamp(sm[0], sm[n - 1] - st[0], sm[n - 1] + st[0]); };
  const back = (): void => { for (let i = n - 2; i >= 0; i--) if (!keep.has(i)) sm[i] = clamp(sm[i], sm[i + 1] - st[i + 1], sm[i + 1] + st[i + 1]); };
  // alternate until both directions hold (a pinned end is never moved; the other end gives way)
  for (let k = 0; k < 6; k++) { if (keep.has(n - 1) && !keep.has(0)) { back(); fwd(); } else { fwd(); back(); } }
  if (keep.has(0)) fwd(); else if (keep.has(n - 1)) back();
  else fwd();
}

/** Where a path crosses water: the dry, graded points either side, a bridge's two ends. */
export function crossings(id: string): { a: [number, number]; b: [number, number] }[] {
  const p = PATHS.find((q) => q.id === id);
  if (!p) return [];
  const s = resample(p.pts, PATH_STEP, p.closed), out: { a: [number, number]; b: [number, number] }[] = [];
  const wet = s.map(([x, z]) => riverDistance(x, z) < BRIDGE_DIST);
  for (let i = 1; i < s.length; i++) {
    if (!wet[i] || wet[i - 1]) continue;
    let j = i; while (j < s.length && wet[j]) j++;
    if (j >= s.length) break;
    // one more sample onto the graded road at each end
    const a = s[Math.max(0, i - 2)], b = s[Math.min(s.length - 1, j + 1)];
    out.push({ a: [a[0], a[1]], b: [b[0], b[1]] });
    i = j;
  }
  return out;
}

export interface Heightfield {
  n: number; half: number;
  h: Float32Array;        // final ground height
  pathDist: Float32Array; // metres to the nearest path edge (<= 0 on the path)
  riverDist: Float32Array;// metres to the river bank (<= 0 in water)
  waterY: Float32Array;   // water surface height of the nearest river sample
  clear: Float32Array;    // 0..1 — 1 = inside a clearing (no trees)
}

let HF: Heightfield | null = null;
export function heightfield(): Heightfield { return HF ?? (HF = bake()); }

function bake(): Heightfield {
  const n = GRID_N, half = GRID_HALF;
  const h = new Float32Array(n * n), pathDist = new Float32Array(n * n).fill(1e3), riverDist = new Float32Array(n * n).fill(1e3);
  const waterY = new Float32Array(n * n).fill(-1e3), clear = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = rawHeight(i - half, j - half);

  const stamp = (x: number, z: number, rad: number, fn: (idx: number, d: number) => void) => {
    const i0 = Math.max(0, Math.floor(x - rad + half)), i1 = Math.min(n - 1, Math.ceil(x + rad + half));
    const j0 = Math.max(0, Math.floor(z - rad + half)), j1 = Math.min(n - 1, Math.ceil(z + rad + half));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(i - half - x, j - half - z);
      if (d <= rad) fn(j * n + i, d);
    }
  };

  // Rivers: carve a bed and pull the banks toward the water line.
  for (const river of [RIVER_UPPER, RIVER_LOWER]) {
    const s = resample(river, 1.0);
    for (const [x, z, wy, w] of s) {
      stamp(x, z, w + 46, (idx, d) => {
        const dd = d - w;
        if (dd < riverDist[idx]) { riverDist[idx] = dd; waterY[idx] = wy; }
      });
    }
  }
  for (let idx = 0; idx < n * n; idx++) {
    const d = riverDist[idx];
    if (d > 500) continue;
    const wy = waterY[idx];
    const x = (idx % n) - half, z = Math.floor(idx / n) - half;
    const bedNoise = noise2(x * 0.3, z * 0.3) * 0.25;
    const natural = Math.max(h[idx], wy + 0.9 + Math.min(d, 30) * 0.16);
    const bank = wy + 0.25 + Math.max(0, d) * 0.42 + noise2(x * 0.15, z * 0.15) * 0.5 * smoothstep(0, 6, d);
    let v = lerp(Math.min(bank, natural + 2), natural, smoothstep(2, 30, d));
    const bed = wy - 0.45 - 1.5 * smoothstep(0, -5, d) + bedNoise;
    v = lerp(v, bed, smoothstep(1.4, -0.6, d));
    h[idx] = v;
  }

  // Clearings.
  for (const p of POIS) {
    const cx = Math.round(p.x + half), cz = Math.round(p.z + half);
    const ch = h[cz * n + cx];
    stamp(p.x, p.z, p.r + 9, (idx, d) => {
      const m = smoothstep(p.r + 8, p.r - 2, d);
      if (p.clear) clear[idx] = Math.max(clear[idx], smoothstep(p.r + 3, p.r - 1, d));
      // a pad never buries the river: the bed and its banks keep their shape, the pad meets them over a few metres
      if (p.flatten) h[idx] = lerp(h[idx], ch, m * smoothstep(0.2, 2.4, riverDist[idx]));
    });
  }

  // Paths: graded cut-and-fill so trails stay walkable on steep ground. Each path is smoothed along
  // its arc, carried level over water (the bridge line, so the bed does not drag the banks down),
  // joined to the path it starts or ends on at that path's height, and held to a walkable grade.
  const graded: { p: PathDef; s: number[][]; sm: number[] }[] = [];
  for (const p of PATHS) {
    const s = resample(p.pts, PATH_STEP, p.closed);
    const at = (x: number, z: number): number => clamp(Math.round(z + half), 0, n - 1) * n + clamp(Math.round(x + half), 0, n - 1);
    const hs = s.map(([x, z]) => h[at(x, z)]);
    bridgeWater(hs, s.map(([x, z]) => riverDist[at(x, z)] < BRIDGE_DIST));
    // smooth along the arc
    const win = p.id === 'crag' ? 9 : 7;
    let sm = hs.slice();
    for (let pass = 0; pass < 3; pass++) {
      const next = sm.slice();
      for (let i = 0; i < sm.length; i++) {
        let a = 0, c = 0;
        for (let k = -win; k <= win; k++) {
          const q = p.closed ? ((i + k) % sm.length + sm.length) % sm.length : clamp(i + k, 0, sm.length - 1);
          a += sm[q]; c++;
        }
        next[i] = a / c;
      }
      sm = next;
    }
    // junctions: an end on an earlier path takes that path's graded height there, blended in
    const pins: [number, number][] = [];
    if (!p.closed) for (const end of [0, s.length - 1]) {
      let best = Infinity, pin = 0;
      if (end > 0 && p.endY !== undefined) { best = 0; pin = p.endY; }
      else for (const g of graded) {
        const reach = g.p.w + 1.5;
        for (let i = 0; i < g.s.length; i++) { const d = Math.hypot(g.s[i][0] - s[end][0], g.s[i][1] - s[end][1]); if (d < reach && d < best) { best = d; pin = g.sm[i]; } }
      }
      if (best < Infinity) {
        const dh = pin - sm[end];
        for (let i = 0; i < s.length; i++) sm[i] += dh * (1 - smoothstep(0, JOIN_BLEND, Math.abs(i - end) * PATH_STEP));
        pins.push([end, pin]);
      }
    }
    limitGrade(sm, s, MAX_GRADE, pins.map((q) => q[0]), p.closed);
    graded.push({ p, s, sm });
  }
  // Cut and fill toward the nearest path: each cell takes the graded height of the nearest point on
  // the nearest path (along its segment, so the grade is smooth), never a blend of two paths.
  const pathPh = new Float32Array(n * n), landing = new Uint8Array(n * n);
  for (const { p, s, sm } of graded) {
    const segs = p.closed ? s.length : s.length - 1, R = p.w + 7;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % s.length, ax = s[i][0], az = s[i][1], bx = s[j][0], bz = s[j][1], ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-9;
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx) - R + half)), i1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx) + R + half));
      const j0 = Math.max(0, Math.floor(Math.min(az, bz) - R + half)), j1 = Math.min(n - 1, Math.ceil(Math.max(az, bz) + R + half));
      for (let gj = j0; gj <= j1; gj++) for (let gi = i0; gi <= i1; gi++) {
        const x = gi - half, z = gj - half, t = clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1);
        const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
        if (d > R) continue;
        const idx = gj * n + gi, dd = d - p.w;
        if (dd < pathDist[idx]) { pathDist[idx] = dd; pathPh[idx] = sm[i] + (sm[j] - sm[i]) * t; landing[idx] = p.endY !== undefined ? 1 : 0; }
      }
    }
  }
  for (let idx = 0; idx < n * n; idx++) {
    const dd = pathDist[idx];
    if (dd > 5.5) continue;
    const m = smoothstep(5.5, 0.2, dd), v = lerp(h[idx], pathPh[idx] - 0.06 * smoothstep(1, -0.5, dd), m * m);
    // at the water a path only cuts the bank down to its line, never fills: bridges span the bed;
    // a path that ends at a landing stage is built up to meet it
    h[idx] = riverDist[idx] < BRIDGE_DIST && !landing[idx] ? Math.min(h[idx], v) : v;
  }
  // A narrow shelf of washed gravel around the torch. Grade the actual
  // heightfield so collision, the bank and the foot solver agree.
  for (let x=-112; x<=-94; x++) for(let z=129;z<=145;z++) {
    const i=(z+half)*n+x+half;
    const d=z-136.43+(x+103)*0.53;
    const w=smoothstep(2.58,0.72,Math.abs(d))*smoothstep(8.3,4.7,Math.abs(x+103));
    h[i]=lerp(h[i],0.44-0.08*d+0.014*Math.sin(x*2.3-z),w);
  }
  return { n, half, h, pathDist, riverDist, waterY, clear };
}

function sample(a: Float32Array, x: number, z: number, hf: Heightfield): number {
  const fx = clamp(x + hf.half, 0, hf.n - 1.001), fz = clamp(z + hf.half, 0, hf.n - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const k = j * hf.n + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + hf.n] * (1 - u) + a[k + hf.n + 1] * u) * v;
}
export function groundHeight(x: number, z: number): number { const hf = heightfield(); return sample(hf.h, x, z, hf); }
export function pathDistance(x: number, z: number): number { const hf = heightfield(); return sample(hf.pathDist, x, z, hf); }
export function riverDistance(x: number, z: number): number { const hf = heightfield(); return sample(hf.riverDist, x, z, hf); }
export function clearingAt(x: number, z: number): number { const hf = heightfield(); return sample(hf.clear, x, z, hf); }
/** Water surface height at a point, or -Infinity when the point is on dry land. */
export function waterLevel(x: number, z: number): number {
  const hf = heightfield();
  if (sample(hf.riverDist, x, z, hf) > 0.6) return -Infinity;
  const i = clamp(Math.round(x + hf.half), 0, hf.n - 1), j = clamp(Math.round(z + hf.half), 0, hf.n - 1);
  return hf.waterY[j * hf.n + i];
}
export function groundNormal(x: number, z: number, out: { x: number; y: number; z: number }): void {
  const e = 0.75;
  const dx = groundHeight(x + e, z) - groundHeight(x - e, z), dz = groundHeight(x, z + e) - groundHeight(x, z - e);
  const l = Math.hypot(dx, 2 * e, dz);
  out.x = -dx / l; out.y = (2 * e) / l; out.z = -dz / l;
}

// ---------------------------------------------------------------------------------------------
// Forest population
export const Species = { Pine: 0, Spruce: 1, Birch: 2, Giant: 3 } as const;
export type Species = (typeof Species)[keyof typeof Species];
export interface TreeInst { x: number; y: number; z: number; s: number; rot: number; sp: Species; r: number; variant: number }

/** The giant firs that carry the elven realm. Hand-placed ring around the Heartpine. */
export const GIANTS: { x: number; z: number; h: number; r: number }[] = (() => {
  const out: { x: number; z: number; h: number; r: number }[] = [];
  const rnd = mulberry32(77);
  const rings = [[118, 9, 0.2], [176, 13, 0.0], [226, 15, 0.3]];
  for (const [rad, cnt, off] of rings) {
    for (let i = 0; i < cnt; i++) {
      const a = ((i + off) / cnt) * Math.PI * 2 + (rnd() - 0.5) * 0.22;
      const rr = rad + (rnd() - 0.5) * 22;
      const x = Math.sin(a) * rr, z = Math.cos(a) * rr;
      out.push({ x, z, h: 150 + rnd() * 34, r: 3.6 + rnd() * 1.7 });
    }
  }
  return out;
})();

let TREES: TreeInst[] | null = null;
export function trees(): TreeInst[] { return TREES ?? (TREES = populate()); }

function populate(): TreeInst[] {
  const hf = heightfield();
  const rnd = mulberry32(2026);
  const out: TreeInst[] = [];
  const keepGiants: typeof GIANTS = [];
  for (const g of GIANTS) {
    // nudge giants off paths, water and the crag summit
    let { x, z } = g;
    for (let k = 0; k < 24; k++) {
      const bad = pathDistance(x, z) < g.r + 3 || riverDistance(x, z) < g.r + 4 || clearingAt(x, z) > 0.05 || Math.hypot(x - CRAG.x, z - CRAG.z) < 60;
      if (!bad) break;
      x += (rnd() - 0.5) * 14; z += (rnd() - 0.5) * 14;
    }
    g.x = x; g.z = z;
    keepGiants.push(g);
    out.push({ x, y: groundHeight(x, z) - 1.2, z, s: g.h, rot: rnd() * 6.28, sp: Species.Giant, r: g.r, variant: (rnd() * 3) | 0 });
  }
  const cell = 5.2;
  const ext = GRID_HALF - 6;
  for (let gz = -ext; gz < ext; gz += cell) for (let gx = -ext; gx < ext; gx += cell) {
    const x = gx + rnd() * cell, z = gz + rnd() * cell;
    const dens = 0.62 + 0.3 * noise2(x * 0.012 + 40, z * 0.012 - 13) + 0.18 * noise2(x * 0.06, z * 0.06);
    if (rnd() > dens) continue;
    const pd = sample(hf.pathDist, x, z, hf), rd = sample(hf.riverDist, x, z, hf);
    if (pd < 1.6 || rd < 1.8) continue;
    if (sample(hf.clear, x, z, hf) > 0.25 + rnd() * 0.3) continue;
    const dm = Math.hypot(x - MANA.x, z - MANA.z);
    if (dm < MANA.rootR + rnd() * 10) continue;
    let near = false;
    for (const g of keepGiants) if (Math.hypot(x - g.x, z - g.z) < g.r + 2.5) { near = true; break; }
    if (near) continue;
    const y = sample(hf.h, x, z, hf);
    const e = 1.5;
    const slope = Math.hypot(sample(hf.h, x + e, z, hf) - sample(hf.h, x - e, z, hf), sample(hf.h, x, z + e, hf) - sample(hf.h, x, z - e, hf)) / (2 * e);
    if (slope > 1.15) continue;
    // species by habitat
    const moist = smoothstep(26, 3, rd) * 0.8 + 0.35 * noise2(x * 0.02 - 7, z * 0.02 + 21);
    const dry = smoothstep(14, 40, y) * 0.6 + slope * 0.5 + 0.4 * noise2(x * 0.016 + 90, z * 0.016 + 3);
    const edge = smoothstep(9, 2, pd) * 0.35 + smoothstep(8, 1, rd) * 0.3;
    let sp: Species;
    const u = rnd();
    if (u < 0.1 + edge + Math.max(0, moist) * 0.18) sp = Species.Birch;
    else if (u < 0.5 + dry * 0.55 - moist * 0.25) sp = Species.Pine;
    else sp = Species.Spruce;
    const big = rnd();
    const s = (sp === Species.Birch ? 15 : sp === Species.Pine ? 27 : 30) * (0.72 + big * big * 0.6 + rnd() * 0.12);
    out.push({ x, y: y - 0.25, z, s, rot: rnd() * 6.283, sp, r: sp === Species.Birch ? 0.16 * (s / 15) : 0.42 * (s / 28), variant: (rnd() * 3) | 0 });
    // understory: young spruce and birch fill the eye-level gaps so the forest closes in
    if (rnd() < 0.34) {
      const ux = x + (rnd() - 0.5) * 5, uz = z + (rnd() - 0.5) * 5;
      if (sample(hf.pathDist, ux, uz, hf) > 1.2 && sample(hf.riverDist, ux, uz, hf) > 1.5 && sample(hf.clear, ux, uz, hf) < 0.2) {
        const usp = rnd() < 0.72 ? Species.Spruce : Species.Birch;
        const us = usp === Species.Spruce ? 3.5 + rnd() * rnd() * 9 : 3 + rnd() * 4;
        out.push({ x: ux, y: sample(hf.h, ux, uz, hf) - 0.1, z: uz, s: us, rot: rnd() * 6.283, sp: usp, r: 0.05, variant: (rnd() * 3) | 0 });
      }
    }
  }
  // A giant's drawn base flares to about 2.3 times its radius, lobes included (treegen buildGiant), and
  // collides as drawn. One whose flare reaches a road steps straight back from it, after the forest is
  // laid (so the seeded forest is as it was), and the small trees it now stands on are taken out.
  for (let i = 0; i < keepGiants.length; i++) {
    const g = keepGiants[i], t = out[i], need = g.r * 2.3 + 1.2;
    let moved = false;
    for (let k = 0; k < 16 && pathDistance(g.x, g.z) < need; k++) {
      const e = 0.5, dx = pathDistance(g.x + e, g.z) - pathDistance(g.x - e, g.z), dz = pathDistance(g.x, g.z + e) - pathDistance(g.x, g.z - e), l = Math.hypot(dx, dz) || 1;
      g.x += (dx / l) * 0.6; g.z += (dz / l) * 0.6; moved = true;
    }
    if (!moved) continue;
    t.x = g.x; t.z = g.z; t.y = groundHeight(g.x, g.z) - 1.2;
    for (let j = out.length - 1; j >= keepGiants.length; j--) if (Math.hypot(out[j].x - g.x, out[j].z - g.z) < g.r + 2.5) out.splice(j, 1);
  }
  // (the same two ends and sag as the cable in sites3)
  const za = [CRAG.x - 1.5, sample(hf.h, CRAG.x, CRAG.z, hf) + 20.8, CRAG.z + 5.65], zb = [-169, sample(hf.h, -169, 10, hf) + 0.6, 10], zdx = zb[0] - za[0], zdz = zb[2] - za[2], zl2 = zdx * zdx + zdz * zdz;
  const lb = POIS.find((p) => p.id === 'liftbase')!, ldx = out[3].x - lb.x, ldz = out[3].z - lb.z, ll2 = ldx * ldx + ldz * ldz;
  return out.filter((t) => {
    if (t.sp === Species.Giant) return true;
    const u = ((t.x - za[0]) * zdx + (t.z - za[2]) * zdz) / zl2;
    if (u < -0.03 || u > 1.03) return true;
    const d = Math.hypot(t.x - (za[0] + zdx * u), t.z - (za[2] + zdz * u));
    const cable = za[1] + (zb[1] - za[1]) * u - Math.sin(Math.min(1, Math.max(0, u)) * Math.PI) * 4;
    if (d <= 6.5 && t.y + t.s >= cable - 2) return false;
    // the Whisper Lift climbs from its clearing to the fourth giant: nothing taller than a sapling stands in its way
    const lu = ((t.x - lb.x) * ldx + (t.z - lb.z) * ldz) / ll2;
    return !(t.s > 9 && lu > -0.1 && lu < 1 && Math.hypot(t.x - (lb.x + ldx * lu), t.z - (lb.z + ldz * lu)) < 8.5);
  });
}
