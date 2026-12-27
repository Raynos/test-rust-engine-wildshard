// Is all of the map in a built page?
//
//   node tools/map/check.ts <built page> <world.map> [zone names]
//
// The page works without any of it, so nobody would notice that a file is missing. Says what is, and ends with 1.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [page, file, ...zones] = process.argv.slice(2);
if (!page || !file) throw new Error('Usage: check.ts <built page> <world.map> [zone names]');
const wrong: string[] = [], text = (name: string): string => (existsSync(join(page, name)) ? readFileSync(join(page, name), 'utf8') : (wrong.push(`${name} is missing`), ''));
if (!text('map.js').includes('mapOf')) wrong.push('map.js reads no file about the zones');
const known = existsSync(file) ? [...readFileSync(file, 'utf8').matchAll(/^zone ([\w-]+)\nmap 1$/gm)].map((m) => m[1]!) : [];
if (!text('map.css').includes('#minimap')) wrong.push('map.css has no small map');
if (!text('menu.js').includes('goTo')) wrong.push('menu.js takes nobody to a place');
if (!text('touch.js').includes('minimap')) wrong.push("touch.js doesn't open the map");
if (!known.length) wrong.push(`${file} knows no zone: node tools/map/pictures.ts`);
for (const zone of zones) if (!known.includes(zone)) wrong.push(`${file} doesn't know ${zone}`);
let bytes = 0;
for (const zone of new Set([...known, ...zones])) {
  const file = join(page, 'menu', `above-${zone}.webp`), b = existsSync(file) ? readFileSync(file) : null;
  if (!b) { wrong.push(`menu/above-${zone}.webp is missing`); continue; }
  bytes += b.length;
  if (b.toString('latin1', 8, 15) !== 'WEBPVP8' || (b.readUInt16LE(26) & 0x3fff) !== 512 || (b.readUInt16LE(28) & 0x3fff) !== 512) wrong.push(`menu/above-${zone}.webp isn't 512 x 512`);
}
if (bytes > 1e6) wrong.push(`the pictures are ${bytes} bytes together, over 1 MB`);
console.log(wrong.length ? `The map: ${wrong.join('; ')}` : `The map: ${known.length} zones, ${Math.round(bytes / 1024)} KB of pictures`);
process.exit(wrong.length ? 1 : 0);
