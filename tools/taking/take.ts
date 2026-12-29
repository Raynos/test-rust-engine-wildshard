// Takes in a zone that somebody made with the kit: `node tools/taking/take.ts <mill-hand-in.tgz> <folder> --world <data folder>`.
//
// It unpacks the parcel no further than to the first fault, checks what is in it (judge.ts), lets `tables` read the zone's text files and heroes
// and the cook its people, and cooks the pack with our own cook, which also looks at its shaders. Nothing out of the parcel is ever run. What can
// be made from the rest is made here: the zone's file, the people's file for phones, the floor and its grain. The author's zone file is only
// compared. When all of it has passed, and not before, there is a folder `<folder>/<slug>`, with `taken.json` beside the files. It puts nothing online.
//
//   --world DIR    the world's data folder, for the names that are taken
//   --again        a newer version of a zone that is there
//   --no-roads     without its half of the roads, for a zone whose land doesn't fit them yet
//   --cook PATH, --tables PATH    our programs, target-stream/release/ if not given
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { readHandIn } from '../../packages/sdk/src/hand-in.ts';
import { judge, PARCEL } from './judge.ts';
import { programAt, quoted, ROOT, run, say, warned, whole, wrong, type Ran } from './run.ts';
import { record, sha } from './taken.ts';

/** The small files that `tables` looks at by themselves. */
const SMALL = /\.(traits|winds|water|loose|carries|map|wshero)$/;
const mb = (n: number): string => (n < 1e5 ? `${n.toLocaleString('en-US')} bytes` : `${(n / 1e6).toFixed(1)} MB`);

/** `roads`: tools/world/world.ts, which gives the zone its half of the roads round it. Without it the zone stands alone in its cell. */
export interface Programs { cook: string; tables: string; roads?: string }
/** What gives a zone its roads, unless somebody does without. The pieces that it puts together have to be there. */
export function roadsAt(without: boolean): string | undefined {
  if (without) return undefined;
  const lacks = ['strip', 'round', 'cliff'].filter((p) => !existsSync(join(ROOT, 'out', `road-${p}.wspack`)));
  if (lacks.length) { console.error(`The roads' pieces aren't built. Run: ${lacks.map((p) => `node packages/sdk/src/cli.ts build zones/roads/${p} --no-cook`).join(' && ')}\nOr leave the roads out with --no-roads.`); process.exit(2); }
  return join(ROOT, 'tools/world/world.ts');
}

/** The folder with the zone in it, or what is wrong. */
export async function take(from: string, to: string, world: string, programs: Programs, again = false): Promise<{ folder?: string; faults: string[]; notes: string[] }> {
  if (statSync(from).size > PARCEL) return { faults: [`${from} has more than ${PARCEL / 1e6} MB.`], notes: [] };
  const sum = createHash('sha256'), traits = (slug: string): string => { const p = join(world, `${slug}.traits`); return existsSync(p) ? readFileSync(p, 'utf8') : ''; };
  // Counted once more as it comes: a file may grow while it is read.
  async function* pieces(): AsyncGenerator<Buffer> {
    let all = 0;
    for await (const b of createReadStream(from) as AsyncIterable<Buffer>) { if ((all += b.length) > PARCEL) throw new Error(`it has more than ${PARCEL / 1e6} MB`); sum.update(b); yield b; }
  }
  let judged; try { judged = judge(await readHandIn(pieces()), { files: readdirSync(world), traits }, again); } catch (e) { return { faults: [`This is no hand-in: ${(e as Error).message}.`], notes: [] }; }
  const { list, files, faults, notes } = judged, { slug } = list, folder = join(to, slug), own = (ending: string): string => `${slug}.${ending}`;
  if (existsSync(folder)) faults.push(`${folder} is there already. Take it away first, or name another folder.`);
  if (faults.length) return { faults, notes };

  mkdirSync(to, { recursive: true });
  const part = mkdtempSync(join(to, `.${slug}-`)), at = (ending: string): string => join(part, own(ending)), cook = (...args: string[]): Ran => run(programs.cook, args, part);
  try {
    // Names were looked at in `readHandIn`: each is one of a few, without a way out of the folder.
    for (const [path, b] of files) if (path !== own('wshard')) { mkdirSync(dirname(join(part, path)), { recursive: true }); writeFileSync(join(part, path), b, { flag: 'wx' }); }

    // What is quick to say is said together: an author shouldn't have to come back for each.
    const small = run(programs.tables, [...files.keys()].filter((p) => SMALL.test(p)), part), lives = files.has(own('wslife'));
    const people = lives ? cook('people', own('wslife'), ...(files.has(own('wsvoice')) ? [own('wsvoice')] : [])) : undefined;
    const quick = [wrong(small, "Its small files aren't right"), people && wrong(people, "Its people aren't right")].filter((w) => w !== undefined);
    if (quick.length) return { faults: quick, notes };
    notes.push(...warned(small));
    if (people) {
      notes.push(...people.said.split('\n').filter((l) => l && !l.startsWith('WARNING: ')), ...warned(people));
      // Their file for phones holds the shading and the words once more. So it is made here, out of the one that was just looked at.
      const lite = cook('lite', own('wslife'), own('wslite'));
      if (lite.ended === 'broke') return { faults: [wrong(lite, 'its people for phones')!], notes };
      if (lite.ended === 'no') { rmSync(at('wslite'), { force: true }); notes.push(`Nobody is in this zone on phones: ${lite.said}`); }
    }

    if (programs.roads) {
      // Out of the author's pack another one, with its half of the roads round it: only so its borders meet the neighbours'.
      const ringed = `${slug}-roads.wspack`, r = run(process.execPath, ['--no-warnings', programs.roads, 'ring', own('wspack'), ringed], part), why = wrong(r, "Its land doesn't fit the roads round it (--no-roads leaves them out)");
      if (why) return { faults: [why], notes };
      renameSync(join(part, ringed), at('wspack')); rmSync(join(part, `${ringed}.from.json`), { force: true });
    }

    const plain = `${slug}-cooked.wshard`, steps: [string, string[]][] = [
      // `outside` is ours to say and none of the author's options: it adds up what the pack would take of our memory, and measures it, before it takes any.
      ['Our cook refuses it', [own('wspack'), plain, 'outside', ...list.cook.options]],
      ["The cook's own check fails", ['check', plain]],
      // The page takes the new form only. The cook compares the two, point by point.
      ["It doesn't come out the same in the page's form", ['renew', plain, own('wshard'), own('wspack'), '--places']],
    ];
    let by = '';
    for (const [no, args] of steps) {
      const r = cook(...args), why = wrong(r, no); if (why) return { faults: [why], notes };
      if (args[0] === 'check') { by = r.said.split('\n')[0]!; notes.push(...warned(r)); }
    }
    // The cook's table of the file's parts and its own name differ from cook to cook, so other bytes alone say little.
    const theirs = files.get(own('wshard'))!, ours = readFileSync(join(part, plain));
    if (sha(theirs) !== sha(ours)) notes.push(`Our cook made ${mb(ours.byteLength)}, and the author's ${mb(theirs.byteLength)} (${list.cook.by}). Ours is taken${programs.roads ? ', with its half of the roads' : ''}.`);
    rmSync(join(part, plain));

    // How the ground looks in low graphics, from afar and from close by. A zone may do without: its ground is plain there.
    for (const [ending, args] of [['floor', ['floor', own('wspack'), own('wshard'), own('floor')]], ['grain', ['grain', own('grain'), own('wspack'), own('wshard')]]] as const) {
      const r = cook(...args);
      if (r.ended === 'broke') return { faults: [wrong(r, `its ${ending}`)!], notes };
      if (r.ended === 'no') { rmSync(at(ending), { force: true }); notes.push(`No ${ending} for low graphics: ${r.said}`); }
    }

    record(part, { slug, parcel: sum.digest('hex'), cook: by, sdk: list.sdk });
    renameSync(part, folder);
    return { folder, faults, notes };
  } finally { rmSync(part, { recursive: true, force: true }); }
}

/** What no program can judge, for a person to read before anybody else sees the zone. */
export function toRead(folder: string): string {
  const { slug } = JSON.parse(readFileSync(join(folder, 'taken.json'), 'utf8')) as { slug: string }, read = (path: string): string => { const p = join(folder, path); return quoted(existsSync(p) ? readFileSync(p, 'utf8').trim() : 'nothing'); };
  return `For a person to read, as no program can judge it:\n--- credits.txt\n${read('credits.txt')}\n--- what it says of itself\n${read(`${slug}.traits`)}\n--- and look at ${join(folder, 'menu')}/*.webp`;
}

if (import.meta.main) {
  const { values: v, positionals: [from, to] } = parseArgs({ allowPositionals: true, options: { world: { type: 'string' }, again: { type: 'boolean', default: false }, 'no-roads': { type: 'boolean', default: false }, cook: { type: 'string' }, tables: { type: 'string' } } });
  if (!from || !to || !v.world) { console.error('node tools/taking/take.ts <zone-hand-in.tgz> <folder> --world <data folder> [--again] [--no-roads] [--cook PATH] [--tables PATH]'); process.exit(2); }
  const { folder, faults, notes } = await whole(take(resolve(from), resolve(to), resolve(v.world), { cook: programAt('cook', v.cook), tables: programAt('tables', v.tables), roads: roadsAt(v['no-roads']) }, v.again));
  say('Good to know', notes);
  if (!folder) { say('NOT TAKEN', faults); process.exit(1); }
  console.log(`TAKEN: ${folder}. Nothing is online yet.\n${toRead(folder)}`);
}
