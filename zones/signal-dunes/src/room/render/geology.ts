// Geometry reduction runs once on the *finished* landform. Simplifying the individual
// frustum tiles would leave daylight between them. No source vertex or physics index
// changes. Terrace, shadow and ray hits continue to read the full resolution survey.
import { MeshoptSimplifier as opt } from 'three/addons/libs/meshopt_simplifier.module.js';
import type { BufferGeometry } from 'three';

type Index = Uint16Array | Uint32Array;
export const cuts = [.12, .32];
let enabled = false;
export async function prepareGeology() {
  if (opt.supported) {
    try { await opt.ready; enabled = true; }
    catch { /* the full survey is also valid on its own */ }
  }
}

export function cliffIndices(g: BufferGeometry) {
  if (!enabled || !g.index || g.index.count < 5400) return [];
  const xyz = g.getAttribute('position');
  const src = g.index.array;
  if (!(src instanceof Uint16Array || src instanceof Uint32Array)
      || xyz.itemSize !== 3 || !(xyz.array instanceof Float32Array)) return [];
  let input: Index = src;
  const out: Index[] = [];
  // Bound cumulative error when taking the second cut from the first.
  let error = 0;
  for (const budget of cuts) {
    const [next, residual]: [Index, number] = opt.simplify(
      input, xyz.array, 3, Math.floor(input.length / 16) * 3, budget - error,
      ['ErrorAbsolute', 'RegularizeLight']
    );
    error += Math.min(budget - error, residual);
    input = next;
    out.push(input);
  }
  return out;
}

export const propCuts = [.055, .16, .35];

// Moving pieces have their own texture and motion. Keep every exposed seam,
// including the lip shared by a mountainside and its newly broken underside.
// Start each level from the survey. Repeated simplification pushed high
// curvature slabs almost entirely into the smallest error allowance.
export const stoneCuts = [.088,.16,.26];
export function pieceIndices(g: BufferGeometry) {
  const src = g.index?.array, xyz = g.getAttribute('position');
  const cuts: Index[] = [];
  if (!enabled || !g.index || g.index.count<420 ||
      !(src instanceof Uint16Array || src instanceof Uint32Array) ||
      !(xyz.array instanceof Float32Array) || xyz.itemSize!==3) return cuts;
  for (const budget of stoneCuts) {
    const [next]:[Index,number] = opt.simplify(
      src, xyz.array, 3, 48, budget, ['ErrorAbsolute','LockBorder']
    );
    cuts.push(next);
  }
  return cuts;
}

/** The copied positions are local to one cell. Crossing a seam is safe within a
 * single level, but welding a tiny point between cells could join two levels. */
export function propIndices(src: Uint32Array, xyz: Float32Array) {
  if (!enabled || src.length < 96) return [];
  let input: Index = src;
  const out: Index[] = [];
  let error = 0;
  for (const budget of propCuts) {
    if(input.length) {
      const [next, residual]: [Index, number] = opt.simplify(
        input, xyz, 3, 0, budget - error,
        ['ErrorAbsolute','Prune','Permissive']
      );
      error += Math.min(budget - error, residual);
      input = next;
    }
    out.push(input);
  }
  return out;
}

/** All positions here are in metres. A shadow is a separate surface
 * from the rendered and physical cliff, with a known texel footprint.
 * Start from the survey to avoid accumulating two sets of error. */
export function shadowIndex(src: Index, positions: Float32Array, texel: number): Index {
  if (!enabled || src.length<96 || !(texel>0) || !Number.isFinite(texel)) return src;
  const [next] = opt.simplify(src, positions, 3, 0, texel,
    ['ErrorAbsolute','Prune','Permissive']);
  return next;
}
