import { createCanvas, loadImage } from '@napi-rs/canvas'; import { writeFileSync } from 'node:fs';
const R = ['pine-hollow', 'cratefall', 'signal-dunes', 'brasscap', 'sky-reach', 'driftwood', 'nalati', 'mossgate'];
const c = createCanvas(1600, 2140), x = c.getContext('2d'); x.fillStyle = '#111'; x.fillRect(0, 0, 1600, 2140); x.font = '22px sans-serif';
for (let i = 0; i < 8; i++) { const im = await loadImage(`${import.meta.dir}/draw-${R[i]}.png`); const a = (i % 2) * 800, b = (i >> 1) * 535; x.drawImage(im, a, b, 798, 532); x.fillStyle = '#000'; x.fillText(R[i], a + 14, b + 30); }
writeFileSync(`${import.meta.dir}/sheet.png`, c.toBuffer('image/png'));
