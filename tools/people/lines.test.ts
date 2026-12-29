import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { connect, createServer, type AddressInfo } from 'node:net';
import { test } from 'node:test';
import { comes, homeOf, HOMES } from './lines.ts';

test('nothing comes before what was sent before it, and a lost piece holds up all behind it', () => {
  const chances = [.9, 0, .001, 0, .9, 0], when = comes({ way: 50, more: 0, lost: 1 }, () => chances.shift()!);
  assert.deepEqual([when(0), when(10), when(20)], [50, 260, 260]);
});

test('what goes through a home comes whole, in order and late, both ways', async () => {
  const server = createServer((s) => s.pipe(s)); await new Promise<void>((g) => server.listen(0, '127.0.0.1', g));
  const home = await homeOf({ way: 30, more: 10, lost: 5 }, (server.address() as AddressInfo).port), sent = Buffer.from(Array.from({ length: 200_000 }, (_, i) => i * 7 % 251)), from = performance.now();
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

test('a large file comes over a line as it was sent, byte for byte', async () => {
  const sent = randomBytes(24 << 20), server = createServer((s) => { s.end(sent); });
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  try {
    for (const home of ['wifi', 'mobile']) {
      const line = await homeOf(HOMES[home]!, (server.address() as AddressInfo).port);
      try {
        const got = await new Promise<Buffer>((done, no) => { const all: Buffer[] = []; connect(line.port, '127.0.0.1').on('data', (b) => all.push(b)).on('end', () => done(Buffer.concat(all))).on('error', no); });
        assert.ok(got.equals(sent), `${home}: ${got.length} of ${sent.length} bytes came, and not in the order they were sent`);
      } finally { line.close(); }
    }
  } finally { server.close(); }
});
