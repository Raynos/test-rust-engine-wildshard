import { TAU } from '../../core/util.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';

type V3 = [number, number, number];
const OAK = 0xa07a48, OAK_D = 0x7d5f38, IRON = 0x3a3f45, STEEL = 0x8d9499, BRASS = 0xc19a4c, BRASS_D = 0x8a6a2e, LINE = 0xe6dfcc, STONE = 0x8d8676;
const N = { col: 'none' } as const;
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * The Plumb Heights survey rig: a portable timber tripod standing over a seated brass dial, a brass
 * plumb weight on its line from the head. h is the height of the head and bob the weight's radius.
 *
 * Each leg is a split pair of oak rails hinged on the iron head, with a single lower rail sliding
 * between them, pinned by two through bolts with brass wing nuts, and shod with an iron point on a
 * timber sole. Chains between the legs stop them spreading. gy(lx, lz) is the ground height at a
 * local offset, relative to the origin, so each foot stands on its own ground.
 */
export function plumbRig(g: Geo, h = 6, bob = 0.5, gy: (lx: number, lz: number) => number = () => 0) {
  const R = h * 0.36, HEAD = 0.26;
  const chain: V3[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.4, ca = Math.cos(a), sa = Math.sin(a);
    const fy = gy(ca * R, sa * R);
    const top: V3 = [ca * HEAD, h - 0.05, sa * HEAD], foot: V3 = [ca * R, fy + 0.07, sa * R];
    const tan = (p: V3, d: number): V3 => [p[0] - sa * d, p[1], p[2] + ca * d];
    // upper rails: apart at the hinge, closing on the lower rail
    const mid = mix(top, foot, 0.56);
    for (const s of [-1, 1]) g.tube([tan(top, s * 0.17), tan(mid, s * 0.085)], 0.052, 4, { curve: false, div: 1, color: OAK, layer: T.TIMBER, uvScale: 0.7, ...N });
    // lower rail, lapped between them from 0.36 down to the shoe
    g.tube([mix(top, foot, 0.36), mix(top, foot, 0.965)], 0.062, 4, { curve: false, div: 1, color: OAK_D, layer: T.TIMBER, uvScale: 0.7, ...N });
    // two clamp bolts through the lap, a washer and a wing nut on each end
    for (const t of [0.4, 0.52]) {
      const p = mix(top, foot, t), w = 0.17 - (0.17 - 0.085) * (t / 0.56) + 0.07;
      g.tube([tan(p, -w), tan(p, w)], 0.016, 5, { curve: false, div: 1, color: STEEL, layer: T.METAL, ...N });
      for (const s of [-1, 1]) {
        g.sphere(0.034, 6, 4, { at: tan(p, s * (w - 0.012)), color: IRON, layer: T.METAL, ...N });
        g.box(0.02, 0.1, 0.03, { at: tan(p, s * (w + 0.012)), rot: [0, -a, 0.5 * s], color: BRASS, layer: T.BRASS, ...N });
      }
    }
    // hinge: a pin through both rails and the lug cast on the head
    g.tube([tan(top, -0.23), tan(top, 0.23)], 0.022, 5, { curve: false, div: 1, color: STEEL, layer: T.METAL, ...N });
    for (const s of [-1, 1]) g.sphere(0.038, 6, 4, { at: tan(top, s * 0.235), color: IRON, layer: T.METAL, ...N });
    g.box(0.2, 0.16, 0.2, { at: [ca * (HEAD - 0.04), h - 0.04, sa * (HEAD - 0.04)], rot: [0, -a, 0], color: IRON, layer: T.METAL, bevel: 0.02, ...N });
    // iron shoe and point, standing on a timber sole bedded in the ground
    g.tube([mix(top, foot, 0.9), foot], 0.082, 6, { curve: false, div: 1, color: IRON, layer: T.METAL, ...N });
    g.cone(0.075, 0.26, 6, { at: [foot[0] + ca * 0.03, fy + 0.0, foot[2] + sa * 0.03], rot: [Math.PI, 0, 0], color: STEEL, layer: T.METAL, ...N });
    g.box(0.62, 0.3, 0.42, { at: [foot[0], fy - 0.07, foot[2]], rot: [0, -a + 0.3, 0], color: OAK_D, layer: T.TIMBER, uvScale: 0.8, bevel: 0.015, ...N });
    chain.push(mix(top, foot, 0.7));
  }
  // spreader chains, sagging between the legs
  for (let i = 0; i < 3; i++) {
    const p = chain[i], q = chain[(i + 1) % 3], m = mix(p, q, 0.5);
    g.tube([p, [m[0] * 0.94, m[1] - 0.3, m[2] * 0.94], q], 0.017, 4, { div: 5, color: IRON, layer: T.METAL, ...N });
    g.torus(0.05, 0.014, 4, 8, { at: p, rot: [Math.PI / 2, 0, 0], color: IRON, layer: T.METAL, ...N });
  }
  // the head: a cast plate with a brass boss, and the hook the line is tied to
  g.cyl(0.25, 0.3, 0.14, 10, { at: [0, h, 0], color: IRON, layer: T.METAL, ...N });
  g.cyl(0.13, 0.16, 0.1, 8, { at: [0, h + 0.11, 0], color: BRASS, layer: T.BRASS, ...N });
  g.cyl(0.025, 0.025, 0.16, 6, { at: [0, h - 0.14, 0], color: STEEL, layer: T.METAL, ...N });
  g.torus(0.04, 0.012, 4, 8, { at: [0, h - 0.25, 0], color: STEEL, layer: T.METAL, ...N });

  // the plumb weight: a turned brass body with a waist ring, a cap with an eye, a steel point
  const tip = 1.6 - bob * 1.4, sh = tip + bob * 2.0, capY = sh + bob * 0.55;
  g.tube([[0, h - 0.27, 0], [0, capY + bob * 0.36, 0]], 0.014, 4, { curve: false, div: 1, color: LINE, ...N });
  g.torus(bob * 0.13, bob * 0.035, 4, 8, { at: [0, capY + bob * 0.3, 0], color: BRASS_D, layer: T.BRASS, ...N });
  g.cyl(bob * 0.2, bob * 0.5, bob * 0.5, 10, { at: [0, capY, 0], color: BRASS, layer: T.BRASS, ...N });
  g.cyl(bob * 0.56, bob * 0.56, bob * 0.1, 10, { at: [0, sh + bob * 0.26, 0], color: BRASS_D, layer: T.BRASS, ...N });
  g.cyl(bob * 0.5, bob * 0.44, bob * 0.5, 10, { at: [0, sh, 0], color: BRASS, layer: T.BRASS, ...N });
  g.cone(bob * 0.44, bob * 1.45, 10, { at: [0, sh - bob * 0.975, 0], rot: [Math.PI, 0, 0], color: BRASS, layer: T.BRASS, ...N });
  g.cone(bob * 0.11, bob * 0.36, 6, { at: [0, tip + bob * 0.12, 0], rot: [Math.PI, 0, 0], color: STEEL, layer: T.METAL, ...N });

  // the dial: a stone bed sunk into the ground, a brass plate let into it and engraved
  const lo = Math.min(0, ...[0, 1, 2, 3, 4, 5].map((k) => gy(Math.cos(k * TAU / 6) * 1.6, Math.sin(k * TAU / 6) * 1.6)));
  const TOPY = 0.14, PL = TOPY + 0.016;
  g.cyl(1.5, 1.62, TOPY - lo + 0.3, 16, { at: [0, (TOPY + lo - 0.3) / 2, 0], color: STONE, layer: T.FREESTONE, uvScale: 0.5, ...N });
  g.cyl(1.2, 1.2, 0.03, 20, { at: [0, PL - 0.004, 0], color: BRASS, layer: T.BRASS, uvScale: 0.6, ...N });
  g.torus(1.21, 0.03, 4, 20, { at: [0, PL, 0], rot: [Math.PI / 2, 0, 0], color: BRASS_D, layer: T.BRASS, ...N });
  const cut = { color: 0x2c2518, ...N };
  for (const r of [1.02, 0.56]) g.torus(r, 0.011, 3, 24, { at: [0, PL + 0.012, 0], rot: [Math.PI / 2, 0, 0], ...cut });
  for (let k = 0; k < 36; k++) {
    const a = k * TAU / 36, major = k % 9 === 0, mid = k % 3 === 0;
    const len = major ? 0.44 : mid ? 0.2 : 0.1, r = 1.02 - len / 2;
    g.box(len, 0.006, major ? 0.03 : 0.016, { at: [Math.cos(a) * r, PL + 0.013, Math.sin(a) * r], rot: [0, -a, 0], ...cut });
  }
  for (const a of [0, Math.PI / 2]) g.box(1.0, 0.006, 0.012, { at: [0, PL + 0.013, 0], rot: [0, a, 0], ...cut });
  // the survey mark under the point
  g.cyl(0.085, 0.1, 0.03, 8, { at: [0, PL + 0.026, 0], color: STEEL, layer: T.METAL, ...N });
  g.cone(0.03, 0.05, 6, { at: [0, PL + 0.062, 0], color: STEEL, layer: T.METAL, ...N });
}
