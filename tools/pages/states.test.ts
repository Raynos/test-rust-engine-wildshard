// What the player is told in flight, `web/states.js`: which message comes when, and that there is never more than one. Without a browser: the script gets
// a stand-in for the page, and its `judge` is asked. How it looks is `states.ts`'s to show.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';

const some: any = new Proxy(function () {}, { get: (_, name) => (name === Symbol.toPrimitive ? () => '' : name === 'matches' ? false : some), apply: () => some, set: () => true });
const window: any = { addEventListener() {} };
vm.runInNewContext(readFileSync(join(import.meta.dirname, '../../web/states.js'), 'utf8'), { window, document: some, navigator: {}, sessionStorage: { getItem: () => null }, location: some, matchMedia: some, setInterval() {}, setTimeout() {}, Date, Math, JSON, Object, Promise, Atomics, Infinity });
const { judge, memory } = window.states;

const START = 1_000_000;
const LINE = { state: 2, why: 0, tries: 0, cause: 0, came: true, since: 0, next: 0, wait: 0, latency: 40, spread: 5 };
type See = Record<string, unknown> & { line?: Partial<typeof LINE> | null };
/** A visit: `see(seconds, what)` is what it says then. All that isn't named is as it should be. */
function visit() {
  const was = memory();
  return (s: number, more: See = {}) => {
    const now = START + s * 1000, line = more.line === null ? null : { ...LINE, ...more.line };
    const m = judge({ now, flies: true, hidden: false, returned: -Infinity, back: -Infinity, stands: 0, card: false, offline: false, isNewest: false, ...more, line }, was);
    return m && { ...m, said: `${m.title}${m.text ? `. ${m.text}` : ''}`.replaceAll('\u00a0', ' ') };
  };
}
const at = (s: number) => START + s * 1000, down = (since: number, more = {}) => ({ state: 1, since: at(since), cause: 2, latency: -1, spread: 0, ...more });

test('all is well, nobody flies, or there is no server: not a word', () => {
  const see = visit();
  assert.equal(see(0), null);
  assert.equal(see(1, { line: null }), null);
  assert.equal(see(2, { line: { state: 4, came: false } }), null);
  assert.equal(see(3, { flies: false, stands: 9, line: down(0) }), null);
  assert.equal(see(4, { hidden: true, stands: 9, line: down(0) }), null);
});

test('a short break says nothing; a longer one what happens and when it is tried again; then that it is back', () => {
  let see = visit();
  assert.equal(see(0.9, { line: down(0) }), null);
  assert.equal(see(1), null, 'nobody had heard of it');
  see = visit();
  assert.equal(see(1.2, { line: down(0) }).said, 'Connection lost. You can keep playing');
  const waits = { state: 3, wait: 8000, next: at(20) };
  assert.equal(see(15, { line: down(0, waits) }).said, 'Connection lost. Next try in 5 s');
  assert.deepEqual([...see(15, { line: down(0, waits) }).keys], ['now']);
  assert.match(see(15, { line: down(0, waits) }).text, /5\u00a0s/);
  assert.equal(see(15, { line: down(0, waits) }).aloud, 'Connection lost. It is tried again by itself.', 'nobody wants to hear seconds count down');
  assert.equal(see(19.9, { line: down(0, { state: 3, wait: 1000, next: at(20) }) }).said, 'Connection lost. You can keep playing');
  assert.equal(see(21).said, 'Reconnected');
  assert.equal(see(23).said, 'Reconnected');
  assert.equal(see(24), null);
});

test('after two minutes it is only a word', () => {
  const see = visit();
  see(2, { line: down(0) });
  assert.ok(!see(120, { line: down(0) }).isSmall);
  const m = see(123, { line: down(0, { state: 3, wait: 30_000, next: at(140) }) });
  assert.deepEqual([m.said, m.isSmall, m.keys.join()], ['Connection lost. 2 min', true, 'now'], 'there is always a way to try');
  assert.equal(see(7300, { line: down(0) }).said, 'Connection lost. 2 h');
});

test('whoever comes back to the page hears nothing while it heals by itself', () => {
  let see = visit();
  const back = { returned: at(100) };
  for (const s of [100, 102, 104.9]) assert.equal(see(s, { ...back, line: down(40, { tries: 3 }) }), null);
  for (const s of [105, 115, 129]) assert.equal(see(s, { ...back, line: down(40) }), null, 'the first new try is still under way');
  assert.equal(see(130, back), null, 'nobody had heard of it');
  see = visit();
  assert.equal(see(105, { ...back, line: down(40, { tries: 1 }) }).id, 'down');
  see = visit();
  assert.equal(see(131, { ...back, line: down(40) }).id, 'down');
});

test('each reason has its words', () => {
  const says = (more: See, s = 20) => visit()(s, more)?.said;
  assert.equal(says({ offline: true, line: down(0) }), "You're offline. You can keep playing");
  assert.equal(says({ offline: true }), undefined, 'the line is there, whatever the browser thinks');
  assert.equal(says({ line: down(0, { cause: 3 }) }), 'Server restarts. Back in a moment');
  assert.equal(says({ line: down(0, { cause: 4, state: 3, wait: 30_000, next: at(32) }) }), 'Server sent you away. Next try in 12 s');
  assert.equal(says({ line: down(0, { came: false }) }), 'Others out of reach. Trying again');
  assert.equal(says({ line: down(0, { came: false }) }, 9), undefined);
  assert.equal(says({ line: down(0, { why: 2, state: 3, wait: 30_000, next: at(40) }) }), 'World is full. Next try in 20 s');
  assert.equal(says({ card: true }), undefined, 'only for a moment');
});

test('another release: a button, "Later" holds, and a page that is new already waits for the server', () => {
  const was = memory(), see = visit(), old = { line: down(0, { why: 1 }) };
  assert.equal(see(1, old).said, 'New version. Load again to see others');
  assert.deepEqual([...see(300, old).keys], ['load', 'later']);
  was.later = true;
  assert.equal(judge({ now: at(5), flies: true, returned: -Infinity, back: -Infinity, stands: 0, line: { ...LINE, ...old.line } }, was), null);
  assert.equal(visit()(5, { ...old, isNewest: true }).said, 'Server is updating. Others are back soon');
  assert.equal(visit()(5, { ...old, isNewest: undefined }), null, 'which one is older is still being asked');
});

test('while the page loads itself again, one word stands from before it goes until one flies', () => {
  const see = visit();
  // The page that goes, and the one that comes: there nobody flies yet.
  assert.equal(see(1, { loads: 'slept', isPhone: true, stands: 5 }).said, 'One moment. Your phone put the game to sleep');
  assert.equal(see(2, { loads: 'slept', flies: false }).said, 'One moment. Your browser put the game to sleep');
  assert.equal(see(3, { loads: 'stood', flies: false }).said, 'One moment. The picture had stopped');
  assert.equal(see(4, { loads: 'slept', hidden: true }), null);
  assert.equal(see(5, { flies: false }), null);
});

test('a picture that stands still comes before all else, then the card, then the line', () => {
  const see = visit(), all = { stands: 7, card: true, line: down(0) };
  see(1, all);
  assert.equal(see(3, all).said, 'Picture stands still. Loading again in 13 s');
  assert.equal(see(3, all).tone, 'bad');
  assert.equal(see(4, { ...all, stands: 4.9 }).said, 'Graphics card lost. The picture comes back');
  assert.equal(see(5, { ...all, stands: 0, card: false }).id, 'down');
  assert.equal(visit()(5, { back: at(4) }).said, "You're back");
  const stuck = visit()(5, { ...all, gaveUp: true });
  assert.deepEqual([stuck.said, stuck.keys.join()], ["Picture stands still. Loading again didn't help", 'load']);
});

test('slow and unstable: after 5 s of it, for 5 s, and once a minute', () => {
  const see = visit(), slow = { line: { latency: 480 } }, ids: string[] = [];
  for (let s = 0; s < 80; s += 0.25) ids.push(see(s, slow)?.id ?? '');
  const from = ids.indexOf('slow') / 4;
  assert.equal(from, 5);
  assert.deepEqual([ids[4 * 9]!, ids[4 * 10]!, ids[4 * 64]!, ids[4 * 65]!], ['slow', '', '', 'slow']);
  assert.equal(visit()(0, slow), null);
  const shakes = visit(), moves = { line: { spread: 300 } };
  shakes(0, moves);
  assert.equal(shakes(5, moves).said, 'Unstable connection. Others may jump');
  const blips = visit();
  for (let s = 0; s < 30; s++) assert.equal(blips(s, s % 4 === 3 ? {} : slow), null);
});

test('every line fits a phone', () => {
  const longest = [[{ line: down(0, { why: 2, state: 3, wait: 30_000, next: at(50) }) }], [{ stands: 5 }], [{ line: down(0, { cause: 4, state: 3, wait: 30_000, next: at(50) }) }]] as [See][];
  for (const [more] of longest) assert.ok(visit()(20, more).said.length <= 44, visit()(20, more).said);
});
