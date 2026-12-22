// The surface's solids, placed in one order (docs/SAVES.md): World.colliders calls this in the
// browser and the tests call it in node (tests/gameworld.mjs), so the world a test walks is the one
// the game builds: the land, every trunk (the giants' root flares too), the scattered rocks, stumps
// and logs, and the Heartpine's bark and roots.
import { Layer } from '../../cuts/solids.ts';
import type { Physics } from '../../cuts/types.ts';
import { Species, groundNormal } from './layout.ts';
import type { TreeInst } from './layout.ts';
import { Terrain } from './terrain.ts';
import { giantShell } from './treegen.ts';
import { insideBark, trunkShell } from './heartpine.ts';
import { heartRock } from './heartwood.ts';
import { solidHulls, taperedCapsule } from './solids.ts';
import type { Solid } from './scatter.ts';

/** A giant's flare hulls sit this far (m) inside its drawn shell: the shell is what a body touches. */
const FLARE_INSET = 0.08;

/**
 * One giant: the core, the root flare as drawn (an open tube, the trimesh a body walks against) and,
 * filling the tube, a convex hull per face column and ring band (giantShell's 22 x 8 quads, each
 * with the axis), inset FLARE_INSET: solid all through, so no spot inside the flare is open ground.
 * Rapier sees a trimesh's skin only; an open tube with the land inside it read as 8,635 open spots.
 */
export function addGiant(ph: Physics, tr: TreeInst): void {
  ph.addCylinder(tr.x, tr.y + tr.s * 0.5, tr.z, tr.s * 0.5, tr.r * 0.92, 'wood');
  const sh = giantShell([11, 23, 37][tr.variant % 3]), v = sh.vertices, rs = tr.r / 4.6, sc = tr.s / 165, c = Math.cos(tr.rot), sn = Math.sin(tr.rot);
  for (let i = 0; i < v.length; i += 3) { const x = v[i] * rs, z = v[i + 2] * rs; v[i] = tr.x + x * c + z * sn; v[i + 1] = tr.y + v[i + 1] * sc; v[i + 2] = tr.z - x * sn + z * c; }
  ph.volumes.add(ph.addTrimesh(v, sh.indices, 'wood'));
  // the tube's rings (treegen tube: segs + 1 vertices a ring, the last the first again)
  const segs = 22, per = segs + 1, rings = v.length / 3 / per;
  const ring = (i: number) => {
    let ax = 0, ay = 0, az = 0;
    for (let k = 0; k < segs; k++) { const o = (i * per + k) * 3; ax += v[o]; ay += v[o + 1]; az += v[o + 2]; }
    return [ax / segs, ay / segs, az / segs];
  };
  const pt = (i: number, k: number, a: number[], out: number[]) => {
    const o = (i * per + k) * 3, dx = v[o] - a[0], dz = v[o + 2] - a[2], d = Math.hypot(dx, dz), f = d > FLARE_INSET * 2 ? (d - FLARE_INSET) / d : 0.5;
    out.push(a[0] + dx * f, v[o + 1], a[2] + dz * f);
  };
  for (let i = 0; i + 1 < rings; i++) {
    const a0 = ring(i), a1 = ring(i + 1);
    for (let k = 0; k < segs; k++) {
      const p: number[] = [...a0, ...a1];
      pt(i, k, a0, p); pt(i, k + 1, a0, p); pt(i + 1, k, a1, p); pt(i + 1, k + 1, a1, p);
      ph.addHull(new Float32Array(p), 'wood', Layer.World);
    }
  }
}

export interface SurfaceSolids {
  /** every tree (layout.ts trees(); Forest.all) */
  trees: readonly TreeInst[];
  /** the scattered rocks, stumps and logs (Scatter.solids, once its models are loaded) */
  scatter: readonly Solid[];
  /** the Heartpine's root samples (Heartpine.rootSamples) */
  heartRoots: readonly number[];
}

/** The surface's solids, in the order the game adds them (World.colliders). */
export function placeSurfaceSolids(ph: Physics, s: SurfaceSolids): void {
  const t = Terrain.collider();
  ph.label = 'terrain';
  ph.ground = { handle: ph.addTrimesh(t.vertices, t.indices, 'ground'), height: Terrain.heightAt, normal: groundNormal };
  for (const tr of s.trees) {
    if (tr.r < 0.1) continue;
    ph.label = tr.sp === Species.Giant ? 'giant' : 'tree';
    // the core, and round it the flare as drawn (the same seeds forest.ts builds the three giant models from)
    if (tr.sp === Species.Giant) { addGiant(ph, tr); continue; }
    const hh = tr.s * 0.42;
    ph.addCylinder(tr.x, tr.y + hh, tr.z, hh, Math.max(0.14, tr.r * 0.85), 'wood');
  }
  // Rocks, stumps and logs collide as what is drawn: convex hulls of the mesh at its instance
  // matrix (a log in pieces along its length, so the hull hugs it). Anything that stands lower than
  // knee height is walked over with no collider at all.
  for (const so of s.scatter) {
    ph.label = so.kind;
    for (const pts of solidHulls(so)) ph.addHull(pts, so.kind === 'rock' ? 'stone' : 'wood', Layer.World);
  }
  // Heartpine: a hollow trimesh of the bark (the Heartwood is inside), plus the great roots. Inside
  // the bark is wood but for the Heartwood's hollows (entered by its doors): a spot there is in a solid.
  ph.label = 'heartpine';
  { const sh = trunkShell(), h = ph.addTrimesh(sh.vertices, sh.indices, 'wood'); ph.shells.push({ handle: h, inside: (x, y, z) => insideBark(x, y, z) && heartRock(x, y, z) }); }
  ph.label = 'heartroot';
  // each span of a root is the tapered capsule its tube is drawn as (the hull of its two end
  // spheres), so its back is one smooth surface to walk along or over, with no dips between balls
  const rs = s.heartRoots;
  for (let i = 0; i + 7 < rs.length; i += 4) {
    if (((i / 4) % 10) === 9) continue;
    ph.addHull(taperedCapsule(rs[i], rs[i + 1], rs[i + 2], rs[i + 3], rs[i + 4], rs[i + 5], rs[i + 6], rs[i + 7]), 'wood', Layer.World);
  }
  ph.label = '';
}
