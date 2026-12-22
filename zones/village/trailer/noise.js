// From the trailer: the noise of hub/core/chunks.js at shard-showcase@65485a9eae81, in JS instead of GLSL.
const fract = (v) => v - Math.floor(v);
export function hash(x, y) { let a = fract(x * 0.1031), b = fract(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fract((a + b) * c); }
function hash3(x, y, z) { let a = fract(x * 0.1031), b = fract(y * 0.1031), c = fract(z * 0.1031); const d = a * (c + 31.32) + b * (b + 31.32) + c * (a + 31.32); a += d; b += d; c += d; return fract((a + b) * c); }
/** smooth noise, 0 to 1; `tile` makes it repeat after that many cells */
export function noise(x, y, tile = 0) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10), w = (n) => (tile ? ((n % tile) + tile) % tile : n);
  const a = hash(w(i), w(j)), b = hash(w(i + 1), w(j)), c = hash(w(i), w(j + 1)), d = hash(w(i + 1), w(j + 1));
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
export function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), w = s(z - k), L = (a, b, t) => a + (b - a) * t;
  const face = (K) => L(L(hash3(i, j, K), hash3(i + 1, j, K), u), L(hash3(i, j + 1, K), hash3(i + 1, j + 1, K), u), v);
  return L(face(k), face(k + 1), w);
}
export function fbm(x, y, octaves = 5) { let s = 0, a = 0.5; for (let i = 0; i < octaves; i++) { s += a * noise(x, y); const t = 1.616 * x - 1.212 * y + 7.3; y = 1.212 * x + 1.616 * y + 7.3; x = t; a *= 0.5; } return s; }
export function fbm3(x, y, z) { let s = 0, a = 0.5; for (let i = 0; i < 4; i++) { s += a * noise3(x, y, z); [x, y, z] = [y * 2.03 + 3.1, z * 2.03 + 7.7, x * 2.03 + 1.3]; a *= 0.5; } return s; }
