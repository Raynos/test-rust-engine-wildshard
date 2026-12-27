// Whether a `.wsvoice` that lies beside a zone is one that this engine reads. `crates/format/src/voice.rs` has its layout: a head of
// 256 bytes, then 48 bytes for each chunk, which begin with its name.
import { existsSync, readFileSync } from 'node:fs';

const HEAD = 256, ENTRY = 48, MAGIC = 'WSVOICE1';

/** What is wrong with the voices in this file, in one sentence and with what to do. Nothing: it is fine, or there are none. */
export function voiceFault(file: string, zone: string): string | undefined {
  if (!existsSync(file)) return undefined;
  const b = readFileSync(file), again = `Fix: make it again, npx wshard voice ${zone} --from <the folder of recordings>`;
  if (b.length < HEAD || b.toString('latin1', 0, 8) !== MAGIC) return `${file} is no file of voices.\n  ${again}`;
  const chunks = Array.from({ length: Math.min(b.readUInt32LE(24), 64) }, (_, i) => b.toString('latin1', HEAD + i * ENTRY, HEAD + i * ENTRY + 4));
  return chunks.includes('SAID') ? undefined : `${file} was made by an older cook, and the engine refuses it: nobody there would have a voice.\n  ${again}`;
}
