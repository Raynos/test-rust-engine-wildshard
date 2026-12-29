// `wshard hand-in <zone>`: checks a zone, builds and cooks it, and puts what a world needs of it into one file. It sends nothing.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fitsWorld } from './fits-world.ts';
import { bareWebp, BESIDE, folderIn, FORM, MADE_LATER, openHandIn, PICTURES, refusedName, writeHandIn } from './hand-in.ts';
import { HOME, isPacked, program } from './kit.ts';
import { limits, warnings } from './limits.ts';
import { softNotes } from './soft.ts';
import { musicFault } from './music-file.ts';
import { readPack } from './read.ts';
import { findZone, heroPlaces, repoRoot } from './run.ts';

/** What `wshard new` writes into credits.txt, until its author does. */
export const TO_WRITE = 'TO WRITE:';
const sdkVersion = (): string => (JSON.parse(readFileSync(join(HOME, isPacked ? 'package.json' : 'packages/sdk/package.json'), 'utf8')) as { version: string }).version;
const mb = (n: number): string => (n < 1e5 ? `${n.toLocaleString('en-US')} bytes` : `${(n / 1e6).toFixed(1)} MB`);

/** `check` and `build` are this program's own commands. `build` gives the pack that it wrote and cooked, or nothing if it failed. */
export async function handIn(target: string, { check, build }: { check: () => number; build: () => Promise<string | undefined> }): Promise<number> {
  const { folder } = findZone(target), root = repoRoot(folder), out = join(root, 'out'), cook = program('cook', root);
  if (!cook.path) throw new Error(`A hand-in has the cooked zone in it, and there is no cook: ${cook.why}.\n  Fix: use a system that the kit has a cook for, or say where one is with WSHARD_COOK`);
  const made = check() === 0 ? await build() : undefined;
  if (!made) { console.error('Nothing was made to hand in: see above.'); return 1; }

  const open = readPack(made), { slug } = open.pack.zone, at = (ending: string): string => join(out, `${slug}.${ending}`);
  const faults: string[] = [], notes: string[] = [], files = new Map<string, Uint8Array>();
  const { faults: unfit, notes: said } = fitsWorld(open); faults.push(...unfit); notes.push(...said, ...softNotes(open));

  // Beside the pack: all that this form knows, and nothing is left out without a word.
  for (const e of BESIDE) if (existsSync(at(e))) files.set(`${slug}.${e}`, readFileSync(at(e)));
  if (existsSync(join(folder, 'people')) && !existsSync(at('wslife'))) notes.push(`${relative(root, join(folder, 'people'))} is there, and out/${slug}.wslife isn't: the zone goes without people. \`wshard life\` makes it`);
  if (existsSync(at('wslife')) && !existsSync(at('wslite'))) notes.push(`there is no out/${slug}.wslite, so nobody lives in the zone on phones`);
  for (const name of readdirSync(out).filter((n) => n.startsWith(`${slug}.`)).sort()) {
    const ending = name.slice(slug.length + 1);
    if (MADE_LATER.includes(ending)) notes.push(`out/${name} stays here: whoever puts the world together makes it anew`);
    else if (ending.startsWith('travel.')) notes.push(`out/${name} stays here: a zone has one version`);
    else { const why = refusedName(name, slug); if (why) faults.push(`out/${why}. Take it out of the folder if it isn't of this zone`); }
  }

  // Pictures and thanks lie with the zone's source.
  for (const path of PICTURES) {
    if (existsSync(join(folder, path))) try { files.set(path, bareWebp(readFileSync(join(folder, path)))); } catch (e) { faults.push(`${path}: ${(e as Error).message}`); }
  }
  if (existsSync(join(folder, 'menu'))) for (const n of readdirSync(join(folder, 'menu'))) if (!n.startsWith('.') && !(PICTURES as readonly string[]).includes(`menu/${n}`)) faults.push(refusedName(`menu/${n}`, slug)!);
  const credits = existsSync(join(folder, 'credits.txt')) ? readFileSync(join(folder, 'credits.txt'), 'utf8') : '';
  if (credits.includes(TO_WRITE)) faults.push(`credits.txt isn't written yet: name every picture, model, sound and text that you didn't make, with who made it, where it is from and its licence. If there is none, say that all of it is yours`);
  else if (credits.trim()) files.set('credits.txt', Buffer.from(credits.replaceAll('\r\n', '\n')));

  // Whom and what the zone names in its own words has to come along.
  const traits = existsSync(at('traits')) ? readFileSync(at('traits'), 'utf8') : '', has = (path: string, places: string[], what: string): void => {
    const from = places.find((p) => existsSync(p));
    if (from) files.set(path, readFileSync(from)); else notes.push(`${path} was looked for in ${places.map((p) => relative(root, p)).join(' and ')}, because ${what}`);
  };
  for (const [, name] of traits.matchAll(/^hero (\S+)/gm)) has(`${name}.wshero`, heroPlaces(name!, out, folder), `the zone says zone.hero('${name}')`);
  for (const [, name] of traits.matchAll(/^mount (\S+) like /gm)) has(`${name}.wshero`, heroPlaces(name!, out, folder), `the zone says zone.mount('${name}') with numbers of its own`);
  const loop = /^music (\S+)/m.exec(traits)?.[1];
  if (loop) {
    const name = `music-${slug}.m4a`;
    has(name, [join(folder, name), join(out, name), join(out, 'music', name)], 'the zone says zone.music(...)');
    const tune = files.get(name), why = tune && musicFault(tune, Number(loop)); if (why) faults.push(`${name}: ${why}.`);
  }

  // Sizes, and what has to be there: whoever takes it in asks the same.
  const sizes = [...files].map(([path, b]) => ({ path, bytes: b.byteLength }));
  const loose = existsSync(at('loose')) ? readFileSync(at('loose'), 'utf8') : '';
  faults.push(...limits(sizes, open, traits, 0, loose)); notes.push(...warnings(sizes, open));

  // Nothing of the author's own computer goes along.
  const mine = [...new Set([homedir(), root, folder, tmpdir(), HOME.replace(/[\\/]$/, '')])];
  for (const [path, b] of files) { const found = folderIn(b, mine); if (found) faults.push(`${path} holds a folder of this computer, ${found}: take it out of the names and texts of the zone`); }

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

