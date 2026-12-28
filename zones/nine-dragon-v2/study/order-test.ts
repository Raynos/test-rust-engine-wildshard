// The light's pictures in their new order (src/order.ts) say the same as those that were baked, at every place; and how many tiles a place asks for. node --no-warnings study/order-test.ts
import { exact, image, pixels } from '@engine2/sdk';
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { districts, light, places } from '../src/air.ts';
import { BRICK, CELLS, MIDDLE } from '../shaders/common.ts';
import { plainCity } from '../src/room.ts';
type I = { data: Uint8Array; width: number; height: number };
const png = (f: string): I => exact(image(`assets/${f}.png`, { srgb: false, wrap: 'clamp' })).image as unknown as I, br = (f: string, w: number): I => { const flat = new Uint8Array(brotliDecompressSync(readFileSync(new URL(`../assets/${f}.br`, import.meta.url)))), n = flat.length / 4, d = new Uint8Array(n * 4); for (let o = 0; o < n; o++) for (let c = 0; c < 4; c++) d[o * 4 + c] = flat[c * n + o]!; return pixels(d, w, n / w, { name: f }).image as unknown as I; };
const im = (t: any): I => t.image, num = (i: I, x: number, y: number): number => i.data[(y * i.width + x * 2) * 4]! + i.data[(y * i.width + x * 2 + 1) * 4]! * 256, cut = (i: I, x: number, y: number, w: number, h: number): string => { const o: Buffer[] = []; for (let r = 0; r < h; r++) o.push(Buffer.from(i.data.subarray(((y + r) * i.width + x) * 4, ((y + r) * i.width + x + w) * 4))); return Buffer.concat(o).toString('base64'); };
const city = await plainCity(), plain = light(city), own = districts(), W = BRICK.wide * 32; let wrong = 0, bricks = 0;
for (const [a, b, pics] of [[png('light-ours'), im(own.ours), [[br('light-back', W), im(own.back), 1], [br('light-far', W), im(own.far), 1], [br('light-way', W), im(own.way), 3]]]] as [I, I, [I, I, number][]][])
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width / 2; x++) { const p = num(a, x, y), q = num(b, x, y); bricks++; if (!p !== !q) wrong++; if (p || !(x % 50)) for (const [f, t, n] of pics) for (let c = 0; c < n; c++) if (cut(f, p % 64 * 32, Math.floor(p / 64) * 16 + c * f.height / n, 32, 16) !== cut(t, q % 64 * 32, Math.floor(q / 64) * 16 + c * t.height / n, 32, 16)) wrong++; }
// the plain city's: what a shader reads in the picture, texel for texel as `@plain` does, is what the room's file has there, and the place is in the box of every square that it reads
{ const { n: N, across, cell, low } = CELLS, i = im(plain.air), { cells } = city.light, s = places(own, 7).air, of = new Map<number, Float32Array>(); for (let q = 0; q < s.squares.length; q += 10) { const v = s.squares.subarray(q, q + 10); of.set(v[1]! / 8 * 4096 + v[0]! / 8, v); }
  let seed = 7, off = 0, out = 0; const dice = (): number => (seed = seed * 16807 % 2147483647) / 2147483647, clamp = (v: number): number => Math.min(N - 1.001, Math.max(0, v));
  // (outside the grid the clamp leaves the last cell but one a weight of .001: that much may be missing)
  for (let k = 0; k < 40000; k++) { const p = [dice() * 540 - 270, dice() * 540 - 14 - MIDDLE, dice() * 540 - 270], g = p.map((v, a) => clamp((v - low[a]! + (a === 1 ? MIDDLE : 0)) / cell - .5)), f = g.map(Math.floor), sum = [0, 0, 0, 0], room = [0, 0, 0, 0];
    for (let c = 0; c < 8; c++) { const [x, y, z] = f.map((v, a) => v + (c >> a & 1)) as [number, number, number], w = g.reduce((m, v, a) => m * (c >> a & 1 ? v - f[a]! : 1 - v + f[a]!), 1), X = y % across * N + x, Y = Math.floor(y / across) * N + z; for (let b = 0; b < 4; b++) { sum[b]! += w * i.data[(Y * i.width + X) * 4 + b]!; room[b]! += w * cells[((b * N + z) * N + y) * N + x]!; } const v = of.get(Math.floor(Y / 8) * 4096 + Math.floor(X / 8))!; if (w > .0011 && p.some((a, b) => a < v[4 + b]! - s.reach || a > v[7 + b]! + s.reach)) out++; }
    if (sum.some((v, b) => Math.abs(v - room[b]!) > 1e-3)) off++; }
  console.log(`the plain city's light at 40000 places: ${off} other than the room's, ${out} read outside their squares`); wrong += off + out; }
console.log(`${bricks} places of bricks: ${wrong} wrong`);
const all = places(own, 7) as Record<string, { reach: number; squares: Float32Array }>, pic = { ...own, ...plain } as Record<string, any>, spots = [[-101.9, -86, -158], [184, -68, 73], [0, 0, 120], [100, -30, -60], [-60, 40, 30], [199, -60, 170]];
for (const [n, s] of Object.entries(all)) { const i = im(pic[n]), tx = Math.ceil(i.width / 120), t: Float32Array[][] = Array.from({ length: tx * Math.ceil(i.height / 120) }, () => []); for (let q = 0; q < s.squares.length; q += 10) { const v = s.squares.subarray(q, q + 10); for (let y = Math.floor((v[1]! + .01) / 120); y <= Math.floor((v[1]! + v[3]! - .01) / 120); y++) for (let x = Math.floor((v[0]! + .01) / 120); x <= Math.floor((v[0]! + v[2]! - .01) / 120); x++) t[y * tx + x]!.push(v); }
  console.log(n.padEnd(6), i.width, i.height, 'tiles', t.length, ...[8, 20].map((r) => `| ball ${r} m: ${spots.map((c) => t.filter((l) => l.some((v) => { let d = 0; for (let a = 0; a < 3; a++) d += Math.max(0, v[4 + a]! - c[a]!, c[a]! - v[7 + a]!) ** 2; return Math.sqrt(d) <= r + s.reach; })).length).join(' ')}`)); }
process.exit(wrong ? 1 : 0);
