// Life in the sea that is the Deep's sky, seen from the ground: schools of fish, mantas in threes, and now and then a whale with her calf,
// as long as a street. Where each keeps to, how fast it is and how many it has are the room's own (render/deep/skyLife.ts).
import { BufferGeometry, Float32BufferAttribute, Mesh, RingGeometry } from 'three';
import { flock, solid, throwsShade, type Space, type Zone } from '@engine2/sdk';
import { CEIL, sagAt } from '../shaders/common.ts';
import { bow, life } from '../shaders/life.ts';
import type { Maker } from './convert.ts';

/** The middle of their round, x and z, how wide it is, metres a second, how many. */
const SCHOOLS = [
  [-78, 92, 34, 3.2, 26], [-140, -30, 30, -3.6, 20], [0, 10, 52, 4, 30], [70, 50, 34, -3, 20], [40, -110, 40, 3.4, 22], [-20, 168, 36, -3.4, 24], [-150, 150, 40, 3, 18], [170, -180, 34, 3.6, 18], [-120, -140, 36, 3.2, 20],
] as const;
const MANTAS = [[-60, 60, 66, 4.6], [60, 110, 58, -4.2], [-110, -90, 60, 5], [110, -60, 50, -4.4]] as const;
const WHALES = [[-40, 40, 78, 3.4], [70, -30, 112, -3.8], [-110, 60, 130, 3.1]] as const;
/** They swim so far under the ceiling, which has waves of its own, and the whole round of each slides so far to and fro. */
const UNDER = 1.9, STRAYS = 14;

type P = readonly [x: number, along: number];
/** A flat animal that looks to -z, from strips of its left and right edge. One sees it from below. */
function flat(name: string, strips: readonly (readonly (readonly [left: P, right: P])[])[], look: ReturnType<Maker>): Mesh {
  const at: number[] = [], uv: number[] = [], side: number[] = [], index: number[] = [];
  for (const strip of strips) strip.forEach(([l, r], i) => {
    const n = at.length / 3; for (const [x, a] of [l, r]) { at.push(x, 0, -a); uv.push(x, a); side.push(1, 0, 0); }
    if (i) for (const t of [[n - 2, n - 1, n], [n - 1, n + 1, n]]) {
      const [p, q, s] = t.map((k) => [at[k * 3], at[k * 3 + 2]]), turn = (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]);
      if (Math.abs(turn) > 1e-9) index.push(...(turn > 0 ? t : [t[0], t[2], t[1]]));
    }
  });
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('normal', new Float32BufferAttribute(side, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(index);
  const mesh = new Mesh(g, look); mesh.name = name; return mesh;
}
/** Level cuts through a body, each so wide to both sides. */
const body = (cuts: readonly (readonly [along: number, half: number])[]): (readonly [P, P])[] => cuts.map(([a, w]) => [[-w, a], [w, a]]);
/** A pair of wings or fins: cuts at so far from the middle, each from one place along the animal to another. */
const pair = (outs: readonly number[], from: (x: number) => readonly [number, number]): (readonly [P, P])[][] => [-1, 1].map((s) => outs.map((x) => { const [a, b] = from(x); return [[s * x, a], [s * x, b]] as const; }));

export function skyLife(zone: Zone, deep: Space, make: Maker): void {
  const oval = (u: number): number => .27 * Math.sqrt(Math.max(0, 1 - ((u - .22) / .72) ** 2));
  const fish = flat('fish', [body([-.46, -.25, 0, .3, .6, .82, .94].map((u) => [u, Math.max(oval(u), u < 0 ? .04 : 0)])), ...pair([0, .36], (x) => [-.42 - x * 1.39, -.76 - x * .5])], make(life, { bend: [.13 * .45, 2.6, 1.22, 7], dark: .8 }));
  const manta = flat('manta', [...pair([0, .2, .4, .6, .8], (x) => [.66 - .55 * x * x - .62 * x, -.34 - .55 * x * x + .62 * x]), body([[-.3, .03], [-.96, .012]])], make(life, { flap: [.1, 1.9], dark: .8 }));
  const wide = (u: number): number => u > .3 ? .21 * Math.sqrt(Math.max(0, 1 - ((u - .3) / .68) ** 2)) : .21 * Math.max(0, (u + .92) / 1.22) ** .8;
  const whale = flat('whale', [
    body([-.9, -.75, -.55, -.3, 0, .3, .55, .75, .9, .98].map((u) => [u, Math.max(wide(u), u < 0 ? .018 : 0)])),
    ...pair([0, .17, .34], (x) => [-.84 - .34 * x + .1 * (1 - x / .36), -.84 - .34 * x - .1 * (1 - x / .36)]), ...pair([.1, .3, .5], (x) => [.34 - .95 * (x - .16) + .075 * (1 - x / .56), .34 - .95 * (x - .16) - .075 * (1 - x / .56)]),
  ], make(life, { bend: [.05, 1.7, .8, .9], dark: .66 }));
  const random = zone.random('life in the sky'), at = (x: number, z: number, y = 0) => ({ at: [x, CEIL - UNDER + y, z] as const, height: (px: number, pz: number) => -sagAt(px, pz), strays: STRAYS });
  SCHOOLS.forEach(([x, z, radius, speed, count], i) => flock(deep, `school ${i + 1}`, random, { shape: fish, count, radius, speed, spread: [19, 10, .8], size: [2.4, 3.9], ...at(x, z, -.8) }));
  MANTAS.forEach(([x, z, radius, speed], i) => flock(deep, `mantas ${i + 1}`, random, { shape: manta, radius, speed, places: [[0, 0, 0, 4.6], [-8, 3.4, 0, 3.9], [-16, -6.8, 0, 3.2]], ...at(x, z, -.4) }));
  WHALES.forEach(([x, z, radius, speed], i) => flock(deep, `whale ${i + 1}`, random, { shape: whale, radius, speed, places: [[0, 0, 0, 17], [-15, 9, 0, 7]], ...at(x, z) }));
}

/** Glasswater's rainbow: where three falls come down there is always spray, and the Deep's one bow stands in it (the room: render/deep/rainbow.ts). */
export function rainbow(deep: Space, land: (x: number, z: number) => number, make: Maker): void {
  const AT = { x: -152, z: -30, r: 40, yaw: 1.12 }, g = new RingGeometry(.8, 1, 72, 1, -.12, Math.PI + .24), P = g.getAttribute('position'), uv = g.getAttribute('uv');
  // (from the middle to the right, so that the angle has no seam: it begins a little below 0 and ends a little over half a turn)
  for (let i = 0; i < P.count; i++) { const a = Math.atan2(P.getY(i), P.getX(i)); uv.setXY(i, (Math.hypot(P.getX(i), P.getY(i)) - .8) / .2, a < -Math.PI / 2 ? a + Math.PI * 2 : a); }
  const mesh = new Mesh(g, make(bow, {}, { alpha: 'add', fog: false, side: 'double' })); mesh.name = 'rainbow'; mesh.position.set(AT.x, land(AT.x, AT.z) - 1, AT.z); mesh.rotation.y = AT.yaw; mesh.scale.setScalar(AT.r); throwsShade(mesh, false); solid(mesh, false); deep.add(mesh);
}
