// Small deterministic math toolkit shared by world generation, gameplay and
// rendering. No three.js imports: everything here also runs under plain node.

export const TAU = Math.PI * 2;

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number): number => clamp01((v - a) / (b - a));
export const remap = (v: number, a: number, b: number, c: number, d: number): number =>
  c + (d - c) * clamp01((v - a) / (b - a));
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smootherstep = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** Frame-rate independent exponential approach. `rate` ~ 1/time-constant. */
export const damp = (a: number, b: number, rate: number, dt: number): number =>
  a + (b - a) * (1 - Math.exp(-rate * dt));
export const wrapAngle = (a: number): number => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};
export const angleDelta = (from: number, to: number): number => wrapAngle(to - from);
export const dampAngle = (a: number, b: number, rate: number, dt: number): number =>
  a + angleDelta(a, b) * (1 - Math.exp(-rate * dt));
export const dist2 = (ax: number, az: number, bx: number, bz: number): number =>
  Math.hypot(ax - bx, az - bz);

// Easing
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInCubic = (t: number): number => Math.pow(clamp01(t), 3);
export const easeInOutCubic = (t: number): number => {
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
export const easeOutBack = (t: number): number => {
  t = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
export const easeOutQuint = (t: number): number => 1 - Math.pow(1 - clamp01(t), 5);

// ---------------------------------------------------------------- RNG

/** mulberry32: tiny, fast, good enough for layout and loot. */
export function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x: number, y: number, seed = 0): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ---------------------------------------------------------------- Noise

/** 2D value noise with quintic interpolation, range [0,1]. */
export function vnoise(x: number, y: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Fractal value noise, range ~[0,1]. */
export function fbm(x: number, y: number, octaves = 4, seed = 0, lacunarity = 2.03, gain = 0.5): number {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x, y, seed + i * 17);
    norm += amp;
    x = x * lacunarity + 13.7;
    y = y * lacunarity + 7.3;
    amp *= gain;
  }
  return sum / norm;
}

/** Ridged multifractal, range ~[0,1]; sharp crests for crags and peaks. */
export function ridged(x: number, y: number, octaves = 4, seed = 0): number {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  let prev = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(vnoise(x, y, seed + i * 31) * 2 - 1);
    n *= n;
    sum += n * amp * prev;
    norm += amp;
    prev = clamp01(n * 1.6);
    x = x * 2.07 + 5.1;
    y = y * 2.07 + 9.4;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Cellular (Worley) F1 distance, range ~[0,1]. */
export function worley(x: number, y: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let best = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i + hash2(xi + i, yi + j, seed);
      const cy = yi + j + hash2(xi + i, yi + j, seed + 91);
      const d = (cx - x) * (cx - x) + (cy - y) * (cy - y);
      if (d < best) best = d;
    }
  }
  return Math.min(1, Math.sqrt(best));
}

// ---------------------------------------------------------------- Curves

export interface P2 {
  x: number;
  z: number;
}

/** Catmull-Rom through 2D control points, returns `n` samples per segment. */
export function catmull(points: P2[], perSeg = 8): P2[] {
  const out: P2[] = [];
  const n = points.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(n - 1, i + 2)];
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        z: 0.5 * (2 * p1.z + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
      });
    }
  }
  out.push({ ...points[n - 1] });
  return out;
}

/** Distance from point to a polyline; also returns param along the line [0,1]. */
export function distToPolyline(px: number, pz: number, line: P2[]): { d: number; t: number; i: number } {
  let best = Infinity;
  let bestT = 0;
  let bestI = 0;
  const n = line.length;
  for (let i = 0; i < n - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const l2 = abx * abx + abz * abz;
    let t = l2 > 0 ? ((px - a.x) * abx + (pz - a.z) * abz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = a.x + abx * t - px;
    const dz = a.z + abz * t - pz;
    const d = dx * dx + dz * dz;
    if (d < best) {
      best = d;
      bestT = (i + t) / (n - 1);
      bestI = i;
    }
  }
  return { d: Math.sqrt(best), t: bestT, i: bestI };
}

export function polylineLength(line: P2[]): number {
  let l = 0;
  for (let i = 0; i < line.length - 1; i++) l += Math.hypot(line[i + 1].x - line[i].x, line[i + 1].z - line[i].z);
  return l;
}

/** Point at normalized arc-length t along a polyline. */
export function pointOnPolyline(line: P2[], t: number): P2 & { dx: number; dz: number } {
  const total = polylineLength(line);
  let target = clamp01(t) * total;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (target <= seg || i === line.length - 2) {
      const k = seg > 0 ? Math.min(1, target / seg) : 0;
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, dx: (b.x - a.x) / (seg || 1), dz: (b.z - a.z) / (seg || 1) };
    }
    target -= seg;
  }
  const l = line[line.length - 1];
  return { x: l.x, z: l.z, dx: 0, dz: 1 };
}
