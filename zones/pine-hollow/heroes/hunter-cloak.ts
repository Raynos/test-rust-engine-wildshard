// The hunter's cloak on bones. Pine Hollow moves its cloth point by point on the processor; here a few bones move it, and
// each is put where it keeps the cloth nearest to the room's.
import { Matrix4, Quaternion, Vector3 } from 'three';

/** Bones across the back and down it, as parts of the cloth. The row at the shoulders hangs on the chest itself. */
export const ACROSS = [0, 1 / 3, 2 / 3, 1] as const, DOWN = [0.36, 0.68, 1] as const;
export const COUNT = ACROSS.length * DOWN.length;
/** Rounds in which each bone in turn makes good what the others leave: from nothing, and from the moment before. */
const ROUNDS = [40, 8] as const;

export interface Cloth {
  /** At rest, from the feet: `across` columns in each row. */
  rest: Float32Array; across: number; down: number;
  /** Four bones for each corner, and how much of each. 0 is the chest, then these. */
  bones: Uint8Array; weights: Float32Array;
  /** Where each bone rests. */
  nodes: Vector3[];
}

/** The cloth between its bones: each corner follows the four round it. */
export function hang(rest: Float32Array, across: number, down: number): Cloth {
  const n = across * down, bones = new Uint8Array(n * 4), weights = new Float32Array(n * 4), rows = [0, ...DOWN], between = (list: readonly number[], v: number): [number, number] => { let i = 0; while (i < list.length - 2 && v > list[i + 1]!) i++; return [i, (v - list[i]!) / (list[i + 1]! - list[i]!)]; };
  const number = (row: number, column: number): number => (row === 0 ? 0 : 1 + (row - 1) * ACROSS.length + column);
  for (let i = 0; i < n; i++) {
    const [r, y] = between(rows, Math.floor(i / across) / (down - 1)), [c, x] = between(ACROSS, (i % across) / (across - 1)), share = new Map<number, number>();
    for (const [row, column, w] of [[r, c, (1 - y) * (1 - x)], [r, c + 1, (1 - y) * x], [r + 1, c, y * (1 - x)], [r + 1, c + 1, y * x]] as const) if (w > 1e-6) share.set(number(row, column), (share.get(number(row, column)) ?? 0) + w);
    [...share].forEach(([b, w], k) => { bones[i * 4 + k] = b; weights[i * 4 + k] = w; });
  }
  const at = (u: number, v: number): Vector3 => new Vector3().fromArray(rest, (Math.round(v * (down - 1)) * across + Math.round(u * (across - 1))) * 3);
  return { rest, across, down, bones, weights, nodes: DOWN.flatMap((v) => ACROSS.map((u) => at(u, v))) };
}

/** How each bone moves the resting cloth to get nearest to `now`, all from the feet. `chest` does the same for the chest, and `before` is what it was a moment ago. */
export function fit(cloth: Cloth, now: Float32Array, chest: Matrix4, before?: readonly Matrix4[], rounds: number = ROUNDS[before ? 1 : 0]): { moves: Matrix4[]; put: Float32Array; off: number; most: number } {
  const { rest, bones, weights } = cloth, n = bones.length / 4, moves = [chest, ...cloth.nodes.map((_, i) => (before?.[i] ?? chest).clone())], put = new Float32Array(n * 3), r = new Vector3(), q = new Vector3();
  const add = (b: number, sign: number, list: readonly (readonly [number, number])[]): void => {
    const m = moves[b]!.elements;
    for (const [i, w] of list) { const x = rest[i * 3]!, y = rest[i * 3 + 1]!, z = rest[i * 3 + 2]!; for (let k = 0; k < 3; k++) put[i * 3 + k]! += sign * w * (m[k]! * x + m[k + 4]! * y + m[k + 8]! * z + m[k + 12]!); }
  };
  const own = moves.map((): [number, number][] => []);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (weights[i * 4 + k]! > 0) own[bones[i * 4 + k]!]!.push([i, weights[i * 4 + k]!]);
  own.forEach((list, b) => add(b, 1, list));
  for (let round = 0; round < rounds; round++) for (let b = 1; b < moves.length; b++) {
    const list = own[b]!;
    add(b, -1, list);
    // What is left for this bone to do, and the turn and step that do it best.
    const from = new Vector3(), to = new Vector3(), h = new Float64Array(9);
    let sum = 0;
    for (const [i, w] of list) { sum += w * w; from.addScaledVector(r.fromArray(rest, i * 3), w * w); to.x += w * (now[i * 3]! - put[i * 3]!); to.y += w * (now[i * 3 + 1]! - put[i * 3 + 1]!); to.z += w * (now[i * 3 + 2]! - put[i * 3 + 2]!); }
    from.divideScalar(sum); to.divideScalar(sum);
    for (const [i, w] of list) {
      r.fromArray(rest, i * 3).sub(from); q.set(now[i * 3]! - put[i * 3]! - w * to.x, now[i * 3 + 1]! - put[i * 3 + 1]! - w * to.y, now[i * 3 + 2]! - put[i * 3 + 2]! - w * to.z).multiplyScalar(w);
      const a = [r.x, r.y, r.z], c = [q.x, q.y, q.z];
      for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) h[j * 3 + k]! += a[j]! * c[k]!;
    }
    const turn = turnOf(h, new Quaternion().setFromRotationMatrix(moves[b]!));
    moves[b]!.makeRotationFromQuaternion(turn).setPosition(to.sub(from.applyQuaternion(turn)));
    add(b, 1, list);
  }
  let off = 0, most = 0;
  for (let i = 0; i < n; i++) { const d = Math.hypot(put[i * 3]! - now[i * 3]!, put[i * 3 + 1]! - now[i * 3 + 1]!, put[i * 3 + 2]! - now[i * 3 + 2]!); off += d / n; most = Math.max(most, d); }
  return { moves: moves.slice(1), put, off, most };
}

/** Metres: the squares in which the back of the body is looked at, their count, and where they begin, from the chest. */
const CELL = 0.01, CELLS = [90, 150] as const, FROM = [-0.45, -1.4] as const;
/** Squares round about that count too, as the cloth is straight between its corners, and the metres of air behind the body. */
const ROUND = 3, CLEAR = 0.014;
/** A leg that is so much farther back has not come through the cloth: it kicks out from under it. */
const KICK = [0.1, 0.2] as const;

/** How far a place, as seen from the chest, must go back to be behind the body. `at` has the body's corners, from the chest too. */
export function behind(at: Float32Array, index: Uint32Array): (x: number, y: number, z: number) => number {
  const [wide, high] = CELLS, back = new Float32Array(wide * high).fill(9), most = new Float32Array(wide * high);
  for (let t = 0; t < index.length; t += 3) {
    const [i, j, k] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3], x0 = (at[i]! - FROM[0]) / CELL, y0 = (at[i + 1]! - FROM[1]) / CELL, x1 = (at[j]! - at[i]!) / CELL, y1 = (at[j + 1]! - at[i + 1]!) / CELL, x2 = (at[k]! - at[i]!) / CELL, y2 = (at[k + 1]! - at[i + 1]!) / CELL, area = x1 * y2 - x2 * y1;
    if (Math.abs(area) < 1e-6) continue;
    for (let y = Math.max(0, Math.ceil(y0 + Math.min(0, y1, y2))); y <= Math.min(high - 1, y0 + Math.max(0, y1, y2)); y++) for (let x = Math.max(0, Math.ceil(x0 + Math.min(0, x1, x2))); x <= Math.min(wide - 1, x0 + Math.max(0, x1, x2)); x++) {
      const u = ((x - x0) * y2 - (y - y0) * x2) / area, v = ((y - y0) * x1 - (x - x0) * y1) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) back[y * wide + x] = Math.min(back[y * wide + x]!, at[i + 2]! + u * (at[j + 2]! - at[i + 2]!) + v * (at[k + 2]! - at[i + 2]!));
    }
  }
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) { let least = 9; for (let b = Math.max(0, y - ROUND); b <= Math.min(high - 1, y + ROUND); b++) for (let a = Math.max(0, x - ROUND); a <= Math.min(wide - 1, x + ROUND); a++) least = Math.min(least, back[b * wide + a]!); most[y * wide + x] = least; }
  return (px, py, pz) => {
    const x = Math.round((px - FROM[0]) / CELL), y = Math.round((py - FROM[1]) / CELL), in_ = x < 0 || y < 0 || x >= wide || y >= high ? 0 : pz - most[y * wide + x]! + CLEAR;
    return in_ <= 0 ? 0 : in_ * Math.max(0, Math.min(1, (KICK[1] - in_) / (KICK[1] - KICK[0])));
  };
}

/** The turn that brings one set of points best onto another (Horn 1987). `h` is the sum of their products; `guess` starts the search. */
function turnOf(h: Float64Array, guess: Quaternion): Quaternion {
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = h as unknown as [number, number, number, number, number, number, number, number, number];
  const m = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]];
  // Moved up, so that the greatest is also the farthest from 0.
  const more = m.reduce((most, row) => Math.max(most, row.reduce((s, v) => s + Math.abs(v), 0)), 1e-12);
  let v = [guess.w, guess.x, guess.y, guess.z];
  for (let i = 0; i < 40; i++) { const next = m.map((row, k) => row.reduce((s, x, j) => s + x * v[j]!, more * v[k]!)), long = Math.hypot(...next); v = next.map((x) => x / long); }
  return new Quaternion(v[1], v[2], v[3], v[0]);
}
