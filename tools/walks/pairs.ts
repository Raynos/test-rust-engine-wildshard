// Is a release worse to walk in than the one before? Judged by pairs: both are walked with the same dice.
//
//   node tools/walks/pairs.ts walk|judge <runs> <old walker> <old data> <new walker> <new data> [zone ...]
//
// <runs> is a folder that keeps every run, <data> has world.json, the zones and what lies beside them, and a walker is the
// program `crates/physics/examples/stroll.rs` of that release's commit. `walk` walks what isn't there yet, AT_ONCE (5) runs
// at a time; `judge` says for each zone whether it is worse. A run is kept under the sum of its walker, its files and its
// dice, so one that was made from other files can't be taken by mistake, and a release's runs count again for the next one.
//
// Each zone is walked three times 600 times, among its real neighbours. With SEED every try has numbers of its own, so
// try 17 of the old file and try 17 of the new one start alike and go alike until the ground differs. Only tries that go
// wrong in one file and not in the other say anything. If the change does nothing, each of those is a coin's toss.
//
//   put back out of a hole, fell out of the world, stuck
//       RED when tosses this uneven, or more, come less than once in 100 times. LOOK when less than once in 20 times,
//       and always when more people are stuck than before: then the places are printed
//   F frees nobody, trapped for good, through something, starts in a closed place
//       RED when there is one more than before. These don't happen by chance alone
//
// When a zone is red and both the walker and the files are new, walk once more with the new walker on the old files: that
// says which of the two it is.
//
// <runs>/known.txt excuses by name, one to a line: <zone> <what> <at most> <first 12 of the sum> <why, and who said so>.
// The sum is the one that `judge` prints for the zone, so an excuse holds for these very files and dice alone.
//
// Ends with 0 when no zone is worse, with 3 when there is something to look at, and with 1 when a zone is red or not walked.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const DICE = [1, 2, 3], WALKS = 600;
const BESIDE = ['wshard', 'winds', 'water', 'carries', 'loose', 'shade'];
/** What can happen by chance, each with the number of its try, and how the walker's own sum of it reads. */
const CHANCE: Record<string, [line: RegExp, sum: RegExp]> = {
  hole: [/^ {4}freed (\d+) at ()/gm, /put back out of a hole (\d+)/],
  fell: [/^ {4}try (\d+): fell (\d+) times/gm, /fell out of the world (\d+)/],
  stuck: [/^ {4}try (\d+): STUCK ()/gm, /^ {2}STUCK (\d+) of/m],
};
const NEVER: Record<string, RegExp> = {
  'F frees nobody': /F frees nobody at (\d+)/, 'for good': /of them for good (\d+)/, through: /through something (\d+) times/,
  closed: /counted, and in (\d+) of/,
};

export type Run = { tries: Record<string, Set<number>>; sums: Record<string, number>; places: Map<number, string> };

/** Reads what the walker printed. Throws when the lines don't add up to its sums: then its words have changed. */
export function read(text: string): Run {
  if (!new RegExp(`^ {2}${WALKS} walks of 15 s`, 'm').test(text)) throw new Error(`not ${WALKS} walks of 15 s`);
  const run: Run = { tries: {}, sums: {}, places: new Map() };
  for (const [what, [line, sum]] of Object.entries(CHANCE)) {
    const said = sum.exec(text), all = [...text.matchAll(line)];
    if (!said) throw new Error(`no sum for "${what}"`);
    const count = all.reduce((n, m) => n + Number(m[2] || 1), 0);
    if (count !== Number(said[1])) throw new Error(`"${what}": ${count} in the lines, ${said[1]} in the sum`);
    run.tries[what] = new Set(all.map((m) => Number(m[1])));
    run.sums[what] = Number(said[1]);
  }
  for (const [what, sum] of Object.entries(NEVER)) {
    const said = sum.exec(text);
    if (!said && what !== 'closed') throw new Error(`no sum for "${what}"`); // it only speaks of closed starts when there are some
    run.sums[what] = Number(said?.[1] ?? 0);
  }
  for (const m of text.matchAll(/^ {4}try (\d+): STUCK (.*)$/gm)) if (!run.places.has(Number(m[1]))) run.places.set(Number(m[1]), m[2]);
  return run;
}

/** How often `n` tosses of a coin give heads `heads` times or more. */
export function chance(heads: number, n: number): number {
  let term = 0.5 ** n, sum = 0; // n stays far below the 1,074 where this would be 0
  for (let k = 0; k <= n; k++) { if (k >= heads) sum += term; term *= (n - k) / (k + 1); }
  return Math.min(1, sum);
}

export type Verdict = { red: string[]; look: string[]; counts: Record<string, [old: number, now: number]> };

/** One zone: the runs of both releases, with the same dice in the same places. */
export function judge(old: Run[], now: Run[]): Verdict {
  const v: Verdict = { red: [], look: [], counts: {} };
  const total = (runs: Run[], what: string): number => runs.reduce((n, r) => n + r.sums[what], 0);
  for (const what of [...Object.keys(CHANCE), ...Object.keys(NEVER)]) v.counts[what] = [total(old, what), total(now, what)];
  for (const what of Object.keys(CHANCE)) {
    let better = 0, worse = 0;
    const places: string[] = [];
    old.forEach((o, i) => {
      const a = o.tries[what], b = now[i].tries[what];
      for (const t of a) if (!b.has(t)) better++;
      for (const t of b) if (!a.has(t)) { worse++; if (what === 'stuck') places.push(`dice ${DICE[i]}, try ${t}: ${now[i].places.get(t)}`); }
    });
    const p = chance(worse, worse + better), said = `${what}: ${worse} tries only in the new one, ${better} only in the old one, by chance ${(p * 100).toFixed(1)} times in 100`;
    if (p < 0.01) v.red.push(said);
    else if (p < 0.05 || (what === 'stuck' && worse > better)) v.look.push(said);
    else continue;
    v.look.push(...places);
  }
  for (const what of Object.keys(NEVER)) if (v.counts[what][1] > v.counts[what][0]) v.red.push(`${what}: ${v.counts[what][1]}, before ${v.counts[what][0]}`);
  return v;
}

const sums = new Map<string, string>();
const summed = (path: string): string => {
  if (!sums.has(path)) sums.set(path, existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : 'none');
  return sums.get(path)!;
};

/** The nine zones round the cell of `zone` that has the most kinds beside it, row by row, itself in the middle. */
export function around(world: { half: number; shards: string[]; cells: { shard: number }[] }, zone: string): string[] {
  const n = 2 * world.half + 1, at = (x: number, z: number): string => world.shards[world.cells[(z + world.half) * n + x + world.half].shard].replace(/\.wshard$/, '');
  const most = world.half - 1, cells: [number, number][] = [];
  for (let x = -most; x <= most; x++) for (let z = -most; z <= most; z++) if (at(x, z) === zone) cells.push([x, z]);
  if (!cells.length) throw new Error(`${zone} isn't in the world`);
  const beside = ([x, z]: [number, number]): string[] => [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((i) => at(x + i, z + j)));
  const nearest = cells.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2).slice(0, 6).map(beside);
  return nearest.reduce((best, c) => (new Set(c).size > new Set(best).size ? c : best));
}

type Job = { walker: string; data: string; zone: string; beside: string[]; seed: number; file: string };
function jobs(runs: string, walker: string, data: string, zone: string): Job[] {
  const beside = around(JSON.parse(readFileSync(join(data, 'world.json'), 'utf8')), zone);
  const made = [summed(walker), ...beside.flatMap((z) => BESIDE.map((e) => summed(join(data, `${z}.${e}`))))];
  return DICE.map((seed) => ({ walker, data, zone, beside, seed, file: join(runs, `${zone}-${createHash('sha256').update([...made, seed, WALKS].join()).digest('hex')}.txt`) }));
}

async function walk(job: Job): Promise<void> {
  const child = spawn(job.walker, [join(job.data, `${job.zone}.wshard`), String(WALKS)], { env: { ...process.env, SEED: String(job.seed), BESIDE: job.beside.map((z) => join(job.data, `${z}.wshard`)).join() }, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '', wrong = '';
  child.stdout.on('data', (d) => { said += d; });
  child.stderr.on('data', (d) => { wrong += d; });
  const code = await new Promise((done, fail) => { child.on('close', done); child.on('error', fail); });
  if (code !== 0) throw new Error(`${job.zone}, dice ${job.seed}: the walker ended with ${code}\n${wrong.slice(-400)}`);
  read(said);
  writeFileSync(`${job.file}.part`, said.replaceAll(`${job.data}/`, '')); // no paths of this computer
  renameSync(`${job.file}.part`, job.file);
}

async function main(): Promise<number> {
  const [what, runs, oldWalker, oldData, newWalker, newData, ...only] = process.argv.slice(2);
  if (!newData || !['walk', 'judge'].includes(what)) { console.error(readFileSync(import.meta.filename, 'utf8').split('\nimport')[0]); return 2; }
  const zones: string[] = only.length ? only : JSON.parse(readFileSync(join(newData, 'world.json'), 'utf8')).shards.map((s: string) => s.replace(/\.wshard$/, ''));
  const pairs = zones.map((zone) => ({ zone, old: jobs(runs, oldWalker, oldData, zone), now: jobs(runs, newWalker, newData, zone) }));
  if (what === 'walk') {
    mkdirSync(runs, { recursive: true });
    const all = new Map(pairs.flatMap((p) => [...p.old, ...p.now]).filter((j) => !existsSync(j.file)).map((j) => [j.file, j]));
    const todo = [...all.values()];
    console.log(`${todo.length} runs to walk`);
    await Promise.all(Array.from({ length: Number(process.env.AT_ONCE ?? 5) }, async () => { for (let j; (j = todo.shift());) { await walk(j); console.log(`${j.zone}, dice ${j.seed}`); } }));
  }
  const known = existsSync(join(runs, 'known.txt')) ? readFileSync(join(runs, 'known.txt'), 'utf8').split('\n').filter(Boolean) : [];
  let red = 0, look = 0;
  for (const { zone, old, now } of pairs) {
    const sum = now[0].file.slice(-68, -56), missing = [...old, ...now].filter((j) => !existsSync(j.file)).length;
    if (missing) { console.log(`${zone}: NOT WALKED, ${missing} runs are missing`); red++; continue; }
    const v = judge(old.map((j) => read(readFileSync(j.file, 'utf8'))), now.map((j) => read(readFileSync(j.file, 'utf8'))));
    const excused = (line: string): boolean => {
      const by = known.map((k) => /^(\S+) (.+?) (\d+) ([0-9a-f]{12}) (.+)$/.exec(k)).find((k) => k && k[1] === zone && k[4] === sum && line.startsWith(`${k[2]}:`) && v.counts[k[2]]?.[1] <= Number(k[3]));
      if (by) console.log(`${zone}: EXCUSED, ${line} (${by[5]})`);
      return !!by;
    };
    v.red = v.red.filter((l) => !excused(l)); v.look = v.look.filter((l) => !excused(l));
    red += v.red.length ? 1 : 0; look += v.look.length ? 1 : 0;
    const counts = Object.entries(v.counts).map(([k, [a, b]]) => `${k} ${a}/${b}`).join(', ');
    console.log(`${zone}: ${v.red.length ? 'RED' : v.look.length ? 'LOOK' : old[0].file === now[0].file ? 'the same walker and files' : 'not worse'} [${sum}] before/now: ${counts}`);
    for (const l of [...v.red, ...v.look]) console.log(`    ${l}`);
  }
  console.log(red ? `RED: ${red} of ${pairs.length} zones` : look ? `LOOK: ${look} of ${pairs.length} zones` : `${DICE.length * WALKS} walks in each of ${pairs.length} zones, none worse than before`);
  return red ? 1 : look ? 3 : 0;
}
if (import.meta.main) process.exitCode = await main();
