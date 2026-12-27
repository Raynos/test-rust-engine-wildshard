// Do two releases fit together, so that a page of the one gets in at a server of the other? docs/network.md has what follows from it.
//
//   node tools/people/release.ts <commit of the release before> [commit, else the files as they are here]
//
// The number is the one of crates/net/build.rs: a print over the names and the whole text of crates/net and crates/physics, comments too.
// Exit 0: they fit, and the server may stay. Exit 3: another release, so the server has to change right before the page.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '../..'), net = 'crates/net', FOLDERS = ['src', '../physics/src'];
const git = (...a: string[]) => execFileSync('git', a, { cwd: root, maxBuffer: 1 << 28 });

/** Name as build.rs has it, and the text. In the order of a sorted list of paths, which goes by their parts. */
function files(commit?: string): [string, Buffer][] {
  const all = FOLDERS.flatMap((folder) => {
    const from = join(net, folder);
    const found = commit ? git('ls-tree', '-r', '--name-only', commit, '--', from).toString().trim().split('\n')
      : readdirSync(join(root, from), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(root, join(e.parentPath, e.name)));
    return found.filter((f) => f.endsWith('.rs')).map((f): [string, Buffer] => [`${folder}/${relative(from, f)}`, commit ? git('show', `${commit}:${f}`) : readFileSync(join(root, f))]);
  });
  const parts = (s: string) => s.split('/');
  return all.sort(([a], [b]) => { const [p, q] = [parts(a), parts(b)]; for (let i = 0; ; i++) { if (p[i] === q[i]) { if (p[i] === undefined) return 0; continue; } return p[i] === undefined || (q[i] !== undefined && Buffer.compare(Buffer.from(p[i]!), Buffer.from(q[i]!)) < 0) ? -1 : 1; } });
}
/** `net::RELEASE` of a commit, or of the files here. */
export function release(commit?: string): number {
  let print = 0x811c9dc5;
  for (const [name, text] of files(commit)) for (const b of [Buffer.from(name), text]) for (const x of b) print = Math.imul(print ^ x, 0x01000193) >>> 0;
  return print;
}

if (import.meta.main) {
  const [before, now] = process.argv.slice(2);
  if (!before) throw new Error('Usage: release.ts <commit of the release before> [commit]');
  const [a, b] = [release(before), release(now)];
  console.log(`${before}: ${a}\n${now ?? 'here'}: ${b}`);
  console.log(a === b ? 'They fit: the server may stay, and pages of both meet.' : 'Another release: first the server, right after it the page.');
  process.exitCode = a === b ? 0 : 3;
}
