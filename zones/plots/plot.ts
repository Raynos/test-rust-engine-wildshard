// One open plot as a zone. Everything about it comes from its built folder; a zone's own file only says what that doesn't.
import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, type Material, type Texture } from 'three';
import { defineZone, far, image, shareRepeats, solid, surface, throwsShade, tone, type Zone, type ZoneDefinition } from '@engine2/sdk';
import { pinOf, plotFolder, readPlot, type Corners, type Plot, type Rgb } from './read.ts';
import { placed, type Placed } from './parts.ts';
import * as look from './shaders.ts';

export interface PlotOptions {
  slug: string; name: string;
  /** What its canals hold. Left out, still water. */
  water?: 'lagoon' | 'lava';
  /** What its lanes are laid with. Left out, slabs. */
  lanes?: 'planks';
  /** Where the menu begins: from one of the four places that their shard takes its cards from. */
  view: keyof typeof VIEWS;
  /** How one says that somebody is there. */
  inside: string;
}
/** Eye, and what it looks at. Its lens there is 45 degrees high and ours 60, so ours stand nearer, and the landmark is as large. */
const VIEWS = { plaza: [[0, 1.7, -46], [0, 9, 0]], raised: [[0, 10, -57], [0, 14, 0]], approach: [[0, 20, -86], [0, 10, 0]], high: [[0, 50, -125], [0, 0, -10]] } as const;
/** Metres of `u` that one kind of wall takes. */
const BAND = 32, UNDER = 0.045;
const KINDS = ['plain', 'roof', 'timber', 'plain', 'awning', 'stone', 'banner'] as const;
const PLANKS = { flag: 4, row: 0.3, joint: 0.012, spread: 0.36, jointShade: 0.6 }, SLABS = { flag: 3.2, row: 2.4, joint: 0.02, spread: 0.14, jointShade: 0.62 };

/** So many corners back an equal one is looked for: far enough for one thing, and too near for two that only touch. */
const BACK = 400;
/** From `THINS` metres for each metre of its size a thing is under 12 pixels large, on the tallest picture that counts: from there one after the other leaves, and at
 *  `LEAVES` the last. In their shard small things leave much sooner. What would stay past `LARGE` never leaves: it gets coarser with the plot. */
const THINS = 145, LEAVES = 190, LARGE = 1100;
function leaves(m: InstancedMesh): void {
  m.geometry.computeBoundingSphere(); const at = new Matrix4(); let most = 0; for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, at); most = Math.max(most, at.getMaxScaleOnAxis()); }
  const gone = Math.max(60, Math.round(2 * m.geometry.boundingSphere!.radius * most * LEAVES)); if (gone <= LARGE) far(m, 'none', { gone, thin: Math.round((gone * THINS) / LEAVES) });
}
/** What the builder draws itself, a fence or a bridge, is stored once as well. Longer runs, such as a row of fences, would hide the single fence. */
const SHARED = { shade: 0.2, most: 500 };
/** Joins equal corners, a millimetre apart at most, and drops triangles that have no face left. */
export function shape(c: Corners, keep: { colour?: boolean; uv?: boolean } = {}): BufferGeometry {
  const seen = new Map<string, number>(), when: number[] = [], index: number[] = [], pos: number[] = [], nrm: number[] = [], col: number[] = [], uv: number[] = [], at = (i: number): number => {
    const p = [0, 1, 2].map((k) => Math.round(c.pos[i * 3 + k] * 1000)), n = [0, 1, 2].map((k) => Math.round(c.nrm[i * 3 + k] * 100)), l = keep.colour ? [0, 1, 2].map((k) => Math.round(c.col[i * 3 + k] * 1000)) : [], t = keep.uv ? [0, 1].map((k) => Math.round(c.uv[i * 2 + k] * 2000)) : [];
    const key = [p, n, l, t].join(); let to = seen.get(key);
    if (to === undefined || i - when[to] > BACK) { seen.set(key, (to = pos.length / 3)); pos.push(...p.map((v) => v / 1000)); nrm.push(...[0, 1, 2].map((k) => c.nrm[i * 3 + k])); if (keep.colour) col.push(...[0, 1, 2].map((k) => c.col[i * 3 + k])); if (keep.uv) uv.push(c.uv[i * 2], c.uv[i * 2 + 1]); }
    when[to] = i; return to;
  };
  for (let i = 0; i < c.pos.length / 3; i += 3) {
    const [a, b, d] = [at(i), at(i + 1), at(i + 2)]; if (a === b || b === d || a === d) continue;
    const e = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k]), f = [0, 1, 2].map((k) => pos[d * 3 + k] - pos[a * 3 + k]);
    if (Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) < 2e-6) continue;
    index.push(a, b, d);
  }
  const g = new BufferGeometry(); g.setIndex(index);
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  if (keep.colour) g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  if (keep.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  return g;
}

/** Sorts triangles by what `kind` says of each, given its first corner. */
export function sorted<K extends string>(c: Corners, kind: (i: number) => K, moved = (u: number): number => u): Map<K, Corners> {
  const out = new Map<K, Corners>();
  for (let i = 0; i < c.pos.length / 3; i += 3) {
    const k = kind(i); let to = out.get(k); if (!to) out.set(k, (to = { pos: [], nrm: [], col: [], uv: [] }));
    for (let v = i; v < i + 3; v++) { for (let n = 0; n < 3; n++) { to.pos.push(c.pos[v * 3 + n]); to.nrm.push(c.nrm[v * 3 + n]); to.col.push(c.col[v * 3 + n]); } to.uv.push(moved(c.uv[v * 2]), c.uv[v * 2 + 1]); }
  }
  return out;
}

export function plot(o: PlotOptions): ZoneDefinition {
  const folder = plotFolder(o.slug);
  return defineZone({ slug: o.slug, name: o.name, seed: 1, source: `open-plots/${o.slug}@${pinOf(folder)}` }, async (zone) => { build(zone, await placed(folder, o.slug, await readPlot(folder)), o); });
}

const colour = (c: Rgb): Color => new Color(c[0], c[1], c[2]);
const scaled = (c: Rgb, by: number): Color => new Color(c[0] * by, c[1] * by, c[2] * by);

function light(zone: Zone, plot: Plot): void {
  const key = plot.look.keys[0], { day, dayOverride } = plot.look, hour = (dayOverride ?? day.start) * 24, d2r = Math.PI / 180;
  // The hour stands still in a plot. Its shard counts the sun's way from the south.
  const height = day.maxElevation * Math.sin((Math.PI * (hour - 6)) / 12) * d2r, way = (90 + (hour - 6) * 15 + day.azimuth) * d2r;
  zone.sun({ towards: [-Math.sin(way) * Math.cos(height), Math.sin(height), Math.cos(way) * Math.cos(height)], colour: colour(key.sun.colour), intensity: key.sun.intensity });
  zone.ambient(scaled(key.ambient.sky, key.ambient.intensity), scaled(key.ambient.ground, key.ambient.intensity));
  const horizon = colour(key.sky.horizon); zone.sky({ zenith: colour(key.sky.zenith), horizon, ground: horizon, shader: surface(look.sky) });
  // Its haze goes from nothing to all between two distances, evenly eased. This one is within 3 % of that over the plot's own 700 m.
  zone.fog({ colour: colour(key.fog.colour), start: key.fog.near, density: 1.7 / (key.fog.far - key.fog.near) });
  zone.halo(horizon); zone.glow(0.5); zone.grade((c) => tone.srgb(tone.agx(c)));
}

function build(zone: Zone, plot: Placed, o: PlotOptions): void {
  light(zone, plot);
  const parts = new Map(plot.parts), take = (name: string): Corners | undefined => { const c = parts.get(name); parts.delete(name); return c; };
  const add = (name: string, c: Corners | undefined, material: Material, keep: { colour?: boolean; uv?: boolean }, more: (m: Mesh) => void = () => {}): void => {
    if (!c?.pos.length) return; const m = new Mesh(shape(c, keep), material); m.name = name; more(m); zone.add(m);
  };
  /** The same, with equal things as copies. */
  const shared = (name: string, c: Corners | undefined, material: Material, keep: { colour?: boolean; uv?: boolean }, more: (m: Mesh) => void): void => {
    if (!c?.pos.length) return; const all = new Group(), m = new Mesh(shape(c, keep), material); all.name = m.name = name; more(m); all.add(m); shareRepeats(all, SHARED); all.traverse((q) => { if (q instanceof InstancedMesh) leaves(q); }); zone.add(all);
  };
  /** The kit's models: a tree, a stall, a lamp, each stored once. */
  const things = (part: string, name: string, material: Material, more: (m: Mesh) => void): void => {
    for (const [i, t] of plot.things.filter((q) => q.part === part).entries()) {
      const m = new InstancedMesh(shape(t.shape, painted), material, t.places.length); m.name = `${name} ${i}`; more(m);
      t.places.forEach((p, k) => { m.setMatrixAt(k, p.matrix); if (t.places.some((q) => q.tint.some((v) => v < 0.98))) m.setColorAt(k, new Color(...p.tint)); }); leaves(m); zone.add(m);
    }
  };
  const painted = { colour: true }, both = { colour: true, uv: true }, soft = (m: Mesh): void => { solid(m, false); throwsShade(m, false); };
  const paving = Object.fromEntries((['flag', 'row', 'joint', 'spread', 'jointShade', 'wear'] as const).map((k) => [k, plot.setting('Paving', k)]).filter(([, v]) => v !== undefined)) as Record<string, number>;
  add('ring', take('Paving'), surface(look.floor, { ...SLABS, ...paving }), painted, (m) => solid(m, { surface: 'stone' }));

  const kit = take('Kit');
  if (kit) {
    const flat = (i: number): boolean => [0, 1, 2].every((k) => kit.nrm[(i + k) * 3 + 1] > 0.99 && kit.pos[(i + k) * 3 + 1] < UNDER);
    const kinds = sorted(kit, (i) => { const band = KINDS[Math.floor((kit.uv[i * 2] + kit.uv[i * 2 + 2] + kit.uv[i * 2 + 4]) / 3 / BAND)] ?? 'plain'; return band !== 'awning' && flat(i) ? 'lanes' : band; }, (u) => u - Math.floor(u / BAND) * BAND);
    add('lanes', kinds.get('lanes'), surface(look.floor, { ...(o.lanes === 'planks' ? PLANKS : SLABS), wear: 0 }), painted, (m) => solid(m, { surface: o.lanes === 'planks' ? 'wood' : 'stone' }));
    const plain = new MeshStandardMaterial({ name: 'plot_plain', vertexColors: true, roughness: 0.9 }); shared('walls', kinds.get('plain'), plain, painted, (m) => solid(m)); things('Kit', 'thing', plain, (m) => solid(m));
    for (const k of ['roof', 'timber', 'awning', 'stone'] as const) shared(k, kinds.get(k), surface(look[k]), both, (m) => solid(m, { surface: k === 'stone' ? 'stone' : 'wood' }));
    shared('banners', kinds.get('banner'), surface(look.banner), painted, (m) => solid(m, false));
  }
  const glows = take('Glow');
  if (glows) { const by = sorted(glows, (i) => (glows.col[i * 3 + 1] < 1 / 300 ? 'motes' : 'glow')); const lit = surface(look.glow); shared('glow', by.get('glow'), lit, painted, soft); things('Glow', 'light', lit, soft); add('motes', by.get('motes'), surface(look.motes), painted, soft); }
  const pools = take('Pool');
  if (pools) { const by = sorted(pools, (i) => (pools.col[i * 3 + 2] - pools.col[i * 3] > 0.5 ? 'steam' : 'pools')); for (const [name, s] of [['pools', look.pool], ['steam', look.steam]] as const) shared(name, by.get(name), surface(s, {}, { alpha: 'add', fog: false }), painted, soft); }
  add('water', take('Water'), o.water ? surface(look[o.water]) : surface(look.water), painted, (m) => solid(m, { surface: 'water', always: true }));
  const drawn = (name: string): Texture => { const f = plot.picture(name); if (!f) throw new Error(`${o.slug}: ${name} has no picture`); return image(f, { name: name.toLowerCase() }); };
  const mark = take('Landmark');
  if (mark) {
    const own = Object.fromEntries((['ambient', 'skyFill', 'sunColour', 'sunDirection', 'sunGain', 'trim', 'uplight', 'uplightHeight', 'crimson', 'crimsonEdge'] as const).map((k) => [k, plot.setting('Landmark', k)]).filter(([, v]) => v !== undefined)) as Record<string, number>;
    add('landmark', mark, surface(look.landmark, { ...own, paint: drawn('Landmark') }), { uv: true }, (m) => solid(m));
  }
  const board = take('Poster'); if (board) add('posters', board, surface(look.poster, { paint: drawn('Poster') }, { fog: false }), { uv: true }, (m) => solid(m, false));
  parts.delete('LandmarkCoarse'); parts.delete('ws.far');
  if (parts.size) throw new Error(`${o.slug} has materials nobody knows: ${[...parts.keys()].join(', ')}`);

  const { x, y, z, yaw } = plot.spawn; zone.spawn([x, y, z], yaw);
  const [eye, to] = VIEWS[o.view]; zone.view(eye, Math.PI, Math.atan2(to[1] - eye[1], to[2] - eye[2]));
  zone.underfoot('plot_floor'); zone.look({ shade: 'undimmed', sunShadows: true }); zone.inside(o.inside);
  zone.loss('people, creatures and games: left out; only the place is here');
}
