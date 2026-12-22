import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, V, beam, brass, hemp, panel, redwood } from './craft.ts';

/** Salt-stained canvas, stretched on four grommets. The middle
 * bellies out between the pinned corners. */
function windbreak(k: Kit, x: number, z: number, s: number, red: boolean): void {
  const c = k.cloth;
  const point = (u: number, v: number) => {
    const width = Math.abs(u);
    const sag = 1 - u * u;
    return V(x + s * (0.113 * sag + 0.042 * Math.sin(PI * v) * (1.17 - width)), 0.84 - 0.543 * v - sag * 0.077, z + u * 0.789);
  };
  const end = detail(c, 'throughMid');
  for (let i = 0; i < 8; i++) {
    const u = i / 4 - 1, v = u + 0.25;
    const p = (v: number, i: number) => {
      const inset = Math.max(0, 1 - Math.abs(v) * 2);
      return point(v, [0, 0.091, 0.504 - inset * 0.363, 0.504 + inset * 0.363, 0.91, 1][i]);
    };
    for (let j = 0; j < 5; j++) {
      if (j === 2 && (i < 2 || i > 5)) continue;
      const tint = j === 0 || j === 4 ? P.sail : j === 2 ? red ? P.brick : 0x367875 : P.ivory;
      if (j === 2 && i === 2) panel(c, p(v, j), p(v, j + 1), p(u, j + 1), p(u, j), tint, 0.016, 0.024);
      else panel(c, p(u, j), p(u, j + 1), p(v, j + 1), p(v, j), tint, j * 0.008, (j + 1) * 0.008);
    }
  }
  end();
  const far = detail(c, 'far');
  panel(c, point(-1, 0), point(-1, 1), point(1, 1), point(1, 0), P.sail, 0, 0.011);
  far();
  const close = detail(k.b, 'near');
  for (const a of SIDES) {
    for (const b of SIDES) {
      const p = point(a, b > 0 ? 1 : 0);
      k.b.beam(p, p.clone().add(V(0, -b * 0.031, a * 0.125)), 0.031, hemp);
      k.b.push().translate(p.x, p.y, p.z - a * 0.031).rotateZ(PI / 2)
        .cyl(0.026, 0.026, 0.061, 6, brass, 0, -0.031, 0).pop();
    }
  }
  close();
}

/** The footrests slope down on all three exposed sides. A square sill
 * on the deck catches the moving capsule before it can step up. */
function passengerSeat(k: Kit, s: number): void {
  const b = k.b;
  const top = (x: number, t: number) => V(s * (x > 0 ? 3.9 : 3.271), 0.331, 1.05 + t * 1.907);
  const foot = (x: number, t: number) => V(s * (x > 0 ? 3.9 : 2.661), -0.028, 1.05 + t * 2.51);
  const rest = (a: ReturnType<typeof V>, c: ReturnType<typeof V>, d: ReturnType<typeof V>, e: ReturnType<typeof V>) => {
    k.walk.quad(a, c, d, e, { color: 0 });
    b.quad(a, c, d, e, { color: [0x643c34, 0xad714c], grain: true });
  };
  const mid = detail(b, 'throughMid');
  k.walk.quad(top(-s, 1), top(s, 1), top(s, -1), top(-s, -1), { color: 0 });
  rest(top(-1, s), top(-1, -s), foot(-1, -s), foot(-1, s));
  for (const t of SIDES) rest(top(t * s, t), top(-t * s, t), foot(-t * s, t), foot(t * s, t));
  b.box(0.491, 0.154, 3.788, beam, s * 3.552, 0.229, 1.05);
  for (let j = 0; j < 3; j++) {
    b.box(0.202, 0.064, 3.863, { color: [P.oak, 0xca8855], grain: 'z' }, s * (3.329 + j * 0.223), 0.335, 1.05);
  }
  const close = detail(b, 'near');
  for (let i = 0; i < 4; i++) {
    const f = (i + 0.311) * 0.25;
    b.push().translate((3.271 - 0.61 * f) * s, 0.331 - 0.359 * f, 1.05).rotateZ(0.531 * s);
    b.box(0.113, 0.024, 3.81 + f * 1.214, redwood);
    b.pop();
  }
  for (const z of [-0.657, 1.05, 2.757]) {
    for (const i of SIDES) b.cyl(0.018, 0.019, 0.012, 6, brass, s * 3.553 + i * 0.216, 0.364, z);
  }
  close();
  mid();
}

export function ferryRails(k: Kit): void {
  const b = k.b;
  for (const s of SIDES) {
    const x = 4.05 * s;
    b.box(0.173, 0.115, 15.701, beam, x, 1.023, 0);
    b.box(0.231, 0.058, 15.755, redwood, x, 1.094, 0);
    b.box(0.113, 0.116, 15.687, redwood, x, 0.139, 0);
    k.walk.box(0.3, 1.1, 15.6, { color: 0 }, x, 0.55, 0);
    for (let i = 0; i <= 8; i++) {
      const z = (i - 4) * 1.95;
      b.box(0.164, 1.059, 0.157, redwood, x, 0.528, z);
      const close = detail(b, 'near');
      b.box(0.212, 0.174, 0.204, beam, x, 0.145, z);
      b.box(0.218, 0.044, 0.213, brass, x, 0.239, z);
      b.box(0.185, 0.053, 0.178, brass, x, 0.925, z);
      b.push().translate(x, 1.073, z).rotateX(-0.43);
      b.box(0.238, 0.116, 0.086, brass);
      b.pop();
      close();
      if (i !== 8) windbreak(k, x, z + 0.975, s, i === 0 || i === 7);
    }
    passengerSeat(k, s);
  }
}
