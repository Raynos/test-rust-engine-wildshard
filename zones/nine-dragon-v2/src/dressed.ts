// Lets the room draw its 133 districts, a little plainer than it does for somebody who stands right before a thing.
import more from '../assets/more-lamps.json' with { type: 'json' };
import { readFileSync } from 'node:fs';
import { Matrix4, Vector3, type BufferGeometry } from 'three';
import type { Asked, Leafed, Stemmed } from './foliage.ts';
import { Boxes } from './hidden.ts';
import { listen, marksIn, turned, type Drawn } from './repeats.ts';
import { room, type Lamp } from './room.ts';

/** m: thinner things are left out: nobody sees them even close by. All the others are there, and leave by their size (simple.ts, LEAVES). */
const LEAST = .003;
/** m: a bevel is drawn from here on */
const BEVEL = .04;
/** a tiled pillar or parapet keeps its narrow edge strip, however fine: one sees it at every corner, and in two districts they are a thousandth of the triangles */
const stripped = (paint: any, s: readonly number[]): boolean => String(paint.scan ?? '').startsWith('tile-') && s[1]! >= .3;
/** sides that a bar of this radius has */
const sidesOf = (r: number): number => (r < .02 ? 3 : r < .045 ? 4 : r < .08 ? 5 : r < .14 ? 7 : r < .3 ? 9 : 12);

type P3 = readonly [number, number, number];
export interface Laid { from: number; to: number; frame: Matrix4; lo: P3; hi: P3; /** which of its sides it lacks, by the room's letters: x X y Y z Z */ skip: string; /** m: how wide the strip at its edges is, 0 without one */ cut: number }
/** A big box that lacks more than its foot is a house with its front left out, and what lies in that is seen: a window's glass and its bars. So it hides nothing. */
export const isOpen = ({ lo, hi, skip }: Laid): boolean => /[^y]/.test(skip) && [0, 1, 2].map((a) => Math.abs(hi[a]! - lo[a]!)).sort((a, b) => a - b)[1]! > 1;
/** a straight bar */
export interface Bar { from: number; to: number; frame: Matrix4; a: P3; b: P3; r: number; sides: number }
const laid = new WeakMap<object, Laid[]>(), bars = new WeakMap<object, Bar[]>(), grown = new WeakMap<object, Leafed[]>(), stems = new WeakMap<object, Stemmed[]>();
/** a line without the points that lie within `off` of the way between their neighbours; one that closes keeps them all */
function straighter(line: readonly P3[], off: number): readonly P3[] {
  if (line.length < 3 || Math.hypot(line[0]![0] - line.at(-1)![0], line[0]![1] - line.at(-1)![1], line[0]![2] - line.at(-1)![2]) < .02) return line; const keep = new Uint8Array(line.length); keep[0] = keep[line.length - 1] = 1;
  const cut = (i: number, j: number): void => { const a = line[i]!, b = line[j]!, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; let most = off, at = -1; for (let k = i + 1; k < j; k++) { const e = [0, 1, 2].map((q) => line[k]![q]! - a[q]!), t = Math.min(1, Math.max(0, (e[0]! * d[0]! + e[1]! * d[1]! + e[2]! * d[2]!) / l / l)), far = Math.hypot(...e.map((v, q) => v - d[q]! * t)); if (far > most) { most = far; at = k; } } if (at > 0) { keep[at] = 1; cut(i, at); cut(at, j); } };
  cut(0, line.length - 1); return line.filter((_, i) => keep[i]);
}
let plainNow = false;
export function plainer(): void {
  if (plainNow) return; plainNow = true;
  const P = room.Shape.prototype, { box, tube } = P, G = room.Green.prototype;
  room.DETAIL.least = 0; room.FEW.most = 0; // (0: the room's own dice. With fewer seeds more things are copies, and then crates, fruit and doors aren't the room's)
  P.box = function (lo: P3, hi: P3, paint: any, o: any = {}): void {
    const s = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]].sort((a, b) => a - b); if (s[1]! < LEAST && !paint.glow) return;
    const from = this.triangles * 3, plain = (o.bevel ?? 0) < BEVEL && !stripped(paint, s); box.call(this, lo, hi, paint, plain ? { ...o, bevel: 0 } : o);
    let l = laid.get(this); if (!l) laid.set(this, (l = [])); l.push({ from, to: this.triangles * 3, frame: this.m.clone(), lo: [...lo], hi: [...hi], skip: o.skip ?? '', cut: plain ? 0 : Math.min(o.bevel ?? 0, s[0]! / 2.01) });
  };
  P.tube = function (line: readonly P3[], r: number, paint: any, sides = 8, ends = false): void { if (r * 2 < LEAST && !paint.glow) return; const from = this.triangles * 3, way = straighter(line, Math.min(.03, Math.max(.012, r * .5))), n = Math.min(sides, sidesOf(r)); tube.call(this, way, r, paint, n, ends && r > .03);
    // (a bent wire or a thin pipe is as many bars as it has straight stretches; nobody sees that they aren't joined)
    const many = way.length - 1, to = this.triangles * 3, each = n * 6; if (many > 1 && (r > .06 || to - from !== many * each)) return; let l = bars.get(this); if (!l) bars.set(this, (l = [])); const frame = this.m.clone();
    if (many === 1) l.push({ from, to, frame, a: way[0]!, b: way[1]!, r, sides: n }); else for (let i = 0; i < many; i++) l.push({ from: from + i * each, to: from + (i + 1) * each, frame: frame.clone(), a: way[i]!, b: way[i + 1]!, r, sides: n });
  };
  room.TURNED.say = (from: number, s: any, _at: P3, line: readonly (readonly [number, number])[], _paint: unknown, sides = 14, o: { from?: number } = {}) => turned(s, from, line, sides, o.from ?? 0);
  const leaf = G.leaf; G.leaf = function (o: Asked): void { const from = this.triangles * 3; leaf.call(this, o); let l = grown.get(this); if (!l) grown.set(this, (l = [])); l.push({ from, to: this.triangles * 3, frame: this.m.clone(), asked: o }); };
  const stem = G.stem; G.stem = function (line: readonly P3[], thick: number, tint: unknown, o: { sides?: number } = {}): void { const from = this.triangles * 3; stem.call(this, line, thick, tint, o); let l = stems.get(this); if (!l) stems.set(this, (l = [])); l.push({ from, to: this.triangles * 3, frame: this.m.clone(), line, thick, sides: o.sides ?? 4 }); };
  listen(P, ['at', 'box', 'sweep']); listen(G, ['at', 'leaf', 'stem']);
}

/** Which sheet of the room a mesh is painted from. */
export type Skin = 'scan' | 'leaf' | 'cloth' | 'awning' | 'goods' | 'rock';
/** Districts that keep their paving damp (the `damp` in their look.ts): 1 so that lamps lie in it, 2 soaked and dark, slab by slab, 3 as wet as its paint says, and lighter while its lamps burn (`stone`, in the room the square's alone. All but the Night Market have their lamps lying in it, assets/lines.json). */
const DAMP: Record<string, 1 | 2 | 3> = { ...Object.fromEntries('black-streets engine-row foundry-rolls foundry hum-street kitchen-line porters-row red-door riverside riverside-street station-road the-well west-market'.split(' ').map((k) => [k, 1])), 'night-market': 2, 'dragon-gate': 3 };
export interface Piece extends Drawn { skin: Skin; /** the small goods of the rooms that stand open, which the room draws only close by */ goods?: boolean; /** how wet its paving is kept */ damp?: 1 | 2 | 3; /** m from the eye: its copies thin out and are gone, and not with their size */ leaves?: readonly [number, number]; /** all its places: its geometry is the first of them, and the others are not in it */ places?: Matrix4[]; /** and the dye of each */ dyes?: Float32Array; /** it wears the plain city's light, not a district's */ city?: true; district: string; /** its boxes, in the order they were drawn */ laid: readonly Laid[]; /** and its straight bars */ bars: readonly Bar[]; /** and its leaves, and the stems among them */ grown?: readonly Leafed[]; stems?: readonly Stemmed[] }
/** Paving that the room leaves out where people walk. Lady Sung's street: right of her house its solid floor goes 1 m further than its stones, and through that strip one saw the quay 46 m below. One more row of the same stones, along (m) and across, by the street's own measures (its where.ts) */
const PAVED: Record<string, (look: any) => void> = { 'riverside-street': ({ wet }) => {
  const turn = 20.5 * Math.PI / 180, c = Math.cos(turn), s = Math.sin(turn), y = 110.03, [from, to, near, far] = [2.42, 6.9, -5.79, -6.86], at = (l: number, w: number, h: number): P3 => [-93.1 + c * l - s * w, h, -17.6 + s * l + c * w], lay = (l: number, m: number, h: number, paint: object, uv?: object): void => wet.quad(at(l, near, h), at(m, near, h), at(m, far, h), at(l, far, h), paint, uv);
  lay(from, to, y - .012, { scan: 'plain', tint: [.012, .01, .009], wet: .5 });
  [.93, .8, 1.08, .88].forEach((k, i) => { const wide = (to - from) / 4, l = from + i * wide; lay(l + .006, l + wide - .006, y, { scan: 'paving-granite', tint: [1.7 * k, 1.24 * k, .88 * k], wet: .12 + i * .05, grime: .4 + i * .1 }, { u0: i * 1.3, v0: i * .7 }); });
} };
export interface Dressed { pieces: Piece[]; lamps: Lamp[]; panes: any[]; boards: any[]; bills: any[]; prints: any[]; solids: any[]; /** what of a district stops light, by the room's own list (src/zone/city/dress.ts, relists): far less than what it draws, or a sign's own case would darken the wall it hangs on */ stops: any[]; /** all boxes of all districts */ boxes: Boxes }

const SKINS: readonly (readonly [string, Skin])[] = [['near', 'scan'], ['wet', 'scan'], ['green', 'leaf'], ['cloth', 'cloth'], ['awnings', 'awning'], ['sails', 'awning'], ['goods', 'goods'], ['rock', 'rock']];

/** What a block of the room's street kit has drawn, in the block's own metres. */
export function piecesOf(block: any, name: string): Piece[] {
  const out: Piece[] = [];
  for (const [k, skin] of [['walls', 'scan'], ['leaves', 'leaf'], ['washing', 'cloth'], ['awnings', 'awning'], ['goods', 'goods']] as const) {
    const s = block[k]; if (!s.triangles) continue; const g = s.build() as BufferGeometry;
    out.push({ name: `${name} ${k}`, district: name, skin, geometry: g, marks: [], laid: laid.get(s) ?? [], bars: bars.get(s) ?? [], look: () => 0, dye: () => [.5, .5, .5] });
  }
  return out;
}
/** What the room hangs in the night market besides (src/night/dress.ts, BOARDS): boards over the passages' shops and by the corner where they play, and the back of the board on the lamp post. */
const BOARDS: readonly (readonly [name: string, at: P3, turn: number, big: number])[] = [['tea', [4.5, 2.5, 5.645], 0, 1.3], ['buns', [4.5, 2.65, 4.355], 180, 1.4], ['noodles', [5.145, 2.75, 5.1], 90, 1.2], ['snacks', [-2.12, 2.1, 12.6], -90, 1]];
const hung = (all: readonly { name: string; at: Matrix4 }[]): { name: string; at: Matrix4 }[] => [
  ...all.filter((q) => q.name === 'hour').map((q) => ({ name: q.name, at: q.at.clone().multiply(new Matrix4().makeTranslation(0, 0, -.03)).multiply(new Matrix4().makeRotationY(Math.PI)) })),
  ...BOARDS.map(([name, at, turn, big]) => ({ name, at: new Matrix4().makeRotationY(turn * Math.PI / 180).scale(new Vector3(big, big, big)).setPosition(...at) })),
];
/** Lamps that the room hangs in a district's look.ts and not where it draws its shapes: Black Streets has no others. Only those that burn all the time, with what they hang on where it stands here. In the city's metres */
const MORE = more as unknown as Record<string, readonly Lamp[]>;
/** The lamps before the rooms' doors. m: how far they reach (its src/zone/city/indoors.ts, REACH), and how near its lamp a door's pane begins; what is left of one before a door that is only ajar */
const DOOR = { reach: 8, wide: 2.5, ajar: .3 } as const;
/** `only`: some districts alone, for quick looks */
export function dress(only?: (district: string) => boolean, boxes = new Boxes()): Dressed {
  plainer();
  const out: Dressed = { pieces: [], lamps: [], panes: [], boards: [], bills: [], prints: [], solids: [], stops: [], boxes };
  for (const [path, draw] of Object.entries(room.districts) as [string, (o: { phone: boolean }) => any][]) {
    const district = path.split('/').at(-2)!; if (only && !only(district)) continue;
    const d = draw({ phone: false }), at = [d.at?.x ?? 0, d.at?.y ?? 0, d.at?.z ?? 0] as const, moved = <T extends { at: P3 }>(l: T): T => ({ ...l, at: [l.at[0] + at[0], l.at[1] + at[1], l.at[2] + at[2]] });
    PAVED[district]?.(d.look);
    const add = (skin: Skin, name: string, s: any, up = 0): void => {
      for (const k of ['panes', 'boards', 'bills'] as const) for (const q of s?.[k] ?? []) out[k].push(moved(q));
      if (!s?.triangles) return;
      const marks = marksIn(s), own = laid.get(s) ?? [], rods = bars.get(s) ?? [], leaves = grown.get(s), stalks = leaves ? stems.get(s) ?? [] : [], g = s.build() as BufferGeometry, t = g.getAttribute('aTint')?.array, f = g.getAttribute('aSurf')?.array;
      if (at.some((v) => v) || up) { g.translate(at[0], at[1] + up, at[2]); const go = (m: typeof marks): void => { for (const q of m) { q.frame.elements[12]! += at[0]; q.frame.elements[13]! += at[1] + up; q.frame.elements[14]! += at[2]; go(q.kids); } }; go(marks); for (const l of [...own, ...rods, ...leaves ?? [], ...stalks]) { l.frame.elements[12]! += at[0]; l.frame.elements[13]! += at[1] + up; l.frame.elements[14]! += at[2]; } }
      for (const l of own) if (!isOpen(l)) boxes.framed(l.frame, l.lo, l.hi, l.cut);
      out.pieces.push({
        name: `${district} ${name}`, district, skin, geometry: g, marks, laid: own, bars: rods, ...(leaves ? { grown: leaves, stems: stalks } : {}), damp: name === 'wet' ? DAMP[district] : undefined, ...(name === 'near' ? { goods: true } : {}),
        // (what it is made of, whether it shines, and whether it is bare metal)
        sheet: skin === 'cloth' || skin === 'awning' || skin === 'goods', look: f ? (i) => f[i * 4]! * 4 + (f[i * 4 + 2]! > 2 ? 1 : 0) + (f[i * 4 + 3]! > 127 ? 2 : 0) : () => -SKINS.findIndex((q) => q[1] === skin) - 1,
        dye: t ? (i) => [t[i * 4]! / 255, t[i * 4 + 1]! / 255, t[i * 4 + 2]! / 255] : () => [.5, .5, .5],
      });
    };
    for (const [n, s] of Object.entries(d.look.shapes)) add('scan', n, s);
    // (damp ground lies 3 mm over the dry floor under it: the room does the same)
    for (const [k, skin] of SKINS) add(skin, k, d.look[k], k === 'wet' ? .003 : 0);
    for (const l of d.loose ?? []) add('scan', `loose ${l.name}`, l.shape);
    for (const l of d.lamps ?? []) out.lamps.push(moved(l));
    for (const l of MORE[district] ?? []) out.lamps.push(l);
    for (const q of d.prints ?? []) out.prints.push({ ...q, district, zero: at }); if (district === 'night-market') out.prints.push(...hung(d.prints).map((q) => ({ ...q, district, zero: at })));
    const there = (s: any): any => ({ ...s, x: s.x + at[0], y: s.y + at[1], z: s.z + at[2] }); out.stops.push(...(d.solids ?? []).map((s: any) => ({ ...there(s), district }))); /* (`d.solids` is what the light has, coarse and with doorways shut; people walk on `d.ground.solids` alone, as in the room's dress.ts) */ out.solids.push(...(d.ground?.solids ?? []).map(there));
  }
  // (the open doors of the rooms belong to no district: what one sees through them, and their signs. Their wood is in src/own.ts)
  if (!only || only('the-city')) {
    const { panes, boards, lamps } = JSON.parse(readFileSync(new URL('../assets/doors.json', import.meta.url), 'utf8')) as { panes: { at: P3 }[]; boards: object[]; lamps: (Omit<Lamp, 'reach' | 'kind'> & { reach?: number })[] }; out.panes.push(...panes); out.boards.push(...boards);
    // Before each of them burns a lamp, low, so that its light lies on the ground there (its src/zone/open/rooms.ts, `burns`: the room lights those within 30 m). A door that is only ajar shows no room, and its lamp has less than a third.
    // (those with a reach of their own hang over the plain city's landings: its light has them)
    for (const { at, colour, power, reach } of lamps) if (!reach) { const open = panes.some((p) => Math.hypot(p.at[0] - at[0], p.at[1] - at[1], p.at[2] - at[2]) < DOOR.wide); out.lamps.push({ at, colour, power: open ? power : power * DOOR.ajar, reach: DOOR.reach, kind: 'lamp' }); }
  }
  return out;
}
