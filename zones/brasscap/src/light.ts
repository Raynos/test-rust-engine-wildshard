// The room's light that the engine has no word for, worked out at a point: how much sky it sees, whether a far cliff
// hides the sun from it (the evening glow then shines there), and what the lamps give it. All in the room's own metres.
import { Color, DataUtils, type Texture } from 'three';
import { exact, pixels } from '@engine2/sdk';
import { AIR, GROUND, SKY } from '../shaders/common.ts';
import { there, type Room } from './build-room.ts';
import { lighting } from './room/render/lit.ts';

const SUN = SKY.towards, clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v)), smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** The baked probe, read between its points as the room's graphics card does: 0 the sky seen; 1 to 3 the root of the sunlight that has bounced there, on a face turned from the sun, one that looks down, and any other. */
export function skyAt(channel = 0): (x: number, y: number, z: number) => number {
  const { data, width: nx, height: ny, depth: nz } = lighting.uProbe.value!.image as { data: Uint8Array; width: number; height: number; depth: number }, O = lighting.uProbeO.value, I = lighting.uProbeInv.value;
  return (x, y, z) => {
    const u = clamp((x - O.x) * I.x * nx - .5, 0, nx - 1.001), v = clamp((y - O.y) * I.y * ny - .5, 0, ny - 1.001), w = clamp((z - O.z) * I.z * nz - .5, 0, nz - 1.001), i = Math.floor(u), j = Math.floor(v), k = Math.floor(w), a = u - i, b = v - j, c = w - k;
    const at = (p: number, q: number, r: number): number => data[((r * ny + q) * nx + p) * 4 + channel], line = (q: number, r: number): number => at(i, q, r) * (1 - a) + at(i + 1, q, r) * a;
    return ((line(j, k) * (1 - b) + line(j + 1, k) * b) * (1 - c) + (line(j, k + 1) * (1 - b) + line(j + 1, k + 1) * b) * c) / 255;
  };
}

/** The room's picture of the ground, from which the rock's shader tells how high a wall stands over the ground before it (shaders/land.ts, `@loud`): the height every two metres, or far below where it is a wall. A picture of numbers holds one, so it is two: whole steps of `GROUND.coarse`, and what is left in steps of `GROUND.fine`. Read between their points and added up they are the height between them. */
export function groundPictures(): { groundHigh: Texture; groundLow: Texture } {
  const { data, width } = lighting.uSunLine.value!.image as { data: Uint16Array; width: number }, { wide, lowest, coarse, fine } = GROUND, high = new Uint8Array(wide * wide * 4).fill(255), low = new Uint8Array(wide * wide * 4).fill(255);
  for (let k = 0; k < wide; k++) for (let i = 0; i < wide; i++) {
    const at = Math.max(0, Math.round((DataUtils.fromHalfFloat(data[(k * width + i) * 2 + 1]) - lowest) / fine)), q = (k * wide + i) * 4, whole = Math.floor(at * fine / coarse);
    high.fill(whole, q, q + 3); low.fill(at - whole * coarse / fine, q, q + 3);
  }
  return { groundHigh: exact(table(high, wide, wide, 'the ground, whole steps')), groundLow: exact(table(low, wide, wide, 'the ground, what is left')) };
}

/** The sunlight the rock across the way throws back onto rock (the room: base/light.ts, `BOUNCE`). `shine`: how much comes, baked at the point; `open`: how open the point stands. */
const WEST = [-1, 0.2, -0.035], BACK = [4.1, 2, 1.45], LOW_LEE = [.22, .62, 1.6];
export function thrownBack(y: number, n: readonly number[], shine: number, open: number): number[] {
  const l = Math.hypot(...WEST), to = (n[0] * WEST[0] + n[1] * WEST[1] + n[2] * WEST[2]) / l, low = (1 - smooth(.5, .85, n[1])) * (1 - smooth(-.2, .45, to)) * (1 - smooth(80, 150, y));
  return BACK.map((b, k) => b * shine * shine * .6 * open * (1 + (LOW_LEE[k] - 1) * low));
}

/** The same onto things (the room: `bounceTo`, and what a built wall keeps of it): added to `out`. `bare`: it is no wall, and keeps all of it. */
export function thrownOnto(): (x: number, y: number, z: number, n: readonly number[], out: number[], bare?: boolean) => number[] {
  const all = [1, 2, 3].map((c) => skyAt(c)), l = Math.hypot(SUN[0], SUN[2]);
  return (x, y, z, n, out, bare = false) => {
    const away = Math.max(-(n[0] * SUN[0] + n[2] * SUN[2]) / l, 0) ** 2, down = Math.max(-n[1], 0) ** 2, k = (all[0](x, y, z) ** 2 * away + all[1](x, y, z) ** 2 * down + all[2](x, y, z) ** 2 * (1 - away - down)) * (bare ? 1 : .55 + .45 * smooth(.3, .9, n[1]));
    for (let c = 0; c < 3; c++) out[c] += BACK[c] * k; return out;
  };
}
/** The bounced light every 5 m, for things that stand in many copies, laid out as `airPicture` is. */
export function thrownPicture() {
  const { n, wide, cell } = AIR, W = n * wide, data = new Uint8Array(W * W * 4).fill(255), all = [1, 2, 3].map((c) => skyAt(c));
  for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) all.forEach((at, c) => { data[((Math.floor(j / wide) * n + k) * W + (j % wide) * n + i) * 4 + c] = at(i * cell, j * cell, k * cell) * 255; });
  return table(data, W, W, 'thrown');
}

/** What the sun's light meets, rock and things, along lines half a metre apart. A far cliff's shade glows; whatever stands close by takes the glow away. */
/** How far off a rock and a thing have to stand for their shade to glow, metres. The room's answer moves with the player; this is halfway between near and far. */
const STEP = .5, ROCK = [8, 24], THING = [26, 42];
export function cliffShade(room: Room): (x: number, y: number, z: number) => number {
  const l = Math.hypot(SUN[0], SUN[2]), U = [SUN[2] / l, 0, -SUN[0] / l], V = [SUN[1] * U[2], SUN[2] * U[0] - SUN[0] * U[2], -SUN[1] * U[0]], SIZE = 2600, HALF = SIZE / 2, C = 250;
  const first = new Int32Array(SIZE * SIZE).fill(-1); let next = new Int32Array(1 << 22), deep = new Float32Array(1 << 22), n = 0;
  const dot = (a: readonly number[], x: number, y: number, z: number): number => a[0] * (x - C) + a[1] * (y - C) + a[2] * (z - C);
  const all: [ArrayLike<number>, ArrayLike<number>][] = room.chunks.map((c) => [c.positions, c.indices]); let things = Infinity;
  room.scene.traverse((o: any) => { if (o.isMesh && !o.isInstancedMesh && o.geometry.attributes.grain && o.userData.cost !== 'packs' && there(o)) all.push([o.geometry.attributes.position.array, o.geometry.index.array]); });
  for (const [q, [P, I]] of all.entries()) {
    if (q === room.chunks.length) things = n;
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
    let rock = Infinity, thing = Infinity;
    for (let k = first[j * SIZE + i]; k >= 0; k = next[k]) { const far = deep[k] - d; if (far > 2) { if (k >= things) thing = Math.min(thing, far); else rock = Math.min(rock, far); } }
    return rock === Infinity ? 0 : smooth(ROCK[0], ROCK[1], rock) * smooth(THING[0], THING[1], thing);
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

/**
 * The zone's air every 5 m, for things that stand in many copies: sky, far-cliff shade, warm lamp light, cool lamp light.
 * The room keeps its sky every 10 m, so read between the points this gives the room's own value anywhere.
 */
export function airPicture(room: Room, sky: ReturnType<typeof skyAt>, shade: ReturnType<typeof cliffShade>, shed: Shed) {
  const { n, wide, cell } = AIR, W = n * wide, data = new Uint8Array(W * W * 4), l = [0, 0, 0];
  for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
    const x = i * cell, y = j * cell, z = k * cell, o = ((Math.floor(j / wide) * n + k) * W + (j % wide) * n + i) * 4, top = room.terrain.heightAt(x, z);
    shed(x, y, z, 0, 0, 0, l); const cool = Math.max(0, l[2] - l[0] * .1), warm = Math.max(0, l[0] - cool * .2);
    data[o] = sky(x, y, z) * 255;
    // (a point just under the ground speaks for the ground above it)
    data[o + 1] = shade(x, y < top + 1 && y > top - 2 * cell ? top + 1 : y, z) * 255; data[o + 2] = Math.min(1, Math.sqrt(warm / 6)) * 255; data[o + 3] = Math.min(1, Math.sqrt(cool / 6)) * 255;
  }
  return table(data, W, W, 'air');
}
/** Numbers for a shader to look up, first row first: pictures are turned over, as three.js does, unless told not to. */
export function table(data: Uint8Array, w: number, h: number, name: string) { const t = pixels(data, w, h, { srgb: false, wrap: 'clamp', name }); t.flipY = false; return t; }
