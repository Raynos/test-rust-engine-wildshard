// The server of `wshard look`: it gives out one zone and the page, to this computer alone.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { heroOf } from '../src/hero-code.ts';
import { encodeHero, JOINTS } from '../src/hero.ts';
import { addressOf, at, heroSays, ONLY_HERE, part, serve, viewIn, type Shown } from '../src/look.ts';

async function within(files: Record<string, string>, look: (shown: Shown, top: string) => Promise<void> | void): Promise<void> {
  const top = mkdtempSync(join(tmpdir(), 'look-'));
  try {
    for (const [name, text] of Object.entries({ 'page/index.html': '<p>page', 'page/credits.txt': 'CREDITS\n', 'repo/out/mill.wshard': '0123456789', 'repo/mill/zone.ts': 'secret', ...files })) { mkdirSync(dirname(join(top, name)), { recursive: true }); writeFileSync(join(top, name), text); }
    await look({ page: join(top, 'page'), folder: join(top, 'repo/mill'), out: join(top, 'repo/out'), slug: 'mill' }, top);
  } finally { rmSync(top, { recursive: true, force: true }); }
}
/** Not `fetch`, which puts an address right before it asks, and lets nobody choose the name of the host. */
const ask = (address: string, path: string, headers: Record<string, string> = {}, method = 'GET'): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> => new Promise((ok, no) => {
  const { hostname, port } = new URL(address), q = http.request({ hostname, port, path, method, headers }, (a) => { let body = ''; a.on('data', (d) => { body += d; }); a.on('end', () => ok({ status: a.statusCode!, body, headers: a.headers })); }); q.on('error', no); q.end();
});

test('the page gets this zone, its people, its pictures and its thanks', () => within({ 'repo/out/mill.wslife': 'l', 'repo/out/mill.traits': 't', 'repo/out/heroes/miller.wshero': 'h', 'repo/mill/music-mill.m4a': 'm', 'repo/mill/menu/above.webp': 'a', 'repo/mill/credits.txt': 'All mine.\n' }, (shown, top) => {
  assert.deepEqual(at('/', shown), { file: join(top, 'page/index.html') });
  assert.deepEqual(at('/data/mill.wshard', shown), { file: join(top, 'repo/out/mill.wshard') });
  assert.deepEqual(at('/data/miller.wshero', shown), { file: join(top, 'repo/out/heroes/miller.wshero') });
  assert.deepEqual(at('/data/music-mill.m4a', shown), { file: join(top, 'repo/mill/music-mill.m4a') });
  assert.deepEqual(at('/menu/above-mill.webp', shown), { file: join(top, 'repo/mill/menu/above.webp') });
  assert.deepEqual(at('/data/mill.folk', shown), { text: 'mill\n' });
  writeFileSync(join(top, 'repo/out/mill.wsvoice'), 'v'); assert.deepEqual(at('/data/mill.folk', shown), { text: 'mill voice\n' });
  assert.deepEqual(at('/credits.txt', shown), { text: 'All mine.\n\nCREDITS\n' });
}));

test('nothing else of this computer is given out', () => within({ 'repo/out/other.wshard': 'x', 'repo/out/mill.wspack': 'x', 'outside.txt': 'x' }, (shown, top) => {
  symlinkSync(join(top, 'outside.txt'), join(top, 'page/link.txt'));
  for (const path of ['/data/other.wshard', '/data/mill.wspack', '/data/mill.folk', '/zone.ts', '/../repo/mill/zone.ts', '/data/../../mill/zone.ts', '/data/..%2fmill/zone.ts', '/menu/zone.ts', '/link.txt', '//etc/passwd', '/.git', 'index.html', '']) assert.equal(at(path, shown), undefined, path);
}));

test('it answers this computer only, with what keeps the page here', () => within({}, async (shown) => {
  const served = await serve(shown);
  try {
    assert.match(served.address, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    const page = await ask(served.address, '/?zone=mill');
    assert.deepEqual([page.status, page.body, page.headers['content-security-policy'], page.headers['cross-origin-opener-policy'], page.headers['cross-origin-embedder-policy']], [200, '<p>page', ONLY_HERE, 'same-origin', 'require-corp']);
    assert.equal((await ask(served.address, '/', { host: 'mill.example' })).status, 403);
    assert.equal((await ask(served.address, '/', {}, 'POST')).status, 405);
    assert.equal((await ask(served.address, '/../repo/mill/zone.ts')).status, 404);
    const some = await ask(served.address, '/data/mill.wshard', { range: 'bytes=2-4' }); assert.deepEqual([some.status, some.body, some.headers['content-range']], [206, '234', 'bytes 2-4/10']);
    assert.equal((await ask(served.address, '/data/mill.wshard', { range: 'bytes=10-' })).status, 416);
    assert.deepEqual(served.asked.map((q) => q.status), [200, 403, 405, 404, 206, 416]);
    await assert.rejects(serve(shown, Number(new URL(served.address).port)), /Something else listens on port/);
  } finally { await served.close(); }
}));

test('it says what of the zone\'s hero shows only online, or that they are not made yet', () => within({ 'repo/out/heroes/broken.wshero': 'h', 'repo/out/beside.wshero': 'h' }, (shown) => {
  assert.equal(heroSays(shown, 'traits 1\n'), undefined);
  assert.match(heroSays(shown, 'traits 1\nhero miller Miller\n')!, /^NOT SEEN: miller\.wshero isn't there yet\. Make it with `npx wshard hero mill\/heroes\/miller\.ts`$/);
  assert.match(heroSays(shown, 'traits 1\nhero broken Miller\n')!, /^NOT SEEN: .*broken\.wshero can't be read/);
  // Straight in out/ counts too: the preview's server and the hand-in both look there.
  assert.match(heroSays(shown, 'traits 1\nhero beside Miller\n')!, /^NOT SEEN: .*beside\.wshero can't be read/);
  const still = { name: 'idle', seconds: 1, loops: true, speed: 0, moments: [Float32Array.from(JOINTS.flatMap(() => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]))] }, made = (names: string[]): void => writeFileSync(join(shown.out, 'heroes/miller.wshero'), encodeHero(heroOf({
    name: 'Miller', bones: JOINTS.map((name, i) => ({ name, joint: [0, i / 10, 0], ...(i ? { parent: i - 1 } : {}) })), levels: [0, 1, 2, 3].map(() => Uint32Array.of(0, 1, 2)), moves: names.map((name) => ({ ...still, name })),
    corners: { position: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), normal: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1), uv: new Float32Array(6), bones: new Uint8Array(12), weights: Float32Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0), colour: new Float32Array(12), stuff: new Float32Array(9), kind: new Uint16Array(3) },
  })));
  made(['idle', 'swim', 'tread']); assert.match(heroSays(shown, 'traits 1\nhero miller Miller\n')!, /show only online: glide, hover, dive\. Here one walks or falls instead\.$/);
  made(['idle', 'swim', 'tread', 'glide', 'hover', 'dive']); assert.equal(heroSays(shown, 'traits 1\nhero miller Miller\n'), undefined);
}));

test('no rule for the page names anybody but its own server', () => assert.doesNotMatch(ONLY_HERE, /https?:|wss?:|\*/));

test('parts of a file, the view, and the address', () => {
  assert.deepEqual([part('bytes=0-3', 10), part('bytes=8-20', 10), part('bytes=-3', 10), part('bytes=4-', 10), part('bytes=9-3', 10), part('lines=1-2', 10), part(undefined, 10)], [[0, 3], [8, 9], [7, 9], [4, 9], null, undefined, undefined]);
  assert.deepEqual(viewIn('traits 1\nview 1 2.5 -3 0.4 -0.1\n'), [1, 2.5, -3, .4, -.1]); assert.equal(viewIn('traits 1\nview 1 2 x 4 5\n'), undefined);
  const shown = { page: '', folder: '', out: '', slug: 'mill' };
  assert.equal(addressOf('http://127.0.0.1:1/', shown, 'traits 1\n'), 'http://127.0.0.1:1/?zone=mill&hero=0');
  assert.equal(addressOf('http://127.0.0.1:1/', shown, 'traits 1\nhero miller Miller\n'), 'http://127.0.0.1:1/?zone=mill&hero=miller');
});
