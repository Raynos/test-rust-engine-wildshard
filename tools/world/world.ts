// Lays out a world. Two commands, run from anywhere:
//
//   node tools/world/world.ts ring <zone.wspack> <out.wspack> [--look zone.wshard]
//     The zone with its own half of the roads round it. `--look` takes the colour of its sides from an earlier cook.
//     It fails, and leaves the pack at <out.wspack>.faulty, if one can see under the land from the road, or if the ring lies in
//     the same plane as the zone's own surfaces. `--anyway` lists such places and goes on, but never past an open border: a place
//     between verge and land that one sees through, from the road or from the land, longer than 0.5 m and higher than 5 cm.
//     `--hollow 12`: a zone of islands, whose own bridges hang out of its four gates over the strip. The verge lies that deep under them, the
//     bridges end in the road's bank, and no road turns in. Beside each bridge a tongue of the gate's own land leads in on foot. Nothing of
//     the ring stands in the zone's square: close behind the road its bank breaks off, and a wall of the zone's own rock falls to its clouds.
//   node tools/world/world.ts over <zone.wspack>
//     Lists what the zone puts past its own 250 m, where the roads go. Give it the pack without roads.
//   node tools/world/world.ts below <zone.wspack>
//     Lists where a floor under the road's height ends at the border in the open. Give it the pack with its roads. `ring` asks it as well.
//   node tools/world/world.ts layout <layout.json> --size 81 [--seed 81] [--kinds a,b,c] [--middle village] [--packs out]
//                             [--ending .ringed] [--shards .wshard] [--turn] [--no-trailer]
//                             [--own a=24,b=20]
//     The file that `cook world` reads. Zones are looked for as <packs>/<kind><ending>.wspack, to read their gates.
//     `--own`: how many shaders of its own a zone has, as `cook check` says: those with many are kept from meeting at a corner.
//   node tools/world/world.ts deal <world.json> [--plan tools/world/plan.json]
//     The world of the plan: one zone alone in the middle, the others as often as their weights say, nobody beside a copy of itself.
//     Without a file it only checks the plan. `--check` says what a finished world.json breaks of it.
//     `--data <folder>`: the zones' files lie there, and it fails if Play would wait for more of them than the plan allows.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { writePack, type Pack } from '../../packages/sdk/src/pack.ts';
import { checkPack, openPack, readPack } from '../../packages/sdk/src/read.ts';
import { before, deal, wrong, type Deal } from './src/deal.ts';
import { build, show, written, type Kind } from './src/layout.ts';
import { holes, overlaps, sayFaults } from './src/faults.ts';
import { addRing, gatesOf, landOf, type Colours, type Pieces } from './src/ring.ts';
import { SIDES } from './src/solid.ts';
import { overRing, sayOver } from './src/over.ts';
import { openBelow, sayBelow } from './src/below.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const words: string[] = [], flags = new Map<string, string>(), alone = new Set(['turn', 'no-trailer', 'anyway', 'check']), known = new Set([...alone, 'look', 'shore', 'hollow', 'pieces', 'audit', 'size', 'seed', 'kinds', 'middle', 'own', 'packs', 'ending', 'shards', 'plan', 'data']);
for (let i = 2; i < process.argv.length; i++) {
  const w = process.argv[i], name = w.slice(2);
  if (!w.startsWith('--')) { words.push(w); continue; }
  if (!known.has(name)) throw new Error(`There is no --${name}`);
  if (alone.has(name)) flags.set(name, ''); else { const v = process.argv[++i]; if (v === undefined || v.startsWith('--')) throw new Error(`--${name} needs a value`); flags.set(name, v); }
}
/** What a verge looks like beside no land in particular: the road kit's own green. */
const GREEN: [number, number, number] = [0.14, 0.17, 0.05];

/**
 * The ground of a zone that lights itself is known by what it gives off. This is the colour that gives off as much under the
 * zone's sun and sky, so that a verge beside it looks the same. Nothing outdoors throws back more than `MOST`.
 */
const MOST = 0.7;
function coloursFrom(shard: string | undefined, space: Pack['spaces'][number]): Colours {
  const plain = Object.fromEntries(SIDES.map((s) => [s, GREEN])) as Colours;
  if (!shard) { console.log('  No --look given, so the verges are plain green.'); return plain; }
  const audit = flags.get('audit') ?? join(ROOT, 'target-stream/release/audit');
  const found = JSON.parse(execFileSync(audit, ['--sides', shard], { encoding: 'utf8' })) as Record<string, { lit: number[]; own: number[] } | null>, onLevel = [0, 1, 2].map((k) => (space.ambient.up[k] + (space.sun ? space.sun.color[k] * Math.max(0, space.sun.dir[1]) : 0)) / Math.PI);
  for (const s of SIDES) { const f = found[s]; if (f) plain[s] = [0, 1, 2].map((k) => Math.min(MOST, f.lit[k] * f.lit[3] + (f.own[k] / Math.max(1e-3, onLevel[k])) * f.own[3])) as [number, number, number]; else console.log(`  No ground colour on the ${s}: plain green there.`); }
  console.log(`  Verges: ${SIDES.map((s) => `${s} ${plain[s].map((v) => v.toFixed(2)).join(' ')}`).join(', ')}.`);
  return plain;
}

/** A pack that was built before the last change to its zone or to the SDK may lack what the code says today. Where our tools stand isn't in it. */
function sayStale(from: string, slug: string): void {
  const folders = [`zones/${slug}`, 'packages/sdk/src'], built = statSync(from).mtimeMs / 1000;
  if (!existsSync(join(ROOT, folders[0]))) { console.log(`  No folder ${folders[0]}, so nobody knows whether this pack is up to date.`); return; }
  const git = (...args: string[]): string => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' }).trim();
  const newer = folders.flatMap((f) => { const [at, id, what] = git('log', '-1', '--format=%ct%x09%h%x09%s', '--', f, ':!*/stands.json').split('\t'); return Number(at) > built ? [`${f}: ${id} ${what}`] : []; });
  if (newer.length) console.log(`\n  !!! THIS PACK IS STALE: ${from} is older than\n${newer.map((n) => `  !!!   ${n}`).join('\n')}\n  !!! Build it again first, or the cook gets what the zone was, not what it is.\n`);
  const open = git('status', '--porcelain', '--', ...folders); if (open) console.log(`  Not committed yet in ${folders.join(' or ')}:\n    ${open.split('\n').join('\n    ')}`);
}

function ring(from: string, to: string): void {
  const at = flags.get('pieces') ?? join(ROOT, 'out'), pieces: Pieces = { strip: readPack(join(at, 'road-strip.wspack')), round: readPack(join(at, 'road-round.wspack')), cliff: readPack(join(at, 'road-cliff.wspack')) };
  // Read once: a pack may be rebuilt at any moment, and the hash must be of what was used.
  const file = new Uint8Array(readFileSync(from)), hash = createHash('sha256').update(file).digest('hex'), zone = openPack(file), land = landOf(zone, flags.has('shore') ? Number(flags.get('shore')) : undefined, flags.has('hollow') ? Number(flags.get('hollow')) : undefined), { pack, data, notes, first, verge } = addRing(zone, pieces, land, coloursFrom(flags.get('look'), zone.pack.spaces[0]));
  sayStale(from, zone.pack.zone.slug);
  // Under another name until it has been looked at, so nobody cooks one with faults by mistake.
  const { bytes } = writePack(`${to}.faulty`, pack, data), made = readPack(`${to}.faulty`);
  for (const n of notes) console.log(`  ${n}`);
  const faults = checkPack(made);
  if (faults.length) throw new Error(`The pack it made has faults:\n  ${faults.join('\n  ')}`);
  const open = holes(made, first, land.ground, verge), gaps = [...openBelow(made).map(sayBelow), ...sayFaults(open, overlaps(made, first))];
  if (gaps.length) { console.log(`${pack.zone.name}: ${gaps.length} places where the ring and the zone don't fit. Left at ${to}.faulty\n  ${gaps.join('\n  ')}`); if (!flags.has('anyway') || open.some((h) => h.seen)) { process.exitCode = 1; return; } }
  renameSync(`${to}.faulty`, to);
  writeFileSync(`${to}.from.json`, `${JSON.stringify({ source: from, sha256: hash }, null, 2)}\n`);
  console.log(`${to}: ${(bytes / 1e6).toFixed(1)} MB, ${pack.zone.name} with its roads, from ${from}, sha256 ${hash.slice(0, 16)}`);
}

function layout(to: string): void {
  const middle = flags.get('middle') ?? 'village', ending = flags.get('ending') ?? '', packs = flags.get('packs') ?? join(ROOT, 'out'), notes: string[] = [];
  // Without a word about it, every zone that is built.
  const names = flags.get('kinds')?.split(',').filter(Boolean) ?? readdirSync(packs).filter((f) => f.endsWith(`${ending}.wspack`)).map((f) => f.slice(0, -`${ending}.wspack`.length)).filter((z) => z !== middle && existsSync(join(ROOT, 'zones', z, 'zone.ts'))).sort();
  const kinds = [...new Set([middle, ...names])].map((name): Kind => {
    const file = join(packs, `${name}${ending}.wspack`);
    if (!existsSync(file)) { notes.push(`${file} isn't there, so nobody checked the gates of ${name}. It won't be turned.`); return { name, gates: null }; }
    return { name, gates: gatesOf(landOf(readPack(file))) };
  });
  const world = build({ size: Number(flags.get('size') ?? 81), seed: Number(flags.get('seed') ?? 81), middle, kinds: names, trailer: !flags.has('no-trailer'), turn: flags.has('turn'), own: Object.fromEntries((flags.get('own') ?? '').split(',').filter(Boolean).map((w) => { const [z, n] = w.split('='); if (!(Number(n) >= 0)) throw new Error(`--own wants zone=number, and '${w}' isn't that`); return [z!, Number(n)]; })), shard: (name) => `${name}${flags.get('shards') ?? '.wshard'}` }, kinds);
  mkdirSync(dirname(resolve(to)), { recursive: true });
  writeFileSync(`${to}.part`, world.text); renameSync(`${to}.part`, to);
  console.log(show(world));
  for (const n of [...notes, ...world.notes]) console.log(`  ${n}`);
  console.log(to);
}

function dealt(to?: string): void {
  const plan = JSON.parse(readFileSync(flags.get('plan') ?? join(import.meta.dirname, 'plan.json'), 'utf8')) as Deal, data = flags.get('data');
  const early = (g: { names: string[]; cells: number[] }): string[] => { if (!data) return []; const { megabytes, faults } = before(plan, g, (n) => statSync(join(data, `${n}.wshard`)).size); console.log(`Play waits for ${megabytes.toFixed(1)} MB of zones`); return faults; };
  if (flags.has('check') && to) {
    const w = JSON.parse(readFileSync(to, 'utf8')) as { half: number; shards: string[]; cells: { shard: number }[] }, g = { names: w.shards.map((s) => s.replace(/\.wshard$/, '')), cells: w.cells.map((c) => c.shard) }, fits = 2 * w.half + 1 === plan.size, faults = fits ? wrong(plan, g) : ['another size than the plan'];
    if (fits) faults.push(...early(g));
    console.log(faults.length ? `${to} isn't the plan's world:\n  ${faults.join('\n  ')}` : `${to} keeps every rule of the plan`); if (faults.length) process.exitCode = 1; return;
  }
  const g = deal(plan), late = early(g), n = new Map<number, number>(); if (late.length) throw new Error(late.join('; ')); for (const c of g.cells) n.set(c, (n.get(c) ?? 0) + 1);
  if (to) { mkdirSync(dirname(resolve(to)), { recursive: true }); writeFileSync(`${to}.part`, written(plan.seed, g)); renameSync(`${to}.part`, to); }
  console.log(`${g.size} x ${g.size} cells: ${g.names.map((name, k) => `${name} ${n.get(k)}`).join(', ')}. Every rule holds.${to ? `\n${to}` : ''}`);
}

function over(from: string): void {
  const zone = readPack(from), list = overRing(zone, landOf(zone));
  console.log(`${from}: ${list.length ? `${list.filter((o) => o.bad).length} of ${list.length} things past 250 m are in the way of the roads` : 'nothing reaches past 250 m'}`);
  for (const o of list) console.log(`  ${sayOver(o)}`);
}

function below(from: string): void {
  const list = openBelow(readPack(from)); console.log(`${from}: ${list.length ? `${list.length} places at the border where a floor ends in the open` : 'no floor ends in the open at the border'}`);
  for (const o of list) console.log(`  ${sayBelow(o)}`);
  if (list.length) process.exitCode = 1;
}

const [command, a, b] = words;
if (command === 'ring' && a && b && words.length === 3) ring(a, b);
else if (command === 'over' && a && words.length === 2) over(a);
else if (command === 'below' && a && words.length === 2) below(a);
else if (command === 'deal' && words.length <= 2) dealt(a);
else if (command === 'layout' && a && words.length === 2) layout(a);
else { console.error('usage: world.ts ring <zone.wspack> <out.wspack> [--look zone.wshard] | world.ts over <zone.wspack> | world.ts layout <layout.json> --size 81 [--kinds a,b,c]'); process.exitCode = 1; }
