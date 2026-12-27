// The travel version's lawns: the same tufts in the same places, but tied into clumps of up to four, so that a lawn is a
// quarter as many copies. Grass on things that move can't thin out as copies do, so there every blade is a loose leaf of one shape.
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import { leaves } from '@engine2/sdk';

export interface Tuft { x: number; y: number; z: number; size: number; turn: number; nx: number; nz: number; colour: [number, number, number] }
/** Metres of lawn that one clump may cover, and how many tufts it holds at most. */
const CELL = 1.3, MOST = 4;
/** How far tufts stand from their clump's middle, in tuft heights. */
const SPREADS = [.5, .95, 1.6];
/** The room bends each tuft by its own height; a clump bends by the usual one. */
const HEIGHT = .54;

/** Seven bent blades of three triangles, standing at (x, z). */
function tuft(x: number, z: number, turn: number, size: number, pos: number[], uv: number[], idx: number[]): void {
  for (let b = 0; b < 7; b++) {
    const a = (b / 7) * Math.PI * 2 + b * .7 + turn, lean = (.22 + (b % 3) * .12) * size, h = (.75 + ((b * 37) % 10) / 28) * size, w = .052 * size, dx = Math.cos(a), dz = Math.sin(a), px = -dz * w, pz = dx * w, spread = (.1 + ((b * 13) % 7) * .035) * size;
    const ox = x + dx * spread, oz = z + dz * spread, base = pos.length / 3, mx = ox + dx * lean * .4, mz = oz + dz * lean * .4;
    pos.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, mx - px * .7, h * .5, mz - pz * .7, mx + px * .7, h * .5, mz + pz * .7, ox + dx * lean, h, oz + dz * lean);
    for (const t of [0, 0, .5, .5, 1]) uv.push(HEIGHT, t * (.75 + ((b * 37) % 10) / 28));
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
}
const geometry = (pos: number[], uv: number[], idx: number[], nor?: number[], col?: number[]): BufferGeometry => {
  const g = new BufferGeometry(), set = (name: string, list: number[], size: number) => g.setAttribute(name, new BufferAttribute(Float32Array.from(list), size));
  set('position', pos, 3); set('normal', nor ?? pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3); set('uv', uv, 2); if (col) set('color', col, 3); g.setIndex(idx); return g;
};

/** So many tufts, so far apart. The shapes are few, and each clump has its own turn. */
const shapes = new Map<string, BufferGeometry>();
function shape(n: number, wide: number): BufferGeometry {
  const key = `${n} ${wide}`; let g = shapes.get(key);
  if (!g) {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], r = n === 1 ? 0 : SPREADS[wide];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + Math.sin(i * 7.1 + n) * .35, out = r * (.85 + .3 * Math.abs(Math.sin(i * 12.3 + n * 3))); tuft(Math.cos(a) * out, Math.sin(a) * out, i * 1.9, .88 + .24 * Math.abs(Math.sin(i * 5.7 + n)), pos, uv, idx); }
    shapes.set(key, (g = geometry(pos, uv, idx)));
  }
  return g;
}

/** Ties tufts that stand together into clumps: each shape with its places and colours. */
export function clumps(tufts: readonly Tuft[]): [BufferGeometry, Matrix4[], [number, number, number][]][] {
  const cells = new Map<string, Tuft[]>(), out = new Map<BufferGeometry, [BufferGeometry, Matrix4[], [number, number, number][]]>();
  for (const t of tufts) { const k = `${Math.floor(t.x / CELL)} ${Math.floor(t.y / 3)} ${Math.floor(t.z / CELL)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(t); }
  for (const list of cells.values()) {
    // Neighbours go together: round the cell's middle, in groups as even as they come.
    const mx = list.reduce((s, t) => s + t.x, 0) / list.length, mz = list.reduce((s, t) => s + t.z, 0) / list.length, groups = Math.ceil(list.length / MOST);
    list.sort((a, b) => Math.atan2(a.z - mz, a.x - mx) - Math.atan2(b.z - mz, b.x - mx));
    for (let g = 0; g < groups; g++) {
      const own = list.slice(Math.round((g * list.length) / groups), Math.round(((g + 1) * list.length) / groups)), n = own.length, mean = (f: (t: Tuft) => number): number => own.reduce((s, t) => s + f(t), 0) / n;
      const x = mean((t) => t.x), y = mean((t) => t.y), z = mean((t) => t.z), s = mean((t) => t.size), nx = mean((t) => t.nx), nz = mean((t) => t.nz), apart = mean((t) => Math.hypot(t.x - x, t.z - z)) / s;
      const wide = apart < .72 ? 0 : apart < 1.25 ? 1 : 2, g2 = shape(n, wide), co = Math.cos(own[0].turn) * s, si = Math.sin(own[0].turn) * s;
      let into = out.get(g2); if (!into) out.set(g2, (into = [g2, [], []]));
      // Turned, sized, then sheared to stand on the slope.
      into[1].push(new Matrix4().set(co, 0, si, x, -nx * co + nz * si, s, -nx * si - nz * co, y, -si, 0, co, z, 0, 0, 0, 1));
      into[2].push([mean((t) => t.colour[0]), mean((t) => t.colour[1]), mean((t) => t.colour[2])]);
    }
  }
  return [...out.values()];
}

/** One shape of loose blades, one triangle each: from below and from afar it is the same lawn. */
export function looseBlades(tufts: readonly Tuft[]): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], nor: number[] = [], col: number[] = [], up = new Vector3();
  for (const t of tufts) for (let b = 0; b < 5; b++) {
    const a = (b / 5) * Math.PI * 2 + b * .7 + t.turn, lean = .3 + (b % 3) * .12, h = (.8 + ((b * 37) % 10) / 28) * t.size, w = .075 * t.size, dx = Math.cos(a), dz = Math.sin(a), out = (.1 + ((b * 13) % 7) * .035) * t.size, base = pos.length / 3;
    const put = (x: number, y: number, z: number, high: number): void => { pos.push(t.x + x, t.y + y - x * t.nx - z * t.nz, t.z + z); uv.push(t.size, high); up.set(t.nx, 1, t.nz).normalize(); nor.push(up.x, up.y, up.z); col.push(...t.colour); };
    put(dx * out + dz * w, 0, dz * out - dx * w, 0); put(dx * out - dz * w, 0, dz * out + dx * w, 0); put(dx * (out + lean * t.size), h, dz * (out + lean * t.size), h / t.size);
    idx.push(base, base + 1, base + 2);
  }
  return leaves(geometry(pos, uv, idx, nor, col), { each: 1 });
}
