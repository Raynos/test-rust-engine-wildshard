// How the tools in here call our own programs, and what they say to whoever runs them.
import { spawnSync } from 'node:child_process';
import { chmodSync, constants, copyFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '../..');
/** Longer than this no zone of ours cooks, by far. */
const MINUTES = 40;

/** `no`: it refused what it was given, and says why. `broke`: it was called wrongly, or didn't come to an end by itself. */
export interface Ran { ended: 'yes' | 'no' | 'broke'; said: string }

/** One of our programs in a folder. It gets names of files and never their text, no shell sees them, and it hears nothing of the settings of
 *  whoever runs this: a cook that is told something by them would make another file. */
export function run(program: string, args: readonly string[], cwd: string, more: Readonly<Record<string, string>> = {}): Ran {
  const r = spawnSync(program, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, timeout: MINUTES * 60_000, env: { PATH: '/usr/bin:/bin', ...more } });
  const why = r.error ? ((r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? `it wasn't done after ${MINUTES} minutes` : r.error.message) : r.signal ? `it was ended by ${r.signal}` : r.status! > 1 ? `it ended with ${r.status}` : '';
  return { ended: r.status === 0 ? 'yes' : r.status === 1 && !r.error ? 'no' : 'broke', said: [r.stdout, r.stderr, why].map((t) => t?.trimEnd()).filter(Boolean).join('\n').trim() };
}
/** What is wrong, if a program didn't say yes. One that broke off is no judgement of the zone, but nothing goes on then either. */
export function wrong(r: Ran, no: string): string | undefined {
  if (r.ended === 'yes') return undefined;
  return r.ended === 'no' ? `${no}:\n${r.said}` : `One of our programs broke off, so nobody knows yet whether this is right (${no}):\n${r.said}`;
}
/** What is allowed but dear. */
export const warned = (r: Ran): string[] => r.said.split('\n').filter((l) => l.startsWith('WARNING: ')).map((l) => l.slice(9));

/** A copy that costs no room on a disk that can do it. Node's own way to ask for that has made full copies on a Mac. It can be written over,
 *  whatever the first one allows: finished worlds are kept so that nobody can. */
export function clone(from: string, to: string): void {
  if (process.platform !== 'darwin' || spawnSync('/bin/cp', ['-c', from, to]).status !== 0) copyFileSync(from, to, constants.COPYFILE_FICLONE);
  chmodSync(to, 0o644);
}

/** Lines of one text, letters of a line, and texts of a list that are shown. A person has to find the end of it. */
const LINES = 40, LONG = 400, TEXTS = 60;
/** Signs that nobody sees, or that turn the letters behind them round. The same list as `is_hidden` in crates/hero/src/strict.rs, but for tabs, which a
 *  list of thanks may have. The two that join or part letters are no fault: some languages are written with them. */
// eslint-disable-next-line no-control-regex
export const HIDDEN = /[\0-\x08\x0b-\x1f\x7f-\x9f\u00ad\u061c\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff\ufff9-\ufffb\ufffd\u{e0000}-\u{e007f}]/u;
const EACH = new RegExp(HIDDEN, 'gu');
/** A text that may have words of a stranger in it, for a terminal. What isn't seen is written out: such signs could wipe out a line, or write
 *  "TAKEN" where it doesn't stand. Only line breaks stay, and `say` and `quoted` put something before each line. */
export function legible(text: string, lines = LINES): string {
  const all = text.replace(EACH, (c) => `\\x${c.codePointAt(0)!.toString(16).padStart(2, '0')}`).split('\n');
  return [...all.slice(0, lines).map((l) => (l.length > LONG ? `${l.slice(0, LONG)}... and ${l.length - LONG} letters more` : l)), ...(all.length > lines ? [`... and ${all.length - lines} lines more`] : [])].join('\n');
}
/** Somebody else's text as a whole, with a bar before each line. */
export const quoted = (text: string): string => legible(text, 1000).split('\n').map((l) => `| ${l}`).join('\n');
/** A list with its title, or nothing. */
export const say = (title: string, all: readonly string[]): void => { if (all.length) console.log(`${title}\n${[...all.slice(0, TEXTS), ...(all.length > TEXTS ? [`and ${all.length - TEXTS} more`] : [])].map((l) => `  - ${legible(l).replaceAll('\n', '\n    ')}`).join('\n')}`); };
/** Ends the program with the error's text, and without the lines of code that Node would show with it. */
export const whole = <T>(work: Promise<T>): Promise<T> => work.catch((e: unknown) => { console.error(legible((e as Error).message)); process.exit(1); });
/** Our own program of this name, or where somebody says that it is. */
export function programAt(name: string, given: string | undefined): string {
  const p = resolve(given ?? join(ROOT, 'target-stream/release', name));
  if (!existsSync(p)) { console.error(`There is no ${p}. Build it, or say where it is with --${name}.`); process.exit(2); }
  return p;
}
