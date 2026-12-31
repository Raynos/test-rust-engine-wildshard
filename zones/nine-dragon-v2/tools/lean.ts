// The city for phones: a plainer pack out of the whole one, for a file of its own that only low graphics load.
//
//   node zones/nine-dragon-v2/tools/lean.ts IN.wspack OUT.wspack [--for-floor]
//
// An iPhone in low graphics has room for 8,192 pages and 3,072 tiles of textures, and the whole city asks for several times as much.
// Low graphics draw nearly everything with the light and the colour that its points have, and never look at a picture. So small things
// cost them pages and show as specks: those are left out here, others leave sooner, and the pictures get smaller.
//
// What never goes, or there would be a hole: the zone's own shape, the houses, walls, roofs and floors, and what stands in for a
// district from afar. Railings do go, for they are called `city small`: phones/README.md says how they come back. Whatever leaves out something solid leaves out the solid shape as well.
// Then `cook`, `cook renew` and `tables` as for any other: docs/low.md says where the file goes.
//
// `--for-floor` makes the pack for `cook floor` and for nothing else: its wet paving mirrors no lamps. That picture is taken from straight
// above, where every lamp lies in its own mirror image, and the whole market would stand in yellow light.
import { createHash } from 'node:crypto';
import { closeSync, openSync, readSync, statSync, writeSync } from 'node:fs';

/** Things that are only there near by, or are small: goods, cups, leaves, what stands out of a front by a hand's breadth */
const SMALL = /^(little (stuff|goods|cloth|leaf)|leaves|stems of|front |small|flat front small|flat bars|moves|steam|(far )?city small)/;
/** What is set out in a district and leaves by itself. (A house of the plain city leaves where another form takes over, and keeps its distance) */
const DISTRICT = /^(thing|set out|once|flat (front|room)|little)/;
/** m: what leaves before `least` isn't there at all, and nothing of a district is there past `most`: from 118 to 138 m on something else stands in for it */
const LEAVES = { least: 100, most: 150 } as const;
/** texels that a picture keeps at most. Numbers, and light that is read by place, stay as they are. Somebody reads the words, and the sky is most of the picture from a roof */
const TEXELS = (name: string): number => (/^(signs|letters)/.test(name) ? 1024 * 1536 : /^sky /.test(name) ? 3840 * 360 : /^prints/.test(name) ? 512 * 1024 : /^scans/.test(name) ? 408 * 272 : 820 * 550);
/** what wears words keeps its own shader in low graphics as well, where nearly all else is painted */
const WORDS = ['print', 'board', 'sign'];

interface Ref { at: number; n: number }
interface Pack {
  materials: { name: string; painted?: boolean; surface?: { shader: number; textures: number[] } }[]; shaders: { name: string; wgsl: string; hash: string; nodes: number }[];
  meshes: { name: string }[]; colliders: { mesh?: number; instances?: number }[];
  spaces: { sky?: { material: number } }[];
  instances: { mesh: number; material: number; xf: Ref; gone?: number; thin?: number }[];
  textures: { name: string; w: number; h: number; layers?: number; rgba: Ref; placed?: unknown; exact?: boolean; whole?: boolean }[];
}

const [from, to, floor] = process.argv.slice(2);
if (!from || !to || floor && floor !== '--for-floor') throw new Error('Usage: lean.ts IN.wspack OUT.wspack [--for-floor]');
const file = openSync(from, 'r'), read = (at: number, n: number): Buffer => {
  const all = Buffer.allocUnsafe(n);
  for (let got = 0; got < n;) { const more = readSync(file, all, got, n - got, at + got); if (!more) throw new Error(`${from} ends too early`); got += more; }
  return all;
};
const head = read(0, 16), length = head.readUInt32LE(8), pack: Pack = JSON.parse(read(16, length).toString('utf8')), data = Math.ceil((16 + length) / 16) * 16, size = statSync(from).size - data;
if (head.toString('latin1', 0, 8) !== 'WSPACK1\n') throw new Error(`${from} is no pack`);

const nameOf = (mesh: number): string => pack.meshes[mesh]!.name.replace(/^world\//, '').replace(/^Group\d+\//, '');
const at = new Map<number, number>(), kept: Pack['instances'] = [], out = new Map<string, number>(); let copies = 0;
pack.instances.forEach((i, k) => {
  const name = nameOf(i.mesh), ofDistrict = DISTRICT.test(name);
  if (SMALL.test(name) || ofDistrict && i.gone && i.gone < LEAVES.least) { const what = name.replace(/[ .]?-?\d+(\.\d+)?/g, '').split('/')[0]!; out.set(what, (out.get(what) ?? 0) + i.xf.n); return; }
  if (ofDistrict && i.gone && i.gone > LEAVES.most) { i.gone = LEAVES.most; i.thin = Math.min(i.thin ?? LEAVES.most, Math.floor(LEAVES.most * .8)); }
  at.set(k, kept.length); kept.push(i); copies += i.xf.n;
});
const solid = pack.colliders.length, before = pack.instances.length; pack.instances = kept;
pack.colliders = pack.colliders.filter((c) => c.instances === undefined || at.has(c.instances)).map((c) => (c.instances === undefined ? c : { ...c, instances: at.get(c.instances)! }));
// Shapes that nothing stands on any more go too.
const used = new Set([...kept.map((i) => i.mesh), ...pack.colliders.flatMap((c) => c.mesh ?? [])]), number = new Map<number, number>();
pack.meshes = pack.meshes.filter((_, k) => used.has(k) && number.set(k, number.size));
for (const i of kept) i.mesh = number.get(i.mesh)!;
for (const c of pack.colliders) if (c.mesh !== undefined) c.mesh = number.get(c.mesh)!;

// So do looks that nobody wears any more, and their shaders: a zone has room for ten groups of shaders, and a phone makes each that is there.
const worn = new Set([...kept.map((i) => i.material), ...pack.spaces.flatMap((s) => s.sky?.material ?? [])]), looks = new Map<number, number>(), shaders = new Map<number, number>();
pack.materials = pack.materials.filter((_, k) => worn.has(k) && looks.set(k, looks.size));
const asked = new Set(pack.materials.map((m) => m.surface?.shader)), gone = pack.shaders.filter((_, k) => !asked.has(k)).map((q) => q.name);
pack.shaders = pack.shaders.filter((_, k) => asked.has(k) && shaders.set(k, shaders.size));
for (const i of kept) i.material = looks.get(i.material)!;
for (const s of pack.spaces) if (s.sky) s.sky.material = looks.get(s.sky.material)!;
for (const m of pack.materials) if (m.surface) m.surface.shader = shaders.get(m.surface.shader)!;

// Words on signs, bills and walls ask for the light of all lamps round them: 1,952 tiles, and loops over 30 of them in each dot. For a phone
// they burn as they do, and what is only painted gets the light that such a wall has in the mean.
const noise = pack.textures.findIndex((t) => t.name === 'noise'), prints = pack.shaders.findIndex((q) => q.name === 'print'), print = pack.shaders[prints];
if (noise < 0 || !print) throw new Error('no shader for words, or no noise: is this the pack of another zone?');
{
  const from = print.wgsl.indexOf('fn surface_print('), lit = /  print_rough = [^\n]*\n  let got = [^\n]*\n  let shines = [^\n]*\n  let out = [^\n]*\n  return [^\n]*\n/, own = print.wgsl.slice(from);
  if (from < 0 || !lit.test(own)) throw new Error('the shader for words (shaders/flat.ts) is another one: look what this tool has to change in it');
  print.wgsl = own.replace(lit, '  return Surface(dye * vec3f(0.34, 0.24, 0.2) + shine, step(0.5, there), p.nrm, 0.7, vec3f(0.0), 0.0, 1.0);\n');
  if (/print_|ws_whole/.test(print.wgsl.replaceAll('surface_print', ''))) throw new Error('the shader for words still asks for the lamps');
  print.hash = createHash('sha256').update(print.wgsl).digest('hex'); print.nodes = Math.round(print.nodes / 5);
}
for (const m of pack.materials) {
  if (WORDS.includes(m.name)) m.painted = false;
  if (m.surface?.shader === prints) m.surface.textures = m.surface.textures.map((t, k) => (k < 5 ? noise : t));
}

if (floor) {
  const paved = pack.shaders.find((q) => q.name === 'paved'); if (!paved) throw new Error('no shader for wet paving');
  for (const mirrored of [/ \+ shines;/, /light \+= sum \* [^;]*;/]) { if (!mirrored.test(paved.wgsl)) throw new Error('the paving (shaders/things.ts) mirrors its lamps in another way: look what this tool has to change in it'); paved.wgsl = paved.wgsl.replace(mirrored, ';'); }
  paved.hash = createHash('sha256').update(paved.wgsl).digest('hex');
}

const more: Buffer[] = []; let end = Math.ceil(size / 16) * 16;
for (const t of pack.textures) {
  if (t.placed || t.exact || t.whole || (t.layers ?? 1) !== 1) continue;
  let by = 1; while (t.w * t.h / by / by > TEXELS(t.name) && t.w % (by * 2) === 0 && t.h % (by * 2) === 0) by *= 2;
  if (by === 1) continue;
  const was = read(data + t.rgba.at, t.w * t.h * 4), w = t.w / by, h = t.h / by, now = Buffer.alloc(Math.ceil(w * h * 4 / 16) * 16);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
    let sum = 0; for (let b = 0; b < by; b++) for (let a = 0; a < by; a++) sum += was[((y * by + b) * t.w + x * by + a) * 4 + c]!;
    now[(y * w + x) * 4 + c] = Math.round(sum / by / by);
  }
  console.log(`${t.name}: ${t.w} x ${t.h} becomes ${w} x ${h}`);
  [t.w, t.h, t.rgba] = [w, h, { at: end, n: w * h }]; more.push(now); end += now.length;
}

const text = Buffer.from(JSON.stringify(pack)), first = Buffer.alloc(Math.ceil((16 + text.length) / 16) * 16); first.write('WSPACK1\n', 'latin1'); first.writeUInt32LE(text.length, 8); text.copy(first, 16);
const into = openSync(to, 'w'), put = (b: Buffer): void => { for (let done = 0; done < b.length;) done += writeSync(into, b, done); };
put(first); const PIECE = 64 << 20; for (let o = 0; o < size; o += PIECE) put(read(data + o, Math.min(PIECE, size - o))); put(Buffer.alloc(Math.ceil(size / 16) * 16 - size)); more.forEach(put); closeSync(into);
console.log(`${kept.length} of ${before} things stay, ${copies} copies, ${pack.meshes.length} shapes, ${pack.colliders.length} of ${solid} solid; ${pack.shaders.length} shaders, without ${gone.join(', ')}; left out: ${[...out].map(([w, n]) => `${w} ${n}`).join(', ')}`);
