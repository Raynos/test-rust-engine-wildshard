// Whoever measures FPS, ms, MB or detail begins and ends with this. If one of these ten lines isn't met, no number is printed, but which line it is.
//
//    1 page     as a player has it: every script and every switch of ours in it is named
//    2 lists    no listing of memory while anything moves, loads or jumps
//    3 stands   the drawn size stood still for 7 s at the same place before the first number
//    4 build    the right build and the right world, by name and checksum
//    5 way      in as a player gets in, from the title or by the map, or it says "hard jump"
//    6 all      what was skipped or didn't run is red
//    7 orders   old against new in both orders, and how many pairs
//    8 quiet    quiet or not, and the load
//    9 clock    whether the ms are measured or reckoned at a clock
//   10 raw      raw files never have the same name twice
//
// And four for single numbers:
//
//   11 totals   the card's total is no more than its parts together, nor than the time from picture to picture. A pass that a switch leaves out keeps the time
//               stamps of the last picture that had it: "no glow" once took 2,270 ms
//   12 peaks    a highest moment never stands still. It is read from outside, without any listing in the whole visit, ten times a second at least, and is "at least"
//   13 ram      read from outside, with no script of ours in the page and no listing in the whole visit: our own bench took 80 to 116 MB. What two pages differ by may
//               be read with it, if both had the same, and says so
//   14 walks    while walking, detail stands beside every FPS: the lowest, the middle one, and the seconds under 1.00. Old against new takes three walks a side at least:
//               one page on one walk gave .950 and .873, because its store was 2 % fuller at the start
//
// Paper, which counts with the engine's code and has no page, says in its first line which commit it counted on:
//   paper: counted on <40 letters>, release <40 letters>, streamer same
// If its streamer isn't the release's, that line ends with `streamer differs, trial`, and "trial" stands in every line with a number: `rules.ts paper <result>` looks.
//
// In a tool of TypeScript: `const m = begin({...})` before it stands in line, `m.atTheCard()`, then `m.turn(side)`, `m.placed(true)`, `m.drawn(size)`, `m.first(place)`,
// `m.ran(part)`, and `m.say(line)` for whatever has a number in it. `m.end()` last, when all is put away: it may end the tool. price.ts shows it.
// In any other: it writes a `Run` down as JSON, its numbers in `said`, and `node tools/still/rules.ts check <run.json>` prints them or says which line is broken: exit 4.
// The checksums of a page and a world: `node tools/still/rules.ts sums <page> <world's files>`.
// What a tool can't know, it asks whoever starts it for: `asked()` reads that from MEASURE. A name counts for all sides, or for one, `build.new`:
//   MEASURE='build=60.9:1a2b3c4d; world=60.9:5e6f7a8b; quiet=no; order=old,new,new,old'      order: only for a series of several visits
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { basename, dirname, join } from 'node:path';

/** So often a second whoever wants a highest moment looks. */
const LOOKS = 10;
/** So many walks over the same ground each side takes. */
const WALKS = 3;
/** So long a place and its drawn size stand still before the first number, and the drawn size is looked at so often at least. */
const STANDS_MS = 7000, LOOKS_MS = 2500, SAME = 0.005;
/** The minutes of an hour in which this computer only measures. */
const WINDOW = [50, 60] as const;
export const WAYS = ['title', 'map', 'hard jump'] as const;

type Named = { name: string; sum: string };
/** What a tool says before it begins. Whatever it doesn't know it has to ask for, and may not guess. */
export interface Said {
  tool: string;
  /** What was asked for, by name and checksum, and what lies there: `sumOf`. One for each page or world that is measured. */
  builds: { side: string; page: Named; world: Named; is: { page: string; world: string } }[];
  /** Every script of ours in the page. An empty list says that there is none. */
  scripts: string[];
  /** What is set otherwise than for a player, such as `?menu=0&ms=0, testMode size 1`. Empty: nothing. */
  switches: string;
  /** The window's size in dots, such as `1266x584`: a wrong one shows another part of the world, and asks for other pages. */
  window: string;
  way: (typeof WAYS)[number];
  /** Every part that has to run, such as the places. */
  parts: string[];
  /** The sides of the whole series as they take their turns, also over several visits. One side alone: only that. */
  order: string[];
  quiet: boolean;
  /** Begins with `measured`, `reckoned at 1,490 MHz`, or `no ms` for whoever measures none. */
  clock: string;
  /** Where the raw numbers go. Nothing may lie there yet. */
  raw: string;
  /** Only for whoever measures nothing but memory with nothing of ours in the page, and so can't read the drawn size. Part of the card's memory hangs on it, so the
   *  visit right before or after, at the same place with the same canvas, lends its own. `stepMB`: what one step of size is worth there, null if nobody knows. */
  unread?: { beside: string; size: number; canvas: string; stepMB: number | null };
}
type Span = [from: number, to: number];
/** All that is known of a run at its end. Times in ms, by one clock. */
export interface Run extends Said {
  rawWasThere: boolean;
  put: string[]; jumped: boolean; ran: string[]; flown: string[];
  /** Turns that make up for one that was spoilt. They belong to no pair. */
  again: string[];
  /** Why it broke off. */
  broke: string;
  lists: Span[]; moves: Span[];
  placed: number[]; sizes: [at: number, size: number][]; firsts: { at: number; what: string }[];
  began: number; ended: number; load: [begin: number, end: number];
  said: string[];
  /** ms at one clock. `beat`: from picture to picture. `parts` may overlap, and one that is missing is left out. */
  totals?: { what: string; total: number; parts: number[]; beat: number }[];
  /** `outside`: nothing of ours in the page reads it. `looks`: how many, over so many `seconds`. `gapMs`: the longest between two. `tried`, after a jump: whether the
   *  engine was just trying its second pass, which keeps some 360 MB meanwhile. Left out: nobody knows. */
  peaks?: { what: string; mb: number; outside: boolean; looks: number; seconds: number; gapMs: number; tried?: boolean }[];
  /** One for each walk, so each of several over the same ground. `what`: the ground. */
  walks?: { what: string; side: string; detail_lowest: number; detail_middle: number; seconds_under_full: number; fps?: number }[];
  /** The computer's own memory. `differs`: not what a page takes but what two take more or less, both read with the same bench. */
  ram?: { what: string; mb: number; outside: boolean; differs?: boolean }[];
}

/** Which of the ten lines a run breaks, each with its number and why. `atStart`: only what can be known by then. */
export function broken(run: Run, atStart = false): string[] {
  const out: string[] = [], no = (n: number, name: string, why: string) => out.push(`${n} ${name}: ${why}`);
  const list = (v: unknown): v is unknown[] => Array.isArray(v);
  if (!list(run.scripts)) no(1, 'page', 'nobody says which scripts of ours are in the page, or that there is none');
  else for (const s of new Set(run.put.filter((s) => !run.scripts.includes(s)))) no(1, 'page', `"${s}" is in the page and wasn't named`);
  if (typeof run.switches !== 'string') no(1, 'page', 'nobody says what is set otherwise than for a player');
  if (!/^\d*[02468]x\d*[02468]$/.test(run.window ?? '')) no(1, 'page', `the window's size is missing, or isn't two even numbers: ${run.window}`);
  if (!list(run.builds) || !run.builds.length) no(4, 'build', 'nobody says which build and which world');
  else for (const [b, side] of alike(run.builds)) for (const what of ['page', 'world'] as const) {
    const { name, sum } = b[what] ?? {};
    if (!name || !/^[0-9a-f]{8,}$/.test(sum ?? '')) no(4, 'build', `the ${what} of ${side} has no name or no checksum`);
    else if (!b.is?.[what]?.startsWith(sum)) no(4, 'build', `the ${what} of ${side} isn't ${name}: ${b.is?.[what]?.slice(0, 8)} lies there, and ${sum} was asked for`);
  }
  if (!WAYS.includes(run.way)) no(5, 'way', `nobody says how one got in: ${WAYS.join(', ')}`);
  else if (run.jumped && run.way !== 'hard jump') no(5, 'way', `it says "${run.way}", and it was a hard jump`);
  if (run.unread) {
    const { beside, size, canvas, stepMB } = run.unread, about = /\b(ms|fps|milliseconds?|frames? a second|frames? per second)\b/i;
    if (!/^no ms\b/.test(run.clock ?? '') || run.said?.some((l) => about.test(l))) no(3, 'stands', 'only who measures nothing but memory may leave the drawn size unread, and there are ms or FPS');
    if (!beside || !(size > 0) || !/^\d+x\d+$/.test(canvas ?? '')) no(3, 'stands', 'the drawn size is unread, and the visit beside it isn\'t named with its drawn size and its canvas');
    if (stepMB === undefined || stepMB !== null && !(stepMB >= 0)) no(3, 'stands', 'the drawn size is unread, and nobody says what a step of it is worth in MB, or null for not known');
  }
  if (!list(run.parts) || !run.parts.length) no(6, 'all', 'nobody says what has to run');
  const sides = [...new Set(run.order ?? [])];
  if (!sides.length) no(7, 'orders', 'nobody says in which order the sides take their turns');
  else if (sides.length > 1) {
    const { pairs, both } = pairsOf(run.order);
    if (!pairs || !both) no(7, 'orders', `${run.order.join(', ')}: only one order`);
  }
  if (list(run.builds) && sides.some((s) => !run.builds.some((b) => b.side === s))) no(4, 'build', 'a side has no build');
  if (typeof run.quiet !== 'boolean') no(8, 'quiet', 'nobody says whether it is quiet');
  else if (!atStart && run.quiet && !(inWindow(run.began) && inWindow(run.ended - 1) && run.ended - run.began <= (WINDOW[1] - WINDOW[0]) * 60_000))
    no(8, 'quiet', `it says quiet, and it wasn't all between :${WINDOW[0]} and :00`);
  if (!run.load?.slice(0, atStart ? 1 : 2).every((l) => Number.isFinite(l) && l >= 0)) no(8, 'quiet', 'the load is missing');
  if (!/^(measured|no ms)\b/.test(run.clock ?? '') && !/^reckoned at [\d,]+ MHz\b/.test(run.clock ?? '')) no(9, 'clock', 'nobody says "measured", "reckoned at 1,490 MHz" or "no ms"');
  if (!run.raw) no(10, 'raw', 'nobody says where the raw numbers go');
  else if (run.rawWasThere) no(10, 'raw', `${basename(run.raw)} is there already`);
  if (atStart) return out;
  if (run.broke) no(6, 'all', `it broke off: ${run.broke}`);

  for (const [from, to] of run.lists) if (run.moves.some(([a, b]) => from < b && a < to)) { no(2, 'lists', 'memory was listed while something moved'); break; }
  if (!run.firsts.length && (run.said.length || run.ram?.length || run.walks?.length || !run.peaks?.length)) no(3, 'stands', 'nobody says when the first number was taken');
  for (const { at, what } of run.firsts) {
    const from = at - STANDS_MS, seen = run.sizes.filter(([t]) => t >= from && t <= at), sizes = seen.map(([, s]) => s), times = [from, ...seen.map(([t]) => t), at];
    const placed = Math.max(-Infinity, ...run.placed.filter((t) => t <= at));
    if (placed === -Infinity) no(3, 'stands', `${what}: nobody says since when it stands there`);
    else if (placed > from) no(3, 'stands', `${what}: stood for ${((at - placed) / 1000).toFixed(1)} s before the first number, and it has to be ${STANDS_MS / 1000}`);
    else if (run.unread) continue;
    else if (times.some((t, i) => i > 0 && t - times[i - 1]! > LOOKS_MS)) no(3, 'stands', `${what}: the drawn size wasn't looked at for a while before the first number`);
    else if (!sizes.every(Number.isFinite) || Math.max(...sizes) - Math.min(...sizes) > SAME) no(3, 'stands', `${what}: the drawn size went from ${Math.min(...sizes)} to ${Math.max(...sizes)} just before the first number`);
  }
  const missing = (run.parts ?? []).filter((p) => !run.ran.includes(p));
  if (missing.length) no(6, 'all', `not run: ${missing.join(', ')}`);
  for (const { what, total, parts, beat } of run.totals ?? []) {
    const known = parts.filter(Number.isFinite), sum = known.reduce((a, b) => a + b, 0), over = (than: number) => !(total <= than + Math.max(1, than / 10));
    if (!known.length || over(sum)) no(11, 'totals', `${what}: ${total.toFixed(2)} ms in all, and its parts are ${sum.toFixed(2)} together`);
    else if (over(beat)) no(11, 'totals', `${what}: ${total.toFixed(2)} ms in all, and from picture to picture it was ${beat.toFixed(2)}`);
  }
  for (const { what, mb, outside, looks, seconds, gapMs } of run.peaks ?? []) {
    if (!(mb > 0) || outside !== true) no(12, 'peaks', `${what}: a peak has to be read from outside the page`);
    if (run.lists.length) no(12, 'peaks', `${what}: memory was listed during the visit`);
    if (!(looks / seconds >= LOOKS)) no(12, 'peaks', `${what}: ${(looks / seconds).toFixed(1)} looks a second, and it takes ${LOOKS}`);
    if (!(gapMs >= 0)) no(12, 'peaks', `${what}: nobody says how long the longest gap between two looks was`);
  }
  for (const { what, mb, outside, differs } of run.ram ?? []) {
    if (!Number.isFinite(mb) || !differs && !(mb > 0)) no(13, 'ram', `${what}: there is no number`);
    if (differs) { if (sides.length < 2) no(13, 'ram', `${what}: a difference takes two pages`); continue; }
    if (outside !== true) no(13, 'ram', `${what}: it has to be read from outside the page`);
    const ours = [...new Set([...(list(run.scripts) ? run.scripts : []), ...run.put])];
    if (ours.length) no(13, 'ram', `${what}: scripts of ours were in the page, and take some themselves: ${ours.join(', ')}`);
    if (run.lists.length) no(13, 'ram', `${what}: memory was listed during the visit`);
  }
  const walks = run.walks ?? [];
  for (const w of walks) {
    if (![w.detail_lowest, w.detail_middle].every((d) => d > 0 && d <= 1) || !(w.seconds_under_full >= 0)) no(14, 'walks', `${w.what}, "${w.side}": the lowest detail, the middle one or the seconds under 1.00 are missing`);
    else if (w.detail_lowest > w.detail_middle) no(14, 'walks', `${w.what}, "${w.side}": the lowest detail is above the middle one`);
    if (!sides.includes(w.side)) no(14, 'walks', `${w.what}: "${w.side}" is no side of this series`);
  }
  if (sides.length > 1) for (const what of new Set(walks.map((w) => w.what))) for (const side of sides) {
    // One visit of several has only its own walks. Then the whole series has to have enough turns.
    const n = run.flown.length < run.order.length ? run.order.filter((s) => s === side).length : walks.filter((w) => w.what === what && w.side === side).length;
    if (n < WALKS) no(14, 'walks', `${what}, "${side}": ${n} walks, and it takes ${WALKS} a side`);
  }
  const flat = (l: string[]) => `\n${l.join('\n')}\n`;
  if (sides.length && !(run.flown.length && flat(run.order).includes(flat(run.flown)))) no(7, 'orders', `flown was ${run.flown.join(', ') || 'nothing'}, and said was ${run.order.join(', ')}`);
  return out;
}

/** The builds, each once, with all the sides that it is: the variants of one page are fourteen. */
function alike(builds: Said['builds']): [Said['builds'][number], string][] {
  const all = new Map<string, [Said['builds'][number], string[]]>();
  for (const b of builds) { const key = JSON.stringify({ ...b, side: '' }), had = all.get(key); if (had) had[1].push(b.side); else all.set(key, [b, [b.side]]); }
  return [...all.values()].map(([b, sides]) => [b, `"${sides[0]}"${sides.length > 1 ? ` and ${sides.length - 1} more` : ''}`]);
}
const inWindow = (at: number) => { const m = new Date(at).getMinutes(); return m >= WINDOW[0] && m < WINDOW[1]; };
/** Turns in which each side comes once are a pair, as in old new, new old, or a round if there are more sides. `both`: each side came before each other one, and after it. */
export function pairsOf(order: string[]): { pairs: number; both: boolean } {
  const sides = [...new Set(order)], rounds: string[][] = [];
  if (sides.length > 1) for (let i = 0; i + sides.length <= order.length; i += sides.length) { const r = order.slice(i, i + sides.length); if (new Set(r).size === sides.length) rounds.push(r); }
  return { pairs: rounds.length, both: sides.length > 1 && sides.every((a) => sides.every((b) => a === b || rounds.some((r) => r.indexOf(a) < r.indexOf(b)))) };
}

/** What stands above every result. */
export function head(run: Run): string[] {
  const { pairs } = pairsOf(run.order), u = run.unread, time = (at: number) => new Date(at).toTimeString().slice(0, 8);
  return [
    `${run.tool}, ${time(run.began)} to ${time(run.ended)}, ${run.quiet ? 'QUIET' : 'NOT quiet'}, load ${run.load.map((l) => l.toFixed(1)).join(' to ')}, window ${run.window.replace('x', ' x ')}`,
    ...alike(run.builds).map(([b, side]) => `${side}: page ${b.page.name} ${b.is.page.slice(0, 8)}, world ${b.world.name} ${b.is.world.slice(0, 8)}`),
    `in by: ${run.way}. Scripts of ours in the page: ${run.scripts.join(', ') || 'none'}. Set otherwise than for a player: ${run.switches || 'nothing'}`,
    `${pairs ? `${pairs} pairs: ${run.order.join(', ')}` : 'one side alone'}${run.flown.length < run.order.length ? `; this visit: ${run.flown.join(', ')}` : ''}${run.again.length ? `; made up for: ${run.again.join(', ')}` : ''}. ms: ${run.clock}. Raw: ${run.raw}`,
    ...(u ? [`Drawn size not read, memory only. ${u.beside}, beside it at the same place with the same canvas (${u.canvas.replace('x', ' x ')}), drew at ${u.size}. ${u.stepMB === null
      ? 'What a step of size is worth in MB isn\'t known here, so no difference between the two is a finding yet.' : `A step of size is worth ${u.stepMB} MB: a smaller difference between the two is no finding.`}`] : []),
  ];
}

/** The peaks as they may be told. One that lies between two looks is missed. */
export const peaksOf = (run: Run) => (run.peaks ?? []).map((p) => `${p.what}: at least ${p.mb} MB (read from outside, ${(p.looks / p.seconds).toFixed(0)} looks a second, the longest gap ${p.gapMs} ms, in by: ${run.way}${
  p.tried !== undefined ? `; ${p.tried ? 'a' : 'no'} try of the second pass stood then` : run.jumped ? '; whether a try of the second pass stood then isn\'t known' : ''})`);
export const ramOf = (run: Run) => (run.ram ?? []).map((r) => r.differs
  ? `${r.what}: ${r.mb > 0 ? '+' : ''}${r.mb} MB of RAM between two pages, ${run.scripts.length + run.put.length + run.lists.length ? 'both read with the same bench of ours, which takes some itself' : 'both read from outside'}`
  : `${r.what}: ${r.mb} MB of RAM (read from outside, nothing of ours in the page)`);

export const walksOf = (run: Run) => (run.walks ?? []).map((w) => `${w.what}, ${w.side}: ${w.fps === undefined ? '' : `${w.fps} FPS at `}detail ${w.detail_lowest} at the lowest, ${w.detail_middle} in the middle, ${w.seconds_under_full} s under 1.00`);

/** What is wrong with the text of a paper result, by its first line. */
export function paperSays(text: string): string[] {
  const [first = '', ...lines] = text.split('\n'), m = /^paper: counted on ([0-9a-f]{40}), release ([0-9a-f]{40}), streamer (same|differs, trial)$/.exec(first.trimEnd());
  if (!m) return ['4 build: the first line has to be "paper: counted on <40 letters>, release <40 letters>, streamer same", or "differs, trial" at its end'];
  if (m[3] === 'same') return [];
  const bare = lines.filter((l) => /\d/.test(l) && !/\btrial\b/i.test(l));
  return bare.length ? [`4 build: it counted on a trial, and ${bare.length} lines with a number don't say so, the first: ${bare[0]!.trim().slice(0, 100)}`] : [];
}

/** The checksum of a page or of a world's files: of every name and size, and of how each file begins and ends. Two copies of one city differ in it. */
export function sumOf(folder: string): string {
  const hash = createHash('sha256'), PIECE = 65_536;
  const walk = (at: string) => {
    for (const f of readdirSync(join(folder, at)).sort()) {
      const name = join(at, f), full = join(folder, name), is = statSync(full), { size } = is;
      if (is.isDirectory()) { walk(name); continue; }
      const file = openSync(full, 'r'), piece = Buffer.alloc(PIECE);
      hash.update(`${name} ${size}\n`);
      hash.update(piece.subarray(0, readSync(file, piece, 0, PIECE, 0)));
      if (size > PIECE) hash.update(piece.subarray(0, readSync(file, piece, 0, PIECE, size - PIECE)));
      closeSync(file);
    }
  };
  walk('');
  return hash.digest('hex');
}

/** What whoever starts the tool has said in MEASURE. What is missing stays missing, and the check says so. `build` and `world` go by side: `build.new=61:1a2b3c4d`. */
export function asked(text = process.env.MEASURE ?? ''): { named(side: string, what: 'build' | 'world'): Named; quiet: boolean; way: Said['way']; order: string[]; raw: string } {
  const all = new Map(text.split(';').map((w) => w.trim()).filter(Boolean).map((w) => [w.slice(0, w.indexOf('=')), w.slice(w.indexOf('=') + 1)] as const));
  const yes = all.get('quiet');
  return {
    named: (side, what) => { const [name = '', sum = ''] = (all.get(`${what}.${side}`) ?? all.get(what) ?? '').split(':'); return { name, sum }; },
    quiet: (yes === 'yes' ? true : yes === 'no' ? false : undefined) as boolean, way: all.get('way') as Said['way'], order: (all.get('order') ?? '').split(',').map((s) => s.trim()).filter(Boolean), raw: all.get('raw') ?? '',
  };
}

/** The page and the world of a side as `Said` wants them: what MEASURE asked for, and what lies there. */
export const built = (side: string, page: string, world: string, a = asked()): Said['builds'][number] => ({ side, page: a.named(side, 'build'), world: a.named(side, 'world'), is: { page: sumOf(page), world: sumOf(world) } });

/** A folder of this run alone, by date and time, so that nothing is ever written over. */
export function fresh(out: string, name = ''): string {
  const d = new Date(), two = (n: number) => String(n).padStart(2, '0'), at = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
  mkdirSync(out, { recursive: true });
  for (let n = 1; ; n++) { const folder = join(out, `${name}${at}${n > 1 ? `-${n}` : ''}`); try { mkdirSync(folder); return folder; } catch (e) { if ((e as { code?: string }).code !== 'EEXIST') throw e; } }
}

/** Ends the tool, here and at the end, if a line isn't met. */
const refuse = (bad: string[]): never => { console.log(`NO NUMBER: ${bad.length === 1 ? 'a line of how we measure is' : `${bad.length} lines of how we measure are`} not met.\n  ${bad.join('\n  ')}`); process.exit(4); };

/** Begins to measure. If a line is broken already, the tool ends here, before it takes the card. */
export function begin(said: Said) {
  const run: Run = {
    ...said, rawWasThere: !!said.raw && existsSync(said.raw), put: [], jumped: false, ran: [], flown: [], again: [], broke: '', lists: [], moves: [], placed: [], sizes: [], firsts: [],
    began: Date.now(), ended: 0, load: [loadavg()[0]!, NaN], said: [],
  };
  const bad = broken(run, true);
  if (bad.length) refuse(bad);
  mkdirSync(dirname(run.raw), { recursive: true });
  writeFileSync(run.raw, '', { flag: 'wx' });               // so that nobody else takes the name meanwhile
  const during = async <T>(into: Span[], work: () => Promise<T>): Promise<T> => { const span: Span = [Date.now(), Infinity]; into.push(span); try { return await work(); } finally { span[1] = Date.now(); } };
  return {
    run,
    /** A script of ours went into the page. */
    put(script: string) { run.put.push(script); },
    /** The camera was set down somewhere, or the size was changed: from here on it has to stand. `jumped`: not as a player does it. */
    placed(jumped = false) { run.placed.push(Date.now()); run.jumped ||= jumped; },
    drawn(size: number) { run.sizes.push([Date.now(), size]); },
    /** Looks at the drawn size until it has stood for 7 s, or for `most` ms. Whether it did, `end` says. */
    async stand(size: () => Promise<number>, most = 60_000): Promise<void> {
      const from = Date.now(); let since = Math.max(from, ...run.placed), last = NaN, low = Infinity, high = -Infinity;
      while (Date.now() - from < most) {
        last = await size(); this.drawn(last);
        [low, high] = [Math.min(low, last), Math.max(high, last)];
        if (high - low > SAME) [low, high, since] = [last, last, Date.now()];
        if (Date.now() - since >= STANDS_MS + 200) return;
        await new Promise((r) => setTimeout(r, 300));
      }
    },
    /** Now comes the first number of this place. */
    first(what: string) { run.firsts.push({ at: Date.now(), what }); },
    lists<T>(work: () => Promise<T>) { return during(run.lists, work); },
    moves<T>(work: () => Promise<T>) { return during(run.moves, work); },
    ran(part: string) { run.ran.push(part); },
    /** It has its turn at the card: from here on the time and the load count. */
    atTheCard() { [run.began, run.load[0]] = [Date.now(), loadavg()[0]!]; },
    /** A side has its turn. `again`: it makes up for a spoilt one. */
    turn(side: string, again = false) { (again ? run.again : run.flown).push(side); },
    /** It broke off, and `end` will say so. */
    broke(why: unknown) { run.broke ||= String(why).slice(0, 300); },
    /** The card's time for a picture, and what it is made of. */
    total(what: string, total: number, parts: number[], beat: number) { (run.totals ??= []).push({ what, total, parts, beat }); },
    /** A number, or a line with one. Nobody sees it before the end. */
    say(line: string) { run.said.push(line); },
    /** Prints all, or which line is broken: then nothing else, and the tool ends with 4. The raw numbers are kept in both cases. */
    end(raw?: unknown) {
      [run.ended, run.load[1]] = [Date.now(), loadavg()[0]!];
      const wrong = broken(run);
      writeFileSync(run.raw, JSON.stringify({ broken: wrong, run, raw }));
      if (wrong.length) refuse(wrong);
      console.log([...head(run), ...peaksOf(run), ...ramOf(run), ...walksOf(run), ...run.said].join('\n'));
    },
  };
}

export type Measured = ReturnType<typeof begin>;

if (import.meta.main) {
  const [what, one, two] = process.argv.slice(2);
  if (what === 'sums' && one && two) console.log(`page ${sumOf(one).slice(0, 8)}  world ${sumOf(two).slice(0, 8)}`);
  else if (what === 'check' && one) {
    const run = JSON.parse(readFileSync(one, 'utf8'), (_, v) => v) as Partial<Run>;
    // Whoever writes it by hand leaves out what didn't happen. What has to be said stays missing.
    const whole = { put: [], jumped: false, ran: [], flown: [], again: [], broke: '', lists: [], moves: [], placed: [], sizes: [], firsts: [], rawWasThere: false, said: [], ...run } as Run;
    const wrong = broken(whole);
    if (wrong.length) refuse(wrong);
    console.log([...head(whole), ...peaksOf(whole), ...ramOf(whole), ...walksOf(whole), ...whole.said].join('\n'));
  } else if (what === 'paper' && one) {
    const text = readFileSync(one, 'utf8'), wrong = paperSays(text);
    if (wrong.length) refuse(wrong);
    console.log(text.trimEnd());
  } else { console.log('Usage: rules.ts sums <page> <world\'s files> | rules.ts check <run.json> | rules.ts paper <result.txt>'); process.exit(2); }
}
