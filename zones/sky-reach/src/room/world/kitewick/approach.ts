import type { Vector3 } from 'three';
import { SPRIG } from '../../render/leafAtlas.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { tuft } from '../crownGrowth.ts';
import { blade, stem } from '../growth.ts';
import { hearth } from '../hearth.ts';
import type { Kit } from '../kit.ts';
import { contact } from '../trails/contact.ts';
import { flagstone } from '../trails/stones.ts';
import type { Zone } from '../zone.ts';
import { P, PI, TAU, V, brass, hemp, panel } from './craft.ts';

const foliage = { lo: 0x315039, hi: 0x95b945 };
const tile: Paint = { color: [0x264e55, 0x4d9d8d], kind: KIND.metal };
const wax: Paint = { color: [0xcd744e, 0xffd690] };
const basalt: Paint = { color: [0x79545d, 0xd79d77], kind: KIND.rock };
const angle = (a: number, d: number, y: number) => V(d * Math.cos(a), y, d * Math.sin(a));

/** Loose raised curbs keep the shelter garden clear of the cart wheels.
 * Every piece in the opening foreground contacts a real terrain triangle.
 * The centre of each worn track is left bare. */
export function dressApproach(z: Zone) {
  const isle = z.isl('westgate'),
    d = isle.def,
    ground = contact(isle);
  const k = z.kit('westgate').at(d.x, 0, d.z);
  const b = k.b,
    r = new Rng(7932);
  const point = (x: number, s: number, lift = 0) => V(d.x + x, (ground(x, s) ?? d.y) + lift, d.z + s);
  const close = detail(b, 'near');
  for (const [x, yaw, z, dist] of [
    [-15.72, 0.042, -1.859, 4.54],
    [-15.81, -0.066, 1.922, 3.918],
    [-7.18, -0.124, 2.416, 2.771],
    [1.43, -0.072, -1.412, 4.138],
  ]) {
    let a = 0.1,
      j = 0;
    while (a < dist) {
      const size = Math.min(r.range(0.312, 0.646), dist - a);
      flagstone(
        b,
        ground,
        r,
        x + a + size / 2,
        z + a * -yaw + r.gauss() * 0.067,
        yaw + r.gauss() * 0.121,
        size,
        0.273 + r.next() * 0.163,
        j++ % 6 === 1,
      );
      a += size + 0.021;
    }
  }
  for (const t of [-0.43, 0, 0.43]) {
    for (let s = -2.618; s < 2.41; s += 0.349) {
      const rut = Math.abs(Math.abs(s + 0.134) - 0.868);
      if (rut < 0.311 || r.chance(0.16)) continue;
      const wiggle = r.gauss() * 0.067;
      flagstone(b, ground, r, -10.16 + s * 0.061 + t + wiggle, s + wiggle, 0.03 + wiggle, 0.419, 0.326, t === 0);
    }
  }
  // Broken bedding stones, low daisies and loose grasses under the lamps.
  const strip = (x: number, s: number, yaw: number, n: number, width: number) => {
    for (let j = 0; j < n; j++) {
      const step = (j - (n - 1) / 2) * width;
      const px = x + Math.cos(yaw) * step + r.gauss() * 0.245;
      const pz = s + Math.sin(yaw) * step + r.gauss() * 0.228;
      const g = point(px, pz, -0.024);
      if (j % 3 === 0) b.blob(0.222, 0.164, 0.275, 0, basalt, px, g.y, pz);
      if (j % 2 === 0) tuft(b, r, g, 0.309, foliage, 7, 0.854, 0.21, SPRIG.ivy);
      for (let i = 0; i < 7; i++) {
        const root = g.clone().add(angle(i * 2.401, 0.103, 0.003));
        const tip = g.clone().add(angle(i * 2.401, 0.178 + r.next() * 0.193, r.range(0.132, 0.481)));
        blade(b, root, tip, r.range(0.046, 0.114), -1.16, r.pick([0x6b9632, 0x708724, 0xc1b72f, 0x458347]), 0.117);
      }
      if (j % 3 !== 2) {
        const head = g.clone().add(angle(j, 0.113, r.range(0.318, 0.521)));
        daisy(b, r, g, head, d.x, d.z, 0.097, r.pick([0xffd689, 0xf8a732, 0xffefd0]));
      }
    }
  };
  for (const sign of [-1, 1]) {
    strip(-13.844, sign * 4.937, 0.511 * sign, 6, 0.386);
    strip(-13.516, sign * 2.311, -0.031 * sign, 11, 0.321);
  }
  strip(-9.481, -5.692, -0.48, 8, 0.367);
  strip(-4.181, -5.93, 0.067, 7, 0.296);
  strip(2.94, -6.322, 1.379, 7, 0.24);
  strip(3.962, -3.254, 0.231, 7, 0.266);
  for (const a of [-2.721, -2.264, -1.218, 0.906, 1.81]) {
    strip(-8.5 + Math.cos(a) * 2.774, 5.5 + Math.sin(a) * 2.774, a + PI / 2, 5, 0.24);
  }
  // Blossoms fall downwind in little eddies. Chaff catches at each hub.
  for (let i = 0; i < 287; i++) {
    const chaff = i > 204;
    const x = chaff ? 1.21 + r.gauss() * 2.19 : -1.31 + r.gauss() * 4.87;
    const s = chaff ? -6.13 + r.gauss() * 2.61 : -5.12 + r.gauss() * 6.44 + 0.216 * x;
    const y = (ground(x, s) ?? d.y) + r.range(0.014, 0.026);
    const length = r.range(0.049, 0.119);
    b.push()
      .translate(x, y, s)
      .rotateY(r.next() * TAU);
    const colour = chaff ? r.pick([0xede09e, 0xcc822d]) : r.pick([0xf6caab, 0xf29f97, 0xe77c82]);
    b.quad(V(-length / 2, 0.01, 0), V(-0.011, 0, chaff ? 0.005 : 0.042), V(length / 2, 0.003, 0.021), V(0, 0.001, -0.021), {
      color: colour,
      kind: KIND.foliage,
    });
    b.pop();
  }
  close();
  offertory(z.put('westgate', -8.5, 5.5));
  blanket(z.put('westgate', 1.5, -6.5, -0.29));
}

function daisy(b: MeshBuilder, r: Rng, root: Vector3, head: Vector3, x: number, z: number, size: number, color: number) {
  const t = r.range(0, TAU);
  stem(b, [root, head], { r: 0.013, end: 0.007, sides: 3, colour: 0x639331, flex: 0.099 });
  for (let i = 0; i < 6; i++) {
    const a = t + (i * TAU) / 6;
    const tip = head.clone().add(angle(a, size, 0.013 - 0.057 * Math.cos(a)));
    blade(b, head, tip, size * 0.757, 0.307 * Math.sin(a), color, 0.113, 1.07);
  }
  b.blob(
    0.039,
    0.031,
    0.04,
    0,
    { color: 0xd37528, kind: KIND.foliage, sway: 0.109 },
    head.x - x,
    head.y + 0.017,
    head.z - z,
  );
}

function offertory(k: Kit) {
  const b = k.b;
  const close = detail(b, 'near');
  // At the edges of the two outer steps, looking back to the road.
  for (const [x, z, n] of [
    [-2.038, 0.422, 4],
    [-1.914, -0.843, 2],
    [0.315, -2.031, 3],
  ]) {
    b.push().translate(x, 0.206, z);
    b.lathe(
      [
        [0.089, -0.009],
        [0.219, 0.009],
        [0.177, 0.091],
        [0.366, 0.136],
        [0.374, 0.202],
        [0.322, 0.196],
        [0.268, 0.149],
        [0.003, 0.149],
      ],
      11,
      tile,
    );
    b.ring(0.359, 0.023, 3, 11, brass, 0, 0.191, 0);
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n;
      const u = 0.177 * Math.cos(a),
        v = 0.177 * Math.sin(a);
      const h = [0.269, 0.172, 0.21, 0.141][i];
      b.cyl(0.049, 0.061, h, 8, wax, u, 0.154, v);
      b.cyl(0.012, 0.009, 0.068, 4, { color: 0x42192c }, u, h + 0.13, v);
      b.blob(0.018, 0.046, 0.023, 0, wax, u + 0.039, h + 0.114, v);
      hearth(k, x + u, 0.363 + h, z + v, 0.036, 0.124);
    }
    b.pop();
    k.light(x, 0.572, z, 0.481, 0xffbd60);
  }
  close();
}

function blanket(k: Kit) {
  const c = k.cloth;
  const end = detail(c, 'near');
  const edge = (f: number, t: number) => {
    const p = Math.min(1, t),
      flap = Math.max(0, t - 1);
    const pleat = Math.sin(f * TAU * 3);
    return V(
      -0.838 * p - 0.031 * flap + 0.019 * flap * pleat,
      1.785 - 0.316 * p + 0.046 * p * p - 0.481 * flap - 0.022 * pleat - 0.061 * Math.sin(PI * f) * flap,
      (f - 0.5) * 1.04 + 0.067 * flap,
    );
  };
  const coords = [0, 0.25, 0.443, 0.731, 0.826, 0.895, 0.938, 1, 1.319, 1.674, 1.732, 1.769, 1.892, 2];
  const stripes = [P.brick, P.red, P.brick, P.plum, P.sail, P.plum, P.brick, P.red, P.red, P.brick, P.gold, P.plum, P.sail];
  for (let j = 1; j < coords.length; j++) {
    const a = coords[j - 1],
      d = coords[j];
    for (let i = 0; i < 12; i++) {
      const p = i / 12,
        q = (i + 1) / 12;
      panel(
        c,
        edge(p, a),
        edge(p, d),
        edge(q, d),
        edge(q, a),
        stripes[j - 1],
        Math.max(0, a - 1) * 0.131,
        Math.max(0, d - 1) * 0.131,
      );
    }
  }
  end();
  const trim = detail(k.b, 'near');
  for (let i = 0; i < 4; i++) {
    const z = (i - 1.5) * 0.217;
    k.b.beam(V(-0.11, 1.778, z), V(0.126, 1.737, z), 0.026, hemp);
  }
  trim();
}
