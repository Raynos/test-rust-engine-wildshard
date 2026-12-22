/** Weathered limestone ribs at the top of the Reach. A seam can
 * project out as a shelf or tear away in narrow, pale tongues.
 * Hand the exterior of a new overhang to the controller as well. */
import { tint } from '../../entities/bestiary/form.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import type { Rng } from '../../util/rng.ts';
import type { Vector3 } from 'three';
import { V, TAU } from '../kitewick/craft.ts';
import { detail } from '../artDistance.ts';

export type Course = [east: number, y: number, south: number, width: number, depth?: number];
export interface Chalk {
  shade: number;
  colour: number;
  light: number;
  white: number;
}
export const shell: Chalk = { shade: 0x544c61, colour: 0x9c7f72, light: 0xe5c39b, white: 0xffebc4 };
export const basalt: Chalk = { shade: 0x393044, colour: 0x68586b, light: 0xbe9191, white: 0xf2cfa0 };
export const salt: Chalk = { shade: 0x634e54, colour: 0xb68763, light: 0xf2c184, white: 0xffefcb };
type P = Vector3;
type Faces = P[][];
const mix = (a: P, b: P, t: number) => a.clone().lerp(b, t);
const paint = (color: number, ao = 1): Paint => ({ color, ao, kind: KIND.rock });

export function rib(b: MeshBuilder, r: Rng, courses: Course[], tone: Chalk, n = 9, solid?: MeshBuilder): Faces {
  const shell: Faces = [];
  const angle = r.range(0, TAU);
  const dip = r.range(-0.091, 0.11);
  const skew = r.range(-0.17, 0.21);
  const rough = Array.from({ length: n }, (_, i) => {
    const a = angle + ((i + r.range(-0.183, 0.208)) * TAU) / n;
    const rad = r.range(0.801, 1.161);
    return [Math.cos(a) * rad, Math.sin(a) * rad, r.range(0.867, 1.071)];
  });
  const top = courses.length - 1;
  for (let i = 0; i <= top; i++) {
    const [x, y, z, w, d = w] = courses[i];
    const row = rough.map(([a, c]) => {
      const f = r.range(0.93, 1.119);
      return V(x + w * a * f, y + w * a * dip + d * c * skew + w * r.range(-0.048, 0.063), z + d * c * f);
    });
    shell.push(row);
    if (!i) continue;
    const tail = shell[i - 1];
    const change = w - courses[i - 1][3];
    const height = y - courses[i - 1][1];
    const back = change > height * 0.48;
    const lit = change < -height * 0.51;
    const stone = back ? tone.shade : lit ? tone.white : tint(tone.colour, tone.light, (i + 0.1) / courses.length);
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      const p = paint(stone, (back ? 0.648 : lit ? 0.936 : 0.86) * rough[j][2]);
      b.quad(tail[j], row[j], row[k], tail[k], p);
      solid?.quad(tail[j], row[j], row[k], tail[k], p);
    }
  }
  for (let j = 1; j < n - 1; j++) {
    for (const target of solid ? [b, solid] : [b]) {
      target.tri(shell[0][0], shell[0][j], shell[0][j + 1], paint(tone.shade, 0.59));
      target.tri(shell[top][0], shell[top][j + 1], shell[top][j], paint(tone.white, 0.95));
    }
  }
  return shell;
}

/** A break follows the two chords of the wall, tapering back to that
 * surface on both sides. Do not extrapolate past a sharp exterior corner. */
export function fault(b: MeshBuilder, r: Rng, faces: Faces, level: number, tone: Chalk, width: number, broken = 0.24) {
  const n = faces[0].length;
  const row = faces[level];
  const prev = faces[level - 1];
  const end = detail(b, 'throughMid');
  for (let j = 0; j < n; j++) {
    if (r.chance(broken)) continue;
    const k = (j + 1) % n;
    const axis = V(0, 0, 0).subVectors(row[k], row[j]);
    if (axis.length() < 0.267) continue;
    const to = V(axis.z, 0, -axis.x).normalize();
    const lo = r.range(0.042, 0.237);
    const hi = r.range(0.79, 0.997);
    const a = mix(row[j], row[k], lo),
      c = mix(row[j], row[k], hi);
    const height = r.range(0.11, 0.33);
    const l = mix(a, mix(prev[j], prev[k], lo), height);
    const m = mix(c, mix(prev[j], prev[k], hi), height);
    const out = width * r.range(0.47, 1.26);
    const u = a.clone().addScaledVector(to, out),
      v = c.clone().addScaledVector(to, out * 0.92);
    const w = l.clone().addScaledVector(to, out * 0.749),
      x = m.clone().addScaledVector(to, out * 0.798);
    u.y += 0.04 * width;
    v.y -= 0.07 * width;
    b.quad(a, u, w, l, paint(tone.colour, 0.87));
    b.quad(x, v, c, m, paint(tone.light));
    b.quad(u, v, x, w, paint(j % 4 ? tone.light : tone.white));
    b.quad(c, v, u, a, paint(tone.white));
    b.quad(l, w, x, m, paint(tone.shade, 0.72));
  }
  end();
}

/** A fractured buttress of nested blocks instead of a smooth taper. */
export function splinter(b: MeshBuilder, r: Rng, foot: P, head: P, w: number, tone: Chalk, n = 6) {
  const p = mix(foot, head, r.range(0.17, 0.396));
  const m = mix(foot, head, r.range(0.643, 0.79));
  const q = mix(m, head, 0.77);
  return rib(
    b,
    r,
    [
      [foot.x, foot.y, foot.z, w * 0.731, w * 0.632],
      [p.x, p.y, p.z, w, w * 0.764],
      [m.x + 0.123 * w, m.y, m.z, w * 0.826, w * 0.58],
      [q.x, q.y, q.z, w * 0.673, w * 0.53],
      [head.x, head.y, head.z, w * 0.19, w * 0.286],
    ],
    tone,
    n,
  );
}

/** Slivers still attached at the bedding plane. Tufts of softer
 * calcite sit in a depression or run down a sheltered pillar face.
 * Keep each buttress rooted in its own bit of cliff. */
export function flutes(b: MeshBuilder, r: Rng, wall: Faces, w: number, n: number, c: Chalk, from = 1) {
  const end = detail(b, 'throughMid');
  const m = wall[0].length;
  for (let j = 0; j < n; j++) {
    const side = r.int(0, m - 1),
      f = r.range(0.094, 0.837);
    const next = (side + 1) % m;
    const i = r.int(from, wall.length - 3),
      k = Math.min(i + r.int(1, 4), wall.length - 1);
    const lower = mix(wall[i][side], wall[i][next], f),
      upper = mix(wall[k][side], wall[k][next], f);
    if (upper.y - lower.y < w * 0.7) continue;
    const axis = V(0, 0, 0).subVectors(wall[k][next], wall[k][side]);
    axis.y = 0;
    axis.normalize();
    const offset = V(axis.z, 0, -axis.x);
    lower.addScaledVector(offset, -w * 0.46);
    upper.addScaledVector(offset, -w * 0.26);
    const bend = mix(lower, upper, r.range(0.4, 0.74));
    const width = r.range(0.51, 1.22) * w;
    bend.addScaledVector(offset, width * r.range(0.55, 1.17));
    const a = mix(lower, bend, 0.33);
    const e = mix(bend, upper, 0.719);
    const hue = j % 3 === 1 ? c : basalt;
    rib(
      b,
      r,
      [
        [lower.x, lower.y, lower.z, width * 0.294],
        [a.x, a.y, a.z, width * 0.844, width * 0.731],
        [bend.x, bend.y, bend.z, width, width * 0.688],
        [e.x, e.y, e.z, width * 0.716, width * 0.677],
        [upper.x, upper.y, upper.z, width * 0.124],
      ],
      hue,
      6,
    );
    if (j % 3 !== 0) continue;
    const p = mix(a, bend, 0.72).addScaledVector(axis, 0.62 * width);
    const q = mix(bend, e, 0.46).addScaledVector(axis, 0.71 * width);
    splinter(b, r, p, q, width * 0.54, c, 5);
  }
  end();
}
