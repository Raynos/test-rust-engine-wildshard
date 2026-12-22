import type { Group } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { P, PI, SIDES, TAU, V, brass, panel } from '../kitewick/craft.ts';

const enamel: Paint = { color: [0x2f2541, 0x526284], kind: KIND.metal };
const brassLight: Paint = { color: [0xdd7939, 0xffee9e], kind: KIND.metal };
const outline: Paint = { color: [0x4d2d38, 0xbf6048], kind: KIND.metal };
const depths = 0x8af4ff;

function crown(b: MeshBuilder, glow: Paint, gale: boolean): void {
  b.lathe([[0.037, 0.449], [0.482, 0.256], [0.556, 0.284], [0.499, 0.341], [0.263, 0.417], [0.118, 0.538], [0.014, 0.541]], 15, enamel);
  b.ring(0.517, 0.031, 4, 15, brassLight, 0, 0.292, 0);
  b.cyl(0.106, 0.139, 0.062, 10, brass, 0, 0.498, 0);
  b.torus(0.136, 0.027, 5, 13, brassLight, 0, 0.689, 0);
  b.blob(0.062, 0.068, 0.061, 1, glow, 0, 0.702, 0);
  const close = detail(b, 'near');
  for (let i = 0; i < 10; i++) {
    b.push().rotateY(i * PI / 5);
    b.beam(V(0, 0.522, 0.106), V(0, 0.413, 0.302), 0.033, brass);
    b.beam(V(0, 0.413, 0.302), V(0, 0.309, 0.54), 0.034, brassLight);
    b.push().translate(0, 0.391, 0.421).rotateY(-PI / 10);
    const a = V(-0.096, -0.042, 0.047), c = V(0, -0.094, 0.117);
    const d = V(0.077, -0.042, 0.047), tip = V(gale ? 0.211 : 0, gale ? 0.243 : 0.111, 0.213);
    b.tri(a, c, tip, brass, true);
    b.tri(c, d, tip, brassLight, true);
    b.tri(a, d, tip, outline, true);
    b.tri(V(-0.038, -0.018, 0.157), V(0.036, -0.018, 0.157),
      V(gale ? 0.153 : 0, gale ? 0.164 : 0.091, 0.209), glow, true);
    b.pop().pop();
  }
  close();
}

function pipes(b: MeshBuilder, glow: Paint): void {
  for (let i = 0; i < 5; i++) {
    const height = [0.753, 0.621, 0.909, 0.683, 0.837][i];
    b.push().rotateY(i * TAU / 5).translate(0, 0.135, 0.346);
    b.cyl(0.017, 0.016, 0.253, 6, outline, 0, -0.013, 0);
    b.cyl(0.055, 0.058, height, 8, brassLight, 0, -height, 0);
    b.cyl(0.082, 0.073, 0.078, 8, enamel, 0, -0.092, 0);
    b.cyl(0.078, 0.073, 0.061, 8, glow, 0, -0.157, 0);
    const close = detail(b, 'near');
    b.cyl(0.076, 0.087, 0.086, 8, brassLight, 0, -height - 0.101, 0, true);
    b.cyl(0.061, 0.072, 0.046, 8, enamel, 0, -height - 0.035, 0);
    b.cyl(0.065, 0.068, 0.032, 7, glow, 0, -height + 0.031, 0);
    b.cyl(0.086, 0.085, 0.027, 8, brass, 0, -0.033, 0);
    for (const s of SIDES) b.box(0.021, height - 0.298, 0.016, enamel, 0, -(height + 0.073) / 2, s * 0.052);
    close();
    b.pop();
  }
}

/** Both instruments turn on their quest anchor. Light is confined to
 * the thin rings and heart so the five brass pipes remain legible. */
export function chime(k: Kit, color: number): void {
  const b = k.b;
  const gale = color !== depths;
  const glow: Paint = { color, kind: KIND.glow, emissive: 1.187 };
  crown(b, glow, gale);
  pipes(b, glow);
  b.cyl(0.023, 0.024, 0.478, 6, outline, 0, -0.068, 0);
  b.lathe([[0, -0.497], [0.163, -0.281], [0.188, -0.166], [0, 0.088]], 7, glow);
  b.ring(0.179, 0.019, 4, 7, brass, 0, -0.223, 0);
  const strip = k.cloth;
  for (let i = 0; i < 7; i++) {
    const at = (v: number, s: number) => V(0.096 * Math.sin(PI * v) + s * 0.079, -0.479 - 0.443 * v, 0.233 * v);
    const a = i / 7, d = (i + 1) / 7;
    panel(strip, at(a, -1), at(d, -1), at(d, 1), at(a, 1), i === 1 || i === 5
      ? P.gold : gale ? P.red : 0x25837d, 0.073 * a, 0.073 * d, 0.262);
  }
}

export function chimeNode(z: Zone, color: number): Group {
  const g = z.piece(k => chime(k, color), false);
  g.name = color === depths ? 'Chime of Depths' : 'Chime of Gales';
  return g;
}
