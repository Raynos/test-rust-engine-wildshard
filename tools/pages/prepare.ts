// Lays out the online demo in a folder: the built page, and a world with the shards it names.
//
//   node tools/pages/prepare.ts <built page> <shard files> <world> <out> [the data of the release before]
//
// `<out>/site` is the page, `<out>/data` the big files. They travel apart, because git takes no
// file over 100 MB: tools/pages/publish.sh puts the big ones in a release. The world's files get names there that say what
// is in them, and those of the release before stay beside them for its pages: `names.ts`.
import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { constants, zstdCompress, zstdDecompressSync } from 'node:zlib';
import { inCode, leanOf } from './fits.ts';
import { TODAY, called, lay, today, wrongNames } from './names.ts';
import { inWorld, LATE, online } from './online.ts';
import { lacksShade, shaded } from './shade.ts';
import { lacksTraits } from './together.ts';

const [dist, data, world, out, old] = process.argv.slice(2);
if (!dist || !data || !world || !out) throw new Error('Usage: prepare.ts <built page> <shard files> <world> <out> [the data of the release before]');

for (const folder of ['site', 'data']) {
  rmSync(join(out, folder), { recursive: true, force: true });
  mkdirSync(join(out, folder), { recursive: true });
}

cpSync(dist, join(out, 'site'), { recursive: true });

const names = [`${world}.wsworld`];
const zones = inWorld(readFileSync(join(data, names[0]!)));
if (!zones) throw new Error(`${names[0]} is no world: the page would find no zone`);
for (const name of readdirSync(data)) {
  if (name.endsWith('.wshard') && zones.names.includes(name.slice(0, -'.wshard'.length))) names.push(name);
  // What is needed first, all in one file.
  if (/^begin\..*\.bin$/.test(name)) names.push(name);
  // Heroes and music, each when somebody needs it. Music is never in git: `tools/music` makes it.
  if (LATE.test(name)) names.push(name);
}
// Without its tables the page works them out itself, seconds for each zone. It takes them only if its own code
// made them, for exactly this zone. Tables that don't fit would be loaded for nothing, so they stop it here.
const wasm = readFileSync(join(dist, 'client_bg.wasm'));
// An engine from before the names would ask for the old ones, and get the world of the release before.
if (!wasm.includes('meta[name=made]')) throw new Error('this engine knows nothing of the names in names.ts: build it anew');
// What each zone says of its own light and picture: `wshard traits` writes a zone's, and `tables` puts them together. Without it every zone has the
// light that all have, and nothing on the screen says why.
const traits = `${world}.traits`;
if (!existsSync(join(data, traits))) throw new Error(`no ${traits}: no zone would have its own light. \`wshard traits\` writes each zone's, and then this build's program tables makes it`);
{
  const wrong = lacksTraits(readFileSync(join(data, traits), 'utf8'), names.filter((n) => n.endsWith('.wshard')).map((n) => n.replace('.wshard', '')), names.filter((n) => n.endsWith('.wshero')).map((n) => n.replace('.wshero', '')));
  if (wrong.length) throw new Error(`${traits}:\n${wrong.join('\n')}`);
}
names.push(traits);
// What the map shows before its pictures come. Without it all zones have one colour there, and no roads.
const map = `${world}.map`;
if (!existsSync(join(data, map))) throw new Error(`no ${map}: the map would have no roads. \`wshard traits\` writes each zone's, and then this build's program tables makes it`);
names.push(map);
const dim = shaded(readFileSync(join(data, traits), 'utf8'));
/** The first half of a zone file's `root_hash`, by which its ways know it. */
function rootOf(zone: string): Buffer {
  const to = Buffer.alloc(16), file = openSync(zone, 'r');
  readSync(file, to, 0, 16, 224);
  closeSync(file);
  return to;
}
for (const zone of names.filter((n) => n.endsWith('.wshard'))) {
  const name = zone.replace('.wshard', '.tables');
  const own = zone.replace('.wshard', ''), bright = dim.includes(own) ? lacksShade(own, existsSync(join(data, name)) ? readFileSync(join(data, name)) : null) : '';
  if (bright) throw new Error(bright);
  if (!existsSync(join(data, name))) { console.log(`no ${name}: the page has to work it out itself`); continue; }
  const tables = readFileSync(join(data, name)), hash = tables.subarray(16, 48);
  if (!wasm.includes(inCode(tables.readBigUInt64LE(8)))) throw new Error(`${name} was made by other code than this page's: make it again with this build's program tables`);
  if (!zones.rows[zones.names.indexOf(own)]!.includes(hash)) throw new Error(`${name} is of another ${zone} than the one in ${names[0]}`);
  names.push(name);
}
// The pictures of floors, which only the low graphics load: `cook floor` makes them, each for one zone file, and the page
// refuses one of another. Without one a zone's floor is plain there.
for (const n of names.filter((n) => n.endsWith('.wshard')).map((n) => n.replace('.wshard', '.floor'))) {
  if (!existsSync(join(data, n))) { console.log(`no ${n}: with the low graphics that floor is plain`); continue; }
  const zone = n.replace('.floor', '.wshard');
  if (!readFileSync(join(data, n)).subarray(16, 32).equals(rootOf(join(data, zone)))) throw new Error(`${n} was made for another ${zone} than the one here: make it again with \`cook floor\``);
  names.push(n);
}
// What the page has to know of each kind of zone before it opens it. Without it every zone would be opened at the start.
const list = `${world}.kinds`;
if (!existsSync(join(data, list))) throw new Error(`no ${list}: the page would open all zones at the start. This build's program tables makes it`);
const kinds = readFileSync(join(data, list));
if (!wasm.includes(inCode(kinds.readBigUInt64LE(8)))) throw new Error(`${list} was made by other code than this page's: make it again with this build's program tables`);
for (const n of names.filter((n) => n.endsWith('.tables'))) if (!kinds.includes(readFileSync(join(data, n)).subarray(16, 48))) throw new Error(`${list} is of another ${n.replace('.tables', '.wshard')} than the one here`);
names.push(list);
// A zone that is too much for a phone has a plainer file in the folder `lean`, with its tables, its floor, and a world file and
// kinds that know it. Low graphics take those, and for them all else is the same: `beside` and `zone` in crates/client/src/params.rs.
// It may have one more, laid out alike: `phone`, for a phone that packs its shapes.
const of = new Map<string, string>();
for (const [version, whose] of [['lean', 'on phones'], ['phone', 'on phones that pack their shapes']] as const) {
  const at = join(data, version), files = leanOf(data, world, version);
  for (const n of files) {
    const own = readFileSync(join(at, n));
    if (/\.(tables|kinds)$/.test(n) && !wasm.includes(inCode(own.readBigUInt64LE(8)))) throw new Error(`${version}/${n} was made by other code than this page's: make it again with this build's program tables`);
    if (n.endsWith('.floor') && !own.subarray(16, 32).equals(rootOf(join(at, n.replace('.floor', '.wshard'))))) throw new Error(`${version}/${n} was made for another file: make it again with \`cook floor\``);
    of.set(`${version}_${n}`, join(at, n));
  }
  if (!files.includes(`${world}.ways`)) continue;
  const own = readFileSync(join(at, `${world}.ways`)), without = files.filter((n) => n.endsWith('.wshard') && !own.includes(rootOf(join(at, n))));
  if (without.length) throw new Error(`${version}/${world}.ways has none for ${without.join(' ')}: nobody would live there ${whose}. \`ways\` in crates/bots makes them, last of all`);
}
names.push(...of.keys());
// Air that carries whoever gets into it: `wshard winds` writes a zone's, and `tables` puts them together. A world may do without.
// The same for water that somebody can swim in, `wshard water`, and solid shapes for lifts and ferries, `wshard carries`,
// the ways of the inhabitants, `ways` in crates/bots, and the ground's grain from close by in the low graphics, `cook grain`. They stay out of a zone whose file is another one than their ways were made for.
for (const n of ['winds', 'water', 'carries', 'ways', 'grain'].map((e) => `${world}.${e}`)) if (existsSync(join(data, n))) names.push(n);
// Whatever lives in a zone, `wshard life`, and what they say aloud, `wshard voice`. The world's list says which zones have it,
// a line for each, with `voice` behind the name of one that has both, and `phones` behind one with a file for phones, and the page asks for no other.
if (existsSync(join(data, `${world}.folk`))) {
  names.push(`${world}.folk`);
  for (const [zone, ...has] of readFileSync(join(data, `${world}.folk`), 'utf8').split('\n').map((l) => l.trim().split(/\s+/)).filter(([zone]) => zone)) {
    // (a line of somebody who calls: their zone has one of its own, and the calls lie in its voices)
    if (has[0] === 'call') continue;
    if (!existsSync(join(data, `${zone}.wslife`))) throw new Error(`${world}.folk names ${zone}, and there is no ${zone}.wslife: make it with \`wshard life\`, or take the name out`);
    names.push(`${zone}.wslife`);
    // Phones get a small file of their own. Without the word nobody is there on a phone, and it asks for nothing.
    if (has.includes('phones')) {
      if (!existsSync(join(data, `${zone}.wslite`))) throw new Error(`${world}.folk says that phones have the people of ${zone}, and there is no ${zone}.wslite: make it with \`cook lite\`, or take the word out`);
      names.push(`${zone}.wslite`);
    }
    if (!has.includes('voice')) continue;
    if (!existsSync(join(data, `${zone}.wsvoice`))) throw new Error(`${world}.folk says that ${zone} has voices, and there is no ${zone}.wsvoice: make it with \`wshard voice\`, or take the word out`);
    names.push(`${zone}.wsvoice`);
  }
}
// Nobody lives in a zone without ways of its own, and the page says nothing of it. So it is said here.
const ways = existsSync(join(data, `${world}.ways`)) ? readFileSync(join(data, `${world}.ways`)) : Buffer.alloc(0);
const empty = names.filter((n) => n.endsWith('.wshard') && !of.has(n) && !ways.includes(rootOf(join(data, n))));
if (empty.length) {
  const says = `no ways in ${world}.ways for ${empty.join(' ')}: nobody will live there. \`cargo run --release -p bots --bin ways -- --data ${data}\` makes them, last of all, after \`tables\``;
  // A world that has ways is meant to be lived in, all of it. One without any is somebody's trial.
  if (ways.length) throw new Error(says);
  console.log(says);
}
if (!names.some((n) => n.endsWith('.wshard'))) throw new Error(`${names[0]} names none of the shards in ${data}`);
let bytes = 0;
const own: string[] = [];
const pack = promisify(zstdCompress), { ZSTD_c_compressionLevel: LEVEL, ZSTD_c_checksumFlag: SUM, ZSTD_c_windowLog: BACK } = constants;
await Promise.all(names.map(async (name) => {
  const from = of.get(name) ?? join(data, name);
  const as = (bytes: Buffer) => { const n = called(name, createHash('sha256').update(bytes).digest('hex')); own.push(n); return join(out, 'data', n); };
  let to = join(out, 'data', name);
  if (/\.(wsworld|tables|floor)$/.test(name)) {
    // GitHub Pages packs with gzip, which looks back 32 KB, and these repeat themselves over much longer stretches: the
    // world file is 2.4 MB so, and 0.4 with zstd. The engine unpacks it, and has to be told the length. Whoever unpacks
    // needs memory for as far as it looks back: 2 MB of that cost 40 KB more, and save a phone 12 MB. The pictures of the
    // floors are 2.1 MB each and mostly the same few colours: 0.3 to 1.2 are left.
    const plain = readFileSync(from), packed = await pack(plain, { params: { [LEVEL]: 19, [SUM]: 1, [BACK]: 21 }, pledgedSrcSize: plain.length });
    if (!zstdDecompressSync(packed).equals(plain)) throw new Error(`${name} doesn't come out of its packing as it went in`);
    writeFileSync(to = as(packed), packed);
  } else if (called(name, '0'.repeat(64)) !== name) {
    const same = readFileSync(from);
    writeFileSync(to = as(same), same);
  } else copyFileSync(from, to);
  bytes += statSync(to).size;
}));
writeFileSync(join(out, 'data', TODAY), own.sort().map((n) => `${n}\n`).join(''));
const stay = lay(old, join(out, 'data')), odd = wrongNames(join(out, 'data'));
if (odd.length) throw new Error(odd.join('\n'));
for (const n of stay) bytes += statSync(join(out, 'data', n)).size;
const online_ = today(join(out, 'data'));
// Last of all: the page names what the files hold as they go out.
for (const [name, text] of Object.entries(online(dist, join(out, 'data')))) writeFileSync(join(out, 'site', name), text);
console.log(`${names.length + stay.length} files, ${(bytes / 1e6).toFixed(0)} MB: ${names.map((n) => online_.get(n) ?? n).join(' ')}${stay.length ? `; from the release before: ${stay.join(' ')}` : ''}`);
// GitHub Pages takes sites up to 1 GB, and nobody knows how it counts. A release that has to go over 950 MB names its own limit, SITE_MB, and is told so each time.
const LIMIT = 950, most = Number(process.env.SITE_MB || LIMIT);
if (!(most > 0)) throw new Error(`SITE_MB is no number: ${process.env.SITE_MB}`);
if (most !== LIMIT) console.log(`THE LIMIT FOR GITHUB PAGES IS NAMED BY THIS RELEASE: ${most} MB instead of ${LIMIT}, and the world's files have ${(bytes / 1e6).toFixed(1)} MB`);
if (bytes > most * 1e6) throw new Error(`too big for GitHub Pages: ${(bytes / 1e6).toFixed(1)} MB, the limit is ${most}`);
