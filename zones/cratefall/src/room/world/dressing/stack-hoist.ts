import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { crateBox, crateTier } from '../props.ts';
import { ASHLAR, BRASS, IRON, sheave } from '../west/millwork.ts';

type Point = [number, number, number];
const oak = 0x867460, tar = 0x514c43, rope = 0x857561;
const timber = { color: oak, layer: T.PLANKS, uvScale: 0.54, col: 'none' } as const;
const iron = { color: IRON, layer: T.METAL, uvScale: 0.8, col: 'none' } as const;
const cable = { color: rope, layer: T.CANVAS, col: 'none', curve: false } as const;

/** Preserve corners where a sling wraps a bearer or bears on a sheave. */
function layRope(g: Geo, path: Point[], radius: number) {
  g.group(() => {
    for (let i = 1; i < path.length; i++) g.tube([path[i - 1], path[i]], radius, 6, { ...cable, div: 1 });
  });
}

/** A diagonal in the plane of the bent. Its top and bottom joints share the post centres. */
function brace(g: Geo, x1: number, y1: number, x2: number, y2: number, z: number, thick: number) {
  g.box(Math.hypot(x2 - x1, y2 - y1), thick, thick,
    { ...timber, at: [(x1 + x2) / 2, (y1 + y2) / 2, z], rot: [0, 0, Math.atan2(y2 - y1, x2 - x1)] });
}

/** Stock stays inside the frame. The corner standards and joists carry the floors. */
function bondedStore(g: Geo, size: number, height: number, base: boolean) {
  const half = size / 2, post = 0.36, inner = size - 2 * post - 0.10;
  const sole = base ? 0.35 : 0.18, deck = 0.44;
  g.at(0, sole, 0, 0, () => crateTier(g, inner, height - sole - deck, 3, 2, { lod: 1.3 }));
  g.box(inner + 0.12, sole, inner + 0.12, { ...timber, at: [0, sole / 2, 0] });
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const atX = x * (half - post / 2), atZ = z * (half - post / 2);
    if (base) g.box(0.56, sole, 0.56, { at: [atX, sole / 2, atZ], color: ASHLAR, layer: T.FREESTONE, col: 'none' });
    g.box(post, height - sole - 0.13, post, { ...timber, at: [atX, (height + sole - 0.13) / 2, atZ] });
  }
  for (const sign of [-1, 1]) {
    g.box(size, deck - 0.12, post, { ...timber, at: [0, height - (deck + 0.12) / 2, sign * (half - post / 2)] });
  }
  for (let n = -2; n <= 2; n++) {
    g.box(0.25, deck - 0.12, size - 2 * post, { ...timber, at: [n * (half - 0.17) / 2, height - (deck + 0.12) / 2, 0] });
  }
  g.box(size, 0.13, size, { ...timber, at: [0, height - 0.065, 0] });
  g.colBox(size, height, size, { at: [0, height / 2, 0] });
}

/** The four bents have a clear centre for the chest on the overlook. */
function upperTower(g: Geo) {
  const widths = [2.18, 1.89, 1.60, 1.34], heights = [11, 15.65, 20.2, 24.4];
  for (let stage = 0; stage < 3; stage++) {
    const lo = widths[stage], hi = widths[stage + 1], bottom = heights[stage], top = heights[stage + 1];
    for (let side = 0; side < 4; side++) {
      g.push().rotateY(side * Math.PI / 2);
      // One leg per face, shared by the next bent. It leans in both horizontal axes.
      g.beam([-lo, bottom, lo], [-hi, top, hi], 0.30, 0.30, { ...timber, col: stage === 0 });
      g.box(2 * hi + 0.24, 0.29, 0.28, { ...timber, at: [0, top - 0.14, hi] });
      const dir = (stage + side) % 2 === 0 ? 1 : -1;
      if (stage === 0 && side === 1) {
        // The chest is served through the eastern bay. Knee braces leave headroom at the landing.
        for (const end of [-1, 1]) g.beam([end * (hi + 0.09), top - 1.48, hi + 0.09],
          [end * (hi - 1.00), top - 0.16, hi], 0.18, 0.20, timber);
      } else g.beam([-dir * lo, bottom + 0.17, lo], [dir * hi, top - 0.16, hi], 0.18, 0.20, timber);
      // Bolted straps lap each scarf joint.
      g.box(0.31, 0.50, 0.045, { ...iron, at: [-hi, top - 0.03, hi + 0.15] });
      for (const y of [-0.17, 0.12]) g.cyl(0.035, 0.035, 0.052, 6, { ...iron, at: [-hi, top + y, hi + 0.184], rot: [Math.PI / 2, 0, 0], color: BRASS });
      g.pop();
    }
  }
  // An inspection ladder inside the west bent leads to the winding floor.
  const h = 13.4;
  for (const z of [-0.26, 0.26]) g.beam([-1.96, 11, z], [-1.15, 24.4, z], 0.072, 0.072, timber);
  for (let i = 1; i < 38; i++) {
    const t = i / 38;
    g.box(0.074, 0.064, 0.58, { ...timber, at: [-1.96 + 0.81 * t, 11 + h * t, 0] });
  }
}

/** Hoisting line from the winding drum over the guide and head sheaves to a sling under the load. */
function windingFloor(g: Geo) {
  g.box(3.85, 0.22, 3.22, { ...timber, at: [0, -0.11, 0] });
  for (const z of [-1.40, 1.40]) {
    g.box(4.0, 0.32, 0.27, { ...timber, at: [0, -0.32, z] });
    for (const x of [-1.83, -0.15, 1.83]) g.box(0.10, 1.01, 0.10, { ...timber, at: [x, 0.5, z] });
    g.box(3.74, 0.10, 0.09, { ...timber, at: [0, 1, z] });
  }
  const guide: Point = [-0.67, 4.52, 0], tip: Point = [6.0, 3.81, 0];
  for (const side of [-1, 1]) {
    const z = side * 0.43;
    g.box(0.29, 4.84, 0.21, { ...timber, at: [guide[0], 2.42, z] });
    brace(g, -1.82, 0.07, guide[0], 3.76, z, 0.19);
    // A riveted lattice jib. The nose narrows onto the pin on either side of the head sheave.
    const chords = (t: number, upper: boolean): Point =>
      [0.12 + (tip[0] - 0.12) * t, 0.80 + (tip[1] - 0.80) * t + (upper ? 0.81 * (1 - t) : 0), side * (0.43 - 0.28 * t)];
    g.beam(chords(0, false), chords(1, false), 0.13, 0.11, iron);
    g.beam(chords(0, true), chords(1, true), 0.095, 0.095, iron);
    for (let panel = 0; panel < 6; panel++) {
      const t = panel / 6, q = (panel + 1) / 6;
      g.beam(chords(t, true), chords(t, false), 0.056, 0.06, iron);
      g.beam(chords(t, panel % 2 === 0), chords(q, panel % 2 !== 0), 0.065, 0.068, iron);
    }
    g.tube([[guide[0], 4.60, z], [tip[0] - 0.47, tip[1] + 0.04, side * 0.21]], 0.037, 6, { ...cable, color: IRON });
    g.box(0.38, 1.67, 0.17, { ...iron, at: [0.12, 0.835, z] });
    g.box(0.54, 0.63, 0.17, { ...iron, at: [-1.32, 0.315, z] });
  }
  const axle = (x: number, y: number, length: number, r: number, col = IRON) =>
    g.cyl(r, r, length, 16, { ...iron, at: [x, y, 0], rot: [Math.PI / 2, 0, 0], color: col });
  axle(0.12, 0.80, 1.13, 0.12); axle(-1.32, 0.56, 1.10, 0.10);
  axle(-1.32, 0.56, 0.69, 0.28, tar);
  for (const z of [-0.35, 0.35]) g.cyl(0.35, 0.35, 0.045, 16, { ...iron, at: [-1.32, 0.56, z], rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 8; i++) g.torus(0.282, 0.023, 5, 16, { ...cable, at: [-1.32, 0.56, -0.27 + i * 0.073] });
  for (const [centre, radius, length] of [[guide, 0.37, 1.04], [tip, 0.35, 0.49]] as Array<[Point, number, number]>) {
    axle(centre[0], centre[1], length, radius * 0.18);
    g.at(...centre, 0, () => sheave(g, radius));
  }
  const arc = (xy: Point, r: number, from: number, to: number): Point[] => Array.from({ length: 9 }, (_, i) => {
    const a = from + (to - from) * i / 8;
    return [xy[0] + r * Math.cos(a), xy[1] + r * Math.sin(a), 0];
  });
  const head = arc(tip, 0.324, 1.465, 0), over = arc(guide, 0.342, 2.99, 1.465);
  const loadX = head[8][0], bottom = -3.2, ring = -0.12;
  const line: Point[] = [[-1.60,0.58,0], ...over, ...head, [loadX, ring + 0.33, 0]];
  layRope(g, line, 0.030);
  g.cyl(0.078, 0.055, 0.18, 8, { ...iron, at: [loadX, ring + 0.26, 0] });
  g.torus(0.125, 0.035, 6, 16, { ...iron, at: [loadX, ring + 0.085, 0], rot: [0, Math.PI / 2, 2.2], arc: 1.6 * Math.PI });
  g.torus(0.103, 0.030, 6, 14, { ...iron, at: [loadX, ring - 0.10, 0] });
  crateBox(g, 1.84, 1.8, 1.65, { at: [loadX, bottom + 0.12, 0] });
  for (const x of [-0.61, 0.61]) {
    // Transverse bearers extend beyond the side boards so the wire cannot cut through the box.
    g.box(0.16, 0.12, 1.87, { ...timber, at: [loadX + x, bottom + 0.06, 0] });
    layRope(g, [[loadX, ring - 0.18, 0], [loadX + x, bottom + 1.96, -0.858], [loadX + x, bottom - 0.025, -0.914],
      [loadX + x, bottom - 0.025, 0.914], [loadX + x, bottom + 1.96, 0.858], [loadX, ring - 0.18, 0]], 0.033);
  }
  // Caged masthead lamp, visible from the west road after dusk.
  g.box(0.48, 0.12, 1.08, { ...iron, at: [guide[0], 4.84, 0] });
  g.cyl(0.17, 0.17, 0.43, 8, { at: [guide[0], 5.12, 0], color: 0xf1bb79, emit: 1.6, col: 'none' });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 2 * i;
    g.box(0.03, 0.46, 0.03, { ...iron, at: [guide[0] + 0.17 * Math.cos(a), 5.12, 0.17 * Math.sin(a)] });
  }
  g.cone(0.26, 0.17, 8, { ...iron, at: [guide[0], 5.42, 0] });
}

export function stackHoist(g: Geo) {
  g.at(0, 0, 0.5, 0, () => bondedStore(g, 7.5, 6, true));
  g.at(Math.sin(2.1) * 0.5, 6, Math.cos(1.7) * 0.5, 0.31, () => bondedStore(g, 6, 5, false));
  upperTower(g);
  g.at(0, 24.4, 0, 0, () => windingFloor(g));
}
