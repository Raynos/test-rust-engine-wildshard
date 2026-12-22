// Times the brain in WebAssembly under node, which has Chrome's engine:
//   cargo build --release -p stream --example wasm_time --target wasm32-unknown-unknown 
//   node crates/stream/examples/wasm_time.mjs <target folder>/wasm32-unknown-unknown/release/examples/wasm_time.wasm
import { readFileSync } from 'node:fs';

const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {});
const { start, before, update, after, memory } = instance.exports;
const flights = ['long flight', 'dive from 16 km', 'corner dive', 'diagonal', 'skim then dive', 'sudden reversals', 'between nine floors'];

for (const which of (process.argv[3] ?? '2,5,6').split(',').map(Number)) {
  const run = start(which);
  const size = memory.buffer.byteLength;
  const times = [];
  let pages = 0;
  for (let done = 0; !done; ) {
    done = before(run);
    const t = performance.now();
    update(run);
    times.push(performance.now() - t);
    pages = Math.max(pages, after(run));
  }
  // The first seconds fill an empty pool and warm up the compiler; skip them.
  const t = times.slice(600).sort((a, b) => a - b);
  const at = (q) => (t[Math.floor((t.length - 1) * q)] * 1000).toFixed(0);
  const mean = (t.reduce((a, b) => a + b, 0) / t.length) * 1000;
  console.log(
    `${flights[which]}: ${t.length} frames, ${pages} pages; us a frame: mean ${mean.toFixed(0)}, median ${at(0.5)}, p99 ${at(0.99)}, p99.9 ${at(0.999)}, worst ${at(1)}; ` +
      `memory ${(size / 1048576).toFixed(0)} -> ${(memory.buffer.byteLength / 1048576).toFixed(0)} MiB with the imitation world and host`,
  );
}
