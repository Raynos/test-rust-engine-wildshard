// What a zone held in its last good build, in a short file beside its source, so that nothing goes missing unnoticed.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Variant } from './pack.ts';
import { plantsIn, type OpenPack } from './read.ts';

/** For each kind of thing, by name, its numbers in the order of `WORDS`. */
export type Fingerprint = Record<string, Record<string, number[]>>;
// The order is the order of a report: what a person misses first. Meshes are often only renamed, so they come last.
const WORDS: Record<string, { one: string; what: string[] }> = {
  light: { one: 'the light of', what: ['sun', 'ambient', 'sky'] },
  lamps: { one: 'lamps in', what: ['number', 'light'] },
  ways: { one: 'way in', what: ['size'] },
  solids: { one: 'solid', what: ['pieces', 'm2'] },
  movers: { one: 'mover', what: ['number'] },
  water: { one: 'water or glass', what: ['triangles'] },
  textures: { one: 'texture', what: ['pixels', 'brightness', 'alpha'] },
  plants: { one: 'plants', what: ['number'] },
  materials: { one: 'material', what: ['triangles'] },
  meshes: { one: 'mesh', what: ['triangles', 'copies'] },
};
/** What must be left of a number for the build to go on. */
const LEAST = 0.8;
export const isFingerprint = (name: string): boolean => /^fingerprint\.\w+\.json$/.test(name);
export const fingerprintFile = (folder: string, variant: Variant): string => join(folder, `fingerprint.${variant}.json`);

/** Numbers in a name are most often a count, and change with the smallest edit. */
const plain = (name: string): string => name.replace(/\d+/g, '#');
const bright = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const short = (v: number): number => (Math.abs(v) >= 100 ? Math.round(v) : Number(v.toPrecision(3)));

export function fingerprint(open: OpenPack): Fingerprint {
  const { pack: p } = open, out: Fingerprint = Object.fromEntries(Object.keys(WORDS).map((k) => [k, {}]));
  const add = (kind: string, name: string, ...values: number[]): void => { const row = out[kind][name] ??= values.map(() => 0); values.forEach((v, i) => { row[i] += v; }); };
  for (const s of p.spaces) add('light', s.name, s.sun ? bright(s.sun.color) : 0, bright(s.ambient.up) + bright(s.ambient.down), bright(s.sky.zenith) + bright(s.sky.horizon) + (s.sky.material === undefined ? 0 : 1));
  for (const l of p.lights) add('lamps', p.spaces[l.space].name, 1, bright(l.color) * l.range);
  for (const g of p.instances) {
    const tris = (g.xf.n * p.meshes[g.mesh].idx.n) / 3, m = p.materials[g.material];
    add('meshes', plain(p.meshes[g.mesh].name), tris, g.xf.n); add('materials', plain(m.name), tris);
    if (m.screen) add('water', plain(m.name), tris);
  }
  for (const t of p.textures) {
    const rgba = open.u8(t.rgba, 4), sum = [0, 0, 0, 0];
    for (let i = 0; i < rgba.length; i++) sum[i & 3] += rgba[i];
    const mean = sum.map((s) => s / (rgba.length / 4) / 255), at = t.w * t.h * t.layers;
    add('textures', t.name, at, bright(mean) * at, mean[3] * at); // sums, as two pictures may share a name; divided below
  }
  for (const row of Object.values(out.textures)) { row[1] /= row[0]; row[2] /= row[0]; }
  for (const c of p.colliders) {
    const m = p.meshes[c.mesh], pos = open.f32(m.pos, 3), idx = open.u32(m.idx), xf = c.instances === undefined ? null : open.f32(p.instances[c.instances].xf, 12), copies = xf ? xf.length / 12 : 1;
    let area = 0;
    for (let i = 0; i < copies; i++) {
      const at = (v: number): number[] => { const [a, b, d] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], o = i * 12; return xf ? [0, 4, 8].map((r) => xf[o + r] * a + xf[o + r + 1] * b + xf[o + r + 2] * d) : [a, b, d]; };
      for (let t = 0; t < idx.length; t += 3) {
        const a = at(idx[t]), b = at(idx[t + 1]), d = at(idx[t + 2]), u = b.map((q, k) => q - a[k]), w = d.map((q, k) => q - a[k]);
        area += Math.sqrt((u[1] * w[2] - u[2] * w[1]) ** 2 + (u[2] * w[0] - u[0] * w[2]) ** 2 + (u[0] * w[1] - u[1] * w[0]) ** 2) / 2;
      }
    }
    add('solids', `${plain(m.name)}, ${c.surface}`, copies, area);
  }
  for (const m of p.movers) add('movers', plain(m.name), 1);
  for (const f of p.fields) add('plants', f.name, plantsIn(open, f));
  for (const r of p.routes) {
    const at = open.f32(r.pts, 3); let long = 0;
    for (let i = 3; i < at.length; i += 3) long += Math.sqrt((at[i] - at[i - 3]) ** 2 + (at[i + 1] - at[i - 2]) ** 2 + (at[i + 2] - at[i - 1]) ** 2);
    add('ways', `road ${r.name}`, long);
  }
  for (const o of p.openings) add('ways', `opening ${p.spaces[o.from].name} to ${p.spaces[o.to].name}`, 1);
  if (p.spawns.length) add('ways', 'spawns', p.spawns.length);
  for (const r of p.rides) add('ways', `ride ${plain(r.name)}`, 1);
  for (const kind of Object.values(out)) for (const row of Object.values(kind)) row.forEach((v, i) => { row[i] = short(v); });
  return out;
}

/** What is gone, or has lost more than a fifth: kind by kind, and in each the worst first. */
export function missing(old: Fingerprint, now: Fingerprint): string[] {
  const out: { text: string; left: number; rank: number }[] = [], order = Object.keys(WORDS);
  for (const [kind, rows] of Object.entries(old)) for (const [name, was] of Object.entries(rows)) {
    const is = now[kind]?.[name], rank = order.indexOf(kind), { one, what } = WORDS[kind] ?? { one: kind, what: [] };
    if (!is) { out.push({ text: `${one} '${name}' is gone`, left: -1, rank }); continue; }
    const at = was.map((v, i) => (v > 0 ? (is[i] ?? 0) / v : 1)), least = Math.min(...at), i = at.indexOf(least);
    if (least < LEAST) out.push({ text: `${one} '${name}': ${what[i] ?? 'amount'} ${was[i]} -> ${is[i] ?? 0}`, left: least, rank });
  }
  return out.sort((a, b) => a.rank - b.rank || a.left - b.left).map((o) => o.text);
}

/** Takes in what is new or has grown, and lowers nothing: small losses must not add up over many builds. */
export function raised(old: Fingerprint, now: Fingerprint): Fingerprint {
  const out = structuredClone(old);
  for (const [kind, rows] of Object.entries(now)) for (const [name, is] of Object.entries(rows)) {
    const was = (out[kind] ??= {})[name];
    // A row is touched only when it has grown by a twentieth, so that the file rests between real changes.
    if (!was || is.some((v, i) => v > (was[i] ?? 0) * 1.05)) out[kind][name] = is.map((v, i) => Math.max(v, was?.[i] ?? 0));
  }
  return out;
}

/** One line for each thing, sorted, so a change reads well in git. */
export function printed(f: Fingerprint): string {
  const kinds = Object.entries(f).map(([kind, rows]) => {
    const names = Object.keys(rows).sort((a, b) => (a < b ? -1 : 1));
    return `  ${JSON.stringify(kind)}: {${names.map((n) => `\n    ${JSON.stringify(n)}: [${rows[n].join(', ')}]`).join(',')}${names.length ? '\n  ' : ''}}`;
  });
  return `{\n${kinds.join(',\n')}\n}\n`;
}

export interface Verdict { /** One line, when something is missing. */ fault: string | null; note: string | null }
/** Compares a build with the zone's file. `accept` rewrites the file; `keep` lets a good build start or raise it. */
export function compareWithLast(folder: string, open: OpenPack, options: { accept: boolean; keep: boolean }): Verdict {
  const { slug, variant } = open.pack.zone, file = fingerprintFile(folder, variant), now = fingerprint(open);
  const write = (text: string, note: string): Verdict => { const part = `${file}.${process.pid}.part`; writeFileSync(part, text); renameSync(part, file); return { fault: null, note }; };
  if (options.accept) return write(printed(now), `${file} now holds this build: commit it with the zone`);
  if (!existsSync(file)) return options.keep ? write(printed(now), `${file} is new: commit it with the zone, and later builds are compared with it`) : { fault: null, note: `there is no last good build to compare with: --accept writes ${file}` };
  const text = readFileSync(file, 'utf8'), old = JSON.parse(text) as Fingerprint, lost = missing(old, now);
  if (lost.length) return { fault: `${slug} has lost something since its last good build: ${lost.slice(0, 6).join('; ')}${lost.length > 6 ? `; and ${lost.length - 6} more` : ''}. If that is meant, build again with --accept`, note: null };
  const next = printed(raised(old, now));
  return options.keep && next !== text ? write(next, `${file} took in what is new: commit it with the zone`) : { fault: null, note: null };
}
