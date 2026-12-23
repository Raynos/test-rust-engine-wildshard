// The light under the hills. No fire down there ever goes out here, so the light on every point is known while the zone is built:
// this works out what the room's shader would (render/look.ts, "cel"; the room's cave light map; its fire light) and the converter
// stores it in the points' colours. How much of a point lies in cave light, and not in the sun of an opening, goes in the colour's alpha.
import type { BufferGeometry } from 'three';
import { BufferAttribute } from 'three';
import { DAY } from '../shaders/common.ts';
import type { buildRoom } from './build-room.ts';
import { CAVE_LIGHT_LEVELS, CAVE_LIGHT_STEP } from './room/world/cave-light.ts';
import { CAVE_SHELL_EPSILON, CELL, HOLE_A, HOLE_B, type Heights } from './room/world/heights.ts';

type V3 = readonly [number, number, number];
const HALF = 250, AMB: V3 = [.05, .08, .1];
/** What is brighter than 1.2 shines by itself, this much (the room: render/toon.ts). */
const SELF = 1.6;
const smooth = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const luma = (c: V3): number => c[0] * .299 + c[1] * .587 + c[2] * .114, mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export function caveLight(room: ReturnType<typeof buildRoom>): { bake: (g: BufferGeometry, shell?: boolean, turns?: boolean) => BufferGeometry; at: (x: number, y: number, z: number) => V3 } {
  const w = room.world as any, H = w.H as Heights;
  for (const f of w.fires.all()) if (f.under) w.fires.light(f.id, true);
  w.map.invalidateCave(); w.map.update();
  const data = w.map.caveLighting.data as Uint8Array, n = w.map.n as number, fires = (w.fires.all() as { under: boolean; kind: string; pos: { x: number; y: number; z: number } }[]).filter((f) => f.under).map((f) => ({ x: f.pos.x, y: f.pos.y + .5, z: f.pos.z, r: f.kind === 'beacon' ? 46 : 15 }));

  /** The room's glow at a place, from its map: 256 x 256 x 12, two metres a level above the cave floor. */
  const at = (x: number, y: number, z: number): V3 => {
    const u = Math.max(0, Math.min(n - 1.001, (x + HALF) / 500 * n - .5)), v = Math.max(0, Math.min(n - 1.001, (z + HALF) / 500 * n - .5)), l = Math.min(CAVE_LIGHT_LEVELS - 1.001, Math.max(0, (y - H.floorAt(x, z)) / CAVE_LIGHT_STEP));
    const i = Math.floor(u), j = Math.floor(v), k = Math.floor(l), out: [number, number, number] = [0, 0, 0];
    for (let c = 0; c < 8; c++) { const a = c & 1, b = (c >> 1) & 1, d = c >> 2, t = (a ? u - i : 1 - u + i) * (b ? v - j : 1 - v + j) * (d ? l - k : 1 - l + k), o = (i + a + (j + b) * n + (k + d) * n * n) * 4; for (let e = 0; e < 3; e++) out[e] += data[o + e] / 127.5 * t; }
    return out;
  };
  const cut = (x: number, z: number): boolean => {
    const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL, i = Math.floor(fx), j = Math.floor(fz); if (i < 0 || j < 0 || i >= H.n - 1 || j >= H.n - 1) return false;
    return (H.hole[j * (H.n - 1) + i] & (fx - i + fz - j <= 1 ? HOLE_A : HOLE_B)) !== 0;
  };
  /** Does a straight line from here come out of the opening above it? Four lines side by side, for a soft edge. */
  const out = (x: number, y: number, z: number, d: V3): number => {
    let got = 0;
    for (const [ox, oz] of [[.35, .1], [-.35, -.1], [.1, -.35], [-.1, .35]]) {
      let px = x, py = y, pz = z, open = 0;
      for (let k = 0; k < 400; k++) {
        px += d[0] * .5; py += d[1] * .5; pz += d[2] * .5;
        const s = Math.min(1, k / 8), top = H.h(px + ox * s, pz + oz * s);
        if (py > top) { open = 1; break; }
        if (!cut(px + ox * s, pz + oz * s)) { open = py > top - .1 ? 1 : 0; break; }
      }
      got += open / 4;
    }
    return got;
  };
  /** Is the sun above the land from here? A shaft at the foot of a hill lies in the hill's shade. Counted from where the line is out of the ground. */
  const over = (x: number, y: number, z: number): number => {
    const d = DAY.towards; let least = 1, free = false;
    for (let far = .5; far < 500; far += Math.max(.5, far * .02)) {
      const px = x + d[0] * far, py = y + d[1] * far, pz = z + d[2] * far; if (Math.abs(px) > HALF || Math.abs(pz) > HALF) break;
      const gap = py - H.h(px, pz); if (!free) { free = gap > 0; continue; }
      least = Math.min(least, gap / (far * .03) + .5); if (least <= 0) return 0;
    }
    return least;
  };
  const F = (up: number): V3 => { const f = [0, 1, 2].map((e) => mix(DAY.ground[e], DAY.sky[e], .35 + up * .65)) as unknown as V3, l = luma(f); return [mix(.8 * l, f[0], .43), mix(.95 * l, f[1], .43), mix(1.12 * l, f[2], .43)]; };

  const bake = (g: BufferGeometry, shell = false, turns = false): BufferGeometry => {
    const self = [0, 0, 0], all = [0, 0, 0], P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, col = new Float32Array(P.count * 4), seen = new Map<string, readonly [number, V3, number, number]>();
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nl = Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) || 1, nx = N.getX(i) / nl, ny = N.getY(i) / nl, nz = N.getZ(i) / nl, c: V3 = [C.getX(i), C.getY(i), C.getZ(i)];
      const key = `${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)}`; let q = seen.get(key);
      if (!q) {
        const floor = H.floorAt(x, z), roof = H.ceilAt(x, z), top = H.h(x, z), hole = cut(x, z);
        let under = shell || (roof - floor > .6 && y >= floor - 1.5 && y < top && y <= (hole ? top : Math.min(roof, top)) + 1.5) ? 1 : 0, sky = 0;      // (a metre and a half to spare: a root's end inside the rock is still in the dark)
        if (!shell && y < top - 6) under = 1;
        if (under && hole) { under = y >= top ? 0 : 1 - out(x, y, z, DAY.towards); if (y < top) sky = out(x, y, z, [.36, .86, .36]); }
        seen.set(key, (q = [under, at(x, y, z), sky, under < 1 ? over(x, y, z) : 0]));
      }
      const [under, glow, sky, open] = q, hot = Math.max(c[0], c[1], c[2]), own = Math.max(0, hot - 1.2) * SELF; if (hot > 1) for (let e = 0; e < 3; e++) (c as unknown as number[])[e] /= hot;
      const l = luma(c), a = c.map((v) => v) as [number, number, number], green = smooth(.025, .16, c[1] - Math.max(c[0], c[2]));
      if (green) { a[0] = mix(c[0], mix(l, c[0], .78) * .89, green); a[1] = mix(c[1], mix(l, c[1], .78) * .79, green); a[2] = mix(c[2], mix(l, c[2], .78) * .83, green); }
      const lamp = [0, 0, 0];
      for (const f of fires) { const dx = f.x - x, dy = f.y - y, dz = f.z - z, d = Math.hypot(dx, dy, dz); if (d >= f.r) continue; const t = (1 - d / f.r) ** 2 * (turns ? .7 : smooth(0, .5, (nx * dx + ny * dy + nz * dz) / Math.max(d, .001) * .6 + .4)) * (1 + .38 * under); lamp[0] += t; lamp[1] += .5 * t; lamp[2] += .17 * t; }
      const light = glow.map((v, e) => v + DAY.sky[e] * sky * .72) as unknown as V3, gl = luma(light), raw = light.map((v) => Math.max(0, v * 1.36 - gl * .36)) as unknown as V3, rl = luma(raw), face = nx * -.612 + ny * .662 + nz * .431, side = turns ? .4 : smooth(-.18, .18, face) * mix(.52, 1, smooth(.22, .84, face));
      const ndl = nx * DAY.towards[0] + ny * DAY.towards[1] + nz * DAY.towards[2], up = ny * .5 + .5, fill = F(up), sun = smooth(-.045, .21, ndl) * open, day = mix(.69, 1, smooth(.35, .79, ndl));
      for (let e = 0; e < 3; e++) {
        const dark = AMB[e] * [.72, .88, 1.35][e] + mix(raw[e], rl, .22) / (1 + 1.45 * rl) * (.13 + side * 1.32);
        const shade = fill[e] * .77 + DAY.sun[e] * ([.035, .042, .063][e] + [.12, .12, .095][e] * up * up), lit = fill[e] * .74 + DAY.sun[e] * [.78, .76, .69][e] * day;
        col[i * 4 + e] = a[e] * (mix(mix(shade, lit, sun), dark, under) + lamp[e] + own);
        self[e] += a[e] * own; all[e] += col[i * 4 + e];
      }
      col[i * 4 + 3] = under;
    }
    g.setAttribute('color', new BufferAttribute(col, 4));
    /** How much of its colour is its own shine, the rest is the light that falls on it. */
    g.userData.own = all.map((v, e) => (v > 0 ? self[e] / v : 0));
    return g;
  };
  return { bake, at };
}
