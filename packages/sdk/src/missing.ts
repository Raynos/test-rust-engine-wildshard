/**
 * Files that a zone's code asks for and doesn't get. Code that was a game before often goes on without one: it prints a
 * line, or not even that, and puts something plainer there. A build must not, so every miss is noted where the file is read.
 */
import child from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ZoneError } from './errors.ts';

/** What the system or a package looks for by itself. */
const NOT_OURS = /^\/(usr|etc|proc|sys|lib|opt)\/|[\\/]node_modules[\\/]/;
let missed: Set<string> | null = null;
/** Notes that something was asked for and isn't there. */
export function miss(what: string): void { if (missed && !NOT_OURS.test(what)) missed.add(what); }

type Call = (...args: any[]) => any;
/** Notes every file that can't be read until the returned call. Within another watch it adds to that one. */
export function watchFiles(): () => void {
  if (missed) return () => {};
  missed = new Set();
  const undo: (() => void)[] = [], name = (p: unknown): string => (p instanceof URL ? fileURLToPath(p) : String(p));
  const swap = (on: object, key: string, make: (before: Call) => Call): void => {
    const all = on as Record<string, Call>, before = all[key];
    all[key] = make(before); undo.push(() => { all[key] = before; });
  };
  const gone = (e: unknown): boolean => ['ENOENT', 'EACCES', 'EISDIR', 'ENOTDIR'].includes((e as { code?: string } | null)?.code ?? '');
  swap(fs, 'readFileSync', (read) => function (this: unknown, ...a) { try { return read.apply(this, a); } catch (e) { if (gone(e)) miss(name(a[0])); throw e; } });
  swap(fs.promises, 'readFile', (read) => async function (this: unknown, ...a) { try { return await read.apply(this, a); } catch (e) { if (gone(e)) miss(name(a[0])); throw e; } });
  swap(fs, 'readFile', (read) => function (this: unknown, ...a) {
    const done = a.at(-1) as Call;
    return read.apply(this, [...a.slice(0, -1), (e: unknown, ...rest: unknown[]) => { if (e && gone(e)) miss(name(a[0])); done(e, ...rest); }]);
  });
  // Rooms are read out of their pinned commit, with `git show <commit>:<path>`.
  swap(child, 'execFileSync', (run) => function (this: unknown, ...a) {
    try { return run.apply(this, a); } catch (e) { const list = Array.isArray(a[1]) ? a[1].map(String) : [], at = list.indexOf('show'); if (a[0] === 'git' && at >= 0) miss(`${list.at(-1)} (git, in ${list[list.indexOf('-C') + 1] ?? '.'})`); throw e; }
  });
  syncBuiltinESMExports();
  return () => { for (const step of undo.reverse()) step(); syncBuiltinESMExports(); missed = null; };
}

/** Ends the build if something wasn't found, unless the zone named it with `mayMiss`. Returns those as losses. */
export function checkMissed(allowed: ReadonlyMap<string, string>): string[] {
  const losses: string[] = [], faults: string[] = [], used = new Set<string>();
  for (const what of [...(missed ?? [])].sort()) {
    const path = what.replace(/ \(git, in .*$/, ''), named = [...allowed].find(([p]) => path === p || path.endsWith(`/${p}`) || path.endsWith(`:${p}`));
    if (named) { used.add(named[0]); losses.push(`${named[0]} isn't there: ${named[1]}`); } else faults.push(what);
  }
  if (faults.length) {
    throw new ZoneError(`${faults.length} file${faults.length > 1 ? 's' : ''}`, `not found while the zone was built, and its code went on without: ${faults.slice(0, 12).join(', ')}${faults.length > 12 ? ` and ${faults.length - 12} more` : ''}`,
      "put them there (is the room's folder beside this copy of the repository?), or say zone.mayMiss('path', 'why') if the zone is right without one");
  }
  return losses;
}
