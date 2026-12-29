// Everything that grows by the million. Shapes are about a metre tall and the field scales them to the height at each place.
import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import type { FieldOptions, SurfaceMaterial, Zone } from '@engine2/sdk';
import { noise } from '../trailer/noise.js';
import { rng } from '../trailer/rng.js';
import { AIR, bladeMaterial, plantMaterial, SWELL, swellMaterial } from '../shaders/index.ts';
import { DEEP, meadowShown } from './ground.ts';
import { height, map, smooth } from './land.ts';
import { grassLight } from './shade.ts';

type C = readonly [number, number, number];
const GREEN: C = [0.1, 0.17, 0.035], STRAW: C = [0.5, 0.36, 0.13], EAR: C = [0.62, 0.43, 0.15], mix = (a: C, b: C, t: number): C => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], by = (a: C, k: number): C => [a[0] * k, a[1] * k, a[2] * k];

/** Stems that lean, with things hung on them. How dark the foot is, deep in the others, their shader says (FOOT_DARK): the sun is not dimmed there, only the sky. */
class Tuft {
  p: number[] = []; n: number[] = []; c: number[] = []; s: number[] = []; i: number[] = []; /** Which side of its blade a point is on, times how wide the blade is there. */ e: number[] = []; #side = 0;
  #v(x: number, y: number, z: number, n: C, c: C, swing: number): number {
    const l = Math.hypot(...n) || 1;
    this.p.push(x, y, z); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(...c); this.s.push(swing); this.e.push(this.#side);
    return this.s.length - 1;
  }
  /** A stem from (x, z) up to `tall`, falling over by `lean` towards `turn`. Returns where it is at t, 0 to 1. */
  stem(x: number, z: number, o: { tall: number; lean: number; turn: number; width: number; parts: number; foot: C; tip: C; to?: number }): (t: number) => C {
    const cx = Math.cos(o.turn), cz = Math.sin(o.turn), at = (t: number): C => { const b = o.lean * t * t * o.tall; return [x + cx * b, t * (1 - 0.38 * o.lean * o.lean * t) * o.tall, z + cz * b]; };
    const wx = -cz, wz = cx, nn: C = [cx * 0.9, 0.45, cz * 0.9], end = o.to ?? 1;
    let a = -1, b = -1;
    for (let k = 0; k <= o.parts; k++) {
      const u = k / o.parts, t = u * end, q = at(t), col = mix(o.foot, o.tip, t), w = o.width * Math.min(1, (1 - u) * 1.6) * (0.75 + 0.3 * Math.sin(u * 3)), sw = t * t * o.tall;
      if (k === o.parts) { this.i.push(a, b, this.#v(...q, nn, col, sw)); break; }
      this.#side = -w / o.width; const l = this.#v(q[0] - wx * w, q[1], q[2] - wz * w, [nn[0] - wx * 0.5, nn[1], nn[2] - wz * 0.5], col, sw); this.#side = w / o.width; const r = this.#v(q[0] + wx * w, q[1], q[2] + wz * w, [nn[0] + wx * 0.5, nn[1], nn[2] + wz * 0.5], col, sw); this.#side = 0;
      if (k) this.i.push(a, b, r, a, r, l);
      a = l; b = r;
    }
    return at;
  }
  /** Ears, seed heads and buds: pointed at both ends, three sided. */
  head(from: C, to: C, radius: number, col: C, tip: C, swing: number, foot: C = [0, -0.2, 1]): void {
    const f = 0.35, m: C = [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f, from[2] + (to[2] - from[2]) * f], a = this.#v(...from, foot, col, swing), b = this.#v(...to, [0, 1, 0], tip, swing);
    const r = [0, 1, 2].map((k) => { const t = k * 2.0944, c = Math.cos(t), s = Math.sin(t); return this.#v(m[0] + c * radius, m[1], m[2] + s * radius, [c, 0.35, s], mix(col, tip, 0.4), swing); });
    for (let k = 0; k < 3; k++) this.i.push(a, r[(k + 1) % 3], r[k], r[k], r[(k + 1) % 3], b);
  }
  /** A petal or thin leaf out from a point. */
  petal(at: C, turn: number, length: number, width: number, up: number, col: C, tip: C, swing: number): void {
    const c = Math.cos(turn), s = Math.sin(turn), n: C = [c * -0.3, 1, s * -0.3], v = (l: number, w: number, y: number, q: C): number => this.#v(at[0] + c * l - s * w, at[1] + y, at[2] + s * l + c * w, n, q, swing);
    const a = v(0, 0, 0, col), l = v(length * 0.55, width, up * 0.65, col), r = v(length * 0.55, -width, up * 0.65, col), e = v(length, 0, up, tip);
    this.i.push(a, l, r, l, e, r);
  }
  /** What the far blades' shader needs of each point: how freely it moves, half the blade's width here with its side, and how far it is from the plant's middle. */
  broad(): number[] {
    return this.s.flatMap((s, i) => {
      const side = Math.sign(this.e[i]!), other = i - side, d = (a: number, b: number): number => Math.hypot(this.p[a * 3]! - this.p[b * 3]!, this.p[a * 3 + 2]! - this.p[b * 3 + 2]!);     // left and right follow each other
      return [s, side ? side * d(i, other) / 2 : 0, Math.hypot(this.p[i * 3]!, this.p[i * 3 + 2]!)];
    });
  }
  mesh(name: string, material: SurfaceMaterial, blade: boolean | 'broad' = false): Mesh {
    const g = new BufferGeometry(), f = (a: number[], k: number): BufferAttribute => new BufferAttribute(new Float32Array(a), k);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); if (blade === 'broad') g.setAttribute('broad', f(this.broad(), 3)); else if (blade) g.setAttribute('blade', f(this.s.flatMap((s, i) => [s, this.e[i]]), 2)); else g.setAttribute('swing', f(this.s, 1)); g.setIndex(this.i); g.name = name;
    const m = new Mesh(g, material); m.name = name; return m;
  }
}

/** Grass colour is the meadow's, from the field; blades only say how they differ. Kept dark here and bright there, so dark greens don't fall into steps. */
const DIM = 0.35, FOOT: C = [0.55, 0.55, 0.55], TIP: C = [1.25, 1.2, 1];

/** How bright the far corn's blades are beside the trailer's own colours. */
const CORN_AFAR = 0.9;

export function plants(zone: Zone): void {
  const r = rng('blades') as (() => number) & { range(a: number, b: number): number }, four = [0, 1, 2, 3];
  const grass = bladeMaterial('grass', AIR.grass), stalk = plantMaterial('stalk', { through: 0.6, lift: 0.4, sway: 1, grown: true, tip: 1, ears: true, air: AIR.grass }), corn = plantMaterial('corn', { through: 0.5, lift: 0.4, sway: 0.62, grown: true, tip: 0.85, corn: true, air: AIR.corn });
  const tall = (x: number, z: number): number => map('grows', 3, x, z) * 1.2, span = (lo: number, hi: number, at: (x: number, z: number) => number) => ({ size: [lo, hi] as const, tall: (x: number, z: number) => (at(x, z) - lo) / (hi - lo) });
  // The maps say things in steps that no eye sees: their last digits are noise, and noise is what a player would download.
  const steps = (n: number, f: (x: number, z: number) => number) => (x: number, z: number): number => Math.round(f(x, z) * n) / n;
  const add = (name: string, shapes: Mesh[], o: Omit<FieldOptions, 'height'>): void => zone.field(name, shapes, {
    height: steps(100, (x, z) => height(x, z) - 0.015), ...o,
    // The clouds' shade is in the colour of all that grows. In steps of a 64th, as the meadow's own.
    tint: (x, z) => { const own = (o.tint?.(x, z, 0) ?? [1, 1, 1]) as readonly number[]; return grassLight(x, z).map((v, k) => Math.round(own[k] * v * 64) / 64); },
  });

  // Short grass is a field of its own. A shape shrinks as a whole, so tall grass made 12 cm high has blades of 3 mm, far less than a pixel.
  // A map's samples are a metre or two apart, and between them it runs down evenly. So a sample keeps to the least round it, or blades stood over the beds and the paths.
  const edged = (by: number) => (x: number, z: number): number => Math.min(...[[0, 0], [by, by], [-by, by], [by, -by], [-by, -by]].map(([a, b]) => smooth(0.02, 0.11, tall(x + a, z + b)))), sward = edged(0.35);
  /** Round the path of the trailer and the crossroads the blades at your feet are mapped twice as finely as elsewhere: with a sample every 2 m they stood in the beds and on the path. */
  const PATH = { centre: [-44, 54], size: [132, 132] } as const, outside = (x: number, z: number): number => (Math.abs(x + 44) < 66 && Math.abs(z - 54) < 66 ? 0 : smooth(0.02, 0.11, tall(x, z)));
  const lawn = (x: number, z: number): number => 1 - smooth(0.17, 0.25, tall(x, z)), 
    // In steps of a 64th: a map of round numbers is a third smaller, and no eye sees it.
    meadowTint = (even: boolean) => (x: number, z: number): number[] => meadowShown(x, z, map('wear', 3, x, z), even).map((v) => Math.round((v / DIM) * 64) / 64);
  const blade = (t: Tuft, i: number, k: number, r2: typeof r, o: { spread: number; tall: readonly [number, number]; width: readonly [number, number]; parts: number; bright?: number; lean?: readonly [number, number]; vary?: boolean }): void => {
    const a = r2() * 6.28, d = o.spread * Math.sqrt(r2()), hue = r2(), straw = i === 4 && k % 2 === 0, tone: C = straw ? [2.6, 1.7, 1.1] : [1 + 0.7 * hue * hue, 1 + 0.32 * hue * hue, 1 - 0.16 * hue * hue], q = DIM * (o.vary ? 0.5 + 1.5 * r2() ** 3 : r2.range(0.86, 1.16)) * (o.bright ?? 1);     // a lawn is dark with single bright blades
    t.stem(Math.cos(a) * d, Math.sin(a) * d, { tall: r2.range(...o.tall), lean: 0.55 * r2.range(...(o.lean ?? [0.35, 1.45])), turn: a + r2.range(-0.9, 0.9), width: r2.range(...o.width), parts: o.parts, foot: [FOOT[0] * tone[0] * q, FOOT[1] * tone[1] * q, FOOT[2] * tone[2] * q], tip: [TIP[0] * tone[0] * q, TIP[1] * tone[1] * q, TIP[2] * tone[2] * q] });
  };
  add('grass', four.map((k) => {
    const t = new Tuft();
    for (let i = 0; i < 5; i++) blade(t, i, k, r, { spread: 0.16, tall: [0.55, 1.2], width: [0.0065, 0.0105], parts: 3, lean: [0.25, 1.15] });
    return t.mesh(`grass ${k}`, grass, true);
  }), {
    perM2: 45, reach: 160, density: steps(16, (x, z) => sward(x, z) * (1 - lawn(x, z))), tint: meadowTint(false),
    ...span(0.08, 0.95, (x, z) => { const h = tall(x, z); return h * (1 + (noise(x * 0.62 + 2, z * 0.62 + 2) - 0.5) * smooth(0.12, 0.45, h)); }),
  });

  // Golden stems with seeds strung along them, as the film has them at your feet. From 12 m on it has long pale heads there, which its many
  // small seeds grow into: `EARS` in the shader, which knows a seed by a `swing` over 1. One long head near by looked like thrown straw.
  const SEEDS: C = [0.5, 0.37, 0.1], PALE: C = [0.6, 0.47, 0.17], strung = (t: Tuft, at: (t: number) => C, from: number, n: number, radius: number): void => { for (let i = 0; i < n; i++) { const a = from + (1 - from) * (i / n); t.head(at(a), at(a + 0.55 * (1 - from) / n), radius, SEEDS, PALE, 1.8, [0, -1, 0]); } };
  add('seed', four.map((k) => { const t = new Tuft(), at = t.stem(0, 0, { tall: 1, lean: 0.35 + 0.1 * k, turn: k * 1.7, width: 0.003, parts: 3, foot: GREEN, tip: STRAW }); strung(t, at, 0.66, 4, 0.0055); return t.mesh(`seed ${k}`, stalk); }), {
    perM2: 16, reach: 110, whole: 30, density: (x, z) => { const q = tall(x, z); return smooth(0.3, 0.62, q) * Math.max(smooth(0.25, 0.6, noise(x * 0.23 + 7, z * 0.23 + 7)), smooth(0.62, 0.72, q)); }, ...span(0.4, 1.3, (x, z) => tall(x, z) * 1.25 + 0.12),
  });
  add('plume', four.map((k) => { const t = new Tuft(), at = t.stem(0, 0, { tall: 1, lean: 0.45 + 0.08 * k, turn: k * 2.1, width: 0.003, parts: 4, foot: GREEN, tip: STRAW }); strung(t, at, 0.6, 5, 0.007); return t.mesh(`plume ${k}`, stalk); }), {
    perM2: 17, reach: 80, whole: 25, density: (x, z) => smooth(0.5, 0.66, tall(x, z)) * smooth(0.5, 0.66, noise(x * 0.31 + 31, z * 0.31 + 31)), ...span(0.7, 1.4, (x, z) => tall(x, z) * 1.3 + 0.1),
  });

  add('wheat', four.map((k) => {
    const t = new Tuft();
    for (let i = 0; i < 5; i++) {
      const a = r() * 6.28, d = 0.14 * Math.sqrt(r()), tone = DEEP.corn * r.range(0.8, 1.2), at = t.stem(Math.cos(a) * d, Math.sin(a) * d, { tall: r.range(0.6, 1.24), lean: r.range(0.08, 0.26), turn: r() * 6.28, width: 0.006, parts: 2, foot: by([0.3, 0.24, 0.08], tone), tip: by(STRAW, tone) }), top = at(1);
      t.head(at(0.9), [top[0] * 1.03, top[1] + 0.09, top[2] * 1.03], 0.0125, by(EAR, tone), by([0.8, 0.6, 0.26], tone), 0.9);
      if (i % 2) t.petal(at(0.55), r() * 6.28, 0.17, 0.008, 0.05, by(STRAW, tone), by([0.6, 0.46, 0.18], tone), 0.3);
    }
    return t.mesh(`wheat ${k}`, corn);
  }), { perM2: 34, reach: 220, whole: 35, density: (x, z) => smooth(0.35, 0.75, map('grows', 0, x, z)), ...span(0.86, 1.02, (x, z) => 0.86 + 0.16 * noise(x * 0.35, z * 0.35)) });

  const flower = (name: string, heads: number, size: number, up: number, petals: number, col: C, tip: C, eye: C): Mesh[] => four.map((k) => {
    const t = new Tuft();
    for (let i = 0; i < heads; i++) {
      const a = r() * 6.28, d = heads > 1 ? 0.2 * Math.sqrt(r()) : 0, at = t.stem(Math.cos(a) * d, Math.sin(a) * d, { tall: r.range(0.8, 1.08), lean: r.range(0.05, 0.4), turn: r() * 6.28, width: 0.005, parts: 1, foot: GREEN, tip: GREEN }), top = at(1);
      for (let j = 0; j < petals; j++) t.petal(top, (j / petals) * 6.283 + k, size, size * (petals > 7 ? 0.22 : 0.62), up, col, tip, 1);
      t.head([top[0], top[1] - 0.005, top[2]], [top[0], top[1] + size * 0.3, top[2]], size * 0.26, eye, eye, 1);
      t.petal(at(0.35), r() * 6.28, 0.14, 0.014, 0.08, GREEN, GREEN, 0.12);
    }
    return t.mesh(`${name} ${k}`, stalk);
  });
  // The trailer's own: five petals of 14 mm on a plant about 57 cm tall, 110 heads to a square metre. Three of them stand together, or it would be three times as many plants.
  add('flax', flower('flax', 3, 0.0246, 0.0105, 5, [0.16, 0.24, 0.7], [0.34, 0.45, 0.95], [0.6, 0.6, 0.3]), { perM2: 36.7, reach: 170, density: (x, z) => smooth(0.4, 0.8, map('wear', 0, x, z)), ...span(0.5, 0.64, (x, z) => 0.5 + 0.14 * noise(x * 0.6, z * 0.6)) });
  // The trailer's petals, their length and how far they rise, are metres, and here a plant's own size: over the mean height that each kind stands at, 0.38, 0.3, 0.38 and 0.32 m.
  const wild: [string, number, number, C, C, C, number, number, number, (x: number, z: number) => number][] = [
    ['poppy', 1.6, 0.36, [0.75, 0.06, 0.02], [0.95, 0.16, 0.05], [0.03, 0.02, 0.03], 5, 0.0686, 0.053, (x, z) => smooth(0.56, 0.72, noise(x * 0.11 + 21, z * 0.11 + 21))],
    ['daisy', 5, 0.24, [0.82, 0.82, 0.78], [0.95, 0.95, 0.92], [0.75, 0.45, 0.04], 11, 0.0594, 0.0132, (x, z) => smooth(0.5, 0.7, noise(x * 0.13 + 5, z * 0.13 + 5))],
    ['blue', 2.2, 0.36, [0.1, 0.16, 0.62], [0.22, 0.32, 0.9], [0.16, 0.1, 0.4], 8, 0.0424, 0.0212, (x, z) => smooth(0.55, 0.72, noise(x * 0.12 + 51, z * 0.12 + 51))],
    ['butter', 5, 0.28, [0.85, 0.55, 0.02], [0.98, 0.78, 0.08], [0.6, 0.36, 0.02], 5, 0.0381, 0.0222, (x, z) => smooth(0.5, 0.68, noise(x * 0.1 + 83, z * 0.1 + 83))],
  ];
  for (const [name, perM2, low, col, tip, eye, petals, size, up, patch] of wild) add(name, flower(name, 1, size, up, petals, col, tip, eye), {
    // Whole flowers only: the cook's coarser ones lose their petals from 2 m on, a daisy 19 parts of 20 of its white. The trailer has nearly all of them up to 60 m, and gives them bigger petals the further off they are.
    perM2, reach: 300, step: 2, shapes: 1, whole: 60, ...span(low, 0.85, (x, z) => Math.max(low, tall(x, z) * 0.92)),
    density: (x, z) => map('wear', 2, x, z) * patch(x, z) * smooth(0.08, 0.2, tall(x, z)) * (1 - smooth(0.9, 1.2, map('grows', 0, x, z) + map('grows', 1, x, z))),
  });
  // Last, so that the fields before it keep their places. A blade is one triangle and a plant four: the cook's last step keeps four, so
  // the lawn goes on beyond it. With more to a plant it ended at a line 20 m away.
  const cut = rng('lawn') as typeof r;
  add('lawn', four.map((k) => { const t = new Tuft(); for (let i = 0; i < 4; i++) blade(t, i, k, cut, { spread: 0.4, tall: [0.6, 1.35], width: [0.018, 0.03], parts: 1, bright: 1.2, lean: [0.1, 0.7], vary: true }); return t.mesh(`lawn ${k}`, grass, true); }), {
    perM2: 80, reach: 160, density: steps(16, (x, z) => sward(x, z) * lawn(x, z)), tint: meadowTint(true), ...span(0.05, 0.3, steps(128, tall)),
  });
  // At your feet you see blades that bend. These stand all only a few metres round you, a quarter of them at twice that, and cost nothing farther off.
  const feet = rng('feet') as typeof r;
  const turf = four.map((k) => { const t = new Tuft(); for (let i = 0; i < 8; i++) blade(t, i, k, feet, { spread: 0.22, tall: [0.5, 1.35], width: [0.012, 0.02], parts: 3, bright: 1.75, lean: [0.35, 1.6], vary: true }); return t.mesh(`turf ${k}`, grass, true); });
  const turfLook = { perM2: 130, reach: 44, tint: meadowTint(true), ...span(0.05, 0.3, steps(64, tall)) };
  add('turf', turf, { ...turfLook, step: 2, density: steps(16, (x, z) => outside(x, z) * lawn(x, z)) });
  add('turf by the path', turf, { ...turfLook, area: PATH, density: steps(16, (x, z) => sward(x, z) * lawn(x, z)) });
  const thicket = four.map((k) => { const t = new Tuft(); for (let i = 0; i < 9; i++) blade(t, i, k, feet, { spread: 0.24, tall: [0.5, 1.2], width: [0.005, 0.0085], parts: 3, bright: 1.1, lean: [0.25, 1.15] }); return t.mesh(`thicket ${k}`, grass, true); });
  const thicketLook = { perM2: 55, reach: 48, tint: meadowTint(true), ...span(0.08, 0.95, steps(64, tall)) };
  add('thicket', thicket, { ...thicketLook, step: 2, density: steps(16, (x, z) => outside(x, z) * (1 - lawn(x, z))) });
  add('thicket by the path', thicket, { ...thicketLook, area: PATH, density: steps(16, (x, z) => sward(x, z) * (1 - lawn(x, z))) });
  // The swells of the far meadow. From 60 m on the cook leaves a tuft of `grass` one or two slivers, and the land shows through as a flat green. The trailer has a broad
  // blade there. These are broad from the start, one triangle each, which the cook can't make less of, and the shader keeps each as wide as the trailer's thinnest:
  // so many pixels, whatever the distance. At your feet they are thin blades among the others, so that no ring shows where they begin.
  const swell = rng('swell') as typeof r, grown2 = edged(1), broad = swellMaterial(AIR.grass);
  add('swell', four.map((k) => {
    const t = new Tuft();
    for (let i = 0; i < 4; i++) blade(t, i === 0 && k === 0 ? 4 : i, 0, swell, { spread: 0.45, tall: [0.55, 1.25], width: [SWELL.half * 0.85, SWELL.half * 1.15], parts: 1, bright: 1.1, lean: [0.2, 1], vary: true });     // one blade in sixteen is straw
    return t.mesh(`swell ${k}`, broad, 'broad');
  }), {
    perM2: SWELL.perM2, reach: SWELL.reach, step: 2, casts: false, tint: meadowTint(true), density: steps(16, (x, z) => grown2(x, z) * smooth(0.11, 0.22, tall(x, z))),
    ...span(0.08, 0.95, steps(64, (x, z) => { const h = tall(x, z); return h * (1 + (noise(x * 0.62 + 2, z * 0.62 + 2) - 0.5) * smooth(0.12, 0.45, h)); })),
  });
  // The same for the corn: from 35 m on a tuft of `wheat` has a quarter of its outline left, and seen flat over the land its field was a third darker than the trailer's.
  const ears = rng('ears') as typeof r, straws = swellMaterial(AIR.corn, 'far corn', { through: 0.5, lift: 0.4, corn: 1 });
  add('far wheat', four.map((k) => {
    const t = new Tuft();
    for (let i = 0; i < 4; i++) { const a = ears() * 6.28, d = 0.45 * Math.sqrt(ears()), tone = CORN_AFAR * ears.range(0.78, 1.22); t.stem(Math.cos(a) * d, Math.sin(a) * d, { tall: ears.range(0.75, 1.2), lean: ears.range(0.06, 0.2), turn: ears() * 6.28, width: SWELL.half * 0.45 * ears.range(0.85, 1.15), parts: 1, foot: by([0.42, 0.31, 0.11], tone), tip: by(EAR, tone) }); }
    return t.mesh(`far wheat ${k}`, straws, 'broad');
  }), { perM2: SWELL.perM2, reach: SWELL.reach, step: 2, casts: false, density: (x, z) => smooth(0.45, 0.8, map('grows', 0, x, z)), ...span(0.86, 1.02, (x, z) => 0.86 + 0.16 * noise(x * 0.35, z * 0.35)) });
}
