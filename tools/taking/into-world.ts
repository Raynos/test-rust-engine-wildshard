// Puts a zone that was taken in (take.ts) into a world: `node tools/taking/into-world.ts <folder>/<zone> <new folder> --world <data folder> --at 3,-2`.
//
// It makes a new data folder beside the old one, which stays as it is: all of the old files, the new zone's, and the world's own. Those are made
// anew from both, or get the new zone's part (world-files.ts). Where the world has plainer files of some zones for phones, their world is made anew
// too. Only when `tables check` finds all of it right does the new folder get its name. It puts nothing online: that is zone-online.ts, which
// also calls this.
//
//   --world DIR    the data folder to begin with, with its world.json
//   --at X,Z       the cell where the zone goes, counted from the middle; more of them behind blanks. A zone that is there already needs none
//   --page DIR     the built page that it is for: its engine has to take the tables
//   --cook PATH, --tables PATH, --ways PATH    our programs, target-stream/release/ if not given
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { clone, programAt, run, say, warned, wrong } from './run.ts';
import type { Programs } from './take.ts';
import { asTaken } from './taken.ts';
import { bodiesOf } from './judge.ts';
import { named } from '../world/take-in.ts';
import { joinGrain, partsOf, readWays, rootOf, writeGrain, writeWays } from './world-files.ts';

/** What `tables` puts together of the texts that lie beside the zones. */
const TEXTS = ['traits', 'winds', 'water', 'carries', 'map'].map((e) => `world.${e}`);
/** What our programs write for the whole world. An old one could pass for the new world's. */
const MADE = ['world.wsworld', 'world.kinds', ...TEXTS];
/** What of a taken zone is for the page's build, for the cook or for a person, and not for the data folder. Its grain goes into the world's. */
const ASIDE = /^(\.DS_Store|menu|cook|credits\.txt|taken\.json|.*\.(wspack|grain))$/;

export interface WorldPrograms extends Programs { ways: string }
interface Cell { shard: number; turn?: number }
interface Layout { half: number; shards: string[]; cells?: Cell[] }

/** Puts the zone into those cells of the layout. What is wrong with them, in sentences. */
export function settle(layout: Layout, zone: string, at: readonly (readonly [number, number])[]): string[] {
  const { half, shards, cells } = layout, side = 2 * half + 1, file = `${zone}.wshard`, isNew = !shards.includes(file);
  if (!cells || cells.length !== side * side) return ['world.json names no zone for each cell. Make it with `tools/world/world.ts layout`.'];
  if (isNew && !at.length) return [`${zone} isn't in this world yet. Say where it goes, with --at.`];
  if (isNew) shards.push(file);
  const own = shards.indexOf(file), wrong: string[] = [], before = new Set(cells.map((c) => c.shard));
  const place = (x: number, z: number): number => (z + half) * side + x + half;
  for (const [x, z] of at) {
    if (![x, z].every((n) => Number.isInteger(n) && Math.abs(n) <= half)) wrong.push(`${x},${z} is no cell: they go from -${half} to ${half}.`);
    else if (x === 0 && z === 0) wrong.push('0,0 is where everybody arrives. That zone stays.');
    else cells[place(x, z)] = { shard: own };
  }
  if (wrong.length) return wrong;
  for (const [x, z] of at) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if ((dx || dz) && Math.abs(x + dx) <= half && Math.abs(z + dz) <= half && cells[place(x + dx, z + dz)]!.shard === own) wrong.push(`${zone} at ${x},${z} touches itself at ${x + dx},${z + dz}.`);
  }
  for (const s of before) if (!cells.some((c) => c.shard === s)) wrong.push(`${shards[s]!.replace('.wshard', '')} would be nowhere any more. Take other cells.`);
  return wrong;
}
/** `3,-2 1,0` as cells. What is no number becomes none, and `settle` says so. */
export const cellsOf = (text: string): [number, number][] => text.split(' ').filter(Boolean).map((c) => { const [x, z] = c.split(',').map((n) => (n.trim() === '' ? NaN : Number(n))); return [x ?? NaN, z ?? NaN]; });

/** The new folder, or what is wrong. `page`: a built page, whose engine has to take what is made here. */
export function intoWorld(taken: string, world: string, to: string, at: readonly (readonly [number, number])[], programs: WorldPrograms, page?: string): { faults: string[]; notes: string[] } {
  const faults: string[] = [], notes: string[] = [], was = asTaken(taken);
  if (!was.taken) return { faults: was.faults, notes };
  const { slug } = was.taken, music = `music-${slug}.m4a`;
  if (existsSync(to)) return { faults: [`${to} is there already. Name a new folder.`], notes };
  const layout = JSON.parse(readFileSync(join(world, 'world.json'), 'utf8')) as Layout;
  faults.push(...settle(layout, slug, at));
  const own = readdirSync(taken).filter((n) => !ASIDE.test(n)), had = new Set(readdirSync(world)), heads = own.filter((n) => n.endsWith('.wshero'));
  // Its own newer hero may come again: `take --again` has looked whose it is.
  for (const n of own) if (!n.startsWith(`${slug}.`) && n !== music && !heads.includes(n)) faults.push(`${n} isn't named after ${slug}.`);
  // Zones that are too much for a phone, each with a plainer file for them and low graphics: docs/low.md.
  const heavy = had.has('lean') ? readdirSync(join(world, 'lean')).filter((n) => n.endsWith('.wshard')).map((n) => n.slice(0, -'.wshard'.length)) : [];
  if (heavy.includes(slug)) faults.push(`${slug} has a plainer file for phones in this world, and a hand-in brings none that would fit the new one.`);
  if (faults.length) return { faults, notes };

  const beside = (name: string): string => mkdtempSync(join(dirname(resolve(to)), `.${basename(to)}-${name}-`)), part = beside('new'), alone = beside('ways'), view = beside('lean');
  const all = [...layout.shards, 'world.wsworld'], ofPage = page ? [join(resolve(page), 'client_bg.wasm')] : [];
  /** One step in a folder: what is wrong with it, or nothing. */
  const step = (cwd: string, program: string, args: string[], no: string): string | undefined => { const r = run(program, args, cwd); if (args[0] === 'check') notes.push(...warned(r)); return wrong(r, no); };
  try {
    const old = (n: string): boolean => MADE.includes(n) || n.startsWith(`${slug}.`) || n === music;
    for (const n of had) if (!old(n) && statSync(join(world, n)).isFile()) clone(join(world, n), join(part, n));
    for (const n of own) clone(join(taken, n), join(part, n));
    writeFileSync(join(part, 'world.json'), `${JSON.stringify(layout)}\n`);

    // Behind the others of their kind: the number of a hero or a mount in a message is their place in this list.
    const head = readFileSync(join(part, 'world.head'), 'utf8'), bodies = bodiesOf(readFileSync(join(taken, `${slug}.traits`), 'utf8')), now = named(head, bodies.heroes, bodies.mounts);
    if (now.trimEnd() !== head.trimEnd()) { const there = new Set(head.split('\n')); writeFileSync(join(part, 'world.head'), now); notes.push(`New in this world: ${now.split('\n').filter((l) => l && !there.has(l)).join(', ')}. The server needs this world.head too, so it goes out together with the page.`); }

    const folk = join(part, 'world.folk'), others = existsSync(folk) ? readFileSync(folk, 'utf8').split('\n').filter((l) => l.trim() && l.trim().split(/\s+/)[0] !== slug) : [], has = (e: string): boolean => own.includes(`${slug}.${e}`);
    if (has('wslife')) others.push([slug, ...(has('wsvoice') ? ['voice'] : []), ...(has('wslite') ? ['phones'] : [])].join(' '));
    if (others.length) writeFileSync(folk, `${others.join('\n')}\n`); else rmSync(folk, { force: true });

    // A zone may only be too much for a phone beside its plainer file: `tables` looks for that under this name.
    for (const z of heavy) for (const e of ['wshard', 'tables']) clone(join(world, 'lean', `${z}.${e}`), join(part, `lean_${z}.${e}`));
    const failed = step(part, programs.cook, ['world', 'world.json', 'world.wsworld'], "The world with it can't be made")
      ?? step(part, programs.tables, [`${slug}.wshard`], "Its tables can't be made")
      ?? step(part, programs.tables, ['world.wsworld'], "The world's own files can't be made");
    if (failed) return { faults: [failed], notes };

    // The ways of the other zones bear the mark of what these texts say of them: with another one nobody would live there.
    for (const t of ['winds', 'water', 'carries'].map((e) => `world.${e}`)) {
      const [then, now] = [partsOf(join(world, t)), partsOf(join(part, t))];
      const other = [...new Set([...then.keys(), ...now.keys()])].filter((z) => z !== slug && (then.get(z) ?? '') !== (now.get(z) ?? ''));
      if (other.length) faults.push(`${t} says something else of ${other.join(' and ')} than in ${world}: these programs, or the texts in there, aren't those that it was made with.`);
    }
    if (faults.length) return { faults, notes };

    if (had.has('world.ways')) {
      // In a folder where only this zone's file lies: it takes minutes for each that it finds.
      for (const n of [`${slug}.wshard`, 'world.wsworld', 'world.winds', 'world.water', 'world.carries']) if (existsSync(join(part, n))) clone(join(part, n), join(alone, n));
      const found = run(programs.ways, ['--data', '.', '--to', '.'], alone), made = join(alone, `${slug}.wsways`), no = 'Nobody finds a way in it, so nobody would live there';
      if (found.ended !== 'yes' || !existsSync(made)) return { faults: [wrong(found, no) ?? `${no}:\n${found.said}`], notes };
      const ways = readWays(readFileSync(join(part, 'world.ways'))); ways.set(slug, readFileSync(made));
      for (const z of ways.keys()) if (!layout.shards.includes(`${z}.wshard`)) ways.delete(z);
      writeFileSync(join(part, 'world.ways'), writeWays(ways));
    }
    if (had.has('world.grain')) {
      const file = join(part, 'world.grain'), was = readFileSync(file), mine = join(taken, `${slug}.grain`), none = writeGrain([], []);
      const roots = [...layout.shards, ...heavy.map((z) => `lean_${z}.wshard`)].map((n) => rootOf(join(part, n)));
      const both = joinGrain(was, existsSync(mine) ? readFileSync(mine) : none, roots);
      if (!both) notes.push("There is no room left in the world for the grain of its ground, so in low graphics that ground is plain from close by.");
      writeFileSync(file, both ?? joinGrain(was, none, roots)!);
    }
    const checked = step(part, programs.tables, ['check', ...ofPage, ...all], "The finished world isn't right");
    if (checked) return { faults: [checked], notes };

    if (heavy.length) {
      // The same world once more, with the plainer files under the names of those that they stand in for.
      for (const n of readdirSync(part)) if (!['world.wsworld', 'world.kinds'].includes(n)) clone(join(part, n), join(view, n));
      for (const z of heavy) for (const e of ['wshard', 'tables']) { rmSync(join(view, `${z}.${e}`), { force: true }); clone(join(part, `lean_${z}.${e}`), join(view, `${z}.${e}`)); }
      const bad = step(view, programs.cook, ['world', 'world.json', 'world.wsworld'], "The world for phones can't be made")
        ?? step(view, programs.tables, ['world.wsworld'], "The phones' own files can't be made")
        ?? step(view, programs.tables, ['check', ...ofPage, ...heavy.map((z) => `lean_${z}.wshard`), 'world.wsworld'], "The finished world for phones isn't right");
      if (bad) return { faults: [bad], notes };
      // Phones get the texts that everybody gets, so they have to be the same.
      const same = (n: string): boolean => { const [a, b] = [part, view].map((d) => join(d, n)) as [string, string]; return existsSync(a) === existsSync(b) && (!existsSync(a) || readFileSync(a).equals(readFileSync(b))); };
      const odd = TEXTS.filter((n) => !same(n)); if (odd.length) return { faults: [`${odd.join(' and ')} would be another one with the plainer files, and there is only one for everybody.`], notes };
      const lean = join(part, 'lean'); mkdirSync(lean);
      for (const z of heavy) for (const e of ['wshard', 'tables', 'floor']) if (existsSync(join(world, 'lean', `${z}.${e}`))) clone(join(world, 'lean', `${z}.${e}`), join(lean, `${z}.${e}`));
      for (const n of ['world.wsworld', 'world.kinds']) clone(join(view, n), join(lean, n));
      if (had.has('world.ways')) {
        const ways = readWays(readFileSync(join(part, 'world.ways'))), theirs = readWays(readFileSync(join(world, 'lean', 'world.ways')));
        for (const z of heavy) { const w = theirs.get(z); if (!w) return { faults: [`lean/world.ways in ${world} has none for ${z}.`], notes }; ways.set(z, w); }
        writeFileSync(join(lean, 'world.ways'), writeWays(ways));
      }
      for (const z of heavy) for (const e of ['wshard', 'tables']) rmSync(join(part, `lean_${z}.${e}`));
    }
    renameSync(part, to);
    return { faults, notes: [...new Set(notes)] };
  } finally { for (const d of [part, alone, view]) rmSync(d, { recursive: true, force: true }); }
}

if (import.meta.main) {
  const { values: v, positionals: [taken, to] } = parseArgs({ allowPositionals: true, options: { world: { type: 'string' }, at: { type: 'string', default: '' }, page: { type: 'string' }, cook: { type: 'string' }, tables: { type: 'string' }, ways: { type: 'string' } } });
  if (!taken || !to || !v.world) { console.error('node tools/taking/into-world.ts <folder>/<zone> <new folder> --world <data folder> [--at "X,Z X,Z"] [--page DIR] [--cook PATH] [--tables PATH] [--ways PATH]'); process.exit(2); }
  const { faults, notes } = intoWorld(resolve(taken), resolve(v.world), resolve(to), cellsOf(v.at), { cook: programAt('cook', v.cook), tables: programAt('tables', v.tables), ways: programAt('ways', v.ways) }, v.page);
  say('Good to know', notes);
  if (faults.length) { say(`NOT DONE. ${v.world} is as it was.`, faults); process.exit(1); }
  console.log(`A world with it: ${to}. Nothing is online yet.\nTo see it: MORE_ZONES=${resolve(taken)} web/build.sh <page>, which takes its pictures and whom it thanks along, then a page on this folder.`);
}
