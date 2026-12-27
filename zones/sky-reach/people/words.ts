// What people say: that game's own words, for a warden who has done nothing for anybody yet.
import type { Answer, Page } from '@engine2/sdk/life';
import type { Room } from './folk.ts';

/** By the first words. These need something that this world hasn't got. */
const NOT_HERE: readonly [string, string][] = [
  ['Warden! Come to hire a skiff?', 'a shop'], ['Ah. The bounty-hunter.', 'the bounties'], ['Back again. Good. The board is full.', 'the bounties'], ['Paid in full.', 'the bounties'],
  ['Oh, good, a customer.', 'a shop'], ['Ring the lamp by Westgate Shrine', 'the ride on the lantern tide'],
  // Called out to whoever goes by.
  ['Boards! Get your boards!', 'a shop'], ['Skiffs for hire!', 'a shop'], ['Bounties posted.', 'the bounties'], ['Fresh posters', 'the bounties'], ['Tonics!', 'a shop'], ['Sixty-one seconds.', 'the race'],
];
export const why = (says: string): string | undefined => NOT_HERE.find(([no]) => says.startsWith(no))?.[1];
const most = (a: number, b: number): number => { let n = a; while (n % b) n += a; return n; };

export interface Said { pages: Page[]; /** All of it, one after another, for the movement of their talk. */ aloud: string }
/**
 * That game greets by turns, and tells one thing with it, the newest first. `Chat` tells the next, and the last answer is how
 * they send one off. Whoever keeps a shop there greets with their goods instead, so here they only greet, and tell when asked.
 */
export function talkOf(room: Room, id: string, name: string, left: string[]): Said | undefined {
  const d = room.DIALOG[id], out = (says: string, reason: string): void => { left.push(`${name}, "${says.length > 60 ? `${says.slice(0, 57)}...` : says}": ${reason}`); };
  const kept = (all: string[]): string[] => all.filter((l) => { const no = why(l); if (no) out(l, no); return !no; });
  const greets = kept(d.greeting), tells = d.chatter.flatMap((c: any) => { if (c.when?.done || c.when?.flags) { for (const l of c.lines) out(l, 'later in the story'); return []; } return kept([c.lines.join('\n')]); }).reverse() as string[];
  if (d.shopLine) out(d.shopLine, 'a shop'); if (d.shopLabel) out(d.shopLabel, 'a shop');
  const bye: Answer = { says: d.bye && !why(d.bye) ? d.bye : 'Goodbye' }; if (d.bye && why(d.bye)) out(d.bye, why(d.bye)!);
  if (!greets.length) return undefined;

  const pages: Page[] = [], sells = !!d.shopLine, turns = sells ? greets.length : most(greets.length, Math.max(1, tells.length));
  // First every greeting, each at its turn, and then what there is to tell.
  const told = (i: number): number => turns + (i % tells.length), chat = (i: number): Answer[] => (tells.length ? [{ says: 'Chat', next: told(i) }] : []);
  for (let i = 0; i < turns; i++) {
    const greet = greets[i % greets.length]!, tell = sells ? undefined : tells[i % tells.length];
    pages.push({ says: tell ? `${greet}\n${tell}` : greet, answers: [...(sells ? chat(0) : tells.length > 1 ? chat(i + 1) : []), bye], when: [['times', '=', i, turns]] });
  }
  // The only thing that somebody has to tell comes with the greeting, so nothing leads to it by itself.
  if (sells || tells.length > 1) tells.forEach((says, i) => pages.push({ says, answers: [...(tells.length > 1 ? chat(i + 1) : []), bye] }));
  if (!tells.length) return { pages, aloud: greets.join(' ') };
  return { pages, aloud: [greets[0], ...tells].join(' ') };
}
