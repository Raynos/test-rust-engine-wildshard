// Gathers corners into the meshes the zone is made of. Every corner is a place, the way its face looks, a colour, and four numbers for its shader.
import { BufferAttribute, BufferGeometry } from 'three';

export class Rows {
  data: Float32Array; length = 0; readonly wide: number;
  constructor(wide: number) { this.wide = wide; this.data = new Float32Array(wide * 192); }
  /** where the next row begins; there is room for it */
  next(): number { const at = this.length; if ((this.length += this.wide) > this.data.length) { const more = new Float32Array(this.data.length * 2); more.set(this.data); this.data = more; } return at; }
}
/** place 3, normal 3, colour 4, numbers 4 */
export const WIDE = 14;
export class Bin {
  /** three rows a triangle */
  readonly rows = new Rows(WIDE); uv: Rows | null = null;
  get triangles(): number { return this.rows.length / WIDE / 3; }
  /** One point for corners that agree in everything. `names` are the shader's names for its numbers; a triangle without size is left out. */
  geometry(names: readonly string[], move = [0, 0, 0]): BufferGeometry {
    const { data } = this.rows, n = this.rows.length / WIDE, uv = this.uv?.data, wide = WIDE + (uv ? 2 : 0), index = new Uint32Array(n), first = new Uint32Array(n), next = new Int32Array(n), heads = new Int32Array(1 << Math.max(4, Math.ceil(Math.log2(n + 1)))).fill(-1), bits = new Int32Array(wide), last = new Float32Array(wide); let count = 0;
    const lastInts = new Int32Array(last.buffer);
    const same = (a: number, b: number): boolean => { for (let k = 0; k < WIDE; k++) if (data[a * WIDE + k] !== data[b * WIDE + k]) return false; return !uv || (uv[a * 2] === uv[b * 2] && uv[a * 2 + 1] === uv[b * 2 + 1]); };
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < WIDE; k++) last[k] = data[i * WIDE + k]! + 0; if (uv) { last[WIDE] = uv[i * 2]!; last[WIDE + 1] = uv[i * 2 + 1]!; }
      bits.set(lastInts); let h = 0x811c9dc5; for (let k = 0; k < wide; k++) { h = Math.imul(h ^ bits[k]!, 0x01000193); h ^= h >>> 15; } h &= heads.length - 1;
      let j = heads[h]!; while (j >= 0 && !same(first[j]!, i)) j = next[j]!;
      if (j < 0) { j = count++; first[j] = i; next[j] = heads[h]!; heads[h] = j; } index[i] = j;
    }
    let to = 0; for (let i = 0; i < n; i += 3) { const a = index[i]!, b = index[i + 1]!, c = index[i + 2]!; if (a === b || b === c || a === c) continue; index[to++] = a; index[to++] = b; index[to++] = c; }
    const g = new BufferGeometry(), take = (from: number, size: number, off?: readonly number[]): BufferAttribute => { const a = new Float32Array(count * size); for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) a[i * size + k] = data[first[i]! * WIDE + from + k]! - (off?.[k] ?? 0); return new BufferAttribute(a, size); };
    g.setAttribute('position', take(0, 3, move)); g.setAttribute('normal', take(3, 3)); g.setAttribute('color', take(6, 4)); names.forEach((name, k) => g.setAttribute(name, take(10 + k, 1)));
    if (uv) { const a = new Float32Array(count * 2); for (let i = 0; i < count; i++) { a[i * 2] = uv[first[i]! * 2]!; a[i * 2 + 1] = uv[first[i]! * 2 + 1]!; } g.setAttribute('uv', new BufferAttribute(a, 2)); }
    g.setIndex(new BufferAttribute(index.slice(0, to), 1)); return g;
  }
}
