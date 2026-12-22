// Run after the native recorder and wasm build from the repository root.
import { readFileSync } from "node:fs";
import { Worker, isMainThread } from "node:worker_threads";
import { gzipSync } from "node:zlib";
import { performance } from "node:perf_hooks";

if (isMainThread) {
  new Worker(new URL(import.meta.url));
} else {
  const root = process.env.CARGO_TARGET_DIR || "target-rapier";
  const bytes = readFileSync(root + "/wasm32-unknown-unknown/release/examples/replay.wasm");
  // Remove custom sections (names, DWARF and producer metadata).
  const sections = [bytes.subarray(0, 8)];
  for (let i = 8; i < bytes.length;) {
    const begin = i;
    const id = bytes[i++];
    let length = 0, shift = 0;
    do {
      length |= (bytes[i] & 127) << shift;
      shift += 7;
    } while (bytes[i++] & 128);
    i += length;
    if (id) sections.push(bytes.subarray(begin, i));
  }
  const stripped = Buffer.concat(sections);
  console.log("stripped", stripped.length, "gzip", gzipSync(stripped).length);
  const { instance: { exports: w } } = await WebAssembly.instantiate(stripped);
  const data = readFileSync(root + "/data.bin");
  const record = readFileSync(root + "/frames.bin");
  const dst = w.input(data.length / 4);
  new Uint8Array(w.memory.buffer, dst, data.length).set(data);
  const initial = w.memory.buffer.byteLength;
  console.log("wasm bytes", bytes.length, "gzip", gzipSync(bytes).length, "fixed", w.load());
  function stats(times) {
    times.sort((a, b) => a-b);
    const at = p => times[Math.floor((times.length-1)*p)].toFixed(2);
    return "us p50/p99/max " + [at(.5), at(.99), at(1)].join("/") +
      " mean " + (times.reduce((x,y) => x+y)/times.length).toFixed(2);
  }
  const times = [];
  for (let pass = 0; pass < 8; pass++) {
    let start;
    for (let i = 0; i < 900; i++) {
      const t = performance.now();
      start = w.walk(i);
      if (pass) times.push(1000*(performance.now()-t));
    }
    const got = Buffer.from(w.memory.buffer, start, record.length);
    if (!record.equals(got)) {
      const j = record.findIndex((x, i) => got[i] !== x);
      throw Error("first difference frame " + Math.floor(j/40) + " byte " + j%40);
    }
  }
  console.log("900 frames identical", stats(times), "memory growth", w.memory.buffer.byteLength-initial);
  for (const speed of [45, 100, 500]) {
    w.reset();
    w.load();
    const times = [], busy = [];
    let missing = 0, answers = 0;
    for (let i = 0; i < 3600; i++) {
      const start = performance.now();
      const n = w.stream(i, speed);
      const us = 1000*(performance.now()-start);
      times.push(us);
      if (n & 255) busy.push(us);
      answers += n & 255;
      missing += n >> 8;
    }
    console.log(speed, "m/s", stats(times), "busy", stats(busy), "answers", answers,
      "short", w.short(), "unready", missing, "over 1ms", times.filter(x => x>1000).length);
  }
}
