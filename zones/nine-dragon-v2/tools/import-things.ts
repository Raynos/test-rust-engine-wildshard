// Asks every district of the room what it sets out of its art catalogue: which thing, in which paint, how dirty and where. What a district draws by itself comes from tools/import-room.ts; this is the rest.
//   node --max-old-space-size=16000 tools/import-things.ts <room folder> [file to write] [district,district]     (the room's own packages have to be installed there)
// Where a thing stands is read off the finished scene: the shape it was drawn into, the mesh made of that, all groups round the mesh, and each of its copies. (Many are drawn once at zero and set out afterwards. Asked while they were
// drawn, 1,363 railings were one railing at zero.) What the room makes by hand there, no thing of the catalogue, and what moves is written beside it: <file>.own.json and <file>.own.bin.
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { FILES, importer, say, sum, type List } from '../src/lists.ts';
import { stands as counts, type Stood } from '../src/whole.ts';

const room = resolve(process.argv[2]!), here = new URL('..', import.meta.url).pathname, out = mkdtempSync(`${room}/node_modules/.things-`);
const { build } = await import(`${room}/node_modules/vite/dist/node/index.js`) as { build: (o: object) => Promise<unknown> };
const NONE = '\0none', ANY = 'const none = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? undefined : k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? () => [][Symbol.iterator]() : none), apply: () => none, construct: () => none, has: () => true }); export default none; export { none as "module.exports" };';
const plugin = {
  name: 'things', enforce: 'pre',
  resolveId: (id: string, by?: string) => (/^@dimforge\/rapier/.test(id) ? NONE : id.endsWith('?url') ? `\0at:${id.startsWith('/') ? room + id : resolve(by!, '..', id)}` : null),
  load: (id: string) => (id === NONE ? ANY : id.startsWith('\0at:') ? `export default ${JSON.stringify(id.slice(4).replace(/\?url$/, ''))};` : null),
  transform(code: string, id: string) {
    const put = (was: string, now: string): void => { if (!code.includes(was)) throw new Error(`${id} has changed: ${was}`); code = code.replace(was, now); };
    if (id.endsWith('look/catalogue/catalogue.ts')) { put('put(g: Green, name: K, o: PutProp = {}): number {', 'of = ["", ""]; put(g: Green, name: K, o: PutProp = {}): number { (globalThis as any).SET?.(this.of, name, o, g);'); put("new Props(its, b, p)", "Object.assign(new Props(its, b, p), { of: [bin, pageAt].map((q) => q.split('/').at(-1)!.replace(/[.][^]*/, '')) })"); put('g.name = name; return g;', 'g.name = name; return Object.assign(g, { alone: { of: this.of, name, near } });'); }
    // (a mesh says what it was drawn as)
    if (id.endsWith('look/green/green.ts')) put('return bounded(g);', 'return Object.assign(bounded(g), { madeOf: this });');
    // (there are no workers here: the page's own way out draws the shapes at once)
    if (id.endsWith('zone/city/shapes.ts')) put('asks(id, { phone, breaks }).then(unpack,', "(Promise.reject(new Error('no worker')) as Promise<never>).then(unpack,");
    if (id.endsWith('look/pictures.ts')) put('export const pictureAt', "export const pictureAt = async (url: string): Promise<THREE.Texture> => Object.assign(new THREE.Texture(), { name: url });\nconst pictureWas"), /* (its decoder is a worker, which says nothing here) */ put('export async function compressed(', "export const compressed = async (url: string, ..._more: unknown[]): Promise<THREE.Texture> => Object.assign(new THREE.Texture(), { name: url });\nasync function compressedWas(");
    // (a coffin on its trestles gets its place from the people who carry it, and nobody is here: it rests where they take it up. What they hold in their hands comes with them)
    if (id.endsWith('coffin-wall/funeral.ts')) put('to.copy(this.m[i]!); } }));', 'to.copy(this.m[i]!); } })); { const b = bier(0), y = Y + REST.high; this.group.position.set(b.x, y, b.z); this.group.rotation.set(0, b.yaw, 0); this.put(0, b.x, y + .82, b.z, b.yaw); for (const i of [1, 2, 3]) this.m[i]!.makeScale(0, 0, 0); }');
    // (what tools/the-city.ts calls by its name)
    if (id.endsWith('city/painters/lift-cars.ts')) put('export default paints', 'export { RUN, turns, fills }; export default paints');
    if (id.endsWith('city/painters/things.ts')) put('export default paints', 'export { CUTS, SELLS, THIN, cutOf, dyeOf, faded, turnOf, nearest }; export default paints');
    if (id.endsWith('src/things/signs.ts')) put('export interface Says', 'export { CELLS }; export interface Says');
    if (id.endsWith('zone/open/hooks.ts')) put('export default {', 'export { iron, baked }; export default {');
    if (id.endsWith('zone/open/rooms.ts')) put('function sign(s: Shape)', 'export { sign, BESIDE }; function sign(s: Shape)');
    return code;
  },
};
let failures = 0; const entry = `${room}/.things-entry.ts`, mine = `${room}/.things-city.ts`; copyFileSync(new URL('the-city.ts', import.meta.url), mine); writeFileSync(entry, "export { theCity } from './.things-city';\nexport const looks = import.meta.glob('/src/districts/*/look.ts', { import: 'load' });\nexport { candles } from '/src/look/things/candles';\nexport { skylineOf, skylineCard } from '/src/zone/city/skyline';\nexport { COVERS as theatre } from '/src/districts/red-door/afar-where';\n");
try {
  await build({ plugins: [plugin], configFile: false, root: room, cacheDir: `${out}/cache`, logLevel: 'error', publicDir: false, build: { ssr: true, outDir: out, emptyOutDir: false, minify: false, target: 'node24', assetsInlineLimit: 0, rollupOptions: { input: entry, external: [/^three/], output: { inlineDynamicImports: true, entryFileNames: 'things.mjs' } } } });
  // (V2's river has a tide by the computer's clock, twice a day of its 48 minutes, and boats go up and down with it. Our river stands at its low water, so it is always three in the morning here: asked at high tide, they once hung a metre over the water)
  Date.now = () => 3 * 120_000;
  const any = globalThis as any, set: { list: string; page: string; name: string; near?: number; paint?: string; dirt?: number; at: number[]; g: object }[] = [];
  const { Box3, Matrix4, Vector3 } = await import('three'), meshes: Record<string, (string | number)[][]> = {}, own: object[] = [], raw: Buffer[] = [], odd: string[] = []; let long = 0;
  const keeps = (a: any): [string, number, number] => { const b = Buffer.from(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)), at = long; raw.push(b); long += b.length; const pad = -long & 7; if (pad) { raw.push(Buffer.alloc(pad)); long += pad; } return [a.constructor.name, at, a.length]; };
  const shapeOf = (g: any) => ({ index: g.index && keeps(g.index.array), numbers: Object.fromEntries(Object.entries(g.attributes).map(([k, a]: [string, any]) => [k, [a.itemSize, a.normalized ? 1 : 0, ...keeps(a.array)]])), draws: isFinite(g.drawRange.count) ? [g.drawRange.start, g.drawRange.count] : undefined });
  const skinOf = (m: any) => { const c = (q: any) => (q?.isColor ? [q.r, q.g, q.b] : undefined); return { name: m?.name || undefined, type: m?.type, colour: c(m?.color), glow: c(m?.emissive), power: m?.emissiveIntensity, corners: m?.vertexColors || undefined, /* (what it works out by itself, that no number tells) */ nodes: Object.keys(m ?? {}).filter((k) => /Node$/.test(k) && m[k] && k !== 'lightsNode'), rough: m?.roughness, metal: m?.metalness, side: m?.side, clear: m?.transparent ? m.opacity : undefined, adds: m?.blending === 2 || undefined, picture: m?.map?.name || undefined }; };
  /** what stands in the scene that a district hands over: its things of the catalogue with their true places. The rest goes into `own` */
  const stands = (district: string, things: any[], zero = [0, 0, 0]) => {
    const got: any[] = [], seen = new Set<string>(), used = new Set<object>(), rest: string[] = []; let hidden = 0, twice = 0;
    for (const t of things) { t.updateMatrixWorld?.(true); t.traverse?.((o: any) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return; let off = false, path = ''; for (let p = o; p; p = p.parent) { off ||= !p.visible; if (p !== o) path = `${p.name || ''}/${path}`; }
      const each: any[] = []; if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { const m = new Matrix4(); o.getMatrixAt(i, m); each.push(m.premultiply(o.matrixWorld)); } else each.push(o.matrixWorld.clone());
      const real = each.filter((m) => Math.abs(m.determinant()) > 1e-9), g = o.geometry, puts = g?.alone ? [{ list: g.alone.of[0], page: g.alone.of[1], name: g.alone.name, near: g.alone.near, paint: undefined as string | undefined, at: new Matrix4().toArray(), g }] : g?.madeOf ? set.filter((q) => q.g === g.madeOf) : [];
      if (g?.attributes?.position?.count) { g.boundingBox ?? g.computeBoundingBox(); const all = new Box3(); for (const m of real) all.union(g.boundingBox.clone().applyMatrix4(m)); (meshes[district] ??= []).push([`${path}${o.name || o.type}`, [o.material].flat()[0]?.name || [o.material].flat()[0]?.type || '', Math.round((g.index?.count ?? g.attributes.position.count) / 3), real.length, off ? 0 : 1, ...(all.isEmpty() ? [] : [...all.min.toArray(), ...all.max.toArray()].map((v, i) => +(v + zero[i % 3]!).toFixed(2)))]); }
      if (puts.length) {
        used.add(puts[0]!.g); for (const q of puts) for (const m of real) {
          const at = m.clone().multiply(new Matrix4().fromArray(q.at)).toArray(), key = `${q.list}/${q.name}/${q.paint ?? ''} ${[at[12], at[13], at[14], at[0], at[2]].map((v: number) => Math.round(v * 50)).join(' ')}`;
          if (off) { hidden++; continue; } /* (one that has a finer and a lighter form stands once) */ if (seen.has(key)) { twice++; continue; } seen.add(key); const { g: _g, at: _a, ...what } = q; got.push({ ...what, at: at.map((v: number) => +v.toFixed(4)) });
        }
        const drawn = (g.drawRange.count < Infinity ? g.drawRange.count : g.index?.count ?? 0) / 3, told = puts.reduce((n, q) => n + ((q as any).triangles ?? 0), 0); if (told && drawn > told * 1.02 + 12) odd.push(`${district} ${path}${o.name}: ${Math.round(drawn - told)} of ${Math.round(drawn)} triangles are no thing of the catalogue`);
        return;
      }
      const n = Math.round((g?.index?.count ?? g?.attributes?.position?.count ?? 0) / 3); rest.push(`${path}${o.name || 'unnamed'} [${[o.material].flat()[0]?.name || [o.material].flat()[0]?.type || ''}]: ${n} x ${real.length}${off ? ' (hidden)' : ''}`);
      if (n && g.attributes.position?.array) own.push({ district, path, name: o.name || '', /* (houses that a district sets behind itself: tools/pack-towers.ts) */ pack: ((p) => p && { n: p.n, span: p.span, wide: p.wide, round: p.round })(o.userData?.pack), skin: skinOf([o.material].flat()[0]), triangles: n, hidden: off || undefined, /* (m from the eye: it thins out and is gone) */ leaves: o.userData?.leaves, city: o.userData?.city || undefined, shade: o.castShadow || undefined, points: o.isPoints || undefined, shape: shapeOf(g), at: real.map((m) => m.toArray().map((v: number) => +v.toFixed(4))), dyes: o.instanceColor ? keeps(o.instanceColor.array) : undefined });
    }); }
    // (drawn, and in no mesh that it handed over: its shapes went into one of its own making)
    const lost = [...new Set(set.filter((q) => !used.has(q.g)))]; return { got, rest, hidden, twice, lost };
  };
  const moves = (district: string, movers: any[]) => { movers.forEach((v, i) => { const m = new Matrix4(); v.at(0, m); if (m.equals(new Matrix4())) odd.push(`${district}: mover ${i} has no place of its own yet`); const g = v.shape.build(); own.push({ district, path: 'movers/', name: `mover ${i}`, skin: { type: 'scan' }, triangles: g.index.count / 3, shade: true, shape: shapeOf(g), at: [m.toArray().map((q: number) => +q.toFixed(4))] }); }); };
  any.fetch = async (at: string) => { const b = readFileSync(String(at).replace(/^file:\/\//, '')); return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), json: async () => JSON.parse(b.toString()), text: async () => b.toString(), blob: async () => new Blob([b]) }; };
  // (what a district paints on a sheet of its own, names on signs above all, is not asked for here: a sheet that takes everything)
  const sheet: any = new Proxy(function () {}, { get: (_t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? () => [][Symbol.iterator]() : k === 'width' || k === 'height' ? 64 : /* (a picture that is asked for has come) */ k === 'addEventListener' ? (what: string, f: (e: object) => void) => { if (what === 'load') setTimeout(() => f.call(sheet, {}), 0); } : sheet), set: () => true, apply: () => sheet, construct: () => sheet });
  any.document = { createElement: () => sheet, createElementNS: () => sheet, fonts: { load: async () => [], ready: Promise.resolve() }, addEventListener() {} }; any.addEventListener = any.dispatchEvent = () => {}; any.createImageBitmap ??= async () => ({ width: 64, height: 64, close() {} }); any.OffscreenCanvas ??= function () { return sheet; }; any.Image ??= function () { return sheet; }; /* (without a network it would wait for one for ever) */ Object.defineProperty(any.navigator, 'onLine', { value: true });
  any.SET = ([list, page]: [string, string], name: string, o: any, g: any) => { set.push({ list, page, name, ...(o.near === undefined ? {} : { near: o.near }), ...(o.paint ? { paint: o.paint } : {}), ...(o.dirt === undefined ? {} : { dirt: o.dirt }), at: [...g.m.elements], g }); };
  const { room: city } = await import('../src/room.ts'), drawn = (id: string): number[] => { const f = Object.entries(city.districts as Record<string, (o: object) => any>).find(([k]) => k.includes(`/${id}/`))?.[1], at = f?.({ phone: false }).at; return at ? [at.x, at.y, at.z] : [0, 0, 0]; };
  const { theCity, looks, candles, skylineOf, skylineCard, theatre } = await import(`${out}/things.mjs`) as { theCity: (pieces: object[], drawn: unknown, palette: number[], solids: object[]) => Promise<any>; skylineCard: { covers: object[] }; theatre: object[]; skylineOf: (o: object) => Promise<any>; candles: (at: unknown) => { mesh: object }; looks: Record<string, () => Promise<(o: object) => Promise<any>>> }, all: Record<string, unknown> = {}, failed: string[] = [];
  const citys = async (): Promise<any> => {
    const { plainCity } = await import('../src/room.ts'), c = await plainCity(), file = city.unpackCity(new Uint8Array(gunzipSync(readFileSync(new URL('../assets/city.gz', import.meta.url)))));
    const d = await theCity(file.city.pieces, c.drawn, c.palette, c.solids); console.log('the city itself:', d.told, d.doors.panes.length, 'panes,', d.doors.boards.length, 'boards'); if (process.argv[3]) { writeFileSync(`${process.argv[3]}.posts.json`, JSON.stringify({ posts: d.posts, papers: d.papers })); writeFileSync(`${process.argv[3]}.doors.json`, JSON.stringify(d.doors)); writeFileSync(`${process.argv[3]}.signs.json`, JSON.stringify(d.signs)); } return d;
  };
  // (what one sees from all over the city, the theatre's name, the wheel, the chimneys, is a look that no district has)
  for (const [path, open] of [...Object.entries(looks), ['/src/districts/skyline/look.ts', async () => skylineOf] as const, ['/src/districts/the-city/look.ts', async () => citys] as const]) {
    const id = path.split('/').at(-2)!; set.length = 0; if (process.argv[4] && !process.argv[4].split(',').includes(id)) continue;
    try {
      const d: any = await Promise.race([open().then((load) => load({ phone: false })), new Promise((_, no) => { setTimeout(() => no(new Error('it never comes')), 20000); })]), at = d.at ?? { x: 0, y: 0, z: 0 };
      // (some hang their lists up later, once they have come: `void handMesh(plan).then(..)`)
      const stuff = [...(d.things ?? []), ...(d.candles?.length ? [candles(d.candles).mesh] : [])]; let is = stands(id, []), before = own.length, bytes = long, pieces = raw.length; for (let i = 0; i < 12; i++) { await new Promise((r) => { setTimeout(r, 250); }); own.length = before; delete meshes[id]; long = bytes; raw.length = pieces; is = stands(id, stuff, [at.x, at.y, at.z]); if (!is.lost.length) break; }
      // (what it moves gets its place with the first pictures: a hen, a wheel, a bar in the rolls. Two seconds of them, seen from its middle)
      if (d.draw) { const all = new Box3(); for (const q of meshes[id] ?? []) if (q.length > 5) all.union(new Box3(new Vector3(...q.slice(5, 8) as [number, number, number]), new Vector3(...q.slice(8, 11) as [number, number, number]))); const eye = all.getCenter(new Vector3());
        try { for (let i = 0; i < 60; i++) d.draw(1 / 30, eye); } catch (e) { odd.push(`${id}: it can't be drawn here, so its movers stand as they were made: ${String((e as Error).message).slice(0, 100)}`); }
        own.length = before; delete meshes[id]; long = bytes; raw.length = pieces; is = stands(id, stuff, [at.x, at.y, at.z]); }
      // (shapes that its `look` adds to those of its worker, which are all that src/dressed.ts knows)
      { const has = Object.entries(city.districts as Record<string, (o: object) => any>).find(([k]) => k.includes(`/${id}/`))?.[1]({ phone: false })?.look ?? {}, mine = d.look ?? {};
        for (const [name, s] of Object.entries((mine.shapes ?? {}) as Record<string, any>)) { const was = has.shapes?.[name]?.triangles ?? 0; if (s.triangles === was) continue; if (was) { odd.push(`${id}: its shapes ${name} have ${s.triangles} triangles, and ${was} without its look`); continue; } const g = s.build(); own.push({ district: id, path: 'shapes/', name, skin: { type: 'scan' }, triangles: g.index.count / 3, shade: true, shape: shapeOf(g), at: [new Matrix4().toArray()] }); }
        for (const [k, s] of Object.entries(mine as Record<string, any>)) if (k !== 'shapes' && typeof s?.triangles === 'number' && s.triangles !== (has[k]?.triangles ?? 0)) odd.push(`${id}: its ${k} have ${s.triangles} triangles, and ${has[k]?.triangles ?? 0} without its look`); }
      moves(id, d.look?.movers ?? []); if (is.lost.length) odd.push(`${id}: ${is.lost.length} things were drawn into no mesh that stands: ${[...new Set(is.lost.map((q) => `${q.list}/${q.name}`))].slice(0, 6).join(', ')}`);
      if (is.hidden) odd.push(`${id}: ${is.hidden} things are hidden at first`);
      all[id] = { at: [at.x, at.y, at.z], set: is.got, rest: is.rest };
    } catch (e) { failed.push(`${id}: ${String((e as Error).message).slice(0, 160)}`); /* (its things stand by now; what it still waits for is a sheet of painted names) */ const at = drawn(id); all[id] = { at, set: set.map(({ g: _g, at: m, ...q }) => ({ ...q, at: m.map((v) => +v.toFixed(4)) })), failed: true }; }
  }
  // (the plain city's boxes in whose place a landmark stands for good. The theatre's come back from afar: its two flat walls are not drawn yet)
  if (process.argv[3]) writeFileSync(`${process.argv[3]}.skyline.json`, JSON.stringify(skylineCard.covers.filter((q) => !theatre.includes(q))));
  writeFileSync(process.argv[3] ?? `${here}src/room/things.json`, JSON.stringify(all)); const list = Object.values(all).flatMap((d: any) => d.set), kinds = new Set(list.map((q: any) => `${q.list}/${q.name}`));
  console.log(Object.keys(all).length, 'districts,', list.length, 'things of', kinds.size, 'kinds'); failures = failed.length; console.log('failed', failed.length, failed.join('\n'));;
  const beside = process.argv[3] ?? `${here}src/room/things.json`; writeFileSync(`${beside}.own.json`, JSON.stringify(own)); writeFileSync(`${beside}.meshes.json`, JSON.stringify(meshes)); writeFileSync(`${beside}.own.bin`, Buffer.concat(raw)); console.log(own.length, 'meshes of its own and movers,', long, 'bytes'); console.log(odd.join('\n'));
  // (what the packed lists are held against: only a run for all districts in which none failed counts)
  if (process.argv[3] && !process.argv[4] && !failures) { const things: Stood = {}; for (const [d, { at, set: s }] of Object.entries(all) as [string, any][]) for (const p of s) counts(things, d, `${p.list}/${p.name}`, 0, [0, 1, 2].map((i) => p.at[12 + i] + (at?.[i] ?? 0)));
    say({ by: importer(), lists: Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, sum(readFileSync(`${process.argv[3]}${f}`))])) as Record<List, string>, things }); }
} finally { rmSync(entry); rmSync(mine, { force: true }); rmSync(out, { recursive: true }); }
process.exit(failures ? 1 : 0);
