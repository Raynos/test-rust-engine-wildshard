// The room's light that the engine has no word for, worked out at a point: how much sky it sees, whether a far cliff
// hides the sun from it (the evening glow then shines there), and what the lamps give it. All in the room's own metres.
import { Color } from 'three';
import { pixels } from '@engine2/sdk';
import { SKY } from '../shaders/common.ts';
import type { buildRoom } from './build-room.ts';
import { lighting } from './room/render/lit.ts';

type Room = Awaited<ReturnType<typeof buildRoom>>;
const SUN = SKY.towards, clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v)), smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** The baked probe of sky seen, read between its points as the room's graphics card does. */
export function skyAt(): (x: number, y: number, z: number) => number {
  const { data, width: nx, height: ny, depth: nz } = lighting.uProbe.value!.image as { data: Uint8Array; width: number; height: number; depth: number }, O = lighting.uProbeO.value, I = lighting.uProbeInv.value;
  return (x, y, z) => {
    const u = clamp((x - O.x) * I.x * nx - .5, 0, nx - 1.001), v = clamp((y - O.y) * I.y * ny - .5, 0, ny - 1.001), w = clamp((z - O.z) * I.z * nz - .5, 0, nz - 1.001), i = Math.floor(u), j = Math.floor(v), k = Math.floor(w), a = u - i, b = v - j, c = w - k;
    const at = (p: number, q: number, r: number): number => data[(r * ny + q) * nx + p], line = (q: number, r: number): number => at(i, q, r) * (1 - a) + at(i + 1, q, r) * a;
    return ((line(j, k) * (1 - b) + line(j + 1, k) * b) * (1 - c) + (line(j, k + 1) * (1 - b) + line(j + 1, k + 1) * b) * c) / 255;
  };
}

/** Rock seen from the sun: every depth at which a line of light meets it, half a metre apart. */
const STEP = .5, NEAR = 28, FAR = 60;
export function cliffShade(room: Room): (x: number, y: number, z: number) => number {
  const l = Math.hypot(SUN[0], SUN[2]), U = [SUN[2] / l, 0, -SUN[0] / l], V = [SUN[1] * U[2], SUN[2] * U[0] - SUN[0] * U[2], -SUN[1] * U[0]], SIZE = 2600, HALF = SIZE / 2, C = 250;
  const first = new Int32Array(SIZE * SIZE).fill(-1); let next = new Int32Array(1 << 22), deep = new Float32Array(1 << 22), n = 0;
  const dot = (a: readonly number[], x: number, y: number, z: number): number => a[0] * (x - C) + a[1] * (y - C) + a[2] * (z - C);
  for (const c of room.terrain.chunks) {
    const P = c.positions, I = c.indices;
    for (let t = 0; t < I.length; t += 3) {
      const u = [0, 0, 0], v = [0, 0, 0], d = [0, 0, 0];
      for (let k = 0; k < 3; k++) { const i = I[t + k] * 3, x = P[i], y = P[i + 1], z = P[i + 2]; u[k] = dot(U, x, y, z) / STEP + HALF; v[k] = dot(V, x, y, z) / STEP + HALF; d[k] = dot(SUN, x, y, z); }
      const area = (u[1] - u[0]) * (v[2] - v[0]) - (u[2] - u[0]) * (v[1] - v[0]); if (Math.abs(area) < 1e-6) continue;
      const u0 = Math.max(0, Math.ceil(Math.min(...u) - .5)), u1 = Math.min(SIZE - 1, Math.floor(Math.max(...u) - .5)), v0 = Math.max(0, Math.ceil(Math.min(...v) - .5)), v1 = Math.min(SIZE - 1, Math.floor(Math.max(...v) - .5));
      for (let j = v0; j <= v1; j++) for (let i = u0; i <= u1; i++) {
        const x = i + .5, y = j + .5, b = ((x - u[0]) * (v[2] - v[0]) - (u[2] - u[0]) * (y - v[0])) / area, e = ((u[1] - u[0]) * (y - v[0]) - (x - u[0]) * (v[1] - v[0])) / area;
        if (b < 0 || e < 0 || b + e > 1) continue;
        if (n === next.length) { const a = new Int32Array(n * 2); a.set(next); next = a; const f = new Float32Array(n * 2); f.set(deep); deep = f; }
        const at = j * SIZE + i; next[n] = first[at]; deep[n] = d[0] + (d[1] - d[0]) * b + (d[2] - d[0]) * e; first[at] = n++;
      }
    }
  }
  return (x, y, z) => {
    const i = Math.floor(dot(U, x, y, z) / STEP + HALF), j = Math.floor(dot(V, x, y, z) / STEP + HALF), d = dot(SUN, x, y, z);
    if (i < 0 || j < 0 || i >= SIZE || j >= SIZE) return 0;
    let best = Infinity;
    for (let k = first[j * SIZE + i]; k >= 0; k = next[k]) { const far = deep[k] - d; if (far > 2 && far < best) best = far; }
    return best === Infinity ? 0 : smooth(NEAR, FAR, best);
  };
}

/** What the lamps shed at a point that faces this way, as light to multiply the paint by. Like the room's, it goes through walls. */
export type Shed = (x: number, y: number, z: number, nx: number, ny: number, nz: number, out: number[]) => number[];
export function lampLight(room: Room): Shed {
  const CELL = 16, cells = new Map<number, number[]>(), key = (i: number, j: number, k: number): number => (i + 40) * 10000 + (j + 20) * 100 + k + 40;
  const lamps = room.lamps.map((l) => ({ p: l.pos, r: l.radius, c: new Color().copy(l.color).multiplyScalar(.44 * (l.radius / 3) ** 2 * 2.2 * l.intensity * (1 - l.flicker * .5) * 2.4 * (Math.max(l.radius, 2) / 2) ** -.4) }));
  lamps.forEach((l, q) => { const a = [l.p.x, l.p.y, l.p.z]; const lo = a.map((v) => Math.floor((v - l.r) / CELL)), hi = a.map((v) => Math.floor((v + l.r) / CELL)); for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) { const at = key(i, j, k), list = cells.get(at); if (list) list.push(q); else cells.set(at, [q]); } });
  return (x, y, z, nx, ny, nz, out) => {
    out[0] = out[1] = out[2] = 0;
    for (const q of cells.get(key(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL))) ?? []) {
      const l = lamps[q], dx = l.p.x - x, dy = l.p.y - y, dz = l.p.z - z, d = Math.max(.35, Math.hypot(dx, dy, dz)); if (d >= l.r) continue;
      // (no direction given: what a small thing there would catch on average)
      const face = nx || ny || nz ? Math.max(0, (dx * nx + dy * ny + dz * nz) / d) : .4; if (!face) continue;
      const w = 1 - (d / l.r) ** 4, k = face * w * w * d ** -1.6; out[0] += l.c.r * k; out[1] += l.c.g * k; out[2] += l.c.b * k;
    }
    return out;
  };
}

/** The zone's air in cells of 5 m, for things that stand in many copies: sky, far-cliff shade, warm lamp light, cool lamp light. */
export function airPicture(sky: ReturnType<typeof skyAt>, shade: ReturnType<typeof cliffShade>, shed: Shed) {
  const N = 100, W = N * 10, data = new Uint8Array(W * W * 4), l = [0, 0, 0];
  for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) {
    const x = i * 5 + 2.5, y = j * 5 + 2.5, z = k * 5 + 2.5, o = ((Math.floor(j / 10) * N + k) * W + (j % 10) * N + i) * 4; shed(x, y, z, 0, 0, 0, l);
    const cool = Math.max(0, l[2] - l[0] * .1), warm = Math.max(0, l[0] - cool * .2);
    data[o] = sky(x, y, z) * 255; data[o + 1] = shade(x, y, z) * 255; data[o + 2] = Math.min(1, Math.sqrt(warm / 6)) * 255; data[o + 3] = Math.min(1, Math.sqrt(cool / 6)) * 255;
  }
  return pixels(data, W, W, { srgb: false, wrap: 'clamp', name: 'air' });
}
