// A material that says "keep my picture" (docs/architecture.md, `far_NAME`) must show it at every distance, in a real picture.
//   node keeps.ts path FOLDER                 writes FOLDER/keeps.path.json for stills.ts: each place of keeps.json, from near to far
//   node keeps.ts judge FOLDER SIDE           reads the stills of that side and says which distance has lost the picture. RED ends with 1.
// It takes the same 16 x 32 m of rock from each still, brings it to half a metre a cell, and measures how much single cells differ from
// the ones round them. Bare paint has less than half of what the nearest still has.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng } from '../flight/src/picture.ts';
interface Place { name: string; cell: [number, number]; /** what the camera looks at */ at: [number, number, number]; /** the face's own place, from where `away` counts */ face: [number, number]; from: [number, number]; up: number; away: number[]; least: number }
const PLACES = JSON.parse(readFileSync(join(import.meta.dirname, 'keeps.json'), 'utf8')) as Place[], [what, folder, side] = process.argv.slice(2), HALF_VIEW = Math.tan(Math.PI / 6), ACROSS = 32, UP = 64, CELL = 0.5;
if (!folder || (what !== 'path' && !(what === 'judge' && side))) { console.log('node keeps.ts path FOLDER | judge FOLDER SIDE'); process.exit(2); }
const shot = (p: Place, away: number): string => `${p.name}-${away}`;
if (what === 'path') {
  writeFileSync(join(folder, 'keeps.path.json'), JSON.stringify(PLACES.flatMap((p) => p.away.map((d) => {
    const eye = [p.face[0] + p.from[0] * d, p.at[1] + p.up, p.face[1] + p.from[1] * d], to = [0, 1, 2].map((k) => p.at[k]! - eye[k]!);
    return { name: shot(p, d), poses: [[0, ...p.cell, ...eye, Math.atan2(-to[0]!, -to[2]!), Math.atan2(to[1]!, Math.hypot(to[0]!, to[2]!))]] };
  }))));
  process.exit(0);
}
/** How much single cells differ from the nine round them, as a part of the mean. */
function detail(file: string, away: number): number {
  const { width, height, rgba } = decodePng(readFileSync(file)), px = height / (2 * HALF_VIEW * away), grey = (x: number, y: number): number => { const i = (Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))) * 4; return rgba[i]! * 0.299 + rgba[i + 1]! * 0.587 + rgba[i + 2]! * 0.114; };
  const cells = Array.from({ length: ACROSS * UP }, (_, i) => {
    const step = px * CELL, x0 = width / 2 + (i % ACROSS - ACROSS / 2) * step, y0 = height / 2 + (Math.floor(i / ACROSS) - UP / 2) * step, n = Math.max(1, Math.round(step)); let sum = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) sum += grey(Math.floor(x0 + (x + 0.5) * step / n), Math.floor(y0 + (y + 0.5) * step / n));
    return sum / (n * n);
  });
  let mean = 0, off = 0; for (const c of cells) mean += c / cells.length;
  for (let y = 1; y < UP - 1; y++) for (let x = 1; x < ACROSS - 1; x++) { let round = 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) round += cells[(y + v) * ACROSS + x + u]! / 9; off += (cells[y * ACROSS + x]! - round) ** 2; }
  return Math.sqrt(off / ((UP - 2) * (ACROSS - 2))) / mean;
}
let red = 0;
for (const p of PLACES) {
  const found = p.away.map((d) => detail(join(folder, `${shot(p, d)}-000-${side}.png`), d)), first = found[0]!;
  const lost = p.away.filter((_, i) => found[i]! < p.least * first); if (lost.length) red++;
  console.log(`${lost.length ? 'RED  ' : 'GREEN'} ${p.name}: ${p.away.map((d, i) => `${d} m ${(found[i]! / first * 100).toFixed(0)} %`).join(', ')}${lost.length ? `; the picture is lost at ${lost.join(', ')} m` : ''}`);
}
process.exit(red ? 1 : 0);
