// Is this release worse than the one that is online, in what players notice: memory, download, speed?
//
//   node tools/pages/worse.ts <folder with what was measured> [--phone=<file>] [--was=<release>] [--jake='<YYYY-MM-DD> <what Jake said>'] [--notes=<the release's notes>]
//
// It only judges. What it reads:
//   weight-<place>.json   by weight.ts, three weighings of each page in turns
//   price-<place>.json    by tools/still/price.ts, three loads of each page in turns
//   download.json         by download.ts, reckoned from the very files that go online
//   --phone=<file>        what a real iPhone measured, if somebody flew: {"old":{"fps":[..],"mb":[..]},"new":{"fps":[..],"mb":[..]}}
//
// Every line that LINES names has to be there: a number that couldn't be measured is a no, not a yes. Only the iPhone may be
// left out as a whole, since it lies on another desk; then that is said. If its file is there, it has to be whole.
//
// ONLY JAKE'S WORD LETS A WORSE RELEASE THROUGH. --jake takes the day and his own sentence, word for word. No helper and no lead fills that
// in from their own judgement, and nobody shortens it or makes it nicer. This program can't know who typed it. So it prints the
// sentence with all that got worse, and with --notes it writes both into the release's notes, which Jake reads.
//
// Ends with 0 if nothing is worse or Jake has said yes, with 1 if something is worse, and with 2 if something is missing.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Where a computer is weighed and timed: `start` and views of zones, tools/world/src/stands.ts. */
export const PLACES = { start: 'where the world begins', 'pine-hollow-wood': "Pine Hollow's wood", 'nine-dragon-v2-market': "Nine Dragon City's market" } as const;
export type Place = keyof typeof PLACES;

/**
 * How much worse may be chance, and how that is known. A change of one of these needs new repeated runs beside it.
 *
 * Memory: 108 weighings of 28 pages from 46 to 53, each page twice, 26 to 28 December 2026. One run strays by 6.5 MB on the card, 18.2 for the
 * page's process and 3.8 for the corners. The middle of three runs strays by 0.67 of that, the difference of two middles by 0.95, and
 * three times this is the margin. In 3 of the 108 the card held 168 MB more, by a shader that was cured in 53: hence the middle and not the mean.
 */
export const MARGIN = {
  card: { more: 20, unit: 'MB', why: '108 weighings, one strays by 6.5' },
  page: { more: 55, unit: 'MB', why: '108 weighings, one strays by 18.2' },
  corners: { more: 12, unit: 'MB', why: '108 weighings, one strays by 3.8' },
  clocks: { more: 0.02, unit: 'M clocks', why: '17 loads in three places, one strays by up to 0.65 %, and three against three of one page lay 0.8 % apart, 28 December' },
  first: { more: 1, unit: 'MB', why: 'reckoned from the files, so nothing strays: only what a whole MB hides' },
  total: { more: 1, unit: 'MB', why: 'reckoned from the files, so nothing strays: only what a whole MB hides' },
  phoneFps: { more: 3, unit: 'FPS', why: 'two flights of one page lay 2.4 apart, 28 December' },
  phoneMb: { more: 40, unit: 'MB', why: 'three flights of 52 lay at 913, 941 and 950' },
} as const;
type Kind = keyof typeof MARGIN;

/** One number of both pages. `old` and `now` are single runs; less is better but for FPS. */
export type Line = { kind: Kind; name: string; old: number[]; now: number[] };
/** What has to be there, with at least so many runs. */
export const LINES: { kind: Kind; name: string; runs: number }[] = [
  ...(Object.keys(PLACES) as Place[]).flatMap((p) => [
    { kind: 'card', name: `graphics memory, ${PLACES[p]}`, runs: 3 }, { kind: 'page', name: `the page's memory, ${PLACES[p]}`, runs: 3 },
    { kind: 'corners', name: `memory for corners, ${PLACES[p]}`, runs: 3 }, { kind: 'clocks', name: `a picture's price, ${PLACES[p]}`, runs: 3 },
  ] as const),
  { kind: 'first', name: 'download of a computer that sees all zones', runs: 1 }, { kind: 'first', name: 'download of an iPhone that sees all zones', runs: 1 }, { kind: 'total', name: 'all files of the release', runs: 1 },
];

export const middle = (a: number[]) => { const v = [...a].sort((x, y) => x - y), h = v.length >> 1; return v.length % 2 ? v[h]! : (v[h - 1]! + v[h]!) / 2; };
export type Verdict = { name: string; state: 'better' | 'same' | 'WORSE' | 'MISSING'; words: string };

export function judge({ kind, name, old, now }: Line, runs = 1): Verdict {
  const { more, unit, why } = MARGIN[kind], good = (a: number[]) => a.filter((n) => Number.isFinite(n) && n > 0);
  if (good(old).length < runs || good(now).length < runs || good(old).length !== old.length || good(now).length !== now.length)
    return { name, state: 'MISSING', words: `${name}: not measured, ${good(old).length} good runs of the page online and ${good(now).length} of the new one, ${runs} of each are needed` };
  const [was, is] = [middle(old), middle(now)], share = kind === 'clocks', may = share ? was * more : more, up = kind === 'phoneFps' ? was - is : is - was;
  const digits = share ? 2 : kind === 'phoneFps' || kind === 'first' || kind === 'total' ? 1 : 0, n = (x: number) => x.toFixed(digits);
  const by = `${is >= was ? '+' : '-'}${n(Math.abs(is - was))}`, words = `${name}: ${n(was)} -> ${n(is)} ${unit} (${by}; ${share ? `${more * 100} %` : more} may be chance: ${why})`;
  return { name, state: up > may ? 'WORSE' : up < -may ? 'better' : 'same', words };
}

const read = (file: string): any => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
/** All numbers of one release's folder. What isn't there becomes a line without runs, and that is a no. */
export function gather(folder: string, phone?: string): Line[] {
  const load = read(join(folder, 'download.json')), lines: Line[] = [], runs = (v: any): number[] => (Array.isArray(v) ? v.map(Number) : []);
  for (const place of Object.keys(PLACES) as Place[]) {
    const w = read(join(folder, `weight-${place}.json`)), price = read(join(folder, `price-${place}.json`)), of = (side: string, part: string) => runs((w?.[side] ?? []).map((r: any) => r[part]));
    for (const [kind, part, name] of [['card', 'card', 'graphics memory'], ['page', 'page', "the page's memory"], ['corners', 'handed', 'memory for corners']] as const) lines.push({ kind, name: `${name}, ${PLACES[place]}`, old: of('old', part), now: of('new', part) });
    lines.push({ kind: 'clocks', name: `a picture's price, ${PLACES[place]}`, old: runs(price?.old), now: runs(price?.new) });
  }
  for (const [kind, key, name] of [['first', 'computer', 'download of a computer that sees all zones'], ['first', 'phone', 'download of an iPhone that sees all zones'], ['total', 'total', 'all files of the release']] as const)
    lines.push({ kind, name, old: load?.old?.[key] ? [load.old[key]] : [], now: load?.new?.[key] ? [load.new[key]] : [] });
  if (phone) {
    const p = read(phone);
    lines.push({ kind: 'phoneFps', name: 'FPS on a real iPhone', old: runs(p?.old?.fps), now: runs(p?.new?.fps) }, { kind: 'phoneMb', name: "the page's memory on a real iPhone", old: runs(p?.old?.mb), now: runs(p?.new?.mb) });
  }
  return lines;
}

/** `2026-12-28 yes, the city may cost that much`: the day, and Jake's own words. */
export function jakesWord(said: string, today = new Date()): { day: string; words: string } {
  const [, day, words] = /^(\d{4}-\d{2}-\d{2})\s+(.*\S)\s*$/s.exec(said) ?? [], at = Date.parse(`${day}T00:00:00`);
  if (!day || Number.isNaN(at) || new Date(at).getDate() !== Number(day.slice(8))) throw new Error('--jake wants the day and then Jake\'s own sentence: 2026-12-28 <what Jake said>');
  const old = (today.getTime() - at) / 86_400_000;
  if (old < 0 || old > 3) throw new Error(`--jake: ${day} is ${old < 0 ? 'not here yet' : 'more than two days ago'}. A yes counts for the release it was said about.`);
  if (words!.split(/\s+/).filter((w) => /\p{L}{2}/u.test(w)).length < 3 || /^<|\b(TODO|to be filled|as agreed)\b/i.test(words!)) throw new Error(`--jake wants the sentence as Jake said it, not "${words}"`);
  return { day, words: words! };
}

const HEAD = '## Worse than the release before, by Jake\'s word';
/** The notes with what got worse and Jake's sentence in them, once, before the last part. */
export function intoNotes(notes: string, bad: Verdict[], jake: { day: string; words: string }, was: string): string {
  const part = `${HEAD}\n\nJake, ${jake.day}: "${jake.words}"\n\nBeside ${was}:\n\n${bad.map((b) => `- ${b.words}`).join('\n')}\n`;
  const at = notes.indexOf(`${HEAD}\n`), next = at < 0 ? -1 : notes.indexOf('\n## ', at + 1);
  if (at >= 0) return notes.slice(0, at) + part + (next < 0 ? '' : notes.slice(next));
  return `${notes.replace(/\n*$/, '\n\n')}${part}`;
}

if (import.meta.main) {
  const words = process.argv.slice(2), of = (name: string) => words.find((w) => w.startsWith(`--${name}=`))?.slice(name.length + 3), folder = words.find((w) => !w.startsWith('--'));
  if (!folder) throw new Error("Usage: worse.ts <folder> [--phone=<file>] [--was=<release>] [--jake='<day> <what Jake said>'] [--notes=<file>]");
  const jake = of('jake') ? jakesWord(of('jake')!) : null, phone = of('phone'), notes = of('notes'), was = of('was') ?? 'the release online';
  if (phone && !existsSync(phone)) throw new Error(`${phone} isn't there`);
  const need = new Map(LINES.map((l) => [l.name, l.runs])), said = gather(folder, phone).map((l) => judge(l, need.get(l.name) ?? 1));
  for (const v of said) console.log(`${v.state.padEnd(7)} ${v.words}`);
  if (!phone) console.log('NOT JUDGED: FPS and memory on a real iPhone. Nobody flew this release there, or gave --phone.');
  const missing = said.filter((v) => v.state === 'MISSING'), worse = said.filter((v) => v.state === 'WORSE'), bad = [...worse, ...missing];
  if (!bad.length) { console.log('NOT WORSE than the release online.'); process.exit(0); }
  console.log(`${worse.length} worse, ${missing.length} not measured.`);
  if (!jake) { console.log("NO: this release doesn't go online. Only Jake's own word lets it through: --jake='<day> <what Jake said>'."); process.exit(worse.length ? 1 : 2); }
  console.log(`BY JAKE'S WORD, ${jake.day}: "${jake.words}"`);
  if (notes) { writeFileSync(notes, intoNotes(readFileSync(notes, 'utf8'), bad, jake, was)); console.log(`It stands in ${notes} now, with all that got worse.`); }
}
