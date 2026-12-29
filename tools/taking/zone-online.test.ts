// From a layout to a page that is online and back again, with a real server of shelf.ts on a free port of this computer.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request, type IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { filesOf, layOut } from './lay.ts';
import { idOf, readList, writeList, type List } from './list.ts';
import { back, lacks, online, send, targetOf, type Target } from './send.ts';
import { shelf } from './shelf.ts';
import { record } from './taken.ts';
import { changes, goOnline, mute, trial, type Wish } from './zone-online.ts';

const made: string[] = [], ends: (() => void)[] = [];
after(() => { ends.forEach((e) => e()); made.forEach((d) => rmSync(d, { recursive: true, force: true })); });
const KEY = 'only for this test', PARCEL = 'a'.repeat(64), sha = (t: string): string => createHash('sha256').update(t).digest('hex');
const folder = (): string => { const d = mkdtempSync(join(tmpdir(), 'online-')); made.push(d); return d; };

/** A layout with these files, and its list. */
function laid(files: Record<string, string>, before: { id: string; list: List } | null = null, zone = 'mill'): { out: string; text: string } {
  const out = folder(); for (const [n, t] of Object.entries({ 'site/index.html': 'page', 'data/pier.wshard': 'pier', ...files })) { mkdirSync(dirname(join(out, n)), { recursive: true }); writeFileSync(join(out, n), t); }
  return { out, text: writeList(zone, PARCEL, filesOf(out), before) };
}
async function place(): Promise<{ t: Target; url: string; dir: string }> {
  const dir = folder(), { server, url } = await shelf(dir, 0, KEY); ends.push(() => { server.closeAllConnections(); server.close(); });
  return { t: targetOf(url, KEY), url, dir };
}
/** One request as it is, with any head: `fetch` would set its own host. */
const raw = (port: number, method: string, path: string, headers: Record<string, string> = {}, body = ''): Promise<{ status: number; headers: IncomingHttpHeaders; text: string }> => new Promise((yes, no) => {
  const r = request({ host: '127.0.0.1', port, method, path, agent: false, headers }, (a) => { let text = ''; a.setEncoding('utf8').on('data', (s: string) => { text += s; }).on('end', () => yes({ status: a.statusCode!, headers: a.headers, text })); });
  r.on('error', no); r.end(body);
});
const auth = { authorization: `Bearer ${KEY}` };

test('only a plain address on this computer is taken, and only with a key', () => {
  assert.deepEqual(targetOf('http://localhost:8300/', KEY), { port: 8300, key: KEY });
  for (const [to, why] of [[undefined, /knows no server by itself/], ['mill', /no address/], ['https://127.0.0.1:8300', /isn't on this computer/], ['http://example.org:8300', /isn't on this computer/], ['http://127.0.0.1.example.org:80', /isn't on this computer/], ['http://127.0.0.1', /isn't on this computer/], ['http://me:secret@127.0.0.1:8300', /nothing before or behind/], ['http://127.0.0.1:8300/page', /nothing before or behind/]] as const) assert.throws(() => targetOf(to, KEY), why, to);
  assert.throws(() => targetOf('http://127.0.0.1:8300', undefined), /ZONE_KEY/);
});

test('files first, the list last, and until then nobody sees any of it', async () => {
  const { t, url } = await place(), { out, text } = laid({ 'data/mill.wshard': 'mill', 'data/world-123456789.kinds': 'kinds' }), port = t.port, told: string[] = [];
  assert.equal(await online(t), null); assert.equal((await fetch(`${url}/`)).status, 404);
  await assert.rejects(send(t, out, laid({}).text.replace(sha('page'), sha('another page'))), /422.*another sum/, 'a file that has changed since the trial run');
  assert.equal((await fetch(`${url}/`)).status, 404, 'what broke off shows nothing');
  const id = await send(t, out, text, (l) => told.push(l));
  assert.equal(id, idOf(text)); assert.equal(await (await fetch(`${url}/`)).text(), 'page'); assert.equal((await online(t))!.id, id);
  assert.ok(told.every((l) => !l.startsWith('data/pier.wshard')), 'that one came with the first try'); assert.ok(told[0]!.startsWith('data/'));
  const kinds = await raw(port, 'GET', '/data/world-123456789.kinds'), zone = await raw(port, 'GET', '/data/mill.wshard', { range: 'bytes=1-2' });
  assert.match(kinds.headers['cache-control']!, /immutable/); assert.equal(kinds.headers['cross-origin-opener-policy'], 'same-origin');
  assert.deepEqual([zone.status, zone.text, zone.headers['content-range'], zone.headers['cache-control']], [206, 'il', 'bytes 1-2/4', 'no-cache']);
  assert.equal((await raw(port, 'GET', '/data/mill.wshard', { range: 'bytes=9-' })).status, 416);
  assert.equal((await raw(port, 'GET', '/data/mill.wshard', { range: 'bytes=1-2', 'if-range': '"another"' })).text, 'mill', 'the whole, if it has changed since');
  assert.equal((await raw(port, 'GET', '/data/mill.wshard', { 'if-none-match': `"${sha('mill')}"` })).status, 304);
  assert.equal(await send(t, out, text), id, 'once more changes nothing');
});

test('the list before comes back, with all of its files', async () => {
  const { t, url, dir } = await place(), first = laid({ 'data/world-111111111.kinds': 'old' }, null, 'pier'); await send(t, first.out, first.text);
  const was = (await online(t))!, second = laid({ 'site/index.html': 'new page', 'data/mill.wshard': 'mill', 'data/world-222222222.kinds': 'new' }, was); await send(t, second.out, second.text);
  assert.equal(await (await fetch(`${url}/`)).text(), 'new page'); assert.equal(await (await fetch(`${url}/data/world-111111111.kinds`)).text(), 'old', 'for a page that is still open');
  const now = (await online(t))!; assert.equal(now.list.files['data/world-111111111.kinds']!.old, true);
  const third = readList(writeList('mill', PARCEL, filesOf(second.out), now)); assert.ok(!('data/world-111111111.kinds' in third.files), 'and only for one list');
  assert.equal(await back(t, now), was.id); assert.equal(await (await fetch(`${url}/`)).text(), 'page'); assert.equal((await fetch(`${url}/data/mill.wshard`)).status, 404);
  await assert.rejects(back(t, now), /412/, 'somebody else was quicker'); await assert.rejects(back(t, (await online(t))!), /no list before/);
  assert.ok(readdirSync(join(dir, 'files')).includes(sha('mill')), 'nothing is deleted'); assert.deepEqual(readdirSync(join(dir, 'coming')), []);
  const again = await shelf(dir, 0, KEY); ends.push(() => { again.server.closeAllConnections(); again.server.close(); });
  assert.equal(await (await fetch(`${again.url}/`)).text(), 'page', 'a server that starts anew has the same online');
});

test('a file that lost its end on the server\'s disk is asked for again', async () => {
  const { t, url, dir } = await place(), { out, text } = laid({ 'data/mill.wshard': 'mill' }); await send(t, out, text);
  writeFileSync(join(dir, 'files', sha('mill')), 'mi'); assert.deepEqual((await lacks(t, readList(text))).map(([n]) => n), ['data/mill.wshard']);
  const next = laid({ 'data/mill.wshard': 'mill', 'site/more.js': 'x' }, (await online(t))!); await send(t, next.out, next.text);
  assert.equal(await (await fetch(`${url}/data/mill.wshard`)).text(), 'mill');
});

test('of two at once only one goes online', async () => {
  const { t } = await place(), a = laid({ 'data/mill.wshard': 'mill' }), b = laid({ 'data/moor.wshard': 'moor' }, null, 'moor');
  await send(t, a.out, a.text); await assert.rejects(send(t, b.out, b.text), /Something else has gone online/);
  // Both have looked already, and the second one's list comes later: the server itself says no.
  assert.equal((await raw(t.port, 'PUT', '/-/list', { ...auth, 'if-match': 'none' }, b.text)).status, 412);
  assert.equal((await raw(t.port, 'PUT', '/-/list', auth, b.text)).status, 428);
});

test('the server refuses what is not right, whoever sends it', async () => {
  const { t, dir } = await place(), port = t.port, { text } = laid({}), none = { ...auth, 'if-match': 'none' };
  for (const [status, method, path, headers, body] of [
    [401, 'GET', '/-/now', {}, ''], [401, 'PUT', `/-/file/${sha('x')}`, { authorization: 'Bearer another key than that' }, 'x'], [421, 'GET', '/', { host: 'example.org' }, ''],
    [422, 'PUT', `/-/file/${sha('x')}`, auth, 'y'], [404, 'PUT', '/-/file/../now', auth, 'y'], [409, 'PUT', '/-/list', none, text], [422, 'PUT', '/-/list', none, '{}'],
    [400, 'POST', '/-/lacks', auth, '["../now"]'], [400, 'POST', '/-/lacks', auth, 'x'], [400, 'POST', '/-/lacks', auth, '{"../now":1}'], [405, 'POST', '/', {}, ''], [404, 'GET', '/__proto__', {}, ''],
  ] as [number, string, string, Record<string, string>, string][]) assert.equal((await raw(port, method, path, headers, body)).status, status, `${method} ${path} ${body.slice(0, 20)}`);
  assert.deepEqual(readdirSync(dir).sort(), ['coming', 'files', 'lists']); assert.deepEqual(['coming', 'files', 'lists'].flatMap((d) => readdirSync(join(dir, d))), []);
  await assert.rejects(shelf(folder(), 0, 'short'), /16 signs/);
});

test('a list with a fault is refused in words', () => {
  const good = JSON.parse(laid({}).text) as Record<string, unknown>, f = { bytes: 1, sha256: PARCEL }, page = { 'site/index.html': f };
  readList(JSON.stringify(good));
  for (const [change, why] of [
    [{ form: 2 }, /a form that/], [{ zone: '../x' }, /names no zone/], [{ parcel: 'x' }, /which parcel/], [{ before: 'x' }, /was before it/], [{ files: [] }, /has no files/], [{ files: {} }, /has no page/],
    [{ files: { ...page, 'site/../../x': f } }, /no place on this server/], [{ files: { ...page, '/etc/x': f } }, /no place/], [{ files: { ...page, 'data/a b': f } }, /no place/],
    [{ files: { ...page, 'data/x': { bytes: -1, sha256: PARCEL } } }, /what is in data\/x/], [{ files: { ...page, 'data/x': { bytes: 1, sha256: 'x' } } }, /what is in/], [{ files: { ...page, 'data/x': null } }, /what is in/],
    [{ files: Object.fromEntries(Array.from({ length: 5001 }, (_, i) => [`data/${i}`, f])) }, /5000 is the most/],
  ] as const) assert.throws(() => readList(JSON.stringify({ ...good, ...change })), why);
  assert.throws(() => readList('null'), /a form that/); assert.throws(() => readList('{'), /isn't JSON/);
});

test('zones that are online may not get lost without a word', () => {
  const list = (zones: Record<string, string>, zone = 'mill'): List => readList(laid(Object.fromEntries(Object.entries(zones).map(([z, t]) => [`data/${z}.wshard`, t])), null, zone).text);
  assert.match(changes(list({ mill: 'a' }), list({ moor: 'b' })).faults.join(), /moor is online, and this world hasn't got it/);
  const newer = list({ mill: 'a', moor: 'new', fell: 'c' }), older = list({ moor: 'b' });
  assert.match(changes(newer, older).faults.join(), /other ones than online now: data\/moor\.wshard\. .*--others "moor"/);
  const { faults, notes } = changes(newer, older, ['moor']);
  assert.deepEqual(faults, []); assert.deepEqual(notes, ['mill would be new.', 'Besides it moor would get another file.', 'Besides it fell would be new.']);
  assert.match(changes(list({ mill: 'a' }), list({ mill: 'b' })).notes.join(), /would be replaced/); assert.match(changes(list({}), null).notes.join(), /Nothing is online/);
});

test('with an older world or page nobody loses anything without a word', () => {
  const of = (files: Record<string, string>): List => readList(laid(files).text);
  const had = { 'data/pier-111111111.wslife': 'people', 'data/pier.wsvoice': 'voices', 'data/rook.wshero': 'rook', 'data/music-pier.m4a': 'tune', 'data/world-111111111.folk': 'pier voice', 'data/names.txt': 'names', 'data/begin.1.bin': 'b', 'site/menu/pier-wide.webp': 'wide', 'site/menu/above-pier.webp': 'above', 'site/menu.js': 'menu', 'site/client_bg.wasm': 'engine', 'data/pier-111111111.tables': 'tables' };
  const before = of(had), after = (more: Record<string, string | undefined>, may?: string[]): ReturnType<typeof changes> => changes(of(Object.fromEntries(Object.entries({ ...had, 'data/mill.wshard': 'mill', ...more }).filter((e): e is [string, string] => e[1] !== undefined))), before, may);
  assert.deepEqual(after({ 'data/world-111111111.folk': undefined, 'data/world-222222222.folk': 'pier voice\nmill', 'data/names.txt': 'more', 'data/begin.1.bin': undefined, 'data/begin.2.bin': 'c', 'site/index.html': 'newer' }), { faults: [], notes: ['mill would be new.'] }, 'what is made anew each time');
  assert.deepEqual(after({ 'data/pier-111111111.wslife': undefined, 'data/pier-222222222.wslife': 'people' }).faults, [], 'the same under another name');
  for (const [name, plain, who] of [['data/pier-111111111.wslife', 'data/pier.wslife', 'pier'], ['data/rook.wshero', 'data/rook.wshero', 'rook'], ['data/music-pier.m4a', 'data/music-pier.m4a', 'pier'], ['data/world-111111111.folk', 'data/world.folk', 'world'], ['site/menu/pier-wide.webp', 'site/menu/pier-wide.webp', 'pier'], ['site/menu/above-pier.webp', 'site/menu/above-pier.webp', 'pier']] as const) {
    const gone = after({ [name]: undefined }).faults; assert.equal(gone.length, 1, name); assert.ok(gone[0]!.includes(`gone with this: ${plain}. `) && gone[0]!.includes(`--others "${who}"`), gone[0]);
    assert.deepEqual(after({ [name]: undefined }, [who]).faults, [], name); assert.deepEqual(after({ [name]: undefined }, ['all']).faults, [], name);
  }
  assert.match(after({ 'data/pier.wsvoice': 'older' }).faults[0]!, /other ones than online now: data\/pier\.wsvoice/);
  // Another engine takes other tables, of every zone. Then a person has to know whether it is the newer one.
  assert.match(after({ 'data/pier-111111111.tables': 'others' }).faults[0]!, /data\/pier\.tables/);
  const engine = after({ 'data/pier-111111111.tables': 'others', 'site/client_bg.wasm': 'another' }); assert.deepEqual(engine.faults, []); assert.match(engine.notes.join(), /with another engine: site\/client_bg\.wasm\. Is it the newer one/);
  assert.match(after({ 'site/menu.js': undefined }).notes.join(), /another one than online now: site\/menu\.js/);
});

test('each zone of the world has its pictures and its thanks in the page, or the folder that brings them', () => {
  const at = folder(), page = join(at, 'page'), world = join(at, 'world'), mill = join(at, 'zones/mill'), put = (path: string, text: string): void => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
  put(join(page, 'credits.txt'), 'CREDITS\n\nours\n'); put(join(page, 'menu/pier.webp'), 'pier'); put(join(world, 'world.json'), JSON.stringify({ shards: ['pier.wshard', 'fell.wshard', 'mill.wshard'] }));
  put(join(mill, 'menu/card.webp'), 'card'); put(join(mill, 'credits.txt'), 'All mine.\n'); record(mill, { slug: 'mill', parcel: PARCEL, cook: '', sdk: '' });
  assert.match(layOut(page, world, [mill], at).faults.join(), /neither the pictures of fell, nor whom it thanks.*--zones/); assert.match(layOut(page, world, [], at).faults.join(), /of fell and mill/);
  put(join(mill, 'credits.txt'), 'All theirs.\n'); assert.match(layOut(page, world, [mill], at).faults.join(), /credits\.txt in .*zones\/mill was changed after/);
  assert.deepEqual(readdirSync(at).sort(), ['page', 'world', 'zones']);
});

test('--go takes only what a trial run of the same wish has laid out', async () => {
  const { t } = await place(), { out, text } = laid({ 'data/mill.wshard': 'mill' }), parcel = join(folder(), 'in.tgz'); writeFileSync(parcel, 'parcel');
  const wish: Wish = { parcel, world: '/w', page: '/p', out, at: '3,-2', again: false }, asked = (w: Wish): string => JSON.stringify([sha('parcel'), w.world, w.page, '', w.at, w.again, '', false, '']);
  await assert.rejects(goOnline(wish, t), /There was no trial run/);
  writeFileSync(join(out, 'list.json'), text); writeFileSync(join(out, 'asked.json'), asked(wish));
  await assert.rejects(goOnline({ ...wish, at: '1,1' }, t), /with other words on the line/); await assert.rejects(goOnline({ ...wish, others: 'all' }, t), /with other words on the line/);
  writeFileSync(parcel, 'a newer parcel'); await assert.rejects(goOnline(wish, t), /for another parcel/); assert.equal(await online(t), null);
  writeFileSync(parcel, 'parcel'); assert.equal((await lacks(t, readList(text))).length, 3); assert.equal(await goOnline(wish, t), idOf(text));
});

test('--go without a trial run stops where a trial run would, and nothing is online', async () => {
  const { t, url } = await place(), at = folder(); mkdirSync(join(at, 'world')); mkdirSync(join(at, 'page')); writeFileSync(join(at, 'in.tgz'), 'no archive');
  const cli = (...more: string[]): Promise<{ code: number | null; text: string }> => new Promise((yes) => {
    const c = spawn(process.execPath, [join(import.meta.dirname, 'zone-online.ts'), join(at, 'in.tgz'), '--world', join(at, 'world'), '--page', join(at, 'page'), '--out', join(at, 'out'), '--to', url, '--no-roads', ...['cook', 'tables', 'ways'].flatMap((p) => [`--${p}`, process.execPath]), ...more], { env: { ...process.env, ZONE_KEY: KEY } }); let text = '';
    for (const s of [c.stdout, c.stderr]) s.on('data', (b: Buffer) => { text += b.toString(); }); c.on('close', (code) => yes({ code, text }));
  });
  const r = await cli('--go'); assert.equal(r.code, 1, r.text); assert.match(r.text, /NOT DONE, and nothing has changed anywhere[^]*This is no hand-in/); assert.doesNotMatch(r.text, /ONLINE:/);
  assert.equal(await online(t), null); assert.deepEqual(readdirSync(at).sort(), ['in.tgz', 'page', 'world']);
  mkdirSync(join(at, 'out')); const full = await cli('--go'); assert.equal(full.code, 1); assert.match(full.text, /There was no trial run in/);
});

test('a trial run with a fault leaves no folder, and nobody\'s folder is written over', async () => {
  const at = folder(), wish: Wish = { parcel: join(at, 'in.tgz'), world: join(at, 'world'), page: join(at, 'page'), out: join(at, 'out'), at: '', again: false }, programs = { cook: '/no', tables: '/no', ways: '/no' };
  mkdirSync(wish.world); writeFileSync(wish.parcel, 'no archive');
  assert.match((await trial(wish, programs, null)).faults[0]!, /This is no hand-in/); assert.deepEqual(readdirSync(at).sort(), ['in.tgz', 'world']);
  mkdirSync(wish.out); writeFileSync(join(wish.out, 'mine'), 'x'); assert.match((await trial(wish, programs, null)).faults[0]!, /is there already/); assert.equal(readFileSync(join(wish.out, 'mine'), 'utf8'), 'x');
  mkdirSync(join(wish.page, 'menu'), { recursive: true }); writeFileSync(join(wish.page, 'menu/mill.webp'), ''); assert.match(layOut(wish.page, wish.world, [join(at, 'mill')], wish.out).faults[0]!, /has the pictures of mill already/);
});

test('a world without the music that its zones name is refused before anything is cooked', () => {
  const at = mkdtempSync(join(tmpdir(), 'mute-'));
  try {
    writeFileSync(join(at, 'world.traits'), 'traits 1\nmusic 90\n'); writeFileSync(join(at, 'pier.traits'), 'traits 1\nmusic 80\n'); writeFileSync(join(at, 'mill.traits'), 'traits 1\n'); writeFileSync(join(at, 'music-pier.m4a'), '');
    assert.deepEqual(mute(at), ['music-roads.m4a']);
  } finally { rmSync(at, { recursive: true, force: true }); }
});
