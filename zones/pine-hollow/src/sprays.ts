// The conifers' sprays, cut and fewer. A spray is a card with a picture on it, and half of that picture is empty: the card is painted there and
// thrown away again, 27 times over at each pixel of a wood. So each card gets six corners round its leaf, in as many triangles as it had, and those
// sprays go that hide behind others from all sides. What a tree covers was measured from 8 sides at 5, 25 and 80 m, and from above.
import { BufferAttribute, BufferGeometry } from 'three';

type Corner = [across: number, up: number];
/** Kinds of cards by the place of their picture in boughs.webp, first and last point, and where the corners go, in parts of the card, one after another round it. */
const CUTS: { card: [number, number, number, number]; to: Corner[] }[] = [
  { card: [0.004, 0.504, 0.496, 0.996], to: [[0.61, 0.994], [0.023, 0.769], [0.007, 0.01], [0.898, 0.002], [0.984, 0.017], [0.995, 0.331]] },
  { card: [0.504, 0.637, 0.996, 0.996], to: [[0.447, 0.979], [0.036, 0.666], [0.263, 0.067], [0.559, 0.004], [0.936, 0.247], [0.938, 0.741]] },
  { card: [0.502, 0.242, 0.998, 0.006], to: [[0.308, 0.904], [0, 0.651], [0, 0.002], [0.992, 0.002], [0.999, 0.015], [1, 0.437]] },
  { card: [0.502, 0.492, 0.998, 0.256], to: [[0.997, 0.52], [0.217, 0.837], [0, 0.592], [0.003, 0.002], [0.978, 0.001], [1, 0.029]] },
];
/** The sprays nobody misses, a bit for each in the order in which src/room makes them. */
const SPARE: Record<string, { cards: number; spare: string }> = {
  'pine 0': { cards: 149, spare: 'AAAAAUAAgAAgA4xABQUNShHgDA==' },
  'pine 1': { cards: 140, spare: 'ABAAAgAABJBDEAOwwLBAERIK' },
  'spruce 0': { cards: 1349, spare: 'AAgHISABBIAmMAqqwG6aBhtgE9SDslEFMsEhmAs3YDVMBkiwIwSEWggLc6BOhIZJEBM2QRhIRlEiDgSDKVELJsAhgAQYQhIUASEsAiVAIGJEjhACkKAYACAAIEAAgQAiCABAAABCAAAAgCAAACAQIAAAAgAAAAAAAAAUAEAAABAAAIAAAABAAAACIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQIECDAAAMLAA==' },
  'spruce 1': { cards: 1154, spare: 'AFgAAaAGLIBGsCvWQSaIANshV8yENVAfJsSbmQwbIQ2ggjQRGSpBGRAAo4AMrI4wEAAGAEgwAkAIQgSgAAyYAGIADBFAAgRAA0AAAUAAkAEICAAAJgAECAAAAAgAAgAAAQAAAAACCCARAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQABAYEKBBAA==' },
};
/** Cut and fewer sprays are bigger by this much, so that a tree covers as much as before. */
const GROW: Record<string, number> = { pine: 1.03, spruce: 1.05 };
const POINTS = 6;

/** Six corners round a card in four triangles whose edges run across it, so that it stays bent. */
function across(to: Corner[]): [number, number, number][] {
  const n = to.length, low = to.reduce((a, c, i) => (c[1] < to[a][1] ? i : a), 0), at = (i: number): number => (low + i) % n, up = (i: number): number => to[at(i)][1], out: [number, number, number][] = [[at(0), at(1), at(n - 1)]];
  for (let r = 1, l = n - 1; r + 1 < l;) if (up(r + 1) <= up(l - 1)) { out.push([at(r), at(r + 1), at(l)]); r++; } else { out.push([at(r), at(l - 1), at(l)]); l--; }
  return out;
}

/** A conifer's crown of cards of two rows of three points each, cut to the leaf. With `fewer` the spare ones go too: only for the crown `name` as the room makes it. */
export function lean(g: BufferGeometry, name: string, fewer: boolean): BufferGeometry {
  const p = g.getAttribute('position'), uv = g.getAttribute('uv'), end = g.getAttribute('outline'), idx = g.index!, n = p.count / POINTS, say = (why: string): never => { throw new Error(`the sprays of ${name}: ${why}`); };
  if (!Number.isInteger(n) || idx.count !== n * 12) say('these are not cards of six points');
  const less = SPARE[name]; if (fewer && less?.cards !== n) say(`${n} cards, and the list of spare ones is of ${less?.cards}: make it anew`);
  const bits = fewer ? Uint8Array.from(atob(less.spare), (c) => c.charCodeAt(0)) : undefined, grow = GROW[name.split(' ')[0]] ?? say('no pine and no spruce'), cards: number[] = [];
  for (let c = 0; c < n; c++) if (!bits || !(bits[c >> 3] >> (c & 7) & 1)) cards.push(c);
  const names = Object.keys(g.attributes), made = new Map(names.map((k) => [k, new Float32Array(cards.length * POINTS * g.getAttribute(k).itemSize)])), index: number[] = [];
  const size = (a: BufferGeometry['attributes'][string], c: number): number => {
    let sum = 0;
    for (let t = c * 12; t < c * 12 + 12; t += 3) { const [q, r, s] = [0, 1, 2].map((i) => [0, 1, 2].map((k) => a.getComponent(idx.getX(t + i), k))), u = r.map((v, k) => v - q[k]), w = s.map((v, k) => v - q[k]); sum += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; }
    return sum;
  };
  for (const [b, c] of cards.entries()) {
    const o = c * POINTS, is = [uv.getX(o), uv.getY(o), uv.getX(o + 5), uv.getY(o + 5)], { to } = CUTS.find((k) => k.card.every((v, i) => Math.abs(v - is[i]) < 2e-3)) ?? say(`no cut for the picture at ${is}`);
    const whole = to.reduce((s, q, i) => { const r = to[(i + 1) % to.length]; return s + (q[0] * r[1] - q[1] * r[0]) / 2; }, 0), mid = [0, 1].map((k) => to.reduce((s, q) => s + q[k], 0) / to.length), tight = Math.min(1, Math.sqrt(size(end, c) / size(p, c) / whole));
    /** The number at a place of the bent card. */
    const read = (a: BufferGeometry['attributes'][string], k: number, [x, y]: Corner): number => { const q = Math.min(1, Math.floor(x * 2)), f = x * 2 - q, row = (j: number): number => { const v = (s: number): number => a.getComponent(o + j * 3 + s, k); return v(q) + (v(q + 1) - v(q)) * f; }; return row(0) + (row(1) - row(0)) * y; };
    const heart = [0, 1, 2].map((k) => Array.from({ length: POINTS }, (_, i) => p.getComponent(o + i, k)).reduce((s, v) => s + v, 0) / POINTS), place = (k: number, at: Corner): number => heart[k] + (read(p, k, at) - heart[k]) * grow;
    for (const [i, at] of to.entries()) for (const name of names) {
      const a = g.getAttribute(name), v = made.get(name)!, near = at.map((v, k) => mid[k] + (v - mid[k]) * tight) as Corner;
      for (let k = 0; k < a.itemSize; k++) v[(b * POINTS + i) * a.itemSize + k] = name === 'position' ? place(k, at) : name === 'outline' ? place(k, near) : read(a, k, at);
    }
    for (const t of across(to)) index.push(...t.map((i) => b * POINTS + i));
  }
  const out = new BufferGeometry(); for (const [name, v] of made) out.setAttribute(name, new BufferAttribute(v, g.getAttribute(name).itemSize));
  out.setIndex(index); out.name = g.name; return out;
}
