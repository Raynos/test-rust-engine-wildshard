// The things that tools/import-things.ts found, as the zone's own files: assets/things.bin (their shapes at hand, packed as the room has them), assets/things.json (where each lies in it, its
// pieces of the picture, and every place it stands at) and assets/things.jpg (only those parts of the room's picture pages that a thing wears, `SCALE` as sharp).
//   node tools/pack-things.ts <room folder> <what import-things wrote> [district ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage, type Image } from '@napi-rs/canvas';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { newest, noted } from '../src/lists.ts';

const SCALE = .5, WIDE = 2048, PAD = 2, [room, file, ...only] = process.argv.slice(2), from = `${room}/src/look/catalogue/`, assets = new URL('../assets/', import.meta.url).pathname;
interface Put { list: string; page: string; name: string; near?: number; paint?: string; dirt?: number; at: number[] }
interface Rect { list: string; x: number; y: number; w: number; h: number; to: [number, number] }
const newer = newest('pack-things', file!); await MeshoptDecoder.ready;
const said = JSON.parse(readFileSync(file!, 'utf8')) as Record<string, { at?: number[]; set: Put[] }>, lists = new Map<string, { facts: any; bytes: Uint8Array; page: Image }>();
const open = async ({ list, page }: Put) => { let l = lists.get(list); if (!l) lists.set(list, l = { facts: JSON.parse(readFileSync(`${from}${list}.json`, 'utf8')).props, bytes: readFileSync(`${from}${list}.bin`), page: await loadImage(readFileSync(`${from}${page}.webp`)) }); return l; };
const kinds = new Map<string, any>(), rects = new Map<string, Rect>(), bytes: Uint8Array[] = []; let long = 0, triangles = 0, placed = 0;
const linear = (v: number): number => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), WHITE = 8;
const keep = (b: Uint8Array): [number, number] => { const at = long; bytes.push(b); long += b.length; return [at, b.length]; };
for (const [district, d] of Object.entries(said)) {
  if ((only.length && !only.includes(district)) || !d.at) continue;
  for (const p of d.set) {
    const dirt = Math.round((p.dirt ?? .5) * 4) / 4, id = `${p.list}/${p.name}/${p.paint ?? ''}/${dirt}`; let k = kinds.get(id);
    if (!k) {
      const l = await open(p), f = l.facts[p.name]; if (!f) throw new Error(`${district} sets out ${p.list}/${p.name}, and that list has no such thing`);
      const q = f.near.at(-1), v = l.bytes.subarray(q.v[0], q.v[0] + q.v[1]), i = l.bytes.subarray(q.i[0], q.i[0] + q.i[1]), raw = new Uint8Array(q.corners * 20), look = new DataView(raw.buffer), way = p.paint ? f.paints.indexOf(p.paint) : 0, W = l.page.width, H = l.page.height;
      MeshoptDecoder.decodeVertexBuffer(raw, q.corners, 20, v);
      const flat = createCanvas(1, 1).getContext('2d'); const box = new Map<number, [number, number, number, number]>(); for (let c = 0; c < q.corners; c++) { const m = raw[c * 20 + 6]!, x = look.getUint16(c * 20 + 12, true) / 65535 + way * f.steps[m], y = look.getUint16(c * 20 + 14, true) / 65535, b = box.get(m) ?? [9, 9, -9, -9]; box.set(m, [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]); }
      const wears: Record<number, [string, number] | [number, number, number]> = {}; for (const [m, b] of box) { const x = Math.floor(b[0] * W), y = Math.floor(b[1] * H), w = Math.max(1, Math.ceil(b[2] * W) - x), h = Math.max(1, Math.ceil(b[3] * H) - y), key = `${p.list} ${x} ${y} ${w} ${h}`;
        // (paint of one colour goes into its corners: on the picture it lay in spots a few points wide, where a JPEG lets the colours run into one another, and all of it came out grey)
        if (w <= 2 && h <= 2) { flat.drawImage(l.page, x, y, 1, 1, 0, 0, 1, 1); wears[m] = [...flat.getImageData(0, 0, 1, 1).data.subarray(0, 3)].map((v) => +linear(v / 255).toFixed(5)) as [number, number, number]; continue; }
        if (!rects.has(key)) rects.set(key, { list: p.list, x, y, w, h, to: [0, 0] }); wears[m] = [key, way * f.steps[m]]; }
      kinds.set(id, k = { name: `${p.list}/${p.name}`, corners: q.corners, triangles: q.triangles, v: keep(v), i: keep(i), reach: f.reach, drop: f.hang ? f.size[1] : -(f.rise ?? 0), dirt, wears, page: [W, H], at: [] }); triangles += q.triangles;
    }
    k.at.push([district, ...p.at.map((v, i) => +(v + (i > 11 && i < 15 ? d.at![i - 12]! : 0)).toFixed(4))]); placed += k.triangles;
  }
}
// (what is cut out lies in rows, the tallest first; its rim is drawn on around it, so that nothing of a neighbour shows in it from afar)
const size = (r: Rect): [number, number] => [Math.max(1, Math.round(r.w * SCALE)), Math.max(1, Math.round(r.h * SCALE))]; let x = 0, y = 0, high = 0, used = 0;
const rows = [...rects.values()].sort((a, b) => b.h - a.h || b.w - a.w); for (const r of rows) { const [w, h] = size(r); if (x + w + PAD * 2 > WIDE) { x = 0; y += high; high = 0; } r.to = [x + PAD, y + PAD]; x += w + PAD * 2; high = Math.max(high, h + PAD * 2); used += w * h; }
if (x + WHITE * 2 > WIDE) { x = 0; y += high; high = 0; } const white = [x + WHITE, y + WHITE] as const; high = Math.max(high, WHITE * 2); // (and one white spot for what has its colour in its corners)
const H = Math.ceil((y + high) / 4) * 4, sheet = createCanvas(WIDE, H), g = sheet.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(white[0] - WHITE, white[1] - WHITE, WHITE * 2, WHITE * 2);
for (const r of rows) { const [w, h] = size(r), { page } = lists.get(r.list)!; for (const [a, b] of [[-PAD, -PAD], [PAD, -PAD], [-PAD, PAD], [PAD, PAD], [-PAD, 0], [PAD, 0], [0, -PAD], [0, PAD], [0, 0]] as const) g.drawImage(page, r.x, r.y, r.w, r.h, r.to[0] + a, r.to[1] + b, w, h); }
const out = [...kinds.values()].map((k) => ({ ...k, page: undefined, wears: Object.fromEntries(Object.entries(k.wears as Record<number, [string, number] | [number, number, number]>).map(([m, wear]) => { if (wear.length === 3) return [m, [0, white[0] / WIDE, 0, white[1] / H, ...wear]]; const [key, step] = wear, r = rects.get(key)!, [w, h] = size(r), [W, P] = k.page; /* (u' = u * a + b) */ const a = w / r.w * W / WIDE, c = h / r.h * P / H; return [m, [a, r.to[0] / WIDE - (r.x / W - step) * a, c, r.to[1] / H - r.y / P * c].map((v) => +v.toFixed(7))]; })) }));
const picture = sheet.toBuffer('image/jpeg', 90), all = Buffer.concat(bytes); writeFileSync(`${assets}things.jpg`, picture); writeFileSync(`${assets}things.bin`, all); writeFileSync(`${assets}things.json`, JSON.stringify(out));
// (what the room sets out in all, also when only some districts are packed here: src/whole.ts holds the build against it. By district and kind how many, their triangles, and the box round the places they stand at, in the city's metres)
const each: Record<string, Record<string, number[]>> = {};
for (const [d, { at, set }] of Object.entries(said)) for (const p of set) {
  const q = ((each[d] ??= {})[`${p.list}/${p.name}`] ??= [0, 0, 1e9, 1e9, 1e9, -1e9, -1e9, -1e9]), n = (await open(p)).facts[p.name].near.at(-1).triangles; q[0]!++; q[1]! += n;
  for (let i = 0; i < 3; i++) { const v = +(p.at[12 + i]! + (at?.[i] ?? 0)).toFixed(1); q[2 + i] = Math.min(q[2 + i]!, v); q[5 + i] = Math.max(q[5 + i]!, v); }
}
const { code } = JSON.parse(readFileSync(new URL('../source.json', import.meta.url), 'utf8')) as { code: string }; writeFileSync(`${assets}things.count.json`, JSON.stringify({ code, things: Object.fromEntries(Object.entries(said).filter(([, d]) => d.set.length).map(([k, d]) => [k, d.set.length])), kinds: each }).replace(/("[^"]+":\[)/g, '\n $1'));
if (!only.length) noted('pack-things', newer); // (git holds a part of them: src/whole.ts counts what stands)
console.log(out.length, 'kinds,', out.reduce((s, k) => s + k.at.length, 0), 'things,', triangles, 'triangles stored,', placed, 'placed; picture', WIDE, 'x', H, `${Math.round(used / WIDE / H * 100)} % used,`, picture.length, 'bytes; shapes', all.length, 'bytes');
