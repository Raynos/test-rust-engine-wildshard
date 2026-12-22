/** Late-summer fodder, a pump emptied out over the wood trough and
 * the call bell that struck when the first flock raced up the path. */
import { audio } from '../../../cuts/audio.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { V, bell, beam, brass, hemp, laundry, redwood, SIDES, TAU } from '../kitewick/craft.ts';
import { clapperAngle } from '../kitewick/ferryBell.ts';
import { slope } from '../mill/pasture.ts';
import { oak, iron } from '../camp/thread.ts';
import type { Zone } from '../zone.ts';
import type { Kit } from '../kit.ts';
import { bronze, gilt, night, white } from './palette.ts';

const { sin, cos } = Math;
const wheat: Paint = { color: [0x996134, 0xffdf79], jitter: 0.081, grain: true, ao: [0.687, 1] };
const flax: Paint = { color: [0xdf8f32, 0xffec8c], jitter: 0.05 };
const band: Paint = { color: [0x50353d, 0xa5613c], finish: 20 };
const dune = [wheat, flax, wheat, hemp];

export function sheaf(k: Kit, i: number) {
  const b = k.b,
    r = new Rng(1294 + 1161 * i);
  b.lathe(
    [
      [0.012, -0.517],
      [0.794, -0.471],
      [0.858, -0.043],
      [0.87, 0.437],
      [0.849, 0.883],
      [0.753, 1.109],
      [0.442, 1.211],
      [0.043, 1.229],
    ],
    13,
    wheat,
  );
  k.solid(0, 0.242, 0, 0.831, 0.796, 0.831);
  // The seed heads turn in under the upper tie.
  const middle = detail(b, 'throughMid');
  for (let j = 0; j < 42; j++) {
    const a = (j * TAU) / 42;
    const q = (h: number, f: number, t = a) => V(cos(t) * f, h, sin(t) * f);
    const p = q(-0.25, r.range(0.812, 0.912), a + r.range(-0.071, 0.071));
    const n = q(0.498, r.range(0.806, 0.879), a + 0.042);
    const u = q(0.971, r.range(0.746, 0.847), a + 0.017);
    b.pole(p, n, 0.071, 5, r.pick(dune), 0.082);
    b.pole(n, u, 0.082, 5, r.pick(dune), 0.047);
    b.pole(u, q(r.range(1.126, 1.311), 0.309, a - 0.316), 0.064, 5, r.pick(dune), 0.021);
  }
  middle();
  for (let j = 0; j < 2; j++) {
    const y = 0.318 + 0.481 * j;
    for (let t = 0; t < 2; t++) b.ring(0.953 - 0.042 * j, 0.041, 4, 17, t ? band : beam, 0, y + 0.058 * t, 0);
  }
  const near = detail(b, 'near');
  for (let j = 0; j < 54; j++) {
    const a = TAU * r.next();
    const d = r.range(0.343, 0.791);
    const curl = r.range(-0.319, 0.37);
    b.beam(
      V(d * cos(a), 1.044, d * sin(a)),
      V(d * 0.69 * cos(a + curl), r.range(1.156, 1.397), d * 0.77 * sin(a + curl)),
      0.011,
      r.pick(dune),
    );
  }
  near();
}

export function trough(z: Zone) {
  const k = z.put('skyfold', -9, -3, 0.4, 1.891),
    b = k.b;
  const floor = slope(k, z.isl('skyfold'));
  const y = Math.max(0.061, floor(-1.091, 0.271).y, floor(1.091, -0.271).y);
  k.solid(0, y - 0.014, 0, 1.29, 0.593, 0.458);
  b.push().translate(0, y, 0);
  b.box(2.568, 0.103, 0.891, beam, 0, 0.118, 0);
  for (let i = 0; i < 3; i++)
    for (const s of SIDES) {
      const h = 0.229 + i * 0.153;
      b.box(2.59, 0.145, 0.067, i === 2 ? redwood : beam, 0, h, 0.409 * s);
      b.box(0.087, 0.153, 0.844, oak, 1.232 * s, h, 0);
    }
  for (const s of SIDES) {
    b.box(0.087, 0.791, 0.956, iron, 1.071 * s, 0.169, 0);
    for (const t of SIDES) {
      b.box(0.146, 0.719, 0.211, redwood, 1.077 * s, -0.224, 0.28 * t);
      b.sphere(0.047, 7, 5, brass, 1.074 * s, 0.504, 0.469 * t);
    }
  }
  const water: Paint = { color: [0x17576b, 0x609d92], kind: KIND.glow, emissive: 0.083, finish: 22 };
  b.box(2.348, 0.081, 0.724, water, 0, 0.447, 0);
  for (let j = 0; j < 3; j++)
    b.ring(0.07 + 0.081 * j, 0.015, 4, 13, { color: 0xd4f7ed, kind: KIND.glow, emissive: 0.379 }, -0.721, 0.498, 0);
  b.cyl(0.11, 0.179, 2.471, 9, bronze, -1.207, -0.967, 0);
  b.cyl(0.157, 0.143, 0.219, 8, night, -1.207, 1.484, 0);
  b.pole(V(-1.207, 1.43, 0), V(-0.734, 1.412, 0), 0.083, 8, bronze);
  b.cyl(0.08, 0.094, 0.251, 8, gilt, -0.734, 1.174, 0);
  b.pole(V(-1.213, 1.677, 0), V(-1.601, 0.983, 0), 0.038, 6, night);
  b.pole(V(-1.601, 0.983, 0), V(-1.615, 0.673, 0), 0.061, 6, redwood);
  b.pop();
}

/** Swing when a rider bursts through the open hurdle. Leave it alone
 * while they linger or fight by the gate. */
export function pastureBell(z: Zone) {
  const k = z.put('skyfold', 0.661, 9.869, 0.281, 1.81),
    b = k.b;
  for (const s of SIDES) {
    const x = 0.916 * s;
    b.box(0.186, 4.312, 0.223, oak, x, 1.017, 0);
    b.cyl(0.139, 0.291, 1.219, 6, white, x, -0.744, 0);
    b.beam(V(x, 2.217, 0), V(x * 0.346, 3.002, 0), 0.139, redwood);
    b.box(0.235, 0.193, 0.262, iron, x, 2.919, 0);
    k.solid(x, 1.026, 0, 0.118, 2.101, 0.119);
    for (let i = 0; i < 3; i++) b.ring(0.149, 0.022, 4, 8, hemp, x, 2.681 + 0.036 * i, 0);
    b.push().translate(x, 3.27, 0).rotateY(0.81);
    b.cone(0.219, 0.368, 4, gilt);
    b.pop();
  }
  b.box(2.438, 0.231, 0.221, redwood, 0, 3.163, 0);
  b.pole(V(-0.281, 2.897, 0), V(0.29, 2.897, 0), 0.096, 8, bronze);
  b.box(0.497, 0.169, 0.223, iron, 0, 3.001, 0);
  laundry(
    b,
    V(-0.918, 2.621, 0),
    V(-0.691, 2.611, 0),
    V(-0.582, 1.687, -0.04),
    V(-0.863, 1.559, 0.19),
    0x129489,
    0.008,
    0.371,
  );
  const tongue = z.piece(({ b }) => {
    b.pole(V(0, 0, 0), V(0, -0.307, 0), 0.046, 6, iron);
    bell(b, 0, -1.173, 0, 1.227);
    b.ring(0.497, 0.027, 5, 13, bronze, 0, -0.844, 0);
    b.torus(0.109, 0.033, 6, 10, gilt, 0, -1.39, 0);
    b.pole(V(0, -1.541, 0), V(0.17, -2.076, 0), 0.019, 5, hemp);
  });
  tongue.name = 'Skyfold • herd bell';
  tongue.position.copy(k.world(0, 2.908, 0));
  tongue.rotation.y = 0.281;
  const gate = z.pt('skyfold', 5.801, 6.83, 0.861);
  let armed = true,
    time = 3;
  z.ticks.push((dt, { player }) => {
    const d = player.pos.distanceToSquared(gate);
    if (armed && player.alive && d < 3.692 ** 2 && player.vel.lengthSq() > 12) {
      armed = false;
      time = 0;
      audio.play('ferry_bell', { pos: tongue.position, pitch: 1.419, volume: 0.54 });
    } else if (d > 15 ** 2) armed = true;
    if (time >= 3) return;
    tongue.rotation.z = clapperAngle((time += dt));
  });
}
