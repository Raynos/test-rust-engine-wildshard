//   node --test tools/still/rules.test.ts      no page and no card
//
// For each of the ten lines: a run that keeps it goes through, and one that breaks it alone is refused with the number of that line.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { asked, broken, fresh, head, pairsOf, paperSays, peaksOf, ramOf, type Run, sumOf, walksOf } from './rules.ts';

const dir = mkdtempSync(join(tmpdir(), 'rules-')), A = 'a'.repeat(64), B = 'b'.repeat(64);
after(() => rmSync(dir, { recursive: true, force: true }));
/** Quarter past, in the measuring minutes, or shortly before them. */
const hour = (minute: number) => new Date(2026, 0, 5, 12, minute).getTime(), side = (name: string) => ({ side: name, page: { name: '61', sum: 'aaaaaaaa' }, world: { name: '61', sum: 'bbbbbbbb' }, is: { page: A, world: B } });
/** A run that keeps all ten. It stands from second 2 on, and the first number comes at second 12. */
function good(change: Partial<Run> = {}): Run {
  const began = change.began ?? hour(15), at = (s: number) => began + s * 1000;
  return {
    tool: 'test', builds: [side('old'), side('new')], scripts: ['hook'], switches: '?ms=0', window: '1266x584', put: ['hook'], again: [], broke: '', way: 'hard jump', jumped: true, parts: ['wood'], ran: ['wood'],
    order: ['old', 'new', 'new', 'old'], flown: ['old', 'new', 'new', 'old'], quiet: false, clock: 'measured', raw: join(dir, 'new.json'), rawWasThere: false,
    placed: [at(2)], sizes: Array.from({ length: 24 }, (_, i) => [at(1 + i / 2), i < 3 ? 1 : 0.7] as [number, number]), firsts: [{ at: at(12), what: 'wood' }],
    lists: [[at(20), at(21)]], moves: [[at(0), at(2)]], began, ended: at(60), load: [2, 3], said: ['5.0 ms'], ...change,
  };
}
const refused = (n: number, name: string, change: Partial<Run>, why = /./) => { const said = broken(good(change)); assert.ok(said.length > 0, `line ${n} let it through`); for (const s of said) { assert.ok(s.startsWith(`${n} ${name}: `), s); assert.match(s, why); } };
const gone = undefined as never;

test('a run that keeps all ten goes through', () => assert.deepEqual([broken(good()), broken(good(), true)], [[], []]));
test('1: a script in the page that nobody named', () => { refused(1, 'page', { put: ['hook', 'polls every 5 ms'] }, /polls every 5 ms/); refused(1, 'page', { scripts: gone }); refused(1, 'page', { switches: gone }); for (const window of [gone, '', '1266', '1266x585', '1266 x 584']) refused(1, 'page', { window }, /window's size/); assert.match(head(good())[0]!, /window 1266 x 584$/); assert.deepEqual(broken(good({ scripts: [], put: [] })), []); });
test('2: a listing while something moves', () => { const t = hour(15) + 20_000; refused(2, 'lists', { moves: [[t + 500, t + 9000]] }); refused(2, 'lists', { moves: [[t - 500, Infinity]] }); assert.deepEqual(broken(good({ moves: [[t + 1000, t + 2000]] })), []); });
test('3: the first number comes too early, or the drawn size still changed', () => {
  const at = (s: number) => hour(15) + s * 1000;
  refused(3, 'stands', { placed: [at(6)] }, /stood for 6\.0 s/);
  refused(3, 'stands', { sizes: good().sizes.map(([t, s]) => [t, t < at(8) ? 1 : s]) }, /from 0\.7 to 1/);
  refused(3, 'stands', { sizes: [[at(5), 0.7], [at(11), 0.7]] }, /wasn't looked at/);
  refused(3, 'stands', { sizes: good().sizes.map(([t]) => [t, NaN]) });
  refused(3, 'stands', { firsts: [] });
  refused(3, 'stands', { placed: [] });
  // The second place counts by itself.
  refused(3, 'stands', { placed: [at(2), at(30)], firsts: [{ at: at(12), what: 'wood' }, { at: at(33), what: 'shore' }] }, /shore: stood for 3\.0 s/);
});
test('3: only who measures nothing but memory may leave the drawn size unread, and says what the visit beside it drew at', () => {
  const unread = { beside: 'A, second visit', size: 0.84, canvas: '3200x2000', stepMB: 12 }, only = { clock: 'no ms', said: ['rest 812 MB'], sizes: [], unread };
  assert.deepEqual(broken(good(only)), []);
  refused(3, 'stands', { ...only, unread: gone }, /wasn't looked at/);
  refused(3, 'stands', { ...only, clock: 'measured' }, /ms or FPS/);
  for (const line of ['5.0 ms', '812 MB at 57 FPS']) refused(3, 'stands', { ...only, said: [line] }, /ms or FPS/);
  refused(3, 'stands', { ...only, unread: { ...unread, beside: '' } }, /isn't named/);
  refused(3, 'stands', { ...only, unread: { ...unread, size: gone } }, /isn't named/);
  refused(3, 'stands', { ...only, unread: { ...unread, stepMB: gone } }, /worth in MB/);
  // It has to stand for 7 s all the same.
  refused(3, 'stands', { ...only, placed: [hour(15) + 6000] }, /stood for 6\.0 s/);
  assert.match(head(good(only)).join('\n'), /not read, memory only\. A, second visit, .* \(3200 x 2000\), drew at 0\.84\. A step of size is worth 12 MB: a smaller difference between the two is no finding/);
  assert.match(head(good({ ...only, unread: { ...unread, stepMB: null } })).join('\n'), /isn't known here, so no difference between the two is a finding yet/);
});
test('4: another build or another world than was asked for, or nobody says which', () => {
  refused(4, 'build', { builds: [side('old'), { ...side('new'), is: { page: A, world: A } }] }, /world of "new" isn't 61: aaaaaaaa/);
  refused(4, 'build', { builds: [side('old'), { ...side('new'), page: { name: '', sum: 'aaaaaaaa' } }] });
  refused(4, 'build', { builds: [side('old'), { ...side('new'), page: { name: '61', sum: 'aa' } }] });
  refused(4, 'build', { builds: [side('old')] }, /a side has no build/);
  // Fourteen variants of one page without a name are one mistake.
  const none = { page: { name: '', sum: '' }, order: ['a', 'b', 'b', 'a'], flown: ['a', 'b'] }; assert.equal(broken(good({ ...none, builds: ['a', 'b'].map((s) => ({ ...side(s), page: none.page })) } as Partial<Run>)).length, 1);
  refused(4, 'build', { builds: gone });
});
test('5: a hard jump that calls itself something else', () => { refused(5, 'way', { way: 'map' }, /hard jump/); refused(5, 'way', { way: gone }); assert.deepEqual(broken(good({ way: 'map', jumped: false })), []); });
test('6: something was skipped', () => { refused(6, 'all', { parts: ['wood', 'shore'] }, /not run: shore/); refused(6, 'all', { parts: [] }); refused(6, 'all', { broke: 'no answer' }, /broke off: no answer/); });
test('7: only one order, or another than was said', () => {
  refused(7, 'orders', { order: ['old', 'new', 'old', 'new'], flown: ['old', 'new', 'old', 'new'] }, /only one order/);
  refused(7, 'orders', { flown: ['new', 'old', 'new'] }, /flown was new, old, new/);
  refused(7, 'orders', { flown: [] });
  refused(7, 'orders', { order: [] });
  // One visit of several, and one side alone.
  assert.deepEqual(broken(good({ flown: ['new', 'old'] })), []); assert.deepEqual(broken(good({ order: ['old'], flown: ['old'] })), []);
  assert.deepEqual(pairsOf(['old', 'new', 'new', 'old', 'old', 'new']), { pairs: 3, both: true });
  assert.deepEqual(broken(good({ again: ['new'] })), []);
  // More than two: each has to come before each other one, and after it.
  const three = [side('a'), side('b'), side('c')], round = ['a', 'b', 'c'];
  refused(7, 'orders', { builds: three, order: [...round, ...round], flown: round }); assert.deepEqual(broken(good({ builds: three, order: [...round, 'c', 'b', 'a'], flown: round })), []);
});
test('8: it says quiet and wasn\'t, or nobody knows the load', () => {
  refused(8, 'quiet', { quiet: true }); refused(8, 'quiet', { quiet: gone }); refused(8, 'quiet', { load: [2, NaN] });
  assert.deepEqual(broken(good({ quiet: true, began: hour(52) })), []);
  refused(8, 'quiet', { quiet: true, began: hour(59) + 30_000 }); refused(8, 'quiet', { quiet: true, began: hour(52), ended: hour(52) + 3_600_000 });
});
test('9: nobody says what the ms are', () => { refused(9, 'clock', { clock: '' }); refused(9, 'clock', { clock: 'reckoned' }); assert.deepEqual(broken(good({ clock: 'reckoned at 1,490 MHz' })), []); });
test('10: the raw file is there already', () => { refused(10, 'raw', { rawWasThere: true }); refused(10, 'raw', { raw: '' }); });

test('11: a total that its parts, or the time from picture to picture, can\'t hold', () => {
  const t = (total: number, parts: number[], beat: number) => ({ totals: [{ what: 'wood', total, parts, beat }] });
  // As measured: a total beside its parts, one with parts that overlap, and pictures that overlap on the card.
  for (const ok of [t(10.54, [1.54, 8.24, 0.89, 1.08], 14.3), t(6.86, [1.54, 4.35, 4, 4.48], 7.4), t(9.58, [3.03, 5.35, 2.46, 2.96], 8.88), t(10, [1.5, 8.2, NaN, 1.1], 14)]) assert.deepEqual(broken(good(ok)), []);
  refused(11, 'totals', t(2269.97, [1.55, 8.25, 0.9, 0.64], 13.8), /2269\.97 ms in all, and its parts are 11\.34 together/);
  refused(11, 'totals', t(14, [8, 8], 11), /from picture to picture it was 11\.00/);
  refused(11, 'totals', t(NaN, [8, 8], 11)); refused(11, 'totals', t(9, [NaN], 11));
});
test('12: a peak is read from outside, without a listing, ten times a second, and is "at least"', () => {
  const peak = { what: 'Village', mb: 2710, outside: true, looks: 3000, seconds: 40, gapMs: 41 }, only = (p: object, more = {}) => ({ lists: [], peaks: [{ ...peak, ...p }], ...more });
  assert.deepEqual(broken(good(only({}))), []); assert.deepEqual(broken(good(only({}, { firsts: [], said: [] }))), []);
  refused(3, 'stands', only({}, { firsts: [] }));
  refused(12, 'peaks', only({}, { lists: [[hour(15) + 20_000, hour(15) + 21_000]] }), /listed during the visit/);
  refused(12, 'peaks', only({ outside: false }), /from outside/);
  refused(12, 'peaks', only({ looks: 390 }), /9\.8 looks a second/);
  refused(12, 'peaks', only({ gapMs: gone }), /longest gap/);
  refused(5, 'way', only({}, { way: gone }));
  assert.deepEqual(peaksOf(good(only({}))), ['Village: at least 2710 MB (read from outside, 75 looks a second, the longest gap 41 ms, in by: hard jump; whether a try of the second pass stood then isn\'t known)']);
});

test('12: after a jump a peak says whether the second pass was being tried', () => {
  const peak = (tried?: boolean) => good({ lists: [], jumped: true, peaks: [{ what: 'market', mb: 3891, outside: true, looks: 3000, seconds: 40, gapMs: 37, ...(tried === undefined ? {} : { tried }) }] });
  assert.match(peaksOf(peak(true))[0]!, /; a try of the second pass stood then\)$/); assert.match(peaksOf(peak(false))[0]!, /; no try /); assert.match(peaksOf(peak())[0]!, /isn't known\)$/);
});
test('13: RAM is read from outside, with nothing of ours in the page', () => {
  const ram = (r: object = {}, more: object = {}) => ({ scripts: [], put: [], lists: [], ram: [{ what: 'Village', mb: 574, outside: true, ...r }], ...more });
  assert.deepEqual(broken(good(ram())), []); assert.deepEqual(ramOf(good(ram())), ['Village: 574 MB of RAM (read from outside, nothing of ours in the page)']);
  refused(13, 'ram', ram({ outside: false }), /from outside/); refused(13, 'ram', ram({ mb: NaN }), /no number/);
  refused(13, 'ram', ram({}, { scripts: ['hook'] }), /scripts of ours were in the page.*hook/);
  refused(13, 'ram', ram({}, { lists: [[hour(15) + 20_000, hour(15) + 21_000]] }), /listed during the visit/);
  refused(3, 'stands', ram({}, { firsts: [], said: [], peaks: [{ what: 'x', mb: 1, outside: true, looks: 100, seconds: 1, gapMs: 1 }] }));
  // What two pages differ by may have our bench in it, and says so.
  const two = ram({ mb: -30, differs: true }, { scripts: ['hook'] });
  assert.deepEqual(broken(good(two)), []); assert.match(ramOf(good(two))[0]!, /^Village: -30 MB of RAM between two pages, both read with the same bench/);
  refused(13, 'ram', { ...two, order: ['old'], flown: ['old'] }, /takes two pages/);
});
test('14: walks have their detail beside them, and three a side if two are compared', () => {
  const walk = (side: string, change: object = {}) => ({ what: 'start', side, detail_lowest: 0.87, detail_middle: 0.98, seconds_under_full: 4.5, fps: 118, ...change });
  const six = ['old', 'new', 'new', 'old', 'old', 'new'].map((s) => walk(s));
  assert.deepEqual(broken(good({ walks: six })), []);
  assert.equal(walksOf(good({ walks: six }))[0], 'start, old: 118 FPS at detail 0.87 at the lowest, 0.98 in the middle, 4.5 s under 1.00');
  refused(14, 'walks', { walks: six.slice(0, 5) }, /"new": 2 walks, and it takes 3 a side/);
  for (const less of [{ detail_lowest: gone }, { detail_middle: NaN }, { seconds_under_full: gone }]) refused(14, 'walks', { walks: [...six, walk('old', less)] }, /are missing/);
  refused(14, 'walks', { walks: [...six, walk('old', { detail_lowest: 0.99 })] }, /above the middle/);
  refused(14, 'walks', { walks: [...six, walk('other')] }, /no side of this series/);
  // One visit of a series: it goes by the turns of all.
  const one = { flown: ['new'], walks: [walk('new')] };
  assert.deepEqual(broken(good({ ...one, order: ['old', 'new', 'new', 'old', 'old', 'new'] })), []); refused(14, 'walks', { ...one, order: ['old', 'new', 'new', 'old'] }, /2 walks/);
  // One side alone is compared with nothing.
  assert.deepEqual(broken(good({ order: ['old'], flown: ['old'], walks: [walk('old')] })), []);
});
test('paper says which commit it counted on, and a trial says so beside every number', () => {
  const at = (end: string) => `paper: counted on ${'a'.repeat(40)}, release ${'b'.repeat(40)}, streamer ${end}\n`;
  assert.deepEqual(paperSays(`${at('same')}street 9.7 s\n`), []); assert.deepEqual(paperSays(`${at('differs, trial')}all of it\nstreet 9.7 s (trial)\n`), []);
  assert.match(paperSays(`${at('differs, trial')}street 9.7 s\n`)[0]!, /1 lines.*street 9\.7 s/);
  for (const first of ['', 'street 9.7 s\n', at('differs'), at('same').replace('a'.repeat(40), 'aaaa')]) assert.match(paperSays(first)[0]!, /^4 build: the first line/);
});

test('the head says it all', () => {
  const said = head(good()).join('\n');
  for (const word of ['NOT quiet', 'load 2.0 to 3.0', 'page 61 aaaaaaaa', 'world 61 bbbbbbbb', 'hard jump', 'hook', '?ms=0', '2 pairs', 'ms: measured', 'new.json']) assert.ok(said.includes(word), `${word}\n${said}`);
});
test('two copies of a world with one other byte have two checksums', () => {
  const [one, two] = ['one', 'two'].map((n) => join(dir, n)) as [string, string];
  for (const d of [one, two]) { mkdirSync(join(d, 'more'), { recursive: true }); writeFileSync(join(d, 'more/city.wshard'), Buffer.alloc(200_000, 1)); }
  assert.equal(sumOf(one), sumOf(two));
  const other = Buffer.alloc(200_000, 1); other[199_990] = 2; writeFileSync(join(two, 'more/city.wshard'), other);
  assert.notEqual(sumOf(one), sumOf(two));
});
test('what nobody says stays missing', () => {
  const a = asked('build.new=61:1a2b3c4d; build=60.9:aaaaaaaa; quiet=no; way=hard jump; order=as it is, no lamps');
  assert.deepEqual([a.named('new', 'build'), a.named('old', 'build'), a.named('old', 'world')], [{ name: '61', sum: '1a2b3c4d' }, { name: '60.9', sum: 'aaaaaaaa' }, { name: '', sum: '' }]);
  assert.deepEqual([a.quiet, a.way, a.order], [false, 'hard jump', ['as it is', 'no lamps']]); assert.equal(asked('').quiet, undefined);
});

test('two runs in one second get two folders', () => { const [a, b] = [fresh(dir, 'x-'), fresh(dir, 'x-')]; assert.notEqual(a, b); });

/** A tool of three lines, in a process of its own. */
const tool = (body: string) => spawnSync(process.execPath, ['--input-type=module', '--no-warnings'], { encoding: 'utf8', timeout: 20_000, input: `import { begin } from ${JSON.stringify(join(import.meta.dirname, 'rules.ts'))}; const said = ${JSON.stringify({ tool: 't', builds: [side('one')], scripts: [], switches: '', window: '1266x584', way: 'title', parts: ['wood'], order: ['one'], quiet: false, clock: 'measured' })}; ${body}` });
test('a tool that breaks a line prints that line and no number, and keeps the raw ones', () => {
  const raw = join(dir, 'raw.json'), r = tool(`const m = begin({ ...said, raw: ${JSON.stringify(raw)} }); m.turn('one'); m.placed(); m.drawn(1); m.first('wood'); m.ran('wood'); m.say('THE NUMBER'); m.end([5]);`);
  assert.equal(r.status, 4, r.stderr); assert.match(r.stdout, /NO NUMBER[^]*3 stands: /); assert.ok(!r.stdout.includes('THE NUMBER'));
  assert.deepEqual(JSON.parse(readFileSync(raw, 'utf8')).raw, [5]);
  // The same name once more ends it before it begins.
  const again = tool(`const m = begin({ ...said, raw: ${JSON.stringify(raw)} }); console.log('IT BEGAN');`);
  assert.equal(again.status, 4); assert.match(again.stdout, /10 raw: /); assert.ok(!again.stdout.includes('IT BEGAN')); assert.deepEqual(JSON.parse(readFileSync(raw, 'utf8')).raw, [5]);
});
test('a tool that keeps all ten prints its number under the head', () => {
  const r = tool(`const m = begin({ ...said, raw: ${JSON.stringify(join(dir, 'fine.json'))} }); m.turn('one'); m.placed(); await m.stand(async () => 0.7); m.first('wood'); m.ran('wood'); m.say('THE NUMBER'); m.end();`);
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /page 61 aaaaaaaa[^]*THE NUMBER/);
});
test('a run that another program wrote down is judged the same', () => {
  const file = join(dir, 'run.json'), check = (run: Partial<Run>) => { writeFileSync(file, JSON.stringify(run)); return spawnSync(process.execPath, ['--no-warnings', join(import.meta.dirname, 'rules.ts'), 'check', file], { encoding: 'utf8' }); };
  const fine = check(good()); assert.equal(fine.status, 0, fine.stdout + fine.stderr); assert.match(fine.stdout, /5\.0 ms/);
  const { clock, ...less } = good(), bad = check(less); assert.ok(clock); assert.equal(bad.status, 4); assert.match(bad.stdout, /9 clock/); assert.ok(!bad.stdout.includes('5.0 ms'));
});
