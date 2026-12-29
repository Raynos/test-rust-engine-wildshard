// What a zone may cost, and which files it has to bring. `wshard hand-in` asks before it packs a zone, and whoever takes it in asks
// again, so that both say the same. It only looks at sizes and lists: what is wrong inside the pack is `checkPack`'s to say, and the
// cook counts the steps of shaders.
import { SLUG } from './author.ts';
import type { OpenPack } from './read.ts';

/** A file as it is handed in: its path from the parcel's root, with `/`, and its length in bytes. */
export interface HandedIn { path: string; bytes: number }

/** The most of each kind of file, in bytes. Chosen, not given by the engine: ours need 509, 70, 1.5 and 2 MB at most, who lives there 4.4, the same
 *  for phones 5.3, their voices 2.1, and of the rest half of these or less. A zone is loaded while somebody flies towards it, so its file is what counts most. */
export const FILES = {
  wspack: 800e6, wshard: 80e6, m4a: 3e6, wshero: 3e6, wslife: 5e6, wslite: 6e6, wsvoice: 3e6,
  winds: 200e3, water: 200e3, loose: 200e3, carries: 200e3, traits: 20e3, map: 20e3,
  'menu/card.webp': 120e3, 'menu/wide.webp': 300e3, 'menu/above.webp': 200e3, 'credits.txt': 20e3,
} as const;
type Kind = keyof typeof FILES;
/** A zone's file is warned of from here on, and what we aim for. Only the world's layout can give a zone more than `FILES.wshard`, up to `most`. */
export const WSHARD = { warn: 40e6, aim: 24e6, most: 150e6 } as const;

/** The most of what the engine holds in tables for all zones together, in `crates/format/src/limits.rs`. It keeps a twelfth of each free, and
 *  the nine zones round somebody always have to fit: so a zone may take a ninth. `limits.test.ts` compares them with that list. Of its other
 *  rows, such as models, shaders and skies, only a cooked zone knows how many it has: the cook warns of those, and `hand-in` passes it on. */
export const TABLES = { materials: 834, live: 69 } as const;
/** The same for shaders of its own, of which four zones that meet at a corner need all: up to so many a zone stands beside any other. One with
 *  more needs neighbours with fewer (`--own` of `world.ts layout`), or the world is refused. What counts is what the cook makes: up to eight
 *  shaders in one, if they are drawn the same way. */
export const SHADERS = 19;
/** Fields of plants: how many, samples along a side of a map, plants in a square metre, and blocks of 128 x 64 samples for all maps
 *  together. Of blocks a zone may take half of what there is, so that two such zones can stand side by side. */
export const FIELDS = { many: 32, side: 2048, perM2: 256, blocks: 381, block: [128, 64] } as const;
/** Lamps of a zone, in all its spaces together: a ninth of the page's table, so that nine such zones fit side by side. Every one of them may
 *  shine; `cull.wgsl` looks at them all for each cluster it draws, so fewer are cheaper. */
export const LAMPS = 834;
/** What to say when there are more. */
export const tooManyLamps = (n: number): string => `The zone has ${n} lamps, and ${LAMPS} is the most: ${n - LAMPS} too many. Join lamps that hang close together into one, as bright as all of them and in their middle, and leave out those that nobody sees.`;
export const SPACES = 255, TEXTURE = 8192;
/** Things in a zone that can be pushed over. One message to a page has room for so many, and the server leaves out a zone with more. */
export const THINGS = 64;

/** Names of files that belong to the world, or will. */
export const OURS = /^(world|worlds|roads|music|menu|moves|index|client|cook|taken|begin|names|lean)(-|$)/;
/** Why no zone can be called this, though it is a good name for a file: online, one of its files would be taken for one of another zone. */
export function unfitSlug(slug: string): string | undefined {
  const no = (why: string, fix: string): string => `The slug "${slug}" ${why}. ${fix}`, other = 'Choose another';
  if (slug.length > SLUG) return `The zone's slug "${slug}" has ${slug.length} letters, and ${SLUG} is the most. Give it a shorter one in zone.ts; its \`name\` may stay long.`;
  if (OURS.test(slug)) return no("is one of the world's own names", `${other}.`);
  // tools/pages/names.ts: `mill-50.tables` and `mill-123456789.floor` are the mill's.
  const number = /-(\d{2,3}|\d{9})$/.exec(slug);
  if (number) return no(`ends like the names that files get online, with ${number[0]}`, `${other}, such as "${slug.slice(0, number.index)}${number[1]}".`);
  // web/zones.sh and names.ts: the mill's wide picture is `mill-wide.webp`, and the one for the map `above-mill.webp`.
  if (/^above-|-(wide|missing)$/.test(slug)) return no('is what a file of another zone may be called online', `${other}: without "above-" before it, and without "-wide" or "-missing" behind it.`);
  return undefined;
}

const size = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.ceil(n / 100) / 10} KB`);
const count = (n: number): string => n.toLocaleString('en-US');

/** How to get smaller, and how to get what is missing. */
const SMALLER: Record<Kind, string> = {
  wspack: 'Place copies of one shape instead of new shapes, and leave out numbers on points that no shader reads.',
  wshard: '`wshard inspect` lists what the pack holds. Triangles and points cost the most: place copies, and give fine detail to shaders.',
  m4a: 'Make the loop shorter, or save it with fewer bits a second.', wshero: 'Give the hero fewer triangles, fewer movements or a smaller picture.',
  wslife: 'Let more people share a body, and give bodies fewer triangles, fewer movements or smaller pictures.', wslite: 'It is made from the .wslife: let more people share a body there, and give bodies fewer triangles.',
  wsvoice: 'Let fewer lines be spoken, or say them shorter.',
  winds: 'Give streams fewer points.', water: 'Describe the water in coarser rows.', loose: 'Let fewer things be pushed over.', carries: 'Give what carries people a simpler solid shape.',
  traits: 'Say less in it: it holds a few short lines.', map: 'Make it again with the map tool.',
  'menu/card.webp': 'Save the picture smaller or with less quality.', 'menu/wide.webp': 'Save the picture smaller or with less quality.', 'menu/above.webp': 'Save the picture smaller or with less quality.',
  'credits.txt': 'Keep to names, works and licences.',
};
/** What always has a maker and a licence. */
const MADE = /\.(m4a|wshero|wsvoice)$/;
const NEEDED: [Kind, string][] = [
  ['wspack', '`wshard build` writes it.'], ['wshard', '`wshard build` writes it if it finds the cook.'], ['traits', '`wshard build` writes it.'],
  ['map', 'It is what the map draws: put `map.txt` into the zone\'s folder and build again.'],
  ['menu/card.webp', 'It is the zone\'s picture in the menu.'], ['menu/wide.webp', 'It is the picture behind the menu.'], ['menu/above.webp', 'It is the zone from above, for the map.'],
];

/** What kind of file this is, or nothing. Names are the zone's own; only a hero is called after itself. */
function kindOf(path: string, slug: string): Kind | undefined {
  if (path in FILES && path.includes('.')) return path as Kind;
  const [, name, ending] = /^(?:.*\/)?([^/]+)\.([a-z0-9]+)$/.exec(path) ?? [];
  if (!ending || !(ending in FILES)) return undefined;
  return ending === 'wshero' || ending === 'm4a' || name === slug ? ending as Kind : undefined;
}

/**
 * What is too big, too many or missing, in plain sentences, each with by how much and what to do. Empty: all is well.
 * `files`: all that goes into the parcel. Its list, `hand-in.json`, and what lies in `cook/` (files that the cook's options name) may be in it.
 * Of `credits.txt` it only sees whether something is in it: whether each work is named there is for a person to read.
 * `traits`: the text of the zone's `.traits`. With it, the hero and the music that the zone names have to be there too.
 * `loose`: the text of its `.loose`.
 * `wshard`: how many bytes the zone's file may have, if the world's layout gives it more than others. It never comes from the parcel, and
 * `wshard hand-in` never passes it.
 */
export function limits(files: readonly HandedIn[], open: OpenPack, traits = '', wshard = 0, loose = ''): string[] {
  const may = (kind: Kind): number => (kind === 'wshard' ? Math.max(FILES.wshard, Math.min(wshard, WSHARD.most)) : FILES[kind]);
  const out: string[] = [], { pack: p } = open, { slug } = p.zone, there = new Map<string, HandedIn>(), kinds = new Set<Kind>();
  const most = (what: string, has: number, may: number, fix: string): void => { if (has > may) out.push(`${what}: ${count(has)}, and ${count(may)} is the most, so ${count(has - may)} too many. ${fix}`); };

  const unfit = unfitSlug(slug); if (unfit) out.push(unfit);
  for (const f of files) {
    if (there.has(f.path)) { out.push(`${f.path} is there twice. Leave one out.`); continue; }
    there.set(f.path, f);
    if (f.path === 'hand-in.json' || f.path.startsWith('cook/')) continue;
    const kind = kindOf(f.path, slug);
    if (!kind) { out.push(`${f.path} is no file that a zone brings. Leave it out${/\.(wspack|wshard|winds|water|loose|carries|traits|map|wslife|wslite|wsvoice)$/.test(f.path) ? `, or build again: the zone's own files are called ${slug}` : ''}.`); continue; }
    kinds.add(kind);
    if (f.bytes === 0 && kind !== 'credits.txt') out.push(`${f.path} is empty. Make it again.`);
    else if (f.bytes > may(kind)) out.push(`${f.path} has ${size(f.bytes)}, and ${size(may(kind))} is the most, so it has to lose ${size(f.bytes - may(kind))}. ${SMALLER[kind]}`);
  }
  const hasCard = !/^menu none$/m.test(traits);
  for (const [kind, how] of NEEDED) if (!kinds.has(kind) && (hasCard || kind !== 'menu/card.webp')) out.push(`${kind.includes('/') ? kind : `${slug}.${kind}`} is missing. ${how}`);
  // Both are made from the first, and nobody would ask for them alone.
  for (const kind of ['wslite', 'wsvoice'] as const) if (kinds.has(kind) && !kinds.has('wslife')) out.push(`${slug}.${kind} is there, and ${slug}.wslife isn't, who lives in the zone. \`wshard life\` makes it, or leave both out.`);
  const made = [...there.keys()].filter((f) => MADE.test(f)), credits = there.get('credits.txt');
  if (made.length && !credits?.bytes) out.push(`credits.txt is ${credits ? 'empty' : 'missing'}, and ${made.join(', ')} ${made.length > 1 ? 'need' : 'needs'} a source and a licence there. Write a line for each, also for what you made yourself, such as: ${made[0]!.split('/').at(-1)}: "Name of the work" by its maker, https://where-it-is-from.example, CC BY 4.0.`);
  else if (credits?.bytes === 0) out.push('credits.txt is empty. Write whom the zone thanks, or leave the file out.');
  // A world has the words of all its zones in one text, with a line `zone name` before each.
  if (/^\s*zone(\s|$)/m.test(traits)) out.push(`${slug}.traits has a line that begins with "zone", and there the words of another zone would begin. Build it again, and leave the file as it is.`);
  const says = (word: string): string[] => traits.split('\n').map((l) => l.trim().split(/\s+/)).filter(([w]) => w === word).map(([, first]) => first ?? '');
  for (const hero of says('hero')) if (![...there.keys()].some((f) => f.split('/').at(-1) === `${hero}.wshero`)) out.push(`${hero}.wshero is missing, and the zone says that ${hero} lives there. Make it with \`npx wshard hero ${slug}/heroes/${hero}.ts\`, or take zone.hero('${hero}') out.`);
  if (says('music').length && !kinds.has('m4a')) out.push('The music is missing: the zone says how long its loop is, and there is no .m4a. Put it in, or take zone.music() out.');

  most('Materials', p.materials.length, TABLES.materials, 'Let things share a material, and put what differs into their colours.');
  if (p.lights.length > LAMPS) out.push(tooManyLamps(p.lights.length));
  most('Things that can be pushed over', loose.match(/^at /gm)?.length ?? 0, THINGS, 'Let fewer copies be loose: give those that nobody comes close to another name, or leave a rule of zone.loose() out.');
  most('Live values', p.live.length, TABLES.live, 'Put several into one, or leave some out.');
  most('Spaces', p.spaces.length, SPACES, 'Join rooms that have the same light.');
  for (const t of p.textures) if (Math.max(t.w, t.h) > TEXTURE) out.push(`The picture "${t.name}" is ${t.w} x ${t.h}, and ${TEXTURE} is the longest side. Make it smaller.`);
  most('Fields of plants', p.fields.length, FIELDS.many, 'Let one field have several shapes, up to four.');
  let blocks = 0;
  for (const f of p.fields) {
    const side = Math.max(f.w, f.h);
    if (side > FIELDS.side) out.push(`The map of the field "${f.name}" is ${f.w} x ${f.h} samples, and ${count(FIELDS.side)} is the longest side. Set its samples ${(f.step * side / FIELDS.side).toFixed(2)} m apart instead of ${f.step} m.`);
    if (f.perM2 > FIELDS.perM2) out.push(`The field "${f.name}" has ${f.perM2} plants in a square metre, and ${FIELDS.perM2} is the most. Give it ${FIELDS.perM2} or fewer, or make each plant a tuft.`);
    blocks += Math.ceil((f.w - 1) / (FIELDS.block[0] - 1)) * Math.ceil((f.h - 1) / (FIELDS.block[1] - 1));
  }
  most('Blocks of field maps (each 128 x 64 samples)', blocks, FIELDS.blocks, 'Set the samples of the largest fields farther apart: twice as far makes a quarter of the blocks.');
  return out;
}

/** What is allowed but dear, in plain sentences. None of them keeps a zone out. */
export function warnings(files: readonly HandedIn[], open: OpenPack): string[] {
  const { pack: p } = open, bytes = files.find((f) => kindOf(f.path, p.zone.slug) === 'wshard')?.bytes ?? 0;
  if (bytes < WSHARD.warn) return [];
  // A shape is stored once, however many copies stand there. So triangles by name say most of what is large, though not all: pictures count too.
  const by = new Map<string, number>(); let all = 0;
  for (const m of p.meshes) { by.set(m.name, (by.get(m.name) ?? 0) + m.idx.n / 3); all += m.idx.n / 3; }
  const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, n]) => `${name} (${count(n)}, ${Math.round((100 * n) / all)}%)`);
  return [`Players load ${(bytes / 1e6).toFixed(0)} MB for this zone. ${WSHARD.aim / 1e6} is what we aim for.${top.length ? ` Most of its triangles are in: ${top.join(', ')}.` : ''}`];
}
