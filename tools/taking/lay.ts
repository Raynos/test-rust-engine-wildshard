// Lays out a page and a world as they go online: the page with the pictures and the thanks of the zones that were taken in, then `prepare.ts`, and
// then the two that look at the result. All of these are the tools that a release of ours uses.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { ROOT, run, wrong } from './run.ts';
import type { Entry } from './list.ts';
import { asTaken } from './taken.ts';

/** Makes `out/site` and `out/data`. `zones`: the folders of zones that were taken in, each called like its zone. */
export function layOut(page: string, world: string, zones: readonly string[], out: string): { faults: string[]; notes: string[] } {
  // Twice the same thanks otherwise, and maybe the older ones.
  const twice = zones.map((z) => basename(z)).filter((z) => existsSync(join(page, 'menu', `${z}.webp`)));
  if (twice.length) return { faults: [`The page in ${page} has the pictures of ${twice.join(' and ')} already. Take the one that web/build.sh makes without MORE_ZONES.`], notes: [] };
  const odd = zones.flatMap((z) => asTaken(z).faults); if (odd.length) return { faults: odd, notes: [] };
  const part = mkdtempSync(join(out, '.page-'));
  try {
    const own = join(part, 'page'), names = join(part, 'before.json'); cpSync(page, own, { recursive: true });
    // Names go by what is in a file, so without a release before it the same file still gets the same one. What stays of the list before is up to list.ts.
    writeFileSync(names, JSON.stringify({ release: 0, page: '', files: {}, zones: {} }));
    const tool = (name: string, ...args: string[]) => run(process.execPath, [join(ROOT, 'tools/pages', name), ...args], ROOT, { NAMES_BEFORE: names });
    const pictures = wrong(run('/bin/bash', [join(ROOT, 'web/zones.sh'), own, ...zones], ROOT), "The zones' pictures and thanks don't go into the page"); if (pictures) return { faults: [pictures], notes: [] };
    // zones.sh puts in pictures and thanks together. `asked.ts` doesn't miss them for a zone that the menu shows as not done yet, and nobody else would say it.
    const { shards } = JSON.parse(readFileSync(join(world, 'world.json'), 'utf8')) as { shards: string[] }, bare = shards.map((s) => s.replace('.wshard', '')).filter((z) => !existsSync(join(own, 'menu', `${z}.webp`)));
    if (bare.length) return { faults: [`The page has neither the pictures of ${bare.join(' and ')}, nor whom ${bare.length > 1 ? 'they thank' : 'it thanks'}. If somebody else made ${bare.length > 1 ? 'them' : 'it'}, name the folder where take.ts has put it: --zones. Else take the page of today's web/build.sh.`], notes: [] };
    const laid = tool('prepare.ts', own, world, 'world', out), no = wrong(laid, "It can't be laid out"); if (no) return { faults: [no], notes: [] };
    const [site, data] = [join(out, 'site'), join(out, 'data')], looked = [tool('asked.ts', site, data, 'world'), tool('lean.ts', site, data)];
    return { faults: looked.map((r) => wrong(r, "What was laid out isn't right")).filter((w) => w !== undefined), notes: laid.said.split('\n').filter((l) => l.startsWith('no ')) };
  } finally { rmSync(part, { recursive: true, force: true }); }
}

/** Each file of a layout with its sum, under the name that a list has for it. */
export function filesOf(out: string): Record<string, Entry> {
  const all = (at: string): string[] => readdirSync(join(out, at), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(`${at}/${e.name}`) : [`${at}/${e.name}`]));
  return Object.fromEntries([...all('site'), ...all('data')].filter((n) => !n.endsWith('/.DS_Store')).map((n) => { const b = readFileSync(join(out, n)); return [n, { bytes: b.byteLength, sha256: createHash('sha256').update(b).digest('hex') }]; }));
}
