// Lays everything flat that wears a picture on one sheet: the room's own words, set in type by its own sign painter, its painted street signs, the night market's own, and its pasted bills.
//   node tools/signs.ts <room folder>
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { dress } from '../src/dressed.ts';
import { room as city } from '../src/room.ts';
import { unpacker } from './unpack.ts';

const room = resolve(process.argv[2]!), here = new URL('..', import.meta.url).pathname, unpack = await unpacker(room), SIDE = 2048, HIGH = 3072;
type Rect = [u: number, v: number, wide: number, high: number, ...size: number[]];
const places: Record<string, Rect> = {}, sheet = createCanvas(SIDE, HIGH), g = sheet.getContext('2d'); g.imageSmoothingQuality = 'high';
/** `v` counts from the top; a hair inside, so that no neighbour shows */
const put = (name: string, x: number, y: number, w: number, h: number, size: readonly number[] = []): void => { places[name] = [...[(x + 1) / SIDE, (y + 1) / HIGH, (w - 2) / SIDE, (h - 2) / HIGH].map((v) => +v.toFixed(6)), ...size] as Rect; };
// ---- the painted signs of the street and of the night market (the compressed pictures stand on their heads) ----
// What glows on them is the glass tubes alone, which have a mask of their own in the room. It goes into the alpha, that these whole boards have no other use for: 1 is no tube, 1 - TUBE a tube.
const TUBE = .45;
type Cut = { x: number; y: number; w: number; h: number; size: readonly [number, number]; tubes?: unknown };
/** `red`: the light of the tubes has one colour, not the picture's */
const page = (sheetFile: string, maskFile: string, down: number, cuts: readonly Cut[], red?: readonly [number, number, number]): void => {
  const [w, h] = [2048, 1024], file = unpack(`${room}/${sheetFile}`, w), data = g.createImageData(w, h), seen = unpack(`${room}/${maskFile}`, w), wide = Math.sqrt(seen.length / 2), tall = wide / 2, at = (x: number, y: number): number => seen[(Math.min(tall - 1, Math.max(0, y)) * wide + Math.min(wide - 1, Math.max(0, x))) * 4]! / 255; for (let y = 0; y < h; y++) data.data.set(file.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  // (the mask is smaller than its picture; the room's card smooths it, and so does this)
  const tube = (x: number, y: number): number => { const u = (x + .5) * wide / w - .5, v = (h - 1 - y + .5) * tall / h - .5, i = Math.floor(u), k = Math.floor(v), a = u - i, b = v - k; return (at(i, k) * (1 - a) + at(i + 1, k) * a) * (1 - b) + (at(i, k + 1) * (1 - a) + at(i + 1, k + 1) * a) * b; };
  for (const c of cuts) for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) { const i = (y * w + x) * 4, k = tube(x, y); data.data[i + 3] = Math.round(255 * (1 - TUBE * k)); if (red) for (const e of [0, 1, 2]) data.data[i + e] = Math.round(data.data[i + e]! * (1 - k) + red[e]! * k); }
  g.putImageData(data, 0, down);
};
{
  page('src/look/street/signs.ktx2', 'src/look/street/tubes.ktx2', 0, (Object.values(city.CUT) as Cut[]).filter((c) => c.tubes));
  for (const [name, c] of Object.entries(city.CUT) as [string, { x: number; y: number; w: number; h: number }][]) put(`sign ${name}`, c.x, c.y, c.w, c.h);
  // (the market's list is not given out by its file: it is read there)
  const cut = /const CUT = (\{[\s\S]*?\n\}) as const;/.exec(readFileSync(`${room}/src/look/market/prints.ts`, 'utf8'))?.[1]; if (!cut) throw new Error("the night market's signs can't be found");
  const market = new Function(`return ${cut}`)() as Record<string, Cut>, srgb = (v: number): number => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
  page('src/look/market/prints.ktx2', 'src/look/market/prints-tubes.ktx2', 2048, Object.entries(market).filter(([name]) => name === 'market').map(([, c]) => c), [srgb(1), srgb(.38), srgb(.2)]);
  for (const [name, c] of Object.entries(market)) put(`market ${name}`, c.x, 2048 + c.y, c.w, c.h, c.size);
}
// ---- the words ----
{
  for (const [file, name] of [['song', 'Nine Dragon Song'], ['kai', 'Nine Dragon Kai']] as const) if (!GlobalFonts.register(readFileSync(`${room}/src/look/letters/${file}.woff2`), name)) throw new Error(`${name} can't be read`);
  Object.assign(globalThis, { document: { createElement: () => createCanvas(1, 1), fonts: { load: async () => [] } } });
  const ids = new Set(dress().boards.map((b) => b.id)), specs = city.SIGNS.filter((s: { id: string }) => ids.has(s.id)), atlas = new city.SignAtlas(1024); atlas.paint(specs); g.drawImage(atlas.canvas, 0, 1024);
  // (the room makes its sheet no higher than its words need)
  const { width: wide, height: high } = atlas.canvas; if (wide > 1024 || high > 1024) throw new Error(`the words need ${wide} x ${high}`);
  for (const s of specs) { const r = atlas.rect(s.id); put(`word ${s.id}`, r.u * wide, 1024 + (1 - r.v - r.dv) * high, r.du * wide, r.dv * high); }
}
// ---- the bills ----
{
  g.drawImage(await loadImage(`${room}/src/look/painted/bills.webp`), 1024, 1024, 1024, 768);
  for (let i = 0; i < 12; i++) put(`bill ${i}`, 1024 + (i % 4) * 256, 1024 + Math.floor(i / 4) * 256, 256, 256);
}
// ---- the letters of the plain city's boards, white on black: 32 in rows of twelve (the room: pages/city/letters.ts) ----
{
  const side = 80, names = ['福龍酒家', '燒臘麵館', '香燭紙紮', '龍門茶館', '長福餅店', '大城鞋店', '九龍魚市', '百福藥舖'];
  g.fillStyle = '#000'; g.fillRect(1024, 1800, 1024, 248); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${side * .86}px "Nine Dragon Kai"`;
  [...names.join('')].forEach((letter, i) => g.fillText(letter, 1024 + (i % 12 + .5) * side, 1804 + (Math.floor(i / 12) + .53) * side));
}
writeFileSync(`${here}assets/signs.png`, sheet.toBuffer('image/png')); writeFileSync(`${here}assets/signs.json`, `${JSON.stringify(places)}\n`); console.log(Object.keys(places).length, 'pictures');
