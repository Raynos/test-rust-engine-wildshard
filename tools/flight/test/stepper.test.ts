import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { HOOK, LOUD, QUIET } from "../src/stepper.ts";

/** The hook in a make-believe worker, with an engine that asks for pieces and notes when they come. */
function engine() {
  let time = 1000;
  const later: ((t: number) => void)[] = [], seen: [number, number][] = [], frames: number[] = [];
  class Worker {
    #hears: ((e: any) => void) | null = null;
    // On the prototype, as in a browser: the hook has to stay in front of whatever the engine sets here.
    get onmessage() { return this.#hears; }
    set onmessage(f) { this.#hears = f; }
    // Answers out of step with the clock, as a real worker does. The two short notes get no answer.
    answers = true;
    hear(e: any) { this.#hears?.(e); }
    postMessage(m: number[]) { if (m.length > 3 && this.answers) setTimeout(() => this.#hears?.({ data: [m[0], m[1], { byteLength: 1e6 }] }), 5); }
  }
  const self: any = {
    Worker, setTimeout, clearTimeout, Promise, Math, Array, Error, addEventListener() {}, GPUCanvasContext: class { getCurrentTexture() {} },
    performance: { now: () => time }, requestAnimationFrame: (f: (t: number) => void) => { later.push(f); setImmediate(() => { time += 1; later.shift()?.(time); }); return 1; },
  };
  self.self = self;
  vm.runInNewContext(HOOK, self);
  const hears = (e: any) => seen.push([e.data[1], self.performance.now()]), w = new self.Worker();
  w.onmessage = hears;
  const frame = (t: number) => { frames.push(t); self.requestAnimationFrame(frame); };
  frame(0);
  return {
    s: self.__steps, seen, frames, hears, say: (m: unknown[], to = w) => to.postMessage(m), worker: () => new self.Worker(),
    ask: (ticket: number, tiles = 0, rank = 0) => w.postMessage([1, ticket, 0, ticket, tiles, 0, rank]),
  };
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

/** What the engine says to its loaders, read in its own source: the parts of each question, and of the two short notes about one. */
function said() {
  const read = (file: string) => readFileSync(new URL(`../../../crates/client/src/${file}`, import.meta.url), "utf8");
  const split = (text: string) => text.split(",").map((p) => p.trim()).filter(Boolean), world = read("world.rs"), loaders = read("loaders.rs");
  const questions = [...world.matchAll(/let ask = Array::of(\d)\(([^;]*?)\);([\s\S]*?)self\.loaders\.ask\(/g)].map(([, n, first, rest]) => {
    const parts: string[] = split(first!);
    assert.equal(parts.length, Number(n));
    for (const [, at, what] of rest!.matchAll(/ask\.set\((\d), ([^;]*)\);/g)) parts[Number(at)] = what!;
    return Array.from(parts, (p) => p ?? "");
  });
  const notes = Object.fromEntries(["sooner", "give_up"].map((name) => {
    const body = loaders.slice(loaders.indexOf(`pub fn ${name}(`)), m = /Array::of(\d)\(([^;]*?)\)(?:\)|;)/.exec(body.slice(0, body.indexOf("\n    }\n")));
    assert.ok(m, `Loaders::${name} no longer sends an Array::of…`);
    return [name, split(m[2]!)];
  }));
  return { questions, notes, asks: world.split("self.loaders.ask(").length - 1 };
}

test("the hook knows every question by the shape that the engine gives it", async () => {
  const { questions, notes, asks } = said();
  assert.ok(asks > 0 && questions.length === asks, `${asks} places ask the loaders, and this test can read ${questions.length} of them`);
  for (const q of questions) {
    assert.match(q[0]!, /turn/); assert.match(q[1]!, /ticket/);
    if (q[6]) assert.match(q[6], /rank/);
  }
  assert.ok(questions.some((q) => /tiles/.test(q[4]!) && /near/.test(q[5]!)), "no question says in its fifth part how many tiles it wants, and in its sixth how near");
  assert.deepEqual([notes.sooner!.length, notes.give_up!.length], [3, 2]);
  assert.match(notes.sooner![2]!, /rank/);
  for (const n of Object.values(notes)) { assert.match(n[0]!, /turn/); assert.match(n[1]!, /ticket/); }
  // Each of them, as long as it is there, has to wait for a line that is never done.
  for (const q of questions) {
    const { s, seen, say } = engine();
    s.hold(); s.delivery = { wire: 1, unpack: 1 };
    say(Array.from(q, (_, i) => i + 1));
    await s.step(10, false);
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual([seen.length, s.asks.length], [0, 1], `a question of ${q.length} parts goes past the hook: ${q.join(", ")}`);
  }
});

test("what is wanted most goes first, a new rank counts, and what is given up takes no time on the line", async () => {
  const { s, seen, ask, say } = engine();
  s.hold(); s.delivery = { wire: 10e6, unpack: 100e6 };
  ask(1, 0, 5); ask(2, 0, 3); ask(3, 0, 1); ask(4, 0, 0);
  say([1, 1, -1]); say([1, 4]);
  for (let i = 0; i < 20; i++) await s.step(10, false);
  assert.deepEqual(seen.map(([ticket]) => ticket).filter((t) => t !== 4), [1, 3, 2]);
  assert.deepEqual([...s.came.map((p: any) => p.what)], [1, 3, 2]);
});

test("each loader hears its own answers, also one that is asked before the engine listens to it", async () => {
  const { s, seen, say, worker, hears } = engine(), others: number[] = [], again = worker();
  s.hold(); s.delivery = { wire: 10e6, unpack: 100e6 };
  say([1, 7, 0, 7, 0, 0, 0]);
  // It starts in another one's place: the questions first, and only then the listener. The old one never answers.
  say([1, 8, 0, 8, 0, 0, 0], again);
  again.onmessage = (e: any) => others.push(e.data[1]);
  await s.step(10, false);
  assert.deepEqual([seen.length, others.length, s.asks.length], [0, 0, 2]);
  for (let i = 0; i < 20; i++) await s.step(10, false);
  assert.deepEqual([seen.map(([t]) => t), others, s.asks.length], [[7], [8], 0]);
  again.onmessage = hears;
  say([1, 9, 0, 9, 0, 0, 0], again);
  for (let i = 0; i < 20; i++) await s.step(10, false);
  assert.deepEqual(seen.map(([t]) => t), [7, 9]);
});

test("loaders share their work: an answer may come from another one than was asked, and of two only the first counts", async () => {
  const { s, seen, say, worker, hears } = engine(), [asked, helps] = [worker(), worker()] as any[];
  // This one says nothing itself. The one that helps was never asked anything, and the engine only listens to it.
  asked.answers = false; asked.onmessage = hears; helps.onmessage = hears;
  s.hold(); s.delivery = { wire: 10e6, unpack: 100e6 };
  say([1, 7, 0, 7, 0, 0, 0], asked);
  const from = Date.now();
  for (const after of [5, 10]) setTimeout(() => helps.hear({ data: [1, 7, { byteLength: 1e6 }] }), after);
  await s.step(10, false);
  assert.deepEqual([seen.length, s.asks.length, s.slow], [0, 1, 0]);
  for (let i = 0; i < 10; i++) await s.step(10, false);
  assert.deepEqual([seen.map(([t]) => t), s.came.length, s.asks.length, s.slow], [[7], 1, 0, 0]);
  assert.ok(Date.now() - from < 1000, "it waited for an answer that was there");
});
