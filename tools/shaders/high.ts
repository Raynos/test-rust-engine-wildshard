// Whether a zone's shaders are in high graphics what they were, to the byte, and how much shorter they are in low ones:
//
//   node tools/shaders/high.ts <the pack before> <the new pack>
//   node tools/shaders/high.ts <pack>              its texts beside themselves: none of them changes without a mark of high()
//
// It reads the packs' texts and nothing else. Exits with 1 if any text is another one in high graphics, or is gone or new.
import { basename } from 'node:path';
import { readPack } from '../../packages/sdk/src/read.ts';
import { forGraphics } from '../../packages/sdk/src/graphics.ts';

const [before, after = before] = process.argv.slice(2);
if (!before || process.argv.length > 4) throw new Error('Usage: high.ts <the pack before> [the new pack]');
const texts = (path: string): Map<string, string> => new Map(readPack(path).pack.shaders.map((s) => [s.name, s.wgsl]));
const was = texts(before), now = after === before ? was : texts(after);
let others = 0, less = 0;
for (const name of new Set([...was.keys(), ...now.keys()])) {
  const old = was.get(name), text = now.get(name);
  if (old === undefined || text === undefined) { others++; console.log(`  ${name}: ${old === undefined ? 'new' : 'gone'}`); continue; }
  const [dear, cheap] = [false, true].map((low) => forGraphics(text, low));
  if (dear !== forGraphics(old, false)) { others++; console.log(`  ${name}: ANOTHER TEXT in high graphics`); }
  if (dear !== cheap) { less++; console.log(`  ${name}: ${dear.length} characters in high graphics, ${cheap.length} in low ones`); }
}
console.log(`${basename(after)}: ${now.size} shaders, ${now.size && !others ? 'all the same in high graphics' : `${others} not the same in high graphics`}, ${less} do less in low ones`);
process.exit(others ? 1 : 0);
