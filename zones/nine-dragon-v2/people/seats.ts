// What people sit on and at, for phones: their plainer city leaves much of it out, and then they would sit in the air.
// The shapes, places and colours are that game's (its src/night/stages.ts and square.ts). Each is a hair larger there than the city's own, which it covers where that is drawn.
import { HELD, root, type Sheet } from './sheet.ts';

type V3 = readonly [number, number, number];
/** Its paints as one colour each: the mean of the picture times the tint (its src/night/parts.ts). Red and tile are darker, as grime makes them there: beside them stand the city's own stools */
const RED: V3 = [0.17, 0.033, 0.02], TILE: V3 = [0.1, 0.15, 0.15], WOOD: V3 = [0.065, 0.026, 0.01], BOARDS: V3 = [0.081, 0.03, 0.012], IRON: V3 = [0.086, 0.053, 0.04], LACQUER: V3 = [0.093, 0.007, 0.003], GOLD: V3 = [0.335, 0.093, 0.017], BRASS: V3 = [0.86, 0.5, 0.13], CREAM: V3 = [0.74, 0.6, 0.4];
const MORE = 0.004;

/** Writes corners that hang on one bone, and keeps their triangles */
class Made {
  readonly list: number[] = []; readonly #sheet: Sheet; readonly #bone: number;
  constructor(sheet: Sheet, bone: number) { this.#sheet = sheet; this.#bone = bone; }
  #face(points: readonly V3[], normals: readonly V3[], colour: V3): void {
    const n = points.map((p, k) => this.#sheet.add(p, normals[k]!, [0, 0], [this.#bone, 0, 0, 0], [1, 0, 0, 0], [...colour.map(root), 1], [0.8, 0, 0], HELD));
    for (let k = 2; k < n.length; k++) this.list.push(n[0]!, n[k - 1]!, n[k]!);
  }
  /** a line of radius and height, turned round the middle */
  turned(line: readonly (readonly [number, number])[], colours: V3 | readonly V3[], sides: number, y = 0, x = 0, z = 0): this {
    for (let j = 0; j + 1 < line.length; j++) {
      const [r0, y0] = line[j]!, [r1, y1] = line[j + 1]!, long = Math.hypot(r1 - r0, y1 - y0), out = (y1 - y0) / long, up = (r0 - r1) / long, wide = (r: number): number => (r ? r + MORE : 0), colour = (typeof colours[0] === 'number' ? colours : colours[j]) as V3;
      const at = (a: number, r: number, h: number): V3 => [x + Math.cos(a) * wide(r), y + h + (up > 0.9 ? MORE : 0), z + Math.sin(a) * wide(r)], n = (a: number): V3 => [Math.cos(a) * out, up, Math.sin(a) * out];
      for (let i = 0; i < sides; i++) { const a = i / sides * Math.PI * 2, b = (i + 1) / sides * Math.PI * 2, q: [V3, V3][] = [[at(a, r0, y0), n(a)]]; if (r1) q.push([at(a, r1, y1), n(a)]); q.push([at(b, r1, y1), n(b)]); if (r0) q.push([at(b, r0, y0), n(b)]); this.#face(q.map((v) => v[0]), q.map((v) => v[1]), colour); }
    }
    return this;
  }
  box(lo: V3, hi: V3, colour: V3): this {
    for (const axis of [0, 1, 2]) for (const side of [0, 1]) {
      const u = (axis + 1) % 3, v = (axis + 2) % 3, n: [number, number, number] = [0, 0, 0]; n[axis] = side ? 1 : -1;
      const corner = (a: number, b: number): V3 => { const p: [number, number, number] = [0, 0, 0]; p[axis] = side ? hi[axis]! + MORE : lo[axis]! - MORE; p[u] = a ? hi[u]! + MORE : lo[u]! - MORE; p[v] = b ? hi[v]! + MORE : lo[v]! - MORE; return p; };
      this.#face((side ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]]).map(([a, b]) => corner(a!, b!)), [n, n, n, n], colour);
    }
    return this;
  }
}

export type Stool = 'red stool' | 'tile stool';
/** under whoever sits on it, hanging on a bone that never moves */
export const stool = (sheet: Sheet, bone: number, which: Stool): number[] => new Made(sheet, bone).turned([[0.17, 0], [0.13, 0.42], [0.19, 0.43], [0.19, 0.46], [0, 0.46]], which === 'red stool' ? RED : TILE, 8).list;
/** Which of a table's four stools somebody sits on: they take turns in red and tile */
export function stoolAt(tables: readonly (readonly [number, number, number?])[], x: number, z: number): Stool {
  const [tx, tz] = tables.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a)), turn = (Math.atan2(z - tz, x - tx) - tx) / (Math.PI / 2), k = ((Math.round(turn) % 4) + 4) % 4;
  if (Math.abs(Math.hypot(tx - x, tz - z) - 0.92) > 0.01 || Math.abs(turn - Math.round(turn)) > 0.01) throw new Error(`Nobody can sit at ${x} ${z}: no table has a stool there`);
  return k % 2 ? 'red stool' : 'tile stool';
}

export interface Set { id: string; at: V3; form: string; tall: number; round: number; make: (sheet: Sheet) => number[] }
type Tables = readonly (readonly [number, number, number?])[];
/** What stands by itself: the benches before the opera and at the northern railing, the great drum, and the tables of `bare` */
export function sets(room: { BENCHES: readonly (readonly [number, number, number])[]; VIEWS: { benches: readonly (readonly [number, number])[]; z: number }; MIDDLE: { x: number; z: number }; ROUND: { high: number }; TABLES: Tables }, bare: readonly number[]): Set[] {
  const bench = (long: number, deep: number, foot: number, top: V3, legs: V3) => (sheet: Sheet): number[] => { const m = new Made(sheet, 0).box([-long / 2, 0.41, -deep], [long / 2, 0.46, deep], top); for (const x of [0.25 - long / 2, long / 2 - 0.25]) m.box([x - foot, 0, 0.03 - deep], [x + foot, 0.41, deep - 0.03], legs); return m.list; };
  const drum = (sheet: Sheet): number[] => { const m = new Made(sheet, 0); for (const x of [-0.3, 0.3]) m.box([x - 0.035, 0, -0.3], [x + 0.035, 0.42, 0.3], WOOD); return m.turned([[0.36, 0], [0.45, 0.22], [0.45, 0.36], [0.37, 0.56], [0.35, 0.57], [0, 0.57]], [LACQUER, LACQUER, LACQUER, BRASS, CREAM], 14, 0.36).list; };
  return [
    ...room.BENCHES.map(([a, b, z], i): Set => ({ id: `bench-${i}`, at: [(a + b) / 2, 0, z], form: 'bench', tall: 0.5, round: 1.6, make: bench(3, 0.17, 0.04, BOARDS, WOOD) })),
    ...room.VIEWS.benches.map(([a, b], i): Set => ({ id: `view-bench-${i}`, at: [(a + b) / 2, 0, room.VIEWS.z], form: 'view bench', tall: 0.5, round: 1.3, make: bench(2.4, 0.18, 0.05, WOOD, IRON) })),
    { id: 'drum', at: [room.MIDDLE.x, room.ROUND.high, room.MIDDLE.z + 0.78], form: 'drum', tall: 0.95, round: 0.5, make: drum },
    ...bare.map((i): Set => {
      // (a pot of tea and three bowls stand on each, and a steamer on every third)
      const [x, z, y = 0] = room.TABLES[i]!, pot = i % 2 ? TILE : GOLD, steamer = i % 3 === 0;
      return { id: `table-${i}`, at: [x, y, z], form: `table ${i % 2} ${steamer}`, tall: 1, round: 0.6, make: (sheet) => {
        const m = new Made(sheet, 0).turned([[0.26, 0], [0.06, 0.05], [0.05, 0.7], [0.56, 0.72], [0.56, 0.76], [0, 0.76]], WOOD, 12).turned([[0.07, 0], [0.11, 0.07], [0.06, 0.15], [0, 0.17]], pot, 7, 0.76, 0.04, -0.05);
        for (let k = 0; k < 3; k++) m.turned([[0.045, 0], [0.085, 0.05], [0.07, 0.045], [0, 0.03]], CREAM, 6, 0.76, Math.cos(k * 2.1 + i) * 0.34, Math.sin(k * 2.1 + i) * 0.34);
        return (steamer ? m.turned([[0.15, 0], [0.15, 0.2], [0, 0.23]], [0.6, 0.36, 0.14], 8, 0.76, -0.2, 0.16) : m).list;
      } };
    }),
  ];
}
