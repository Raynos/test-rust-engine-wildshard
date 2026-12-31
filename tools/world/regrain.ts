// The grain of a zone's file, for one that `cook borrow` and `cook holds` made from it: the ground is the same, and only the sum of the
// file is another. `next.ts` wants it as `world.grain` in the zone's folder.
//
//   node tools/world/regrain.ts <world.grain> <zone file before> <zone file after> <out>
import { readFileSync, writeFileSync } from 'node:fs';
import { moved, rootOf } from './src/grain.ts';

const [grain, before, after, out] = process.argv.slice(2);
if (!out) { console.error('usage: regrain.ts <world.grain> <zone file before> <zone file after> <out>'); process.exit(2); }
const own = moved(readFileSync(grain!), rootOf(before!), rootOf(after!));
if (!own) { console.error(`RED: ${grain} has no row for ${before}`); process.exit(1); }
writeFileSync(out, own);
