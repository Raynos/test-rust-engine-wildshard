// What has to be right about a zone from somebody one doesn't know, before any program of ours touches a file of it. It writes nothing
// and runs nothing. The text files, the heroes and the pack's shaders are looked at after this, by `tables` and the cook: see take.ts.
import { fitsWorld } from '../../packages/sdk/src/fits-world.ts';
import { bareWebp, folderIn, type Files, type HandIn } from '../../packages/sdk/src/hand-in.ts';
import { limits, OURS, warnings } from '../../packages/sdk/src/limits.ts';
import { musicFault } from '../../packages/sdk/src/music-file.ts';
import { checkPack, openPack, type OpenPack } from '../../packages/sdk/src/read.ts';
import { TO_WRITE } from '../../packages/sdk/src/send.ts';
import { HIDDEN } from './run.ts';

/** More than this no parcel is read. The pack is most of one, and packs shrink to a half or less. */
export const PARCEL = 500e6;
/** Pixels along a side of a menu's picture. A browser makes room for all of them, however small the file is. */
const SIDE = 2560;

/** What the world has already: the names of the files in its data folder, and the text of a zone's `.traits`. */
export interface World { files: readonly string[]; traits: (slug: string) => string }
export interface Judged { list: HandIn; files: Files; open: OpenPack; faults: string[]; notes: string[] }

/** The bodies that a zone brings: its heroes, and what one rides there, if it has numbers of its own. */
export const bodiesOf = (traits: string): { heroes: string[]; mounts: string[] } => { const all = (what: RegExp): string[] => [...new Set([...traits.matchAll(what)].map(([, name]) => name!))]; return { heroes: all(/^hero (\S+)/gm), mounts: all(/^mount (\S+) like /gm) }; };
const namesOf = (traits: string): string[] => { const { heroes, mounts } = bodiesOf(traits); return [...heroes, ...mounts]; };

/** How large a WebP is, from its first bytes. */
export function webpSize(b: Uint8Array): [number, number] | undefined {
  const v = Buffer.from(b.buffer, b.byteOffset, b.byteLength), kind = v.toString('latin1', 12, 16);
  if (v.length < 30 || v.toString('latin1', 0, 4) !== 'RIFF' || v.toString('latin1', 8, 12) !== 'WEBP') return undefined;
  if (kind === 'VP8X') return [v.readUIntLE(24, 3) + 1, v.readUIntLE(27, 3) + 1];
  if (kind === 'VP8L' && v[20] === 0x2f) { const bits = v.readUInt32LE(21); return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]; }
  if (kind === 'VP8 ' && v.readUIntLE(23, 3) === 0x2a019d) return [v.readUInt16LE(26) & 0x3fff, v.readUInt16LE(28) & 0x3fff];
  return undefined;
}

/** Whose these names are already. Which ones no zone can have at all, `limits` says. `again`: the zone is known, and this is a newer one by the same author. That is for a person to know. */
export function takenNames(slug: string, heroes: readonly string[], world: World, again: boolean): string[] {
  const out: string[] = [], there = new Set(world.files), known = there.has(`${slug}.wshard`), before = again && known ? namesOf(world.traits(slug)) : [];
  const names = new Set(world.files.map((f) => f.split('.')[0]!));
  if (known && !again) out.push(`There is a zone "${slug}" already. If this is a newer one by the same author, say --again.`);
  else if (!known && again) out.push(`There is no zone "${slug}" yet, so it can't be a newer one. Leave --again out.`);
  else if (!known && names.has(slug)) out.push(`The name "${slug}" is taken by another file of the world. Give the zone another slug in zone.ts.`);
  for (const h of heroes) if (h !== slug && OURS.test(h) || there.has(`${h}.wshero`) && !before.includes(h)) out.push(`There is a hero "${h}" already, and it isn't this zone's. Give yours another name.`);
  return out;
}

/** What a zone may say of itself, and what only comes with more than a parcel brings: a file that a person of ours makes. */
const NOT_YET: readonly [RegExp, string][] = [
  [/^phones none$/m, 'The zone says that it is too much for phones. Then it needs a plainer file for them, and a hand-in can\'t bring one yet: make the zone lighter, and take that line out.'],
  [/^must .*\bshade\b/m, 'The zone asks for its own numbers of shade, and a hand-in can\'t bring those yet: take zone.mustHave(\'shade\') out.'],
];

/** Everything about a parcel that can be said without a program of ours, once `readHandIn` has let it in. Throws where nothing sensible can be said after it.
 *  `world`: whose names are taken. Without it nothing is said of names, and whoever asks looks at them. */
export function judge({ list, files }: { list: HandIn; files: Files }, world?: World, again = false): Judged {
  const { slug } = list, text = (path: string): string => Buffer.from(files.get(path) ?? []).toString('utf8');
  const open = openPack(files.get(`${slug}.wspack`)!), faults: string[] = [], notes: string[] = [];
  // Its form first: all that follows reads it as it says it is.
  const broken = checkPack(open);
  if (broken.length) return { list, files, open, faults: broken.map((f) => `${slug}.wspack: ${f}`), notes };
  if (open.pack.zone.slug !== slug) return { list, files, open, faults: [`The pack in it is of the zone "${open.pack.zone.slug.slice(0, 40)}", and the list says "${slug}".`], notes };

  const sizes = [...files].map(([path, b]) => ({ path, bytes: b.byteLength })), traits = text(`${slug}.traits`), says = namesOf(traits);
  const heroes = [...files.keys()].filter((p) => p.endsWith('.wshero')).map((p) => p.slice(0, -'.wshero'.length));
  faults.push(...(world ? takenNames(slug, heroes, world, again) : []), ...limits(sizes, open, traits, 0, text(`${slug}.loose`)));
  // Of heroes `limits` says so.
  for (const s of bodiesOf(traits).mounts) if (!files.has(`${s}.wshero`)) faults.push(`${s}.wshero is missing, and the zone says that it brings it.`);
  for (const h of heroes) if (!says.includes(h)) faults.push(`${h}.wshero is in it, and the zone says nothing of it.`);
  for (const [says, why] of NOT_YET) if (says.test(traits)) faults.push(why);
  const { faults: unfit, notes: said } = fitsWorld(open); faults.push(...unfit); notes.push(...said, ...warnings(sizes, open));

  for (const [path, b] of files) {
    const found = folderIn(b); if (found) faults.push(`${path} holds a folder of its author's computer, ${found}.`);
    if (path.endsWith('.webp')) {
      const size = webpSize(b);
      if (!size) faults.push(`${path} is no WebP picture.`);
      else if (Math.max(...size) > SIDE) faults.push(`${path} is ${size[0]} x ${size[1]}, and ${SIDE} is the longest side.`);
      else try { if (!Buffer.from(bareWebp(b)).equals(b)) faults.push(`${path} says more than its picture: where or by what it was taken. \`wshard hand-in\` takes that out.`); } catch (e) { faults.push(`${path}: ${(e as Error).message}.`); }
    }
    if (path.endsWith('.m4a')) {
      const loop = /^music (\S+)/m.exec(traits)?.[1], why = loop ? musicFault(b, Number(loop)) : "the zone doesn't say how long its loop is, so nobody would hear it";
      if (why) faults.push(`${path}: ${why}.`);
    }
  }
  const credits = text('credits.txt');
  for (const [path, said] of [['credits.txt', credits], [`${slug}.traits`, traits]] as const) if (HIDDEN.test(said)) faults.push(`${path} holds hidden signs. Only plain text is allowed.`);
  if (credits.includes(TO_WRITE)) faults.push("credits.txt isn't written yet.");
  return { list, files, open, faults, notes };
}
