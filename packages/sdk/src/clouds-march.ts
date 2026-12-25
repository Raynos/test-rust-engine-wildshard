// Heaped clouds, marched through once while a zone is built. They stand on a level base and are lit by the zone's sun; what comes
// out is how much sunlight and how much skylight each direction sends to the eye, and how much of the sky behind it is left.
// From the trailer (hub/modules/sky/clouds.js, core/chunks.js), which marches the same clouds for every picture on the graphics card.

export interface March {
  /** Towards the sun, one metre long. */
  sun: readonly [number, number, number];
  /** Where the eye is: metres, height over the ground in the middle. */
  eye: readonly [number, number, number];
  /** 0 to 1: how many heaps stand there. */
  cover: number;
  /** Another word, other clouds. */
  seed: string;
  /** Metres by which the clouds lie further along. */
  shift: readonly [number, number];
  /** Radians by which all of them stand further to the right, seen from the eye. The sun stays where it is, and so does the light on them. */
  turn: number;
  /** The picture's size, and the height in radians of the middle of each row. */
  wide: number; heights: readonly number[];
}
/** Numbers per pixel: sunlight, skylight, metres to the cloud or -1, what is left of the sky, and how much thin ice cloud lies there. */
export const PER = 5;
const S = 80, HEAPS = 1024, SPREAD = 36000, LOW = 900, HIGH = 2900, STEPS = 170;

const cell = (x: number, y: number): number => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function dice(seed: string): () => number {
  let a = 2166136261; for (let i = 0; i < seed.length; i++) a = Math.imul(a ^ seed.charCodeAt(i), 16777619); a >>>= 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** A repeating box of noise, four numbers a point: billows over broad swells, then ever finer cells. */
export function noiseBox(): Uint8Array {
  const data = new Uint8Array(S * S * S * 4);
  const h = (x: number, y: number, z: number, n: number, s: number): number => cell((((x % n) + n) % n) + (((y % n) + n) % n) * 57 + s * 991, (((z % n) + n) % n) * 131 + s);
  const value = (x: number, y: number, z: number, n: number, s: number): number => {
    const X = x * n, Y = y * n, Z = z * n, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z), f = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10), u = f(X - i), v = f(Y - j), w = f(Z - k), L = (a: number, b: number, t: number): number => a + (b - a) * t;
    return L(L(L(h(i, j, k, n, s), h(i + 1, j, k, n, s), u), L(h(i, j + 1, k, n, s), h(i + 1, j + 1, k, n, s), u), v), L(L(h(i, j, k + 1, n, s), h(i + 1, j, k + 1, n, s), u), L(h(i, j + 1, k + 1, n, s), h(i + 1, j + 1, k + 1, n, s), u), v), w);
  };
  const points = (n: number, s: number): Float32Array => { const p = new Float32Array(n * n * n * 3); for (let i = 0; i < p.length; i++) p[i] = cell(i, s * 7717 + 3); return p; };
  const cells = (n: number, s: number): ((x: number, y: number, z: number) => number) => {
    const p = points(n, s);
    return (x, y, z) => {
      const X = x * n, Y = y * n, Z = z * n, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z); let best = 9;
      for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const q = ((((k + c + n) % n) * n + ((j + b + n) % n)) * n + ((i + a + n) % n)) * 3, dx = i + a + p[q]! - X, dy = j + b + p[q + 1]! - Y, dz = k + c + p[q + 2]! - Z, d = dx * dx + dy * dy + dz * dz;
        if (d < best) best = d;
      }
      return 1 - Math.min(1, Math.sqrt(best));
    };
  };
  const [w4, w8, w16, w24] = [cells(4, 1), cells(8, 2), cells(16, 3), cells(24, 4)];
  for (let k = 0, o = 0; k < S; k++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++, o += 4) {
    const x = i / S, y = j / S, z = k / S, a = w4(x, y, z), b = w8(x, y, z), c = w16(x, y, z), swell = value(x, y, z, 4, 1) * 0.5 + value(x, y, z, 8, 2) * 0.3 + value(x, y, z, 16, 3) * 0.2;
    data[o] = 255 * clamp(a * 0.625 + b * 0.25 + c * 0.125 - 0.35 + swell * 0.75, 0, 1); data[o + 1] = 255 * b; data[o + 2] = 255 * c; data[o + 3] = 255 * w24(x, y, z);
  }
  return data;
}

/** Where the heaps stand and how high their tops reach, in metres; repeats every 36 km. */
export function heaps(seed: string, cover: number): Float32Array {
  const n = HEAPS, top = new Float32Array(n * n).fill(-900), px = SPREAD / n, r = dice(seed), range = (a: number, b: number): number => a + (b - a) * r();
  const lobe = (cx: number, cz: number, R: number, H: number): void => {
    const m = Math.ceil(R * 1.5 / px), ci = Math.round(cx / px), cj = Math.round(cz / px);
    for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) {
      const d = Math.hypot((ci + i) * px - cx, (cj + j) * px - cz) / R, k = (((cj + j) % n + n) % n) * n + ((ci + i) % n + n) % n, y = d < 1 ? H * Math.sqrt(1 - d * d) : -(d - 1) * R * 1.6;
      if (y > top[k]!) top[k] = y;
    }
  };
  for (let i = 0, count = Math.round(150 * cover); i < count; i++) {
    const cx = r() * SPREAD, cz = r() * SPREAD, R = 420 + 1150 * r() ** 1.8, H = Math.min(1500, R * range(0.7, 1.15)), turn = r() * 6.28;
    lobe(cx, cz, R, H);
    for (let k = 0, m = Math.floor(range(3, 8)); k < m; k++) {
      const a = turn + (r() < 0.5 ? 0 : Math.PI) + range(-0.7, 0.7), d = R * range(0.5, 1.5), q = R * range(0.35, 0.75);
      lobe(cx + Math.cos(a) * d, cz + Math.sin(a) * d, q, q * range(0.5, 1.1));
    }
  }
  return top;
}

const fract = (v: number): number => v - Math.floor(v);
const hash = (x: number, y: number): number => { let a = fract(x * 0.1031), b = fract(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fract((a + b) * c); };
function noise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), p = hash(i, j), q = hash(i + 1, j), r = hash(i, j + 1), s = hash(i + 1, j + 1);
  return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v;
}
function broad(x: number, y: number): number { let s = 0, a = 0.5; for (let i = 0; i < 5; i++) { s += a * noise(x, y); [x, y] = [1.616 * x - 1.212 * y + 7.3, 1.212 * x + 1.616 * y + 7.3]; a *= 0.5; } return s; }

/** Rows `from` to `to` of the picture. */
export function march(o: March, box: Uint8Array, top: Float32Array, from: number, to: number, step = 1): Float32Array {
  const { wide, eye, shift, sun } = o, out = new Float32Array(Math.ceil((to - from) / step) * wide * PER), n4 = [0, 0, 0, 0];
  const tc = Math.cos(o.turn), ts = Math.sin(o.turn);
  const at = (x: number, y: number, z: number, first: number, last: number): void => {   // the box, between its points
    x = fract(x) * S - 0.5; y = fract(y) * S - 0.5; z = fract(z) * S - 0.5;
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, i0 = (i + S) % S, i1 = (i + 1) % S, j0 = ((j + S) % S) * S, j1 = ((j + 1) % S) * S, k0 = ((k + S) % S) * S * S, k1 = ((k + 1) % S) * S * S;
    const A = (k0 + j0 + i0) * 4, B = (k0 + j0 + i1) * 4, C = (k0 + j1 + i0) * 4, D = (k0 + j1 + i1) * 4, E = (k1 + j0 + i0) * 4, F = (k1 + j0 + i1) * 4, G = (k1 + j1 + i0) * 4, H = (k1 + j1 + i1) * 4;
    for (let q = first; q <= last; q++) {
      const p = box[A + q]! + (box[B + q]! - box[A + q]!) * a, r = box[C + q]! + (box[D + q]! - box[C + q]!) * a, s = box[E + q]! + (box[F + q]! - box[E + q]!) * a, t = box[G + q]! + (box[H + q]! - box[G + q]!) * a, u = p + (r - p) * b, v = s + (t - s) * b;
      n4[q] = (u + (v - u) * c) / 255;
    }
  };
  const reach = (x: number, z: number): number => {
    x = fract(x / SPREAD) * HEAPS - 0.5; z = fract(z / SPREAD) * HEAPS - 0.5; const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, M = HEAPS - 1, p = (j & M) * HEAPS, q = ((j + 1) & M) * HEAPS, l = i & M, r = (i + 1) & M;
    const u = top[p + l]! + (top[p + r]! - top[p + l]!) * a, v = top[q + l]! + (top[q + r]! - top[q + l]!) * a; return u + (v - u) * b;
  };
  const dense = (x: number, y: number, z: number, fine: number): number => {
    const h = y - LOW; if (h < 0 || y > HIGH) return 0;
    const dx = x - eye[0], dz = z - eye[2]; x = eye[0] + dx * tc + dz * ts + shift[0]; z = eye[2] - dx * ts + dz * tc + shift[1]; const t = reach(x, z); if (t < -200) return 0;
    at(x * 0.00037, y * 0.00037, z * 0.00037, 0, 0); let d = Math.min(Math.min((t - h) / 470, 1), h / 120 - 0.2) + (n4[0]! - 0.6) * 1.75; if (d < -0.5) return 0;
    if (fine > 0) { at(x * 0.0017 + 0.3, y * 0.0017 + 0.3, z * 0.0017 + 0.3, 1, 3); d += (n4[1]! * 0.6 + n4[2]! * 0.3 + n4[3]! * 0.1 - 0.5) * 0.8; }
    if (fine > 1) { at(x * 0.0067 + 0.7, y * 0.0067 + 0.7, z * 0.0067 + 0.7, 1, 2); d += (n4[1]! * 0.6 + n4[2]! * 0.4 - 0.5) * 0.3; }
    return clamp(d * 1.5, 0, 1);
  };
  const hg = (c: number, g: number): number => (1 - g * g) / (1 + g * g - 2 * g * c) ** 1.5 * 0.0796;
  for (let j = from, p = 0; j < to; j += step) for (let i = 0; i < wide; i++, p += PER) {
    out[p + 2] = -1; out[p + 3] = 1;
    const az = ((i + 0.5) / wide - 0.5) * Math.PI * 2, el = o.heights[j]!, x = Math.cos(el) * Math.cos(az), y = Math.sin(el), z = Math.cos(el) * Math.sin(az); if (y <= 0.012) continue;
    const t0 = (LOW - eye[1]) / y, t1 = Math.min((HIGH - eye[1]) / y, 42000, t0 + 9000), dt = (t1 - t0) / STEPS, c = x * sun[0] + y * sun[1] + z * sun[2], f1 = hg(c, 0.62), ph = (f1 + (hg(c, -0.18) - f1) * 0.45) * 7 + 0.35;
    let left = 1, lit = 0, shade = 0, first = -1;
    if (dt > 0) for (let s = 0, t = t0 + dt * hash(i + 0.5, j + 0.5); s < STEPS && left >= 0.01 && t <= t1; s++, t += dt) {
      const px = eye[0] + x * t, py = eye[1] + y * t, pz = eye[2] + z * t, m = dense(px, py, pz, 2); if (m <= 0) continue;
      if (first < 0) first = t;
      let od = 0, far = 70, qx = px, qy = py, qz = pz;
      for (let k = 0; k < 6; k++) { qx += sun[0] * far; qy += sun[1] * far; qz += sun[2] * far; od += dense(qx, qy, qz, k < 3 ? 1 : 0) * far; far *= 1.55; }
      const beer = Math.max(Math.exp(-od * 0.0105), Math.exp(-od * 0.0105 * 0.22) * 0.42), a = 1 - Math.exp(-m * 0.0105 * dt * 2.4);
      lit += left * a * beer * ph * (0.6 + 0.4 * (1 - Math.exp(-m * 9))); shade += left * a * (0.5 + 0.75 * (py - LOW) / (HIGH - LOW)); left *= 1 - a;
    }
    // high thin ice cloud, combed along the wind
    const away = 7500 / y, wx = eye[0] + (x * tc + z * ts) * away + shift[0] * 3, wz = eye[2] + (z * tc - x * ts) * away + shift[0] * 3, rx = wx * 0.8 + wz * 0.6, rz = wz * 0.8 - wx * 0.6, own = noise(rx * 0.0002, rz * 0.0002) * 1.2;
    const fade = smooth(0.012, 0.06, y), ice = smooth(0.5, 0.95, broad(rx * 0.00011 + own, rz * 0.0005 + own)) * smooth(0.45, 0.7, noise(rx * 0.00007 + 9, rz * 0.00007 + 9)) * 0.42 * smooth(0.04, 0.3, y);
    out[p] = lit * fade; out[p + 1] = shade * fade; out[p + 2] = first; out[p + 3] = 1 - (1 - left) * fade; out[p + 4] = ice * fade;
  }
  return out;
}
