// The stone shelves on the room's cliffs. The room (terrainMesh.ts) makes a shelf anew in every triangle a bed crosses: a top, a face, an underside
// and two ends, ten triangles for a metre or two. Every piece points its own way, and their broken edges are what one sees of a cliff from close by,
// so each piece stays as it is. What goes: ends that lie inside the next piece, and the seam between pieces that run on in one line. A shelf keeps
// its flat sides: its corners are stored once and carry round normals, and the shader takes each side's own plane (shaders/land.ts `stand`).

/** Two pieces run on in one line if they point the same way (a cosine), no corner is further off the line than this in metres, and no colour further (of 1). */
const SAME = Math.cos(1.2 * Math.PI / 180), BEND = .03, TINT = .06;
/** A gap between two pieces is closed from this width on, in metres. */
const GAP = .02;
export type Rock = ArrayLike<number>;
interface Piece { ends: [string, string]; at: [number[], number[]]; d: [number, number]; ox: number; oz: number; run: number; rock: Rock; used?: boolean }
interface Knot { p: number[]; d: number }
/** Pieces that run on in one line, laid as one. */
interface Span { from: Knot; to: Knot; ox: number; oz: number; slope: number; rock: number[]; long: number }
/** A corner: its place, its round normal and its stone. */
type Corner = [number[], number[], Rock];
/** Four corners, and the way the side looks. */
type Quad = (corners: Corner[], nx: number, ny: number, nz: number) => void;

export class Ledges {
  private beds = new Map<number, Piece[]>();
  /** One bed's crossing of one triangle. `ends`: the grid's edges it runs between, the same words from both sides. */
  add(bed: number, ends: [string, string], at: [number[], number[]], d: [number, number], ox: number, oz: number, run: number, rock: Rock): void {
    let l = this.beds.get(bed); if (!l) this.beds.set(bed, (l = [])); l.push({ ends, at, d, ox, oz, run, rock });
  }
  lay(quad: Quad): { pieces: number; laid: number } {
    let pieces = 0, laid = 0;
    for (const list of this.beds.values()) {
      const by = new Map<string, Piece[]>(); pieces += list.length;
      for (const s of list) for (const e of s.ends) { const l = by.get(e); if (l) l.push(s); else by.set(e, [s]); }
      const open = (e: string): boolean => by.get(e)!.length !== 2;
      const line = (first: Piece, from: 0 | 1): void => {
        const run: { s: Piece; from: 0 | 1 }[] = []; let s: Piece | undefined = first, k = from;
        while (s && !s.used) {
          s.used = true; run.push({ s, from: k });
          const end: string = s.ends[1 - k], next: Piece | undefined = open(end) ? undefined : by.get(end)!.find((o) => !o.used);
          if (next) k = next.ends[0] === end ? 0 : 1;
          s = next;
        }
        laid += this.strip(run, quad);
      };
      for (const s of list) if (!s.used) { if (open(s.ends[0])) line(s, 0); else if (open(s.ends[1])) line(s, 1); }
      for (const s of list) if (!s.used) line(s, 0); // rings
    }
    return { pieces, laid };
  }
  private strip(run: { s: Piece; from: 0 | 1 }[], quad: Quad): number {
    const n = run.length, ring = n > 2 && run[0].s.ends[run[0].from] === run[n - 1].s.ends[1 - run[n - 1].from], spans: Span[] = [];
    const start = (i: number): Knot => ({ p: run[i].s.at[run[i].from], d: run[i].s.d[run[i].from] }), end = (i: number): Knot => ({ p: run[i].s.at[1 - run[i].from], d: run[i].s.d[1 - run[i].from] });
    for (let a = 0; a < n;) {
      let b = a + 1; while (b < n && this.line(run, a, b + 1, start(a), end(b), start)) b++;
      let ox = 0, oz = 0, slope = 0; const rock = [0, 0, 0, 255], from = start(a), to = end(b - 1);
      for (let i = a; i < b; i++) { ox += run[i].s.ox; oz += run[i].s.oz; slope += run[i].s.run / (b - a); for (let k = 0; k < 3; k++) rock[k] += run[i].s.rock[k] / (b - a); }
      const l = Math.hypot(ox, oz) || 1; spans.push({ from, to, ox: ox / l, oz: oz / l, slope, rock: rock.map(Math.round), long: Math.hypot(to.p[0] - from.p[0], to.p[2] - from.p[2]) }); a = b;
    }
    /** The four corners at one end of a span, just as the room has them: at the root, at the edge above and below, and at the root below. */
    const around = ({ ox, oz, slope, rock }: Span, { p, d }: Knot): Corner[] => {
      const th = .25 + .42 * d, dr = th + d * .9, back = dr * slope - .06;
      return [[[p[0] - ox * .06, p[1], p[2] - oz * .06], [ox * .2, .98, oz * .2], rock], [[p[0] + ox * d, p[1] - .05 * d, p[2] + oz * d], [ox * .75, .66, oz * .75], rock],
        [[p[0] + ox * d * .92, p[1] - .05 * d - th, p[2] + oz * d * .92], [ox * .85, -.53, oz * .85], rock], [[p[0] + ox * back, p[1] - dr, p[2] + oz * back], [ox * .45, -.89, oz * .45], rock]];
    };
    /** Is one end of a span seen? Yes where the shelf stops, where the next piece turns away, and where the next one is too short or tapers too fast to hold it. */
    const seen = (own: Span, d: number, next: Span | undefined, forward: boolean): boolean => {
      if (d <= .14) return false; if (!next) return true;
      const [near, far] = forward ? [next.from, next.to] : [next.to, next.from], tx = (far.p[0] - near.p[0]) / (next.long || 1), tz = (far.p[2] - near.p[2]) / (next.long || 1), along = (own.ox * tx + own.oz * tz) * d, out = (own.ox * next.ox + own.oz * next.oz) * d;
      return along < -GAP || along > next.long || out > near.d + (far.d - near.d) * Math.max(0, along) / (next.long || 1) + GAP;
    };
    let laid = 0; const last = spans.length - 1;
    spans.forEach((s, i) => {
      const P = around(s, s.from), Q = around(s, s.to), tx = (s.to.p[0] - s.from.p[0]) / (s.long || 1), tz = (s.to.p[2] - s.from.p[2]) / (s.long || 1);
      quad([P[0], Q[0], Q[1], P[1]], 0, 1, 0); quad([P[1], Q[1], Q[2], P[2]], s.ox, .15, s.oz); quad([P[2], Q[2], Q[3], P[3]], s.ox * .5, -.85, s.oz * .5); laid += 6;
      if (seen(s, s.from.d, i ? spans[i - 1] : ring ? spans[last] : undefined, false)) { quad([P[0], P[1], P[2], P[3]], -tx, 0, -tz); laid += 2; }
      if (seen(s, s.to.d, i < last ? spans[i + 1] : ring ? spans[0] : undefined, true)) { quad([Q[0], Q[1], Q[2], Q[3]], tx, 0, tz); laid += 2; }
    });
    return laid;
  }
  /** Do the pieces from `a` up to `b` run on in one line? */
  private line(run: { s: Piece; from: 0 | 1 }[], a: number, b: number, from: Knot, to: Knot, start: (i: number) => Knot): boolean {
    const f = run[a].s, u = [to.p[0] - from.p[0], to.p[1] - from.p[1], to.p[2] - from.p[2]], uu = u[0] ** 2 + u[1] ** 2 + u[2] ** 2 || 1;
    for (let i = a + 1; i < b; i++) {
      const { s } = run[i], { p, d } = start(i); if (s.ox * f.ox + s.oz * f.oz < SAME) return false;
      for (let k = 0; k < 3; k++) if (Math.abs(s.rock[k] - f.rock[k]) > TINT * 255) return false;
      const t = Math.min(1, Math.max(0, (u[0] * (p[0] - from.p[0]) + u[1] * (p[1] - from.p[1]) + u[2] * (p[2] - from.p[2])) / uu));
      if (Math.hypot(...p.map((v, k) => v - from.p[k] - u[k] * t)) > BEND || Math.abs(d - from.d - (to.d - from.d) * t) > BEND) return false;
    }
    return true;
  }
}
