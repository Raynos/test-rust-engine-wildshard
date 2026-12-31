// The houses that the room sets behind 17 of its districts, so that nobody looks through between them: 3,523 blocks (the room: src/look/towers). tools/pack-towers.ts brings them, shaders/tower.ts paints them.
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Mesh, type Group, type Material } from 'three';
import { castsShadow, far, throwsShade } from '@engine2/sdk';
import list from '../assets/towers.json' with { type: 'json' };
import { LEAVES } from './convert.ts';
import { FACE, KINDS, openings, packed } from '../shaders/tower.ts';

export interface Block { district: string; awake: boolean; round: boolean; at: [number, number, number]; half: [number, number, number]; turn: number; kind: number; lamp: number; house: number; tint: [number, number, number] }
/** m: the side of a tile that leaves as one */
const TILE = 48;
/** m: a window lies so far before its wall */
const BEFORE = .02;

/** every block, as the room counts metres */
export function blocks(): Block[] {
  const f = new Int16Array(new Uint8Array(brotliDecompressSync(readFileSync(new URL('../assets/towers.br', import.meta.url)))).buffer), n = f.length / 12, out: Block[] = []; let i = 0;
  for (const l of list.lists) for (let k = 0; k < l.n; k++, i++) { const v = (c: number): number => f[c * n + i]!; out.push({ district: l.district, awake: l.awake, round: l.round, at: [v(0) / 64, v(1) / 64, v(2) / 64], half: [v(3) / 64, v(4) / 64, v(5) / 64], turn: v(6) / 8192 * Math.PI, kind: v(7) & 15, lamp: v(7) >> 4, house: v(8), tint: [v(9), v(10), v(11)] }); }
  if (i !== n) throw new Error(`towers.br has ${n} blocks and towers.json tells of ${i}`); return out;
}
// its sides on its own axes: which way it looks, and its corners seen from there
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
/** a ball with a few dents, as the room has it for crowns */
const ball = (() => { const p = new IcosahedronGeometry(1, 1).getAttribute('position'), out: [number, number, number][] = []; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = .93 + .11 * Math.sin(x * 5 + y * 3) * Math.sin(z * 4 + y * 5); out.push([x * k, y * k, z * k]); } return out; })();

export function towers(into: Group, materials: { awake: Material; asleep: Material; round: Material }, wanted: (district: string) => boolean): Record<string, number> {
  // (a window that another block of the same houses covers is no face)
  const near = new Map<string, Block[]>(), cell = (x: number, y: number, z: number): string => `${Math.floor(x / TILE)} ${Math.floor(y / TILE)} ${Math.floor(z / TILE)}`;
  const covered = (x: number, y: number, z: number, but: Block): boolean => (near.get(cell(x, y, z)) ?? []).some((o) => { if (o === but || o.round || KINDS[o.kind] === 'leaves' || KINDS[o.kind] === 'cage') return false; const dx = x - o.at[0], dz = z - o.at[2], c = Math.cos(o.turn), s = Math.sin(o.turn); return Math.abs(dx * c + dz * s) < o.half[0] && Math.abs(y - o.at[1]) < o.half[1] && Math.abs(dz * c - dx * s) < o.half[2]; });
  const told: Record<string, number> = {}, tiles = new Map<string, { pos: number[]; nrm: number[]; uv: number[]; col: number[]; says: [number[], number[], number[], number[]]; index: number[] }>(), all = blocks(); let triangles = 0, windows = 0;
  for (const b of all) { const r = Math.hypot(b.half[0], b.half[2]), lo = [b.at[0] - r, b.at[1] - b.half[1], b.at[2] - r].map((v) => Math.floor(v / TILE)), hi = [b.at[0] + r, b.at[1] + b.half[1], b.at[2] + r].map((v) => Math.floor(v / TILE)); for (let i = lo[0]!; i <= hi[0]!; i++) for (let j = lo[1]!; j <= hi[1]!; j++) for (let k = lo[2]!; k <= hi[2]!; k++) { const id = `${i} ${j} ${k}`, l = near.get(id); if (l) l.push(b); else near.set(id, [b]); } }
  for (const b of all) {
    if (!wanted(b.district)) continue; const kind = KINDS[b.kind]; if (!kind) throw new Error(`a tower of kind ${b.kind}: shaders/tower.ts doesn't know it`); told[kind] = (told[kind] ?? 0) + 1;
    const id = [b.round ? 'round' : b.awake ? 'awake' : 'asleep', ...b.at.map((v) => Math.floor(v / TILE))].join(' '), c = Math.cos(b.turn), s = Math.sin(b.turn); let t = tiles.get(id); if (!t) tiles.set(id, t = { pos: [], nrm: [], uv: [], col: [], says: [[], [], [], []], index: [] });
    const put = (own: readonly number[], n: readonly number[], face: number, uv: readonly [number, number], pane = false): void => {
      t.pos.push(b.at[0] + own[0]! * c - own[2]! * s, b.at[1] + own[1]!, b.at[2] + own[0]! * s + own[2]! * c); t.nrm.push(n[0]! * c - n[2]! * s, n[1]!, n[0]! * s + n[2]! * c); t.uv.push(...uv); t.col.push(b.tint[0] / 255, b.tint[1] / 255, b.tint[2] / 255, 1);
      packed({ kind: b.kind, face, broad: Math.min(b.half[0], b.half[2]), house: b.house, lamp: b.lamp, high: b.half[1], pane }).forEach((v, i) => t.says[i]!.push(v));
    };
    if (b.round) {
      const k0 = t.pos.length / 3, own = ball.map((p) => p.map((v, a) => v * b.half[a]!)); own.forEach((p, i) => { const q = ball[i]!, n = q.map((v, a) => v / b.half[a]!), l = Math.hypot(...n); put(p, n.map((v) => v / l), FACE.round, [p[0]!, p[1]!]); t.index.push(k0 + i); }); triangles += ball.length / 3; continue;
    }
    SIDES.forEach((n, face) => {
      const k0 = t.pos.length / 3, up = n[1] !== 0, side: readonly number[] = n[0] ? [0, 0, -n[0]] : [n[2] || 1, 0, 0], top: readonly number[] = up ? [0, 0, -n[1]] : [0, 1, 0]; // (side x top looks along n)
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { const own = [0, 1, 2].map((a) => (n[a]! + side[a]! * u + top[a]! * v) * b.half[a]!); put(own, n, face, up ? [own[0]!, own[2]!] : [n[0] ? own[2]! : own[0]!, own[1]!]); }
      t.index.push(k0, k0 + 1, k0 + 2, k0, k0 + 2, k0 + 3); triangles += 2;
      if (up || kind !== 'homes') return;
      for (const [x0, y0, x1, y1] of openings(b.house, face, b.at[1], n[0] ? b.half[2] : b.half[0], b.half[1])) {
        // (which way along the wall its corners go round: side x top looks along n)
        const on = (x: number, y: number, out: number): number[] => n[0] ? [n[0] * (b.half[0] + out), y, x] : [x, y, n[2] * (b.half[2] + out)], way = n[0] ? -n[0] : n[2], [p, q] = way > 0 ? [x0, x1] : [x1, x0], m = on((x0 + x1) / 2, (y0 + y1) / 2, .1);
        if (covered(b.at[0] + m[0]! * c - m[2]! * s, b.at[1] + m[1]!, b.at[2] + m[0]! * s + m[2]! * c, b)) continue;
        const k = t.pos.length / 3; for (const [x, y] of [[p, y0], [q, y0], [q, y1], [p, y1]] as const) put(on(x, y, BEFORE), n, face, [x, y], true); t.index.push(k, k + 1, k + 2, k, k + 2, k + 3); triangles += 2; windows++;
      }
    });
  }
  for (const [id, t] of tiles) {
    const g = new BufferGeometry(), set = (name: string, a: number[], n: number): void => { g.setAttribute(name, new BufferAttribute(new Float32Array(a), n)); }; set('position', t.pos, 3); set('normal', t.nrm, 3); set('uv', t.uv, 2); set('color', t.col, 4); ['aWhat', 'aWide', 'aHigh', 'aOut'].forEach((name, k) => set(name, t.says[k]!, 1)); g.setIndex(t.index);
    const m = new Mesh(g, materials[id.split(' ')[0] as 'awake']), [thin, gone] = LEAVES.block; m.name = `towers ${id}`; far(m, 'none', { thin, gone, from: 'own middle' }); throwsShade(m, false); castsShadow(m, false); into.add(m);
  }
  told.blocks = Object.values(told).reduce((a, v) => a + v, 0); told.triangles = triangles; told.windows = windows; return told;
}
