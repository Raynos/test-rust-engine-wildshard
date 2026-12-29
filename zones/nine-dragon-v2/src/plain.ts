// The plain city behind and between the districts: its boxes without the faces that nobody can see, its land, and its water.
import { edges, inside } from './edges.ts';
import { castsShadow, far, throwsShade } from '@engine2/sdk';
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Quaternion, Vector3, Group, type Material } from 'three';
import { Bin, WIDE } from './bin.ts';
import { DEEP } from './heaven.ts';
import { Boxes, later, LIFTS, waysOf } from './hidden.ts';
import { hasFronts, room, type City, type Solid } from './room.ts';
import { gates } from './gates.ts';
import { outside } from './outside.ts';
import { box, goesTill, isSimple, stand as put, type Simple } from './simple.ts';
import { simpler } from './simpler.ts';
import { sunk } from './sunk.ts';
import { ways } from './ways.ts';

export const PLAIN = ['aKind', 'aAcross', 'aUp', 'aOwn'] as const;
export type Part = 'home' | 'sign' | 'block' | 'land' | 'water';
export type Goes = (till: number) => Record<Part, Material>;
const BLOCK = 125, MIDDLE = 250;
/** axis, side, and the corners as seen from outside */
const FACES = ([[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]] as const).map(([axis, sign]) => {
  const u = (axis + 1) % 3, v = (axis + 2) % 3, corner = (a: number, b: number): [number, number, number] => { const p: [number, number, number] = [0, 0, 0]; p[axis] = sign; p[u] = a; p[v] = b; return p; };
  return { axis, sign, n: corner(0, 0), c: sign > 0 ? [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] : [corner(-1, -1), corner(-1, 1), corner(1, 1), corner(1, -1)] };
});
/** Where a corner of a wall stands on it, in windows: 0 at its left edge (the room's src/page/cells.ts, `windowAt`). */
function windowAt(b: Solid, side: boolean, high: boolean, many: number): number {
  const w = b.was; if (!w) return high ? many : 0; const { x, y, z, w: q } = b.rot ?? { x: 0, y: 0, z: 0, w: 1 }, dx = b.x - w.x, dy = b.y - w.y, dz = b.z - w.z;
  const from = side ? dx * 2 * (x * z + q * y) + dy * 2 * (y * z - q * x) + dz * (1 - 2 * (x * x + y * y)) : dx * (1 - 2 * (y * y + z * z)) + dy * 2 * (x * y + q * z) + dz * 2 * (x * z - q * y), half = side ? w.hz : w.hx;
  return Math.min(many, Math.max(0, Math.round(((from + (high ? 1 : -1) * (side ? b.hz : b.hx) + half) / (2 * half)) * many)));
}
/** the plain city's boxes, for `hidden` */
const DRAWN: ReadonlySet<string> = new Set(['lift car', 'awning', 'porch cloth', 'street stall', 'market stall', 'tent', 'lean-to', 'tin roof', 'hood', 'washing', 'pennant', 'cloth', 'air box', 'drum', 'tank', 'sign']);
/** the plain city's boxes, without those in whose place the room draws the real thing at every distance (assets/own.br: tools/the-city.ts): stalls, awnings, washing, tin, tanks, the cars of the lifts */
const boxesOf = (city: City): Solid[] => city.solids.filter((b) => b.nth === undefined || !DRAWN.has(city.kind(b)));
export function stand(city: City, boxes: Boxes): void { for (const b of [...boxesOf(city), ...ways(), ...outside(city)]) if (!b.hull) boxes.add(b.x, b.y, b.z, [b.hx, b.hy, b.hz], waysOf(b.rot)); }
/** The city's boxes that lose a face only because something of a district lies on it. The plain city is solid as it is drawn, and what lies there need not be solid: so people would sink in, or walk through its wall. `boxes`: the city's and the districts' */
export function opened(city: City, boxes: Boxes): Solid[] {
  const own = new Boxes(); stand(city, own); return boxesOf(city).filter((b) => { if (b.hull) return false; const w = waysOf(b.rot), h = [b.hx, b.hy, b.hz], way = (a: number, s: number): Vector3 => new Vector3(w[a * 3], w[a * 3 + 1], w[a * 3 + 2]).multiplyScalar(s);
    return [0, 1, 2].some((a) => [-1, 1].some((s) => { const n = way(a, s), u = (a + 1) % 3, v = (a + 2) % 3, P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => new Vector3(b.x, b.y, b.z).addScaledVector(n, h[a]!).add(way(u, p! * h[u]!)).add(way(v, q! * h[v]!))); return boxes.covers(P, n) && !own.covers(P, n); })); });
}
/** m: narrower than the first number, a box is gone by the second. The narrower of a box's two broad sides counts: that is what one sees of it. What is as broad as the last stays, and is the city from afar. */
const LEAVES = [[.5, 240], [1, 320], [1.4, 400], [1.8, 480], [2.4, 620], [3, 760], [4.2, 950], [6, 1500], [8, 2600]] as const;
/** m: what stays longer is no copy of its own: past that each would cost as much as eight in one mesh */
const COPIES = 400;
export const leavesAt = (size: readonly number[]): number => { const broad = [...size].sort((a, b) => a - b)[1]!; return LEAVES.find(([m]) => broad < m)?.[1] ?? 0; };
/** m: past this no painted part stays. In V2 they are gone by 112 m, and there a ledge 100 m long left at once, 2,400 dots wide: here each stays as long as anything of its thickness */
const LONGEST = 480;
/** m: V2 draws a painted part (`near`) only in the cells round the eye, 64 m on and up to 112 m behind, by where its own middle lies, and never in its far picture (its src/far/far.ts, `showsFar`). Its painters' own things end at 170 and its signs at 320, and are not among these boxes. */
const PAINTED = 112, SIGNS = 320, /** m: such parts are one body in cubes of this; what is longer is by itself, for its middle says when it goes */ CLOSE = 32;
export const endsAt = (city: City, b: Solid): number => { const own = leavesAt([b.hx * 2, b.hy * 2, b.hz * 2]); return !b.near ? own : isSign(city, b) ? SIGNS : Math.max(PAINTED, Math.min(own || LONGEST, LONGEST)); };
/** a sign a painter put up */
const isSign = (city: City, b: Solid): boolean => b.nth !== undefined && city.kind(b) === 'sign';
export const stays = (size: readonly number[]): boolean => !leavesAt(size);
/** Stairs: 66,000 of the city's boxes are steps, in 4,400 flights. Under each flight lies a ramp, through the inner corners of its steps, so that nobody sees it from near; the steps leave, and it stays. */
export function flights(all: readonly Solid[], isStep: (s: Solid) => boolean): { steps: Set<Solid>; ramps: Solid[] } {
  const steps = all.filter((b) => !b.hull && isStep(b)).sort((a, b) => a.nth! - b.nth!), found = new Set<Solid>(), ramps: Solid[] = []; let run: Solid[] = [];
  const goesOn = (b: Solid): boolean => { const a = run.at(-1)!, p = run.at(-2), up = Math.abs(b.y - a.y); return Math.hypot(b.x - a.x, b.z - a.z) < 1.2 && up > .02 && up < .5 && Math.abs(b.hx - a.hx) < .03 && Math.abs(b.hz - a.hz) < .03 && Math.abs(b.hy - a.hy) < .03 && (!p || Math.hypot(b.x - 2 * a.x + p.x, b.y - 2 * a.y + p.y, b.z - 2 * a.z + p.z) < .03); };
  const close = (): void => {
    if (run.length < 3) return; const [low, top] = run[0]!.y < run.at(-1)!.y ? [run[0]!, run.at(-1)!] : [run.at(-1)!, run[0]!], n = run.length - 1, far = Math.hypot(top.x - low.x, top.z - low.z), tread = far / n, rise = (top.y - low.y) / n; if (tread < .05) return;
    const dx = (top.x - low.x) / far, dz = (top.z - low.z) / far, m = waysOf(low.rot), reach = (x: number, z: number): number => Math.abs(m[0]! * x + m[2]! * z) * low.hx + Math.abs(m[6]! * x + m[8]! * z) * low.hz, wide = reach(-dz, dx) - .01, thick = Math.max(low.hy * 2 - rise - .02, .03), x = (low.x + top.x) / 2, y = (low.y + top.y) / 2, z = (low.z + top.z) / 2, hull: number[] = [];
    // from half a tread before the lowest step to half a tread behind the highest: there and at every seam between, its top is that of the step below
    for (let o = 0; o < 8; o++) { const on = (o & 1 ? 1 : -1) * (far + tread) / 2, off = (o & 4 ? 1 : -1) * wide; hull.push(dx * on - dz * off, low.hy - .01 - rise / 2 + on / tread * rise - (o & 2 ? 0 : thick), dz * on + dx * off); }
    run.forEach((s) => found.add(s)); const { rot, was, ...rest } = low; void rot; void was; ramps.push({ ...rest, x, y, z, hx: (far + tread) / 2, hy: thick / 2, hz: wide, hull });
  };
  for (const b of steps) { if (run.length && goesOn(b)) run.push(b); else { close(); run = [b]; } } close(); return { steps: found, ramps };
}
/** m: what stands in for a district lies so far before the district's own walls. Those stay to 222 m and lose their windows at 178, and in one plane with them they covered the painted ones */
const AHEAD = .08;
const partOf = (b: Solid): Part => { const kind = b.paint?.as ?? 0, surface = kind >= 16 && kind < 64 ? kind % 16 : -1; return kind >= 64 ? 'home' : b.paint?.board || surface === 8 || surface === 4 ? 'sign' : 'block'; };
/** Drawn as one of many copies of one box, in a mesh of its own beside the city's blocks: rails, posts, crates, steps */
const isCopy = (city: City, b: Solid): boolean => { const ends = endsAt(city, b); return partOf(b) === 'block' && !b.hull && isSimple([b.hx * 2, b.hy * 2, b.hz * 2]) && ends > 0 && ends <= COPIES && Math.abs(b.x) < 249 && Math.abs(b.z) < 249; };
/** hangs, and gives way */
const CLOTH: ReadonlySet<string> = new Set(['washing', 'pennant', 'cloth', 'porch cloth']);
/** Thin or small, and holds nobody: a bicycle is six bars. Solid in the room, but half of all boxes of its copies, and 2 MB in the file: people pass through them here. */
const SLIGHT: ReadonlySet<string> = new Set(['bicycle', 'pipe', 'cage', 'table', 'bracket', 'sign', 'awning', 'step edge', 'cornice', 'strut', 'wash rod', 'shelf', 'tube', 'light strip', 'lit panel', 'lantern', 'other']);
/** The plain city's boxes that are solid in the room, and that no solid drawing here has: its copies, and those in whose place the room's own things are drawn. Not the steps of a flight: people walk on its ramp. `all`: what is slight as well.
 * (The city for phones doesn't draw most of the copies: its file mustn't hold their boxes either, or people walk against what they don't see.) */
export function besides(city: City, all = false): Solid[] {
  const boxes = [...city.solids, ...ways()], kind = (b: Solid): string => (b.nth === undefined ? '' : city.kind(b)), { steps } = flights(boxesOf(city), (b) => kind(b) === 'step');
  return boxes.filter((b) => !b.hull && !steps.has(b) && !CLOTH.has(kind(b)) && (all || !SLIGHT.has(kind(b))) && (DRAWN.has(kind(b)) || isCopy(city, b)));
}
/** Boxes as walls, boards and blocks, without the faces that nobody can see. `as`: how their meshes' names begin */
function lay(city: City, some: readonly Solid[], into: Group, materials: Record<Part, Material>, /** what is gone by so many metres */ goes: Goes, boxes: Boxes, as: '' | 'far '): Record<string, number> {
  const { steps, ramps } = flights(some, (b) => b.nth !== undefined && city.kind(b) === 'step'), all = [...(as ? some.filter((b) => !steps.has(b)) : some), ...ramps], stairs = new Set(ramps), told: Record<string, number> = { boxes: all.length, faces: 0, hidden: 0, ramps: ramps.length };
  const paints = city.palette.map((v) => [v >> 16, (v >> 8) & 255, v & 255].map((x) => Math.min(.85, (x / 255) ** 2 * 1.2))), blocks = new Map<string, { part: Part; bin: Bin }>(), p = new Vector3(), n = new Vector3(), q = new Quaternion(), P = [0, 1, 2, 3].map(() => new Vector3());
  const small: Simple[] = [], spin = new Matrix4(), grow = new Matrix4();
  const lifts = later(all);
  all.forEach((b, no) => {
    const kind = b.paint?.as ?? 0, surface = kind >= 16 && kind < 64 ? kind % 16 : -1, part = partOf(b), mid = b.was ?? b, painted = part === 'home' && !hasFronts(city, b), own = (Math.abs(Math.round(mid.x * 7.3 + mid.y * 13.7 + mid.z * 5.9)) * 37) % 256;
    const size = [b.hx * 2, b.hy * 2, b.hz * 2] as const, ends = endsAt(city, b);
    if (isCopy(city, b)) {
      const dye = b.paint ? paints[b.paint.tint] ?? [.5, .5, .5] : [.4, .39, .35], fade = .92 + own / 256 * .16; q.set(b.rot?.x ?? 0, b.rot?.y ?? 0, b.rot?.z ?? 0, b.rot?.w ?? 1);
      const stands = kind % 16 === 0 && size[1] > .58 ? 1 : 0; small.push({ key: `block ${kind} ${stands}`, size, ...(b.near ? { till: Math.min(goesTill(size), ends) } : {}), tint: dye.map((v) => v * fade) as [number, number, number], matrix: spin.makeRotationFromQuaternion(q).setPosition(b.x, b.y, b.z).clone().multiply(grow.makeScale(...size)), shape: () => box(PLAIN, () => ({ colour: [1, 1, 1, 1], numbers: [kind, 0, stands, 60] })) }); return;
    }
    q.set(b.rot?.x ?? 0, b.rot?.y ?? 0, b.rot?.z ?? 0, b.rot?.w ?? 1); const goes = b.near ? ends : ends * (own % 2 ? 1 : .82) * (stairs.has(b) ? 2 : 1), wide = b.near ? CLOSE : BLOCK, keyOf = (part: Part): string => `${as}${b.out ? 'out ' : ''}${goes ? `till ${Math.round(goes)} ` : ''}${part} ${b.near && Math.max(...size) > CLOSE ? `alone ${no}` : [b.x, b.y - MIDDLE, b.z].map((v) => Math.floor(v / wide)).join(' ')}`, blockOf = (part: Part): { part: Part; bin: Bin } => { const key = keyOf(part); let block = blocks.get(key); if (!block) blocks.set(key, (block = { part, bin: new Bin() })); return block; };
    const dye = b.paint ? paints[b.paint.tint] ?? [.5, .5, .5] : [.4, .39, .35], h = [b.hx, b.hy, b.hz];
    for (const f of FACES) {
      told.faces!++;
      f.c.forEach((c, i) => { if (b.hull) { const o = ((c[0] > 0 ? 1 : 0) + (c[1] > 0 ? 2 : 0) + (c[2] > 0 ? 4 : 0)) * 3; p.set(b.hull[o]!, b.hull[o + 1]!, b.hull[o + 2]!); } else p.set(c[0] * h[0]!, c[1] * h[1]!, c[2] * h[2]!); P[i]!.copy(p).applyQuaternion(q); P[i]!.x += b.x; P[i]!.y += b.y; P[i]!.z += b.z; if (b.out) return; P[i]!.x = Math.max(-250, Math.min(250, P[i]!.x)); P[i]!.z = Math.max(-250, Math.min(250, P[i]!.z)); });
      n.crossVectors(new Vector3().subVectors(P[1]!, P[0]!), new Vector3().subVectors(P[2]!, P[0]!)); if (n.lengthSq() < 1e-14) n.crossVectors(new Vector3().subVectors(P[2]!, P[0]!), new Vector3().subVectors(P[3]!, P[0]!)); if (n.lengthSq() < 1e-14) continue; n.normalize(); if (boxes.covers(P, n)) { told.hidden!++; continue; }
      if (as) for (const v of P) { v.addScaledVector(n, AHEAD); v.x = Math.max(-250, Math.min(250, v.x)); v.z = Math.max(-250, Math.min(250, v.z)); }
      // (the top of a house is laid with the blocks: shaders/city.ts)
      const top = part === 'home' && Math.abs(n.y) > .6, { rows } = blockOf(top ? 'block' : part).bin;
      if (!b.hull && lifts[no]! >> (f.axis * 2 + (f.sign > 0 ? 1 : 0)) & 1) { told['faces before another'] = (told['faces before another'] ?? 0) + 1; for (const v of P) v.addScaledVector(n, LIFTS); }
      const side = f.axis === 0, many = part === 'home' && f.axis !== 1 ? Math.min(255, Math.max(1, Math.round((2 * (side ? mid.hz : mid.hx)) / (b.paint?.pitch ?? 2.9)))) : 0;
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const c = f.c[i]!, o = rows.next(), d = rows.data; d[o] = Math.round(P[i]!.x * 2048) / 2048; d[o + 1] = Math.round(P[i]!.y * 2048) / 2048; d[o + 2] = Math.round(P[i]!.z * 2048) / 2048; d[o + 3] = Math.round(n.x * 512) / 512; d[o + 4] = Math.round(n.y * 512) / 512; d[o + 5] = Math.round(n.z * 512) / 512;
        d[o + 6] = dye[0]!; d[o + 7] = dye[1]!; d[o + 8] = dye[2]!; d[o + 9] = 1; d[o + 10] = painted && !top ? kind + 32 : kind; d[o + 11] = 0; d[o + 12] = 0; if (painted && !top) { d[o + 9] = Math.min(255, Math.round(size[1] * 4)) / 255; d[o + 12] = c[1] > 0 ? 1 : 0; } if (part === 'block' && kind % 16 < 2 && f.axis !== 1) { d[o + 11] = c[1] > 0 ? 1 : 0; d[o + 12] = Math.round(size[1] * 10) / 10; } d[o + 13] = own;
        if (part === 'home' && !top) d[o + 11] = f.axis === 1 ? 0 : windowAt(b, side, (side ? c[2] : c[0]) > 0, many);
        if (part === 'sign') {
          const right = side ? -c[2] * f.sign : c[0] * (f.axis === 2 ? f.sign : 1), wide = (side ? b.hz : b.hx) * 2, high = b.hy * 2, board = surface === 4, flat = f.axis === 1;
          d[o + 11] = flat || right < 0 ? 0 : board ? 1 : wide; d[o + 12] = flat ? -1 : c[1] < 0 ? 0 : board ? 1 : high; d[o + 13] = board ? own % 64 : own;
          const bare = flat || Math.min(wide, high) < .3; if (board) { d[o + 9] = (bare ? 0 : Math.min(31, Math.round(Math.max(wide / high, high / wide) * 6)) + (high > wide ? 32 : 0)) * 4 / 255; if (bare) d[o + 10] = kind + 16; }
        }
      }
    }
  });
  const things = new Group(), stood = put(small, things, () => materials.block, `${as}city small`, 1, Infinity, (size) => { const m = leavesAt(size); return m && (m === 240 ? Math.min(goesTill(size), m) : m); }); told.small = stood.copies; told['small kinds'] = stood.kinds; if (as) { throwsShade(things, false); castsShadow(things, false); } into.add(things);
  for (const [id, { part, bin }] of blocks) { const g = bin.geometry(PLAIN); if (!g.index!.count) continue; const till = +(/till (\d+)/.exec(id)?.[1] ?? 0), mesh = new Mesh(g, (till ? goes(till) : materials)[part]); mesh.name = as ? id : `city ${id}`; if (as) throwsShade(mesh, false); /* (nor do the houses on the border's outside, src/outside.ts: V2 has none, and its evening sun comes in there) */ if (as || id.startsWith('out ')) castsShadow(mesh, false); g.computeBoundingBox(); /* (by then every dot of it is gone: the way to its middle is longer than to its nearest corner) */ const left = Math.ceil(till + g.boundingBox!.getSize(new Vector3()).length() / 2);
    if (till) far(mesh, 'none', { thin: left, gone: Math.ceil(left / .79), from: 'own middle', /* (it fits one page, and so do its coarser steps, a page each: two of them are enough) */ ...(g.index!.count / 3 <= 800 ? { rounder: 8 as const } : {}) }); into.add(mesh); told[part] = (told[part] ?? 0) + g.index!.count / 3; }
  return told;
}
/** m: thinner than this both ways, a box is no longer there once the districts are plain (the room's far cells: src/look/far, THIN) */
const THIN = .24;
/** What stands in for a district from afar: the boxes that its own things take the place of. They come in dot by dot from 118 to 138 m (shaders/common.ts, `comes`), and the district leaves behind them. (Not its painted parts: nobody sees those from there.) */
export function standIns(city: City, into: Group, materials: Record<Part, Material>, goes: Goes): Record<string, number> {
  const boxes = new Boxes(); stand(city, boxes); for (const b of city.under) if (!b.hull) boxes.add(b.x, b.y, b.z, [b.hx, b.hy, b.hz], waysOf(b.rot));
  return lay(city, city.under.filter((b) => (!b.near || isSign(city, b)) && [b.hx, b.hy, b.hz].filter((h) => h * 2 >= THIN).length > 1), into, materials, goes, boxes, 'far ');
}
/** What closes the city's cell from below and from the sides, for whoever looks in from another zone: src/heaven.ts, `DEEP`. */
export function deep(into: Group, materials: Record<Part, Material>): void {
  const { y, side, top, wide } = DEEP, bin = new Bin(), n = Math.round(2 * side / wide), at = (i: number): number => i === n ? side : -side + i * wide, high = [y, (y + top) / 2, top];
  type V = [number, number, number]; const face = (corners: V[], normal: V): void => { for (const i of [0, 1, 2, 0, 2, 3]) { const o = bin.rows.next(), d = bin.rows.data; d.fill(0, o, o + 14); corners[i]!.forEach((v, a) => { d[o + a] = v + (a === 1 ? MIDDLE : 0); }); normal.forEach((v, a) => { d[o + 3 + a] = v; }); DEEP.mean.forEach((v, a) => { d[o + 6 + a] = v; }); d[o + 9] = 1; } };
  for (let i = 0; i < n; i++) {
    const a = at(i), b = at(i + 1); for (let k = 0; k < n; k++) face([[a, y, at(k)], [a, y, at(k + 1)], [b, y, at(k + 1)], [b, y, at(k)]], [0, 1, 0]);
    for (const k of [0, 1]) { const l = high[k]!, h = high[k + 1]!; face([[a, l, -side], [b, l, -side], [b, h, -side], [a, h, -side]], [0, 0, 1]); face([[b, l, side], [a, l, side], [a, h, side], [b, h, side]], [0, 0, -1]); face([[-side, l, b], [-side, l, a], [-side, h, a], [-side, h, b]], [1, 0, 0]); face([[side, l, a], [side, l, b], [side, h, b], [side, h, a]], [-1, 0, 0]); }
  }
  // (and on from there, inside the rock of the border, as high as that stands)
  for (const [s, a, b, la, lb, ha, hb] of inside(top - .2)) {
    const out = s === 'east' || s === 'south' ? 1 : -1, wide = s === 'east' || s === 'west', p = (along: number, h: number): V => (wide ? [out * side, h, along] : [along, h, out * side]), q: V[] = [p(a, la), p(b, lb), p(b, hb), p(a, ha)];
    face(wide === out > 0 ? q : [q[1]!, q[0]!, q[3]!, q[2]!], wide ? [-out, 0, 0] : [0, 0, -out]);
  }
  const mesh = new Mesh(bin.geometry(PLAIN), materials.block); mesh.name = 'deep'; throwsShade(mesh, false); castsShadow(mesh, false); into.add(mesh);
}
export function plain(city: City, into: Group, materials: Record<Part, Material>, goes: Goes, boxes: Boxes): Record<string, number> {
  const told = lay(city, [...boxesOf(city), ...ways(), ...outside(city)], into, materials, goes, boxes, '');
  // ---- the land ----
  const tris: number[][][] = [], land = city.land; if (land.mesh) land.mesh((t: number[][]) => tris.push(t)); else room.landTris(land, (t: number[][]) => tris.push(t));
  const known = new Map<string, number>(), pos: number[] = [], index: number[] = []; for (const t of tris) for (const v of t) { const w = v.map((x, a) => Math.round((a === 1 ? x : Math.max(-250, Math.min(250, x))) * 1024) / 1024), k = w.join(); let i = known.get(k); if (i === undefined) { known.set(k, (i = pos.length / 3)); pos.push(...w); } index.push(i); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(new BufferAttribute(new Uint32Array(index), 1)); told['land, before'] = index.length / 3; const ground = gates(sunk(simpler(g, .12)), true); ground.computeVertexNormals();
  // V2's evening sun comes in over the last ledge before the border, at some 200 m, where its picture of shadows no longer holds the land. So that ledge is a sheet of its own that throws none: with it in the sun's way,
  // every tenth place that has the evening there lay in shade. The rest of the land throws its shadow as before: without it the sun reached the quay's wall at the bottom of the gorge. (3 m of both lie on each other, so no gap can open.)
  const LEDGE = 240, spots = ground.getAttribute('position'), all = ground.index!.array, out = (i: number): number => { let x = 0, z = 0; for (let k = 0; k < 3; k++) { x += spots.getX(all[i + k]!) / 3; z += spots.getZ(all[i + k]!) / 3; } return Math.max(Math.abs(x), Math.abs(z)); };
  for (const [name, has, casts] of [['land', (d: number) => d < LEDGE + 3, true], ['land ledge', (d: number) => d > LEDGE, false]] as const) {
    const part = new BufferGeometry(), own: number[] = []; for (const [n, a] of Object.entries(ground.attributes)) part.setAttribute(n, a); for (let i = 0; i < all.length; i += 3) if (has(out(i))) own.push(all[i]!, all[i + 1]!, all[i + 2]!);
    part.setIndex(own); const m = new Mesh(part, materials.land); m.name = name; if (!casts) castsShadow(m, false); into.add(m);
  }
  told.land = ground.index!.count / 3;
  edges(into, materials.land);
  const sheets = room.sheetsOf(city.water) as { pos: Float32Array; idx: Uint32Array }, w = new BufferGeometry(); w.setAttribute('position', new BufferAttribute(sheets.pos, 3)); w.setAttribute('normal', new BufferAttribute(sheets.pos.map((_, i) => +(i % 3 === 1)), 3)); w.setIndex(new BufferAttribute(sheets.idx, 1)); const wet = new Mesh(w, materials.water); wet.name = 'water'; into.add(wet); told.water = sheets.idx.length / 3;
  void WIDE; return told;
}
