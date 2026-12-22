// Draws the road demo from the trailer's cameras. Build it first: wshard build zones/roads/demo --no-cook. node tools/compare.ts <folder> [part of a name]
import { mkdirSync, writeFileSync } from 'node:fs';
import { drawPicture, type Look } from '@engine2/sdk/picture';
import { readPack } from '@engine2/sdk/read';
import { looks as village, sky } from '../../village/looks.ts';
import { looks } from '../looks.ts';

const CAMERAS: { name: string; p: number[]; q?: number[]; to?: number[]; fov: number }[] = [
  { name: 'flight-5.0', p: [275.82, 36.6717, -366.5794], q: [-0.0713, 0.9886, 0.0518, 0.1222], fov: 58 },
  { name: 'grid-33.0', p: [486.8103, 314.7337, 550.1072], q: [-0.1656, 0.3145, 0.0558, 0.933], fov: 50 },
  { name: 'round', p: [262, 16, -248], to: [282, 0, -284], fov: 55 },
  { name: 'gate', p: [283, 2.2, 30], to: [262, 1, -40], fov: 60 },
  { name: 'cliff', p: [276, 5, 150], to: [300, 14, 0], fov: 60 },
];
const [folder = '.', only = '', file = new URL('../../../out/road-demo.wspack', import.meta.url).pathname] = process.argv.slice(2), pack = readPack(file);
mkdirSync(folder, { recursive: true });
const all: Record<string, Look> = { ...village, ...looks };
for (const c of CAMERAS) if (c.name.includes(only)) {
  writeFileSync(`${folder}/${c.name}.png`, drawPicture(pack, { from: c.p as [number, number, number], turn: c.q as [number, number, number, number], to: c.to as [number, number, number], degrees: c.fov, width: 640, height: 360, smooth: 2, seconds: 20, looks: all, sky }));
  console.log(c.name);
}
