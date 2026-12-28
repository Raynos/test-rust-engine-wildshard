import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { temporary } from '../flight/src/temp.ts';
import { intoNotes, jakesWord, judge, LINES, MARGIN, middle, PLACES } from './worse.ts';

/** Real runs of 52.1, at the start, in the wood and in the market or near it. */
const RUN = { card: 2298, page: 639, handed: 730 }, CLOCKS = 16.4, LOAD = { computer: 508.7, phone: 532.1, total: 565.7 };
type Change = { card?: number; page?: number; handed?: number; clocks?: number; computer?: number; phone?: number; total?: number };
/** A folder with all that a release needs, the new page changed by so much at one place. */
function measured(at: keyof typeof PLACES, change: Change = {}): string {
  const folder = join(temporary('worse-'), 'm'); mkdirSync(folder);
  for (const place of Object.keys(PLACES)) {
    const more = place === at ? change : {}, run = (n: number, add: Change) => ({ card: RUN.card + n * 6 + (add.card ?? 0), page: RUN.page + n * 18 + (add.page ?? 0), handed: RUN.handed + n * 3 + (add.handed ?? 0) });
    writeFileSync(join(folder, `weight-${place}.json`), JSON.stringify({ place, old: [0, 1, -1].map((n) => run(n, {})), new: [1, 0, -1].map((n) => run(n, more)) }));
    writeFileSync(join(folder, `price-${place}.json`), JSON.stringify({ place, old: [CLOCKS, CLOCKS + 0.07, CLOCKS - 0.05], new: [CLOCKS + 0.05, CLOCKS, CLOCKS - 0.04].map((c) => c + (more.clocks ?? 0)) }));
  }
  writeFileSync(join(folder, 'download.json'), JSON.stringify({ old: LOAD, new: { computer: LOAD.computer + (change.computer ?? 0), phone: LOAD.phone + (change.phone ?? 0), total: LOAD.total + (change.total ?? 0) } }));
  return folder;
}
const run = (folder: string, ...words: string[]) => { const r = spawnSync(process.execPath, ['--no-warnings', join(import.meta.dirname, 'worse.ts'), folder, ...words], { encoding: 'utf8' }); return { end: r.status, said: r.stdout + r.stderr }; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('a release that is the same but for chance goes through', () => {
  const { end, said } = run(measured('start'));
  assert.equal(end, 0, said); assert.match(said, /NOT WORSE/);
});

test('each number stops the release by itself, in each place', () => {
  const worse: Change[] = [{ card: 60 }, { page: 90 }, { handed: 30 }, { clocks: 0.9 }];
  for (const place of Object.keys(PLACES) as (keyof typeof PLACES)[]) for (const change of worse) {
    const { end, said } = run(measured(place, change));
    assert.equal(end, 1, `${place} ${JSON.stringify(change)}\n${said}`); assert.equal(said.match(/^WORSE/gm)?.length, 1, said); assert.ok(said.includes(PLACES[place]), said);
  }
  for (const change of [{ computer: 2 }, { phone: 2 }, { total: 2 }] as Change[]) assert.equal(run(measured('start', change)).end, 1, JSON.stringify(change));
  assert.equal(run(measured('pine-hollow-wood', { card: -300, page: -100, clocks: -3, computer: -50 })).end, 0);
});

test('one run that strays by 168 MB neither stops a release nor hides what is worse', () => {
  // As the card did in 3 of 108 weighings of 46 to 53.
  const line = { kind: 'card', name: 'x' } as const;
  assert.equal(judge({ ...line, old: [2298, 2299, 2300], now: [2298, 2466, 2301] }, 3).state, 'same');
  assert.equal(judge({ ...line, old: [2298, 2466, 2300], now: [2510, 2512, 2509] }, 3).state, 'WORSE');
});

test('what was really measured: 52 and 53 would have been stopped, 51.3 and 52.1 not', () => {
  const card = (old: number[], now: number[]) => judge({ kind: 'card', name: 'x', old, now }, 2).state;
  assert.equal(card([2146, 2154], [2152, 2158]), 'same');
  assert.equal(card([2159, 2155], [2298, 2294]), 'WORSE');
  assert.equal(card([2300, 2299], [2298, 2299]), 'same');
  assert.equal(card([2297, 2298], [2509, 2512]), 'WORSE');
  assert.equal(judge({ kind: 'clocks', name: 'x', old: [12.88, 12.98, 12.98], now: [16.43, 16.51, 16.36] }, 3).state, 'WORSE');
  assert.equal(judge({ kind: 'clocks', name: 'x', old: [12.71, 12.77, 12.76], now: [12.68, 12.81, 12.71] }, 3).state, 'same');
});

test('a number that is not there is a no, whatever is missing', () => {
  for (const file of ['weight-start.json', 'weight-pine-hollow-wood.json', 'weight-nine-dragon-v2-market.json', 'price-pine-hollow-wood.json', 'download.json']) {
    const folder = measured('start'); writeFileSync(join(folder, file), '');
    const { end, said } = run(folder);
    assert.equal(end, 2, `${file}\n${said}`); assert.match(said, /MISSING/);
  }
  const line = LINES[0]!;
  for (const now of [[], [2298, 2299], [2298, 2299, Number.NaN], [2298, 2299, 0]]) assert.equal(judge({ ...line, old: [2298, 2299, 2300], now }, line.runs).state, 'MISSING', String(now));
  assert.equal(run(join(temporary('worse-'), 'nothing')).end, 2);
});

test('the iPhone may be absent, but then it is said, and what is there has to be whole', () => {
  const folder = measured('start'), file = join(folder, 'phone.json'), flown = (now: object) => { writeFileSync(file, JSON.stringify({ old: { fps: [51.7], mb: [941] }, new: now })); return run(folder, `--phone=${file}`); };
  assert.match(run(folder).said, /NOT JUDGED: FPS and memory on a real iPhone/);
  assert.equal(flown({ fps: [51.5], mb: [868] }).end, 0);
  assert.equal(flown({ fps: [47], mb: [868] }).end, 1);
  assert.equal(flown({ fps: [52], mb: [990] }).end, 1);
  assert.equal(flown({ fps: [52] }).end, 2);
  assert.notEqual(run(folder, '--phone=/nowhere.json').end, 0);
});

test("only Jake's sentence with its day lets a worse release through, and it goes into the notes", () => {
  const folder = measured('pine-hollow-wood', { card: 200 }), notes = join(folder, 'release.md'), said = 'yes the wood may cost two hundred more';
  writeFileSync(notes, '# Release 99\n\nText.\n\n## Known\n\n- x\n');
  const yes = run(folder, `--jake=${today()} ${said}`, `--notes=${notes}`, '--was=98');
  assert.equal(yes.end, 0, yes.said); assert.ok(yes.said.includes(`BY JAKE'S WORD, ${today()}: "${said}"`), yes.said);
  const text = readFileSync(notes, 'utf8');
  assert.ok(text.includes(`Jake, ${today()}: "${said}"`) && text.includes("graphics memory, Pine Hollow's wood: 2298 -> 2498 MB"), text);
  run(folder, `--jake=${today()} ${said}`, `--notes=${notes}`, '--was=98');
  assert.equal(readFileSync(notes, 'utf8'), text, 'a second run writes nothing twice');
  for (const bad of ['', 'yes the city may cost that', `${today()}`, `${today()} ok`, `${today()} <what Jake said>`, '2026-13-40 yes this is really fine', '2020-01-01 yes this is really fine', '2999-01-01 yes this is really fine'])
    assert.notEqual(run(folder, `--jake=${bad}`).end, 0, bad);
});

test('the notes keep what stands behind the part', () => {
  const bad = [{ name: 'a', state: 'WORSE' as const, words: 'a: 1 -> 2 MB' }], jake = { day: '2026-12-28', words: 'that one is fine' };
  const once = intoNotes('# R\n\n## A\n\n- x\n', bad, jake, '53'), more = `${once}\n## Later\n\n- y\n`;
  assert.ok(intoNotes(more, bad, { ...jake, words: 'another sentence of his' }, '53').endsWith('\n## Later\n\n- y\n'));
  assert.deepEqual(jakesWord('2026-12-28 that one is fine', new Date('2026-12-29T12:00:00')), { day: '2026-12-28', words: 'that one is fine' });
});

test('every margin says how it is known', () => {
  for (const [kind, m] of Object.entries(MARGIN)) assert.ok(/\d|reckoned/.test(m.why), `${kind}: ${m.why}`);
  assert.equal(middle([3, 1, 2]), 2);
});
