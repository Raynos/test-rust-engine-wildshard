import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { openLine, through } from "../src/line.ts";
import { goals, type LoadReport } from "../src/load.ts";
import { calm, heaviest, less, most, usual } from "../src/whole.ts";

test("a line hands on every byte, counts them, and keeps its speed over several connections", async () => {
  const body = Buffer.alloc(300_000, 7), site = createServer((_, r) => { r.setHeader("Content-Length", body.length); r.end(body); });
  await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(site.address() as AddressInfo).port}/x?y=1`, get = async (u: string) => Buffer.from(await (await fetch(u)).arrayBuffer());
  try {
    const fast = (await openLine(url, { mbit: null, latency: 0 }))!;
    assert.match(fast.url, /\/x\?y=1$/);
    assert.ok((await get(fast.url)).equals(body));
    assert.ok(fast.bytes() > 300_000 && fast.bytes() < 301_000, `${fast.bytes()}`);
    fast.close();
    const slow = (await openLine(url, { mbit: 16, latency: 20 }))!, from = performance.now();
    const both = await Promise.all([get(slow.url), get(slow.url)]), ms = performance.now() - from;
    assert.ok(both.every((b) => b.equals(body)));
    assert.ok(ms >= 300 && ms < 1500, `600 kB at 16 Mbit/s take 300 ms and the way there, not ${ms.toFixed(0)}`);
    slow.close();
    const busy = (await openLine(url, { mbit: null, latency: 0, busy: 2 }))!, of = (p: string) => fetch(busy.url.replace("/x?y=1", p)).then((r) => r.status);
    assert.deepEqual([await of("/a"), await of("/b"), await of("/b"), await of("/b"), await of("/x"), await of("/x")], [200, 503, 200, 200, 200, 200], "each file once, and never the page itself");
    assert.deepEqual(busy.refused, ["/b"]);
    busy.close();
  } finally { site.close(); site.closeAllConnections(); }
  assert.equal(await openLine("https://example.org/", { mbit: 50, latency: 30 }), null, "nothing can stand before a page of the internet");
});
test("a line that has been idle doesn't catch up", () => {
  assert.equal(through(1000, 0, 125_000, 1), 2000);
  assert.equal(through(1000, 5000, 125_000, 1), 6000);
});
test("memory: the most, the usual, and what Chrome took before", () => {
  const s = [[0, 1, 1, 1], [1, 9, 1, 1], [2, 2, 5, 1], [3, 3, 2, 1]].map(([at, gpu, page, rest]) => ({ at, gpu, page, rest }));
  assert.equal(most(s, 0, 9)!.at, 1);
  assert.equal(most(s, 2, 9)!.at, 2);
  assert.equal(most(s, 8, 9), null);
  assert.deepEqual(usual(s, 1, 3), { gpu: 3, page: 2, rest: 1 });
  assert.deepEqual(less({ gpu: 5, page: 4, rest: 3 }, { gpu: 1, page: 1, rest: 3 }), { gpu: 4, page: 3, rest: 0 });
});
test("the goals stand beside the numbers, and what nobody measured isn't met", () => {
  const load = (seconds: number, until: number | null) => ({ from: 0, to: 0, up: true, seconds, state: "running", why: "", pids: [1, 1] as [number, number], console: [], gpuBusy: 0, phases: [], until, all: until });
  const b = (n: number) => ({ gpu: n * 1e6, page: 0, rest: 0 }), empty = { ms: 0, at: 0, load: 1 };
  const r = { loads: [load(4, 50e6), load(6, 40e6)].map((l) => ({ ...l, thread: empty, card: empty })), small: { mbit: null, latency: 0, busy: 0, slower: 1 }, flight: "", whole: { before: b(9), loading: b(1600), rest: b(1400), settled: true, flying: null, after: null, kinds: [] } } satisfies Pick<LoadReport, "loads" | "small" | "flight" | "whole">;
  const row = (rows: string[], what: string) => rows.find((l) => l.includes(what))!.replaceAll(/\s+/g, " ");
  const now = goals(r);
  assert.match(row(now, "until you fly"), /50 MB \| 60 MB \| yes/);
  assert.match(row(now, "| Until you fly"), /in turns \| 5 s \| NO/, "the slowest load counts, and nobody is told how slow");
  assert.match(row(now, "most while loading"), /1600 MB \| 1500 MB \| NO/);
  assert.match(row(now, "Memory at rest "), /1400 MB \| 1500 MB \| yes/);
  assert.match(row(now, "most in flight"), /- \| 1500 MB \| \|/);
  const small = goals({ ...r, small: { mbit: 50, latency: 30, busy: 0, slower: 4 } });
  assert.match(row(small, "| Until you fly"), /in turns \| 12 s \| yes/);
  assert.match(row(small, "Memory at rest "), /1400 MB \| 1000 MB \| NO/);
  assert.ok(now.filter((l) => l.startsWith("|")).every((l) => l.length <= 80));
});
test("a stack sample names what the main thread was in", () => {
  const text = `Analysis of sampling
Call graph:
    70 Thread_1   DispatchQueue_9: other
    + 70 wait  (in libsystem)  + 1  [0x1]
    80 Thread_2   DispatchQueue_1: com.apple.main-thread  (serial)
    + 80 start  (in dyld) + 7184  [0x18f]
    +   60 ???  (in Google Chrome Framework)  load address 0x1 + 0x2  [0x3]
    +   ! 60 ???  (in Google Chrome Framework)  load address 0x1 + 0x9  [0x4]
    +   !   50 -[MTLHeap newBuffer]  (in Metal) + 80  [0x5]
    +   20 idle  (in libsystem) + 8  [0x6]
    90 Thread_3
`;
  assert.deepEqual(heaviest(text), ["start (dyld)", "(Google Chrome Framework)", "-[MTLHeap newBuffer] (Metal)"]);
  assert.deepEqual(heaviest("nothing"), []);
});

test("the empty Chrome counts as standing still only when its last three readings agree", () => {
  const of = (...mb: number[]) => mb.map((m, i) => ({ at: i, gpu: m * 5e5, page: m * 5e5, rest: 0 }));
  assert.equal(calm(of(260, 260)), false);
  assert.equal(calm(of(275, 612, 260, 262)), false);
  assert.equal(calm(of(612, 268, 260, 262)), true);
  assert.equal(calm(of(275, 270, 264)), false);
});
