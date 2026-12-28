// What people say: that game's own words, out of its list. It takes one of the four by chance whenever somebody is spoken to.
// Here it is the next one each time.
import type { Page } from '@engine2/sdk/life';

/** By the first words. These need something that this valley hasn't got. */
const NOT_HERE: readonly [string, string][] = [
  ['A sabre is half the steel', 'a shop'], ['Bring me pelts and tusks.', 'a shop'], ['Silk from the south', 'a shop'], ['The Kings Road is not safe', 'a price'], ['Buy a ribbon', 'a shop'],
  ['You are bleeding on my felt.', 'a fight'], ['When I am big I will have an eagle.', "the player's eagle"], ['Are you going to ride in the kokpar?', 'the kokpar'], ['Three courses, three prizes.', 'the races'],
];
export function talkOf(name: string, barks: readonly string[], left: string[]): Page[] {
  const kept = barks.filter((l) => { const no = NOT_HERE.find(([a]) => l.startsWith(a))?.[1]; if (no) left.push(`${name}, "${l.length > 60 ? `${l.slice(0, 57)}...` : l}": ${no}`); return !no; });
  return kept.map((says, i) => ({ says, answers: [{ says: 'Farewell' }], when: kept.length > 1 ? [['times', '=', i, kept.length]] : [] }));
}
