// Writes the names of a zone's spaces and movers into its zones/<zone>/whole.txt, from the zone's own new build:
//
//   node tools/whole/names.ts out/<zone>.travel.wspack [whole.txt]
//
// Places, walks and notes in the file stay as they are. New rooms need a `place` and a `walk` line by hand.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readPack } from '../../packages/sdk/src/read.ts';

const [from, to] = process.argv.slice(2);
if (!from) throw new Error('Usage: names.ts <the zone\'s .wspack> [whole.txt]');
const { pack } = readPack(resolve(from)), file = to ?? resolve(import.meta.dirname, '../../zones', pack.zone.slug, 'whole.txt');
const isName = (l: string): boolean => /^(space|mover) /.test(l);
const was = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : ['# What has to be in this zone\'s cooked file. tools/whole/README.md says how it is read.'];
const kept = was.filter((l) => !isName(l)), note = kept.findIndex((l) => !l.startsWith('#')), at = note < 0 ? kept.length : note;
const names = [...pack.spaces.map((s) => `space ${s.name}`), ...pack.movers.map((m) => `mover ${m.name}`)];
writeFileSync(file, `${[...kept.slice(0, at), ...names, ...kept.slice(at)].join('\n').trimEnd()}\n`);
const less = (a: string[], b: string[]): string[] => { const left = [...b]; return a.filter((n) => { const i = left.indexOf(n); if (i >= 0) left.splice(i, 1); return i < 0; }); };
const old = was.filter(isName);
console.log(`${file}: ${pack.spaces.length} spaces, ${pack.movers.length} movers`);
if (old.length) for (const n of less(names, old)) console.log(`  new: ${n}`);
for (const n of less(old, names)) console.log(`  GONE: ${n}`);
