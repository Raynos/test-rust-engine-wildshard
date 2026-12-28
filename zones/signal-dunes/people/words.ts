// What people say: that game's own words, for somebody who has just come in from the wreck and done nothing for anybody yet.
import type { Page } from '@engine2/sdk/life';
import type { Room, Someone } from './town.ts';

type Said = Page & { gesture?: string };
/** By the first words. These need something that this world hasn't got. */
const NOT_HERE: readonly [string, string][] = [
  ['Water is free for the first day.', 'a price'], ['Looking or buying?', 'a shop'], ['Water first. Everything else is a luxury', 'a shop'], ['Wind means sand.', 'a price'], ['You want a camel, you talk to Hask.', 'a shop'],
  ['Another string due tonight', 'a quest'],
];
/** Who greets one with a price has something else to call out first, of what they say to whoever goes by. */
const FIRST: Record<string, string> = { brask: 'Hm. Needs a better grip.', fenn: 'Water! Cold water!' };
const why = (says: string): string | undefined => NOT_HERE.find(([no]) => says.startsWith(no))?.[1];

export function talkOf(room: Room, p: Someone, left: string[]): Said[] | undefined {
  const out = (says: string, reason: string): void => { left.push(`${p.name}, "${says.length > 60 ? `${says.slice(0, 57)}...` : says}": ${reason}`); };
  if (p.kind === 'worker') return undefined;
  if (p.kind === 'caravan') {
    const all = (room.DROVER_BARKS as string[]).filter((l) => !why(l)); if (p.id.endsWith('5')) for (const l of room.DROVER_BARKS) if (why(l)) out(l, why(l)!);
    // One after another, each time that one speaks to them.
    return all.map((says, i): Said => ({ says, next: -1, when: [['times', '=', i, all.length]] }));
  }
  if (p.kind === 'traveller') { out('Walk with me for a while.', 'going along is no part of this world'); return [{ says: p.def.hello, answers: [{ says: 'Ride well.' }] }]; }

  const script = room.NPC_SCRIPTS.find((s: any) => s.npc === p.id), pages: Said[] = [], holds = (w: any): boolean => evalWhen(w);
  const greets = script.greet.filter((g: any) => holds(g.when)); let first: Said | undefined;
  for (const g of greets) { const says = Array.isArray(g.say) ? g.say.join('\n') : g.say, no = why(says); if (no) { out(says, no); continue; } first = { says, ...(g.gesture ? { gesture: g.gesture } : {}) }; break; }
  first ??= FIRST[p.id] ? { says: FIRST[p.id]! } : undefined; if (!first) return undefined;
  for (const g of script.greet) if (!holds(g.when)) out(Array.isArray(g.say) ? g.say.join(' ') : g.say, 'later in the story');
  const topics = script.topics.filter((t: any) => {
    if (t.tag === 'shop' || t.tag === 'bounty') { out(t.text, 'a shop'); return false; } if (!holds(t.when)) { out(t.text, 'later in the story'); return false; }
    const no = textOf(t.pages[0]).map(why).find(Boolean); if (no) { out(t.text, no); return false; } return true;
  });
  const barks = script.barks.flatMap((b: any) => (holds(b.when) ? b.lines : [])).filter((l: string) => l !== first!.says); if (barks.length) left.push(`${p.name}, called out to whoever goes by, and the engine has words only for a talk: ${barks.join(' / ')}`);
  if (!topics.length) return [first];

  // Page 0 greets, page 1 asks once more. From both of them one goes to each question, and from there back to the second.
  const HUB = 1, answers: { says: string; next?: number }[] = []; pages.push({ ...first, answers }, { says: script.again, answers });
  const lay = (t: any): number => {
    const at = pages.length, texts = t.pages.flatMap((q: any) => { const s = textOf(q); return s.map((says, i): Said => ({ says, ...(q.gesture && i === 0 ? { gesture: q.gesture } : {}) })); }) as Said[]; pages.push(...texts);
    const more = (t.more ?? []).filter((m: any) => holds(m.when)), last = pages.at(-1)!; if (!more.length) { last.next = HUB; return at; }
    const to: { says: string; next?: number }[] = []; last.answers = to; for (const m of more) to.push({ says: m.text, next: lay(m) }); to.push({ says: 'Enough for now.', next: HUB }); return at;
  };
  for (const t of topics) answers.push({ says: t.text, next: lay(t) }); answers.push({ says: 'Farewell.' }); return pages;
}
/** A page is some lines, or who says them and how. */
function textOf(q: any): string[] { const t = Array.isArray(q) ? q : q.t, v = typeof t === 'function' ? t() : t; return [Array.isArray(v) ? v.join('\n') : v]; }

/** The story as it stands: the way in from the wreck is done, Imra sits in the town, and nothing else has happened. */
const DONE = new Set(['main_01_dead_air']), FLAGS = new Set(['imra_at_lastwater']);
const list = (v: any): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
function evalWhen(w: any): boolean {
  if (!w) return true; const known = ['done', 'notDone', 'flag', 'noFlag', 'flagMin', 'active', 'any', 'atStep', 'beforeStep']; for (const k of Object.keys(w)) if (!known.includes(k)) throw new Error(`A condition of that game that isn't known here: ${k}`);
  if (w.active || w.atStep || w.beforeStep) return false; if (w.flagMin && Object.values(w.flagMin).some((n) => (n as number) > 0)) return false;
  return list(w.done).every((d) => DONE.has(d)) && list(w.notDone).every((d) => !DONE.has(d)) && list(w.flag).every((d) => FLAGS.has(d)) && list(w.noFlag).every((d) => !FLAGS.has(d)) && (!w.any || w.any.some(evalWhen));
}
