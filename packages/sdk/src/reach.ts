/**
 * Things that leave with distance. The engine measures from the eye to a copy's origin, wherever its shape is.
 * So what is modelled in the zone's own coordinates, with its origin far away, would leave while you stand beside it.
 */
import { Matrix4, Vector3, type BufferGeometry } from 'three';
import type { OpenPack } from './read.ts';

/** Past its farthest point a thing stays for at least so many metres more. */
export const SPARE = 30;
/** Where a thing begins to thin out, and where it is gone. Without its author's word the cook goes by its size (`gone_after` in crates/cook/src/cook.rs). */
export function leaveAt(size: { radius: number; height: number }, own: { gone?: number; thin?: number } = {}): { gone: number; thin: number } {
  const gone = own.gone ?? Math.min(500, Math.max(80, Math.max(size.height, size.radius) * 400));
  return { gone, thin: own.thin ?? gone * 0.35 };
}

const MOVED = new WeakMap<BufferGeometry, { geometry: BufferGeometry; back: Matrix4 } | null>();
/**
 * The same shape around an origin of its own, and the step that puts it back into its place; or null if its origin is
 * at the shape already. One at its foot stays there, since things grow and shrink from it.
 */
export function ownOrigin(geometry: BufferGeometry): { geometry: BufferGeometry; back: Matrix4 } | null {
  let moved = MOVED.get(geometry);
  if (moved === undefined) {
    moved = null;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!, size = box.getSize(new Vector3()).length();
    if (!box.isEmpty() && box.distanceToPoint(new Vector3()) > 0.5 + size * 0.05) {
      const mid = box.getCenter(new Vector3()), own = geometry.clone().translate(-mid.x, -mid.y, -mid.z);
      moved = { geometry: own, back: new Matrix4().makeTranslation(mid.x, mid.y, mid.z) };
    }
    MOVED.set(geometry, moved);
  }
  return moved;
}

const EXCUSED = ' leaves inside its own reach on purpose: ';
/** What a pack says about a thing whose author gave `indoors`. */
export const excuse = (mesh: string, why: string): string => `"${mesh}"${EXCUSED}${why}`;

/** `reach`: metres from its origin to its farthest point. `never`: it isn't drawn even for someone beside it. */
export interface TooNear { mesh: string; space: string; reach: number; gone: number; thin: number; copies: number; never: boolean }

/** Things that leave while someone may still stand at them. */
export function tooNear(open: OpenPack): TooNear[] {
  const { pack: p } = open, out: TooNear[] = [];
  const excused = new Set(p.losses.flatMap((l) => { const at = l.indexOf(`"${EXCUSED}`); return l.startsWith('"') && at > 0 ? [l.slice(1, at)] : []; }));
  const shapes = new Map<number, { pos: Float32Array; far: number; near: number; radius: number; height: number }>();
  for (const g of p.instances) {
    const m = p.meshes[g.mesh];
    if (g.far !== 'none' || g.mover !== undefined || excused.has(m.name)) continue;
    let s = shapes.get(g.mesh);
    if (!s) {
      const pos = open.f32(m.pos, 3), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      let far = 0;
      for (let i = 0; i < pos.length; i += 3) {
        far = Math.max(far, Math.hypot(pos[i], pos[i + 1], pos[i + 2]));
        for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], pos[i + k]); max[k] = Math.max(max[k], pos[i + k]); }
      }
      shapes.set(g.mesh, s = { pos, far, near: Math.hypot(...max.map((v, k) => Math.max(min[k], -v, 0))), radius: Math.hypot(...max.map((v, k) => v - min[k])) / 2, height: max[1] - min[1] });
    }
    const xf = open.f32(g.xf, 12), sizes = (c: number): number[] => [0, 1, 2].map((k) => Math.hypot(xf[c + k], xf[c + 4 + k], xf[c + 8 + k])), scale = (c: number): number => Math.max(...sizes(c));
    let largest = 0;
    for (let c = 0; c < xf.length; c += 12) largest = Math.max(largest, scale(c));
    const { gone, thin } = leaveAt({ radius: s.radius * largest, height: s.height * largest }, g), fine = Math.min(thin, gone - SPARE);
    let reach = 0, nearest = Infinity;
    for (let c = 0; c < xf.length; c += 12) nearest = Math.min(nearest, s.near * Math.min(...sizes(c)));
    for (let c = 0; c < xf.length; c += 12) {
      // Only a copy that could be at fault, and the farthest, is measured point by point. (1.8: a skewed one can reach past its scale.)
      const most = s.far * scale(c) * 1.8;
      if (most <= fine || most <= reach) continue;
      let r = 0;
      for (let i = 0; i < s.pos.length; i += 3) {
        const x = s.pos[i], y = s.pos[i + 1], z = s.pos[i + 2];
        r = Math.max(r, Math.hypot(xf[c] * x + xf[c + 1] * y + xf[c + 2] * z, xf[c + 4] * x + xf[c + 5] * y + xf[c + 6] * z, xf[c + 8] * x + xf[c + 9] * y + xf[c + 10] * z));
      }
      reach = Math.max(reach, r);
    }
    if (reach > fine) out.push({ mesh: m.name, space: p.spaces[g.space].name, reach, gone, thin, copies: g.xf.n, never: nearest > gone });
  }
  return out.sort((a, b) => b.reach / b.gone - a.reach / a.gone);
}

/** One line for each thing: how far it reaches, where it goes, and what to do. */
export function tooNearFaults(list: TooNear[]): string[] {
  const m = (v: number): string => `${Math.ceil(v)} m`;
  return list.map((t) => {
    const what = t.never ? `is gone at ${m(t.gone)}: it never shows, not even from beside it`
      : t.gone < t.reach + SPARE ? `is gone at ${m(t.gone)}, while someone may still stand at it` : `begins to go at ${m(t.thin)}, while someone may still stand at it`;
    return `"${t.mesh}" (${t.space}) reaches ${m(t.reach)} from its origin, but ${what}. Cut it into blocks, or let it stay longer (thin at least ${m(t.reach)}, gone at least ${m(Math.max(t.reach + SPARE, t.reach / 0.8))}). ` +
      `If nobody can miss it, say why: far(object, 'none', { gone, thin, indoors: '...' })`;
  });
}
