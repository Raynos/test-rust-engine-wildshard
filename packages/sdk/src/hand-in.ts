// What an author sends: one `.tgz` with the scene pack, the small files beside it, its pictures and whom it thanks. `writeHandIn` makes it,
// `openHandIn` reads one from somebody one doesn't know. Whoever takes it cooks the pack anew: nothing out of it is ever run, and the
// cooked zone in it is there only to be compared.
//
// `hand-in.json` comes first and lists every other file. What isn't in the list, and any ending that this form doesn't know, is refused.
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

/** Goes up whenever a file is added that older readers don't know. 2: who lives there, and their voices. */
export const FORM = 2;
export const LIST = 'hand-in.json';
/** The files beside `<slug>.wspack`. All but the first two may be missing: a zone without water has none. */
export const BESIDE = ['wspack', 'traits', 'wshard', 'winds', 'water', 'loose', 'map', 'carries', 'wslife', 'wslite', 'wsvoice'] as const;
const MUST = ['wspack', 'traits', 'wshard'] as const;
/** Made out of the others, by whoever puts a world together. */
export const MADE_LATER = ['tables', 'floor', 'shade', 'kinds'];
export const PICTURES = ['menu/card.webp', 'menu/wide.webp', 'menu/above.webp'] as const;
/** More than this no archive holds unpacked. */
const MOST = 2 ** 31 - 1;

/** What whoever takes it in can make again out of the pack, and what only the author has: that is taken from here, and only looked at. */
const FROM = ['made from the pack', "the author's"] as const;
const fromOf = (path: string): Listed['from'] => FROM[path.endsWith('.wshard') ? 0 : 1];
export interface Listed { path: string; bytes: number; sha256: string; from: typeof FROM[number] }
export interface HandIn {
  form: number; slug: string;
  /** What made it. `pack` is the form of the scene pack, its first eight letters. */
  sdk: string; node: string; pack: string;
  /** The cook in its own words, its program's hash, and its options. An option that names a file, such as `held=`, names it by its place in the archive. */
  cook: { by: string; sha256: string; options: string[] };
  files: Listed[];
}
/** The name of a file, and what is in it. */
export type Files = ReadonlyMap<string, Uint8Array>;

const sha = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
const SLUG = /^[a-z][a-z0-9-]*$/, HERO = /^[a-z][a-z0-9-]*\.wshero$/, COOKS = /^cook\/(held|light)$/;

/** Why a file has no place in a hand-in of this form, or nothing. */
export function refusedName(path: string, slug: string): string | undefined {
  const [own, ending] = [`${slug}.`, path.slice(slug.length + 1)];
  if (path === 'credits.txt' || path === `music-${slug}.m4a` || HERO.test(path) || COOKS.test(path) || (PICTURES as readonly string[]).includes(path)) return undefined;
  if (path.startsWith(own) && (BESIDE as readonly string[]).includes(ending)) return undefined;
  return path.startsWith(own) ? `${path}: a hand-in of form ${FORM} knows no file that ends in .${ending}, only ${BESIDE.map((e) => `.${e}`).join(' ')}` : `${path}: a hand-in has no file of that name`;
}

/** What a folder of the author's computer looks like in a text. `more`: their own, spelled out. */
export function foldersIn(bytes: Uint8Array, more: readonly string[] = []): string[] {
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), found = new Set<string>();
  for (const f of more) if (f.length > 3 && (text.includes(f) || text.includes(JSON.stringify(f).slice(1, -1)))) found.add(f);
  // Packed bytes make every short word by chance, so this looks for whole paths alone.
  for (const [start, like] of [['/Users/', /^\/Users\/[\w.-]{2,}\/[\w.-]+/], ['/home/', /^\/home\/[\w.-]{2,}\/[\w.-]+/], [':\\Users\\', /^:\\Users\\[\w.-]{2,}\\/], [':\\\\Users\\\\', /^:\\\\Users\\\\[\w.-]{2,}\\\\/]] as const) {
    for (let at = text.indexOf(start); at >= 0; at = text.indexOf(start, at + 1)) { const m = like.exec(text.toString('latin1', at, at + 200)); if (m) found.add(m[0]); }
  }
  return [...found];
}

/** A picture without what cameras and programs write beside it: place, time, whose it is. */
export function bareWebp(bytes: Uint8Array): Uint8Array {
  const b = Buffer.from(bytes);
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') throw new Error('it is no WebP picture');
  const kept: Buffer[] = [];
  for (let at = 12; at + 8 <= b.length;) {
    const tag = b.toString('latin1', at, at + 4), end = at + 8 + b.readUInt32LE(at + 4), next = end + (end & 1), chunk = Buffer.from(b.subarray(at, Math.min(next, b.length)));
    if (end > b.length) throw new Error('it is cut off');
    if (tag === 'VP8X') chunk[8]! &= ~0x0c;     // the marks for the two that go
    if (tag !== 'EXIF' && tag !== 'XMP ') kept.push(chunk);
    at = next;
  }
  const body = Buffer.concat(kept), head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'); head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}

// ---- the archive: plain tar, with nothing in it about whose computer it was

function header(path: string, size: number): Buffer {
  const h = Buffer.alloc(512);
  if (Buffer.byteLength(path) > 100) throw new Error(`${path} is too long a name`);
  h.write(path, 0); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
  h.write(`${size.toString(8).padStart(11, '0')}\0`, 124); h.write('00000000000\0', 136); h.write('        ', 148); h.write('0', 156); h.write('ustar\x0000', 257, 'latin1');
  h.write(`${h.reduce((s, v) => s + v, 0).toString(8).padStart(6, '0')}\0 `, 148);
  return h;
}

/** Packs the files behind their list. The same files give the same bytes. */
export function writeHandIn(about: Omit<HandIn, 'form' | 'files'>, files: Files): Buffer {
  for (const path of files.keys()) { const why = refusedName(path, about.slug); if (why) throw new Error(why); }
  const listed = [...files].map(([path, b]) => ({ path, bytes: b.byteLength, sha256: sha(b), from: fromOf(path) })), list: HandIn = { form: FORM, ...about, files: listed };
  const faults = faultsOfList(list); if (faults.length) throw new Error(faults.join('\n'));
  const parts: Uint8Array[] = [];
  for (const [path, b] of [[LIST, Buffer.from(`${JSON.stringify(list, null, 2)}\n`)] as const, ...files]) parts.push(header(path, b.byteLength), b, Buffer.alloc((512 - (b.byteLength % 512)) % 512));
  return gzipSync(Buffer.concat([...parts, Buffer.alloc(1024)]), { level: 6 });
}

/** What is wrong with a list, whoever wrote it. */
function faultsOfList(l: HandIn): string[] {
  if (!l || typeof l !== 'object') return [`${LIST} is no list`];
  if (l.form !== FORM) return [`it is a hand-in of form ${String(l.form).slice(0, 20)}, and this reads form ${FORM}`];
  const short = (v: unknown): boolean => typeof v === 'string' && v.length > 0 && v.length < 300 && !/[\0-\x1f]/.test(v);
  if (!short(l.slug) || !SLUG.test(l.slug)) return [`${LIST}: its slug isn't a zone's`];
  if (![l.sdk, l.node, l.pack, l.cook?.by].every(short) || !/^[0-9a-f]{64}$/.test(l.cook.sha256) || !Array.isArray(l.cook.options) || !l.cook.options.every(short)) return [`${LIST} doesn't say what made it`];
  if (!Array.isArray(l.files) || !l.files.every((f) => f && short(f.path) && Number.isSafeInteger(f.bytes) && f.bytes >= 0 && /^[0-9a-f]{64}$/.test(f.sha256) && f.from === fromOf(f.path))) return [`${LIST}: its list of files isn't whole`];
  const names = l.files.map((f) => f.path), out = names.flatMap((n) => refusedName(n, l.slug) ?? []);
  if (new Set(names).size !== names.length) out.push(`${LIST} names a file twice`);
  for (const must of MUST.map((e) => `${l.slug}.${e}`)) if (!names.includes(must)) out.push(`${must} is missing`);
  // Options: a word, or a word and a file of the archive.
  for (const o of l.cook.options) if (!/^(rounded|shut)$/.test(o) && !(/^(held|light)=cook\/\1$/.test(o) && names.includes(o.slice(o.indexOf('=') + 1)))) out.push(`${LIST}: the cook's option '${o}' isn't known, or its file isn't here`);
  return out;
}

/** Reads an archive from outside, and throws at the first thing that isn't as `writeHandIn` makes it. It writes nothing to disk. */
export function openHandIn(bytes: Uint8Array): { list: HandIn; files: Files } {
  let tar: Buffer; try { tar = gunzipSync(bytes, { maxOutputLength: MOST }); } catch (e) { throw new Error(`it is no .tgz, or too large: ${(e as Error).message}`); }
  const files = new Map<string, Buffer>(); let list: HandIn | undefined, at = 0;
  for (; at + 512 <= tar.length; ) {
    const h = tar.subarray(at, at + 512);
    if (h.every((v) => v === 0)) break;
    const text = (from: number, n: number): string => h.toString('latin1', from, from + n).replace(/\0.*$/s, ''), path = text(0, 100), octal = (from: number, n: number): number => (/^[0-7]+$/.test(text(from, n).trim()) ? parseInt(text(from, n), 8) : NaN);
    if (octal(148, 8) !== h.reduce((s, v, i) => s + (i >= 148 && i < 156 ? 32 : v), 0)) throw new Error('the archive is damaged');
    if (h[156] !== 0x30) throw new Error(`${path.slice(0, 100)}: only plain files may be in it, no links and no folders`);
    if (text(345, 155) || !/^([a-z]+\/)?[a-z0-9][a-z0-9._-]*$/.test(path) || path.includes('..')) throw new Error(`'${path.slice(0, 100)}' is no name for a file in it`);
    const size = octal(124, 12), end = at + 512 + size;
    if (!Number.isSafeInteger(size) || end > tar.length) throw new Error(`${path} is cut off`);
    const body = tar.subarray(at + 512, end);
    if (!list) {
      if (path !== LIST) throw new Error(`${LIST} has to come first, and it is ${path}`);
      try { list = JSON.parse(body.toString('utf8')) as HandIn; } catch { throw new Error(`${LIST} can't be read`); }
      const faults = faultsOfList(list); if (faults.length) throw new Error(faults.join('\n'));
    } else {
      const said = list.files[files.size];
      if (said?.path !== path) throw new Error(`${path} isn't in the list at that place`);
      if (said.bytes !== size || said.sha256 !== sha(body)) throw new Error(`${path} isn't what the list says`);
      files.set(path, body);
    }
    at = end + ((512 - (size % 512)) % 512);
  }
  if (!list) throw new Error('it is empty');
  if (files.size !== list.files.length) throw new Error(`${list.files[files.size]!.path} is in the list and not in the archive`);
  if (at + 1024 !== tar.length || tar.subarray(at).some((v) => v !== 0)) throw new Error('something stands behind its last file');
  return { list, files };
}
