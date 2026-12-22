#!/usr/bin/env node
// Proves that the zones of a folder share nothing: node check.ts <folder>
//   shaders    no two zones have a shader of the same structure (numbers and names left out)
//   pictures   no two textures are the same
//   content    no stretch of 48 bytes that matters turns up in two zones; a 16 KiB page has some 16 that are looked up
//   together   two zones compressed as one save next to nothing
//   features   which pairs of features never meet
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import { readPack } from '@engine2/sdk/read';
import type { Stats } from './src/build.ts';
import { missingPairs, type Plan } from './src/plan.ts';
import { shapeOf } from './src/shaders.ts';

/** Shares above these fail. */
export const MARKS = { content: 0.005, together: 0.01 };
const WINDOW = 48, ONE_IN = 1024, DISTINCT = 12;

/** Hashes of about one in 1,024 stretches of 48 bytes, chosen by what is in them and not by where they are. Dull ones, with few different bytes, are left out. */
export function samplesOf(b: Uint8Array): number[] {
  const out: number[] = [], M = 0x01000193, count = new Uint16Array(256); let h = 0, away = 1, distinct = 0;
  for (let i = 0; i < WINDOW; i++) away = Math.imul(away, M);
  for (let i = 0; i < b.length; i++) {
    const v = b[i]; h = (Math.imul(h, M) + v + 1) | 0; if (count[v]++ === 0) distinct++;
    if (i >= WINDOW) { const o = b[i - WINDOW]; h = (h - Math.imul(away, o + 1)) | 0; if (--count[o] === 0) distinct--; }
    if (i < WINDOW - 1 || distinct < DISTINCT) continue;
    // a second mix, so that the choice does not follow the last byte
    let m = h ^ (h >>> 15); m = Math.imul(m, 0x2c1b3c6d); m ^= m >>> 12; m = Math.imul(m, 0x297a2d39); m ^= m >>> 15;
    if (((m >>> 0) & (ONE_IN - 1)) === 0) { let q = 0; for (let k = i - WINDOW + 1; k <= i; k++) q = (q * 257 + b[k]) % 4503599627370449; out.push(q); }
  }
  return out;
}

/** Everything in a cooked file, with its segments unpacked. */
export function unpacked(file: Buffer): Buffer {
  if (file.subarray(0, 8).toString() !== 'WSHARD2\n') throw new Error('not a format 2 .wshard');
  const u64 = (at: number): number => file.readUInt32LE(at) + file.readUInt32LE(at + 4) * 2 ** 32, parts: Buffer[] = [], chunks = file.readUInt32LE(24);
  for (let i = 0; i < chunks; i++) {
    const at = 256 + i * 48, tag = file.toString('latin1', at, at + 4), offset = u64(at + 8), len = file.readUInt32LE(at + 16); if (tag === 'GEOM' || tag === 'TEXD') continue; const chunk = file.subarray(offset, offset + len);
    if (tag !== 'SEGS' && tag !== 'TSEG') { if (tag !== 'WGSL') parts.push(chunk); continue; }
    for (let s = 0; s < len; s += 48) { const from = chunk.readUInt32LE(s) + chunk.readUInt32LE(s + 4) * 2 ** 32, stored = chunk.readUInt32LE(s + 8), bytes = file.subarray(from, from + stored); parts.push(chunk[s + 22] ? zstdDecompressSync(bytes) : bytes); }
  }
  return Buffer.concat(parts);
}

const squeeze = (b: Uint8Array): number => zstdCompressSync(b, { params: { [constants.ZSTD_c_compressionLevel]: 3, [constants.ZSTD_c_windowLog]: 27, [constants.ZSTD_c_enableLongDistanceMatching]: 1 } }).length;
/** The share that two zones save by being compressed as one. */
export const savedTogether = (a: Uint8Array, b: Uint8Array): number => { const apart = squeeze(a) + squeeze(b); return (apart - squeeze(Buffer.concat([a, b]))) / apart; };

export interface Zone { name: string; shaders: { name: string; shape: string }[]; pictures: { name: string; hash: string }[]; samples: number[]; content: Uint8Array }
export function load(folder: string, name: string): Zone & { cooked: boolean } {
  const open = readPack(join(folder, `${name}.wspack`)), { pack } = open, cookedFile = join(folder, `${name}.wshard`), cooked = existsSync(cookedFile), content = cooked ? unpacked(readFileSync(cookedFile)) : readFileSync(join(folder, `${name}.wspack`));
  return { name, cooked, content, samples: samplesOf(content), shaders: pack.shaders.map((s) => ({ name: s.name, shape: shapeOf(s.name, s.wgsl) })), pictures: pack.textures.map((t) => ({ name: t.name, hash: createHash('sha256').update(open.u8(t.rgba, 4)).digest('hex') })) };
}

/** What is wrong between zones, in words. Each is handed over once, so that not all of them have to be in memory. */
export class Compare {
  readonly faults: string[] = []; worst = { share: 0, who: '' }; pages = 0;
  readonly #shapes = new Map<string, string>(); readonly #pictures = new Map<string, string>(); readonly #samples = new Map<number, string>();
  add(z: Zone): void {
    const seen = (map: Map<string, string>, key: string, what: string): void => { const who = map.get(key); if (who && !who.startsWith(`${z.name} `)) this.faults.push(`${what} of ${z.name} is ${who}`); else if (!who) map.set(key, `${z.name} ${what}`); };
    for (const s of z.shaders) seen(this.#shapes, s.shape, `shader ${s.name}`); for (const p of z.pictures) seen(this.#pictures, p.hash, `picture ${p.name}`);
    const mine = new Set(z.samples), from = new Map<string, number>(); for (const q of mine) { const who = this.#samples.get(q); if (who) from.set(who, (from.get(who) ?? 0) + 1); else this.#samples.set(q, z.name); }
    let total = 0; for (const n of from.values()) total += n; const share = mine.size ? total / mine.size : 0, most = [...from].sort((a, b) => b[1] - a[1])[0];
    if (share > this.worst.share) this.worst = { share, who: `${z.name}, mostly with ${most[0]}` }; if (share > MARKS.content) this.faults.push(`${(share * 100).toFixed(2)}% of ${z.name}'s content is in other zones too, mostly in ${most[0]}`);
  }
}

function main(folder: string): void {
  const names = readdirSync(folder).filter((f) => /^gen-\d+\.wspack$/.test(f)).map((f) => f.slice(0, -7)).sort(), all = new Compare(), stats: Stats[] = [], pairs: string[] = []; if (names.length < 2) throw new Error(`fewer than two zones in ${folder}`);
  let cooked = 0, bytes = 0, last: Zone | null = null, most = { saved: 0, who: '' }, shaders = 0, pictures = 0; const step = Math.max(1, Math.floor(names.length / 12)), firsts = new Map<string, Zone>();
  const together = (a: Zone, b: Zone): void => { const saved = savedTogether(a.content, b.content), who = `${a.name} with ${b.name}`; pairs.push(who); if (saved > most.saved) most = { saved, who }; if (saved > MARKS.together) all.faults.push(`${who}: compressed together they save ${(saved * 100).toFixed(2)}%`); };
  names.forEach((n, i) => {
    const z = load(folder, n), s = JSON.parse(readFileSync(join(folder, `${n}.json`), 'utf8')) as Stats; all.add(z); stats.push(s); cooked += +z.cooked; bytes += z.content.length; shaders += z.shaders.length; pictures += z.pictures.length;
    // Neighbours, and zones of the same land, which have the best chance of being alike.
    if (last && i % step === 0) together(last, z); const like = firsts.get(s.plan.land); if (like && pairs.length < 24) together(like, z); if (!like) firsts.set(s.plan.land, z); last = z;
  });
  const missing = missingPairs(stats.map((s) => s.plan as Plan));
  console.log(`${names.length} zones, ${cooked} of them cooked, ${(bytes / 1e6).toFixed(0)} MB unpacked`);
  console.log(`shaders    ${shaders}, compared by structure`); console.log(`pictures   ${pictures}`);
  console.log(`content    at worst ${(all.worst.share * 100).toFixed(3)}% is in another zone too${all.worst.who ? ` (${all.worst.who})` : ''}; the mark is ${MARKS.content * 100}%`);
  console.log(`together   at most ${(most.saved * 100).toFixed(2)}% saved${most.who ? ` (${most.who})` : ''}, ${pairs.length} pairs tried; the mark is ${MARKS.together * 100}%`);
  console.log(`features   ${missing.length ? `${missing.length} pairs never meet${names.length < 81 ? ' (it takes 81 zones in a row)' : `: ${missing.slice(0, 5).join('; ')}`}` : 'every pair meets'}`);
  console.log(all.faults.length ? `FAIL, ${all.faults.length} faults\n${all.faults.slice(0, 40).join('\n')}` : 'PASS: nothing is shared'); process.exitCode = all.faults.length ? 1 : 0;
}
if (import.meta.main) main(resolve(process.argv[2] ?? 'out/gen'));
