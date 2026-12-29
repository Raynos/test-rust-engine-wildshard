#!/usr/bin/env node
import './node-version.ts';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { comparePacks, touching, type Look, type Move, type Spot } from './compare.ts';
import { carriesOf, holdsNobody, type CarryList } from './carries.ts';
import { compareWithLast } from './fingerprint.ts';
import { comparePlaces, compareThings, GROUND, type Change, type Most, type Place } from './places.ts';
import type { HeroRecipe } from './hero-kit.ts';
import type { LifeRecipe } from './life-kit.ts';
import { writePack, type Vec3 } from './pack.ts';
import { standInFaults, standIns, startFaults } from './standins.ts';
import { checkPack, closeSheets, countPack, plantsIn, readPack, type OpenPack } from './read.ts';
import { buildZone, findZone, repoRoot, reopen, sayCalled, slugOf } from './run.ts';
import { drawPicture } from './picture.ts';
import { fitsWorld } from './fits-world.ts';
import { program } from './kit.ts';
import { createZone, isOurs, otherCopy, typeFaults } from './own-repo.ts';
import { handIn } from './send.ts';
import { makeMap } from './make-map.ts';
import { look } from './look.ts';
import { LAMPS, tooManyLamps } from './limits.ts';
import { voiceFault } from './voice-file.ts';
import { toGlb } from './view.ts';
import { hiddenFaults, readHidden } from './hidden.ts';
import { tooNear, tooNearFaults } from './reach.ts';

const HELP = `wshard new <slug>       makes a small working zone in a folder of that name
wshard build <zone>     runs the zone, writes out/<slug>.wspack, then cooks it if the cook exists
wshard check <zone>     builds twice in fresh processes, compares, and looks for faults
wshard look <zone>      shows the built zone in the engine, at an address on this computer only. --port <number>
                        --pictures: takes menu/card.webp and menu/wide.webp from zone.view instead, and ends. Needs Chrome
wshard look <zone> --at x,z   cooks only what lies round that place, out/<slug>-trial.wshard, to judge a material, a light or a
                        water within a minute: open the page with ?zone=<slug>-trial. No release takes such a file
wshard map <zone>       draws the built zone from above for the world's map: menu/above.webp and map.txt in its folder. Needs Chrome
wshard hand-in <zone>   checks, builds and cooks it, and puts all that others need of it into one file, out/<slug>-hand-in.tgz. Sends nothing
wshard winds <zone>     writes only out/<slug>.winds, the air that carries somebody. build writes it too
wshard loose <zone>     writes only out/<slug>.loose, the things that can be pushed over. build writes it too
wshard water <zone>     the same for out/<slug>.water, the water that somebody can swim in
wshard traits <zone>    the same for out/<slug>.traits, what the zone says of itself: how its light is finished
wshard carries <pack>   writes only the .carries beside a pack: the solid shapes of its lifts and ferries, as
                        zones/<slug>/src/carries.ts (or beside zone.ts) names them. build writes it too
wshard inspect <pack>   lists what a pack holds
wshard compare <old pack> <new pack>   finds surface that is gone, new or moved, for a zone that was made lighter
wshard places <old pack> <new pack> <places.json>   finds named places that moved or were covered, and what went from where
wshard hero <recipe.ts>   makes a body with its movements, out/heroes/<name>.wshero (docs/hero-format.md). --png <file> draws it.
                        A zone's hero has its recipe in heroes/<name>.ts of the zone's folder; the name alone does for the SDK's own.
                        --room <folder>: the game that they come out of, if they do
wshard life <zone>      people, animals and talks, by the zone's own people/index.ts, on the ground of its last build:
                        out/<slug>.wslife, and .wslite for phones (docs/life-format.md). --room <folder>: the game that they come out of, if they do
wshard voice <zone> --from <folder>   what they say aloud, for the .wslife that is there: one Ogg Opus file a line, of one
                        channel, called as the line's page calls it: out/<slug>.wsvoice
wshard moves <folder> <hero>=<clip>,<clip>   what heroes teach each other, such as swimming, out of the finished ones in out/heroes: moves.wshero

build, check   --rough            draw shaders that aren't ported yet in grey
build          --out <file>  --no-cook
look           --at x,z or x,y,z  --reach 60   metres round it  --pack <file>   a pack that is there already
build, check   --accept           what is gone since the last good build is meant to be gone
life           --out <file>  --from <the zone's pack, out/<slug>.wspack>  --tools <folder whose node_modules the game uses>
hero           --out <file>  --png <file>  --also <folder of a second game>  --from <folder that the recipe asks for>  --like <another recipe>
inspect        --png <file> [--from x,y,z --to x,y,z --size 960x540 --seconds 0 --exposure 1]  --glb <file>
compare        --within .1        metres a surface may be off (places: .2)
               --spot .5          square metres a spot may have before the run fails
               --only <words>     only surfaces whose "mesh, material" fits this pattern
places         --ground <words>   the meshes that are the land, if they aren't called ground, land, valley, terrain or floor`;
// In `--from -40,8,10` the value starts with a dash, which parseArgs would take for another flag, so join the two.
const given: string[] = [];
for (const word of process.argv.slice(2)) {
  if (/^-[\d.]/.test(word) && given.at(-1)?.startsWith('--')) given.push(`${given.pop()}=${word}`);
  else given.push(word);
}
const { values: flags, positionals } = parseArgs({
  args: given,
  allowPositionals: true,
  options: {
    rough: { type: 'boolean', default: false }, out: { type: 'string' }, 'no-cook': { type: 'boolean', default: false }, accept: { type: 'boolean', default: false },
    png: { type: 'string' }, port: { type: 'string' }, pictures: { type: 'boolean', default: false }, tools: { type: 'string' }, glb: { type: 'string' }, within: { type: 'string' }, spot: { type: 'string' }, only: { type: 'string' }, room: { type: 'string' }, ground: { type: 'string' }, like: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, size: { type: 'string' }, seconds: { type: 'string' }, exposure: { type: 'string' }, at: { type: 'string' }, reach: { type: 'string' }, pack: { type: 'string' }, also: { type: 'string' }, help: { type: 'boolean', short: 'h' },
  },
});
const [command, target] = positionals, now = performance.now.bind(performance);
const thousands = (n: number): string => Math.round(n).toLocaleString('en-US'), mb = (n: number): string => `${(n / 1e6).toFixed(2)} MB`;
const print = (title: string, lines: readonly string[]): void => { if (lines.length) console.log(`${title}\n${lines.map((l) => `  - ${l}`).join('\n')}`); };

function describe(open: OpenPack): void {
  const { pack: p, bytes } = open, c = countPack(p);
  console.log(`${p.zone.name} (${p.zone.slug}), from ${p.zone.source}, ${mb(bytes)}`);
  console.log(`  ${thousands(c.triangles)} triangles in ${p.meshes.length} meshes; ${thousands(c.placed)} placed in ${thousands(c.copies)} copies, ${p.instances.length} groups`);
  console.log(`  ${p.materials.length} materials, ${p.shaders.length} shaders, ${p.textures.length} textures, ${p.lights.length} lamps, ${p.movers.length} movers, ${p.colliders.length} solids`);
  console.log(`  ${p.spaces.length} spaces, ${p.openings.length} openings, ${p.live.length} live values, ${p.spawns.length} spawns, ${p.rides.length} rides, ${p.routes.length} routes`);
  if (p.zone.budget) console.log(`  its shaders may take ${p.zone.budget.groups} groups and ${thousands(p.zone.budget.steps)} steps: ${p.zone.budget.why}`);
  for (const f of p.fields) console.log(`  field ${f.name}: about ${thousands(plantsIn(open, f))} plants, ${f.w} x ${f.h} samples ${f.step} m apart, gone at ${f.reach} m`);
  console.log(`  bounds ${p.zone.bounds.map((v) => v.toFixed(1)).join(', ')}`);
}

/** The pack that `build` wrote last. */
let written: string | undefined;
async function build(): Promise<number> {
  const { folder, file } = findZone(target), start = now(), built = await buildZone(file, { rough: flags.rough }), ran = now();
  const { pack, data, notes } = built, root = repoRoot(folder), out = resolve(flags.out ?? join(root, 'out', `${pack.zone.slug}.wspack`));
  // The author's to mend, and no fault of the SDK.
  if (pack.lights.length > LAMPS) { console.error(tooManyLamps(pack.lights.length)); return 1; }
  const faults = checkPack(reopen(built));
  if (faults.length) { print('The SDK made a pack that breaks the contract. This is a fault in the SDK:', faults); return 1; }
  const show = standInFaults(standIns(reopen(built)));
  if (show.length) { print('What stands in for a thing from afar is drawn near by too, and has to hide inside it:', show); return 1; }
  const early = startFaults(reopen(built));
  if (early.length) { print('A stand-in has to be there when the thing it stands for begins to go:', early); return 1; }
  // A trial, with --out, is compared too, but leaves the file as it is. `check` compares for its two builds.
  const last = flags.rough || process.env.WSHARD_FINGERPRINT === 'off' ? null : compareWithLast(folder, reopen(built), { accept: flags.accept, keep: flags.out === undefined });
  if (last?.fault) { console.error(last.fault); return 1; }
  const { hash } = writePack(out, pack, data); written = out; for (const what of ['winds', 'water', 'traits', 'loose'] as const) save(what, built[what], out);
  saveMap(folder, out); if (flags.out === undefined) sayCalled(folder, pack.zone.slug);
  await saveCarries(readPack(out), folder, out);
  describe(readPack(out));
  console.log(`  ran the zone in ${((ran - start) / 1000).toFixed(2)} s, wrote ${out} in ${((now() - ran) / 1000).toFixed(2)} s, sha256 ${hash.slice(0, 16)}`);
  const sheets = closeSheets(readPack(out)), leave = tooNear(readPack(out)), never = leave.filter((t) => t.never).length;
  if (leave.length) print(`WARNING: ${leave.length} things leave while someone may stand at them${never ? `, ${never} of them never show` : ''} (\`wshard check\` fails on them)`, tooNearFaults(leave.slice(0, 5)));
  print('Notes', [...(last?.note ? [last.note] : []), ...notes, ...sheets.slice(0, 5), ...(sheets.length > 5 ? [`and ${sheets.length - 5} more pairs of sheets like these`] : [])]);
  print(`Losses (${pack.losses.length})`, pack.losses);
  const refused = shaders(out);
  if (refused) { console.error(refused); return 1; }
  // Whoever takes a zone in asks its cook for more than ours have to keep. So its author hears it here, and not weeks later.
  return flags['no-cook'] ? 0 : cook(root, out, out.replace(/\.wspack$/, '.wshard'), ...(isOurs(root) ? [] : ['outside']));
}

/** What Chrome's own compiler refuses of the pack's shaders. naga, which the cook uses, lets some of it through, and a browser then draws nothing there. */
function shaders(pack: string): string | undefined {
  if (process.env.WSHARD_SHADERS === 'off') { console.log('  NOT CHECKED: whether Chrome takes the shaders (WSHARD_SHADERS=off)'); return undefined; }
  const run = spawnSync(process.execPath, ['--no-warnings', fileURLToPath(new URL(`../../../tools/shaders/check${SELF}`, import.meta.url)), pack], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (run.status === 0) { console.log(`  shaders: ${run.stdout.trim().replace(/^.*?: /, '')}`); return undefined; }
  return run.stdout.includes('Chrome refuses') ? `The pack is no good, a browser would draw nothing with these shaders:\n${run.stdout.trimEnd()}`
    : `Whether a browser takes this zone's shaders couldn't be checked: ${run.error?.message ?? run.stderr.trim()}.\n  Fix: install Chrome, or set CHROME to the path of its program. WSHARD_SHADERS=off builds without this check`;
}

/** The ending of this program's own files: packed for others it is JavaScript. */
const SELF = import.meta.url.endsWith('.ts') ? '.ts' : '.js';
/** The small text files beside the pack, or away with an old one if the zone has nothing to say there any more. */
const besides = { winds: 'winds and lost places', water: 'rows of water to swim in', traits: 'things that the zone says of itself', loose: 'things that can be pushed over', map: 'lines of how it looks from above' } as const;
type Beside = keyof typeof besides;
function save(what: Beside, text: string | undefined, pack: string): void {
  const to = `${pack.replace(/\.wspack$/, '')}.${what}`;
  if (!text) { rmSync(to, { force: true }); return; }
  writeFileSync(to, text); console.log(`  wrote ${to}: ${text.split('\n').filter((l) => l && !/^((winds|water|cell|loose|traits) \S+$|box |drum |open )/.test(l)).length} ${besides[what]}, ${thousands(text.length)} bytes`);
}
/** How the zone looks from above, for the map: `tools/map/pictures.ts` writes `map.txt` in the zone's folder. */
const saveMap = (folder: string, pack: string): void => { const from = join(folder, 'map.txt'); save('map', existsSync(from) ? readFileSync(from, 'utf8') : undefined, pack); };
/** Beside the pack, or away with an old one if nothing carries people there. */
async function saveCarries(open: OpenPack, folder: string, pack: string): Promise<void> {
  const to = pack.replace(/\.wspack$/, '') + '.carries', from = [join(folder, 'src', 'carries.ts'), join(folder, 'carries.ts')].find((f) => existsSync(f));
  const list = from ? ((await import(from)) as { carries: CarryList }).carries : {}, text = carriesOf(open, list), through = holdsNobody(open, list);
  if (through.length) print('WARNING: what moves holds nobody by itself', through);
  if (!text) { rmSync(to, { force: true }); return; }
  writeFileSync(to, text); console.log(`  wrote ${to}: ${text.split('\nmover ').length - 1} that carry people, ${thousands(text.length)} bytes`);
}
async function carries(): Promise<number> {
  const open = readPack(resolve(target));
  // The zone of that name, or the one whose folder this is.
  const { slug } = open.pack.zone, here = existsSync('zone.ts') && basename(process.cwd()) === slug ? '.' : slug;
  await saveCarries(open, findZone(here).folder, resolve(flags.out ?? target));
  return 0;
}
const only = (what: Exclude<Beside, 'map'>) => async (): Promise<number> => {
  const { folder, file } = findZone(target), built = await buildZone(file, { rough: flags.rough });
  const out = resolve(flags.out ?? join(repoRoot(folder), 'out', `${built.pack.zone.slug}.${what}`)); mkdirSync(dirname(out), { recursive: true });
  save(what, built[what], out.replace(/\.(winds|water|traits|loose)$/, '.wspack')); if (what === 'traits') saveMap(folder, out.replace(/\.traits$/, '.wspack')); if (!built[what]) console.log(`This zone has no ${besides[what]}`);
  return 0;
};

/** What the zone's shaders hide by distance, run by the cook's own evaluator. Set WSHARD_HIDES to choose a tool. */
function hidden(root: string, pack: string): string[] {
  const { path: tool, why } = program('hides', root);
  if (!tool) { console.log(`Not checked: what shaders hide by distance. The tool for it isn't there: ${why}`); return []; }
  const run = spawnSync(tool, [pack, '--json'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (run.status !== 0 && run.status !== 1) return [`What shaders hide by distance couldn't be checked (${run.error?.message ?? `exit ${run.status}`}): ${run.stderr.trim()}`];
  try { return hiddenFaults(readHidden(run.stdout)); } catch { return [`What shaders hide by distance couldn't be checked: ${run.stderr.trim() || 'the tool gave no list'}`]; }
}

/** What a cook has finished is kept here for the next one: see crates/cook/src/store.rs. Set COOK_STORE to share another folder, or to nothing for none. */
const withStore = (root: string): NodeJS.ProcessEnv => ({ COOK_STORE: join(root, 'out', 'store'), ...process.env });
/** The Rust cook, once it is built. Set WSHARD_COOK to choose one. */
function cook(root: string, ...given: string[]): number {
  const { path: tool, why } = program('cook', root);
  if (!tool) { console.log(`  NOT COOKED: ${why}`); return 0; }
  const run = spawnSync(tool, given, { stdio: 'inherit', env: withStore(root) });
  if (run.status !== 0) console.error(`The cook failed (${run.error?.message ?? `exit ${run.status}`}): ${tool}`);
  return run.status ?? 1;
}

/** Only the land round one place, as a trial file beside the others, in the form that the page takes. */
async function quickLook(): Promise<number> {
  const at = flags.at?.split(',').map(Number) ?? [], reach = Number(flags.reach ?? 60);
  if (![2, 3].includes(at.length) || ![...at, reach].every(Number.isFinite)) throw new Error('A quick look needs a place.\n  Fix: --at x,z or --at x,y,z in metres, and --reach 60 if it should be more or less');
  const start = now(), { folder, file } = findZone(target), root = repoRoot(folder), { path: tool, why } = program('cook', root);
  if (!tool) { console.error(`There is no cook: ${why}`); return 1; }
  const known = flags.pack ? readPack(resolve(flags.pack)) : undefined, built = known ? undefined : await buildZone(file, { rough: flags.rough }), slug = (known ?? built)!.pack.zone.slug;
  const out = resolve(flags.out ?? join(root, 'out', `${slug}-trial.wshard`)), work = mkdtempSync(join(tmpdir(), 'wshard-look-')), pack = flags.pack ? resolve(flags.pack) : join(work, 'zone.wspack'), large = join(work, 'large.wshard');
  try {
    mkdirSync(dirname(out), { recursive: true });
    if (built) writePack(pack, built.pack, built.data);
    const ready = now();
    // The cook says much, which only matters here if it fails.
    for (const step of [[pack, large, 'rounded', `near=${[...at, reach].join(',')}`], ['renew', large, out, '--trial']]) {
      const run = spawnSync(tool, step, { encoding: 'utf8', maxBuffer: 1 << 28, env: withStore(root) });
      if (run.status !== 0) { console.error(`The cook failed (${run.error?.message ?? `exit ${run.status}`}): ${tool}\n${run.stderr.trimEnd().split('\n').slice(-12).join('\n')}`); return run.status ?? 1; }
    }
    console.log(`A TRIAL, ${reach} m round ${at.join(', ')}: ${out}, ${mb(readFileSync(out).length)}, pack in ${((ready - start) / 1000).toFixed(1)} s and cook in ${((now() - ready) / 1000).toFixed(1)} s\n  open the page with ?zone=${basename(out, '.wshard')}`);
    return 0;
  } finally { rmSync(work, { recursive: true, force: true }); }
}
/** For what the cook alone can write: without one there is nothing to show for it. */
function needsCook(root: string): void {
  const { path, why } = program('cook', root); if (!path) throw new Error(`Only the cook writes this file, and there is none: ${why}.\n  Fix: use a system that the kit has a cook for, or say where one is with WSHARD_COOK`);
}

function check(): number {
  const { folder, file } = findZone(target), dir = mkdtempSync(join(tmpdir(), 'wshard-check-')), faults: string[] = [], theirs = !isOurs(repoRoot(folder));
  try {
    // A misspelled option is no fault for a program that runs, only for the types. Our own zones have `pnpm typecheck` for that.
    if (theirs) faults.push(...typeFaults(folder));
    // Fresh processes in different time zones and folders, one after the other, so nothing is carried over.
    const hashes = [['a', 'UTC', folder], ['b', 'Asia/Tokyo', dir]].map(([name, TZ, cwd]) => {
      const out = join(dir, `${name}.wspack`), args = [fileURLToPath(import.meta.url), 'build', file, '--no-cook', '--out', out, ...(flags.rough ? ['--rough'] : [])];
      const run = spawnSync(process.execPath, args, { cwd, env: { ...process.env, TZ, WSHARD_FINGERPRINT: 'off', ...(name === 'b' ? { WSHARD_SHADERS: 'off' } : {}) }, encoding: 'utf8' });
      if (run.status !== 0) throw Object.assign(new Error(`The build failed:\n${run.stdout}${run.stderr}`.trimEnd()), { told: true });
      if (name === 'a') console.log(run.stdout.trimEnd());
      return createHash('sha256').update(readFileSync(out)).digest('hex');
    });
    soundsLikeGround(join(dir, 'a.wspack'));
    if (hashes[0] === hashes[1]) console.log(`Same bytes twice: ${hashes[0].slice(0, 16)}`);
    else faults.push(`Two builds differ. ${difference(readPack(join(dir, 'a.wspack')), readPack(join(dir, 'b.wspack')))}`);
    const open = readPack(join(dir, 'a.wspack'));
    faults.push(...checkPack(open), ...tooNearFaults(tooNear(open)), ...standInFaults(standIns(open)), ...startFaults(open), ...hidden(repoRoot(folder), join(dir, 'a.wspack')));
    if (!flags.rough) { const last = compareWithLast(folder, open, { accept: flags.accept, keep: false }); if (last.fault) faults.push(last.fault); else if (last.note) console.log(last.note); }
    if (theirs) { const fits = fitsWorld(open); faults.push(...fits.faults); print('In a world', fits.notes); }
    const voices = voiceFault(join(repoRoot(folder), 'out', `${open.pack.zone.slug}.wsvoice`), basename(folder)); if (voices) faults.push(voices);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  print('Faults', faults);
  return faults.length ? 1 : 0;
}

/** Names only make a guess, so this is no fault: the zone alone decides what its ground wears and which plants are strands. */
function soundsLikeGround(pack: string): void {
  const { pack: p } = readPack(pack), said = readFileSync(pack.replace(/\.wspack$/, '.traits'), 'utf8').match(/^underfoot (.*)$/m)?.[1]?.split(' ') ?? [];
  const like = p.shaders.map((s) => s.name).filter((n) => !said.includes(n) && n.split('_').some((w) => ['ground', 'land', 'floor', 'bed', 'terrain'].includes(w)));
  if (like.length) print('WARNING: these shaders sound like ground, and the zone doesn\'t say so. On phones what wears them is painted plainly', like.map((n) => `zone.underfoot('${n}')`));
  const hang = new Set(p.instances.filter((g) => g.kind === 'plant' && !g.strands).map((g) => p.meshes[g.mesh].name).filter((n) => /vine|liana|strand/i.test(n)));
  if (hang.size) print('WARNING: these sound like hanging strands, which may vanish from afar', [...hang].map((n) => `mark '${n}' with strands()`));
  const many = new Map<string, number>(); for (const g of p.instances) if (g.mover === undefined && g.kind !== 'plant' && !g.undergrowth) many.set(p.meshes[g.mesh].name, (many.get(p.meshes[g.mesh].name) ?? 0) + g.xf.n);
  const low = [...many].filter(([n, all]) => all >= 500 && /grass|fern|herb|reed/i.test(n));
  if (low.length) print('WARNING: these sound like small plants in a crowd, and stay as dear as anything else from afar', low.map(([n]) => `if '${n}' is one, mark it with undergrowth()`));
}

function difference(a: OpenPack, b: OpenPack): string {
  for (const key of Object.keys(a.pack) as (keyof OpenPack['pack'])[]) {
    const x = a.pack[key], y = b.pack[key];
    if (JSON.stringify(x) === JSON.stringify(y)) continue;
    if (!Array.isArray(x) || !Array.isArray(y)) return `First difference: ${key}`;
    const i = x.findIndex((v, k) => JSON.stringify(v) !== JSON.stringify(y[k])), row = x[i] as { name?: string } | undefined;
    return `First difference: ${key}[${i}] ${row?.name ?? ''}`;
  }
  return 'The tables match, so the difference is inside the raw numbers';
}

function inspect(): number {
  const open = readPack(resolve(target)), { pack: p } = open, faults = checkPack(open);
  describe(open);
  const heavy = p.instances.map((g) => ({ name: p.meshes[g.mesh].name, material: p.materials[g.material].name, copies: g.xf.n, placed: (g.xf.n * p.meshes[g.mesh].idx.n) / 3 })).sort((a, b) => b.placed - a.placed).slice(0, 15);
  print('Heaviest', heavy.map((h) => `${thousands(h.placed)} triangles: ${h.name}, ${h.material}, ${thousands(h.copies)} ${h.copies === 1 ? 'copy' : 'copies'}`));
  print('Shaders', p.shaders.map((s) => `${s.name}: ${s.nodes} steps, ${s.textures} textures${s.maxOffset ? `, moves points ${s.maxOffset} m` : ''}${s.animated ? ', animated' : ''}`));
  print('Movers', p.movers.map((m) => `${m.name}: ${m.kind}, ${m.period} s, ${m.keys.n} keys${m.parent >= 0 ? `, on ${p.movers[m.parent].name}` : ''}`));
  print(`Losses (${p.losses.length})`, p.losses);
  print('Faults', faults);
  const vec = (text?: string): Vec3 | undefined => text?.split(',').map(Number) as Vec3 | undefined, [width, height] = (flags.size ?? '960x540').split('x').map(Number);
  const save = (path: string, bytes: Uint8Array): void => { mkdirSync(dirname(resolve(path)), { recursive: true }); writeFileSync(path, bytes); console.log(`Wrote ${resolve(path)}, ${mb(bytes.length)}`); };
  if (flags.png) save(flags.png, drawPicture(open, { width, height, seconds: Number(flags.seconds ?? 0), exposure: Number(flags.exposure ?? 1), ...(flags.from ? { from: vec(flags.from) } : {}), ...(flags.to ? { to: vec(flags.to) } : {}) }));
  if (flags.glb) save(flags.glb, toGlb(open));
  return faults.length ? 1 : 0;
}

/** Fails if a spot larger than `--spot` is gone, new or moved, in what is drawn or in what is solid. */
function compare(): number {
  if (!positionals[2]) throw new Error('compare needs two packs.\n  Fix: wshard compare <old pack> <new pack>');
  const within = Number(flags.within ?? .1), spot = Number(flags.spot ?? .5), start = now(); if (!(within > 0) || !(spot >= 0)) throw new Error('--within and --spot take a number.\n  Fix: --within .1 --spot .5');
  const only = flags.only ? { only: new RegExp(flags.only) } : {}, next = readPack(resolve(positionals[2])), { drawn, solid, plants } = comparePacks(readPack(resolve(target)), next, { within, ...only }), at = (v: readonly number[]): string => v.map((n) => n.toFixed(1)).join(', ');
  const line = (s: Spot | Move): string => `${s.area.toFixed(2)} m2, ${s.size.map((n) => n.toFixed(1)).join(' x ')} m at ${at(s.at)}${'to' in s ? `, now at ${at(s.to)}` : ''} (${s.space}): ${s.mesh.length > 70 ? `${s.mesh.slice(0, 67)}...` : s.mesh}, ${s.material}`;
  let large = 0;
  for (const [what, l] of [['Drawn', drawn], ['Solid', solid]] as [string, Look][]) {
    console.log(`${what}: ${thousands(l.old)} m2 before, ${thousands(l.now)} m2 now; ${thousands(l.hidden[0])} m2 went and ${thousands(l.hidden[1])} m2 came where nobody can look`);
    for (const [how, list] of [['gone', l.gone], ['new', l.fresh], ['moved', l.moved]] as [string, Spot[]][]) {
      const over = list.filter((s) => s.area > spot).length; large += over;
      if (list.length) print(`  ${how}: ${list.reduce((s, o) => s + o.area, 0).toFixed(1)} m2 in ${thousands(list.length)} spots, ${thousands(over)} of them over ${spot} m2${list.length > 10 ? '; the ten largest:' : ''}`, list.slice(0, 10).map(line)); else console.log(`  ${how}: nothing`);
    }
  }
  const flat = touching(next, only);
  if (flat.length) print(`Two materials within 5 mm of each other, facing the same way, in the new pack: ${flat.reduce((s, o) => s + o.area, 0).toFixed(1)} m2 in ${thousands(flat.length)} spots. They may flicker; this doesn't fail the run${flat.length > 10 ? '. The ten largest:' : ''}`, flat.slice(0, 10).map((s) => `${line(s)} on ${s.other}`));
  if (plants[0] || plants[1]) console.log(`Plants and leaves aren't compared: ${thousands(plants[0])} triangles before, ${thousands(plants[1])} now`);
  const how = `${within} m, ${((now() - start) / 1000).toFixed(0)} s`;
  console.log(large ? `NOT CLEAN: ${thousands(large)} spots over ${spot} m2 (${how})` : `Clean: nothing over ${spot} m2 is gone, new or moved (${how})`);
  return large ? 1 : 0;
}

/** Fails if anything solid or drawn is new, gone or moved at a named place. What changed elsewhere is listed first: each line needs a reason. */
function places(): number {
  if (!positionals[3]) throw new Error('places needs two packs and a list of places.\n  Fix: wshard places <old pack> <new pack> <places.json>, with [{ "name": "the ford", "x": 0, "z": 226, "r": 8 }]');
  const within = Number(flags.within ?? .2), list = JSON.parse(readFileSync(resolve(positionals[3]), 'utf8')) as Place[], only = flags.only ? { only: new RegExp(flags.only) } : {}; if (!(within > 0)) throw new Error('--within takes a number.\n  Fix: --within .2');
  for (const [i, p] of list.entries()) if (typeof p?.name !== 'string' || ![p.x, p.z, p.r].every(Number.isFinite) || !(p.r > 0)) throw new Error(`Place ${i + 1} in the list isn't whole: ${JSON.stringify(p)}\n  Fix: give it a name, x, z and a radius r`);
  if (!list.length) throw new Error('The list has no places.\n  Fix: name at least one');
  const old = readPack(resolve(target)), next = readPack(resolve(positionals[2])), squares = (l: [number, number][]): string => `${l.slice(0, 4).map((q) => q.join(' ')).join(', ')}${l.length > 4 ? ` and ${l.length - 4} more` : ''}`;
  print('Things that differ, plants too. Each needs a reason:', compareThings(old, next, only).map((t) => `${t.name} (${t.space}): ${thousands(t.triangles[0])} triangles before, ${thousands(t.triangles[1])} now; ${thousands(t.copies[0])} copies before, ${thousands(t.copies[1])} now; ${t.squares} squares of 10 m differ${t.empty.length ? `; gone from ${squares(t.empty)}` : ''}${t.fresh.length ? `; new at ${squares(t.fresh)}` : ''}`));
  const ground = flags.ground ? new RegExp(flags.ground) : GROUND, move = (m: Most): string => `${m.by.toFixed(2)} m at ${m.x} ${m.z}, ${thousands(m.columns)} columns over ${within} m`; if (!next.pack.meshes.some((m) => ground.test(m.name))) throw new Error(`No mesh of the new pack is the land by ${ground}.\n  Fix: --ground 'words in its name'`);
  const what = (l: Change[]): string => l.slice(0, 4).map((c) => `${c.mesh} in ${thousands(c.columns)} (${c.at.map((v) => v.toFixed(1)).join(', ')})`).join('; '), empty: string[] = []; let bad = 0;
  for (const { place, drawn, solid, most, ground: land } of comparePlaces(old, next, list, { within, ground, ...only })) {
    if (!drawn.columns && !solid.columns) { empty.push(place.name); continue; }
    const lines = ([['drawn', drawn], ['solid', solid]] as const).flatMap(([how, l]) => [...(l.fresh.length ? [`${how}, new: ${what(l.fresh)}`] : []), ...(l.gone.length ? [`${how}, gone: ${what(l.gone)}`] : [])]); if (!lines.length) continue;
    bad++; print(`${place.name}: higher in ${thousands(solid.higher)} of ${thousands(solid.columns)} solid columns`, [...(Number.isNaN(land.old) && Number.isNaN(land.now) ? [] : [`ground in the middle ${land.old.toFixed(2)} -> ${land.now.toFixed(2)}; it moves by at most ${move(land.most)}`]), `highest solid thing moves by at most ${move(most)}`, ...lines]);
  }
  if (empty.length) print('NOT CHECKED, no surface there in either pack. Look at their x, z, lo and hi:', empty);
  const fine = list.length - bad - empty.length; console.log(bad || empty.length ? `NOT CLEAN: ${bad} of ${list.length} places differ, ${empty.length} not checked, ${fine} are as they were (${within} m)` : `Clean: all ${list.length} places are as they were (${within} m)`);
  return bad || empty.length ? 1 : 0;
}

async function hero(): Promise<number> {
  const name = basename(target ?? '', '.ts'), file = target?.endsWith('.ts') ? resolve(target) : fileURLToPath(new URL(`../heroes/${name}.ts`, import.meta.url));
  if (!/^[a-z][a-z0-9-]*$/.test(name) || !existsSync(file)) throw new Error(`There is no recipe '${target}'.\n  Fix: name its file, such as heroes/${name || 'fox'}.ts in the zone's folder`);
  const [{ openRoom }, { encodeHero, decodeHero }, { lacks, tooMuch }] = await Promise.all([import('./hero-room.ts'), import('./hero.ts'), import('./hero-code.ts')]), start = now(), of = async (path: string): Promise<HeroRecipe | ((like: HeroRecipe) => HeroRecipe)> => ((await import(pathToFileURL(path).href)) as { default: HeroRecipe }).default;
  const own = await of(file), like = flags.like && (await of(resolve(flags.like)));
  if (typeof own === 'function' && (!like || typeof like === 'function')) throw new Error(`'${name}' is made like somebody else.\n  Fix: add --like and the file of their recipe`);
  const recipe = typeof own === 'function' ? own(like as HeroRecipe) : own;
  if (recipe.imports && !flags.room) throw new Error(`'${name}' comes out of a game.\n  Fix: add --room and the folder of the game`);
  if (recipe.also && !flags.also) throw new Error(`Part of '${name}' comes out of a second game.\n  Fix: add --also and the folder of that game`);
  if (recipe.from && !flags.from) throw new Error(`Part of '${name}' comes from somewhere else.\n  Fix: add --from and ${recipe.from}`);
  // The hero's own game last: files are asked for from the one that was opened last.
  const also = recipe.also ? await openRoom(flags.also!, recipe.also, flags.room) : undefined, room = recipe.imports ? await openRoom(flags.room!, recipe.imports) : undefined;
  const made = await recipe.make(room, resolve(flags.room ?? dirname(file)), also, flags.from && resolve(flags.from)), bytes = encodeHero(made), out = resolve(flags.out ?? join(repoRoot(process.cwd()), 'out', 'heroes', `${name}.wshero`));
  const much = tooMuch(made); if (much.length) throw new Error(`This hero is too large:\n  ${much.join('\n  ')}`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, bytes);
  console.log(`${made.name}: ${mb(bytes.length)}, ${made.levels.map((l) => thousands(l.index.length / 3)).join(' and ')} triangles, ${thousands(made.surface.paint.length)} corners, ${made.bones.length} bones, ${made.tall.toFixed(2)} m tall`);
  for (const c of made.clips) console.log(`  ${c.name}: ${c.samples} samples in ${c.seconds.toFixed(2)} s by ${c.drive}${c.speed ? `, ${c.speed} m/s` : ''}${c.stride ? `, ${c.stride.toFixed(2)} m a stride` : ''}${c.added ? ', on top of another' : ''}`);
  console.log(`  wrote ${out} in ${((now() - start) / 1000).toFixed(1)} s, sha256 ${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}`);
  if (!recipe.imports) {
    const { lent, without } = lacks(made);
    if (lent.length) console.log(`  the engine lends them ${lent.join(', ')}`);
    if (without.length) console.log(`  they do without ${without.join(', ')}`);
  }
  if (flags.png) writeFileSync(resolve(flags.png), (await import('./hero-picture.ts')).heroSheet(decodeHero(bytes)));
  return 0;
}

/** Whatever lives in the zone. What it stands on is the ground of the zone's last build. */
async function life(): Promise<number> {
  const { folder } = findZone(target), file = join(folder, 'people', 'index.ts'), root = repoRoot(folder), start = now();
  if (!existsSync(file)) throw new Error(`Nobody lives in ${basename(folder)}.\n  Fix: write ${file}, as docs/life-format.md says`);
  needsCook(root);
  const pack = resolve(flags.from ?? join(root, 'out', `${await slugOf(findZone(target).file)}.wspack`)); if (!existsSync(pack)) throw new Error(`They need ground to stand on, and there is no ${pack}.\n  Fix: build the zone first, or name its pack with --from`);
  const [{ openRoom }, { groundOf }, { writeLife }] = await Promise.all([import('./hero-room.ts'), import('./ground.ts'), import('./life.ts')]), recipe = ((await import(pathToFileURL(file).href)) as { default: LifeRecipe }).default;
  // Most people are made in the zone's own code. Only some come out of a game, and then its code is opened first.
  if (recipe.imports && !flags.room) throw new Error('They come out of a game.\n  Fix: add --room and the folder of the game');
  const open = readPack(pack), made = await recipe.make(flags.room ? await openRoom(flags.room, recipe.imports, flags.tools && resolve(flags.tools)) : undefined, resolve(flags.room ?? folder), groundOf(open), open), chunks = writeLife(made, (s) => console.log(`  ${s}`)), out = resolve(flags.out ?? join(root, 'out', `${made.zone}.wslife`));
  mkdirSync(dirname(out), { recursive: true });
  const between = join(mkdtempSync(join(tmpdir(), 'wslife-')), 'chunks'); writeFileSync(between, chunks);
  // Phones get a smaller one, made from the finished file. If they can't have it, computers still do.
  try { const failed = cook(root, 'life', between, out); if (!failed && existsSync(out) && cook(root, 'lite', out, `${out.replace(/\.wslife$/, '')}.wslite`)) console.log('  NOT FOR PHONES: nobody is in this zone there'); return failed; } finally { rmSync(dirname(between), { recursive: true }); console.log(`  in ${((now() - start) / 1000).toFixed(1)} s`); }
}

/** What they say aloud, beside the finished `.wslife`. */
async function voice(): Promise<number> {
  const { folder } = findZone(target), root = repoRoot(folder), out = resolve(flags.out ?? join(root, 'out', `${await slugOf(findZone(target).file)}.wsvoice`)), life = out.replace(/\.wsvoice$/, '') + '.wslife';
  needsCook(root);
  if (!flags.from || !existsSync(flags.from)) throw new Error('The recordings are missing.\n  Fix: add --from and the folder with one Ogg Opus file a line, called as the line\'s page calls it');
  if (!existsSync(life)) throw new Error(`There is no ${life}.\n  Fix: make it first, with wshard life`);
  return cook(root, 'voice', life, resolve(flags.from), out);
}

/** The movements that heroes teach each other, out of a folder of finished heroes. */
async function moves(): Promise<number> {
  const folder = resolve(target), { file, heroes } = (await import('./hero-moves.ts')).movesOf(folder, positionals.slice(2)), out = resolve(flags.out ?? join(folder, 'moves.wshero'));
  writeFileSync(out, file);
  for (const h of heroes) console.log(`  from ${h.name}: ${h.clips.map((c) => c.name).join(', ')}, ${h.bones.length} bones`);
  console.log(`  wrote ${out}, ${thousands(file.length)} bytes, sha256 ${createHash('sha256').update(file).digest('hex').slice(0, 16)}`);
  return 0;
}

// `watch` goes here: keep this process alive, rerun buildZone in a child on each save, and hand changed parts to the cook.
const commands: Record<string, () => number | Promise<number>> = { new: () => createZone(target), map: () => makeMap(target), look: () => flags.at !== undefined ? quickLook() : look(target, { port: flags.port === undefined ? undefined : Number(flags.port), pictures: flags.pictures }), 'hand-in': () => handIn(target, { check, build: async () => ((await build()) === 0 ? written : undefined) }), build, check, inspect, compare, places, hero, life, voice, moves, carries, winds: only('winds'), water: only('water'), traits: only('traits'), loose: only('loose') };
try {
  const run = commands[command ?? ''];
  if (flags.help || !run || !target) { console.log(HELP); process.exitCode = flags.help ? 0 : 1; }
  else {
    const other = command === 'new' ? undefined : ((): string | undefined => { try { return otherCopy(findZone(target).file); } catch { return undefined; } })();
    if (other) throw new Error(`This zone's code gets another copy of the SDK than this program, ${other}, and what it marks would be lost.\n  Fix: remove the folder node_modules inside the zone, or work in the zone's own folder: \`npx wshard ${command} .\``);
    process.exitCode = await run();
  }
} catch (error) {
  // Mistakes in the zone read as plain sentences; anything unexpected keeps its stack.
  const e = error as Error, own = ((): string => { try { return pathToFileURL(findZone(target).folder).href; } catch { return '/zones/'; } })();
  // What a build in a process of its own has said is all there is to say.
  console.error((e as { told?: boolean }).told ? e.message : e.message.includes('\n  Fix: ') ? `${e.message}\n${(e.stack ?? '').split('\n').filter((l) => l.includes(own) && !/node_modules/.test(l)).slice(0, 3).join('\n')}`.trimEnd() : e.stack);
  process.exitCode = 1;
}
