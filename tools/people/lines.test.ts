import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { connect, createServer, type AddressInfo } from 'node:net';
import { test } from 'node:test';
import { comes, homeOf, HOMES } from './lines.ts';

/** What a page sends first when it wants the line of people. */
const PEOPLE = 'GET /live HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n', FILE = 'GET /data/a.tables HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: keep-alive\r\n\r\n';

test('nothing comes before what was sent before it, and a lost piece holds up all behind it', () => {
  const chances = [.9, 0, .001, 0, .9, 0], when = comes({ way: 50, more: 0, lost: 1 }, () => chances.shift()!);
  assert.deepEqual([when(0), when(10), when(20)], [50, 260, 260]);
});

test('what goes through a home comes whole, in order and late, both ways', async () => {
  const server = createServer((s) => s.pipe(s)); await new Promise<void>((g) => server.listen(0, '127.0.0.1', g));
  const home = await homeOf({ way: 30, more: 10, lost: 5 }, (server.address() as AddressInfo).port), sent = Buffer.concat([Buffer.from(PEOPLE), Buffer.from(Array.from({ length: 200_000 }, (_, i) => i * 7 % 251))]), from = performance.now();
  try {
    const got = await new Promise<Buffer>((done, no) => {
      const s = connect(home.port, '127.0.0.1'), parts: Buffer[] = []; let first = 0;
      s.on('data', (b) => { first ||= performance.now() - from; parts.push(b); }); s.on('error', no); s.on('end', () => { assert.ok(first >= 60, `${first} ms there and back`); done(Buffer.concat(parts)); });
      for (let i = 0; i < sent.length; i += 9_000) s.write(sent.subarray(i, i + 9_000)); s.end();
    });
    assert.ok(got.equals(sent), `${got.length} of ${sent.length}`);
  } finally { home.close(); server.close(); }
});

test('each home says a whole line', () => { for (const [name, l] of Object.entries(HOMES)) assert.ok(l.way > 0 && l.more >= 0 && l.lost >= 0 && l.lost < 10, name); });

test('the line of people is late and whole, and a file comes at once', async () => {
  const sent = randomBytes(24 << 20), server = createServer((s) => { s.once('data', () => s.end(sent)); });
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  try {
    for (const home of ['wifi', 'mobile']) for (const [first, late] of [[PEOPLE, true], [FILE, false]] as const) {
      const line = await homeOf(HOMES[home]!, (server.address() as AddressInfo).port);
      try {
        const from = performance.now(); let heard = 0;
        const got = await new Promise<Buffer>((done, no) => { const all: Buffer[] = []; connect(line.port, '127.0.0.1').on('data', (b) => { heard ||= performance.now() - from; all.push(b); }).on('end', () => done(Buffer.concat(all))).on('error', no).write(first); });
        assert.ok(got.equals(sent), `${home}: ${got.length} of ${sent.length} bytes came, and not in the order they were sent`);
        assert.equal(heard >= 2 * HOMES[home]!.way, late, `${home}, ${late ? 'people' : 'a file'}: the first piece after ${heard.toFixed(1)} ms`);
      } finally { line.close(); }
    }
  } finally { server.close(); }
});
