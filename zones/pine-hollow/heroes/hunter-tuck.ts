// What the hunter wears under something else must stay under it. In Pine Hollow a sleeve comes through the mantle at a
// run, and trousers through the jerkin. This tucks in what is under there anyway, and looks for
// such places.
import { Quaternion, Vector3 } from 'three';
import { poseHero, skin, type HeroBone, type HeroClip, type HeroSurface } from '@engine2/sdk/hero';

/** The layers, told apart by their dyes. `Raw` of hunter-paint.ts has the colours and kinds. */
export type Layer = 'mantle' | 'cloak' | 'sleeve' | 'shirt' | 'jerkin' | 'trousers' | 'boots' | 'rifle' | 'strap' | 'trim' | 'other';
const DYES = { mantle: 0x36412e, shirt: 0x746a55, jerkin: 0x493625, trousers: 0x38322a, boots: 0x44321f } as const;
const smooth = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Which layer each corner is of. The body's corners come first, then those of what is carried, then the cloak's. */
export function layersOf(colour: Float32Array, { position: at, weights }: HeroSurface, index: Uint32Array, body: number, gear: number): Layer[] {
  const hues = Object.entries(DYES).map(([name, hex]) => { const c = [hex >> 16, (hex >> 8) & 255, hex & 255].map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }), long = Math.hypot(...c); return { name: name as Layer, c: c.map((v) => v / long) }; });
  const found = Array.from({ length: at.length / 3 }, (_, i): Layer => {
    if (i >= body + gear) return 'cloak';
    if (i >= body) return weights[i * 4]! > 0.9999 && at[i * 3 + 2]! < -0.17 ? 'rifle' : 'strap';
    const c = [0, 1, 2].map((k) => colour[i * 3 + k]!), long = Math.hypot(...c), dye = hues.find((h) => Math.hypot(...h.c.map((v, k) => v - c[k]! / long)) < 0.004)?.name ?? 'other';
    return dye === 'shirt' && at[i * 3 + 1]! > 0.85 ? 'sleeve' : dye;
  });
  // What is sewn onto the mantle or the hood, whatever it is dyed with: whole pieces that end above the mantle's hem.
  const piece = piecesOf(at, index), low = new Map<number, number>();
  piece.forEach((c, i) => low.set(c, Math.min(low.get(c) ?? 9, at[i * 3 + 1]!)));
  return found.map((l, i) => (i < body && l !== 'mantle' && l !== 'sleeve' && low.get(piece[i]!)! > 1.13 ? 'trim' : l));
}
/** A number for each corner, the same for all that hang together. */
function piecesOf(at: Float32Array, index: Uint32Array): number[] {
  const to = Array.from({ length: at.length / 3 }, (_, i) => i), top = (v: number): number => { while (to[v] !== v) { to[v] = to[to[v]!]!; v = to[v]!; } return v; }, places = new Map<string, number>();
  for (let i = 0; i < to.length; i++) { const key = [0, 1, 2].map((k) => Math.round(at[i * 3 + k]! * 1e4)).join(), same = places.get(key); if (same === undefined) places.set(key, i); else to[top(i)] = top(same); }
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) to[top(index[t + k]!)] = top(index[t]!);
  return to.map((_, i) => top(i));
}

/** Moves in what is covered at rest, and lets the mantle go along with the arms. */
export function tuck(s: HeroSurface, layers: readonly Layer[], bones: readonly HeroBone[]): void {
  const p = new Vector3(), number = (name: string): number => bones.findIndex((b) => b.name === name), places = bones.map((b) => new Vector3().setFromMatrixPosition(b.inverse.clone().invert())), hoods = new Set(['head', 'hoodTip', 'neck'].map(number)), chest = number('chest');
  const onHood = (i: number): boolean => s.bones.subarray(i * 4, i * 4 + 4).some((b, k) => s.weights[i * 4 + k]! > 0 && hoods.has(b));
  layers.forEach((layer, i) => {
    p.fromArray(s.position, i * 3);
    const side = p.x > 0 ? 'L' : 'R';
    if (layer === 'trousers') {
      const in_ = 0.34 * smooth(0.72, 0.84, p.y), axis = places[number(`thigh${side}`)]!;
      p.x += (axis.x * 0.92 - p.x) * in_; p.z += (axis.z - p.z) * in_;
    } else if (layer === 'sleeve') {
      const a = places[number(`upper${side}`)]!, b = places[number(`fore${side}`)]!, down = (p.y - a.y) / (b.y - a.y), in_ = 0.45 * smooth(1, 0.6, down);
      p.lerp(a.clone().lerp(b, Math.max(0.12, down)), Math.max(in_, 0.75 * smooth(0.45, 0.2, down)));
    } else if (layer === 'strap' || layer === 'jerkin') {
      const in_ = 0.035 * (layer === 'strap' ? smooth(1.2, 1.27, p.y) : smooth(1.12, 1.22, p.y)), long = Math.hypot(p.x, p.z);
      p.x -= (p.x / long) * in_; p.z -= (p.z / long) * in_;
    } else if (layer === 'cloak') p.z += 0.035 * smooth(1.17, 1.27, p.y);     // Its upper end is under the mantle.
    // The mantle, with the cord along its hem and a patch. The room gives the arm at most a third of it.
    else if (!onHood(i) && (layer === 'mantle' || (layer === 'trim' && p.y < 1.5))) {
      const x = Math.abs(p.x), arm = 0.9 * smooth(0.07, 0.23, x) * smooth(1.5, 1.3, p.y) * (1 - 0.45 * smooth(0.04, 0.14, Math.abs(p.z))), shoulder = 0.6 * smooth(0.06, 0.2, x) * (1 - arm);
      s.bones.set([chest, number(`clav${side}`), number(`upper${side}`), 0], i * 4);
      s.weights.set([1 - arm - shoulder, shoulder, arm, 0], i * 4);
    }
    p.toArray(s.position, i * 3);
  });
}

/** What is over, and what must not be seen through it. The cloak and the rifle are looked at from behind only. */
const OVER: readonly (readonly [over: Layer, under: readonly Layer[]])[] = [['mantle', ['sleeve', 'strap', 'jerkin', 'cloak']], ['jerkin', ['trousers']], ['cloak', ['jerkin', 'trousers', 'sleeve', 'boots', 'other']], ['rifle', ['cloak']]];
/** Metres: how fine the look is, and how near in front something counts as come through. What is farther in front is simply there. */
const FINE = 0.006, THROUGH = [0.002, 0.03] as const, VIEWS = 8;
export interface Pokes { what: string; share: number; when: string; most: number }

/** Looks at the clips from all sides, and says what part of each layer is hidden by what should be just under it: in all, and where it is most. */
export function pokes(s: HeroSurface, index: Uint32Array, layers: readonly Layer[], bones: HeroBone[], clips: readonly HeroClip[], every = 4): Pokes[] {
  const poses = clips.flatMap((c) => Array.from({ length: Math.ceil(Math.min(c.samples, 64) / every) }, (_, k) => ({ when: `${c.name} ${k * every}`, at: skin(s, poseHero({ bones }, c, k * every)).position })));
  const wide = 400, half = wide / 2, names = [...new Set(layers)], tris = new Map(names.map((l) => [l, Array.from({ length: index.length / 3 }, (_, t) => t * 3).filter((t) => [0, 1, 2].every((k) => layers[index[t + k]!] === l))]));
  const sum = new Map<string, { many: number; of: number; most: number; when: string }>(), nearest = new Map(names.map((l) => [l, new Float32Array(wide * wide)]));
  for (const { when, at } of poses) for (let view = 0; view < VIEWS; view++) {
    const c = Math.cos((view / VIEWS) * 2 * Math.PI), d = Math.sin((view / VIEWS) * 2 * Math.PI), X = (v: number): number => (at[v * 3]! * c + at[v * 3 + 2]! * d) / FINE + half, Y = (v: number): number => (at[v * 3 + 1]! - 0.9) / FINE + half, Z = (v: number): number => at[v * 3 + 2]! * c - at[v * 3]! * d;
    for (const [layer, list] of tris) {
      const depth = nearest.get(layer)!.fill(-9);
      for (const t of list) {
        const [i, j, k] = [index[t]!, index[t + 1]!, index[t + 2]!], x0 = X(i), y0 = Y(i), z0 = Z(i), x1 = X(j) - x0, y1 = Y(j) - y0, x2 = X(k) - x0, y2 = Y(k) - y0, area = x1 * y2 - x2 * y1;
        if (Math.abs(area) < 1e-9) continue;
        const z1 = Z(j) - z0, z2 = Z(k) - z0;
        for (let y = Math.max(0, Math.ceil(y0 + Math.min(0, y1, y2))); y <= Math.min(wide - 1, y0 + Math.max(0, y1, y2)); y++) for (let x = Math.max(0, Math.ceil(x0 + Math.min(0, x1, x2))); x <= Math.min(wide - 1, x0 + Math.max(0, x1, x2)); x++) {
          const u = ((x - x0) * y2 - (y - y0) * x2) / area, v = ((y - y0) * x1 - (x - x0) * y1) / area;
          if (u >= 0 && v >= 0 && u + v <= 1) depth[y * wide + x] = Math.max(depth[y * wide + x]!, z0 + u * z1 + v * z2);
        }
      }
    }
    for (const [over, under] of OVER) if (over === 'mantle' || over === 'jerkin' || Math.abs(view - VIEWS / 2) < 2) for (const layer of under) {
      const a = nearest.get(over)!, b = nearest.get(layer)!, what = `${layer} through ${over}`, all = sum.get(what) ?? { many: 0, of: 0, most: 0, when: '' };
      let many = 0, of = 0;
      for (let i = 0; i < a.length; i++) if (a[i]! > -9) { of++; const by = b[i]! - a[i]!; if (by > THROUGH[0] && by < THROUGH[1]) many++; }
      all.many += many; all.of += of;
      if (many > all.most) { all.most = many; all.when = `${when} from ${(view * 360) / VIEWS}`; }
      sum.set(what, all);
    }
  }
  return [...sum].map(([what, o]) => ({ what, share: o.many / Math.max(1, o.of), when: o.when, most: o.most * (FINE * 100) ** 2 }));
}

export type Line = (p: Vector3) => { /** From its stock, 0, to its muzzle, 1. */ along: number; beside: number; /** Metres behind its front side. */ over: number };
/** Where a place is as seen from the rifle, both on the resting body. */
export function rifle(at: Float32Array, layers: readonly Layer[]): Line {
  const all = layers.flatMap((l, i) => (l === 'rifle' ? [new Vector3().fromArray(at, i * 3)] : [])).sort((a, b) => a.y - b.y), few = Math.max(4, Math.floor(all.length * 0.06)), mean = (list: readonly Vector3[]): Vector3 => list.reduce((s, v) => s.add(v), new Vector3()).divideScalar(list.length);
  const low = mean(all.slice(0, few)), high = mean(all.slice(-few)), way = high.clone().sub(low), long = way.length(), turn = new Quaternion().setFromUnitVectors(way.normalize(), new Vector3(0, 1, 0)), q = new Vector3(), front = Math.max(...all.map((v) => q.copy(v).sub(low).applyQuaternion(turn).z));
  return (p) => { q.copy(p).sub(low).applyQuaternion(turn); return { along: q.y / long, beside: q.x, over: front - q.z }; };
}
