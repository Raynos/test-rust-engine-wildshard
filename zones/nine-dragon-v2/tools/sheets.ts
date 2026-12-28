// Copies the room's own painted sheets as pictures that the zone can read, no larger than they are seen here.
//   node tools/sheets.ts <room folder>
import { copyFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const room = resolve(process.argv[2]!), here = new URL('..', import.meta.url).pathname;
const SHEETS: readonly (readonly [string, string, number, number, ('png' | 'jpeg')?])[] = [
  ['green/leaves', 'leaves', 256, 192, 'png'], ['green/cloth', 'cloth', 1024, 768], ['green/awnings', 'awnings', 1024, 768], ['green/goods', 'goods', 2048, 1024], ['green/goods-form', 'goods-form', 1024, 512], ['green/wear', 'wear', 512, 512, 'png'], ['green/creases', 'creases', 512, 512],
  ['green/rock', 'rock', 640, 800], ['painted/streaks', 'streaks', 512, 256], ['painted/rooms', 'rooms', 1024, 683], ['painted/shops', 'shops', 1024, 683], ['painted/bills', 'bills', 1024, 683, 'png'],
];
for (const [from, to, w, h, kind = 'jpeg'] of SHEETS) {
  const p = await loadImage(`${room}/src/look/${from}.webp`), c = createCanvas(w, h), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(p, 0, 0, w, h);
  const data = kind === 'png' ? c.toBuffer('image/png') : c.toBuffer('image/jpeg', 90); writeFileSync(`${here}assets/${to}.${kind === 'png' ? 'png' : 'jpg'}`, data); console.log(to, data.length);
}
// How its leaves are cut: src/foliage.ts reads it.
copyFileSync(`${room}/src/look/green/leaves.json`, `${here}assets/leaf-cuts.json`);
