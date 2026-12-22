#!/usr/bin/env node
// Puts the previews of a folder on one sheet: node sheet.ts <folder> [columns] [width of one]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { decodePng, encodePng } from '../flight/src/picture.ts';

const folder = resolve(process.argv[2] ?? 'out/gen'), files = readdirSync(folder).filter((f) => /^gen-\d+\.png$/.test(f)).sort(), across = +(process.argv[3] ?? Math.ceil(Math.sqrt(files.length))), W = +(process.argv[4] ?? 640), gap = 6;
if (!files.length) throw new Error(`no gen-*.png in ${folder}; make them with --preview`);
const H = Math.round((W * 9) / 16), down = Math.ceil(files.length / across), width = across * (W + gap) + gap, height = down * (H + gap) + gap, data = new Uint8Array(width * height * 4).fill(255);
files.forEach((f, i) => {
  const p = decodePng(readFileSync(join(folder, f))), x0 = gap + (i % across) * (W + gap), y0 = gap + Math.floor(i / across) * (H + gap), k = p.width / W;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
    // the mean of what lands on this pixel
    const ax = Math.floor(x * k), bx = Math.max(ax + 1, Math.floor((x + 1) * k)), ay = Math.floor(y * k), by = Math.max(ay + 1, Math.floor((y + 1) * k)); let sum = 0, n = 0;
    for (let v = ay; v < Math.min(by, p.height); v++) for (let u = ax; u < Math.min(bx, p.width); u++) { sum += p.rgba[(v * p.width + u) * 4 + c]; n++; }
    data[((y0 + y) * width + x0 + x) * 4 + c] = n ? sum / n : 0;
  }
});
const file = join(folder, 'sheet.png'); writeFileSync(file, encodePng({ rgba: data, width, height })); console.log(`${files.length} zones on ${file}`);
