import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { HOOK, LOUD, QUIET } from "../src/stepper.ts";

/** The hook in a make-believe worker, with an engine that asks for pieces and notes when they come. */
function engine() {
  let time = 1000;
  const later: ((t: number) => void)[] = [], seen: [number, number][] = [], frames: number[] = [];
  class Worker {
    onmessage: ((e: any) => void) | null = null;
    // Answers out of step with the clock, as a real worker does.
    postMessage(m: number[]) { setTimeout(() => this.onmessage!({ data: [m[0], m[1], { byteLength: 1e6 }] }), 5); }
  }
  const self: any = {
    Worker, setTimeout, clearTimeout, Promise, Math, Array, Error, addEventListener() {}, GPUCanvasContext: class { getCurrentTexture() {} },
    performance: { now: () => time }, requestAnimationFrame: (f: (t: number) => void) => { later.push(f); setImmediate(() => { time += 1; later.shift()?.(time); }); return 1; },
  };
  self.self = self;
  vm.runInNewContext(HOOK, self);
  const w = new self.Worker();
  w.onmessage = (e: any) => seen.push([e.data[1], self.performance.now()]);
  const frame = (t: number) => { frames.push(t); self.requestAnimationFrame(frame); };
  frame(0);
  return { s: self.__steps, seen, frames, ask: (ticket: number, tiles = 0) => w.postMessage([1, ticket, 0, ticket, tiles, 0]) };
}

test("the engine sees equal steps, however long each took", async () => {
  const { s, frames } = engine();
  s.hold();
  const from = frames.length;
  for (let i = 0; i < 4; i++) { await s.step(10, false); await new Promise((r) => setTimeout(r, i * 7)); }
  const mine = frames.slice(from);
  assert.deepEqual(mine.map((t, i) => (i ? t - mine[i - 1] : 10)), [10, 10, 10, 10]);
});

test("a delivery holds each piece until line and unpacking are done with it, one after the other", async () => {
  const { s, seen, ask } = engine();
  s.hold();
  s.delivery = { wire: 10e6, unpack: 100e6 };
  const from = s.clock;
  ask(1); ask(2); ask(3, 4);
  for (let i = 0; i < 30; i++) await s.step(10, false);
  // A page of 1 MB: 4 ms of latency, 41 ms on the line, 10 ms to unpack. The next waits for the line. Tiles take 60 ms there.
  assert.deepEqual([...s.came.map((p: any) => Math.round(p.came - from))], [55, 96, 156]);
  // They reach the engine just before the first frame after that.
  assert.deepEqual(seen.map(([ticket, t]) => [ticket, Math.ceil((t - from) / 10)]), [[1, 5], [2, 9], [3, 15]]);
});

test("without a delivery pieces come at once, and letting go hands over what was held back", async () => {
  const { s, seen, ask } = engine();
  ask(1);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(seen.length, 1);
  s.hold();
  s.delivery = { wire: 1, unpack: 1 };
  ask(2);
  await s.step(10, false);
  assert.equal(seen.length, 1);
  s.release();
  s.hold();                                    // or the make-believe engine flies for ever
  assert.deepEqual(seen.map(([t]) => t), [1, 2]);
});

test("while the clock is held the page counts as hidden, so it doesn't load itself anew, and afterwards it tells the truth again", () => {
  class Document { get hidden() { return false; } }
  const page: any = { document: new Document(), Object };
  const hidden = () => vm.runInNewContext("document.hidden", page);
  // Held twice in a row, and let go without having been held: neither may stop a flight.
  for (const [say, is] of [[LOUD, false], [QUIET, true], [QUIET, true], [LOUD, false], [LOUD, false]] as const) {
    vm.runInNewContext(say, page);
    assert.equal(hidden(), is);
  }
});
