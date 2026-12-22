// Draws the village from the trailer's own cameras, to lay beside the film. node tools/compare.ts <folder> [part of a name]
import { mkdirSync, writeFileSync } from 'node:fs';
import { drawPicture } from '@engine2/sdk/picture';
import { readPack } from '@engine2/sdk/read';
import { looks, sky } from '../looks.ts';

export const CAMERAS = [
  { name: 'walk-in-20.0', p: [-62, 5, 83.2], q: [-0.0103, -0.2965, -0.0032, 0.955], fov: 50 },
  { name: 'grid-33.0', p: [486.8103, 314.7337, 550.1072], q: [-0.1656, 0.3145, 0.0558, 0.933], fov: 50 },
  { name: 'grid-34.2', p: [155.7817, 119.2531, 193.1988], q: [-0.1605, 0.23, 0.0385, 0.9591], fov: 50 },
  { name: 'grid-35.0', p: [5.1102, 54.2611, 41.5365], q: [-0.1197, 0.0122, 0.0015, 0.9927], fov: 50 },
  { name: 'flight-5.0', p: [275.82, 36.6717, -366.5794], q: [-0.0713, 0.9886, 0.0518, 0.1222], fov: 58 },
  { name: 'flight-6.0', p: [202.7038, 33.4109, -159.0776], q: [-0.0805, 0.9379, 0.0293, 0.3361], fov: 58 },
  { name: 'flight-6.8', p: [106.4044, 28.6501, -25.2674], q: [0.0962, 0.9471, 0.0895, 0.2927], fov: 58 },
  { name: 'flight-7.4', p: [96.6987, 26.4046, 70.401], q: [0.1473, 0.9852, 0.0581, 0.0663], fov: 58 },
] as const;
const [folder = '.', only = '', file = new URL('../../../out/village.wspack', import.meta.url).pathname] = process.argv.slice(2), pack = readPack(file);
mkdirSync(folder, { recursive: true });
for (const c of CAMERAS) if (c.name.includes(only)) {
  const start = performance.now();
  writeFileSync(`${folder}/${c.name}.png`, drawPicture(pack, { from: c.p as unknown as [number, number, number], turn: c.q, degrees: c.fov, width: 640, height: 360, smooth: 2, seconds: 20, looks, sky }));
  console.log(`${c.name}: ${((performance.now() - start) / 1000).toFixed(1)} s`);
}
