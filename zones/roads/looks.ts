// Stand-ins for the road shaders in the SDK's preview picture. The game never loads this file.
import type { Look, PixelLook } from '@engine2/sdk/picture';

const hash = (x: number, y: number): number => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export function noise(x: number, y: number): number { const i = Math.floor(x), j = Math.floor(y), f = smooth(0, 1, x - i), g = smooth(0, 1, y - j); return mix(mix(hash(i, j), hash(i + 1, j), f), mix(hash(i, j + 1), hash(i + 1, j + 1), f), g); }
const fbm = (x: number, y: number): number => (noise(x, y) + noise(x * 2 + 17, y * 2 + 5) / 2 + noise(x * 4 + 3, y * 4 + 29) / 4) / 1.75;
const line = (at: number, middle: number, wide: number, soft: number): number => Math.min(1, Math.max(0, (wide / 2 + soft - Math.abs(at - middle)) / (2 * soft))) * Math.min(1, wide / soft);
const dash = (at: number, every: number, middle: number, long: number, soft: number): number => line(at - Math.floor(at / every) * every, middle, long, soft);
const set = (p: PixelLook, c: readonly number[]): void => { [p.r, p.g, p.b] = c as [number, number, number]; };

function tar(round: boolean): Look {
  return { shade: (p) => {
    const x = p.u, y = p.v, ax = Math.abs(x), ay = Math.abs(y), s = 0.001 + p.dist * 0.0009, n1 = fbm(x * 0.31, y * 0.31), n4 = mix(0.5, noise(x * 41, y * 41), 1 - smooth(10, 60, p.dist));
    if (ax > 90) { const stone = y / 1.25, f = (stone - Math.floor(stone)) * 1.25, g = (0.72 + 0.4 * noise(Math.floor(stone), 7)) * (0.9 + 0.2 * n4) * (1 - 0.6 * (line(f, 0, 0.03, s) + line(f, 1.25, 0.03, s))); set(p, [0.323 * g, 0.332 * g, 0.314 * g]); return; }
    let yellow = 0, white = 0, ruts = 0.4;
    if (!round) {
      if (ax < 7.6) { ruts = 0; for (let k = 0; k < 4; k++) ruts = Math.max(ruts, Math.exp(-(((ax - (1 + 1.63 * k)) / 0.42) ** 2))); yellow = line(ax, 0.17, 0.12, s); white = Math.max(line(ax, 3.55, 0.12, s) * dash(y - 5, 12, 1.5, 3, s), line(ax, 7, 0.15, s) * (ay < 4 ? dash(y, 2, 0.5, 1, s) : 1)); } else white = line(ay, 3.75, 0.15, s);
    } else {
      const r = Math.hypot(x, y), far = Math.max(ax, ay), low = Math.min(ax, ay), arm = r > 18.5 ? 1 : 0, way = ax > ay ? [Math.sign(x), 0] : [0, Math.sign(y)], lane = x * way[1] - y * way[0];
      yellow = line(low, 0.17, 0.12, s) * arm;
      white = Math.max(line(low, 3.55, 0.12, s) * dash(far, 12, 1.5, 3, s) * arm, r > 16 ? line(low, 7, 0.15, s) : 0, low > 7 ? line(r, 15, 0.15, s) : 0, line(r, 6.45, 0.15, s), line(r, 10.75, 0.12, s) * dash(Math.atan2(y, x) * 10.75, 6, 1.5, 3, s));
      if (lane > 0.3 && lane < 7) white = Math.max(white, line(far, 16.55, 0.3, s) * dash(lane - 0.4, 0.9, 0.3, 0.6, s));
    }
    const k = (0.72 + 0.56 * n4) * (1 - 0.15 * ruts), worn = 0.55 + 0.45 * smooth(0.25, 0.6, noise(x * 2.3, y * 2.3) / 2 + n4 / 2), g = 0.75 + 0.35 * n4;
    set(p, [[0.03, 0.062, 0.62, 0.6], [0.031, 0.061, 0.36, 0.6], [0.034, 0.062, 0.045, 0.56]].map(([a, b, yel, whi]) => mix(mix(mix(a, b, n1) * k, yel * g, yellow * worn * 0.92), whi * g, white * worn * 0.9)));
  } };
}
function verge(round: boolean): Look {
  return { shade: (p) => {
    const n0 = fbm(p.x * 0.045, p.z * 0.045), n1 = fbm(p.x * 0.31, p.z * 0.31), n3 = noise(p.x * 9, p.z * 9), n4 = mix(0.5, noise(p.x * 41, p.z * 41), 1 - smooth(12, 70, p.dist)), out = round ? Math.min(Math.abs(p.u), Math.abs(p.v)) : Math.abs(p.u);
    const own = smooth(8, 20, out + (n0 - 0.5) * 9 + (n1 - 0.5) * 5), grit = 0.62 + 0.5 * n1 + 0.28 * n3 + 0.3 * (n4 - 0.5), land = 0.7 + 0.34 * n1 + 0.16 * noise(p.x * 2.3, p.z * 2.3) + 0.2 * (n4 - 0.5), bed = noise(p.y * 1.3 + n1 * 2, (p.x + p.z) * 0.05) * 0.7 + n3 * 0.3, steep = smooth(0.78, 0.6, p.ny);
    const own3 = [p.r, p.g, p.b]; set(p, [[0.185, 0.1, 0.3], [0.172, 0.075, 0.235], [0.155, 0.055, 0.175]].map(([gravel, dark, light], i) => mix(mix(gravel * grit, own3[i] * land, own), mix(dark, light, bed), steep)));
  } };
}
const cliff: Look = { shade: (p) => {
  const along = p.x + p.z, n = fbm(along * 0.31, p.y * 0.31), k = noise(p.y * 0.9 + n * 2, along * 0.05) * 0.7 + noise(along * 5, p.y * 5) * 0.3, own = [p.r, p.g, p.b];
  set(p, [[0.12, 0.34], [0.095, 0.285], [0.075, 0.225]].map(([a, b], i) => mix(mix(a, b, k), own[i] * 0.6, 0.25)));
} };
export const looks: Record<string, Look> = { road_tar: tar(false), road_verge: verge(false), road_cliff: cliff, 'asphalt, round': tar(true), 'verge, round': verge(true) };
