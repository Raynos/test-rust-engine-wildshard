// Do two releases fit together, so that a page of the one gets in at a server of the other? docs/network.md has what follows from it.
//
//   node tools/people/release.ts <commit of the release before> [commit, else the files as they are here] [--heroes <its world.traits> <the new one>]
//
// The number is the one of crates/net/build.rs: a print over the names and the whole text of crates/net and crates/physics, comments too.
// With --heroes the list of whom one can be is compared as well: a page with another list isn't let in either. Without it, nothing is said of that.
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

/** Whom one can be, and which zone stands where: what stands before the first zone, as crates/net/src/heroes.rs reads it. */
export function heroes(traits: string): string[] {
  const lines = traits.split(/\r?\n/), end = lines.findIndex((l) => l.startsWith('zone '));
  return (end < 0 ? lines : lines.slice(0, end)).filter((l) => /^(hero|grid) /.test(l)).map((l) => l.replace(/^hero /, '').trim()).filter(Boolean);
}

if (import.meta.main) {
  const words = process.argv.slice(2), at = words.indexOf('--heroes'), lists = at < 0 ? [] : words.splice(at).slice(1);
  const [before, now] = words;
  if (!before || (at >= 0 && lists.length !== 2)) throw new Error('Usage: release.ts <commit of the release before> [commit] [--heroes <its world.traits> <the new one>]');
  const [a, b] = [release(before), release(now)];
  console.log(`${before}: ${a}\n${now ?? 'here'}: ${b}`);
  const [was, is] = lists.map((f) => heroes(readFileSync(f, 'utf8'))), same = was?.join('\n') === is?.join('\n');
  if (!same) { const people = (l: string[]) => l.filter((h) => !h.startsWith('grid ')), [a, b] = [people(was!), people(is!)]; console.log(a.join('\n') === b.join('\n') ? 'another grid: zones stand in other cells' : `other heroes: ${a.length} before, ${b.length} now`); }
  console.log(a === b && same ? 'They fit: the server may stay, and pages of both meet.' : 'Another release: first the server, right after it the page.');
  process.exitCode = a === b && same ? 0 : 3;
}
