/**
 * Things that leave with distance. The engine measures from the eye to a copy's origin, wherever its shape is.
 * So what is modelled in the zone's own coordinates, with its origin far away, would leave while you stand beside it.
 */
import { Matrix4, Vector3, type Box3, type BufferGeometry } from 'three';
import { movedPanels, PANEL_STEPS, panelsOf } from './panels.ts';
import type { OpenPack } from './read.ts';

/** Past its farthest point a thing stays for at least so many metres more. */
export const SPARE = 30;
/** Where a thing begins to thin out, and where it is gone. Without its author's word the cook goes by its size (`gone_after` in crates/cook/src/cook.rs). */
export function leaveAt(size: { radius: number; height: number }, own: { gone?: number; thin?: number } = {}): { gone: number; thin: number } {
  const gone = own.gone ?? Math.min(500, Math.max(80, Math.max(size.height, size.radius) * 400));
  return { gone, thin: own.thin ?? gone * 0.35 };
}

const MOVED = new WeakMap<BufferGeometry, { geometry: BufferGeometry; back: Matrix4 }>();
/** The same shape around its own middle, and the step that puts it back into its place. */
export function ownMiddle(geometry: BufferGeometry): { geometry: BufferGeometry; back: Matrix4 } {
  let moved = MOVED.get(geometry);
  if (!moved) {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!, mid = box.isEmpty() ? new Vector3() : box.getCenter(new Vector3()), walls = panelsOf(geometry);
    // (rectangles on walls stay on whole steps)
    if (walls) mid.multiplyScalar(PANEL_STEPS).round().divideScalar(PANEL_STEPS);
    const own = geometry.clone().translate(-mid.x, -mid.y, -mid.z);
    if (walls) movedPanels(own, walls, [-mid.x, -mid.y, -mid.z]);
    own.name = geometry.name; MOVED.set(geometry, moved = { geometry: own, back: new Matrix4().makeTranslation(mid.x, mid.y, mid.z) });
  }
  return moved;
}

/** A thing as its author placed it. `own`: its origin goes into its middle. `shade`: it throws shade; a stand-in never does, and the cook knows it by that. */
export interface Stand { who: string; space: number; matrix: Matrix4; geometry: BufferGeometry; own: boolean; shade: boolean }
/** Things that lose a partner by getting their own origin: something much like them stands at the same place. The cook knows a stand-in by its equal place. */
export function twins(stands: readonly Stand[]): string[] {
  const places = new Map<string, Stand[]>(), key = (s: Stand): string => `${s.space} ${s.matrix.elements.join()}`, out: string[] = [];
  for (const s of stands) if (s.own) places.set(key(s), []);
  if (places.size) for (const s of stands) places.get(key(s))?.push(s);
  const box = (g: BufferGeometry): Box3 => { if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox!; }, size = (b: Box3): number => b.getSize(new Vector3()).length();
  for (const there of places.values()) for (const s of there) {
    if (!s.own) continue;
    const a = box(s.geometry), other = there.find((o) => {
      if (o.geometry === s.geometry || o.shade === s.shade) return false;
      const b = box(o.geometry), [low, high] = [size(a), size(b)].sort((x, y) => x - y);
      return low >= high / 2 && a.getCenter(new Vector3()).distanceTo(b.getCenter(new Vector3())) <= high / 4;
    });
    if (other && !out.some((l) => l.startsWith(`WARNING: '${s.who}'`))) out.push(`WARNING: '${s.who}' gets an origin of its own, but '${other.who}' stands at the same place and is much like it. If one is the other's stand-in, the cook no longer knows them as a pair: leave out from: 'own middle' for both`);
  }
  return out;
}

const EXCUSED = ' leaves inside its own reach on purpose: ', SHARES = ' shares its origin on purpose: ';
/** What a pack says about a thing whose author gave `indoors`. */
export const excuse = (mesh: string, why: string): string => `"${mesh}"${EXCUSED}${why}`;
/** And about one with `shares`. */
export const sharing = (mesh: string, what: string): string => `"${mesh}"${SHARES}${what}`;
/** The things of a pack with such a line, and what it says. */
function said(open: OpenPack, line: string): Map<string, string> {
  return new Map(open.pack.losses.flatMap((l) => { const at = l.indexOf(`"${line}`); return l.startsWith('"') && at > 0 ? [[l.slice(1, at), l.slice(at + 1 + line.length)] as const] : []; }));
}

/** `reach`: metres from its origin to its farthest point. `never`: it isn't drawn even for someone beside it. `astray`: its origin is not at its shape. `all`: how many share the origin, if it is one of those. */
export interface TooNear { mesh: string; space: string; reach: number; gone: number; thin: number; copies: number; never: boolean; astray: boolean; all?: { what: string; count: number } }

/** Wide blocks that stand once and have no distance of their own stay whole until just before they go (`whole` in crates/cook/src/cook.rs, `steep` in cut_copies.wgsl). */
const BLOCK = 10;
function begins(at: { gone: number; thin: number }, radius: number, whole: boolean): number {
  if (!whole || radius <= BLOCK) return at.thin;
  const steep = Math.min(11, Math.max(1, (at.gone ** 2 - at.thin ** 2) / (450 * radius)));
  return at.gone - (at.gone - at.thin) / steep;
}

/** Things that leave while someone may still stand at them. */
export function tooNear(open: OpenPack): TooNear[] {
  const { pack: p } = open, out: TooNear[] = [], excused = said(open, EXCUSED), shared = said(open, SHARES);
  const shapes = new Map<number, { pos: Float32Array; far: number; near: number; radius: number; height: number }>(), sets = new Map<string, TooNear[]>();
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
    const what = shared.get(m.name);
    let largest = 0, nearest = Infinity;
    for (let c = 0; c < xf.length; c += 12) { largest = Math.max(largest, scale(c)); nearest = Math.min(nearest, s.near * Math.min(...sizes(c))); }
    const radius = s.radius * largest, ends = leaveAt({ radius, height: s.height * largest }, g), { gone } = ends;
    const thin = begins(ends, radius, g.xf.n === 1 && g.kind === 'static' && g.gone === undefined), fine = what === undefined ? Math.min(thin, gone - SPARE) : 0;
    let reach = 0;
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
    const row: TooNear = { mesh: m.name, space: p.spaces[g.space].name, reach, gone, thin, copies: g.xf.n, never: nearest > gone, astray: nearest > 0.5 };
    if (what === undefined) { if (reach > fine) out.push(row); continue; }
    for (let c = 0; c < xf.length; c += 12) { const key = `${g.space} ${what} ${xf[c + 3]} ${xf[c + 7]} ${xf[c + 11]}`; const set = sets.get(key); if (set) set.push(row); else sets.set(key, [row]); }
  }
  // All that share an origin are one thing: it reaches as far as the farthest, and goes with the first.
  for (const [key, set] of sets) {
    const reach = Math.max(...set.map((t) => t.reach)), first = set.reduce((a, b) => b.thin < a.thin ? b : a), gone = Math.min(...set.map((t) => t.gone));
    if (reach > Math.min(first.thin, gone - SPARE)) out.push({ ...first, reach, gone, never: false, astray: false, all: { what: key.split(' ').slice(1, -3).join(' '), count: set.length } });
  }
  return out.sort((a, b) => b.reach / b.gone - a.reach / a.gone);
}

/** One line for each thing: how far it reaches, where it goes, and what to do. */
export function tooNearFaults(list: TooNear[]): string[] {
  const m = (v: number): string => `${Math.ceil(v)} m`;
  return list.map((t) => {
    const what = t.never ? `is gone at ${m(t.gone)}: it never shows, not even from beside it`
      : t.gone < t.reach + SPARE ? `is gone at ${m(t.gone)}, while someone may still stand at it` : `begins to go at ${m(Math.floor(t.thin))}, while someone may still stand at it`;
    const longer = `let ${t.all ? 'all of them' : 'it'} stay longer (thin at least ${m(t.reach)}, gone at least ${m(Math.max(t.reach + SPARE, t.reach / 0.8))})`;
    if (t.all) return `${t.all.count} things that share an origin (${t.all.what}, ${t.space}) reach ${m(t.reach)} from it, but "${t.mesh}" ${what}. Please ${longer}`;
    return `"${t.mesh}" (${t.space}) reaches ${m(t.reach)} from its origin, but ${what}. ` +
      (t.astray ? `Its origin is not at its shape: if it stands alone, without a stand-in or a partner, give it from: 'own middle'. Otherwise ${longer}. ` : `Cut it into blocks, or ${longer}. `) +
      `If nobody can miss it, say why: far(object, 'none', { gone, thin, indoors: '...' })`;
  });
}
