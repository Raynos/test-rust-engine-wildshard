// Everything flat that wears a picture: windows and open shop fronts with a room behind them, boards with words, painted street signs and pasted bills.
import { BufferAttribute, BufferGeometry, Mesh, Vector3, type Group, type Material, type Matrix4 } from 'three';
import { far } from '@engine2/sdk';
import more from '../assets/prints.json' with { type: 'json' };
import places from '../assets/signs.json' with { type: 'json' };
import type { Dressed } from './dressed.ts';
import { room } from './room.ts';

type V = readonly [number, number, number];
/** `room`: 0 to 7 the painted rooms, 8 to 13 the painted shops, and 16 more for a home that wants a net curtain close by; 32 more for one whose bars aren't built */
export interface Pane { at: V; right: V; up: V; wide: number; tall: number; room: number; lit: number; colour?: V }
export const PANE = ['aWide', 'aTall', 'aRoom', 'aLit'] as const, PRINT = ['aGlow', 'aOld'] as const;
const BLOCK = 50, MIDDLE = 250, /** m: the side of a tile of words that are there only near by */ NEAR = 16;

class Sheet {
  private readonly p: number[] = []; private readonly n: number[] = []; private readonly t: number[] = []; private readonly c: number[] = []; private readonly more: number[][]; private readonly index: number[] = [];
  private readonly names: readonly string[];
  constructor(names: readonly string[]) { this.names = names; this.more = names.map(() => []); }
  /** four corners from the lower left one, seen from before it; `out` metres before the wall */
  add(at: V, right: V, up: V, wide: number, tall: number, [u, v, du, dv]: readonly number[], colour: V, numbers: readonly number[], out: number, alpha = 1): void {
    const n: V = [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]], first = this.p.length / 3;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) { for (let k = 0; k < 3; k++) { this.p.push(at[k]! + right[k]! * a * wide + up[k]! * b * tall + n[k]! * out); this.n.push(n[k]!); this.c.push(colour[k]!); } this.c.push(alpha); this.t.push(u! + a * du!, v! + b * dv!); this.more.forEach((m, k) => m.push(numbers[k]!)); }
    this.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  build(): BufferGeometry { const g = new BufferGeometry(), put = (name: string, a: number[], size: number): void => { g.setAttribute(name, new BufferAttribute(new Float32Array(a), size)); }; put('position', this.p, 3); put('normal', this.n, 3); put('uv', this.t, 2); put('color', this.c, 4); this.names.forEach((name, k) => put(name, this.more[k]!, 1)); g.setIndex(this.index); return g; }
}
/** The room's own dice: a pane throws four of them by its light (its src/look/parts/panes.ts, and `hash` of three's nodes). They say how deep its room is, and whether a curtain or a blind hangs there and in which colour. */
const hash = (seed: number): number => { const s = (Math.imul(Math.trunc(seed) >>> 0, 747796405) + 2891336453) >>> 0, w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0; return (((w >>> 22) ^ w) >>> 0) / 2 ** 32; };
/** `code`: what doesn't come in degrees. `alpha`: the first two dice in 16 steps each, in the 8 bits of a corner's alpha */
export function dice(lit: number): { code: number; alpha: number } {
  const F = Math.fround, x = F(F(lit) * F(97.31)), seed = F(x - Math.floor(x)), h1 = hash(F(F(seed * 9173) + 1)), h2 = hash(F(F(seed * 5501) + 2)), h3 = hash(F(F(seed * 3307) + 3)), turned = hash(F(F(seed * 7177) + 4)) >= .5, kind = Math.floor(h3 * 5), step = (v: number): number => Math.min(15, Math.floor(v * 16));
  return { code: (turned ? 64 : 0) + (kind <= 1 ? 128 : kind === 4 ? 256 : 0) + (h2 < .45 ? 0 : h1 < .6 ? 512 : 1024), alpha: (step(h1) * 16 + step(h2)) / 255 };
}

/** m: where a sign that hangs over the whole city goes, and up to where it is asked for. It has to go somewhere: what stays for good is part of the city's own shape, and only the
 *  finest step of that has pictures, the others a colour at each corner. With a third of the detail the theatre's name was an empty board from 180 m on. At 1,600 m its 24 m are some
 *  30 pixels. It is asked for from further off, for with less detail that comes nearer. */
export const TALL = { gone: 1600, loads: 4800 } as const;
/** The districts whose own signs are plain pictures. */
const DULL = new Set(['red-door', 'kitchen-line', 'drowned-market', 'first-station']);
export function flat(d: Dressed, homes: readonly Pane[], into: Group, materials: { pane: Material; room: Material; board: Material; print: Material; /** the night market's: one sees them from behind too */ market: Material; /** painted signs from sheets of a district's own (tools/prints.ts) */ more: Material }, wanted: (district: string) => boolean): Record<string, number> {
  const blocks = new Map<string, { sheet: Sheet; what: string; gone: number }>(), told: Record<string, number> = { panes: d.panes.length, homes: homes.length, boards: d.boards.length, prints: d.prints.length, bills: d.bills.length };
  const block = (what: string, at: V, names: readonly string[], gone = 0): Sheet => { const t = what === 'word' ? NEAR : BLOCK, id = `${what} ${Math.floor(at[0] / t)} ${Math.floor((at[1] - MIDDLE) / t)} ${Math.floor(at[2] / t)}`; let b = blocks.get(id); if (!b) blocks.set(id, (b = { sheet: new Sheet(names), what, gone })); return b.sheet; };
  for (const [what, q] of [...(d.panes as Pane[]).map((p) => ['room', p] as const), ...homes.map((p) => ['pane', p] as const)]) { if (Math.abs(q.at[0]) > 249 || Math.abs(q.at[2]) > 249) continue; const is = dice(q.lit), c = q.colour ?? [1, 1, 1], top = Math.max(1, ...c); block(what, q.at, PANE, 222).add(q.at, q.right, q.up, q.wide, q.tall, [0, 0, 1, 1], [c[0] / top, c[1] / top, c[2] / top], [q.wide, q.tall, q.room + (q.room % 16 < 8 ? is.code : is.code & ~448) /* (a shop has no curtain, no blind, and is never the other way round) */, Math.min(1.6, q.lit * top)], 0, is.alpha); }
  const place = (name: string): number[] => { const r = (places as Record<string, number[]>)[name]; if (!r) throw new Error(`there is no picture "${name}"`); return [r[0]!, r[1]! + r[3]!, r[2]!, -r[3]!]; }, x = new Vector3(), y = new Vector3(), z = new Vector3();
  for (const b of d.boards) block(b.near ? 'word' : 'board', b.at, PRINT, b.near ? 48 : 222).add(b.at, b.right, b.up, b.wide, b.tall, place(`word ${b.id}`), [1, 1, 1], [Math.min(4, b.glow * 1.7), .4], .002);
  // (a bill is a square on the sheet with air round it)
  for (const b of d.bills) block('bill', b.at, PRINT, 130).add(b.at, b.right, b.up, b.wide, b.tall, place(`bill ${b.id}`), [1, 1, 1], [0, 1], .006);
  // The room's paint: the picture at .72 of its colour, never dirty (the shader takes .8 of what it gets). The night market has a list of its own, and of its great sign one face still burns, darker behind its tubes.
  for (const q of d.prints) {
    const market = q.district === 'night-market', own = market ? (places as Record<string, number[]>)[`market ${q.name}`] : undefined, burns = own && q.name === 'market', c = (own ? { size: own.slice(4), tubes: burns } : market ? undefined : room.CUT[q.name]) as { size: readonly [number, number]; tubes?: unknown; dull?: number } | undefined, m = q.at as Matrix4 | undefined; if (!c || !m?.elements) { told.unknown = (told.unknown ?? 0) + 1; continue; }
    m.extractBasis(x, y, z); const [w, h] = c.size, at: V = [0, 1, 2].map((k) => m.elements[12 + k]! + q.zero[k] - x.getComponent(k) * w / 2 - y.getComponent(k) * h / 2) as unknown as V;
    block(market ? c.tubes ? 'market tubes' : 'market' : c.tubes ? 'tubes' : 'print', at, PRINT, 222).add(at, x.toArray() as V, y.toArray() as V, w, h, place(`${own ? 'market' : 'sign'} ${q.name}`), burns ? [.45, .45, .45] : [.9, .9, .9], [c.tubes ? (burns ? -2.2 : -2.4) : 0, /* (how dull it is: the market's are all alike) */ -(c.dull ?? .5)], 0);
  }
  // (what hangs over the whole city is a shape of its own too: the theatre's name is 24 m tall)
  for (const q of more) if (q.district === 'skyline' || wanted(q.district)) { told.more = (told.more ?? 0) + 1; block(q.district === 'skyline' ? 'more tall' : 'more', q.at as unknown as V, PRINT, q.district === 'skyline' ? TALL.gone : 222).add(q.at as unknown as V, q.right as unknown as V, q.up as unknown as V, q.wide, q.tall, q.on, ((q as { dye?: number[] }).dye ?? [1, 1, 1]) as unknown as V, [q.glow, /* (a sign that is a picture and nothing else is as dull as the room has it, terrace/signs.ts: with the gloss of lacquer two lamps washed the theatre's name away) */ DULL.has(q.district) ? -.62 : .2], /* (what shines by itself hangs 6 mm before a lit plate in the room; from 30 m off that is less than a dot, and the plate came through the words) */ q.glow > 0 ? .02 : 0); }
  for (const [id, { sheet, what, gone }] of blocks) { const m = new Mesh(sheet.build(), what === 'pane' ? materials.pane : what === 'room' ? materials.room : what === 'more' || what === 'more tall' ? materials.more : what === 'market' || what === 'market tubes' ? materials.market : what === 'print' || what === 'bill' ? materials.print : materials.board); m.name = `flat ${id}`; if (gone) far(m, 'none', { gone, thin: Math.round(gone * (what === 'bill' ? .7 : .79)), from: 'own middle', ...(what === 'more tall' ? { loads: TALL.loads } : {}) }); into.add(m); }
  return told;
}
