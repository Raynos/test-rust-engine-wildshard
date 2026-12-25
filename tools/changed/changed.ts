// What a change to a zone's source does to its pack, before anybody cooks it:
// First of all both packs need their half of the roads (`roads.ts`), or it ends with 3 and compares nothing.
//   node tools/changed/changed.ts <last pack> <new pack> [--rows 12] [--skip <pattern of names>] [--wanted <pattern of names>]
// 1. Every painted picture (ground, shade, stories, grain) against the last pack's, byte for byte: how much of it changed and by how
//    much, as a whole and along its four edges, where the cliffs at the zone's line take their colour from.
// 2. Every drawn triangle that only the new pack has, by thing and place: how many square metres, and how many of them face up or
//    sideways above the land, where people see them.
// Ends with 1 if a picture differs or a place shows 1 m2 or more, unless `--wanted` names it. It draws nothing and takes under a minute.
import { createHash } from 'node:crypto';
import { readPack } from '../../packages/sdk/src/read.ts';
import { lacks } from './roads.ts';

type Open = ReturnType<typeof readPack>;
const args = process.argv.slice(2), flag = (name: string): string | undefined => { const i = args.indexOf(`--${name}`); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const rows = +(flag('rows') ?? 12), skip = flag('skip'), wanted = flag('wanted');
const [oldFile, newFile] = args;
if (!oldFile || !newFile) { console.error('changed.ts <last pack> <new pack> [--rows n] [--skip pattern] [--wanted pattern]'); process.exit(2); }
const old = readPack(oldFile), now = readPack(newFile);
const roadless = [lacks(oldFile, old), lacks(newFile, now)].filter((said) => said !== undefined);
if (roadless.length) { console.log(roadless.join('\n')); process.exit(3); }
const skips = (name: string): boolean => !!skip && new RegExp(skip).test(name), isWanted = (name: string): boolean => !!wanted && new RegExp(wanted).test(name);
let bad = 0;

// --- pictures
const pictures = (o: Open): Map<string, { w: number; h: number; layers: number; bytes: Uint8Array; sum: string }> => {
  const out = new Map(), times = new Map<string, number>();
  for (const t of o.pack.textures) {
    const n = times.get(t.name) ?? 0; times.set(t.name, n + 1);
    const bytes = o.u8(t.rgba, 4);
    out.set(n ? `${t.name} (${n + 1})` : t.name, { w: t.w, h: t.h, layers: t.layers, bytes, sum: createHash('sha256').update(bytes).digest('hex') });
  }
  return out;
};
const a = pictures(old), b = pictures(now);
let same = 0;
for (const [name, q] of b) {
  const p = a.get(name);
  if (p && p.sum === q.sum && p.w === q.w && p.h === q.h) { same++; continue; }
  if (!isWanted(name)) bad++;
  if (!p) { console.log(`picture ${name}: only in the new pack, ${q.w} x ${q.h}`); continue; }
  if (p.w !== q.w || p.h !== q.h || p.layers !== q.layers) { console.log(`picture ${name}: ${p.w} x ${p.h} x ${p.layers} before, ${q.w} x ${q.h} x ${q.layers} now`); continue; }
  const lines: string[] = [];
  for (let k = 0; k < 4; k++) {
    let darker = 0, brighter = 0, far = 0; const edge = [0, 0, 0, 0], n = [0, 0, 0, 0];
    for (let i = 0; i < p.w * p.h * p.layers; i++) {
      const d = q.bytes[i * 4 + k] - p.bytes[i * 4 + k], x = i % p.w, y = Math.floor(i / p.w) % p.h;
      if (d < 0) darker++; else if (d > 0) brighter++;
      if (Math.abs(d) > 40) far++;
      [y === 0, y === p.h - 1, x === 0, x === p.w - 1].forEach((on, e) => { if (on) { edge[e] += d; n[e]++; } });
    }
    const all = p.w * p.h * p.layers / 100;
    if (darker || brighter) lines.push(`  ${'rgba'[k]}: ${(darker / all).toFixed(1)}% darker, ${(brighter / all).toFixed(1)}% brighter, ${(far / all).toFixed(1)}% by over 40 of 255; edges north, south, west, east ${edge.map((s, e) => (s / n[e]).toFixed(1)).join(', ')}`);
  }
  console.log(`picture ${name}: differs\n${lines.join('\n')}`);
}
for (const name of a.keys()) if (!b.has(name)) { console.log(`picture ${name}: gone`); if (!isWanted(name)) bad++; }
console.log(`pictures: ${same} of ${b.size} are the last pack's, byte for byte`);

// --- surface
/** Points are held to 1 cm; smaller triangles than this aren't looked at. */
const PER_METRE = 100, SMALL = .01, BITS = 2 ** 31, BIT_MASK = 7;
type P3 = [number, number, number];
interface Tri { a: P3; b: P3; c: P3; area: number; up: number }
interface Copy { name: string; material: string; space: string; id: string; pos: Float32Array; idx: Uint32Array; at: Float32Array }
function* copies(o: Open): Generator<Copy> {
  for (const [i, g] of o.pack.instances.entries()) {
    const mesh = o.pack.meshes[g.mesh], pos = o.f32(mesh.pos, 3), idx = o.u32(mesh.idx), at = o.f32(g.xf, 12);
    for (let c = 0; c < g.xf.n; c++) yield { name: mesh.name, material: o.pack.materials[g.material].name, space: o.pack.spaces[g.space].name, id: `${i} ${c}`, pos, idx, at: at.subarray(c * 12, c * 12 + 12) };
  }
}
const point = ({ at: m, pos }: Copy, i: number): P3 => { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; return [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]]; };
function triangle(copy: Copy, k: number): Tri {
  const [p, q, r] = [0, 1, 2].map((j) => point(copy, copy.idx[k + j])), u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
  return { a: p, b: q, c: r, area: l / 2, up: l ? n[1] / l : 0 };
}
const mix = (x: number, y: number, z: number, f: readonly number[]): number => { let h = Math.imul(x, f[0]) ^ Math.imul(y, f[1]) ^ Math.imul(z, f[2]); h = Math.imul(h ^ (h >>> 15), 2246822519); return (h ^ (h >>> 13)) >>> 0; };
const ONE = [73856093, 19349663, 83492791], TWO = [-1640531535, 1597334677, -482955495];
/** A triangle goes by its middle, in cells of 1 cm. `push` moves it inside the cell, so that one at a cell's side is found next door too. */
const keys = (t: Tri, push: readonly number[]): [number, number] => { const [x, y, z] = [0, 1, 2].map((k) => Math.floor((t.a[k] + t.b[k] + t.c[k]) / 3 * PER_METRE + push[k])); return [mix(x, y, z, ONE) % BITS, mix(x, y, z, TWO) % BITS]; };
const MIDDLE = [.5, .5, .5], ROUND = [MIDDLE, ...[.2, .5, .8].flatMap((x) => [.2, .5, .8].flatMap((y) => [.2, .5, .8].map((z) => [x, y, z])))];
const seen = new Uint8Array(BITS / 8), has = (v: number): boolean => (seen[v >>> 3] >> (v & BIT_MASK) & 1) === 1;
for (const copy of copies(old)) for (let k = 0; k < copy.idx.length; k += 3) { const t = triangle(copy, k); if (t.area >= SMALL) for (const v of keys(t, MIDDLE)) seen[v >>> 3] |= 1 << (v & BIT_MASK); }

/** The land's height on a grid of 1 m, from what is called land, ground or terrain in the first space. */
const land = new Map<number, number>(), cell = (x: number, z: number): number => Math.floor(x) * 4096 + Math.floor(z), outside = now.pack.spaces[0].name;
interface Found { what: string; space: string; all: number; faces: [x: number, y: number, z: number, area: number][] }
const found = new Map<string, Found>();
for (const copy of copies(now)) for (let k = 0; k < copy.idx.length; k += 3) {
  const t = triangle(copy, k);
  if (copy.space === outside && /land|ground|terrain/i.test(copy.name) && t.up > .2) {
    const [x0, z0, x1, z1] = [Math.min(t.a[0], t.b[0], t.c[0]), Math.min(t.a[2], t.b[2], t.c[2]), Math.max(t.a[0], t.b[0], t.c[0]), Math.max(t.a[2], t.b[2], t.c[2])], y = Math.min(t.a[1], t.b[1], t.c[1]);
    if (x1 - x0 < 20 && z1 - z0 < 20) for (let x = Math.floor(x0); x <= x1; x++) for (let z = Math.floor(z0); z <= z1; z++) if (!(land.get(cell(x, z))! >= y)) land.set(cell(x, z), y);
  }
  if (t.area < SMALL || skips(copy.name) || ROUND.some((push) => keys(t, push).every(has))) continue;
  const middle = [0, 1, 2].map((j) => (t.a[j] + t.b[j] + t.c[j]) / 3), big = copy.idx.length > 30_000 ? ` ${Math.floor(middle[0] / 8)} ${Math.floor(middle[2] / 8)}` : '', id = copy.id + big;
  const f = found.get(id) ?? { what: `${copy.name} (${copy.material})`, space: copy.space, all: 0, faces: [] }; found.set(id, f);
  f.all += t.area; if (t.up > -.35) f.faces.push([middle[0], middle[1], middle[2], t.area]);
}
const kinds = new Map<string, { all: number; shows: number; places: number }>(), places: { what: string; space: string; shows: number; at: number[] }[] = [];
for (const f of found.values()) {
  let shows = 0; const at = [0, 0, 0];
  for (const [x, y, z, area] of f.faces) { const h = land.get(cell(x, z)); if (f.space === outside && h !== undefined && y - h < .15) continue; shows += area; at[0] += x * area; at[1] += y * area; at[2] += z * area; }
  const kind = kinds.get(`${f.space}: ${f.what}`) ?? { all: 0, shows: 0, places: 0 }; kinds.set(`${f.space}: ${f.what}`, kind);
  kind.all += f.all; kind.shows += shows;
  if (shows >= 1) { kind.places++; places.push({ what: f.what, space: f.space, shows, at: at.map((v) => +(v / shows).toFixed(1)) }); if (!isWanted(f.what)) bad++; }
}
places.sort((p, q) => q.shows - p.shows);
const sum = (of: 'all' | 'shows'): string => [...kinds.values()].reduce((s, k) => s + k[of], 0).toFixed(0);
console.log(`surface: ${sum('all')} m2 only in the new pack, ${sum('shows')} of it faces up or sideways above the land, ${places.length} places with 1 m2 or more`);
for (const [what, k] of [...kinds].sort((p, q) => q[1].shows - p[1].shows || q[1].all - p[1].all).slice(0, rows)) console.log(`  ${what}: ${k.all.toFixed(1)} m2 new, ${k.shows.toFixed(1)} of it shows, ${k.places} places`);
for (const p of places.slice(0, rows)) console.log(`  ${p.shows.toFixed(1)} m2 at ${p.at.join(', ')}: ${p.space}, ${p.what}`);
console.log(bad ? `CHANGED: ${bad} pictures and places to look at before cooking` : 'nothing new to see');
process.exit(bad ? 1 : 0);
