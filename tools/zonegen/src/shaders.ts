// Grows a zone's own shaders. Each role has a skeleton that keeps it looking like bark or a wall, filled in with
// expression trees drawn from the seed: other steps in another order, not other numbers. `shapeOf` proves it.
import { createHash } from 'node:crypto';
import type { Texture } from 'three';
import { surface, type SurfaceMaterial } from '@engine2/sdk';
import {
  atan2, bumpNormal, eyeDistance, float, fbm, fresnel, groupShaders, hash, loop, noise, normalWorld, param, pointColor, positionWorld, ridged, seed, shader, skyVisibility, skyColor, texture, time, triplanar, uv, vec2, vec3, viewDirection, waves, windSway, zone as sky,
  type Node, type Shader, type ShaderOptions,
} from '@engine2/shader';
import type { RGB, Rng } from './core.ts';
import type { Mood, Palette } from './palette.ts';
import type { Level } from './plan.ts';

type F = Node<'float'>; type V2 = Node<'vec2'>; type V3 = Node<'vec3'>;
export type Role = 'ground' | 'cliff' | 'rock' | 'bark' | 'leaf' | 'wall' | 'roof' | 'deck' | 'metal' | 'cloth' | 'crystal' | 'water' | 'grass' | 'sky' | 'glow';

/** How many different shaders a role may have at each level. The limit of eight groups may stop it sooner. */
const POOL: Record<Role, readonly [number, number, number]> = {
  ground: [1, 1, 1], cliff: [1, 1, 2], rock: [1, 3, 6], bark: [1, 2, 4], leaf: [1, 3, 8], wall: [1, 4, 12], roof: [1, 3, 7], deck: [1, 3, 6],
  metal: [1, 2, 5], cloth: [1, 2, 4], crystal: [1, 1, 3], water: [1, 1, 2], grass: [1, 1, 2], sky: [1, 1, 1], glow: [1, 1, 3],
};
/** Steps a shader may take: eight groups of 1,200 have to hold them all. */
const ROOM = 150;

/** A shader without its name and numbers: what is left is which steps it takes, in which order. */
export function shapeOf(name: string, wgsl: string): string {
  const plain = wgsl.replaceAll(new RegExp(`\\b(surface|move)_${name}\\b`, 'g'), '$1').replaceAll(new RegExp(`\\b${name}_(?=[ft]\\d)`, 'g'), '')
    .replace(/\/\/[^\n]*/g, '').replace(/\b0x[0-9a-f]+u?\b|\b\d+\.?\d*(e[-+]?\d+)?[fuih]?\b|\B\.\d+f?\b/gi, '#').replace(/\b([a-z]{1,2})\d+\b/g, '$1').replace(/\(\s*-\s*#/g, '(#').replace(/\s+/g, ' ');
  return createHash('sha256').update(plain).digest('hex').slice(0, 24);
}

/** Draws expression trees. Every value it returns lies about between 0 and 1. */
class Pattern {
  readonly r: Rng; readonly natural: boolean;
  /** `natural` leaves out what only people make: grids, tiles, dots and hard edges. */
  constructor(r: Rng, natural = false) { this.r = r; this.natural = natural; }
  /** Turns, bends or steps a flat place. */
  place(p: V2, size: number): V2 {
    const { r } = this, a = r.range(0, 6.28), c = Math.cos(a), s = Math.sin(a), q = p.mul(1 / size) as V2;
    switch (r.int(0, 5)) {
      case 0: return vec2(q.x.mul(c).add(q.y.mul(s)), q.y.mul(c).sub(q.x.mul(s)));
      case 1: return q.add(noise(q.mul(r.range(0.4, 0.9)) as V2).mul(r.range(0.6, 1.8))) as V2;
      case 2: return q.add(vec2(noise(q.yx), noise(q.mul(1.7) as V2)).mul(r.range(0.4, 1.2))) as V2;
      case 3: return vec2(q.x.add(q.y.mul(r.range(1, 4)).sin().mul(r.range(0.08, 0.3))), q.y);
      case 4: return q.mul(vec2(r.range(0.4, 0.8), r.range(1.2, 2.2))) as V2;
      default: return q;
    }
  }
  flat(p: V2, size: number): F {
    const { r } = this, q = this.place(p, size), f = r.range(1.2, 4);
    switch (this.natural ? r.pick([0, 1, 2, 3, 7, 12, 13, 14]) : r.int(0, 12)) {
      case 0: return noise(q);
      case 1: return fbm(q, { octaves: r.int(2, 5) });
      case 2: return ridged(q, r.int(2, 4));
      case 3: return q.x.mul(f).add(noise(q).mul(r.range(1, 5))).sin().mul(0.5).add(0.5);
      case 4: return q.fract().sub(0.5).length().smoothstep(r.range(0.1, 0.25), r.range(0.4, 0.6));
      case 5: return hash(q.floor() as V2);
      case 6: return noise(q).mul(r.int(3, 9)).fract();
      case 7: return noise(q).sub(noise(q.mul(r.range(1.8, 2.8)) as V2)).abs().mul(1.7).saturate();
      case 8: return q.x.sin().mul(q.y.mul(f).cos()).mul(0.5).add(0.5);
      case 9: { const g = q.fract().sub(0.5).abs(); return g.x.max(g.y).smoothstep(r.range(0.36, 0.42), r.range(0.45, 0.5)); }
      case 10: { const g = vec2(q.x.add(q.y.floor().mul(0.5)), q.y); return hash(g.floor() as V2).mul(0.5).add(g.fract().x.mul(3.14).sin().mul(0.5)); }
      case 11: return atan2(q.y, q.x.add(0.001)).mul(r.int(2, 7)).add(q.length().mul(f)).sin().mul(0.5).add(0.5);
      case 13: return noise(q).mul(noise(q.mul(r.range(2, 3.5)) as V2).mul(0.8).add(0.6)).saturate();
      case 14: return noise(q.add(fbm(q.yx, { octaves: 2 }).mul(r.range(1, 3))) as V2);
      default: return fbm(q, { octaves: 3 }).smoothstep(r.range(0.2, 0.35), r.range(0.65, 0.85));
    }
  }
  solid(p: V3, size: number): F {
    const { r } = this, q = p.mul(1 / size) as V3, f = r.range(1.5, 4);
    switch (this.natural ? r.pick([0, 1, 3, 4, 5, 8, 9]) : r.int(0, 9)) {
      case 0: return noise(q);
      case 1: return noise(q).mul(0.65).add(noise(q.mul(2.3) as V3).mul(0.35));
      case 2: return q.y.mul(f).add(noise(q).mul(r.range(1.5, 4))).sin().mul(0.5).add(0.5);
      case 3: return noise(q.mul([1, r.range(2.5, 6), 1]) as V3);
      case 4: return noise(q).mul(2).sub(1).abs().oneMinus();
      case 5: return noise(q.add(noise(q.mul(0.6) as V3).mul(r.range(1, 3))) as V3);
      case 6: return q.y.mul(f).add(noise(q.xz as V2)).fract().smoothstep(0, r.range(0.3, 0.8));
      case 7: return noise(q).mul(r.int(3, 6)).floor().div(6).saturate();
      case 8: return noise(q.xz as V2).mul(noise(q.yz.mul(1.7) as V2)).mul(1.8).saturate();
      default: return noise(vec3(q.x.sub(q.z), q.y.mul(f), q.z.add(q.x)));
    }
  }
  /** Joins patterns, `depth` levels deep. */
  tree(leaf: () => F, depth: number): F {
    const { r } = this;
    if (depth <= 0) return leaf();
    const a = this.tree(leaf, depth - 1), b = (): F => this.tree(leaf, depth - r.int(1, 2));
    switch (this.natural ? r.pick([0, 1, 2, 3, 4, 5, 6, 8, 9]) : r.int(0, 11)) {
      case 0: return b().mix(a, leaf()) as F;
      case 1: return a.min(b());
      case 2: return a.max(b());
      case 3: return a.mul(b()).mul(1.5).saturate();
      case 4: return a.sub(b()).abs();
      case 5: return a.oneMinus().mul(b().oneMinus()).oneMinus();
      case 6: return a.pow(r.range(1.4, 2.6));
      case 7: return a.lessThan(b()).select(a, leaf());
      case 8: return a.smoothstep(b().mul(0.5), r.range(0.7, 1));
      case 9: return a.add(b()).mul(0.5);
      case 10: return a.mul(r.int(3, 6)).floor().div(5).mix(b(), a) as F;
      default: return a.mul(6.28).sin().mul(0.5).add(0.5).mul(b());
    }
  }
  /** A pattern that folds over itself a fixed number of times. */
  folded(p: V2, size: number): F {
    const { r } = this, turn = r.range(1.6, 2.2), n = r.int(3, 5), kind = r.int(0, 2);
    return loop(n, { p: p.mul(1 / size) as V2, sum: float(0) }, (s, i) => ({
      p: (kind === 0 ? s.p.mul(turn).add(s.sum) : kind === 1 ? vec2(s.p.y, s.p.x.negate()).mul(turn) : s.p.mul(turn).add(noise(s.p))) as V2,
      sum: s.sum.add(noise(s.p).div(i.toFloat().add(r.range(1, 1.6)))),
    })).sum.mul(0.5).saturate();
  }
}

export interface Pictures { /** The next picture for a role, or null when the zone has none left to paint. */ next(role: Role): Texture | null }
interface Made { shader: Shader; slots: number }

export class Shaders {
  readonly made: Shader[] = [];
  readonly materials = new Map<string, SurfaceMaterial>();
  readonly #r: Rng; readonly #level: Level; readonly #pal: Palette; readonly #mood: Mood; readonly #pictures: Pictures;
  readonly #pool = new Map<Role, Made[]>(); readonly #full = new Set<Role>(); readonly #shapes = new Set<string>(); readonly #turn = new Map<Role, number>(); readonly #pictured: boolean;
  constructor(r: Rng, level: Level, pal: Palette, mood: Mood, pictures: Pictures, pictured: boolean) { this.#r = r; this.#level = level; this.#pal = pal; this.#mood = mood; this.#pictures = pictures; this.#pictured = pictured; }

  /** A material for a role: a new shader while the role may have more, then one it has with settings of its own. */
  material(role: Role): SurfaceMaterial {
    let pool = this.#pool.get(role); if (!pool) this.#pool.set(role, (pool = []));
    const turn = this.#turn.get(role) ?? 0; this.#turn.set(role, turn + 1);
    let one: Made | undefined;
    if (pool.length < POOL[role][this.#level] && !this.#full.has(role)) { one = this.#grow(role); if (one) pool.push(one); else this.#full.add(role); }
    one ??= pool[turn % pool.length];
    const r = this.#r.fork(`${role} material ${turn}`), pal = this.#pal, settings: Record<string, number | readonly number[] | Texture> = {};
    for (const p of one.shader.params) {
      if (p.name === 'accent') settings.accent = r.pick(role === 'leaf' ? pal.leaf : role === 'ground' ? [pal.dry, pal.dirt] : role === 'rock' || role === 'cliff' ? [...pal.rock, pal.dry] : pal.accent) as RGB;
      else if (p.name === 'grain') settings.grain = r.range(0.7, 1.4);
      else if (p.name === 'depth') settings.depth = (p.value[0] ?? 0.2) * r.range(0.8, 1.2);
    }
    for (let i = 0; i < one.slots; i++) settings[`pic${i}`] = this.#pictures.next(role)!;
    const name = `${role}_${turn}`, m = surface(one.shader, settings, { ...one.shader.look, name });
    this.materials.set(name, m);
    return m;
  }

  #grow(role: Role): Made | undefined {
    const n = this.#pool.get(role)!.length, tries = 40;
    for (let t = 0; t < tries; t++) {
      // Later tries draw smaller trees, so a role always ends up with something that fits.
      const r = this.#r.fork(`${role} ${n} try ${t}`), slots = this.#pictured && role !== 'water' && role !== 'sky' && role !== 'glow' && role !== 'grass' && role !== 'crystal' && (role === 'ground' ? r.chance(0.8) : r.chance(0.65)) ? (r.chance(0.25) ? 2 : 1) : 0;
      const s = shader(`${role}_${n}`, () => this.#write(role, r, slots, t < 12 ? 2 : 1), { allowOver: true });
      if (s.info.over.length || s.module.nodes > (role === 'ground' || role === 'sky' ? 320 : ROOM)) continue;
      const shape = shapeOf(s.module.name, s.module.wgsl);
      if (this.#shapes.has(shape)) continue;
      if (groupShaders([...this.made, s]).over.length) { if (n > 0) return undefined; continue; }
      this.#shapes.add(shape); this.made.push(s);
      return { shader: s, slots };
    }
    if (n === 0) throw new Error(`no ${role} shader fits after ${tries} tries`);
    return undefined;
  }

  #write(role: Role, r: Rng, slots: number, depth: number): ShaderOptions {
    const p = new Pattern(r, role === 'ground' || role === 'water' || role === 'sky' || role === 'leaf' || role === 'grass' || role === 'bark'), base = pointColor.rgb as V3, grain = param('grain', 1, { min: 0.5, max: 2 }), at = positionWorld, flat = at.xz, wall = uv(), lit = this.#mood.lit;
    const accent = (): V3 => param('accent', [0.5, 0.5, 0.5]) as V3;
    /** The colour made lighter and darker by a pattern, by `k` each way. */
    const shade = (c: V3, by: F, k: number | F): V3 => c.mul(by.sub(0.5).mul(typeof k === 'number' ? k * 2 : k.mul(2)).mul(grain).add(1)) as V3;
    const pic = (i: number, where: V2 | null, size: number): V3 => (where ? texture(`pic${i}`, where.mul(1 / size) as V2).rgb : triplanar(`pic${i}`, { scale: 1 / size, sharpness: r.int(2, 6) }).rgb) as V3;
    /** Fine detail goes before it is smaller than a pixel. */
    const close = (k: number): F => eyeDistance.smoothstep(r.range(50, 90), r.range(180, 260)).oneMinus().mul(k) as F;
    /** Lays the pictures over a colour, each in one of a few ways. */
    const dressed = (c: V3, where: V2 | null, size: number): V3 => {
      for (let i = 0; i < slots; i++) {
        const q = pic(i, where, size * (i ? 0.37 : 1));
        switch (r.int(0, 3)) {
          case 0: c = c.mul(q.mul(1.9)) as V3; break;
          case 1: c = c.mul(q.dot(vec3(0.3, 0.6, 0.1)).mul(1.5).add(0.25)) as V3; break;
          case 2: c = float(r.range(0.35, 0.6)).mix(c, c.mul(q).mul(2.1) as V3) as V3; break;
          default: c = c.mul(q.r.mul(0.8).add(q.g.mul(0.9)).add(0.12)) as V3;
        }
      }
      return c;
    };
    const rough = (by: F, lo: number, hi: number): F => by.mix(float(lo), hi) as F;
    switch (role) {
      case 'ground': {
        const wide = p.tree(() => p.flat(flat, r.range(14, 60)), 2), fine = p.tree(() => p.flat(flat, r.range(0.8, 5)), 1), steep = normalWorld.y.smoothstep(r.range(0.6, 0.72), r.range(0.8, 0.92));
        let c = shade(shade(base, wide, 0.16), fine, close(0.13));
        if (r.chance(0.6)) c = wide.smoothstep(0.55, 0.9).mul(steep).mul(r.range(0.15, 0.35)).mix(c, accent()) as V3;
        if (r.chance(0.5)) c = p.folded(flat, r.range(20, 50)).mul(0.3).add(0.85).mul(c) as V3;
        c = shade(c, noise(vec3(at.x.mul(0.15), at.y.mul(r.range(0.5, 1.4)), at.z.mul(0.15))), 0.12);
        return { color: dressed(c, flat, r.range(5, 12)), roughness: rough(fine, 0.8, 1), ...(r.chance(0.5) ? { normal: bumpNormal(noise(flat.mul(r.range(0.6, 1.6)) as V2), close(r.range(0.05, 0.15))) } : {}), ground: true };
      }
      case 'cliff': case 'rock': {
        const a = p.tree(() => p.solid(at, r.range(2, 16)), depth), b = p.solid(at, r.range(0.5, 1.6)), top = normalWorld.y.smoothstep(r.range(0.4, 0.6), r.range(0.75, 0.9));
        let c = shade(shade(base, a, 0.24), b, close(0.1));
        if (r.chance(0.5)) c = a.smoothstep(0.6, 0.95).mul(r.range(0.2, 0.45)).mix(c, accent()) as V3;
        if (r.chance(0.4)) c = top.mul(r.range(0.1, 0.25)).add(1).mul(c) as V3;
        return { color: dressed(c, null, r.range(4, 9)), roughness: rough(b, r.range(0.6, 0.8), 1), ...(r.chance(0.35) ? { normal: bumpNormal(b, close(r.range(0.05, 0.2))) } : {}) };
      }
      case 'bark': {
        const a = p.tree(() => p.flat(vec2(wall.x.mul(r.range(2, 5)), wall.y), r.range(0.5, 1.6)), depth);
        return { color: dressed(shade(base, a, 0.35), wall, r.range(1.5, 3)), roughness: rough(a, 0.75, 1) };
      }
      case 'leaf': {
        const a = p.tree(() => (r.chance(0.5) ? p.solid(at, r.range(0.5, 2.5)) : p.flat(flat.add(at.y) as V2, r.range(0.6, 3))), depth), up = normalWorld.y.mul(0.5).add(0.5);
        let c = shade(base, a, 0.3).mul(up.mul(r.range(0.3, 0.55)).add(0.72)) as V3;
        c = (r.chance(0.5) ? seed : hash(vec2(seed, 7.3))).mul(r.range(0.15, 0.4)).mix(c, c.mul(accent().mul(1.6).add(0.4))) as V3;
        return { color: dressed(c, null, r.range(2, 5)), roughness: rough(a, 0.7, 0.95), move: windSway({ amount: r.range(0.08, 0.25), height: r.range(6, 14), flutter: r.range(0.1, 0.4) }), ...(this.#pal.name === 'glow' && r.chance(0.5) ? { emissive: a.smoothstep(0.7, 1).mul(lit * 0.6).mul(accent()) as V3 } : {}) };
      }
      case 'wall': {
        const w = r.range(2.2, 4.5), h = r.pick([3, 3.2, 3.6, 4.2]), q = vec2(wall.x.div(w), wall.y.div(h)), cell = q.floor() as V2, g = q.fract().sub(0.5) as V2, side = normalWorld.y.abs().lessThan(0.5).select(1, 0), wide = r.range(0.16, 0.36), tall = r.range(0.22, 0.38);
        const box = g.x.abs().step(wide).oneMinus().mul(g.y.abs().step(tall).oneMinus());
        let pane: F;
        switch (r.int(0, 5)) {
          case 0: pane = box; break;
          case 1: pane = g.length().smoothstep(wide, wide + 0.03).oneMinus(); break;                                              // round
          case 2: pane = box.max(vec2(g.x, g.y.sub(tall - 0.02)).length().smoothstep(wide - 0.02, wide).oneMinus()); break;       // arched
          case 3: pane = box.mul(g.x.abs().step(0.025)); break;                                                                   // two halves
          case 4: pane = box.mul(g.y.sub(0.05).abs().step(0.03)).mul(g.x.abs().step(0.02)); break;                                // cross bars
          default: pane = g.y.abs().step(tall).oneMinus().mul(hash(vec2(cell.y, 3.1)).step(0.25));                               // a band of glass
        }
        pane = pane.mul(side).mul(hash(cell).step(r.range(0, 0.25)));
        const a = p.tree(() => p.flat(wall, r.range(0.6, 6)), depth), dirt = wall.y.fract().mul(0.04);
        let c = dressed(shade(base, a, 0.14), wall, r.range(2.5, 5));
        if (r.chance(0.4)) c = q.y.fract().sub(0.5).abs().smoothstep(0.44, 0.47).mul(r.range(0.3, 0.7)).mix(c, accent()) as V3;
        const on = hash(cell.add(17.7) as V2), glass = on.mul(0.05).add(0.03).add(dirt);
        return { color: pane.mix(c, vec3(glass, glass.mul(1.25), glass.mul(1.5))) as V3, roughness: pane.mix(float(0.88), 0.15) as F, ...(lit > 0.1 ? { emissive: pane.mul(on.step(0.45)).mul(hash(cell.add(5.5) as V2).mul(0.7).add(0.5)).mul(lit * 2.2).mul(on.mix(vec3(1, 0.55, 0.2), vec3(1, 0.8, 0.5))) as V3 } : {}) };
      }
      case 'roof': {
        const s = r.range(0.35, 0.7), rows = wall.y.div(s), q = vec2(wall.x.div(s * r.range(0.8, 1.6)).add(rows.floor().mul(r.pick([0, 0.5, 0.33]))), rows), f = q.fract() as V2;
        const tile = r.pick([(): F => f.x.sub(0.5).abs().mul(2).oneMinus().mul(0.6).add(f.y.mul(0.4)), (): F => f.y, (): F => f.x.mul(3.14).sin(), (): F => f.sub(0.5).length().oneMinus()])();
        const a = p.tree(() => p.flat(wall, r.range(1.5, 8)), depth - 1);
        return { color: dressed(shade(shade(base, tile, 0.22), hash(q.floor() as V2).mul(0.6).add(a.mul(0.4)), 0.2), wall, r.range(3, 6)), roughness: rough(tile, 0.7, 0.95) };
      }
      case 'deck': {
        const a = p.tree(() => p.flat(wall, r.range(0.8, 5)), depth), s = r.range(0.3, 1.2), line = r.chance(0.5) ? wall.x.div(s) : wall.y.div(s), gap = line.fract().sub(0.5).abs().smoothstep(0.44, 0.49);
        return { color: dressed(shade(shade(base, a, 0.18), hash(vec2(line.floor(), r.range(1, 9))), 0.14).mul(gap.mul(-0.45).add(1)) as V3, wall, r.range(2, 5)), roughness: rough(a, 0.65, 0.95) };
      }
      case 'metal': {
        const a = p.tree(() => p.flat(wall, r.range(1, 6)), depth), rust = a.smoothstep(r.range(0.55, 0.7), 0.95);
        return { color: dressed(rust.mul(r.range(0.1, 0.5)).mix(shade(base, a, 0.16), accent()) as V3, wall, r.range(2, 5)), metalness: rust.oneMinus().mul(r.range(0.4, 0.9)), roughness: rough(a, 0.25, 0.7) };
      }
      case 'cloth': {
        const a = p.tree(() => p.flat(wall, r.range(0.8, 4)), depth), band = wall.x.div(r.range(0.6, 2)).fract().step(0.5);
        return { side: 'double', color: dressed(band.mul(r.range(0.2, 0.9)).mix(shade(base, a, 0.14), accent()) as V3, wall, r.range(2, 4)), roughness: 0.9, move: vec3(at.y.mul(1.3).add(time.mul(r.range(1.5, 3))).sin(), 0, at.x.add(time.mul(2.1)).cos()).mul(0.06) as V3, ...(lit > 0.5 ? { emissive: base.mul(lit * 0.35) as V3 } : {}) };
      }
      case 'crystal': {
        const a = p.tree(() => p.solid(at, r.range(0.8, 4)), depth), edge = fresnel(r.range(1.5, 3.5));
        return { color: shade(base, a, 0.3), roughness: rough(a, 0.05, 0.3), emissive: base.mul(edge.mul(0.9).add(a.mul(0.5))).mul(0.25 + lit * r.range(0.8, 1.6)).mul(time.mul(r.range(0.3, 0.9)).add(seed.mul(6.28)).sin().mul(0.15).add(0.85)) as V3 };
      }
      case 'glow': {
        const a = p.tree(() => p.flat(wall, r.range(0.5, 3)), depth);
        return { color: base, roughness: 0.6, emissive: shade(base, a, 0.2).mul(0.35 + lit * 3.2).mul(time.mul(r.range(0.5, 2.5)).add(seed.mul(r.range(5, 7))).sin().mul(0.08).add(0.92)) as V3 };
      }
      case 'water': {
        const count = r.int(2, 4), dir = r.range(0, 6.28), w = waves(Array.from({ length: count }, (_, i) => { const a = dir + r.range(-0.7, 0.7); return { height: 0.09 / (i + 1), length: r.range(5, 13) / (i + 1), direction: [Math.cos(a), Math.sin(a)] as const }; }));
        const a = p.tree(() => p.flat(flat.add(time.mul(r.range(0.2, 0.6))) as V2, r.range(3, 22)), 2), shore = pointColor.w.smoothstep(r.range(0.25, 0.4), r.range(0.65, 0.85)).oneMinus(), foam = shore.mul(at.x.mul(0.05).add(pointColor.w.mul(r.range(14, 26))).sub(time.mul(r.range(0.5, 1))).add(a.mul(3)).sin().smoothstep(0.5, 0.95));
        const facing = eyeDistance.smoothstep(60, 280).mul(0.85).mix(w.normal, vec3(0, 1, 0)).normalize() as V3;
        const see = viewDirection.dot(facing).saturate().oneMinus().pow(r.range(3, 5)), c = foam.mul(0.8).mix(shade(base, a, 0.12), '#eef6f4') as V3;
        const both = { color: see.mul(0.6).oneMinus().mul(c) as V3, emissive: skyColor(viewDirection.negate().reflect(facing)).mul(see.mul(0.75).add(0.03)).mul(skyVisibility) as V3 , normal: facing, roughness: 0.12 };
        return r.chance(0.6) ? { ...both, move: w.offset, alpha: 'blend' as const, opacity: pointColor.w.smoothstep(0, r.range(0.12, 0.3)).mul(r.range(0.9, 0.98)) } : { ...both, move: w.offset };
      }
      case 'grass': {
        const up = pointColor.w, a = p.tree(() => p.flat(flat, r.range(4, 30)), 2);
        return { side: 'double', color: shade(base, a, 0.18).mul(up.mul(0.6).add(0.55)) as V3, normal: vec3(0, 1, 0), roughness: 0.95, move: windSway({ amount: r.range(0.12, 0.3), height: 1, flutter: r.range(0.1, 0.4) }) };
      }
      case 'sky': {
        const d = normalWorld, up = d.y, m = this.#mood, sun = d.dot(sky.sunDirection), roof = d.xz.div(up.max(0.06).add(r.range(0.06, 0.2))) as V2, drift = roof.mul(r.range(0.7, 1.5)).add(time.mul(0.004)) as V2;
        const cover = p.tree(() => p.flat(drift, r.range(0.5, 1.3)), 2).mul(0.35).add(fbm(drift, { octaves: 5 }).mul(0.75)), cloud = cover.smoothstep(0.72 - m.clouds * 0.25, 1 - m.clouds * 0.12).mul(up.smoothstep(0.02, 0.22)).mul(0.8);
        let c = skyColor(d).add(sky.sunColor.mul(sun.max(0).pow(r.range(8, 24)).mul(r.range(0.02, 0.06)).add(sun.smoothstep(0.9994, 0.9998).mul(4)))) as V3;
        c = cloud.mix(c, sky.skyHorizon.mul(1.15).add(sky.sunColor.mul(0.06)).mul(cover.mul(0.35).add(0.75))) as V3;
        if (m.stars > 0) c = c.add(hash(d.mul(r.range(170, 240)).floor() as V3).smoothstep(0.9975, 1).mul(up.smoothstep(0, 0.3)).mul(m.stars)) as V3;
        if (m.name === 'aurora') c = c.add(vec3(0.05, 0.6, 0.4).mul(roof.x.add(noise(roof).mul(3)).sin().mul(0.5).add(0.5).pow(6)).mul(up.smoothstep(0.08, 0.4)).mul(0.6)) as V3;
        return { light: c };
      }
    }
  }
}
