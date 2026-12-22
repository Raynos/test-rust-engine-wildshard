// Lays out a world. Two commands, run from anywhere:
//
//   node tools/world/world.ts ring <zone.wspack> <out.wspack> [--look zone.wshard]
//     The zone with its own half of the roads round it. `--look` takes the colour of its sides from an earlier cook.
//     It fails, and leaves the pack at <out.wspack>.faulty, if one can see under the land from the road, or if the ring lies in
//     the same plane as the zone's own surfaces. `--anyway` lists such places and goes on.
//   node tools/world/world.ts over <zone.wspack>
//     Lists what the zone puts past its own 250 m, where the roads go. Give it the pack without roads.
//   node tools/world/world.ts layout <layout.json> --size 81 [--seed 81] [--kinds a,b,c] [--middle village] [--packs out]
//                             [--ending .travel] [--shards .wshard] [--turn] [--no-trailer]
//     The file that `cook world` reads. Zones are looked for as <packs>/<kind><ending>.wspack, to read their gates.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { writePack } from '../../packages/sdk/src/pack.ts';
import { checkPack, openPack, readPack } from '../../packages/sdk/src/read.ts';
import { build, show, type Kind } from './src/layout.ts';
import { NINE } from './src/shuffle.ts';
import { holes, overlaps, sayFaults } from './src/faults.ts';
import { addRing, gatesOf, landOf, vergeOf, type Colours, type Pieces } from './src/ring.ts';
import { SIDES } from './src/solid.ts';
import { overRing, sayOver } from './src/over.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const words: string[] = [], flags = new Map<string, string>(), alone = new Set(['turn', 'no-trailer', 'anyway']), known = new Set([...alone, 'look', 'pieces', 'audit', 'size', 'seed', 'kinds', 'middle', 'packs', 'ending', 'shards']);
for (let i = 2; i < process.argv.length; i++) {
  const w = process.argv[i], name = w.slice(2);
  if (!w.startsWith('--')) { words.push(w); continue; }
  if (!known.has(name)) throw new Error(`There is no --${name}`);
  if (alone.has(name)) flags.set(name, ''); else { const v = process.argv[++i]; if (v === undefined || v.startsWith('--')) throw new Error(`--${name} needs a value`); flags.set(name, v); }
}
/** What a verge looks like beside no land in particular: the road kit's own green. */
const GREEN: [number, number, number] = [0.14, 0.17, 0.05];

function coloursFrom(shard: string | undefined): Colours {
  const plain = Object.fromEntries(SIDES.map((s) => [s, GREEN])) as Colours;
  if (!shard) { console.log('  No --look given, so the verges are plain green.'); return plain; }
  const audit = flags.get('audit') ?? join(ROOT, 'target-stream/release/audit');
  const found = JSON.parse(execFileSync(audit, ['--sides', shard], { encoding: 'utf8' })) as Record<string, [number, number, number] | null>;
  for (const s of SIDES) if (found[s]) plain[s] = found[s]; else console.log(`  No ground colour on the ${s}: plain green there.`);
  return plain;
}

function ring(from: string, to: string): void {
  const at = flags.get('pieces') ?? join(ROOT, 'out'), pieces: Pieces = { strip: readPack(join(at, 'road-strip.wspack')), round: readPack(join(at, 'road-round.wspack')), cliff: readPack(join(at, 'road-cliff.wspack')) };
  // Read once: a pack may be rebuilt at any moment, and the hash must be of what was used.
  const file = new Uint8Array(readFileSync(from)), hash = createHash('sha256').update(file).digest('hex'), zone = openPack(file), land = landOf(zone), { pack, data, notes, first } = addRing(zone, pieces, land, coloursFrom(flags.get('look')));
  // Under another name until it has been looked at, so nobody cooks one with faults by mistake.
  const { bytes } = writePack(`${to}.faulty`, pack, data), made = readPack(`${to}.faulty`);
  for (const n of notes) console.log(`  ${n}`);
  const faults = checkPack(made);
  if (faults.length) throw new Error(`The pack it made has faults:\n  ${faults.join('\n  ')}`);
  const gaps = sayFaults(holes(made, first, land.ground, vergeOf(land)), overlaps(made, first));
  if (gaps.length) { console.log(`${pack.zone.name}: ${gaps.length} places where the ring and the zone don't fit. Left at ${to}.faulty\n  ${gaps.join('\n  ')}`); if (!flags.has('anyway')) { process.exitCode = 1; return; } }
  renameSync(`${to}.faulty`, to);
  writeFileSync(`${to}.from.json`, `${JSON.stringify({ source: from, sha256: hash }, null, 2)}\n`);
  console.log(`${to}: ${(bytes / 1e6).toFixed(1)} MB, ${pack.zone.name} with its roads, from ${from}, sha256 ${hash.slice(0, 16)}`);
}

function layout(to: string): void {
  const middle = flags.get('middle') ?? 'village', names = flags.get('kinds')?.split(',').filter(Boolean) ?? [...NINE], ending = flags.get('ending') ?? '.travel', packs = flags.get('packs') ?? join(ROOT, 'out'), notes: string[] = [];
  const kinds = [...new Set([middle, ...names])].map((name): Kind => {
    const file = join(packs, `${name}${ending}.wspack`);
    if (!existsSync(file)) { notes.push(`${file} isn't there, so nobody checked the gates of ${name}. It won't be turned.`); return { name, gates: null }; }
    return { name, gates: gatesOf(landOf(readPack(file))) };
  });
  const world = build({ size: Number(flags.get('size') ?? 81), seed: Number(flags.get('seed') ?? 81), middle, kinds: names, trailer: !flags.has('no-trailer'), turn: flags.has('turn'), shard: (name) => `${name}${flags.get('shards') ?? '.wshard'}` }, kinds);
  mkdirSync(dirname(resolve(to)), { recursive: true });
  writeFileSync(`${to}.part`, world.text); renameSync(`${to}.part`, to);
  console.log(show(world));
  for (const n of [...notes, ...world.notes]) console.log(`  ${n}`);
  console.log(to);
}

function over(from: string): void {
  const zone = readPack(from), list = overRing(zone, landOf(zone));
  console.log(`${from}: ${list.length ? `${list.filter((o) => o.bad).length} of ${list.length} things past 250 m are in the way of the roads` : 'nothing reaches past 250 m'}`);
  for (const o of list) console.log(`  ${sayOver(o)}`);
}

const [command, a, b] = words;
if (command === 'ring' && a && b && words.length === 3) ring(a, b);
else if (command === 'over' && a && words.length === 2) over(a);
else if (command === 'layout' && a && words.length === 2) layout(a);
else { console.error('usage: world.ts ring <zone.wspack> <out.wspack> [--look zone.wshard] | world.ts over <zone.wspack> | world.ts layout <layout.json> --size 81 [--kinds a,b,c]'); process.exitCode = 1; }
