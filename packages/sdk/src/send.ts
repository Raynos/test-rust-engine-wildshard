// `wshard hand-in <zone>`: checks a zone, builds and cooks it, and puts what a world needs of it into one file. It sends nothing.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { fitsWorld } from './fits-world.ts';
import { bareWebp, BESIDE, foldersIn, FORM, MADE_LATER, openHandIn, PICTURES, refusedName, writeHandIn } from './hand-in.ts';
import { HOME, isPacked, program } from './kit.ts';
import { readPack } from './read.ts';
import { findZone, repoRoot } from './run.ts';

/** What `wshard new` writes into credits.txt, until its author does. */
export const TO_WRITE = 'TO WRITE:';
const sdkVersion = (): string => (JSON.parse(readFileSync(join(HOME, isPacked ? 'package.json' : 'packages/sdk/package.json'), 'utf8')) as { version: string }).version;
const mb = (n: number): string => (n < 1e5 ? `${n.toLocaleString('en-US')} bytes` : `${(n / 1e6).toFixed(1)} MB`);

/** `run` runs another command of this program, with what it says on the screen, and gives its exit code. */
export function handIn(target: string, run: (...args: string[]) => number): number {
  const { folder, file } = findZone(target), root = repoRoot(folder), out = join(root, 'out'), cook = program('cook', root);
  if (!cook.path) throw new Error(`A hand-in has the cooked zone in it, and there is no cook: ${cook.why}.\n  Fix: use a system that the kit has a cook for, or say where one is with WSHARD_COOK`);
  if (run('check', file) || run('build', file)) { console.error('Nothing was made to hand in: see above.'); return 1; }

  // The zone says its slug while it is built, and its folder may be called otherwise. The pack that was just written is the newest one.
  const slug = newest(out), at = (ending: string): string => join(out, `${slug}.${ending}`), open = readPack(at('wspack'));
  const faults: string[] = [], notes: string[] = [], files = new Map<string, Uint8Array>();
  const { faults: unfit, notes: said } = fitsWorld(open); faults.push(...unfit); notes.push(...said);

  // Beside the pack: all that this form knows, and nothing is left out without a word.
  for (const e of BESIDE) if (existsSync(at(e))) files.set(`${slug}.${e}`, readFileSync(at(e)));
  for (const name of readdirSync(out).filter((n) => n.startsWith(`${slug}.`)).sort()) {
    const ending = name.slice(slug.length + 1);
    if (MADE_LATER.includes(ending)) notes.push(`out/${name} stays here: whoever puts the world together makes it anew`);
    else if (ending.startsWith('travel.')) notes.push(`out/${name} stays here: a zone has one version`);
    else { const why = refusedName(name, slug); if (why) faults.push(`out/${why}. Take it out of the folder if it isn't of this zone`); }
  }

  // Pictures and thanks lie with the zone's source.
  for (const path of PICTURES) {
    if (!existsSync(join(folder, path))) { notes.push(`${path} is missing: ${path.includes('above') ? 'the map shows a plain square' : 'the menu shows only the name'}`); continue; }
    try { files.set(path, bareWebp(readFileSync(join(folder, path)))); } catch (e) { faults.push(`${path}: ${(e as Error).message}`); }
  }
  if (existsSync(join(folder, 'menu'))) for (const n of readdirSync(join(folder, 'menu'))) if (!n.startsWith('.') && !(PICTURES as readonly string[]).includes(`menu/${n}`)) faults.push(refusedName(`menu/${n}`, slug)!);
  const credits = existsSync(join(folder, 'credits.txt')) ? readFileSync(join(folder, 'credits.txt'), 'utf8') : '';
  if (!credits.trim() || credits.includes(TO_WRITE)) faults.push(`credits.txt isn't written yet: name every picture, model, sound and text that you didn't make, with who made it, where it is from and its licence. If there is none, say that all of it is yours`);
  else files.set('credits.txt', Buffer.from(credits));

  // Whom and what the zone names in its own words has to come along.
  const traits = existsSync(at('traits')) ? readFileSync(at('traits'), 'utf8') : '', has = (path: string, places: string[], what: string): void => {
    const from = places.find((p) => existsSync(p));
    if (from) files.set(path, readFileSync(from)); else faults.push(`${path} is missing: ${what}. It belongs in ${places.map((p) => relative(root, p) || p).join(' or ')}`);
  };
  for (const [, name] of traits.matchAll(/^hero (\S+)/gm)) has(`${name}.wshero`, [join(out, 'heroes', `${name}.wshero`), join(out, `${name}.wshero`), join(folder, 'heroes', `${name}.wshero`)], `the zone says zone.hero('${name}')`);
  if (/^music /m.test(traits)) {
    const name = `music-${slug}.m4a`;
    has(name, [join(folder, name), join(out, name), join(out, 'music', name)], 'the zone says zone.music(...)');
    if (!credits.includes(name)) faults.push(`credits.txt says nothing of ${name}: name it there, with who made it, where it is from and its licence`);
  }

  // Nothing of the author's own computer goes along.
  const mine = [...new Set([homedir(), root, folder, tmpdir(), HOME.replace(/[\\/]$/, '')])];
  for (const [path, b] of files) { const found = foldersIn(b, mine); if (found.length) faults.push(`${path} holds a folder of this computer, ${found[0]}: take it out of the names and texts of the zone`); }

  const proof = spawnSync(cook.path, ['check', at('wshard')], { encoding: 'utf8', maxBuffer: 1 << 26 }), told = proof.stdout.split('\n').filter(Boolean);
  if (proof.status !== 0) faults.push(`the cook's own check fails: ${(proof.stderr || proof.stdout || String(proof.error?.message)).trim()}`);
  notes.push(...told.filter((l) => l.startsWith('WARNING: ')).map((l) => l.slice(9)));

  const list = (title: string, lines: readonly string[]): void => { if (lines.length) console.log(`${title}\n${lines.map((l) => `  - ${l}`).join('\n')}`); };
  list('Good to know', notes);
  if (faults.length) { list('Nothing was made to hand in. Put right first', faults); return 1; }
  const parcel = writeHandIn({ slug, sdk: sdkVersion(), node: process.versions.node, pack: readFileSync(at('wspack')).toString('latin1', 0, 7), cook: { by: told[0]?.startsWith('cooked by') ? told[0] : 'cooked by an unknown cook', sha256: createHash('sha256').update(readFileSync(cook.path)).digest('hex'), options: [] } }, files);
  openHandIn(parcel);     // as whoever takes it will read it
  const to = join(out, `${slug}-hand-in.tgz`); writeFileSync(to, parcel);
  list(`${to}, ${mb(parcel.length)}, form ${FORM}. Nothing was sent: hand in this one file. In it:`, [...files].map(([path, b]) => `${path}, ${mb(b.byteLength)}`));
  return 0;
}

/** The slug of the pack that was written last. */
function newest(out: string): string {
  const packs = readdirSync(out, { withFileTypes: true }).filter((f) => f.isFile() && f.name.endsWith('.wspack') && !f.name.endsWith('.travel.wspack')).map((f) => join(out, f.name));
  const at = (p: string): string => { const { zone } = readPack(p).pack; return zone.slug; };
  const last = packs.map((p) => ({ p, t: readFileSync(p).length ? statTime(p) : 0 })).sort((a, b) => b.t - a.t)[0];
  if (!last) throw new Error(`The build left no pack in ${out}.\n  Fix: build the zone without --out`);
  const slug = at(last.p); if (basename(last.p) !== `${slug}.wspack`) throw new Error(`${last.p} holds the zone ${slug}.\n  Fix: take it out of ${out}`);
  return slug;
}
