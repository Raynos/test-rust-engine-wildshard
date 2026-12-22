// From the trailer: hub/core/rng.js at shard-showcase@65485a9eae81. Unchanged.
// Seeded randomness. Nothing in the hub may call Math.random or a clock.
export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** rng('trees') gives a function: r() in 0..1, plus r.range, r.int, r.pick, r.sign, r.gauss */
export function rng(seed) {
  let a = typeof seed === 'string' ? hash(seed) : seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (lo, hi) => lo + (hi - lo) * r();
  r.int = (lo, hi) => Math.floor(r.range(lo, hi + 1));
  r.pick = (list) => list[Math.floor(r() * list.length)];
  r.sign = () => (r() < 0.5 ? -1 : 1);
  r.gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r());
  return r;
}

/** the base-b digits of i mirrored about the point: evenly spread samples */
export function halton(i, b) {
  let f = 1, x = 0;
  for (let n = i; n > 0; n = Math.floor(n / b)) { f /= b; x += f * (n % b); }
  return x;
}

const ihash = (x, y) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const cell = ihash;

/** smooth value noise, -1..1 */
export function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = ihash(ix, iy), b = ihash(ix + 1, iy), c = ihash(ix, iy + 1), d = ihash(ix + 1, iy + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

/** octaves of noise2, each turned so no lattice shows */
export function fbm(x, y, octaves = 4, gain = 0.5) {
  let s = 0, a = 1, n = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * noise2(x, y); n += a; a *= gain;
    const t = x * 1.616 - y * 1.212 + 17.3; y = x * 1.212 + y * 1.616 - 9.1; x = t;
  }
  return s / n;
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
