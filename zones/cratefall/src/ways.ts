// The travel version's ways down. In the room a door moves you into the vault, the Locks, the Workings and the arena; here stairs go round an open
// shaft and tunnels lead on from it, so that you can walk in, or fall or fly down the middle. Built of the room's own stone, iron and lamps.
import { OPEN, travel } from './travel.ts';
import { wallLamp } from './room/world/vault.ts';
import { pixelText } from './room/world/props.ts';
import { addPool } from './room/gfx/lighting.ts';
import { T } from './room/gfx/textures.ts';
import type { Geo } from './room/gfx/geo.ts';
import { TITAN_YARD } from './room/world/east.ts';
import { ARENA, WORKINGS } from './room/world/layout.ts';

type Inside = 'vault' | 'locks' | 'workings' | 'arena';
/** Sides of a shaft as they lie before it is turned: north, east, south, west. The stair starts at the corner where the gate is. */
type Side = 0 | 1 | 2 | 3;
interface Shaft { place: Inside; name: string; x: number; z: number; top: number; bottom: number; enter: Side; exit: Side; /** Turned like the yard it stands in. */ yaw?: number; /** Half its width inside, and half that of its collar. */ half?: number; collar?: number; /** Metres kept clear before its gate, from the wall round the drop. */ clear?: number }
const W = 2.8, WALL = .8, THICK = 3;
const YAW = TITAN_YARD.yaw;
const SHAFTS: Shaft[] = [
  { place: 'vault', name: 'TRAINING VAULT', x: 214, z: 8, top: .75, bottom: -57, enter: 0, exit: 2 },
  { place: 'locks', name: 'DROWNED LOCKS', x: 98, z: 108, top: .55, bottom: -57.6, enter: 2, exit: 0 },
  { place: 'workings', name: 'HIGH WORKINGS', x: 148, z: 94, top: 7, bottom: WORKINGS.y, enter: 2, exit: 2 },
  { place: 'arena', name: 'TEST HALL', x: TITAN_YARD.x, z: TITAN_YARD.z, top: .62, bottom: -124, enter: 2, exit: 0, yaw: YAW, half: 5.2, collar: 10, clear: 0 },
];
const STYLE: Record<Inside, { wall: number; layer: number; floor: number; band: number; lamp: number; rgb: [number, number, number] }> = {
  vault: { wall: 0xb2aa99, layer: T.BRICK, floor: 0x8f8676, band: 0x716e65, lamp: 0xffcd85, rgb: [1, .74, .42] },
  locks: { wall: 0x8d9894, layer: T.BRICK, floor: 0x7c8682, band: 0x5c6664, lamp: 0xbfe6ff, rgb: [.7, .88, 1] },
  workings: { wall: 0xa99478, layer: T.ROCK, floor: 0x9d917d, band: 0x56412e, lamp: 0xffc777, rgb: [1, .74, .42] },
  arena: { wall: 0x99938a, layer: T.CONCRETE, floor: 0x7f7a72, band: 0x544f43, lamp: 0xffb066, rgb: [1, .66, .34] },
};
const IRON = 0x544f43, BRONZE = 0x9c8053, N = { col: 'none' } as const;

/** Whether a place in the open is where a shaft comes up: the land there is cut away, and nothing grows. A turned shaft's square is taken wide enough for the land's 2 m squares. */
export function mouth(x: number, z: number, more = 0): boolean {
  return travel.on && SHAFTS.some((s) => { if (!OPEN.includes(s.place)) return false; const c = Math.cos(s.yaw ?? 0), n = Math.sin(s.yaw ?? 0), dx = x - s.x, dz = z - s.z; return Math.max(Math.abs(dx * c - dz * n), Math.abs(dx * n + dz * c)) <= (s.yaw ? 7 : 8) + more; });
}
/** Whether what stands at a place, `pad` across, would touch a shaft's collar or the way to its gate. For the yard's dressing, which leaves out whole things. */
export function onStairs(x: number, z: number, pad = 0): boolean {
  return travel.on && SHAFTS.some((s) => {
    if (!OPEN.includes(s.place) || s.clear === 0) return false; const t = (s.yaw ?? 0) - s.enter * Math.PI / 2, c = Math.cos(t), n = Math.sin(t), dx = x - s.x, dz = z - s.z, u = dx * c - dz * n, v = dx * n + dz * c, C = s.collar ?? 8.6;
    return Math.max(Math.abs(u), Math.abs(v)) < C + pad || Math.abs(u + (s.half ?? 6) - W / 2) < 2.2 + pad && v < 0 && v > -C - 3.5 - pad;
  });
}
/** Whether a thing of the yard's would stand over a shaft, or in front of its gate. (The arena's stairs lie in the Titan's yard, whose own gate stands before them: nothing is cleared there.) */
export function inWay(x: number, z: number): boolean {
  return travel.on && SHAFTS.some((s) => { if (!OPEN.includes(s.place)) return false; const t = (s.yaw ?? 0) - s.enter * Math.PI / 2, c = Math.cos(t), n = Math.sin(t), dx = x - s.x, dz = z - s.z, u = dx * c - dz * n, v = dx * n + dz * c, R = (s.half ?? 6) + .6; return Math.max(Math.abs(u), Math.abs(v)) < R || Math.abs(u + R - .6 - W / 2) < 2.2 && v < -R && v > -R - (s.clear ?? 5.5); });
}
/** Whether a triangle of the land goes: all of it in a straight shaft's square, or any of it in a turned one's. */
export function cut(...points: readonly (readonly [number, number])[]): boolean {
  const inside = points.filter(([x, z]) => mouth(x, z)).length; if (!inside) return false;
  const s = SHAFTS.find((q) => OPEN.includes(q.place) && Math.hypot(points[0][0] - q.x, points[0][1] - q.z) < 16); return inside === points.length || !!s?.yaw;
}

/** A slab with steps on it, going down from the origin along +x: `run` metres on, `drop` down, `wide` across. */
function flight(g: Geo, run: number, drop: number, wide: number, color: number, layer: number = T.FREESTONE): void {
  const n = Math.max(1, Math.round(drop / .26)), points: [number, number][] = [[0, 0]];
  for (let i = 1; i <= n; i++) points.push([run * (i - 1) / n, -drop * i / n], [run * i / n, -drop * i / n]);
  points.push([run, -drop - .45], [0, -.6]);
  g.extrude(points.filter((p, i) => !i || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]), wide, { color, layer, uvScale: layer === T.PLATE ? .5 : .4, ...N });
}
function rail(g: Geo, a: [number, number, number], b: [number, number, number]): void {
  for (const h of [1.02, .55]) g.beam([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], .07, .07, { color: h > 1 ? BRONZE : IRON, layer: T.METAL, ...N });
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2.1));
  for (let i = 0; i <= n; i++) { const t = i / n; g.box(.09, 1.04, .09, { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + .5, a[2] + (b[2] - a[2]) * t], color: IRON, layer: T.METAL, ...N }); }
}

/**
 * Where the land beside a straight shaft's square stands higher than its collar, a wall holds it back: nobody walks in under a hill.
 * It follows the land's edge, `CUT` m out, from corner to corner of the land's 2 m squares; the shaft's side is the one the origin looks at.
 */
const CUT = 8, SQUARE = 2;
function holdBack(game: any, c: Geo, s: Shaft, k: number, turn: number): void {
  const cos = Math.cos(turn), sin = Math.sin(turn), over = (u: number): number => game.terrain.h(s.x + u * cos - CUT * sin, s.z - u * sin - CUT * cos) - s.top;
  const more = k % 2 ? 0 : .55, points: { u: number; h: number }[] = []; for (let u = -CUT; u <= CUT; u += SQUARE) points.push({ u, h: over(u) });
  points[0].u -= more; points[points.length - 1].u += more;     // (round the corner)
  // a low edge only gets a kerb, which one steps over; a high one a wall with a cap, 30 cm above the land
  const LOW = .4, z = -CUT - .25, top = (h: number): number => h + (h > LOW ? .3 : .03), foot = -THICK / 2;
  for (let a = 0; a < points.length - 1;) {
    if (Math.max(points[a].h, points[a + 1].h) < -.05) { a++; continue; }
    let b = a + 1; while (b < points.length - 1 && Math.max(points[b].h, points[b + 1].h) >= -.05) b++;
    const run = points.slice(a, b + 1); c.extrude([[run[0].u, foot], [run[run.length - 1].u, foot], ...run.toReversed().map((p): [number, number] => [p.u, Math.max(top(p.h), foot + .05)])], .6, { at: [0, 0, z], color: 0xb2aa99, layer: T.BRICK, uvScale: .36, ...N });
    for (let i = 1; i < run.length; i++) if (Math.max(run[i - 1].h, run[i].h) > LOW) c.beam([run[i - 1].u, top(run[i - 1].h) + .04, z], [run[i].u, top(run[i].h) + .04, z], .78, .16, { color: 0xc3bba7, layer: T.CONCRETE, ...N });
    a = b;
  }
}

function shaft(game: any, s: Shaft): void {
  const g: Geo = game.chunks.named(`${s.place}_way`), o = STYLE[s.place], high = s.top - s.bottom, turn = (k: number): number => (s.yaw ?? 0) - k * Math.PI / 2, R = s.half ?? 6, RUN = 2 * (R - W), COLLAR = s.collar ?? 8.6;
  // as many flights as keep it at 33 degrees or less, and ending where the way on isn't under the last two
  let n = Math.ceil(high / (RUN * .65)); const ends = (m: number): boolean => ![m - 1, m - 2].some((k) => (s.enter + k) % 4 === s.exit); while (!ends(n)) n++;
  const drop = high / n;
  g.at(s.x, s.bottom - .4, s.z, s.yaw ?? 0, () => g.box(2 * (R + WALL), .8, 2 * (R + WALL), { color: o.floor, layer: T.PAVER, uvScale: .34, ...N }));
  for (let k = 0; k < 4; k++) g.at(s.x, 0, s.z, turn(k), () => {
    const long = k % 2 ? 2 * R : 2 * (R + WALL), wall = (x: number, w: number, y0: number, y1: number): void => { if (w > .01) g.box(w, y1 - y0, WALL, { at: [x, (y0 + y1) / 2, -R - WALL / 2], color: o.wall, layer: o.layer, uvScale: .3, grad: .62, ...N }); };
    let y = s.bottom;
    if (k === s.exit) { const side = (long - 5) / 2; wall(-(5 + side) / 2, side, y, y + 5); wall((5 + side) / 2, side, y, y + 5); y += 5; }
    const rows = Math.max(1, Math.round((s.top - y) / drop)), h = (s.top - y) / rows;
    for (let i = 0; i < rows; i++) { wall(0, long, y + i * h, y + (i + 1) * h); g.box(2 * R, .22, .14, { at: [0, y + i * h + (i || k !== s.exit ? .1 : .12), -R + .06], color: o.band, layer: T.CONCRETE, uvScale: .4, ...N }); }
  });
  for (let i = 0; i < n; i++) {
    const y = s.top - i * drop; g.at(s.x, 0, s.z, turn(s.enter + i), () => {
      g.box(W, .45, W, { at: [-R + W / 2, y - .225, -R + W / 2], color: o.floor, layer: T.PAVER, uvScale: .4, ...N });
      g.at(-RUN / 2, y, -R + W / 2, 0, () => flight(g, RUN, drop, W, i % 2 ? o.floor : 0xa39a88));
      const z = -R + W - .07; rail(g, [-RUN / 2, y, z], [RUN / 2, y - drop, z]);
      wallLamp(g, R - W / 2, y - drop + 2.5, -R + .16, 0, o.lamp, 1.4);
    });
  }
  // ---- above ground: a stone collar, a wall round the drop, and a gate of two piers with the name on it
  const c: Geo = game.chunks.solid(s.x, s.z), IN = R + .15, wide = COLLAR - IN;     // (the shaft's own wall is in front of it)
  for (let k = 0; k < 4; k++) c.at(s.x, s.top, s.z, turn(k), () => {
    const long = k % 2 ? 2 * IN : 2 * COLLAR;
    c.box(long, THICK, wide, { at: [0, -THICK / 2, -(IN + wide / 2)], color: 0xb4a995, layer: T.PAVER, uvScale: .34, ...N });
    c.box(long + (k % 2 ? 0 : .3), .3, .3, { at: [0, -.32, -COLLAR], color: 0x9f988c, layer: T.CONCRETE, ...N });
    if (!s.yaw) holdBack(game, c, s, k, turn(k));
    const gate = k === s.enter, x0 = gate ? -R + W + .1 : -R - .3, w = R + .3 - x0;
    c.box(w, 1.05, .55, { at: [x0 + w / 2, .52, -R - .3], color: 0xb2aa99, layer: T.BRICK, uvScale: .36, grad: .75, ...N });
    c.box(w + .1, .16, .72, { at: [x0 + w / 2, 1.12, -R - .3], color: 0xc3bba7, layer: T.CONCRETE, ...N });
    if (!gate) return;
    c.box(W + 2.4, 1.2, 1, { at: [-R + W / 2, -1, -COLLAR - .5], color: 0xa79d89, layer: T.PAVER, uvScale: .34, ...N });     // a step in front of it
    for (const x of [-R - .35, -R + W + .35]) {
      c.box(.8, 3.7, .8, { at: [x, 1.85, -R - .3], color: 0xbcb3a0, layer: T.BRICK, uvScale: .4, grad: .75, ...N }); c.box(1.05, .3, 1.05, { at: [x, 3.8, -R - .3], color: 0xc3bba7, layer: T.CONCRETE, ...N });
      wallLamp(c, x, 2.6, -R - .72, Math.PI, 0xffcd85, 1.2);
    }
    c.box(W + 1.7, .75, .5, { at: [-R + W / 2, 4.3, -R - .3], color: 0x4a4334, layer: T.METAL, uvScale: .5, ...N });
    c.at(-R + W / 2, 4.16, -R - .57, Math.PI, () => pixelText(c, s.name, .058, { color: 0xf0dcb0, emit: .5 }));
  });
}

type P2 = [number, number];
const add = (a: P2, b: P2, k = 1): P2 => [a[0] + b[0] * k, a[1] + b[1] * k];
/** A tunnel of straight legs, 5 m wide and high, whose bends are mitred. Where a leg's ends differ in height it is a stair. */
function tunnel(game: any, place: Inside, points: readonly [x: number, floor: number, z: number][]): void {
  const g: Geo = game.chunks.named(`${place}_way`), o = STYLE[place], H = 5, half = 2.5, last = points.length - 1;
  const dirs = points.slice(1).map((p, i): P2 => { const x = p[0] - points[i][0], z = p[2] - points[i][2], l = Math.hypot(x, z); return [x / l, z / l]; });
  /** From a point's middle to the wall on its left (or right), so that both legs' walls meet. */
  const out = (i: number): P2 => { const a = dirs[Math.max(0, i - 1)], b = dirs[Math.min(last - 1, i)], n: P2 = [a[1] + b[1], -a[0] - b[0]], k = 1 / (1 + a[0] * b[0] + a[1] * b[1]); return [n[0] * k, n[1] * k]; };
  /** Whether the wall on this side goes round the outside of the bend at a point. */
  const outer = (i: number, side: number): boolean => i > 0 && i < last && side * (dirs[i][0] * dirs[i - 1][1] - dirs[i][1] * dirs[i - 1][0]) < -1e-6;
  const slab = (top: number, ...p: P2[]): void => void g.extrude(p.map(([x, z]): P2 => [x, -z]), .6, { at: [0, top - .3, 0], rot: [-Math.PI / 2, 0, 0], color: o.floor, layer: T.PAVER, uvScale: .32, ...N });
  for (let i = 0; i < last; i++) {
    const [ax, ay, az] = points[i], [bx, by, bz] = points[i + 1], u = dirs[i], L = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(-u[1], u[0]), a: P2 = [ax, az], b: P2 = [bx, bz], ends = [out(i), out(i + 1)] as const;
    if (ay === by) for (const top of [ay, ay + H + .6]) slab(top, add(a, ends[0], half), add(b, ends[1], half), add(b, ends[1], -half), add(a, ends[0], -half));
    else g.at(ax, 0, az, yaw, () => {
      if (by < ay) g.at(0, ay, 0, 0, () => flight(g, L, ay - by, 2 * half, o.floor)); else g.at(L, by, 0, Math.PI, () => flight(g, L, by - ay, 2 * half, o.floor));
      g.beam([0, ay + H + .3, 0], [L, by + H + .3, 0], 2 * half, .6, { color: o.wall, layer: o.layer, uvScale: .32, ...N });
    });
    for (const side of [1, -1]) {
      // `side` 1 is the left hand's; a wall runs on a little round the outside of a bend, so no slit is left
      const p = add(a, ends[0], side * half), q = add(b, ends[1], side * half), l = (q[0] - p[0]) * u[0] + (q[1] - p[1]) * u[1], x0 = outer(i, side) ? -WALL * .9 : 0, x1 = l + (outer(i + 1, side) ? WALL * .9 : 0);
      const skip = (p[0] - ax) * u[0] + (p[1] - az) * u[1], lie = (x: number): number => ay + (by - ay) * Math.min(1, Math.max(0, (x + skip) / L));
      g.at(p[0], 0, p[1], yaw, () => {
        const rows = Math.max(1, Math.round(l / 7)), w = l / rows, z = -side;
        for (let k = 0; k < rows; k++) {
          const s = k ? k * w : x0, e = k === rows - 1 ? x1 : (k + 1) * w, y0 = Math.min(lie(s), lie(e)), y1 = Math.max(lie(s), lie(e)) + H;
          g.box(e - s, y1 - y0 + .6, WALL, { at: [(s + e) / 2, (y0 + y1) / 2 - .3, z * WALL / 2], color: o.wall, layer: o.layer, uvScale: .3, grad: .66, ...N });
          if (k) g.box(.5, y1 - y0, .3, { at: [s, (y0 + y1) / 2, -z * .13], color: 0xa8a08e, layer: T.CONCRETE, uvScale: .4, ...N });
          if ((k + (side > 0 ? 1 : 0)) % 2 || w < 3) continue;
          const x = (k + .5) * w, y = lie(x) + 2.9; wallLamp(g, x, y, -z * .16, side > 0 ? 0 : Math.PI, o.lamp, 1.4);
          const at = add(add([p[0], p[1]], u, x), [u[1], -u[0]], -side * .8); addPool(at[0], y, at[1], ...o.rgb, 7, 10);
        }
        if (ay === by) g.box(l, .5, .12, { at: [l / 2, ay + .25, -z * .05], color: o.band, layer: T.CONCRETE, uvScale: .4, ...N });
      });
    }
  }
}
/** Closes a tunnel's end but for a door `w` by `h`: the wall stands at the origin of (x, z), across the way `yaw` looks along z. */
function doorway(game: any, place: Inside, x: number, y: number, z: number, w: number, h: number): void {
  const g: Geo = game.chunks.named(`${place}_way`), o = STYLE[place], side = (6.6 - w) / 2;
  for (const s of [-1, 1]) g.box(side, 5.6, .5, { at: [x + s * (w + side) / 2, y + 2.5, z], color: o.wall, layer: o.layer, uvScale: .3, grad: .66, ...N });
  g.box(w, 5.3 - h, .5, { at: [x, y + (h + 5.3) / 2, z], color: o.wall, layer: o.layer, uvScale: .3, ...N });
}

export function build(game: any): void {
  if (!travel.on) return;
  for (const s of SHAFTS) if (OPEN.includes(s.place)) shaft(game, s);
  if (OPEN.includes('locks')) { tunnel(game, 'locks', [[98, -57.6, 102], [98, -57.6, 94.5], [64, -57.6, 94.5], [64, -57.6, 98.2]]); doorway(game, 'locks', 64, -57.6, 98, 3.2, 2.7); }
  if (OPEN.includes('workings')) { const y = WORKINGS.y; tunnel(game, 'workings', [[148, y, 100], [148, y, 106], [WORKINGS.x, y, 106], [WORKINGS.x, y, 101.2]]);
    // in the room a hoist goes up to the Winding Room's gallery: here a stair along the east wall does
    const w: Geo = game.chunks.named('workings_way'), x = WORKINGS.x + 9.55; w.at(x, y + 7, 76.65, -Math.PI / 2, () => flight(w, 10.05, 7, 1.9, 0x8e6e4c)); rail(w, [x - 1, y + 7, 76.65], [x - 1, y, 86.7]);
  }
  if (OPEN.includes('arena')) {
    // out from under the yard, down beside the hall's round wall, and into its passage from the south
    const A = TITAN_YARD, on = (d: number): P2 => [A.x - Math.sin(YAW) * d, A.z - Math.cos(YAW) * d], [ax, az] = on(5.2), [bx, bz] = on(14), y = ARENA.y, ez = -57, lx = 18 - bx, lz = ez - bz, l = Math.hypot(lx, lz), down = (d: number): P2 => [bx + lx * d / l, bz + lz * d / l];
    const [px, pz] = down(4), [qx, qz] = down(l - 4);
    tunnel(game, 'arena', [[ax, -124, az], [bx, -124, bz], [px, -124, pz], [qx, -152, qz], [18, -152, ez], [22, -152, ez], [66, y, ez], [ARENA.x, y, ez], [ARENA.x, y, -62.9]]);
  }
  if (!OPEN.includes('vault')) return;
  tunnel(game, 'vault', [[214, -57, 14], [214, -57, 58], [214, -70, 80], [214, -70, 86], [200, -70, 86], [200, -70, 79.6]]);
  // the vault's ascent: in the room only its shuttles and lifts go up, so two iron stairs on the west side join floor, balcony and top landing
  const g: Geo = game.chunks.named('vault_way'), X = 200, Y = -70, iron = 0x66706c;
  g.at(X - 8.6, Y + 12.6, -15.95, Math.PI / 2, () => flight(g, 16.8, 12.6, 2, iron, T.PLATE)); rail(g, [X - 7.5, Y, -33], [X - 7.5, Y + 12.6, -16.2]);
  g.at(X - 5.67, Y + 16, -38.55, -Math.PI / 2, () => flight(g, 22.4, 3.4, 2, iron, T.PLATE)); rail(g, [X - 4.72, Y + 16, -38.4], [X - 4.72, Y + 12.6, -16]);
}
