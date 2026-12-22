import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { pixelText } from './props.ts';

/** One face of the shared passage connecting the receiving hall and regulator
 * room. The origin is the face of the masonry and +Z faces into the room. */
const COURSES = [0xc5bca9, 0xb0a795, 0xbcb3a0, 0xa7a08f, 0xb3ae9f];
const BASALT = 0x716e65, BRONZE = 0x9c8053, IRON = 0x3d3a33;
const N = { col: 'none' } as const;

export function vaultApproachPortal(g: Geo, reveal: number, label: string, w = 5, h = 5) {
  const a = w / 2, spring = h - 1.0, rise = h - spring;
  const R = (a * a + rise * rise) / (2 * rise), cy = h - R, t0 = Math.atan2(spring - cy, a), ring = 0.72, proud = 0.5;
  const on = (ang: number, r: number): [number, number] => [Math.cos(ang) * r, cy + Math.sin(ang) * r];

  // jambs: a basalt plinth, six courses alternately long and short, and the impost the arch springs from
  for (const s of [-1, 1]) {
    const x = s * (a + 0.5);
    g.box(1.24, 0.56, proud + 0.2, { at: [s * (a + .62), 0.28, proud / 2 + 0.06], color: BASALT, layer: T.FREESTONE, bevel: 0.04, ...N });
    const n = 6, ch = (spring - 0.56 - 0.3) / n;
    for (let i = 0; i < n; i++) g.box(i % 2 ? 0.92 : 1.06, ch - 0.025, proud - (i % 2 ? 0.04 : 0), { at: [x + s * (i % 2 ? -0.04 : 0.03), 0.56 + ch * (i + 0.5), proud / 2], color: COURSES[(i + (s > 0 ? 2 : 0)) % 5], layer: T.BRICK, uvScale: 0.41, bevel: 0.03, ...N });
    g.box(1.2, 0.3, proud + 0.16, { at: [s * (a + .60), spring - 0.15, proud / 2 + 0.04], color: 0xc3bba7, layer: T.FREESTONE, bevel: 0.05, ...N });
    g.colBox(1.0, spring, proud, { at: [x, spring / 2, proud / 2] });
    // the spandrel: stone filling the corner of the old square head down to the arch, the reveal runs back to the passage centreline
    const pts: Array<[number, number]> = [[s * a, h + 0.02], [s * a, spring]];
    for (let k = 1; k <= 6; k++) { const ang = s > 0 ? t0 + (Math.PI / 2 - t0) * k / 6 : Math.PI - t0 - (Math.PI / 2 - t0) * k / 6; pts.push(on(ang, R)); }
    g.extrude(s > 0 ? pts : pts.slice().reverse(), reveal, { at: [0, 0, -reveal / 2], color: COURSES[3], layer: T.BRICK, uvScale: 0.41, ...N });
  }
  // the arch: eleven voussoirs standing proud of the wall, the keystone deeper and taller
  const count = 11;
  for (let i = 0; i < count; i++) {
    const u0 = t0 + (Math.PI - 2 * t0) * (i + 0.02) / count, u1 = t0 + (Math.PI - 2 * t0) * (i + 0.98) / count, key = i === (count - 1) / 2;
    const out = R + ring * (key ? 1.22 : 1);
    g.extrude([on(u0, R), on(u0, out), on(u1, out), on(u1, R)], proud + (key ? 0.14 : 0), { at: [0, 0, proud / 2], color: COURSES[i % 5], layer: T.FREESTONE, uvScale: 0.55, ...N });
  }
  // a drip mould over the arch, and the bronze name board on two iron cramps above the keystone
  const top = h + ring * 1.22;
  g.box(w + 2.5, 0.16, proud + 0.14, { at: [0, top + 0.1, proud / 2 + 0.03], color: 0xc3bba7, layer: T.FREESTONE, bevel: 0.04, ...N });
  g.box(4.3, 0.52, 0.07, { at: [0, top + 0.56, 0.1], color: 0x4a4334, layer: T.METAL, uvScale: 0.5, bevel: 0.015, ...N });
  g.box(4.42, 0.64, 0.04, { at: [0, top + 0.56, 0.07], color: BRONZE, layer: T.METAL, bevel: 0.015, ...N });
  for (const s of [-1, 1]) for (const y of [-0.17, 0.17]) g.cyl(0.035, 0.035, 0.04, 6, { at: [s * 2.02, top + 0.56 + y, 0.15], rot: [Math.PI / 2, 0, 0], color: IRON, layer: T.METAL, ...N });
  g.push().translate(0, top + 0.47, 0.145); pixelText(g, label, 0.058, { color: 0xe0cba3, emit: 0.18 }); g.pop();
  // the sill: a bronze plate let into the flags across the opening, studded with iron
  g.box(w - 0.06, 0.05, 0.62, { at: [0, 0.03, -0.2], color: BRONZE, layer: T.METAL, bevel: 0.012, ...N });
  for (let i = 0; i < 11; i++) g.cyl(0.05, 0.05, 0.03, 6, { at: [-a + 0.28 + i * (w - 0.56) / 10, 0.066, -0.2], color: IRON, layer: T.METAL, ...N });
}
