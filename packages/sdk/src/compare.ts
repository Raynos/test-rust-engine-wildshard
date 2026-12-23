// Two packs of one zone, before and after it was made lighter: is every surface of the old one still there, and does nothing stand where nothing
// stood? Counting triangles or area can't tell: a sheet folded up to nothing, or a copy in the wrong place, hides in a sum.
import type { Material, Mesh } from './pack.ts';
import type { OpenPack } from './read.ts';

export type Vec = [number, number, number];
/** One place where surface is missing. `size`: its box. */
export interface Spot { area: number; mesh: string; material: string; space: string; at: Vec; size: Vec }
export interface Move extends Spot { to: Vec }
export interface Look { /** Surface compared, in square metres. */ old: number; now: number; /** Square metres that went or came where nobody can look. */ hidden: [number, number]; gone: Spot[]; fresh: Spot[]; moved: Move[] }
export interface Comparison { drawn: Look; solid: Look; /** Triangles of plants and leaves in both packs, which aren't compared. */ plants: [number, number] }
export interface CompareOptions { /** Metres a surface may be off. */ within?: number; /** Looks only for surfaces whose "mesh, material" fits. */ only?: RegExp }

/** Edge of a cell in metres, square metres for each point that is looked at, points on one triangle at most, and metres between two spots. */
const CELL = 2, EACH = .25, MOST = 400, APART = 1.5;
/** A spot is hidden if none of so many rays from it gets so many metres away. */
const RAYS = 32, OPEN = 4;
/** Triangles in the zone's own metres, nine numbers each; whose they are; and whether they are seen from both sides (0) or from their front (1). */
interface Soup { at: Float64Array; of: Int32Array; front: Uint8Array; n: number; owners: { mesh: string; material: string; space: string }[]; plants: number }

export function comparePacks(old: OpenPack, now: OpenPack, { within = .1, only }: CompareOptions = {}): Comparison {
  const a = soup(old, false), b = soup(now, false);
  return { drawn: look(a, b, within, only), solid: look(soup(old, true), soup(now, true), within, only), plants: [a.plants, b.plants] };
}

function look(a: Soup, b: Soup, within: number, only?: RegExp): Look {
  const A = finder(a, within), B = finder(b, within), gone = missing(a, A, B, only), fresh = missing(b, B, A, only), moved: Move[] = [], left = new Set(fresh.spots), stay: Spot[] = [];
  // What is gone here and new there, of one material and one size, has most likely moved.
  for (const g of gone.spots) {
    let best: Spot | null = null, near = Infinity;
    for (const f of left) {
      if (f.material !== g.material || f.space !== g.space || Math.abs(f.area - g.area) > .1 * g.area + .01 || f.size.some((v, k) => Math.abs(v - g.size[k]) > .25 * Math.max(...g.size) + within)) continue;
      const far = Math.hypot(...f.at.map((v, k) => v - g.at[k])); if (far < near) { near = far; best = f; }
    }
    if (best) { left.delete(best); moved.push({ ...g, to: best.at }); } else stay.push(g);
  }
  return { old: gone.area, now: fresh.area, hidden: [gone.hidden, fresh.hidden], gone: stay, fresh: [...left], moved };
}

function soup(open: OpenPack, solid: boolean): Soup {
  const p = open.pack, home = new Map<number, number>(), jobs: { mesh: Mesh; xf: Float32Array | null; space: string; material?: Material }[] = []; let plants = 0, n = 0;
  const where = (space: number, mover?: number): string => p.spaces[space].name + (mover === undefined || mover < 0 ? '' : `, on ${p.movers[mover].name}`);
  for (const g of p.instances) {
    if (!home.has(g.mesh)) home.set(g.mesh, g.space); if (solid) continue;
    const mesh = p.meshes[g.mesh], many = g.xf.n * mesh.idx.n; if (g.kind === 'plant' || mesh.leaves) { plants += many / 3; continue; }
    jobs.push({ mesh, xf: open.f32(g.xf, 12), space: where(g.space, g.mover), material: p.materials[g.material] }); n += many / 3;
  }
  if (solid) for (const c of p.colliders) {
    const g = c.instances === undefined ? null : p.instances[c.instances], mesh = p.meshes[c.mesh];
    jobs.push({ mesh, xf: g ? open.f32(g.xf, 12) : null, space: where(g?.space ?? home.get(c.mesh) ?? 0, c.mover ?? g?.mover) }); n += (g ? g.xf.n : 1) * mesh.idx.n / 3;
  }
  const out: Soup = { at: new Float64Array(n * 9), of: new Int32Array(n), front: new Uint8Array(n), n, owners: [], plants }; let t = 0;
  for (const { mesh, xf, space, material } of jobs) {
    const pos = open.f32(mesh.pos, 3), idx = open.u32(mesh.idx), who = out.owners.push({ mesh: mesh.name, material: material?.name ?? 'solid', space }) - 1, one = material?.side === 'front' ? 1 : 0;
    for (let i = 0; i < (xf ? xf.length / 12 : 1); i++) {
      const m = xf ? xf.subarray(i * 12, i * 12 + 12) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
      // (a mirrored copy is drawn with its triangles turned round)
      const turned = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]) < 0;
      for (let k = 0; k < idx.length; k += 3, t++) {
        out.of[t] = who; out.front[t] = one;
        for (let c = 0; c < 3; c++) { const v = idx[k + (turned && c ? 3 - c : c)] * 3, x = pos[v], y = pos[v + 1], z = pos[v + 2]; for (let r = 0; r < 3; r++) out.at[t * 9 + c * 3 + r] = m[r * 4] * x + m[r * 4 + 1] * y + m[r * 4 + 2] * z + m[r * 4 + 3]; }
      }
    }
  }
  return out;
}

/** Puts points on every triangle of `a` and looks for a surface of the other pack near each. What is buried in its own pack is only added up. */
function missing(a: Soup, own: Finder, other: Finder, only?: RegExp): { area: number; hidden: number; spots: Spot[] } {
  const lost: { p: Vec; area: number; of: number }[] = [], meant = a.owners.map((o) => !only || only.test(`${o.mesh}, ${o.material}`)); let area = 0, hidden = 0;
  const p: Vec = [0, 0, 0], n: Vec = [0, 0, 0];
  for (let t = 0; t < a.n; t++) {
    if (!meant[a.of[t]]) continue; const T = a.at.subarray(t * 9, t * 9 + 9), size = normal(T, n) / 2; if (!(size > 0)) continue; area += size;
    const many = Math.min(MOST, Math.ceil(size / EACH)), who = a.owners[a.of[t]];
    for (let i = 0; i < many; i++) {
      let u = 1 / 3, v = 1 / 3; if (many > 1) { u = (i + .5) / many; v = (i * .618033988749895) % 1; if (u + v > 1) { u = 1 - u; v = 1 - v; } }
      for (let r = 0; r < 3; r++) p[r] = T[r] + (T[3 + r] - T[r]) * u + (T[6 + r] - T[r]) * v;
      const facing = a.front[t] ? n : null; if (other.near(who.space, p, facing)) continue;
      if (own.buried(who.space, p, facing)) hidden += size / many; else lost.push({ p: [...p], area: size / many, of: a.of[t] });
    }
  }
  return { area, hidden, spots: gathered(lost, a) };
}

/** Lost points close to each other, in one space and of one material, are one spot. */
function gathered(lost: { p: Vec; area: number; of: number }[], a: Soup): Spot[] {
  const up = lost.map((_, i) => i), cells = new Map<string, number>(), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const cell = (i: number, x = 0, y = 0, z = 0): string => { const { p, of } = lost[i], o = a.owners[of]; return `${o.space} ${o.material} ${Math.floor(p[0] / APART) + x} ${Math.floor(p[1] / APART) + y} ${Math.floor(p[2] / APART) + z}`; };
  for (let i = 0; i < lost.length; i++) { const k = cell(i), j = cells.get(k); if (j === undefined) cells.set(k, i); else up[root(i)] = root(j); }
  for (const i of [...cells.values()]) for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const j = cells.get(cell(i, x, y, z)); if (j !== undefined) up[root(i)] = root(j); }
  const all = new Map<number, { area: number; lo: Vec; hi: Vec; by: Map<number, number> }>();
  lost.forEach(({ p, area, of }, i) => {
    const r = root(i); let s = all.get(r); if (!s) all.set(r, (s = { area: 0, lo: [...p], hi: [...p], by: new Map() }));
    s.area += area; s.by.set(of, (s.by.get(of) ?? 0) + area); for (let k = 0; k < 3; k++) { s.lo[k] = Math.min(s.lo[k], p[k]); s.hi[k] = Math.max(s.hi[k], p[k]); }
  });
  return [...all.values()].sort((x, y) => y.area - x.area).map(({ area, lo, hi, by }) => ({ area, ...a.owners[[...by].sort((x, y) => y[1] - x[1])[0][0]], at: lo.map((v, k) => (v + hi[k]) / 2) as Vec, size: lo.map((v, k) => hi[k] - v) as Vec }));
}

interface Finder {
  /** Is there a surface within reach of a point, in the same space? With `facing`, one that is seen from the same side. */
  near(space: string, p: Vec, facing: Vec | null): boolean;
  /** Does every way out of this point end at a surface close by? With `facing`, only the ways on that side count. */
  buried(space: string, p: Vec, facing: Vec | null): boolean;
}
function finder(b: Soup, within: number): Finder {
  const names = new Map<string, number>(), space = b.owners.map((o) => { let i = names.get(o.space); if (i === undefined) names.set(o.space, (i = names.size)); return i; });
  const SLOTS = 1 << 22, slot = (s: number, x: number, y: number, z: number): number => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(s + 1, 49979687)) & (SLOTS - 1);
  const n: Vec = [0, 0, 0], halfway = CELL * Math.sqrt(3) / 2 + within;
  /** Every cell a triangle may matter to. */
  const each = (t: number, use: (slot: number) => void): void => {
    const T = b.at.subarray(t * 9, t * 9 + 9), lo = [0, 0, 0], hi = [0, 0, 0], l = normal(T, n), s = space[b.of[t]];
    for (let r = 0; r < 3; r++) { lo[r] = Math.floor((Math.min(T[r], T[3 + r], T[6 + r]) - within) / CELL); hi[r] = Math.floor((Math.max(T[r], T[3 + r], T[6 + r]) + within) / CELL); }
    const wide = (hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1) > 8 && l > 0;
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
      if (wide && Math.abs(((x + .5) * CELL - T[0]) * n[0] + ((y + .5) * CELL - T[1]) * n[1] + ((z + .5) * CELL - T[2]) * n[2]) > halfway) continue;
      use(slot(s, x, y, z));
    }
  };
  const from = new Uint32Array(SLOTS + 1); for (let t = 0; t < b.n; t++) each(t, (k) => { from[k + 1]++; });
  for (let i = 0; i < SLOTS; i++) from[i + 1] += from[i];
  const fill = from.slice(0, SLOTS), list = new Uint32Array(from[SLOTS]); for (let t = 0; t < b.n; t++) each(t, (k) => { list[fill[k]++] = t; });
  const reach = within * within, m: Vec = [0, 0, 0];
  const near = (name: string, p: Vec, facing: Vec | null): boolean => {
    const s = names.get(name); if (s === undefined) return false;
    const k = slot(s, Math.floor(p[0] / CELL), Math.floor(p[1] / CELL), Math.floor(p[2] / CELL));
    for (let i = from[k]; i < from[k + 1]; i++) {
      const t = list[i], T = b.at.subarray(t * 9, t * 9 + 9); if (space[b.of[t]] !== s || away(T, p) > reach) continue;
      if (facing && b.front[t] && normal(T, m) > 0 && m[0] * facing[0] + m[1] * facing[1] + m[2] * facing[2] <= 0) continue;
      return true;
    }
    return false;
  };
  const rays = Array.from({ length: RAYS }, (_, i): Vec => { const y = 1 - (i + .5) * 2 / RAYS, r = Math.sqrt(1 - y * y); return [r * Math.cos(i * 2.399963), y, r * Math.sin(i * 2.399963)]; });
  const buried = (name: string, p: Vec, facing: Vec | null): boolean => {
    const s = names.get(name)!;
    const free = (d: Vec): boolean => {
      let last = -1;
      for (let far = 0; far <= OPEN; far += CELL / 4) {
        const k = slot(s, Math.floor((p[0] + d[0] * far) / CELL), Math.floor((p[1] + d[1] * far) / CELL), Math.floor((p[2] + d[2] * far) / CELL)); if (k === last) continue; last = k;
        for (let i = from[k]; i < from[k + 1]; i++) if (space[b.of[list[i]]] === s && meets(b.at.subarray(list[i] * 9, list[i] * 9 + 9), p, d)) return false;
      }
      return true;
    };
    return !rays.some((d) => (!facing || d[0] * facing[0] + d[1] * facing[1] + d[2] * facing[2] > .05) && free(d));
  };
  return { near, buried };
}

/** Does a ray meet a triangle, from 1 cm away up to `OPEN`? */
function meets(T: Float64Array, p: Vec, d: Vec): boolean {
  const ux = T[3] - T[0], uy = T[4] - T[1], uz = T[5] - T[2], vx = T[6] - T[0], vy = T[7] - T[1], vz = T[8] - T[2], hx = d[1] * vz - d[2] * vy, hy = d[2] * vx - d[0] * vz, hz = d[0] * vy - d[1] * vx, det = ux * hx + uy * hy + uz * hz;
  if (Math.abs(det) < 1e-12) return false; const x = p[0] - T[0], y = p[1] - T[1], z = p[2] - T[2], s = (x * hx + y * hy + z * hz) / det; if (s < 0 || s > 1) return false;
  const qx = y * uz - z * uy, qy = z * ux - x * uz, qz = x * uy - y * ux, t = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (t < 0 || s + t > 1) return false;
  const far = (vx * qx + vy * qy + vz * qz) / det; return far > .01 && far < OPEN;
}

/** Sets the way a triangle faces and gives twice its area. */
function normal(T: Float64Array, out: Vec): number {
  const ax = T[3] - T[0], ay = T[4] - T[1], az = T[5] - T[2], bx = T[6] - T[0], by = T[7] - T[1], bz = T[8] - T[2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.sqrt(x * x + y * y + z * z);
  out[0] = x / (l || 1); out[1] = y / (l || 1); out[2] = z / (l || 1); return l;
}

/** Squared metres from a point to a triangle. */
function away(T: Float64Array, p: Vec): number {
  const ux = T[3] - T[0], uy = T[4] - T[1], uz = T[5] - T[2], vx = T[6] - T[0], vy = T[7] - T[1], vz = T[8] - T[2], x = p[0] - T[0], y = p[1] - T[1], z = p[2] - T[2];
  const at = (s: number, t: number): number => (x - ux * s - vx * t) ** 2 + (y - uy * s - vy * t) ** 2 + (z - uz * s - vz * t) ** 2;
  const uu = ux * ux + uy * uy + uz * uz, vv = vx * vx + vy * vy + vz * vz, uv = ux * vx + uy * vy + uz * vz, pu = ux * x + uy * y + uz * z, pv = vx * x + vy * y + vz * z, whole = uu * vv - uv * uv;
  if (whole > 0) { const s = (pu * vv - pv * uv) / whole, t = (pv * uu - pu * uv) / whole; if (s >= 0 && t >= 0 && s + t <= 1) return at(s, t); }
  const clamp = (q: number): number => Math.min(1, Math.max(0, q)), s = clamp(uu ? pu / uu : 0), t = clamp(vv ? pv / vv : 0), ww = uu + vv - 2 * uv, w = clamp(ww ? (pv - pu + uu - uv) / ww : 0);
  return Math.min(at(s, 0), at(0, t), at(1 - w, w));
}
