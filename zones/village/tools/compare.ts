// Draws the village from the trailer's own cameras, to lay beside the film. node tools/compare.ts <folder> [part of a name]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { drawPicture } from '@engine2/sdk/picture';
import { readPack } from '@engine2/sdk/read';
import { looks, sky } from '../looks.ts';

const { cameras, seconds } = JSON.parse(readFileSync(new URL('../cameras.json', import.meta.url), 'utf8')) as { seconds: number; cameras: { name: string; position: [number, number, number]; quaternion: [number, number, number, number]; fov: number }[] };
const [folder = '.', only = '', file = new URL('../../../out/village.wspack', import.meta.url).pathname] = process.argv.slice(2), pack = readPack(file);
mkdirSync(folder, { recursive: true });
for (const c of cameras) if (c.name.includes(only)) {
  const start = performance.now();
  writeFileSync(`${folder}/${c.name}.png`, drawPicture(pack, { from: c.position, turn: c.quaternion, degrees: c.fov, width: 640, height: 360, smooth: 2, seconds, looks, sky }));
  console.log(`${c.name}: ${((performance.now() - start) / 1000).toFixed(1)} s`);
}
