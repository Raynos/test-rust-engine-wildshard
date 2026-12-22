/** The tooth marks along the fault are shared by cup and cap. Preserve
 * the whole shell profile when closed, even through the tiny notches. */
import { nacre, tint } from '../../entities/bestiary/form.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { vertex } from '../growth.ts';
import { TAU, V } from '../kitewick/craft.ts';

const { sin, cos } = Math;
const bands = 11,
  sides = 32,
  w = 0.534,
  h = 0.761;
const split = (i: number) =>
  -0.193 + 0.052 * sin((i * TAU * 5) / sides) + (i % 2 === 0 ? -0.123 : 0.104) + 0.043 * cos((i * TAU * 7) / sides);

function at(i: number, f: number, skin: number) {
  const r = Math.sqrt(Math.max(0, 1 - f * f)) * (1 - 0.157 * f) * (w - skin);
  const a = (TAU * i) / sides;
  return V(r * cos(a), f * (h - skin), r * sin(a));
}

export function half(b: MeshBuilder, cap: boolean) {
  const lift = (i: number, t: number) => split(i) + (cap ? 1 - split(i) : -1 - split(i)) * t;
  const normal = V(0, 0, 0);
  for (const inside of [false, true]) {
    let start = b.vertexCount;
    for (let j = 0; j <= bands; j++) {
      const t = j / bands;
      for (let i = 0; i < sides; i++) {
        const f = lift(i, sin(t * Math.PI * 0.5));
        const a = (TAU * i) / sides;
        const p = at(i, f, inside ? 0.027 : 0);
        const ring = Math.sqrt(Math.max(0, 1 - f * f));
        normal
          .set(ring * cos(a), 0.707 * f + 0.081 * ring, ring * sin(a))
          .normalize()
          .multiplyScalar(inside ? -1 : 1);
        const cloud =
          0.47 * sin(7 * a + 11 * f) +
          0.33 * sin(13 * a - 8 * f) +
          0.26 * cos(4 * a + 12 * f) +
          0.19 * sin(i * 1.7 + 14 * j);
        const spot = cloud > 0.619 && f < 0.54;
        const hue = inside
          ? tint(0xcb886e, 0xffefc5, 0.981 - t * 0.694)
          : spot
            ? 0x314b70
            : tint(0x3a5266, 0x8cf5e9, 0.5 + 0.5 * f);
        const glow = inside ? 0.044 : spot ? 0.05 : 0.25 + 0.16 * f;
        vertex(b, p, normal, hue, inside ? 0.832 - 0.251 * t : 0.741 + 0.239 * f, KIND.glow, 1, 0, glow, 0.231, nacre);
        if (!j) continue;
        const u = start + i,
          v = start + ((i + 1) % sides);
        if (cap === inside) {
          b.rawTri(u, v, u + sides);
          if (j !== bands) b.rawTri(v, v + sides, u + sides);
        } else {
          b.rawTri(u, u + sides, v);
          if (j !== bands) b.rawTri(v, u + sides, v + sides);
        }
      }
      if (j) start += sides;
    }
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    b.quad(
      at(i, split(i), 0),
      at(j, split(j), 0),
      at(j, split(j), 0.027),
      at(i, split(i), 0.027),
      { color: 0xffefca },
      true,
    );
  }
}

export function lining(b: MeshBuilder) {
  const r = new Rng(277198);
  b.blob(0.845, 0.231, 0.812, 2, { color: [0x664251, 0xe9c091] }, 0, -0.634, 0);
  const close = detail(b, 'near');
  // The cradle is lined with pale down. A longer twist of grass runs
  // round the other two shells and catches the broken cap.
  for (let j = 0; j < 4; j++) {
    const a0 = j * 1.642;
    const at = (u: number) => V(1.283 * cos(u) - 0.132, -0.564 + sin(2.14 * u) * 0.064, 1.174 * sin(u) - 0.881);
    for (let i = 0; i < 10; i++) {
      const a = a0 + i * 0.161;
      const p = at(a),
        q = at(a + 0.177);
      b.pole(p, q, 0.103, 5, { color: j === 0 ? 0xe4c698 : 0xbd7d46 }, 0.086);
      const toward = V(-0.044, -0.514, -0.852);
      for (let t = 0; t < 6; t++) {
        const root = p.clone().lerp(q, r.next()).lerp(toward, r.range(-0.217, 0.782));
        root.y -= 0.112;
        const reach = r.range(0.257, 0.527);
        const tip = root.clone().add(V(-sin(a) * reach, r.range(0.077, 0.192), cos(a) * reach));
        const bend = root.clone().lerp(tip, 0.413);
        bend.y += r.range(0.036, 0.172);
        const hue = r.pick([0xeecc85, 0xfdbd63, 0x9f6345, 0xffe3bf]);
        b.pole(root, bend, 0.023, 4, { color: hue }, 0.027);
        b.pole(bend, tip, 0.027, 4, { color: hue }, 0.003);
        if (t !== 2) continue;
        const wing = V(cos(a) * 0.061, 0.017, sin(a) * 0.061);
        const vane = bend.clone().add(wing),
          bloom = bend.clone().sub(wing);
        b.tri(root, vane, tip, { color: 0xffedbd }, true);
        b.tri(root, tip, bloom, { color: 0xe4bb8c }, true);
      }
    }
  }
  for (let i = 0; i < 116; i++) {
    const a = TAU * r.next(),
      angle = a + r.range(0.128, 0.603);
    const x = r.range(0.415, 0.782),
      tip = x + r.range(-0.164, 0.102);
    const p = V(x * cos(a), r.range(-0.682, -0.487), x * sin(a));
    const q = V(tip * cos(angle), r.range(-0.499, -0.306), tip * sin(angle));
    const middle = p.clone().lerp(q, 0.581);
    middle.y += r.range(0.048, 0.134);
    const dye = r.pick([0xffe4b4, 0xf6c786, 0xad6e51, 0xd99757, 0x865346]);
    b.pole(p, middle, 0.015, 4, { color: dye }, 0.024);
    b.pole(middle, q, 0.024, 4, { color: dye }, 0.003);
  }
  close();
}
