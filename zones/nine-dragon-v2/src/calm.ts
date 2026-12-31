// A plain far shape for a block of houses that would vanish: its own large faces, with their openings, their corners and so their colours, without all that is small or can't be seen from outside. So nothing changes in the
// moment when it takes over. A floor by itself is a few huge triangles. Past 240 m the engine draws a thing by the colours of its corner points alone, and on those a red corner by a lamp smears over the whole house. So a floor
// is laid out in cells, and like cells become one rectangle with four corners of its own: next to it another one begins, and nothing can run. Each ends where the floor really ends, not at the cell.
// Both wear what the block wears, so the cook paints their corners by the same shader.
import { BufferAttribute, BufferGeometry, Mesh, Vector3, type Material, type Object3D } from 'three';
import { castsShadow, far, solid, throwsShade, ZoneError } from '@engine2/sdk';
import { LEAVES } from './convert.ts';
import { blockGoes } from './leaves.ts';

/** m: the side of a cell, 7 dots at 240 m; how long a rectangle gets, so that light along it still shows; and how far two layers in one cell lie apart before they count as two.
 *  `shades`: so many steps from dark to bright are each one colour. m2: a smaller face or rectangle is left out, `lamp` for what glows. `each`: and so is a face that bends and whose triangles show less than this apiece; at twice as much whole walls of rock would go */
export const CALM = { cell: 1, long: 6, apart: 1, shades: 4, least: 2, lamp: .03, each: .2 } as const;
/** m2 that a cell has to show, or it is left out: under two dots by two */
const LEAST = .08;
/** What faces further off its axis than this (the cosine) stays the triangle it is, from so many m2 on */
const STRAIGHT = .985, ASKEW = .5;
/** rays round a cell: one that none of them leaves is never seen */
const RAYS = 40;
type V3 = [number, number, number];
interface Cell { axis: number; side: number; at: V3; /** m2 that it shows */ area: number; deep: number; lo: [number, number]; hi: [number, number]; /** the source triangle that shows most of it, and how much */ of: number; most: number; look: string; /** which of the makings in its cell it is; empty if a cell has only one */ kind: string }

/** the part of a flat shape on one side of a line: `sign` * (p[a] - v) >= 0 */
function cut(p: V3[], a: 0 | 1, v: number, sign: 1 | -1): V3[] {
  const out: V3[] = []; for (let i = 0; i < p.length; i++) {
    const q = p[i]!, r = p[(i + 1) % p.length]!, d = (q[a] - v) * sign, e = (r[a] - v) * sign; if (d >= 0) out.push(q);
    if (d >= 0 !== e >= 0) { const t = d / (d - e); out.push([q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t, q[2] + (r[2] - q[2]) * t]); }
  } return out;
}
const areaOf = (p: readonly V3[]): number => { let s = 0; for (let i = 1; i + 1 < p.length; i++) s += (p[i]![0] - p[0]![0]) * (p[i + 1]![1] - p[0]![1]) - (p[i]![1] - p[0]![1]) * (p[i + 1]![0] - p[0]![0]); return Math.abs(s) / 2; };
const AROUND: readonly V3[] = Array.from({ length: RAYS }, (_, i) => { const y = 1 - 2 * (i + .5) / RAYS, w = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * w, y, Math.sin(a) * w]; });

/** The plain shape of `g`. `numbers`: what of its attributes has to be alike in one rectangle, apart from its colour (a number that says what a wall is made of). */
export function calm(g: BufferGeometry, numbers: readonly string[] = ['aCode'], size: { cell: number; long: number; /** things of two makings in one cell both stay: a small window before its wall */ both?: boolean; /** m2: a smaller rectangle is left out */ least?: number; /** so many steps from dark to bright count as one colour each */ shades?: number; /** told: m2 that are drawn, and m2 left out */ told?: { drawn: number; left: number } } = { cell: 1, long: 6 }): BufferGeometry {
  const C = size.cell, P = g.getAttribute('position'), index = g.index!, names = Object.keys(g.attributes), like = numbers.filter((n) => g.hasAttribute(n)).map((n) => g.getAttribute(n)), colour = g.getAttribute('color');
  const cells = new Map<string, Cell>(), askew: number[] = [], corner = (i: number): V3 => [P.getX(i), P.getY(i), P.getZ(i)];
  const kindOf = (i: number): string => like.map((a) => a.getX(i)).join(' ');
  const lookOf = (i: number): string => `${kindOf(i)} ${colour ? [0, 1, 2].map((k) => Math.round(Math.sqrt(Math.max(0, colour.getComponent(i, k))) * (size.shades ?? 6))).join(' ') : ''}`;
  for (let t = 0; t < index.count; t += 3) {
    const v = [corner(index.getX(t)), corner(index.getX(t + 1)), corner(index.getX(t + 2))] as const, e = [0, 1, 2].map((k) => v[1][k]! - v[0][k]!) as V3, f = [0, 1, 2].map((k) => v[2][k]! - v[0][k]!) as V3;
    const n: V3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n); if (l < 1e-8) continue;
    const axis = [0, 1, 2].reduce((a, b) => (Math.abs(n[b]!) > Math.abs(n[a]!) ? b : a)), side = n[axis]! > 0 ? 1 : -1, u = (axis + 1) % 3, w = (axis + 2) % 3;
    if (Math.abs(n[axis]!) / l < STRAIGHT && l / 2 >= ASKEW) { askew.push(t); continue; }
    const flat = v.map((p) => [p[u]!, p[w]!, p[axis]!] as V3), look = lookOf(index.getX(t)), kind = size.both ? kindOf(index.getX(t)) : '', from = [0, 1].map((k) => Math.floor(Math.min(...flat.map((p) => p[k]!)) / C)), to = [0, 1].map((k) => Math.floor(Math.max(...flat.map((p) => p[k]!)) / C));
    for (let i = from[0]!; i <= to[0]!; i++) {
      const strip = cut(cut(flat, 0, i * C, 1), 0, (i + 1) * C, -1); if (strip.length < 3) continue;
      for (let j = from[1]!; j <= to[1]!; j++) {
        const part = cut(cut(strip, 1, j * C, 1), 1, (j + 1) * C, -1), area = part.length < 3 ? 0 : areaOf(part); if (area < 1e-6) continue;
        const deep = part.reduce((s, p) => s + p[2], 0) / part.length, at: V3 = [0, 0, 0]; at[axis] = Math.floor(deep / CALM.apart - side * 1e-3); at[u] = i; at[w] = j;
        const key = `${axis} ${side} ${at.join(' ')} ${kind}`; let c = cells.get(key); if (!c) cells.set(key, c = { axis, side, at, area: 0, deep: 0, lo: [Infinity, Infinity], hi: [-Infinity, -Infinity], of: t, most: 0, look, kind });
        c.area += area; c.deep += deep * area; for (const p of part) for (const k of [0, 1] as const) { c.lo[k] = Math.min(c.lo[k], p[k]); c.hi[k] = Math.max(c.hi[k], p[k]); } if (area > c.most) { c.most = area; c.of = t; c.look = look; }
      }
    }
  }
  // what nobody sees from outside goes
  const place = (p: readonly number[]): string => p.join(' '), wall = new Set<string>(), low = [Infinity, Infinity, Infinity], top = [-Infinity, -Infinity, -Infinity];
  for (const [k, c] of cells) { if (c.area < LEAST) { cells.delete(k); continue; } c.deep /= c.area; const q = [...c.at]; q[c.axis] = Math.floor((c.deep - c.side * .01) / C); if (c.area > .7 * C * C) wall.add(place(q)); for (let a = 0; a < 3; a++) { low[a] = Math.min(low[a]!, q[a]!); top[a] = Math.max(top[a]!, q[a]!); } }
  const seen = (c: Cell): boolean => {
    const from = c.at.map((v) => (v + .5) * C); from[c.axis] = c.deep + c.side * .55 * C;
    return AROUND.some((d) => { if (d[c.axis]! * c.side <= .05) return false; for (let s = 0; ; s += .7) { const q = from.map((v, a) => Math.floor(v / C + d[a]! * s)); if (q.some((v, a) => v < low[a]! || v > top[a]!)) return true; if (s > 0 && wall.has(place(q))) return false; } });
  };
  // like cells side by side become one
  const layers = new Map<string, Map<string, Cell>>(); for (const c of cells.values()) if (seen(c)) { const k = `${c.axis} ${c.side} ${c.at[c.axis]} ${c.kind}`; let l = layers.get(k); if (!l) layers.set(k, l = new Map()); l.set(`${c.at[(c.axis + 1) % 3]} ${c.at[(c.axis + 2) % 3]}`, c); }
  const out = new Map(names.map((n) => [n, [] as number[]])), idx: number[] = [], many = Math.max(1, Math.round(size.long / C)); let points = 0;
  const say = (name: string, v: readonly number[]): void => { out.get(name)!.push(...v); };
  for (const l of layers.values()) {
    const list = [...l.values()].sort((a, b) => { const u = (a.axis + 1) % 3, w = (a.axis + 2) % 3; return a.at[u]! - b.at[u]! || a.at[w]! - b.at[w]!; });
    for (const c of list) {
      const { axis, side } = c, u = (axis + 1) % 3, w = (axis + 2) % 3, i0 = c.at[u]!, j0 = c.at[w]!; if (l.get(`${i0} ${j0}`) !== c) continue;
      // (a cell joins if it looks alike and nothing is open between them: it is full up to the edge they share)
      const joins = (i: number, j: number, a: 0 | 1): boolean => { const q = l.get(`${i} ${j}`), before = l.get(a ? `${i} ${j - 1}` : `${i - 1} ${j}`); return !!q && !!before && q.look === c.look && Math.abs(q.deep - c.deep) < .3 && q.lo[a] - before.hi[a] < .05; };
      let b = 1; while (b < many && joins(i0, j0 + b, 1)) b++; let a = 1; while (a < many && Array.from({ length: b }, (_, j) => joins(i0 + a, j0 + j, 0)).every(Boolean)) a++;
      const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]; let area = 0, deep = 0, lead = c;
      for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { const k = `${i0 + i} ${j0 + j}`, q = l.get(k)!; l.delete(k); area += q.area; deep += q.deep * q.area; if (q.most > lead.most) lead = q; for (const m of [0, 1] as const) { lo[m] = Math.min(lo[m]!, q.lo[m]); hi[m] = Math.max(hi[m]!, q.hi[m]); } }
      if (size.told) size.told[area < (size.least ?? 0) ? 'left' : 'drawn'] += area; if (area < (size.least ?? 0)) continue;
      // What it wears is its leading triangle's, carried on to the rectangle's corners, but never past what that triangle has itself
      const v = [0, 1, 2].map((k) => index.getX(lead.of + k)), p = v.map(corner), d = (p[1]![u]! - p[0]![u]!) * (p[2]![w]! - p[0]![w]!) - (p[1]![w]! - p[0]![w]!) * (p[2]![u]! - p[0]![u]!), first = points;
      for (const [x, y] of [[lo[0]!, lo[1]!], [hi[0]!, lo[1]!], [hi[0]!, hi[1]!], [lo[0]!, hi[1]!]] as const) {
        const s = ((x - p[0]![u]!) * (p[2]![w]! - p[0]![w]!) - (y - p[0]![w]!) * (p[2]![u]! - p[0]![u]!)) / d, r = ((p[1]![u]! - p[0]![u]!) * (y - p[0]![w]!) - (p[1]![w]! - p[0]![w]!) * (x - p[0]![u]!)) / d;
        for (const name of names) {
          if (name === 'position') { const q = [0, 0, 0]; q[axis] = deep / area; q[u] = x; q[w] = y; say(name, q); continue; } if (name === 'normal') { const q = [0, 0, 0]; q[axis] = side; say(name, q); continue; }
          const at = g.getAttribute(name); say(name, Array.from({ length: at.itemSize }, (_, k) => { const o = v.map((i) => at.getComponent(i, k)), z = o[0]! + (o[1]! - o[0]!) * s + (o[2]! - o[0]!) * r; return name === 'uv' ? z : Math.min(Math.max(...o), Math.max(Math.min(...o), z)); }));
        } points++;
      }
      idx.push(...(side > 0 ? [first, first + 1, first + 2, first, first + 2, first + 3] : [first, first + 2, first + 1, first, first + 3, first + 2]));
    }
  }
  for (const t of askew) for (let k = 0; k < 3; k++) { const i = index.getX(t + k); for (const name of names) { const at = g.getAttribute(name); say(name, Array.from({ length: at.itemSize }, (_, q) => at.getComponent(i, q))); } idx.push(points++); }
  const made = new BufferGeometry(); for (const [name, list] of out) made.setAttribute(name, new BufferAttribute(new Float32Array(list), g.getAttribute(name).itemSize)); made.setIndex(idx); return made;
}

/** How alike the cook wants the two boxes: no side further off than this share of the box, and over half of the space in common (crates/cook/src/stand_ins.rs has .4 and .5) */
const ALIKE = { off: .38, shared: .55 } as const;
const boxOf = (g: BufferGeometry): number[] => { g.computeBoundingBox(); const b = g.boundingBox!; return [...b.min.toArray(), ...b.max.toArray()]; };
const alike = (a: readonly number[], b: readonly number[]): boolean => [0, 1, 2].every((k) => Math.max(Math.abs(a[k]! - b[k]!), Math.abs(a[k + 3]! - b[k + 3]!)) <= ALIKE.off * Math.max(b[k + 3]! - b[k]!, 1e-3)) && [0, 1, 2].reduce((r, k) => r * Math.max(a[k + 3]! - a[k]!, .01) / Math.max(b[k + 3]! - b[k]!, .01), 1) > ALIKE.shared;
/** The cosine up to which two triangles that share a corner are one face: a wall of rock bends */
const BENT = .8;
/** m2 from which a face in one plane is a wall, and stays however small its triangles are */
const WALL = 12;
/** m: a round thing that is so broad two ways is a body and no pipe; m2: unless its triangles are finer than this on the mean */
const BODY = 1.5, FINEST = .04;
/** A cable that a house hangs on: m from end to end at least, how thick, more triangles than anything straight has, and how much further out its skin lies in the far shape. 28 cm become 42: one dot at 710 m and not at 475 on a computer, and where the far shape takes over, at 176 to 222 m, a dot more */
const ROPE = { long: 20, thick: [.2, .5], straight: 64, grows: .07 } as const;
/** and up to which they lie in one plane */
const FLAT = .9995;
/** The large faces of `g` as they are, with their openings and their corners. One goes if it is smaller than `least` m2, if it bends and its triangles show less than `each` m2 apiece (a pipe, a lantern, a railing), or if nobody sees it from outside. `ropes`: the cables that the house hangs on get thicker, or it floats. Nothing else is moved, not by a centimetre: behind a wall's face its lamps' light
 *  is gone, and as these are the same triangles as the block's, in the same colours, nothing shows where both are there. */
export function sift(g: BufferGeometry, least: number, each = 0, ropes = false): BufferGeometry {
  const P = g.getAttribute('position'), X = g.index!, many = X.count / 3, up = Int32Array.from({ length: many }, (_, t) => t), area = new Float64Array(many), norm: V3[] = [], first = new Map<string, number[]>();
  const find = (t: number): number => { while (up[t] !== t) t = up[t] = up[up[t]!]!; return t; }, corner = (t: number, k: number): V3 => { const i = X.getX(t * 3 + k); return [P.getX(i), P.getY(i), P.getZ(i)]; }, less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const wall = new Map<string, number>(), key = (p: readonly number[]): string => `${Math.floor(p[0]!)} ${Math.floor(p[1]!)} ${Math.floor(p[2]!)}`, look: [number, V3][] = [];
  for (let t = 0; t < many; t++) {
    const v = [corner(t, 0), corner(t, 1), corner(t, 2)] as const, e = less(v[1], v[0]), f = less(v[2], v[0]), c: V3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...c); area[t] = l / 2; const n: V3 = l < 1e-9 ? [0, 1, 0] : [c[0] / l, c[1] / l, c[2] / l]; norm.push(n); if (l < 1e-9) continue;
    for (const q of v) { const at = q.map((w) => Math.round(w * 50)).join(' '), l = first.get(at); if (l) l.push(t); else first.set(at, [t]); }
    // (points all over it: they say which cells of a metre are wall, and from some of them one looks out)
    const m = Math.min(60, Math.ceil(Math.max(Math.hypot(...e), Math.hypot(...f), Math.hypot(...less(v[2], v[1]))) / .6)), share = area[t]! / (m * m);
    for (let i = 0; i < m; i++) for (let j = 0; j < m - i; j++) for (const d of i + j + 1 < m ? [1, 2] : [1]) { const x = (i + d / 3) / m, y = (j + d / 3) / m, q = v[0].map((o, a) => o + e[a]! * x + f[a]! * y) as V3, k = key(q.map((o, a) => o - n[a]! * .02)); wall.set(k, (wall.get(k) ?? 0) + share); if (d === 1 && (i * 7 + j) % 3 === 0) look.push([t, q]); }
  }
  // What lies in one plane is a face by itself: a wall is one, whatever small things hang on it. What is left then may join as one that bends
  const faces = new Float64Array(many), count = new Uint32Array(many), flat = new Uint8Array(many), join = (least: number): void => { for (const l of first.values()) for (let i = 1; i < l.length; i++) for (let k = 0; k < i; k++) { const a = l[i]!, b = l[k]!, n = norm[a]!, m = norm[b]!; if (!flat[a] && !flat[b] && n[0] * m[0] + n[1] * m[1] + n[2] * m[2] >= least) up[find(a)] = find(b); } };
  const add = (): void => { faces.fill(0); count.fill(0); for (let t = 0; t < many; t++) { const r = find(t); faces[r]! += area[t]!; count[r]!++; } };
  join(FLAT); add(); for (let t = 0; t < many; t++) { const r = find(t); if (faces[r]! >= least && (faces[r]! >= WALL || faces[r]! >= count[r]! * each)) flat[t] = 1; } join(BENT); add();
  // What is round and broad two ways is a body and stays, however small its triangles are: the copper teapot on a roof, a parasol's top. A pipe is long one way only
  const ends = new Map<number, number[]>(); for (let t = 0; t < many; t++) if (!flat[t]) { const r = find(t); let b = ends.get(r); if (!b) ends.set(r, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); for (let k = 0; k < 3; k++) { const p = corner(t, k); for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a]!, p[a]!); b[a + 3] = Math.max(b[a + 3]!, p[a]!); } } }
  const body = (r: number): boolean => { const b = ends.get(r); return !!b && [0, 1, 2].filter((a) => b[a + 3]! - b[a]! >= BODY).length > 1 && faces[r]! >= count[r]! * FINEST; };
  // (the sides of a cable meet too sharply to be one face that bends: here all that touches is one)
  const tied = new Uint8Array(many); if (ropes) {
    const to = Int32Array.from({ length: many }, (_, t) => t), root = (t: number): number => { while (to[t] !== t) t = to[t] = to[to[t]!]!; return t; }; for (const l of first.values()) for (let i = 1; i < l.length; i++) to[root(l[i]!)] = root(l[0]!);
    const parts = new Map<number, { many: number; m2: number; b: number[] }>(); for (let t = 0; t < many; t++) { const r = root(t); let q = parts.get(r); if (!q) parts.set(r, q = { many: 0, m2: 0, b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }); q.many++; q.m2 += area[t]!; for (let k = 0; k < 3; k++) corner(t, k).forEach((v, a) => { q.b[a] = Math.min(q.b[a]!, v); q.b[a + 3] = Math.max(q.b[a + 3]!, v); }); }
    for (let t = 0; t < many; t++) { const { many: n, m2, b } = parts.get(root(t))!, long = Math.hypot(b[3]! - b[0]!, b[4]! - b[1]!, b[5]! - b[2]!), thick = m2 / (Math.PI * long); if (n > ROPE.straight && long >= ROPE.long && thick >= ROPE.thick[0] && thick <= ROPE.thick[1]) tied[t] = 1; }
  }
  const OUT = 1.05; // (m: out of the cell that the face itself is wall in)
  const seen = new Uint8Array(many), [x0, y0, z0, x1, y1, z1] = boxOf(g) as [number, number, number, number, number, number];
  for (const [t, q] of look) {
    const r = find(t), n = norm[t]!; if (seen[r] || faces[r]! < least || !flat[t] && faces[r]! < count[r]! * each && !body(r)) continue;
    if (AROUND.some((d) => { if (d[0] * n[0] + d[1] * n[1] + d[2] * n[2] < .05) return false; for (let s = 0; ; s += .7) { const p = [q[0] + n[0] * OUT + d[0] * s, q[1] + n[1] * OUT + d[1] * s, q[2] + n[2] * OUT + d[2] * s] as const; if (p[0] < x0 - .5 || p[1] < y0 - .5 || p[2] < z0 - .5 || p[0] > x1 + .5 || p[1] > y1 + .5 || p[2] > z1 + .5) return true; if ((wall.get(key(p)) ?? 0) > .5) return false; } })) seen[r] = 1;
  }
  const to = new Map<number, number>(), idx: number[] = []; for (let t = 0; t < many; t++) if (area[t]! > 1e-6 && (seen[find(t)] || tied[t])) for (let k = 0; k < 3; k++) { const i = X.getX(t * 3 + k); let o = to.get(i); if (o === undefined) to.set(i, o = to.size); idx.push(o); }
  const made = new BufferGeometry(), old = [...to.keys()]; for (const name of Object.keys(g.attributes)) { const a = g.getAttribute(name), w = a.itemSize, d = new Float32Array(old.length * w); old.forEach((i, o) => { for (let k = 0; k < w; k++) d[o * w + k] = a.getComponent(i, k); }); made.setAttribute(name, new BufferAttribute(d, w)); }
  if (ropes) { const p = made.getAttribute('position'), n = made.getAttribute('normal'), done = new Set<number>(); for (let t = 0; t < many; t++) if (tied[t]) for (let k = 0; k < 3; k++) { const o = to.get(X.getX(t * 3 + k)); if (o === undefined || done.has(o)) continue; done.add(o); p.setXYZ(o, p.getX(o) + n.getX(o) * ROPE.grows, p.getY(o) + n.getY(o) * ROPE.grows, p.getZ(o) + n.getZ(o) * ROPE.grows); } }
  made.setIndex(idx); return made;
}
/** The plain shape of a block, or null if none is like it. Where small things make its box, smaller ones stay. A floor by itself gets rectangles: it is a few huge triangles, and those smear. */
export function plainOf(g: BufferGeometry, glows: boolean, ropes = false, /** m2: faces from here on, to begin with */ from: number = glows ? CALM.lamp : CALM.least): BufferGeometry | null {
  const whole = boxOf(g), floor = [0, 1, 2].some((k) => whole[k + 3]! - whole[k]! < .25);
  for (let least = from; least > .005; least /= 2) { const q = floor ? calm(g, ['aCode', 'aGlow', 'aWhat'], { ...CALM, least }) : sift(g, least, glows ? 0 : CALM.each * Math.min(1, least / CALM.least), ropes); if (q.index!.count && alike(boxOf(q), whole)) return q; } return null;
}
/** What the plain city wears. Some of its things have the same name as one of a district's */
const PLAIN: ReadonlySet<string | undefined> = new Set(['outer']);
const wears = (o: Object3D): string | undefined => ((o as Mesh).material as (Material & { shader?: { module: { name: string } } }) | undefined)?.shader?.module.name;
/** The look of the towers' walls (shaders/tower.ts). Each of its windows is a face of its own (src/towers.ts), and its blocks are boxes: nothing of it is too much for a far shape, and without the windows it would be a blank wall */
const TOWER = 'tower';
const windowless = (g: BufferGeometry): boolean => { const w = g.getAttribute('aWhat'), some = (is: (v: number) => boolean): boolean => !w || Array.from({ length: w.count }, (_, i) => w.getX(i) + 2048).some(is); return some((v) => (v & 15) === 1) && !(w && some((v) => (v & 512) > 0)); };
/** m: nearer than this two middles are one place, a little more than the cook counts */
const SAME = .005;
/** Gives each of these things its plain shape, from where it begins to leave. Asked last, when all stands. `whole`: the whole city is there, so each name has to be too. */
export function calmly(world: Object3D, names: readonly string[], whole = true, /** those that hang on ropes */ hang: ReadonlySet<string> = new Set(), /** an even plainer one beside it, `plainer NAME`, where that saves something: whoever weighs the pack takes one of the two out */ both = false): { things: number; before: number; after: number; bare: string[] } {
  const told = { things: 0, before: 0, after: 0, bare: [] as string[] }, by = new Map<string, Mesh[]>(); for (const o of world.children) if ((o as Mesh).isMesh && !PLAIN.has(wears(o))) { const l = by.get(o.name); if (l) l.push(o as Mesh); else by.set(o.name, [o as Mesh]); }
  // What stands in one place counts as one thing there, and its far shapes have to be whole when the first of it thins out: so each begins with the earliest.
  const spots = world.children.filter((o) => (o as Mesh).isMesh && !(o as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh && o.name.startsWith('once ')).map((o) => { const b = boxOf((o as Mesh).geometry), at = o.position.lengthSq() ? o.position.toArray() : [0, 1, 2].map((k) => (b[k]! + b[k + 3]!) / 2); return { at, thin: blockGoes(Math.hypot(b[3]! - b[0]!, b[4]! - b[1]!, b[5]! - b[2]!) / 2, LEAVES.block).thin }; });
  const firstAt = (x: number, y: number, z: number, thin: number): number => Math.min(thin, ...spots.filter(({ at }) => Math.abs(at[0]! - x) < SAME && Math.abs(at[1]! - y) < SAME && Math.abs(at[2]! - z) < SAME).map((s) => s.thin));
  for (const name of names) {
    const all = by.get(name) ?? []; if (!all.length && !whole) continue; if (all.length !== 1) throw new ZoneError(name, `it should get a plain far shape, and stands in the city ${all.length} times`, 'put the name of one thing into assets/calm.json, or take it out');
    const mesh = all[0]!, g = mesh.geometry as BufferGeometry, box = boxOf(g); if ((mesh as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh) throw new ZoneError(name, 'it should get a plain far shape, and is copies', 'take it out of assets/calm.json');
    const tower = wears(mesh) === TOWER; if (tower && windowless(g)) throw new ZoneError(name, 'its lit windows are painted by its shader, and from afar only the colours of its corners are left: a plain far shape of it is a blank wall before whatever has windows there', 'give its windows faces of their own, or take it out of assets/calm.json');
    // (as src/convert.ts and src/towers.ts have it. If those change and this doesn't, the cook stops and says so)
    const leaves = name.startsWith('towers ') ? { thin: LEAVES.block[0], gone: LEAVES.block[1] } : blockGoes(Math.hypot(box[3]! - box[0]!, box[4]! - box[1]!, box[5]! - box[2]!) / 2, LEAVES.block);
    // (the two have to stand at one place, and this one's origin is only moved into its middle by the SDK, later)
    if (!mesh.position.lengthSq()) { g.computeBoundingBox(); const mid = g.boundingBox!.getCenter(new Vector3()); g.translate(-mid.x, -mid.y, -mid.z); mesh.position.copy(mid); far(mesh, 'none', { thin: leaves.thin, gone: leaves.gone }); }
    const q = tower ? g.clone() : plainOf(g, wears(mesh) === 'glow', hang.has(name)); if (!q) { told.bare.push(name); continue; }
    const starts = tower ? leaves.thin : firstAt(...mesh.position.toArray(), leaves.thin);
    const stand = (q: BufferGeometry, as: string): void => { const m = new Mesh(q, mesh.material); m.name = `${as} ${name}`; m.position.copy(mesh.position); far(m, 'auto', { starts }); throwsShade(m, false); castsShadow(m, false); solid(m, false); /* (else it's solid as drawn: six main ways ended at such shapes) */ world.add(m); };
    stand(q, 'calm'); if (both && !tower) { const r = plainOf(g, wears(mesh) === 'glow', hang.has(name), wears(mesh) === 'glow' ? CALM.lamp * 4 : CALM.least * 4); if (r && r.index!.count < q.index!.count * .85) stand(r, 'plainer'); }
    told.things++; told.before += g.index!.count / 3; told.after += q.index!.count / 3;
  }
  return told;
}
