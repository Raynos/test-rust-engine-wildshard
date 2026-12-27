// What stands in for something from afar. A thing that leaves with distance, far(it, 'none', { gone }), often has a simple shape at the very same places that
// stays. The engine always draws that shape, near by too, so it has to hide inside what it stands for. Where it doesn't, it shows there as one smooth lump.
import type { OpenPack } from './read.ts';

/** Looks from the middle of a thing, how many copies of it are the same shape, and how much farther out than the thing a stand-in may lie, as a share. */
const LOOKS = 400, OFF = 1.01;
/** A shape with more than this share of it outside is a fault. One smaller than `PART` of the thing isn't its stand-in but a part of it. */
export const SHOWS = 0.3; const PART = 0.35;
export interface StandIn { name: string; of: string; copies: number; /** How much of it lies outside what it stands for, 0 to 1. */ shows: number; /** How large it is beside it. */ size: number }

const WAYS = Array.from({ length: LOOKS }, (_, i) => { const y = 1 - 2 * (i + .5) / LOOKS, r = Math.sqrt(1 - y * y), a = i * 2.39996323; return [r * Math.cos(a), y, r * Math.sin(a)] as const; });
interface Shape { pos: Float32Array; idx: Uint32Array }
/** How far out the outermost surface lies each way, seen from `mid` in a ball of `half`. 0 where there is none. */
function reach({ pos, idx }: Shape, mid: readonly number[], half: readonly number[]): Float64Array {
  const far = new Float64Array(LOOKS), at = (i: number, k: number): number => (pos[idx[i]! * 3 + k]! - mid[k]!) / half[k]!;
  for (let t = 0; t < idx.length; t += 3) {
    const ax = at(t, 0), ay = at(t, 1), az = at(t, 2), ux = at(t + 1, 0) - ax, uy = at(t + 1, 1) - ay, uz = at(t + 1, 2) - az, vx = at(t + 2, 0) - ax, vy = at(t + 2, 1) - ay, vz = at(t + 2, 2) - az;
    for (let l = 0; l < LOOKS; l++) {
      const [x, y, z] = WAYS[l]!, px = y * vz - z * vy, py = z * vx - x * vz, pz = x * vy - y * vx, det = ux * px + uy * py + uz * pz; if (Math.abs(det) < 1e-12) continue;
      const m = -(ax * px + ay * py + az * pz) / det; if (m < 0 || m > 1) continue;
      const qx = az * uy - ay * uz, qy = ax * uz - az * ux, qz = ay * ux - ax * uy, n = (x * qx + y * qy + z * qz) / det; if (n < 0 || m + n > 1) continue;
      far[l] = Math.max(far[l]!, (vx * qx + vy * qy + vz * qz) / det);
    }
  }
  return far;
}

/** Every shape that stays at the places of one that leaves, and how much of it shows near by. */
export function standIns(open: OpenPack): StandIn[] {
  const { pack } = open, out: StandIn[] = [], sites = new Map<string, number[]>();
  // (the first and last place of a list and its length tell which lists are the same)
  pack.instances.forEach((g, i) => { const xf = open.f32(g.xf, 12), key = [g.xf.n, ...[3, 7, 11, xf.length - 9, xf.length - 5, xf.length - 1].map((k) => xf[k]!.toFixed(3))].join(); sites.set(key, [...(sites.get(key) ?? []), i]); });
  for (const list of sites.values()) {
    const leaves = list.filter((i) => pack.instances[i]!.gone !== undefined), stays = list.filter((i) => pack.instances[i]!.gone === undefined && pack.instances[i]!.far !== 'none'); if (!leaves.length || !stays.length) continue;
    const shape = (i: number): Shape => { const m = pack.meshes[pack.instances[i]!.mesh]!; return { pos: open.f32(m.pos, 3), idx: open.u32(m.idx) }; };
    // All that leaves at one place is one thing: a tree's wood and its leaves.
    const parts = leaves.map(shape), thing: Shape = { pos: new Float32Array(parts.reduce((n, p) => n + p.pos.length, 0)), idx: new Uint32Array(parts.reduce((n, p) => n + p.idx.length, 0)) }; let p0 = 0, i0 = 0;
    for (const p of parts) { thing.pos.set(p.pos, p0); thing.idx.set(p.idx.map((i) => i + p0 / 3), i0); p0 += p.pos.length; i0 += p.idx.length; }
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]; for (let k = 0; k < thing.pos.length; k++) { low[k % 3] = Math.min(low[k % 3]!, thing.pos[k]!); high[k % 3] = Math.max(high[k % 3]!, thing.pos[k]!); }
    const mid = low.map((l, k) => (l + high[k]!) / 2), half = low.map((l, k) => Math.max(1e-3, (high[k]! - l) / 2)), own = reach(thing, mid, half), sum = (l: Float64Array): number => l.reduce((x, y) => x + y, 0), of = [...new Set(leaves.map((i) => pack.meshes[pack.instances[i]!.mesh]!.name))].join(' + ');
    for (const j of stays) { const other = reach(shape(j), mid, half), size = sum(other) / (sum(own) || 1); if (size < PART) continue;
      out.push({ name: pack.meshes[pack.instances[j]!.mesh]!.name, of, copies: pack.instances[j]!.xf.n, shows: other.reduce((n, r, l) => n + (r > own[l]! * OFF + 1e-3 ? 1 : 0), 0) / LOOKS, size }); }
  }
  return out.sort((a, b) => b.shows - a.shows);
}

/** Metres from which a thing thins out if its author gives none, as a share of `gone`: the cook's THIN_FROM. And how much earlier its stand-in may start. */
const THIN = .35, EARLY = .9;
/** A stand-in that starts at a distance has to be whole when the thing begins to thin out. The cook asks the same at every single place, this only where both have the same list of places. */
export function startFaults(open: OpenPack): string[] {
  const { pack } = open, name = (i: number): string => pack.meshes[pack.instances[i]!.mesh]!.name, all = [...pack.instances.keys()], out: string[] = [];
  for (const i of all) {
    const s = pack.instances[i]!, { starts } = s; if (starts === undefined) continue;
    const own = Buffer.from(open.f32(s.xf, 12).slice().buffer);
    for (const j of all) {
      const t = pack.instances[j]!; if (t.gone === undefined || t.space !== s.space || t.xf.n !== s.xf.n) continue;
      const thin = t.thin ?? t.gone * THIN; if (starts <= thin * 1.0001 && starts >= thin * EARLY * .9999) continue;
      if (own.equals(Buffer.from(open.f32(t.xf, 12).slice().buffer))) out.push(`${name(i)} starts at ${starts} m, and ${name(j)} in its place thins out from ${+thin.toFixed(1)} m. Let it start there, or up to a tenth before`);
    }
  }
  return out;
}

export const standInFaults = (list: readonly StandIn[]): string[] => list.filter((s) => s.shows > SHOWS).map((s) => `${s.name}: ${(s.shows * 100).toFixed(0)} % of it lies outside ${s.of} (${s.copies} ${s.copies === 1 ? 'copy' : 'copies'}), so near by it shows as one smooth lump. Make it smaller, or shape it after the thing's own skin`);
