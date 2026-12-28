// Finds what the city's builders draw again and again: the same lantern, pot or air box, turned, moved, stretched a little or dyed another way.
//
// The room draws everything into a few great meshes. Its builders say where each thing begins (`at`), so the scopes of those calls are written down
// while it draws (`listen`), and afterwards things that are alike in their own frame are found by a number made of their corners (`share`).
import { Matrix4, type BufferGeometry } from 'three';

/** One call of the builder: a stretch of the mesh's index, the frame it was drawn in, and the calls inside it. */
export interface Mark { from: number; to: number; frame: Matrix4; kids: Mark[]; key: string; /** the builder's method */ by: string; /** turned on V2's lathe: its outline, whatever its height and width */ outline?: string }
interface Builder { triangles: number; m: Matrix4 }
type Method = (this: Builder, ...a: any[]) => void;

const marks = new WeakMap<object, { all: Mark[]; open: Mark[] }>();
export const marksIn = (builder: object): Mark[] => marks.get(builder)?.all ?? [];

/** From now on every call of these methods is written down. For `at` the frame is the one it sets, for the others the one that holds. */
export function listen(proto: any, methods: readonly string[]): void {
  for (const name of methods) {
    const real = proto[name] as Method, sets = name === 'at';
    proto[name] = function (this: Builder, ...a: any[]): void {
      let list = marks.get(this); if (!list) marks.set(this, (list = { all: [], open: [] }));
      const me: Mark = { from: this.triangles * 3, to: 0, frame: this.m.clone(), kids: [], key: '', by: name }, over = list.open.at(-1);
      list.open.push(me);
      if (sets) { const draw = a[2] as () => void, at = this; a[2] = () => { me.frame = at.m.clone(); draw(); }; }
      try { real.apply(this, a); } finally {
        list.open.pop(); me.to = this.triangles * 3;
        if (me.to > me.from) (over ? over.kids : list.all).push(me);
      }
    };
  }
}

/** Writes down one thing that the lathe turned, from triangle `from` on: a list of [radius, height], and how many sides it has. */
export function turned(s: Builder, from: number, line: readonly (readonly [number, number])[], sides: number, start: number): void {
  if (s.triangles <= from) return; const wide = Math.max(...line.map((q) => q[0])), low = Math.min(...line.map((q) => q[1])), high = Math.max(...line.map((q) => q[1])) - low; if (wide < 1e-4) return;
  let list = marks.get(s); if (!list) marks.set(s, (list = { all: [], open: [] })); const over = list.open.at(-1);
  (over ? over.kids : list.all).push({ from: from * 3, to: s.triangles * 3, frame: s.m.clone(), kids: [], key: '', by: 'turned', outline: `${sides} ${start.toFixed(2)} ${line.map(([r, y]) => `${Math.round(r / wide * 1000)},${high > 1e-4 ? Math.round((y - low) / high * 1000) : 0}`).join(' ')}` });
}

/** A finished mesh of the room with what was written down of it. `look` is a whole number for each corner that must be the same in a copy: its material. */
export interface Drawn { name: string; geometry: BufferGeometry; marks: Mark[]; look: (corner: number) => number; /** linear colour of a corner, any scale */ dye: (corner: number) => readonly [number, number, number]; /** it is painted from a sheet, so where it lies on that is what it looks like: which stripes a cloth has */ sheet?: boolean }
export interface Copy { of: Drawn; mark: Mark; /** from the box of 1 m that the shape is stored in to where it stands */ matrix: Matrix4; tint: [number, number, number] }
export interface Thing { triangles: number; copies: Copy[] }

const inverse = new Matrix4();
/** Its corners in its own frame, and the box round them. */
export function local(d: Drawn, m: Mark): { at: Float64Array; low: number[]; size: number[] } {
  const p = d.geometry.getAttribute('position').array, index = d.geometry.index!.array, e = inverse.copy(m.frame).invert().elements, n = m.to - m.from, at = new Float64Array(n * 3), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < n; k++) {
    const i = index[m.from + k]! * 3, x = p[i]!, y = p[i + 1]!, z = p[i + 2]!;
    for (let a = 0; a < 3; a++) { const v = e[a]! * x + e[a + 4]! * y + e[a + 8]! * z + e[a + 12]!; at[k * 3 + a] = v; if (v < low[a]!) low[a] = v; if (v > high[a]!) high[a] = v; }
  }
  return { at, low, size: low.map((v, a) => high[a]! - v) };
}
/** mean colour over its corners */
export function meanDye(d: Drawn, m: Mark): [number, number, number] {
  const index = d.geometry.index!.array, sum: [number, number, number] = [0, 0, 0];
  for (let k = m.from; k < m.to; k++) { const c = d.dye(index[k]!); sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2]; }
  const n = m.to - m.from; return [sum[0] / n, sum[1] / n, sum[2] / n];
}
/** Two things with the same key have the same triangles of the same materials in the same order. */
function keyOf(d: Drawn, m: Mark): string {
  const index = d.geometry.index!.array, n = m.to - m.from; let h = 0x811c9dc5, g = 5381; const add = (v: number): void => { h = Math.imul(h ^ v, 0x01000193); h ^= h >>> 13; g = (Math.imul(g, 33) + v) | 0; };
  const low = index[m.from]!; for (let k = 0; k < n; k++) { add(index[m.from + k]! - low); if (k % 3 === 0) add(d.look(index[m.from + k]!)); }
  return `${n / 3}.${h}.${g}`;
}
/** What of a thing is compared: some of its corners in a box of 1 m, its size, and its colours beside their mean. */
interface Form { at: Float32Array; dye: Float32Array; size: number[]; /** where its corners lie on their sheet */ on: Float32Array | null }
function formOf(d: Drawn, m: Mark): Form {
  const { at, low, size } = local(d, m), index = d.geometry.index!.array, mean = meanDye(d, m), n = m.to - m.from, step = Math.max(1, Math.floor(n / 240)), many = Math.ceil(n / step), a3 = new Float32Array(many * 3), dye = new Float32Array(many * 3), uv = d.sheet ? d.geometry.getAttribute('uv')?.array : undefined, on = uv ? new Float32Array(many * 2) : null, whole = uv instanceof Uint16Array ? 65535 : 1, grey = Math.max(1e-3, (mean[0] + mean[1] + mean[2]) / 3);
  for (let q = 0, k = 0; k < n; k += step, q++) { const c = d.dye(index[m.from + k]!); if (on) { on[q * 2] = uv![index[m.from + k]! * 2]! / whole; on[q * 2 + 1] = uv![index[m.from + k]! * 2 + 1]! / whole; } for (let a = 0; a < 3; a++) { a3[q * 3 + a] = size[a]! < .004 ? 0 : (at[k * 3 + a]! - low[a]!) / size[a]!; dye[q * 3 + a] = (c[a]! / Math.max(mean[a]!, 1e-3) - 1) * mean[a]! / grey; } }
  return { at: a3, dye, size, on };
}
/** Near enough to be the same thing: no corner is off by more than `off` metres and it is stretched by no more than `stretch`. */
export const LIKE = { /** metres */ off: .1, /** of its size, at most */ share: .22, /** colour, beside the mean: of all corners, and of the worst sixth */ dye: .06, worst: .15, /** on its painted sheet */ sheet: .002, stretch: 1.8 };
function alike(a: Form, b: Form): boolean {
  for (let k = 0; k < 3; k++) { const s = Math.max(a.size[k]!, .02) / Math.max(b.size[k]!, .02); if (s > LIKE.stretch || s < 1 / LIKE.stretch) return false; }
  const free = b.size.map((s) => Math.min(LIKE.share, Math.max(.03, LIKE.off / Math.max(s, .01)))); let sum = 0;
  for (let i = 0; i < a.at.length; i++) if (Math.abs(a.at[i]! - b.at[i]!) > free[i % 3]!) return false;
  if (a.on && b.on) for (let i = 0; i < a.on.length; i++) if (Math.abs(a.on[i]! - b.on[i]!) > LIKE.sheet) return false;
  // (by the worst third of its corners too: of three crates one had another colour, and the mean let it pass)
  const off: number[] = []; for (let i = 0; i < a.dye.length; i += 3) { const v = (Math.abs(a.dye[i]! - b.dye[i]!) + Math.abs(a.dye[i + 1]! - b.dye[i + 1]!) + Math.abs(a.dye[i + 2]! - b.dye[i + 2]!)) / 3; off.push(v); sum += v; }
  return sum / off.length < LIKE.dye && off.sort((x, y) => y - x)[Math.floor(off.length / 6)]! < LIKE.worst;
}

/** what turned things need to share a form: that many of them, that many triangles saved, and colours beside their mean no further apart */
const POTS = { copies: 4, saves: 200, dye: .06 };
export interface Want { /** triangles a thing needs to be worth a copy */ least: number; /** stored triangles that a shape has to save */ saves: number; copies: number }
/** The largest things first: whatever lies inside one that is taken is taken with it. */
export function share(all: readonly Drawn[], { least, saves, copies }: Want): { things: Thing[]; /** what is left of each mesh, as stretches of its index */ rest: Map<Drawn, [number, number][]> } {
  const by = new Map<string, { of: Drawn; mark: Mark }[]>(), taken = new Map<Drawn, Uint8Array>();
  for (const d of all) {
    taken.set(d, new Uint8Array(d.geometry.index!.count / 3));
    const walk = (m: Mark): void => { if (m.outline || (m.to - m.from) / 3 < least) return; m.key = keyOf(d, m); const had = by.get(m.key); if (had) had.push({ of: d, mark: m }); else by.set(m.key, [{ of: d, mark: m }]); m.kids.forEach(walk); };
    d.marks.forEach(walk);
  }
  const same: { of: Drawn; mark: Mark }[][] = [];
  for (const g of by.values()) {
    if (g.length < copies) continue; const kinds: { form: Form; all: { of: Drawn; mark: Mark }[] }[] = [];
    for (const q of g) { const form = formOf(q.of, q.mark), k = kinds.find((o) => alike(form, o.form)); if (k) k.all.push(q); else if (kinds.length < 400) kinds.push({ form, all: [q] }); }
    for (const k of kinds) same.push(k.all);
  }
  const things: Thing[] = [], larger = (a: { mark: Mark }[], b: { mark: Mark }[]): number => (b[0]!.mark.to - b[0]!.mark.from) - (a[0]!.mark.to - a[0]!.mark.from), groups = same.filter((g) => g.length >= copies).sort(larger);
  const take = (g: { of: Drawn; mark: Mark }[], { copies, saves }: { copies: number; saves: number }): void => {
    const free = g.filter(({ of, mark }) => !taken.get(of)![mark.from / 3] && !taken.get(of)![mark.to / 3 - 1]), n = (g[0]!.mark.to - g[0]!.mark.from) / 3;
    // (a scope whose only content is another one is the same thing twice)
    const own = free.filter(({ of, mark }, i) => !free.some((o, j) => j < i && j > i - 4 && o.of === of && o.mark.from === mark.from));
    if (own.length < copies || (own.length - 1) * n < saves) return;
    const list: Copy[] = [];
    let lead: [number, number, number] | null = null;
    for (const { of, mark } of own) {
      taken.get(of)!.fill(1, mark.from / 3, mark.to / 3);
      const { low, size } = local(of, mark), dye = meanDye(of, mark); lead ??= dye;
      const fit = new Matrix4().makeScale(...size.map((s) => Math.max(s, .004)) as [number, number, number]).setPosition(...low as [number, number, number]);
      list.push({ of, mark, matrix: mark.frame.clone().multiply(fit), tint: dye.map((v, a) => (lead![a]! > 1e-4 ? v / lead![a]! : 1)) as [number, number, number] });
    }
    things.push({ triangles: n, copies: list });
  };
  for (const g of groups) take(g, { copies, saves });
  // Pots, bowls, stools and drums that nothing else took: those with the very same outline, material and play of colours are one form, stretched in height and width.
  const pots = new Map<string, { dye: Float32Array; all: { of: Drawn; mark: Mark }[] }[]>();
  for (const d of all) { const index = d.geometry.index!.array, done = taken.get(d)!, walk = (m: Mark): void => {
    m.kids.forEach(walk); if (!m.outline || done[m.from / 3] || done[m.to / 3 - 1]) return; let look = '', last = NaN; for (let k = m.from; k < m.to; k += 3) { const l = d.look(index[k]!); if (l !== last) look += ` ${k - m.from}:${(last = l)}`; }
    const mean = meanDye(d, m), dye = new Float32Array(m.to - m.from), key = `${m.to - m.from} ${m.outline}${look}`; for (let k = m.from, o = 0; k < m.to; k += 3) { const c = d.dye(index[k]!); for (let a = 0; a < 3; a++) dye[o++] = c[a]! / Math.max(mean[a]!, 1e-3); }
    let kinds = pots.get(key); if (!kinds) pots.set(key, (kinds = [])); const k = kinds.find((o) => { let s = 0; for (let i = 0; i < dye.length; i++) s += Math.abs(dye[i]! - o.dye[i]!); return s / dye.length < POTS.dye; }); if (k) k.all.push({ of: d, mark: m }); else kinds.push({ dye, all: [{ of: d, mark: m }] });
  }; d.marks.forEach(walk); }
  for (const g of [...pots.values()].flatMap((k) => k.map((q) => q.all)).sort(larger)) take(g, POTS);
  const rest = new Map<Drawn, [number, number][]>();
  for (const [d, t] of taken) { const out: [number, number][] = []; for (let i = 0; i < t.length;) { if (t[i]) { i++; continue; } let j = i; while (j < t.length && !t[j]) j++; out.push([i * 3, j * 3]); i = j; } rest.set(d, out); }
  return { things, rest };
}
