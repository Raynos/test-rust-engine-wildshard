// The next release's world: the one before, with some zones' new files. Neither the base nor a zone's folder is changed.
//
//   node tools/world/next.ts <base world> <new folder> --programs <folder> mossgate=<folder> [driftwood=<folder> ...]
//
// The base is a folder with plain names, as `tools/pages/get-world.ts` fetches it, and with `world.json`, `world.head` and `world.folk`. In
// a zone's folder lie its cooked file, its side files (floor, map, traits, carries, water, winds, loose, shade) and `world.grain`, the
// grain of this zone alone (`cook grain`); in `lean/` below it, if there is one, the plainer file for phones with its floor. Without
// one a zone keeps the plainer file that the base has. What the base has of a zone and its folder lacks stops the run: a side file
// that is forgotten is a waterfall without wind. `--without=mossgate.loose` says that it is meant.
//
// <programs> holds `cook`, `tables` and `ways` of the release's own commit: `cargo build --release -p cook -p client -p bots`. All tables are
// made anew and tried, and the ways of the new zones' own inhabitants for computers and for phones, which walk on other files.
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, constants, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { join as joined, only, rootOf } from './src/grain.ts';
import { lacksWays, laid } from './src/ways.ts';

const SIDES = ['floor', 'map', 'traits', 'carries', 'water', 'winds', 'loose', 'shade'];
const TEXTS = ['winds', 'water', 'carries'];
/** Made here, so never taken from the base. */
const MADE = ['wsworld', 'kinds', 'traits', 'map', 'ways', 'grain', ...TEXTS].map((e) => `world.${e}`);

const args = process.argv.slice(2), named = args.indexOf('--programs'), programs = named < 0 ? '' : resolve(args.splice(named, 2)[1] ?? '');
const without = new Set(args.filter((a) => a.startsWith('--without=')).flatMap((a) => a.slice(10).split(',')));
const [base = '', out = '', ...zones] = args.filter((a) => !a.startsWith('--'));
const stop = (why: string): never => { console.error(`RED: ${why}`); process.exit(1); };
if (!base || !out || !programs || !zones.length || zones.some((z) => !/^[a-z0-9-]+=./.test(z))) stop('usage: next.ts <base world> <new folder> --programs <folder> <zone>=<folder> ...');
if (existsSync(out)) stop(`${out} is there already`);
for (const f of ['world.json', 'world.head', 'world.folk']) if (!existsSync(join(base, f))) stop(`${base} has no ${f}`);
for (const p of ['cook', 'tables', 'ways']) if (!existsSync(join(programs, p))) stop(`${programs} has no ${p}`);

const copy = (from: string, to: string): void => { rmSync(to, { force: true }); copyFileSync(from, to, constants.COPYFILE_FICLONE); chmodSync(to, 0o644); };
const files = (dir: string): string[] => existsSync(dir) ? readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile()).sort() : [];
const all = (JSON.parse(readFileSync(join(base, 'world.json'), 'utf8')) as { shards: string[] }).shards.map((s) => s.replace('.wshard', ''));
const folders = new Map(zones.map((z) => [z.slice(0, z.indexOf('=')), resolve(z.slice(z.indexOf('=') + 1))] as const));

// Two workshops: phones have a world file of their own, since it holds each zone's sum.
const [pc, phone] = [out, `${out}.phones`];
for (const dir of [pc, phone]) {
  mkdirSync(join(dir, 'lean'), { recursive: true });
  for (const f of files(base)) if (!MADE.includes(f) && !f.endsWith('.tables')) copy(join(base, f), join(dir, f));
}
const plainer = new Set(files(join(base, 'lean')).filter((f) => f.endsWith('.wshard')).map((f) => f.slice(0, -7)));
for (const z of plainer) for (const e of ['wshard', 'floor']) if (existsSync(join(base, 'lean', `${z}.${e}`))) copy(join(base, 'lean', `${z}.${e}`), join(phone, `${z}.${e}`));
const parts: Buffer[] = [readFileSync(join(base, 'world.grain'))];
for (const [z, dir] of folders) {
  if (!all.includes(z)) stop(`${z} isn't in the world`);
  if (!existsSync(join(dir, `${z}.wshard`))) stop(`${dir} has no ${z}.wshard`);
  const lean = existsSync(join(dir, 'lean', `${z}.wshard`));
  if (lean) plainer.add(z);
  for (const e of ['wshard', ...SIDES]) {
    const f = `${z}.${e}`, from = join(dir, f);
    if (existsSync(from)) for (const to of [pc, phone]) { if (to === pc || !plainer.has(z) || !['wshard', 'floor'].includes(e)) copy(from, join(to, f)); }
    else if (without.has(f)) for (const to of [pc, phone]) rmSync(join(to, f), { force: true });
    else if (existsSync(join(pc, f))) stop(`${dir} has no ${f}, and the base has one`);
    if (lean && ['wshard', 'floor'].includes(e)) { if (!existsSync(join(dir, 'lean', f))) stop(`${dir}/lean has no ${f}`); copy(join(dir, 'lean', f), join(phone, f)); }
  }
  // What a floor's picture was made for stands in its head. Asked here, before minutes of tables.
  for (const of of [dir, ...(lean ? [join(dir, 'lean')] : [])]) {
    const floor = join(of, `${z}.floor`);
    if (existsSync(floor) && !readFileSync(floor).subarray(16, 32).equals(rootOf(join(of, `${z}.wshard`)).subarray(0, 16))) stop(`${floor} was made for another file: \`cook floor\` comes after all that changes the zone's file, \`cook shown\` too`);
  }
  if (!plainer.has(z) || lean) {
    // A file without rows says that the zone has no ground with a grain.
    const own = readFileSync(join(dir, 'world.grain')), rows = only(own, rootOf(join(phone, `${z}.wshard`)));
    if (rows) parts.push(rows);
    else if (own.readUInt32LE(8)) stop(`${dir}/world.grain isn't for the file that phones get of ${z}`);
  }
}
// A row of the grain goes by the sum of the file that phones get. What names no file of this world leaves it.
const grain = joined(parts, all.map((z) => rootOf(join(phone, `${z}.wshard`))));
for (const dir of [pc, phone]) writeFileSync(join(dir, 'world.grain'), grain);

const run = async (dir: string, program: string, ...words: string[]): Promise<void> => {
  try { await promisify(execFile)(join(programs, program), words, { cwd: dir, maxBuffer: 1 << 28, env: { ...process.env, RAYON_NUM_THREADS: '1' } }); }
  catch (e) { const { stdout = '', stderr = '' } = e as { stdout?: string; stderr?: string }; stop(`${program} ${words.join(' ')} in ${dir}\n${`${stdout}${stderr}`.trim().split('\n').slice(-10).join('\n')}`); }
};
/** Some at a time: a large zone takes gigabytes. */
const each = async <T>(list: T[], what: (one: T) => Promise<void>): Promise<void> => {
  const left = [...list], many = Math.max(1, Math.min(4, availableParallelism() - 2));
  await Promise.all(Array.from({ length: many }, async () => { for (let one = left.shift(); one !== undefined; one = left.shift()) await what(one); }));
};
const say = (what: string): void => console.log(new Date().toTimeString().slice(0, 8), what);

// Phones first: a computer's page has the plainer files beside its own, under `lean_`, for whoever has little graphics memory.
for (const dir of [phone, pc]) {
  if (dir === pc) for (const z of plainer) for (const e of ['wshard', 'tables']) copy(join(phone, `${z}.${e}`), join(pc, `lean_${z}.${e}`));
  const same = dir === pc ? all.filter((z) => !plainer.has(z)) : [];
  for (const z of same) copy(join(phone, `${z}.tables`), join(pc, `${z}.tables`));
  await each(all.filter((z) => !same.includes(z)), (z) => run(dir, 'tables', `./${z}.wshard`));
  await run(dir, 'cook', 'world', 'world.json', 'world.wsworld');
  await run(dir, 'tables', 'world.wsworld');
  await each(all.filter((z) => !same.includes(z)), (z) => run(dir, 'tables', 'check', `${z}.wshard`));
  await run(dir, 'tables', 'check', 'world.wsworld');
  say(dir === pc ? "computers' world stands" : "phones' world stands");
}
for (const f of MADE.slice(2, 4)) if (existsSync(join(pc, f)) && !readFileSync(join(pc, f)).equals(readFileSync(join(phone, f)))) stop(`${f} isn't the same for computers and phones`);

// The ways of a zone's own inhabitants are made in a folder with that zone alone.
await each([pc, phone].flatMap((dir) => [...folders.keys()].filter((z) => dir === pc || plainer.has(z)).map((z) => [dir, z] as const)), async ([dir, z]) => {
  const alone = join(phone, 'alone', dir === pc ? 'computers' : 'phones', z);
  mkdirSync(alone, { recursive: true });
  for (const f of [`${z}.wshard`, 'world.wsworld', ...TEXTS.map((e) => `world.${e}`)]) if (existsSync(join(dir, f))) copy(join(dir, f), join(alone, f));
  await run(alone, 'ways', '--data', '.', '--to', '.');
});
for (const dir of [phone, pc]) {
  const was = readFileSync(join(base, dir === phone && existsSync(join(base, 'lean/world.ways')) ? 'lean/world.ways' : 'world.ways'));
  const own = (z: string): string => join(phone, 'alone', dir === phone && plainer.has(z) ? 'phones' : 'computers', z, `${z}.wsways`);
  writeFileSync(join(dir, 'world.ways'), laid(was, new Map([...folders.keys()].map((z) => [z, readFileSync(own(z))]))));
  const lacks = lacksWays(dir, all);
  if (lacks.length) stop(`nobody will live in: ${lacks.join('; ')}`);
}

// Phones get from their own workshop what differs there, and nothing else.
for (const z of plainer) for (const e of ['wshard', 'tables', 'floor']) { if (existsSync(join(phone, `${z}.${e}`))) copy(join(phone, `${z}.${e}`), join(pc, 'lean', `${z}.${e}`)); rmSync(join(pc, `lean_${z}.${e}`), { force: true }); }
for (const f of ['world.wsworld', 'world.kinds', 'world.ways']) copy(join(phone, f), join(pc, 'lean', f));
rmSync(phone, { recursive: true });

const sum = (f: string): string => createHash('sha256').update(readFileSync(f)).digest('hex');
let more = 0;
for (const d of ['', 'lean']) {
  const now = files(join(out, d)), was = files(join(base, d)), gone = was.filter((f) => !now.includes(f) && !without.has(f));
  if (gone.length) stop(`the base had ${gone.join(', ')}`);
  for (const f of now) {
    const old = join(base, d, f), size = statSync(join(out, d, f)).size, before = existsSync(old) ? statSync(old).size : 0;
    if (!size) stop(`${f} is empty`);
    if (before && sum(old) === sum(join(out, d, f))) continue;
    more += size - before;
    console.log(`${join(d, f).padEnd(34)} ${String(size).padStart(11)}  ${before ? `${size >= before ? '+' : ''}${size - before}` : 'new'}`);
  }
}
say(`${out} stands, ${(more / 1e6).toFixed(2)} MB more than ${base}; ${execFileSync('du', ['-sh', out]).toString().split('\t')[0]!.trim()}`);
