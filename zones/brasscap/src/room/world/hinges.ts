// What moves in the town's own cells, and what is not always there. A shutter's
// leaf is modelled where it hangs open, in with everything else, and swings by
// moving its own few hundred vertices; a thing that comes or goes is folded to a
// point. No draw of its own for either.
//
//   dresser.hinges.close('guns-shutters', t)   0 open against the wall, 1 shut
//   dresser.hinges.hands('guns-shutters')      where each leaf is taken hold of, now
//   dresser.hinges.stand('guns-shutters')      where whoever shuts them stands, and faces
//   dresser.hinges.show('cistern-bell', true)  a piece that was modelled with `piece`
//   dresser.hinges.set('underhalt-blades', t)  a part that was modelled with `part`: 0 as modelled, 1 gone over
//
// All of these may be asked before the land is there: it comes up as it was left.
import { Matrix4, Vector3 } from 'three';
import type { BufferAttribute, Mesh } from 'three';
import type { MeshBuilder } from '../chars/build.ts';
import { firstCorner } from './blocks.ts';

type V3 = readonly [x: number, y: number, z: number];

/** How a part goes over, in the frame of its builder: it turns about a line and slides at once. */
export interface Move {
  /** The line it turns about, through `at` along `axis`, and how far (radians, right-handed). */
  turn?: { at: V3; axis: V3; angle: number };
  by?: V3;
  /** Seen only from this far over up to that (a red glass until half way, a green one after). */
  from?: number;
  to?: number;
  /** Where a hand takes it. */
  hand?: V3;
}

/** A leaf in the frame of its builder: its pin, how far it turns to shut (radians about up), where a hand takes it, and who stands where to do it. */
export interface Leaf {
  pin: readonly [x: number, z: number];
  sweep: number;
  hand: readonly [x: number, y: number, z: number];
  stand: { at: readonly [x: number, y: number, z: number]; facing: number };
}

/** The same in the world, with the vertices it is made of: plain numbers, so a worker can send it. */
export interface LeafSpan {
  key: string;
  start: number;
  end: number;
  /** Not there until it is asked for. */
  away?: boolean;
  /** (Of a leaf.) */
  hung?: {
    pin: { x: number; z: number };
    sweep: number;
    hand: { x: number; y: number; z: number };
    stand: { x: number; y: number; z: number; facing: number };
  };
  /** (Of a part.) */
  move?: { at: V3; axis: V3; angle: number; by: V3; from: number; to: number; hand?: V3 };
}

interface Bound {
  span: LeafSpan;
  /** `angle`: of a leaf, how far it is turned; of a part, how far it is over. */
  put(angle: number, away: boolean): void;
}

const _m = new Matrix4();
const _t = new Matrix4();
const _v = new Vector3();

/** Where a part stands when it is `t` over. */
function over(move: NonNullable<LeafSpan['move']>, t: number): Matrix4 {
  const { at, axis, angle, by } = move;
  _m.makeRotationAxis(_v.set(...axis), angle * t);
  _m.multiply(_t.makeTranslation(-at[0], -at[1], -at[2]));
  return _m.premultiply(_t.makeTranslation(at[0] + by[0] * t, at[1] + by[1] * t, at[2] + by[2] * t));
}

export class Hinges {
  private pending = new WeakMap<MeshBuilder, LeafSpan[]>();
  private bound = new Map<string, Bound[]>();
  private shut = new Map<string, [number, number]>();
  private shown = new Map<string, boolean>();
  private gone = new Map<string, number>();

  private span(key: string, m: MeshBuilder, build: () => void, more: Pick<LeafSpan, 'away' | 'hung' | 'move'>): void {
    const start = m.count;
    build();
    if (m.count === start) return;
    const spans = this.pending.get(m) ?? [];
    spans.push({ key, start, end: m.count, ...more });
    this.pending.set(m, spans);
  }

  /** Model a leaf, open, with `build`. */
  record(key: string, m: MeshBuilder, leaf: Leaf, build: () => void): void {
    const p = m.xf(leaf.pin[0], 0, leaf.pin[1]);
    const pin = { x: p.x, z: p.z };
    const h = m.xf(...leaf.hand);
    const hand = { x: h.x, y: h.y, z: h.z };
    const s = m.xf(...leaf.stand.at);
    this.span(key, m, build, { hung: { pin, sweep: leaf.sweep, hand, stand: { x: s.x, y: s.y, z: s.z, facing: leaf.stand.facing } } });
  }

  /** Model a thing that can come and go; `there`: whether it is there to begin with. */
  piece(key: string, m: MeshBuilder, there: boolean, build: () => void): void {
    this.span(key, m, build, there ? {} : { away: true });
  }

  /** Model a part that goes over, as it stands at 0, with `build`. Several may share a key, each with its own way of going. */
  part(key: string, m: MeshBuilder, move: Move, build: () => void): void {
    const point = (p: V3): V3 => {
      const q = m.xf(...p);
      return [q.x, q.y, q.z];
    };
    const o = point([0, 0, 0]);
    const way = (p: V3): V3 => {
      const q = point(p);
      return [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
    };
    const { turn = { at: [0, 0, 0], axis: [0, 1, 0], angle: 0 }, by = [0, 0, 0], from = 0, to = Infinity, hand } = move;
    this.span(key, m, build, { move: { at: point(turn.at), axis: way(turn.axis), angle: turn.angle, by: way(by), from, to, ...(hand && { hand: point(hand) }) } });
  }

  spans(m: MeshBuilder): LeafSpan[] | undefined {
    return this.pending.get(m);
  }

  bindSpans(spans: LeafSpan[] | undefined, mesh: Mesh): void {
    if (!spans) return;
    for (const span of spans) {
      const { start, end } = span;
      const n = end - start;
      const rest = mesh.geometry.getAttribute('position').array.slice(start * 3, end * 3);
      const { x: px, z: pz } = span.hung?.pin ?? { x: 0, z: 0 };
      const put = (angle: number, away: boolean): void => {
        const g = mesh.geometry;
        const from = firstCorner(g) + start;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const pos = g.getAttribute('position') as BufferAttribute;
        const moved = span.move && !away ? over(span.move, angle) : null;
        for (let i = 0; i < n; i++) {
          if (moved) {
            _v.fromArray(rest, i * 3).applyMatrix4(moved).toArray(pos.array, (from + i) * 3);
            continue;
          }
          // (a leaf, or a thing folded to a point)
          const k = away ? 0 : i * 3;
          const x = rest[k]! - px;
          const z = rest[k + 2]! - pz;
          pos.array[(from + i) * 3] = angle ? px + x * c + z * s : rest[k]!;
          pos.array[(from + i) * 3 + 1] = rest[k + 1]!;
          pos.array[(from + i) * 3 + 2] = angle ? pz - x * s + z * c : rest[k + 2]!;
        }
        pos.addUpdateRange(from * 3, n * 3);
        // (the way its wood runs is not turned with it: the page lets go of that list once it is on the card, render/letgo.ts,
        // and folded back or shut the slats lie the same way)
        pos.needsUpdate = true;
      };
      const list = this.bound.get(span.key) ?? [];
      list.push({ span, put });
      this.bound.set(span.key, list);
      if (span.away || this.shut.get(span.key) || this.shown.has(span.key) || this.gone.get(span.key) || span.move?.from) this.settle(span.key, [list[list.length - 1]!]);
    }
  }

  // The left leaf as seen from the street has positive sweep. Keep
  // this independent of the order the two spans arrive from the worker.
  private angle(key: string, sweep: number): number {
    return sweep * (this.shut.get(key)?.[sweep < 0 ? 1 : 0] ?? 0);
  }

  private settle(key: string, list = this.bound.get(key) ?? []): void {
    const t = this.gone.get(key) ?? 0;
    for (const { span, put } of list) {
      const there = this.shown.get(key) ?? !span.away;
      if (!span.move) put(this.angle(key, span.hung?.sweep ?? 0), !there);
      else if (there && t >= span.move.from && t < span.move.to) put(t, false);
      else put(0, true);
    }
  }

  /** How far a part is over: 0 as it was modelled, 1 gone over. */
  set(key: string, t: number): void {
    const to = Math.min(1, Math.max(0, t));
    if (to === (this.gone.get(key) ?? 0)) return;
    this.gone.set(key, to);
    this.settle(key);
  }

  /** 0 open against the wall, 1 shut. Omit the second angle to swing the pair together. */
  close(key: string, t: number, second = t): void {
    const left = Math.min(1, Math.max(0, t));
    const right = Math.min(1, Math.max(0, second));
    const old = this.shut.get(key);
    if (left === (old?.[0] ?? 0) && right === (old?.[1] ?? 0)) return;
    this.shut.set(key, [left, right]);
    this.settle(key);
  }

  /** Whether a piece is there. */
  show(key: string, on: boolean): void {
    if (this.shown.get(key) === on) return;
    this.shown.set(key, on);
    this.settle(key);
  }

  /** Where each leaf or part is taken hold of, as it stands now: of a pair, the one on the left as the street sees it first. */
  hands(key: string): Vector3[] {
    return (this.bound.get(key) ?? []).flatMap(({ span: { hung, move } }) => {
      if (move?.hand) return [new Vector3(...move.hand).applyMatrix4(over(move, this.gone.get(key) ?? 0))];
      if (!hung) return [];
      const { pin, hand, sweep } = hung;
      const turn = this.angle(key, sweep);
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const [x, z] = [hand.x - pin.x, hand.z - pin.z];
      return [new Vector3(pin.x + x * c + z * s, hand.y, pin.z - x * s + z * c)];
    });
  }

  /** The boots of whoever shuts them, inside, and the way they face (yaw: 0 looks along +z). */
  stand(key: string): { x: number; y: number; z: number; facing: number } | undefined {
    return this.bound.get(key)?.[0]?.span.hung?.stand;
  }

  /** Every pair there is. */
  keys(): string[] {
    return [...this.bound].filter(([, l]) => l[0]!.span.hung).map(([k]) => k);
  }
}
