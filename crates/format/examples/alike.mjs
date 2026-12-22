// node alike.mjs <alike.wasm> <list>...: opens the packs of each list in WebAssembly and writes <list>.hashes.
import { readFileSync, writeFileSync } from "node:fs";

const [wasm, ...lists] = process.argv.slice(2);
const code = await WebAssembly.compile(readFileSync(wasm));
for (const list of lists) {
  const { exports } = await WebAssembly.instantiate(code);
  const bytes = readFileSync(list);
  const at = exports.room(bytes.length);
  new Uint8Array(exports.memory.buffer).set(bytes, at);
  const out = exports.hashes(at, bytes.length);
  const count = new DataView(exports.memory.buffer).getUint32(out, true);
  writeFileSync(`${list}.hashes`, new Uint8Array(exports.memory.buffer, out + 4, count * 16));
}
