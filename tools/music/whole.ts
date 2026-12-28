// Is there a file for each piece that a zone or the world names, and is it as long as they say?
//
//   node tools/music/whole.ts [folder, out/music]
//
// Without a browser and without a sound. Ends with 1 if something is missing, too long, or left over.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { lengths, rests } from './lengths.ts';

const root = join(import.meta.dirname, '../..'), [folder = join(root, 'out/music')] = process.argv.slice(2);
const script = readFileSync(join(root, 'web/music.js'), 'utf8'), EDGE = Number(/EDGE = ([\d.]+)/.exec(script)![1]), MOST = 1.5e6;
const loops = new Map(lengths().map(([name, seconds]) => [`music-${name}.m4a`, seconds]));
const there = new Set(readdirSync(folder).filter((n) => /^music-.*\.m4a$/.test(n))), wrong: string[] = [];
let bytes = 0;
if (!loops.size) wrong.push('nobody names a piece');
for (const [name, secs] of loops) {
  if (!there.delete(name)) { wrong.push(`${name} is missing`); continue; }
  const data = readFileSync(join(folder, name)), head = data.indexOf('mvhd');
  bytes += data.length;
  if (data.length > MOST) wrong.push(`${name} has ${data.length} bytes, more than ${MOST}`);
  if (head < 0 || data[head + 4] !== 0) { wrong.push(`${name} is no .m4a that this check can read`); continue; }
  const long = data.readUInt32BE(head + 20) / data.readUInt32BE(head + 16);
  if (Math.abs(long - secs - 2 * EDGE) > 0.1) wrong.push(`${name} has ${long.toFixed(2)} s, not ${(secs + 2 * EDGE).toFixed(2)}: render it again`);
}
for (const name of there) { if (rests(name.slice('music-'.length, -'.m4a'.length))) console.log(`${name} stays here: its zone stands in no cell of the world`); else wrong.push(`${name} is in no list`); }
for (const w of wrong) console.log(`WRONG ${w}`);
console.log(`${wrong.length ? `${wrong.length} wrong` : "all right"}: ${loops.size} pieces, ${(bytes / 1e6).toFixed(1)} MB`);
process.exitCode = wrong.length ? 1 : 0;
