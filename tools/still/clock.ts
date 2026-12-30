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
  const start = () => {
    const reader = spawn(program(), [], { stdio: ['pipe', 'pipe', 'inherit'] });
    reader.stdin.on('error', () => { /* it has ended, and `lap` says so */ });
    return { reader, lines: createInterface({ input: reader.stdout })[Symbol.asyncIterator]() };
  };
  let { reader, lines } = start(), fresh = true;
  const lap = async (): Promise<{ awake: number; mhz: number }> => {
    reader.stdin.write('\n');
    let line = await lines.next();
    if (line.done && fresh) {
      // Right after another run the counter may stand still for a moment: once more in five seconds.
      console.log("the card's clock stood still, once more in 5 s");
      await new Promise((f) => setTimeout(f, 5_000));
      ({ reader, lines } = start());
      reader.stdin.write('\n');
      line = await lines.next();
    }
    fresh = false;
    if (line.done) throw new Error("the card's clock can't be read");
    const [awake, mhz] = line.value.split(' ').map(Number) as [number, number];
    return { awake, mhz };
  };
  return { lap, end: () => { reader.stdin.end(); } };
}
