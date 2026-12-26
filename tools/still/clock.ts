// The card's own clock, read by clock.c: how fast it ran since the last look, and for how much of the time it was awake.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

/** Compiles clock.c once, into out/, which git doesn't keep. */
function program(): string {
  const source = join(import.meta.dirname, 'clock.c'), folder = join(import.meta.dirname, '../../out/still');
  const file = join(folder, `clock-${createHash('sha256').update(readFileSync(source)).digest('hex').slice(0, 12)}`);
  if (existsSync(file)) return file;
  mkdirSync(folder, { recursive: true });
  execFileSync('clang', ['-O1', '-Wall', '-o', `${file}.${process.pid}`, source, '-framework', 'CoreFoundation', '-framework', 'IOKit', '-lIOReport'], { stdio: 'inherit' });
  renameSync(`${file}.${process.pid}`, file);
  return file;
}

/** The card's clock. `lap` says how it was since the last lap. */
export function clock() {
  const reader = spawn(program(), [], { stdio: ['pipe', 'pipe', 'inherit'] }), lines = createInterface({ input: reader.stdout })[Symbol.asyncIterator]();
  reader.stdin.on('error', () => { /* it has ended, and `lap` says so */ });
  const lap = async (): Promise<{ awake: number; mhz: number }> => {
    reader.stdin.write('\n');
    const line = await lines.next();
    if (line.done) throw new Error("the card's clock can't be read");
    const [awake, mhz] = line.value.split(' ').map(Number) as [number, number];
    return { awake, mhz };
  };
  return { lap, end: () => { reader.stdin.end(); } };
}
