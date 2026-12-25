// Did the page leave the server alone after a refusal (status 429)? Three loaders of the page can be refused, and
// each has a pause of its own in which it asks once in a while: the engine's fetcher for the world, the engine for
// people, and the service worker for the page's own files.
import type { Asked } from './line.ts';

/** What was under way when the first refusal came is refused with it. */
const WAVE = 1000;
/** Milliseconds: no loader asks again sooner. The first pause is 5 s, a fifth more or less. */
const LEAST = 4000;

export type Asker = 'the world' | 'people' | 'the page\'s own files' | 'music';
export const askerOf = (name: string): Asker =>
  /^data\/music-/.test(name) ? 'music' : /\.wshero$/.test(name) ? 'people' : /^data\//.test(name) ? 'the world' : 'the page\'s own files';

export interface Pause { /** From the first refusal until something is answered that was asked for later. */ from: number; to: number; asked: Asked[]; wrong: string[] }

/** Every pause that the server asked for, all that was asked for meanwhile, and what of it shouldn't have been. */
export function pausesIn(all: Asked[]): Pause[] {
  const pauses: Pause[] = [], rows = [...all].sort((a, b) => a.at - b.at);
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]!.status !== 429) continue;
    const from = rows[i]!.at, on = rows.findIndex((a) => a.at > from + WAVE && a.status !== 429), end = on < 0 ? rows.length : on;
    const asked = rows.slice(i, end), wrong: string[] = [], last = new Map<string, number>();
    for (const a of asked) {
      // Music makes no tries: a file of it that didn't come is asked for again a minute later.
      const who = askerOf(a.name), key = who === 'music' ? a.name : who, before = last.get(key), late = a.at - from;
      if (late <= WAVE) { if (before === undefined) last.set(key, a.at); continue; }
      if (before !== undefined && a.at - before < LEAST) wrong.push(`${who} asked again ${((a.at - before) / 1000).toFixed(1)} s later, ${(late / 1000).toFixed(1)} s into the pause: ${a.name} ${a.range}`);
      last.set(key, a.at);
    }
    pauses.push({ from, to: rows[end]?.at ?? Infinity, asked, wrong });
    i = end - 1;
  }
  return pauses;
}

/** Milliseconds until the page has to say it: it hears of a refusal at once, and writes twice a second. */
const SAYS_BY = 2000;

/** The pauses, of those longer than that, in which the page didn't say why nothing comes. `seen`: what stood on it, and
 *  when. A sentence in one pause says nothing about another. */
export function silentIn(pauses: Pause[], seen: { at: number; text: string }[]): string[] {
  return pauses.flatMap((p, i) => {
    const meanwhile = seen.filter((s) => s.at > p.from + SAYS_BY && s.at < p.to), silent = meanwhile.filter((s) => !/asked us to slow down/.test(s.text));
    return silent.length ? [`pause ${i + 1}: in ${silent.length} of ${meanwhile.length} looks it doesn't say that the server refuses, but "${silent[0]!.text.slice(0, 80)}"`] : [];
  });
}

/** Parts of zones that came as whole files. One that the server refused brought nothing, nor did one that broke off
 *  before the answer (404 of a file that is there). */
export const wholeOnes = (asked: Asked[], has: (name: string) => boolean): Asked[] =>
  asked.filter((a) => /\.wshard$/.test(a.name) && ![206, 429].includes(a.status) && !(a.status === 404 && has(a.name)));
