// Sky Reach's small things in cells, as the last step before a cook: for the whole pack and for the phones' (tools/lean.ts) alike.
//
//   node zones/sky-reach/tools/cells.ts IN.wspack OUT.wspack [WIDE [END [LAMPS]]]
//
// The whole pack: WIDE 0, so no cells. There one sees small things go, and a cell would shrink into its middle, where the cook's blocks go at once.
// A list of placements is held as long as the eye is inside its cube, at any detail. What the zone gathers as small (src/leave.ts) lies in blocks as wide as an
// island, one list for several of them, so from a bridge a phone held what lies all over the zone. Here each cell of WIDE metres gets one shape for each
// material and a list of its own: the cook joins only what ends at the very same distance, so each cell's end is a few millimetres off the next one's.
//
// With END, small loose pieces that stay for good (planks, stones, lamps, cloth) end too, so many metres away, and lamps at LAMPS. The cook can't join what doesn't
// touch, so it holds them everywhere. What one stands on or is held by stays all the same. Without END, as so far, nothing of that goes.
//
// Cook with COOK_ALONE=1, `renew` too: else the cook joins all that ends into blocks of its own, and they begin to go at another distance than the pack says.
//
// Then it looks at every stand-in that starts at a distance, as the page does (crates/stream/src/fulls.rs): the thing it stands for has to begin to go at .999 to
// 1.112 times that distance. Where one finds none, nothing is written.
import { closeSync, openSync, writeSync } from 'node:fs';
import { readPack } from '../../../packages/sdk/src/read.ts';

interface Ref { at: number; n: number }
interface Shape { name: string; pos: Ref; idx: Ref; nrm?: Ref; uv?: Ref; col?: Ref; extra?: { name: string; size: number; data: Ref }[]; leaves?: unknown; foliage?: unknown; panels?: unknown }
interface Thing { mesh: number; material: number; space: number; xf: Ref; tint?: Ref; kind: string; far?: string; gone?: number; thin?: number; starts?: number; mover?: number; rounder?: number; shade?: boolean }

const [from, to, wide, last, lamps] = process.argv.slice(2);
if (!from || !to) throw new Error('Usage: cells.ts IN.wspack OUT.wspack [WIDE [END [LAMPS]]]');
/** m: how wide a cell is; where small pieces end that would stay for good; where lamps do */
const WIDE = Number(wide ?? 64), END = Number(last ?? 0), LAMPS = Number(lamps ?? 8000);
/** m: up to so long a loose piece is small; a face looking up of so many m² is one to stand on, if the piece is no taller than this; so near a solid's face its points are the solid's */
const SMALL = 3, STAND = { area: .12, tall: .5 }, HELD = { near: .08, share: .7 };
/** m from its outermost piece: where a cell of small things begins to go. Each block takes the first step that isn't nearer than its own, so nothing goes earlier than it did */
const STEPS = [107, 225, 480];
/** triangles: a shape with fewer goes with the next step of its cell and material, if there is one, and so ends later than it would */
const FEW = 200;
/** m: the lawns' grass. The room's own is gone at 88 m, and here it ended at 100: seen from the air, green islands were bare. A phone loads it to a sixth of that. */
const LAWN = { gone: 400, thin: 248 } as const;
/** m: in the whole pack no coarse shape takes over from an island's ledges, so they stay as far as one sees across the zone and beyond. They ended at 275 to 375 m, and
 * from there a ledge 8 m deep was missing against the sky. The phones' ledges have such a shape (tools/lean.ts) and keep their own end. */
const LEDGES = { gone: 1500, thin: 1200 } as const;
/** m: by so much the ends of two cells differ at least */
const APART = .004;

const file = readPack(from) as unknown as { pack: { zone: { slug: string }; meshes: Shape[]; instances: Thing[]; colliders: { mesh: number; instances?: number; mover?: number }[]; shaders: { name: string; wgsl: string }[]; materials: { surface?: { shader: number } }[] }; f32(r: Ref, each: number): Float32Array; u32(r: Ref): Uint32Array };
const { pack } = file; if (pack.zone.slug !== 'sky-reach') throw new Error(`${from} is the pack of ${pack.zone.slug}`);
const shaderOf = (i: Thing): { name: string; wgsl: string } | undefined => pack.shaders[pack.materials[i.material]?.surface?.shader ?? -1], short = (i: Thing): string => pack.meshes[i.mesh]!.name.split('/').at(-1)!;

/** The faces that hold people: what the author says is solid and stands still. In squares of 2 m, each face in every one it touches. */
const faces: number[][] = [], squares = new Map<string, number[]>(), SQUARE = 2;
for (const c of pack.colliders) {
  const i = c.instances === undefined ? undefined : pack.instances[c.instances]; if ((c.mover ?? i?.mover) !== undefined) continue;
  const m = pack.meshes[c.mesh]!, v = file.f32(m.pos, 3), ix = file.u32(m.idx), xf = i ? file.f32(i.xf, 12) : new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  for (let k = 0; k < xf.length; k += 12) for (let t = 0; t < ix.length; t += 3) {
    const f = [0, 1, 2].flatMap((n) => { const a = ix[t + n]! * 3; return [0, 4, 8].map((r) => xf[k + r]! * v[a]! + xf[k + r + 1]! * v[a + 1]! + xf[k + r + 2]! * v[a + 2]! + xf[k + r + 3]!); });
    const lo = [0, 1, 2].map((a) => Math.floor((Math.min(f[a]!, f[a + 3]!, f[a + 6]!) - .1) / SQUARE)), hi = [0, 1, 2].map((a) => Math.floor((Math.max(f[a]!, f[a + 3]!, f[a + 6]!) + .1) / SQUARE));
    if (hi.reduce((n, h, a) => n * (h - lo[a]! + 1), 1) > 4000) continue;     // land, a hundred metres to a face: nothing small is the same as that
    for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) { const key = `${x} ${y} ${z}`, l = squares.get(key); if (l) l.push(faces.length); else squares.set(key, [faces.length]); }
    faces.push(f);
  }
}
/** Whether a point is on one of those faces, to HELD.near */
const onFace = (x: number, y: number, z: number): boolean => (squares.get(`${Math.floor(x / SQUARE)} ${Math.floor(y / SQUARE)} ${Math.floor(z / SQUARE)}`) ?? []).some((n) => {
  const f = faces[n]!, u = [f[3]! - f[0]!, f[4]! - f[1]!, f[5]! - f[2]!], w = [f[6]! - f[0]!, f[7]! - f[1]!, f[8]! - f[2]!], p = [x - f[0]!, y - f[1]!, z - f[2]!], dot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const uu = dot(u, u), uw = dot(u, w), ww = dot(w, w), pu = dot(p, u), pw = dot(p, w), det = uu * ww - uw * uw; if (det < 1e-12) return false;
  const a = (ww * pu - uw * pw) / det, b = (uu * pw - uw * pu) / det, slack = .02; if (a < -slack || b < -slack || a + b > 1 + slack) return false;
  return Math.hypot(p[0]! - a * u[0]! - b * w[0]!, p[1]! - a * u[1]! - b * w[1]!, p[2]! - a * u[2]! - b * w[2]!) < HELD.near;
});

/** What one new shape is made of: from which thing, which of its copies, which triangles. */
interface Part { thing: Thing; copy: number; tris: number[] }
interface Cell { like: Thing; name: string; near: number; end: number; parts: Part[] }
const cells = new Map<string, Cell>(), solid = new Set(pack.colliders.map((c) => c.mesh)), wearers = new Map<number, number>(), told = { blocks: 0, small: 0, pieces: 0, ends: 0, stood: 0, held: 0, stays: 0 }; for (const i of pack.instances) wearers.set(i.mesh, (wearers.get(i.mesh) ?? 0) + 1);
const cut = new Map<Thing, number[]>();     // things of which only some triangles stay
let lawns = 0, ledges = 0; for (const i of pack.instances) {
  if (i.mover !== undefined || i.gone === undefined) continue;
  if (i.kind === 'tree' && short(i) === 'grass') { i.gone = LAWN.gone; i.thin = LAWN.thin; lawns++; }
  if (!WIDE && i.gone !== undefined && short(i) === 'ledges') { i.gone = LEDGES.gone; i.thin = LEDGES.thin; ledges++; }
}
console.log(`${lawns} lawns' grass ends at ${LAWN.gone} m${ledges ? `, ${ledges} islands' ledges at ${LEDGES.gone} m` : ''}`);
for (const i of pack.instances) {
  const m = pack.meshes[i.mesh]!, code = shaderOf(i), kind = code?.name ?? '';
  if (i.mover !== undefined || i.kind !== 'static' || i.tint || i.starts !== undefined || solid.has(i.mesh) || wearers.get(i.mesh) !== 1 || m.leaves || m.foliage || m.panels || !code || /\.origin|\.seed/.test(code.wgsl)) continue;
  const small = WIDE > 0 && i.far === 'none' && i.gone !== undefined && i.xf.n === 1 && short(i).startsWith('small '), loose = END > 0 && i.gone === undefined && i.far !== 'none' && ['wood', 'stone', 'metal', 'cloth', 'lamp'].includes(kind) && (i.xf.n < 3 || i.xf.n * m.idx.n / 3 < 20000);
  if (!small && !loose) continue;
  const v = file.f32(m.pos, 3), ix = file.u32(m.idx), xf = file.f32(i.xf, 12), up = Uint32Array.from({ length: m.pos.n }, (_, k) => k), top = (k: number): number => { while (up[k] !== k) { up[k] = up[up[k]!]!; k = up[k]!; } return k; }, seen = new Map<string, number>();
  for (let k = 0; k < m.pos.n; k++) { const id = `${Math.round(v[k * 3]! * 1e3)} ${Math.round(v[k * 3 + 1]! * 1e3)} ${Math.round(v[k * 3 + 2]! * 1e3)}`, was = seen.get(id); if (was === undefined) seen.set(id, k); else up[top(k)] = top(was); }
  for (let t = 0; t < ix.length; t += 3) { const r = top(ix[t]!); up[top(ix[t + 1]!)] = r; up[top(ix[t + 2]!)] = r; }
  const pieces = new Map<number, number[]>(); for (let t = 0; t < ix.length; t += 3) { const r = top(ix[t]!), l = pieces.get(r); if (l) l.push(t); else pieces.set(r, [t]); }
  let reach = 0, near = 0; if (small) { let grown = 0; for (let c = 0; c < 3; c++) grown = Math.max(grown, Math.hypot(xf[c]!, xf[c + 4]!, xf[c + 8]!)); for (let k = 0; k < v.length; k += 3) reach = Math.max(reach, Math.hypot(v[k]!, v[k + 1]!, v[k + 2]!)); const own = (i.thin ?? i.gone! * .8) - reach * grown; near = STEPS.find((s) => s >= own - 1) ?? STEPS.at(-1)!; told.blocks++; }
  // What stays of one copy has to stay of all, or the copies would no longer be one shape. So a thing is cut only if it stands once; of others all goes or nothing.
  const goes: { tris: number[]; at: string[] }[] = [], rest: number[] = [];
  for (const tris of pieces.values()) {
    const at: string[] = []; let stays = false;
    for (let c = 0; c < xf.length && !stays; c += 12) {
      const point = (k: number): number[] => [0, 4, 8].map((r) => xf[c + r]! * v[k * 3]! + xf[c + r + 1]! * v[k * 3 + 1]! + xf[c + r + 2]! * v[k * 3 + 2]! + xf[c + r + 3]!), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let flat = 0, on = 0, all = 0;
      const box = tris.map((t) => [0, 1, 2].map((n) => point(ix[t + n]!))); for (const f of box) for (const q of f) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, q[a]!); hi[a] = Math.max(hi[a]!, q[a]!); }
      at.push(lo.map((l, a) => Math.floor((l + hi[a]!) / 2 / WIDE)).join());
      if (small) continue;
      if (Math.max(...lo.map((l, a) => hi[a]! - l)) > SMALL) { stays = true; told.stays += tris.length; break; }
      for (const [a, b, d] of box as [number[], number[], number[]][]) { const e = b.map((q, k) => q - a[k]!), g = d.map((q, k) => q - a[k]!), n = [e[1]! * g[2]! - e[2]! * g[1]!, e[2]! * g[0]! - e[0]! * g[2]!, e[0]! * g[1]! - e[1]! * g[0]!], l = Math.hypot(...n); if (n[1]! > .75 * l) flat += l / 2; }
      if (kind !== 'lamp' && kind !== 'cloth' && flat > STAND.area && hi[1]! - lo[1]! < STAND.tall) { stays = true; told.stood += tris.length; break; }
      for (const f of box) for (const q of f) { all++; if (onFace(q[0]!, q[1]!, q[2]!)) on++; } if (on > HELD.share * all) { stays = true; told.held += tris.length; }
    }
    if (stays) rest.push(...tris); else goes.push({ tris, at });
  }
  if (!goes.length || i.xf.n > 1 && rest.length) continue;
  cut.set(i, rest); told[small ? 'small' : 'pieces'] += goes.length * i.xf.n;
  const like = `${i.material} ${i.space} ${i.shade} ${small ? i.rounder : 8} ${['nrm', 'uv', 'col'].filter((q) => m[q as 'nrm']).join()} ${(m.extra ?? []).map((e) => `${e.name}${e.size}`).join()}`, end = small ? 0 : kind === 'lamp' ? LAMPS : END;
  for (const { tris, at } of goes) at.forEach((cell, copy) => {
    if (!small) told.ends += tris.length;
    const key = `${small ? near : `e${end}`} ${cell}|${like}`; let q = cells.get(key); if (!q) cells.set(key, (q = { like: i, name: small ? m.name.replace(/, .*$/, '') : m.name.replace(/[^/]*$/, `loose ${kind}`), near, end, parts: [] }));
    const was = q.parts.at(-1); if (was?.thing === i && was.copy === copy) was.tris.push(...tris); else q.parts.push({ thing: i, copy, tris: [...tris] });
  });
}

// Every shape takes a page at least, so the smallest go with their neighbours of a later step.
for (const [n, near] of STEPS.slice(0, -1).entries()) for (const [key, q] of [...cells]) {
  if (!key.startsWith(`${near} `) || q.parts.reduce((s, l) => s + l.tris.length, 0) >= FEW) continue;
  const next = STEPS.slice(n + 1).map((s) => cells.get(`${s}${key.slice(String(near).length)}`)).find(Boolean); if (next) { next.parts.push(...q.parts); cells.delete(key); }
}

// The new shapes. What is new is written behind what was there.
const made: Buffer[] = []; let more = 0;
const put = (list: Float32Array | Uint32Array, each: number): Ref => { const b = Buffer.alloc(Math.ceil(list.byteLength / 16) * 16); Buffer.from(list.buffer, list.byteOffset, list.byteLength).copy(b); const at = more; made.push(b); more += b.length; return { at: -1 - at, n: list.length / each }; };
/** The shape of some triangles of some copies, turned into the zone's metres and set around `mid`, which is where its distance counts from. */
const joined = (parts: Part[], name: string): { shape: Shape; mid: number[]; reach: number } => {
  const like = pack.meshes[parts[0]!.thing.mesh]!, pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], extra = (like.extra ?? []).map((): number[] => []), idx: number[] = [], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { thing, copy, tris } of parts) {
    const m = pack.meshes[thing.mesh]!, v = file.f32(m.pos, 3), ix = file.u32(m.idx), x = file.f32(thing.xf, 12).subarray(copy * 12, copy * 12 + 12), ns = m.nrm && file.f32(m.nrm, 3), us = m.uv && file.f32(m.uv, 2), cs = m.col && file.f32(m.col, 4), es = (m.extra ?? []).map((e) => file.f32(e.data, e.size)), number = new Map<number, number>();
    const [a, b, c, d, e, f, g, h, i] = [x[0]!, x[1]!, x[2]!, x[4]!, x[5]!, x[6]!, x[8]!, x[9]!, x[10]!], turn = [e * i - f * h, f * g - d * i, d * h - e * g, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d];
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const w = ix[t + k]!; let n = number.get(w);
      if (n === undefined) {
        number.set(w, (n = pos.length / 3)); [0, 4, 8].forEach((r, q) => { const s = x[r]! * v[w * 3]! + x[r + 1]! * v[w * 3 + 1]! + x[r + 2]! * v[w * 3 + 2]! + x[r + 3]!; pos.push(s); lo[q] = Math.min(lo[q]!, s); hi[q] = Math.max(hi[q]!, s); });
        if (ns) { const q = [0, 3, 6].map((r) => turn[r]! * ns[w * 3]! + turn[r + 1]! * ns[w * 3 + 1]! + turn[r + 2]! * ns[w * 3 + 2]!), l = Math.hypot(...q) || 1; nrm.push(q[0]! / l, q[1]! / l, q[2]! / l); }
        if (us) uv.push(us[w * 2]!, us[w * 2 + 1]!); if (cs) for (let q = 0; q < 4; q++) col.push(cs[w * 4 + q]!); es.forEach((l, q) => { const size = m.extra![q]!.size; for (let s = 0; s < size; s++) extra[q]!.push(l[w * size + s]!); });
      }
      idx.push(n);
    }
  }
  const mid = lo.map((l, q) => Math.fround((l + hi[q]!) / 2)); let reach = 0; for (let k = 0; k < pos.length; k += 3) { for (let q = 0; q < 3; q++) pos[k + q]! -= mid[q]!; reach = Math.max(reach, Math.hypot(pos[k]!, pos[k + 1]!, pos[k + 2]!)); }
  return { mid, reach, shape: { name, pos: put(new Float32Array(pos), 3), idx: put(new Uint32Array(idx), 1), ...(like.nrm && { nrm: put(new Float32Array(nrm), 3) }), ...(like.uv && { uv: put(new Float32Array(uv), 2) }), ...(like.col && { col: put(new Float32Array(col), 4) }), ...(like.extra && { extra: like.extra.map((e, q) => ({ ...e, data: put(new Float32Array(extra[q]!), e.size) })) }) } };
};
// All of one cell go together, whatever they are made of: one distance, and none like it.
const lists = new Map<string, { cell: Cell; shape: Shape; mid: number[]; reach: number }[]>(); for (const [key, cell] of cells) { const k = key.split('|')[0]!, one = { cell, ...joined(cell.parts, cell.name) }, l = lists.get(k); if (l) l.push(one); else lists.set(k, [one]); }
const fresh: Thing[] = []; let nth = 0, shapes = 0;
for (const list of lists.values()) {
  const { near, end } = list[0]!.cell, off = nth++ * APART, thin = end ? end * .8 : near + Math.max(...list.map((l) => l.reach)), gone = (end || thin / .8) + off;
  for (const { cell, shape, mid } of list) { const { gone: _, thin: __, far: ___, ...like } = cell.like; fresh.push({ ...like, mesh: pack.meshes.length, far: 'none', gone, thin: Math.min(thin, gone * .8), rounder: like.rounder ?? 8, xf: put(new Float32Array([1, 0, 0, mid[0]!, 0, 1, 0, mid[1]!, 0, 0, 1, mid[2]!]), 12) }); pack.meshes.push(shape); shapes++; }
}
// What else ends (ledges, letters, the fine half of a pair) keeps its shape and where it begins to go, and gets the list of its own cell too.
const others = new Map<string, number>(); for (const i of pack.instances) {
  if (!WIDE || i.gone === undefined || i.mover !== undefined || i.xf.n !== 1 || cut.has(i) || i.kind !== 'static') continue; const x = file.f32(i.xf, 12), key = `${i.gone} ${[3, 7, 11].map((r) => Math.floor(x[r]! / WIDE)).join()}`; let n = others.get(key); if (n === undefined) others.set(key, (n = nth++)); i.thin ??= i.gone * .8; i.gone += n * APART;
}
// What stays of the things that were cut; whole ones go.
const none = new Set<Thing>(); for (const [i, rest] of cut) { if (!rest.length) { none.add(i); continue; } const { shape, mid } = joined([{ thing: i, copy: 0, tris: rest }], pack.meshes[i.mesh]!.name); pack.meshes[i.mesh] = shape; i.xf = put(new Float32Array([1, 0, 0, mid[0]!, 0, 1, 0, mid[1]!, 0, 0, 1, mid[2]!]), 12); }
const at = new Map<number, number>(), kept = pack.instances.filter((i, k) => !none.has(i) && at.set(k, at.size)); for (const c of pack.colliders) if (c.instances !== undefined) { const now = at.get(c.instances); if (now === undefined) throw new Error('something solid would go'); c.instances = now; }
pack.instances = [...kept, ...fresh]; const worn = new Set([...pack.instances.map((i) => i.mesh), ...solid]), number = new Map<number, number>(), fields = (pack as unknown as { fields: { meshes: number[] }[] }).fields; for (const f of fields) for (const k of f.meshes) worn.add(k);
pack.meshes = pack.meshes.filter((_, k) => worn.has(k) && number.set(k, number.size)); for (const i of pack.instances) i.mesh = number.get(i.mesh)!; for (const c of pack.colliders) c.mesh = number.get(c.mesh)!; for (const f of fields) f.meshes = f.meshes.map((k) => number.get(k)!);

console.log(`${told.blocks} blocks of small things, ${told.small} pieces`); if (END) console.log(`${told.pieces} loose pieces up to ${SMALL} m that stayed for good end at ${END} m now, lamps at ${LAMPS}: ${told.ends} triangles`);
if (END) console.log(`stay for good: ${told.stays} triangles of larger pieces, ${told.stood} that one can stand on, ${told.held} at a solid's face`);
console.log(`${shapes} shapes in ${lists.size} lists of their own, cells of ${WIDE} m, and ${others.size} lists of what else ends; ${pack.instances.length} things and ${pack.meshes.length} shapes in all, ${pack.instances.filter((i) => i.gone !== undefined).length} of them end`);

// The page's own rule, on what each one's ball holds. New data isn't in the file yet, but no half of a pair is new.
const ball = (i: Thing): number[] => { const m = pack.meshes[i.mesh]!, v = file.f32(m.pos, 3), xf = file.f32(i.xf, 12), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let k = 0; k < v.length; k++) { lo[k % 3] = Math.min(lo[k % 3]!, v[k]!); hi[k % 3] = Math.max(hi[k % 3]!, v[k]!); } let grown = 0; for (let c = 0; c < 3; c++) grown = Math.max(grown, Math.hypot(xf[c]!, xf[c + 4]!, xf[c + 8]!)); const mid = lo.map((l, q) => (l + hi[q]!) / 2); return [...[0, 4, 8].map((r) => xf[r]! * mid[0]! + xf[r + 1]! * mid[1]! + xf[r + 2]! * mid[2]! + xf[r + 3]!), grown * Math.hypot(...lo.map((l, q) => hi[q]! - l)) / 2]; };
const full = kept.filter((i) => i.gone !== undefined && i.mover === undefined && !cut.has(i)), lacks: string[] = [], stand = kept.filter((i) => i.starts !== undefined), balls = new Map<Thing, number[]>();
for (const s of stand) {
  const own = ball(s), near = full.filter((i) => { const thin = i.thin ?? i.gone! * .8; return thin >= s.starts! * .999 && thin <= s.starts! * 1.112; });
  if (!near.some((i) => { const b = balls.get(i) ?? ball(i); balls.set(i, b); return i.space === s.space && Math.hypot(b[0]! - own[0]!, b[1]! - own[1]!, b[2]! - own[2]!) <= b[3]! + own[3]!; })) lacks.push(`${short(s)} at ${own.slice(0, 3).map((q) => q.toFixed(0)).join(', ')} starts at ${s.starts}`);
}
if (lacks.length) throw new Error(`${lacks.length} of ${stand.length} stand-ins find nothing that they stand for, and a hole would open there:\n${lacks.slice(0, 20).join('\n')}`);
console.log(`${stand.length} stand-ins start at a distance, and each finds what it stands for`);

// Written as it was, with the new data behind.
import { readSync, statSync } from 'node:fs';
const source = openSync(from, 'r'), head = Buffer.alloc(16); readSync(source, head, 0, 16, 0); const start = Math.ceil((16 + head.readUInt32LE(8)) / 16) * 16, size = statSync(from).size - start, behind = Math.ceil(size / 16) * 16;
const settle = (o: unknown): void => { if (Array.isArray(o)) { if (typeof o[0] === 'object') o.forEach(settle); return; } if (o && typeof o === 'object') { const r = o as Partial<Ref>; if (typeof r.at === 'number' && typeof r.n === 'number') { if (r.at < 0) r.at = behind - 1 - r.at; return; } Object.values(o).forEach(settle); } };
settle(pack.meshes); settle(pack.instances);
const text = Buffer.from(JSON.stringify(pack)), first = Buffer.alloc(Math.ceil((16 + text.length) / 16) * 16); first.write('WSPACK1\n', 'latin1'); first.writeUInt32LE(text.length, 8); text.copy(first, 16);
const into = openSync(to, 'w'), write = (b: Buffer): void => { for (let done = 0; done < b.length;) done += writeSync(into, b, done); }, PIECE = 64 << 20; write(first);
for (let o = 0; o < size;) { const b = Buffer.alloc(Math.min(PIECE, size - o)), got = readSync(source, b, 0, b.length, start + o); if (!got) throw new Error(`${from} ends too early`); write(b.subarray(0, got)); o += got; }
write(Buffer.alloc(behind - size)); for (const b of made) write(b); closeSync(into);
