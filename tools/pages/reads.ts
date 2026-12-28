// Which source files can the program `phone --tiles-fit` depend on? Prints them with git's sums, for publish.sh: the same list means
// the same answer for the same zones.
//
//   node tools/pages/reads.ts <commit>
//
// From crates/client/src/bin/phone.rs along every path that begins with crate::, client:: or super::, and all of each crate of ours
// that one of these files names. Rust knows no other way from one file to another, so the list may be too long, but not too short.
import { execFileSync } from 'node:child_process';
import { basename, join } from 'node:path';

const root = join(import.meta.dirname, '../..');
/** The files that are read, by their paths. `files`: every path of the commit; `read`: what stands in one. */
export function reads(files: string[], read: (path: string) => string, from = 'crates/client/src/bin/phone.rs'): string[] {
  const own = files.filter((f) => /^crates\/client\/src\/.*\.rs$/.test(f) && !f.includes('/bin/') && basename(f) !== 'lib.rs');
  const crates = new Set(files.map((f) => /^crates\/([^/]+)\/Cargo\.toml$/.exec(f)?.[1]).filter((c): c is string => !!c && c !== 'client'));
  const seen = new Set<string>(), whole = new Set<string>(), todo = [from];
  for (let f = todo.pop(); f; f = todo.pop()) {
    if (seen.has(f)) continue;
    seen.add(f);
    const text = read(f).replace(/\/\/.*/g, ''), names = new Set<string>();
    for (const [, one] of text.matchAll(/\b(?:crate|client|super|self)::(\w+)/g)) names.add(one!);
    for (const [, many] of text.matchAll(/\b(?:crate|client|super|self)::\{([^;]*?)\};/g)) for (const [w] of many!.matchAll(/\w+/g)) names.add(w);
    todo.push(...own.filter((p) => names.has(basename(p, '.rs')) || names.has(p.split('/').at(-2)!)));
    for (const [w] of text.matchAll(/\b\w+(?=::)/g)) if (crates.has(w)) whole.add(w);
  }
  // A crate of ours brings the crates of ours that its Cargo.toml names, also under another name (`touch` is physics).
  for (const c of whole) for (const [w] of read(`crates/${c}/Cargo.toml`).matchAll(/\w+/g)) if (crates.has(w)) whole.add(w);
  for (const [, as, is] of read('crates/client/Cargo.toml').matchAll(/^(\w+) = \{ package = "(\w+)"/gm)) if (whole.has(as!) || [...seen].some((f) => read(f).includes(`${as}::`))) whole.add(is!);
  return [...new Set([...seen, 'crates/client/src/lib.rs', 'crates/client/Cargo.toml', 'Cargo.toml', 'Cargo.lock', 'rust-toolchain.toml', ...files.filter((f) => whole.has(f.split('/')[1]!) && f.startsWith('crates/'))])].sort();
}

if (import.meta.main) {
  const commit = process.argv[2];
  if (!commit) throw new Error('Usage: reads.ts <commit>');
  const git = (...a: string[]) => execFileSync('git', a, { cwd: process.env.REPO ?? root, encoding: 'utf8', maxBuffer: 1 << 28 });
  const sums = new Map(git('ls-tree', '-r', commit, '--', 'crates', 'Cargo.toml', 'Cargo.lock', 'rust-toolchain.toml').trim().split('\n').map((l) => [l.split('\t')[1]!, l] as const));
  const kept = new Map<string, string>(), read = (p: string) => kept.get(p) ?? (kept.set(p, git('show', `${commit}:${p}`)), kept.get(p)!);
  for (const f of reads([...sums.keys()], read)) console.log(sums.get(f) ?? (() => { throw new Error(`${f} isn't in ${commit}`); })());
}
