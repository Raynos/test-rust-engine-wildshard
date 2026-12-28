// Water that somebody can swim in. It goes into a small text file of its own beside the zone's, `name.water`, so a zone needn't be cooked
// again for it. What the lines mean is said at `Water::read` in crates/physics/src/water.rs.
import { ZoneError } from './errors.ts';

export interface WaterOptions {
  /** How high it stands at a place while it is still. Nothing, or -Infinity, where there is none. */
  high: (x: number, z: number) => number | undefined;
  /** The ground under it. Where that is less than 1 m down nobody swims. */
  bed: (x: number, z: number) => number;
  /** There is no water below this, such as in a cave or a dry world under the sea. Left out, 2 m below the bed. Past the square a cell of 2 m
   * takes the lowest that it finds in it. */
  low?: (x: number, z: number) => number;
  /** So many metres past the zone's square it goes on, at most 24: onto a beach that lies out there. No cell of it reaches further, the one on
   * the shore included, so the road round the zone stays dry. Left out, it ends with the square. */
  past?: number;
}

/** Where water ends in the open and is meant to: a throat, whose wall of water the zone draws. */
export interface OpenWater { x: number; z: number; /** Metres from its middle to the drawn wall, where that is widest. */ r: number }

/** Metres from one sample to the next. */
const CELL = 2;
/** The edge of the zone's square, in cells from its middle, and how many metres past it water may go: the road's own ground begins there. */
const SQUARE = 125, MOST_PAST = 24;
/** Less water than this over the bed is left out. */
const SHALLOW = 1;
/** Nobody swims in water that falls by more than this within a cell: a cell knows one height, and over its lower half they would swim in the air. Nor
 * does water go on onto a shore behind which the ground falls as far, such as the crest of a dam. */
const FALLS = 1;
/** Cells side by side share the lowest `low` of them, if theirs differ by no more than this. */
const SAME = 3;

/** What a zone says of its water. `zone.water` is one. */
export class Water {
  private readonly all: WaterOptions[] = [];
  private throat?: OpenWater;
  /** A sea, a lake or a river. Where two of them lie over each other, the lower one counts for who is under it. */
  add(options: WaterOptions): void {
    const { past = 0 } = options;
    if (!(past >= 0 && past <= MOST_PAST)) throw new ZoneError('zone.water.add', `it goes ${past} m past the zone's square`, `give 'past' as 0 to ${MOST_PAST} metres: further out lies the road`);
    this.all.push(options);
  }
  /** Says that inside this circle the water may end in the open. One in a zone, and no wider than what is drawn: `brims` in crates/physics leaves out
   * what lies in it, and tells how much that is. The engine takes no notice. */
  open(circle: OpenWater): void {
    if (this.throat) throw new ZoneError('zone.water.open', 'there is one already', 'a zone may have one opening in its water');
    if (![circle.x, circle.z, circle.r].every(Number.isFinite) || circle.r <= 0) throw new ZoneError('zone.water.open', 'its middle or its radius is no number', 'give x, z and r in metres');
    this.throat = circle;
  }
  /** The text of `name.water`, or nothing if there is no water to swim in. */
  text(): string | undefined {
    const lines = this.all.flatMap(rows), open = this.throat ? `open ${short(this.throat.x)} ${short(this.throat.z)} ${short(this.throat.r)}\n` : '';
    return lines.length ? `water 1\ncell ${CELL}\n${open}${lines.join('\n')}\n` : undefined;
  }
}

const short = (n: number): string => `${Math.round(n * 100) / 100 || 0}`;

function rows({ high, bed, low, past = 0 }: WaterOptions): string[] {
  const EDGE = SQUARE + Math.max(0, Math.floor((past - CELL / 2) / CELL)), wide = 2 * EDGE + 1, count = wide * wide, tops = new Float64Array(count).fill(-Infinity), beds = new Float64Array(count), place = (k: number): [number, number] => [(k % wide - EDGE) * CELL, (Math.floor(k / wide) - EDGE) * CELL];
  const falls = (x: number, z: number, top: number): boolean => {
    const half = CELL / 2, round = ([[half, 0], [-half, 0], [0, half], [0, -half]] as const).map(([dx, dz]) => high(x + dx, z + dz) ?? -Infinity).filter((h) => h !== -Infinity);
    return Math.max(top, ...round) - Math.min(top, ...round) > FALLS;
  };
  for (let k = 0; k < count; k++) {
    const [x, z] = place(k), top = high(x, z) ?? -Infinity;
    beds[k] = bed(x, z);
    if (Number.isNaN(top) || Number.isNaN(beds[k])) throw new ZoneError('zone.water', `its height at ${x}, ${z} isn't a number`, 'give one, or undefined where there is no water');
    if (top - beds[k]! >= SHALLOW && !falls(x, z, top)) tops[k] = top;
  }
  // Past the square a beach may begin with a step, and a cell knows one depth only: that of its deepest place, or somebody who swims over its deeper
  // half would drop out of the water. (Inside the square it is the depth at a cell's middle, as it always was.)
  const deepest = (k: number): number => {
    const [x, z] = place(k), at = (dx: number, dz: number): number => (low ? low(x + dx, z + dz) : bed(x + dx, z + dz) - 2);
    if (past === 0 || Math.max(Math.abs(x), Math.abs(z)) < SQUARE * CELL) return at(0, 0);
    const half = CELL / 2; return Math.min(...[-half, 0, half].flatMap((dx) => [-half, 0, half].map((dz) => at(dx, dz))));
  };
  const isCrest = (k: number, top: number): boolean => {
    const x = k % wide, z = Math.floor(k / wide);
    return ([[-1, 0], [1, 0], [0, -1], [0, 1]] as const).some(([i, j]) => {
      if (x + i < 0 || z + j < 0 || x + i >= wide || z + j >= wide) return false;
      const next = (z + j) * wide + x + i; return tops[next] === -Infinity && top - beds[next]! > FALLS;
    });
  };
  // One cell onto the shore, or whoever swims along a wall falls wherever a cell's middle is inside it.
  const reach = tops.slice(), lows = tops.map((top, k) => (top === -Infinity ? Infinity : deepest(k)));
  for (let k = 0; k < count; k++) {
    if (tops[k] !== -Infinity) continue;
    for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const x = k % wide + i, z = Math.floor(k / wide) + j; if (x < 0 || z < 0 || x >= wide || z >= wide) continue;
      const top = tops[z * wide + x]!;
      // Below a dam the ground is far under that water, and dry.
      if (top === -Infinity || top - beds[k]! >= SHALLOW || isCrest(k, top)) continue;
      // As deep as the water beside it, or at a steep bank it would end above who swims there.
      reach[k] = Math.max(reach[k]!, top); lows[k] = Math.min(lows[k]!, lows[z * wide + x]!);
    }
  }
  const out: string[] = [];
  for (let z = 0; z < wide; z++) {
    for (let x = 0; x < wide;) {
      const first = z * wide + x; if (reach[first] === -Infinity) { x++; continue; }
      let least = lows[first]!, most = least, end = x + 1;
      for (; end < wide && reach[z * wide + end] !== -Infinity; end++) {
        const l = lows[z * wide + end]!; if (Math.max(most, l) - Math.min(least, l) > SAME) break;
        least = Math.min(least, l); most = Math.max(most, l);
      }
      const words: string[] = [];
      for (let k = x; k < end;) { const h = short(reach[z * wide + k]!); let n = 1; while (k + n < end && short(reach[z * wide + k + n]!) === h) n++; words.push(n > 1 ? `${h}*${n}` : h); k += n; }
      out.push(`row ${x - EDGE} ${z - EDGE} ${short(least)} ${words.join(' ')}`);
      x = end;
    }
  }
  return out;
}
