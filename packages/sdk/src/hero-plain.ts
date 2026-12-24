// The last step of a boat or a ship, built anew from a few flat faces. Thinning cuts through what is slim: masts and the edge
// of a sail go first, and by them one knows a boat from afar. So a recipe says where its large faces are, and each takes its colour
// and what moves it from the body itself.
import { Box3, Triangle, Vector3 } from 'three';
import type { HeroLevel, HeroSurface } from './hero.ts';
import { blank, joinSurfaces } from './hero-kit.ts';

type At = readonly [number, number, number];
/** The hull across at one place: from keel to rail, how far out and how high. */
export interface Rib { z: number; out: readonly (readonly [number, number])[] }
/** `kind`: which paint a corner has. What has the same may be mixed by its place in the picture. */
export interface Body { surface: HeroSurface; index: Uint32Array; kind: (corner: number) => number }
interface Look { uv: [number, number]; finish: [number, number, number]; paint: number; normal: Vector3 }

/** Metres before a face from which its colour is looked for, so that what lies behind it doesn't count, and round which that colour is
 *  taken together: a single corner may lie in a dark seam. Less where a recipe names the place. */
const OUTSIDE = 0.1, ROUND = 0.3, NAMED = 0.1;
/** How much something has to face the same way to count. */
const FACING = 0.3;

export class Plain {
  private readonly body: Body;
  private readonly thirds: { t: Triangle; low: Vector3; high: Vector3; area: number; kind: number }[] = [];
  private readonly corners: { at: Vector3; like: number; look: Look }[] = [];
  private readonly index: number[] = [];
  /** Nothing stands out of the body: places are kept as parts of this, and the near ones would shift. */
  private readonly box = new Box3();

  constructor(body: Body) {
    this.body = body; this.box.setFromArray(body.surface.position);
    const { surface: { position }, index, kind } = body, at = (i: number): Vector3 => new Vector3().fromArray(position, index[i]! * 3);
    for (let i = 0; i < index.length; i += 3) { const t = new Triangle(at(i), at(i + 1), at(i + 2)); this.thirds.push({ t, low: t.a.clone().min(t.b).min(t.c), high: t.a.clone().max(t.b).max(t.c), area: t.getArea(), kind: kind(index[i]!) }); }
  }

  /** The triangle of the body that is nearest to a place. */
  private nearest(p: Vector3): number {
    let best = 0, least = Infinity; const q = new Vector3();
    this.thirds.forEach(({ t, low, high }, i) => {
      if (q.copy(p).clamp(low, high).distanceToSquared(p) >= least) return;
      const d = t.closestPointToPoint(p, q).distanceToSquared(p);
      if (d < least) { least = d; best = i; }
    });
    return best;
  }
  /** And its corner there. */
  private corner(p: Vector3): number {
    const best = this.nearest(p), { t } = this.thirds[best]!, far = [t.a, t.b, t.c].map((c) => c.distanceToSquared(p));
    return this.body.index[best * 3 + far.indexOf(Math.min(...far))]!;
  }
  /** How the body looks there from the side that `normal` says: only what faces that way counts, the inside of a hull is darker. `planks`:
   *  it is lit as the planks were that aren't there any more. */
  private look(p: Vector3, normal: Vector3, planks: boolean, cloth: boolean): Look {
    const { index, surface: { uv, finish, paint, normal: normals } } = this.body, lit = new Vector3(), n3 = new Vector3(), best = this.nearest(p), first = index[best * 3]!, own = this.thirds[best]!.kind, sum = [0, 0, 0, 0, 0]; let all = 0;
    const least = (planks ? ROUND : NAMED) ** 2, q = new Vector3();
    this.thirds.forEach(({ t, low, high, area, kind }, i) => {
      if (kind !== own || q.copy(p).clamp(low, high).distanceToSquared(p) > least || t.closestPointToPoint(p, q).distanceToSquared(p) > least) return;
      for (let k = 0; k < 3; k++) {
        const v = index[i * 3 + k]!; if (n3.fromArray(normals, v * 3).dot(normal) < FACING) continue;
        [uv[v * 2]!, uv[v * 2 + 1]!, ...finish.subarray(v * 3, v * 3 + 3)].forEach((x, n) => { sum[n]! += x * area; }); lit.addScaledVector(n3, area); all += area;
      }
    });
    const of = (n: number): number => (all ? sum[n]! / all : n < 2 ? uv[first * 2 + n]! : finish[first * 3 + n - 2]!);
    return { uv: [of(0), of(1)], finish: [of(2), of(3), of(4)], paint: paint[first]!, normal: all && planks && !cloth ? lit.normalize() : normal };
  }

  /** A flat face, seen from where its corners go round against the clock. `looks`: where on the body its colour is, or else right
   *  before its middle. `both`: it is cloth, with a second side so many metres off. */
  face(places: readonly At[], { looks, both }: { looks?: At; both?: number } = {}): void {
    const at = places.map((p) => new Vector3(...p)), middle = at.reduce((s, p) => s.add(p), new Vector3()).divideScalar(at.length);
    const normal = at[1]!.clone().sub(at[0]!).cross(at[at.length - 1]!.clone().sub(at[0]!)).normalize(), from = looks ? new Vector3(...looks) : middle.addScaledVector(normal, OUTSIDE), like = at.map((p) => this.corner(p));
    for (const side of both ? [1, -1] : [1]) {
      const first = this.corners.length, look = this.look(from, normal.clone().multiplyScalar(side), !looks, !!both);
      at.forEach((p, i) => this.corners.push({ at: this.box.clampPoint(p, new Vector3()).addScaledVector(normal, (side * (both ?? 0)) / 2).clamp(this.box.min, this.box.max), like: like[i]!, look }));
      for (let i = 1; i + 1 < at.length; i++) this.index.push(first, first + (side > 0 ? i : i + 1), first + (side > 0 ? i + 1 : i));
    }
  }

  /** A mast or a post from one end to the other, without the ends. */
  post(from: At, to: At, wide: number, sides = 4, looks?: At): void {
    const a = new Vector3(...from), b = new Vector3(...to), along = b.clone().sub(a).normalize(), u = new Vector3(Math.abs(along.x) > 0.8 ? 0 : 1, 0, Math.abs(along.x) > 0.8 ? 1 : 0).cross(along).normalize(), v = along.clone().cross(u);
    const round = (p: Vector3, i: number): At => { const turn = ((i + 0.5) * 2 * Math.PI) / sides; return p.clone().addScaledVector(u, (Math.cos(turn) * wide) / 2).addScaledVector(v, (Math.sin(turn) * wide) / 2).toArray(); };
    for (let i = 0; i < sides; i++) this.face([round(a, i), round(a, i + 1), round(b, i + 1), round(b, i)], looks ? { looks } : {});
  }

  /** A hull from stern to bow, closed by a deck at `deck` metres that is `in` metres inside the rail. `bands`: where on its left side the
   *  colours of its bands are, from below, or else each part has its own. */
  hull(ribs: readonly Rib[], deck: { y: number; in: number; looks: At }, bands?: readonly At[]): void {
    const side = (r: Rib, i: number, x: number): At => [r.out[i]![0] * x, r.out[i]![1], r.z], top = ribs[0]!.out.length - 1;
    const inner = (r: Rib, x: number): At => [Math.max(0, r.out[top]![0] - deck.in) * x, Math.min(deck.y, r.out[top]![1]), r.z];
    for (let k = 0; k + 1 < ribs.length; k++) {
      const [a, b] = [ribs[k]!, ribs[k + 1]!];
      for (const x of [1, -1]) {
        const turned = (p: At[]): At[] => (x < 0 ? p : p.reverse());
        for (let i = 0; i < top; i++) this.face(turned([side(a, i, x), side(b, i, x), side(b, i + 1, x), side(a, i + 1, x)]), bands ? { looks: [bands[i]![0] * x, bands[i]![1], bands[i]![2]] } : {});
        this.face(turned([side(a, top, x), side(b, top, x), inner(b, x), inner(a, x)]), { looks: deck.looks });
      }
      this.face([inner(a, -1), inner(b, -1), inner(b, 1), inner(a, 1)], { looks: deck.looks });
    }
    // The stern, in the colours of its sides.
    const s = ribs[0]!;
    for (let i = 0; i < top; i++) { const four = [side(s, i, 1), side(s, i, -1), side(s, i + 1, -1), side(s, i + 1, 1)]; this.face(s.out[i]![0] ? four : [four[0]!, four[2]!, four[3]!], { looks: [0.3 * s.out[i + 1]![0], (s.out[i]![1] + s.out[i + 1]![1]) / 2, s.z - 0.05] }); }
  }

  /** The body with this behind it, and the step after its others. */
  behind(levels: readonly HeroLevel[]): { surface: HeroSurface; levels: HeroLevel[] } {
    const from = this.body.surface, own = blank(this.corners.length);
    this.corners.forEach(({ at, like, look }, i) => {
      own.position.set(at.toArray(), i * 3); own.normal.set(look.normal.toArray(), i * 3);
      own.uv.set(look.uv, i * 2); own.finish.set(look.finish, i * 3); own.paint[i] = look.paint;
      own.bones.set(from.bones.subarray(like * 4, like * 4 + 4), i * 4); own.weights.set(from.weights.subarray(like * 4, like * 4 + 4), i * 4);
    });
    const index = Uint32Array.from(this.index, (v) => v + from.paint.length);
    return { surface: joinSurfaces([this.body, { surface: own, index: new Uint32Array() }]).surface, levels: [...levels, { index, error: levels.at(-1)!.error * 1.5 }] };
  }
}
