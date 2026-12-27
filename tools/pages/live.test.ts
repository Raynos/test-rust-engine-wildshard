// The worker that holds the line to the server, `web/live.js`, with a stand-in for the server and for the clock: how soon it tries again, what it writes
// down for the player's eyes, and that whoever comes back to the page doesn't wait. docs/network.md has the numbers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';

const SCRIPT = readFileSync(join(import.meta.dirname, '../../web/live.js'), 'utf8');
const [CAME, STOP, NOBODY, WHY, STATE, TRIES, NEXT, SINCE, CAUSE, LATENCY, SPREAD, CALL, BEAT] = [0, 2, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const ASK = 3, ANSWER = 130, NEWS = 129;

/** All time in here is made: `go(ms)` lets it pass, and `sleep(ms)` too, but without any timer, as on a locked phone. */
async function line(chance = 0.5) {
  let now = 1_000_000, sockets: Socket[] = [], timers: { at: number; every?: number; go: () => void; id: number }[] = [], ids = 0, closed = false;
  class Socket {
    at = now; sent: Uint8Array[] = []; bufferedAmount = 0; shut = false; onopen?: () => void; onmessage?: (e: { data: ArrayBuffer }) => void; onclose?: (e: { code: number }) => void;
    constructor() { sockets.push(this); }
    send(b: ArrayBufferView | ArrayBuffer) { this.sent.push(new Uint8Array(b instanceof ArrayBuffer ? b.slice(0) : b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))); }
    close() { this.shut = true; }
    says(kind: number, bytes = 13, more: (v: DataView) => void = () => {}) { const v = new DataView(new ArrayBuffer(bytes)); v.setUint8(0, kind); more(v); this.onmessage?.({ data: v.buffer as ArrayBuffer }); }
    opens() { this.onopen?.(); this.says(NEWS); }
  }
  const counters = new Int32Array(new SharedArrayBuffer(80)), at = (i: number) => Atomics.load(counters, i);
  const self: any = { close: () => { closed = true; }, location: { href: 'http://x/' } }, math = Object.create(Math, { random: { value: () => chance } });
  class MadeDate extends Date { static override now() { return now; } }
  const timer = (go: () => void, ms: number, every?: number) => { timers.push({ at: now + Math.max(0, ms), every, go, id: ++ids }); return ids; };
  vm.runInNewContext(SCRIPT, { self, WebSocket: Socket, Atomics, Uint8Array, DataView, ArrayBuffer, Date: MadeDate, Math: math, performance: { timeOrigin: 0, now: () => now }, setTimeout: (go: () => void, ms = 0) => timer(go, ms), setInterval: (go: () => void, ms: number) => timer(go, ms, ms), clearTimeout: (id: number) => { timers = timers.filter((t) => t.id !== id); } });
  await self.onmessage({ data: { counters, times: new Float64Array(32), lengths: new Int32Array(32), mine: new Uint8Array(256), news: new Uint8Array(32 * 64), name: new Uint8Array(8), place: 64, says: 4, ask: ASK, answer: ANSWER, tick: 50, hello: new Uint8Array(1), server: 'PEOPLE_SERVER=wss://people.example.org/live' } });
  const go = (ms: number, talks?: () => void) => {
    for (const until = now + ms; ;) {
      const t = timers.filter((t) => t.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!t) { now = until; return; }
      now = Math.max(now, t.at);
      if (t.every) t.at = now + t.every; else timers = timers.filter((o) => o !== t);
      t.go();
      talks?.();
    }
  };
  /** Lets the server talk every 500 ms. */
  const talk = (ms: number) => { for (let i = 0; i < ms; i += 500) { go(500); last().says(NEWS); } };
  const last = () => sockets.at(-1)!;
  return { counters, at, go, talk, last, sockets, sleep: (ms: number) => { now += ms; }, now: () => now, call: () => Atomics.add(counters, CALL, 1), closed: () => closed };
}

test('a cut line is tried again soon, then more and more seldom, and it is written down', async () => {
  const l = await line();
  assert.equal(l.at(STATE), 1);
  l.last().opens();
  assert.deepEqual([l.at(STATE), l.at(CAME)], [2, 1]);
  l.talk(3000);
  l.last().onclose!({ code: 1006 });
  assert.deepEqual([l.at(STATE), l.at(TRIES), l.at(CAUSE), l.at(NEXT) - (l.now() | 0), l.at(SINCE)], [3, 0, 2, 250, l.now() | 0]);
  const waits: number[] = [];
  for (let i = 0; i < 9; i++) {
    const from = l.now(), n = l.sockets.length;
    while (l.sockets.length === n) l.go(10);
    waits.push(l.last().at - from);
    l.last().onclose!({ code: 1006 });
  }
  assert.deepEqual(waits, [250, 500, 1000, 2000, 4000, 8000, 16000, 30000, 30000]);
  assert.equal(l.at(TRIES), 9);
  l.go(30_000);
  l.last().opens();
  assert.deepEqual([l.at(STATE), l.at(TRIES), l.at(CAUSE), l.at(LATENCY)], [2, 0, 0, -1]);
});

test('silence of 5 s is a loss, and whoever is there but slow to open gets 10 s', async () => {
  const l = await line();
  l.go(9000);
  assert.equal(l.sockets.length, 1, 'given up while it was opening');
  l.last().opens();
  l.go(4900);
  assert.equal(l.at(STATE), 2);
  l.go(300);
  assert.deepEqual([l.at(STATE), l.at(CAUSE)], [3, 1]);
});

test('back on the page it is tried at once, not after half a minute', async () => {
  const l = await line();
  l.last().opens();
  l.last().onclose!({ code: 1006 });
  for (let i = 0; i < 9; i++) { l.go(30_000); if (l.at(STATE) === 1) l.last().onclose!({ code: 1006 }); }
  l.go(1000);
  const n = l.sockets.length;
  assert.equal(l.at(STATE), 3);
  l.call();
  l.go(60);
  assert.equal(l.sockets.length, n + 1);
  assert.deepEqual([l.at(STATE), l.at(TRIES)], [1, 0]);
  // Several things say so at once: that is one try.
  l.call(); l.go(60); l.call(); l.go(60);
  assert.equal(l.sockets.length, n + 1);
});

test('a line that a phone has cut in its sleep is noticed after a second and a half', async () => {
  for (const says of [true, false]) {
    const l = await line();
    l.last().opens();
    l.talk(5000);
    l.sleep(600_000);
    if (says) l.call();
    const back = l.now();
    while (l.sockets.length === 1 && l.now() < back + 20_000) l.go(10);
    assert.ok(l.last().at - back <= 1900, `${says}: ${l.last().at - back} ms`);
    // One that lives says something within that time, and stays.
    const well = await line();
    well.last().opens();
    well.sleep(600_000);
    if (says) well.call();
    well.go(400);
    well.talk(5000);
    assert.equal(well.sockets.length, 1);
  }
});

test('one that hung while it was opening is begun anew', async () => {
  const l = await line();
  l.sleep(20_000);
  l.call();
  l.go(60);
  assert.deepEqual([l.sockets.length, l.sockets[0]!.shut], [2, true]);
});

test('the server says why: another release, full, it starts again, sent away', async () => {
  for (const [code, why, cause, wait] of [[4001, 1, 2, 60_000], [4002, 2, 2, 30_000], [4003, 0, 3, 1000], [1008, 0, 4, 30_000], [1009, 0, 4, 30_000]] as const) {
    const l = await line();
    l.last().opens();
    l.last().onclose!({ code });
    assert.deepEqual([l.at(WHY), l.at(NOBODY), l.at(CAUSE), l.at(NEXT) - (l.now() | 0)], [why, why ? 1 : 0, cause, wait], String(code));
    // The tries that come to nothing while it starts don't change why.
    l.go(wait);
    l.last().onclose!({ code: 1006 });
    assert.equal(l.at(CAUSE), cause);
    l.go(60_000);
    l.last().opens();
    assert.deepEqual([l.at(WHY), l.at(NOBODY), l.at(CAUSE)], [0, 0, 0]);
  }
});

test('the way there and back is the shortest of the last five, and none when nobody answers', async () => {
  const l = await line();
  l.last().opens();
  const answers = (ms: number) => { const asked = l.last().sent.filter((b) => b[0] === ASK).at(-1)!, sent = new DataView(asked.buffer).getFloat64(1, true); l.sleep(l.now() > sent + ms ? 0 : sent + ms - l.now()); l.last().says(ANSWER, 13, (v) => v.setFloat64(5, sent, true)); };
  for (const ms of [90, 48, 70, 95, 60]) { l.go(130); answers(ms); }
  assert.ok(l.at(LATENCY) >= 48 && l.at(LATENCY) <= 130, String(l.at(LATENCY)));
  assert.ok(l.at(SPREAD) < 90);
  for (let i = 0; i < 6; i++) { l.go(500); l.last().says(NEWS); }
  assert.equal(l.at(LATENCY), -1);
});

test('it counts for as long as it lives, and ends when the engine can\'t read the server', async () => {
  const l = await line();
  l.last().opens();
  l.go(1000);
  assert.ok(l.at(BEAT) >= 19);
  Atomics.store(l.counters, STOP, 1);
  l.go(60);
  assert.deepEqual([l.at(WHY), l.at(NOBODY), l.at(STATE), l.closed()], [1, 1, 4, true]);
});
