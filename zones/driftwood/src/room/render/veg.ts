// The cel look's plants (docs/LOOK.md "Vegetation"; bible §6.3 to §6.5). Crowns are heaps of round
// lobes that shade as one mass, palms and ferns carry feathered fronds, bushes flower in clumps, grass
// stands in tufts with bright tips. Every normal here is chosen, not computed: a crown's lobes lean
// toward the crown's own outward direction and a blade's toward the sky, so one light step crosses
// a whole plant the way it crosses a painted one (§6.3 trap: flat normals shade a crown like stone).
// scatter.ts uses these in place of models/flora.ts under the look; `?look=old` never calls them.

import * as THREE from 'three';
import { rng } from '../world/noise.ts';
import { Builder, T, mixc } from './geo.ts';
import { leafUv } from './leafCards.ts';
import type { LeafCell } from './leafCards.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const _n = new THREE.Vector3(), _m = new THREE.Vector3();

/**
 * Triangles with their own colours and normals, in three parts, for two levels of detail in one geometry (§6.11):
 * what is drawn far off and in the sun's shadow pass only (a mass of a few faces), what is always drawn (the
 * trunk), and what is drawn near only (the fine mass and its leaves). build() lays them end to end and says where
 * the parts meet in `userData.lod`: far draws [0, lod[1]), near draws [lod[0], end). The geometry's own draw range
 * is the near one, so a plant drawn without the scatter's switch is whole.
 */
class Soup {
  private P: number[][] = [[], [], []]; private C: number[][] = [[], [], []]; private N: number[][] = [[], [], []];
  /** leaf cards (leafCards.ts): a corner's reach and its place in the atlas; -1 where there is no leaf cut */
  private F: number[][] = [[], [], []];
  private part = 1;
  /** what follows is the plant's fine detail, drawn near only */
  mark(): void { this.part = 2; }
  /** `f` adds the far mass: drawn far off and in the shadow pass, in place of the near detail */
  far(f: () => void): void { const was = this.part; this.part = 0; f(); this.part = was; }
  /** `f` adds near detail */
  near(f: () => void): void { const was = this.part; this.part = 2; f(); this.part = was; }
  v(p: THREE.Vector3, c: THREE.Color, n: THREE.Vector3, rx = 0, ry = 0, u = -1, v = 0): void {
    this.F[this.part].push(rx, ry, u, v);
    this.P[this.part].push(p.x, p.y, p.z); this.C[this.part].push(c.r, c.g, c.b); this.N[this.part].push(n.x, n.y, n.z);
  }
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ca: THREE.Color, cb: THREE.Color, cc: THREE.Color, na: THREE.Vector3, nb = na, nc = na): void {
    this.v(a, ca, na); this.v(b, cb, nb); this.v(c, cc, nc);
  }
  /** a spray of leaves at `p` that faces the lens: `size` across, turned by `rot`, lit as skin whose way out is `n` */
  card(p: THREE.Vector3, n: THREE.Vector3, size: number, rot: number, cell: LeafCell, c: THREE.Color): void {
    const co = Math.cos(rot) * size * 0.5, si = Math.sin(rot) * size * 0.5;
    for (const [x, y] of QUAD) { const [u, v] = leafUv(cell, x * 0.5 + 0.5, y * 0.5 + 0.5); this.v(p, c, n, x * co - y * si, x * si + y * co, u, v); }
  }
  /** a flat piece of the atlas: corners a, b along u at v = 0, then d, e along u at v = v1 (a palm frond's half) */
  quad(P: THREE.Vector3[], C: THREE.Color[], n: THREE.Vector3, cell: LeafCell, u0: number, u1: number, v1: number): void {
    const at: [number, number][] = [[u0, 0], [u1, 0], [u0, v1], [u1, v1]];
    for (const i of [0, 1, 3, 0, 3, 2]) { const [u, v] = leafUv(cell, at[i][0], at[i][1]); this.v(P[i], C[i], n, 0, 0, u, v); }
  }
  /** trunks, nuts and other hard parts come from the kit, with its creased normals */
  kit(b: Builder): this {
    const g = b.build();
    this.P[this.part].push(...(g.getAttribute('position').array as Float32Array));
    this.C[this.part].push(...(g.getAttribute('color').array as Float32Array));
    this.N[this.part].push(...(g.getAttribute('normal').array as Float32Array));
    for (let i = 0, k = g.getAttribute('position').count; i < k; i++) this.F[this.part].push(0, 0, -1, 0);
    g.dispose();
    return this;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const cat = (a: number[][], n = 3) => new THREE.Float32BufferAttribute(a[0].concat(a[1], a[2]), n);
    g.setAttribute('position', cat(this.P));
    g.setAttribute('color', cat(this.C));
    g.setAttribute('normal', cat(this.N));
    g.setAttribute('aLeaf', cat(this.F, 4));
    const f0 = this.P[0].length / 3, f1 = f0 + this.P[1].length / 3;
    if (f1 > 0 && (f0 > 0 || this.P[2].length > 0)) {
      g.userData.lod = [f0, f1];
      g.setDrawRange(f0, Infinity);
    }
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const QUAD = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const;

const BALL = [0, 1, 2].map((d) => new THREE.IcosahedronGeometry(1, d).toNonIndexed().getAttribute('position').array as Float32Array);

/** Three greens up a crown: shade at the skirt, body, sunlit top. */
type Greens = [number, number, number];
const ramp = (g: Greens, t: number): THREE.Color => (t < 0.5 ? mixc(g[0], g[1], t * 2) : mixc(g[1], g[2], t * 2 - 1));

/** One round lump of a crown or a bush, before it is drawn: where, how big, how flat. */
interface Lobe { c: THREE.Vector3; r: number; squash: number; detail: number; bend: number; tone: number; seed: number }

/** how far inside lobe `l` a point is: under 1 inside, 1 on its skin */
const inLobe = (p: THREE.Vector3, l: Lobe): number => Math.hypot((p.x - l.c.x) / l.r, (p.y - l.c.y) / (l.r * l.squash), (p.z - l.c.z) / l.r);

/**
 * The lobes of one mass, drawn together (§6.3, the lobed crown). Each lobe's normals lean `bend` of the way
 * from its own to the mass's outward direction (from `heart`), so the lobes scallop the light step without
 * breaking the mass. Colour runs up the mass between y0 and y1: shade at the skirt, sunlit on top. Where a lobe
 * dips into its neighbours it is painted darker, the crease between two heaps of leaves, and faces buried in
 * another lobe are left out. `under` is how dark the underside goes (0..1).
 */
function lobes(s: Soup, L: Lobe[], heart: THREE.Vector3, g: Greens, y0: number, y1: number, under = 0.3): void {
  const u = V(0, 0, 0);
  const P3 = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)], N3 = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)], C3 = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
  for (let li = 0; li < L.length; li++) {
    const l = L[li], P = BALL[l.detail];
    for (let i = 0; i < P.length; i += 9) {
      let buried = 0;
      for (let k = 0; k < 3; k++) {
        u.set(P[i + k * 3], P[i + k * 3 + 1], P[i + k * 3 + 2]);
        // a slow wobble, the same at a shared corner, so the lobe is a lump and not a ball
        const w = 1 + 0.11 * Math.sin(u.x * 3.1 + l.seed) * Math.sin(u.y * 2.7 + l.seed * 1.3) + 0.07 * Math.sin(u.z * 4.3 + l.seed * 0.7) * Math.sin(u.x * 3.7 - l.seed);
        const p = P3[k].set(l.c.x + u.x * l.r * w, l.c.y + u.y * l.r * w * l.squash, l.c.z + u.z * l.r * w);
        const n = N3[k].set(u.x, u.y / l.squash, u.z).normalize().lerp(_m.copy(p).sub(heart).normalize(), l.bend).normalize();
        let deep = 9;
        for (let lj = 0; lj < L.length; lj++) if (lj !== li) deep = Math.min(deep, inLobe(p, L[lj]));
        if (deep < 0.9) buried++;
        const t = THREE.MathUtils.clamp((p.y - y0) / (y1 - y0), 0, 1);
        const k2 = ramp(g, t * 0.72 + 0.28 * (n.y * 0.5 + 0.5)).multiplyScalar(l.tone);
        // the crease where two heaps of leaves meet, and the underside of the mass
        k2.multiplyScalar((1 - 0.34 * (1 - THREE.MathUtils.smoothstep(deep, 0.98, 1.3))) * (1 - under * (1 - THREE.MathUtils.smoothstep(n.y, -0.75, 0.15))));
        // never past 1: a colour over 1 glows (toon.ts)
        C3[k].setRGB(Math.min(k2.r, 0.98), Math.min(k2.g, 0.98), Math.min(k2.b, 0.98));
      }
      if (buried === 3) continue;
      for (let k = 0; k < 3; k++) s.v(P3[k], C3[k], N3[k]);
    }
  }
}

/**
 * A mass of leaves (V3): the lobes are its dark heart, drawn small and few-faced, and over them lie leaf cards
 * (leafCards.ts), which are what is seen. A card's colour is the mass's own at its place, a step brighter than the
 * heart, and its normal the mass's way out there: one bold round form, lit in two tones, whose edge and terminator
 * are leaves. `n` cards to a lobe of radius `R`, `size` a card's width against `R`. Far off and in the sun's shadow
 * pass there are half as many, larger.
 */
function foliage(s: Soup, r: () => number, L: Lobe[], heart: THREE.Vector3, R: number, g: Greens, y0: number, y1: number, cell: LeafCell, n: number, size: number, far: boolean): void {
  const core = L.filter((l) => l.r > R * 0.36).map((l) => ({ ...l, r: l.r * 0.84, detail: 0, tone: l.tone * 0.5 }));
  lobes(s, core, heart, g, y0, y1, 0.3);
  const u = V(0, 0, 0), nn = V(0, 0, 0);
  for (const l of L) {
    const count = Math.max(3, Math.round(n * (l.r / R) * (l.r / R) * (far ? 2.6 : 5.6)));
    for (let i = 0; i < count; i++) {
      const cy = 1 - ((i + 0.5) / count) * 1.6, sy = Math.sqrt(Math.max(0, 1 - cy * cy)), a = i * 2.39996 + l.seed;
      u.set(Math.cos(a) * sy, cy, Math.sin(a) * sy);
      const p = V(l.c.x + u.x * l.r * 0.86, l.c.y + u.y * l.r * l.squash * 0.86, l.c.z + u.z * l.r * 0.86);
      let deep = 9;
      for (const o of L) if (o !== l) deep = Math.min(deep, inLobe(p, o));
      if (deep < 0.8) continue;
      // (toward the mass's way out, so the light crosses it whole; the lobe's own way keeps its heaps apart)
      nn.set(u.x, u.y / l.squash, u.z).normalize().lerp(_m.copy(p).sub(heart).normalize(), l.bend).normalize();
      const k = THREE.MathUtils.clamp((p.y - y0) / (y1 - y0), 0, 1);
      const c = ramp(g, THREE.MathUtils.clamp(k * 0.66 + 0.36 * (nn.y * 0.5 + 0.5), 0, 1)).multiplyScalar(l.tone * 1.16 * (0.93 + 0.14 * r()) * (1 - 0.3 * (1 - THREE.MathUtils.smoothstep(deep, 0.85, 1.3))) * (1 - 0.28 * (1 - THREE.MathUtils.smoothstep(nn.y, -0.8, 0.1))));
      c.setRGB(Math.min(c.r, 0.99), Math.min(c.g, 0.99), Math.min(c.b, 0.99));
      s.card(p, nn, R * size * (0.8 + 0.4 * r()) * (far ? 1.5 : 1), r() * 6.28, cell, c);
    }
  }
}

/** Leaves that stand out of a mass of lobes and break its edge: `n` small two-sided leaves on the open skin. */
function sprigs(s: Soup, r: () => number, L: Lobe[], n: number, size: number, c0: THREE.Color, c1: THREE.Color, lift = 0.25): void {
  for (let i = 0, tries = 0; i < n && tries < n * 4; tries++) {
    const l = L[Math.floor(r() * L.length) % L.length];
    const a = r() * 6.28, e = lift + r() * 1.1 - 0.35;
    const out = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const root = V(l.c.x + out.x * l.r * 0.9, l.c.y + out.y * l.r * l.squash * 0.9, l.c.z + out.z * l.r * 0.9);
    let open = true;
    for (const o of L) if (o !== l && inLobe(root, o) < 1.0) { open = false; break; }
    if (!open) continue;
    i++;
    const len = size * (0.75 + r() * 0.6);
    const side = V(-out.z, 0, out.x);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize().multiplyScalar(len * 0.3);
    const mid = root.clone().addScaledVector(out, len * 0.5).add(V(0, len * 0.1, 0));
    const tip = root.clone().addScaledVector(out, len).add(V(0, len * 0.05, 0));
    const nn = out.clone().addScaledVector(UP, 0.7).normalize();
    s.tri(root, mid.clone().add(side), tip, c0, c0, c1, nn);
    s.tri(root, tip, mid.clone().sub(side), c0, c1, c0, nn);
  }
}

/**
 * The leaves of a mass of lobes: pointed leaves laid over its open skin like scales, each dark at its root and
 * bright at its tip, so the mass is foliage and not a ball, and its edge is leaf tips. A leaf takes the normal
 * of the skin under it, tipped a little its own way: the mass still takes the light as one thing, and the step
 * across it breaks along leaves. `per` leaves to a lobe of radius 1 (more on a bigger one), `size` a leaf's
 * length against its lobe's radius.
 */
function shell(s: Soup, r: () => number, L: Lobe[], heart: THREE.Vector3, per: number, size: number, g: Greens, y0: number, y1: number, tipC: THREE.Color): void {
  const u = V(0, 0, 0), n = V(0, 0, 0), t = V(0, 0, 0), side = V(0, 0, 0);
  for (const l of L) {
    const count = Math.round(per * Math.max(0.6, l.r) * (l.detail === 0 ? 0.6 : 1));
    for (let i = 0; i < count; i++) {
      // a spiral over the lobe, from its crown down to a little under its waist
      const cy = 1 - ((i + 0.5) / count) * 1.45, sy = Math.sqrt(Math.max(0, 1 - cy * cy)), a = i * 2.39996 + l.seed;
      u.set(Math.cos(a) * sy, cy, Math.sin(a) * sy);
      const root = V(l.c.x + u.x * l.r * 0.97, l.c.y + u.y * l.r * l.squash * 0.97, l.c.z + u.z * l.r * 0.97);
      let deep = 9;
      for (const o of L) if (o !== l) deep = Math.min(deep, inLobe(root, o));
      if (deep < 1.02) continue;
      n.set(u.x, u.y / l.squash, u.z).normalize().lerp(_m.copy(root).sub(heart).normalize(), l.bend).normalize();
      // none under the mass: seen from below a leaf there is a pale flake on the crown's dark underside
      if (n.y < -0.3) continue;
      // the leaf lies along the skin, hanging a little, turned its own way
      t.set(r() - 0.5, r() - 0.75, r() - 0.5);
      t.addScaledVector(n, -t.dot(n)).normalize().addScaledVector(n, 0.05 + r() * 0.18).normalize();
      side.crossVectors(n, t).normalize();
      const len = l.r * size * (0.75 + r() * 0.6), w = len * (0.36 + r() * 0.12);
      const mid = root.clone().addScaledVector(t, len * 0.45), tip = root.clone().addScaledVector(t, len);
      const k = THREE.MathUtils.clamp((root.y - y0) / (y1 - y0), 0, 1);
      // the mass's own colour here, with its dark creases and underside (lobes above): a leaf is a tone off what it lies on
      const base = ramp(g, k * 0.72 + 0.28 * (n.y * 0.5 + 0.5)).multiplyScalar(l.tone * (1 - 0.34 * (1 - THREE.MathUtils.smoothstep(deep, 0.98, 1.3))) * (1 - 0.32 * (1 - THREE.MathUtils.smoothstep(n.y, -0.75, 0.15))));
      // a leaf is a scale of the mass, a tone off it: a dark root and a pale tip made each one a flake of paper
      const c0 = base.clone().multiplyScalar(0.9), c1 = base.clone().lerp(tipC, (0.08 + 0.16 * k) * THREE.MathUtils.smoothstep(n.y, -0.1, 0.5)).multiplyScalar(1.03);
      c1.setRGB(Math.min(c1.r, 0.98), Math.min(c1.g, 0.98), Math.min(c1.b, 0.98));
      const nn = n.clone().addScaledVector(t, 0.1).normalize();
      s.tri(root, mid.clone().addScaledVector(side, w), tip, c0, base, c1, nn);
      s.tri(root, tip, mid.clone().addScaledVector(side, -w), c0, c1, base, nn);
    }
  }
}

/** A crown (§6.3, the lobed crown): big lobes round a heart, small lit ones heaped over the top, leaves at its edge. */
function crown(s: Soup, r: () => number, heart: THREE.Vector3, R: number, big: number, small: number, squash: number, g: Greens, seed: number, drift = 0, fineHeart = false, flat = 0, cell: LeafCell = 'broad'): void {
  // `flat` (0 to 1) lays the heaps out level round the heart and keeps the small ones off its top: a broad crown with
  // a level top, the island broadleaf of the paintings
  // the small lobes are twenty faces each: their leaves cover them near, and far off they are a few pixels
  const y0 = heart.y - R * 0.8, y1 = heart.y + R * 1.0;
  const L: Lobe[] = [];
  for (let i = 0; i < big; i++) {
    const a = (i / Math.max(1, big - 1)) * Math.PI * 2 + r() * 0.9;
    // heaps that stand apart round a smaller heart: the crown's edge is notched between them, not one ball
    const d = i === 0 ? 0 : R * (0.6 + r() * 0.3) * (1 + flat * 0.18);
    const rad = R * (i === 0 ? 0.62 : 0.4 + r() * 0.16);
    const c = V(heart.x + Math.cos(a) * d + drift * i, heart.y + (i === 0 ? R * 0.2 * (1 - flat * 0.6) : (r() - 0.6) * R * 0.5 * (1 - flat * 0.65)), heart.z + Math.sin(a) * d);
    L.push({ c, r: rad, squash, detail: i === 0 && fineHeart ? 2 : 1, bend: 0.4, tone: 1, seed: seed + i * 3.7 });
  }
  for (let i = 0; i < small; i++) {
    const a = (i / small) * Math.PI * 2 + r() * 1.2, e = (0.35 + r() * 0.9) * (1 - flat * 0.55);
    const d = R * (0.7 + r() * 0.28);
    const c = V(heart.x + Math.cos(a) * Math.cos(e) * d + drift * (big - 1) * r(), heart.y + Math.sin(e) * d * squash, heart.z + Math.sin(a) * Math.cos(e) * d);
    L.push({ c, r: R * (0.26 + r() * 0.14), squash: squash + 0.1, detail: 0, bend: 0.28, tone: 1.05, seed: seed + 40 + i * 2.3 });
  }
  s.far(() => foliage(s, r, L, heart, R, g, y0, y1, cell, 12, 0.8, true));
  s.mark();
  foliage(s, r, L, heart, R, g, y0, y1, cell, 12, 0.8, false);
}

/**
 * A feathered frond: a rib that rises and droops, and on each side of it a strip of drawn leaflets (leafCards.ts,
 * the `frond` cell) that hangs from the rib. `N` joints along. Normals lean to the sky and away from `heart`, so a
 * crown of fronds is lit on top and on its sunward side, one normal a side: half a frond takes the light as one
 * piece, not leaflet by leaflet. `u1` is how much of the drawn half the strip shows.
 */
function frond(s: Soup, base: THREE.Vector3, d: THREE.Vector3, L: number, rise: number, droop: number, w: number, N: number, c0: number, c1: number, heart: THREE.Vector3, r: () => number, hang = 0.4): void {
  const side = V(-d.z, 0, d.x);
  const at = (t: number) => base.clone().addScaledVector(d, L * t * (1 - 0.14 * t)).add(V(0, L * (rise * t - droop * t * t), 0));
  const nAt = (p: THREE.Vector3, lean: THREE.Vector3) => {
    _n.copy(p).sub(heart); _n.y = 0;
    if (_n.lengthSq() > 1e-6) _n.normalize();
    return _n.multiplyScalar(0.5).addScaledVector(UP, 0.8).addScaledVector(lean, 0.35).clone().normalize();
  };
  const tw = (r() - 0.5) * 0.4; // each frond twists a little on its rib
  const wide = (t: number) => w * (0.34 + 0.66 * Math.sin(Math.PI * Math.pow(Math.min(1, t * 0.96 + 0.04), 0.62)));
  for (const sg of [1, -1]) {
    const lean = side.clone().multiplyScalar(sg * 0.45), nn = nAt(at(0.5), lean);
    const edge = (t: number, p: THREE.Vector3) => p.clone().addScaledVector(side, sg * wide(t)).addScaledVector(d, wide(t) * 0.3).add(V(0, -wide(t) * (hang + 0.25 * t) + sg * tw * wide(t), 0));
    for (let k = 0; k < N; k++) {
      const t0 = k / N, t1 = (k + 1) / N, a = at(t0), b = at(t1);
      const i0 = mixc(c0, c1, 0.12 + t0 * 0.62).multiplyScalar(1.18), i1 = mixc(c0, c1, 0.12 + t1 * 0.62).multiplyScalar(1.18), o0 = mixc(c0, c1, 0.4 + t0 * 0.6).multiplyScalar(1.18), o1 = mixc(c0, c1, 0.4 + t1 * 0.6).multiplyScalar(1.18);
      for (const c of [i0, i1, o0, o1]) c.setRGB(Math.min(c.r, 0.99), Math.min(c.g, 0.99), Math.min(c.b, 0.99));
      s.quad([a, b, edge(t0, a), edge(t1, b)], [i0, i1, o0, o1], nn, 'frond', t0, t1, 0.97);
    }
  }
}

/**
 * A broad leaf: a blade on a rib that rises and arches over, widest a third of the way along and drawn to a
 * point. Its two halves fold down from the rib and each takes its own normal, so one half catches the sun and
 * the other is in shade: the two-tone leaf of a painted plant. `rib` is the pale midrib, `edge` the blade.
 */
function blade(s: Soup, base: THREE.Vector3, d: THREE.Vector3, L: number, W: number, rise: number, droop: number, rib: THREE.Color, edge: THREE.Color, tipC: THREE.Color, heart: THREE.Vector3, fold = 0.35, N = 4): void {
  const side = V(-d.z, 0, d.x);
  const at = (t: number) => base.clone().addScaledVector(d, L * t * (1 - 0.16 * t)).add(V(0, L * (rise * t - droop * t * t), 0));
  const out = V(base.x - heart.x, 0, base.z - heart.z);
  if (out.lengthSq() < 1e-6) out.copy(d);
  out.normalize();
  const nL = UP.clone().multiplyScalar(0.85).addScaledVector(out, 0.35).addScaledVector(side, 0.6).normalize();
  const nR = UP.clone().multiplyScalar(0.85).addScaledVector(out, 0.35).addScaledVector(side, -0.6).normalize();
  const wAt = (t: number) => W * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(t, 0.999), 0.62)), 0.8) * (t < 0.14 ? 0.3 + 5 * t : 1);
  let p0 = at(0), w0 = W * 0.12;
  for (let k = 1; k <= N; k++) {
    const t0 = (k - 1) / N, t1 = k / N;
    const p1 = at(t1), w1 = k === N ? 0 : wAt(t1);
    const c0 = t0 < 0.01 ? rib : mixc(rib, tipC, t0 * 0.7), c1 = mixc(rib, tipC, t1 * 0.7);
    const e0 = mixc(edge, tipC, t0 * t0), e1 = mixc(edge, tipC, t1 * t1);
    for (const sg of [1, -1]) {
      const a0 = p0.clone().addScaledVector(side, sg * w0).add(V(0, -fold * w0, 0)), a1 = p1.clone().addScaledVector(side, sg * w1).add(V(0, -fold * w1, 0));
      const nn = sg > 0 ? nL : nR;
      if (sg > 0) { s.tri(p0, a0, p1, c0, e0, c1, nn); if (w1 > 0) s.tri(a0, a1, p1, e0, e1, c1, nn); }
      else { s.tri(p0, p1, a0, c0, c1, e0, nn); if (w1 > 0) s.tri(a0, p1, a1, e0, c1, e1, nn); }
    }
    p0 = p1; w0 = w1;
  }
}

/** Coconut palm: a ringed trunk, a full head of long fronds in three tiers (hanging, arching, spears), nuts under the bud. */
export function palm(seed: number, height = 7, lean = 0.9): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const dirA = r() * Math.PI * 2;
  const lx = Math.cos(dirA) * lean, lz = Math.sin(dirA) * lean;
  const pts: THREE.Vector3[] = [];
  const N = 12;
  for (let i = 0; i <= N; i++) { const t = i / N; pts.push(V(lx * height * 0.32 * t * t, height * t, lz * height * 0.32 * t * t)); }
  // the trunk's rings: old leaf scars, a dark band at every other ring of the tube
  b.tube(pts, 0.34, 0.2, 6, (p) => mixc(0xa67c52, 0xdcbc8a, p.y / height).multiplyScalar(Math.round((p.y / height) * N) % 2 ? 0.6 : 1.06), { jitter: 0.03 });
  b.cone(0.5, 0.75, 6, 0x7d5f43, T(0, 0, 0));
  const top = pts[N];
  b.ico(0.34, 0, 0x7a9a40, T(top.x, top.y + 0.02, top.z));
  for (let i = 0; i < 4; i++) { const a = r() * 6.28; b.ico(0.19, 0, 0x6b4a2f, T(top.x + Math.cos(a) * 0.3, top.y - 0.26, top.z + Math.sin(a) * 0.3)); }
  const s = new Soup().kit(b);
  const heart = top.clone().add(V(0, -0.9, 0));
  // three tiers: a few old fronds hang below the bud, the full ones arch out and dip at the tip, young spears stand
  // up: a star of feathers seen from any side, with sky between them, not a mop
  // count, length, rise, droop, joints, dark, light
  const tiers: [number, number, number, number, number, number, number][] = [
    [3, 0.42, 0.3, 0.85, 4, 0x1f7e44, 0x86c852],
    [8, 0.5, 0.72, 0.88, 6, 0x279046, 0xa8e05a],
    [4, 0.36, 1.15, 0.9, 4, 0x3cae4c, 0xcaf066],
  ];
  tiers.forEach(([n, len, rise, droop, pairs, c0, c1], ti) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.5 + ti * 0.4;
      const d = V(Math.cos(a), 0, Math.sin(a));
      const L = height * (len + r() * 0.08);
      const up = rise + r() * 0.2, down = droop + r() * 0.22, at = top.clone().add(V(0, 0.12, 0));
      // far off and in the shadow pass a frond has three joints (§6.11)
      s.far(() => frond(s, at, d, L, up, down, L * 0.27, 3, c0, c1, heart, () => 0.5));
      s.near(() => frond(s, at, d, L, up, down, L * 0.27, pairs, c0, c1, heart, r));
    }
  });
  return s.build();
}

/** Round-canopy tree. kind 0 = island broadleaf, 1 = jungle giant, 2 = wind-bent cypress; `young` is a slight one of few lobes, for filling a canopy. */
export function tree(seed: number, kind = 0, young = false): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(seed);
  const h = kind === 1 ? 9 : kind === 2 ? 5.5 : 4.6;
  const bend = kind === 2 ? 1.6 : 0.4;
  const R = kind === 1 ? 3.1 : kind === 2 ? 1.6 : 2.3;
  const bark = (p: THREE.Vector3) => mixc(0x6b4a35, 0x9a7650, p.y / h);
  b.tube([V(0, 0, 0), V(bend * 0.15, h * 0.35, 0.1), V(bend * 0.5, h * 0.68, -0.1), V(bend, h, 0)], kind === 1 ? 0.55 : 0.32, 0.16, 6, bark, { jitter: 0.04 });
  b.cone(kind === 1 ? 0.95 : 0.55, 0.9, 6, 0x5e4130);
  // two boughs fork into the crown, so the lobes sit on wood
  for (let i = 0; i < 2; i++) {
    const a = r() * 6.28, f = 0.55 + i * 0.12;
    const from = V(bend * f * f, h * f, 0);
    b.tube([from, from.clone().add(V(Math.cos(a) * R * 0.3, h * 0.2, Math.sin(a) * R * 0.3)), V(bend + Math.cos(a) * R * 0.55, h + R * 0.1, Math.sin(a) * R * 0.55)], 0.14, 0.06, 5, bark, { jitter: 0.04 });
  }
  const s = new Soup().kit(b);
  // deep green under the crown, yellow-green where the sun lands on its heaps
  const g: Greens = kind === 1 ? [0x146a48, 0x2a9c52, 0x86d45a] : kind === 2 ? [0x1f6248, 0x38905a, 0x86cc66] : [0x1f7a40, 0x4cb24a, 0xbce45e];
  crown(s, r, V(bend, h + R * 0.2, 0), R, young ? 4 : kind === 1 ? 7 : kind === 2 ? 4 : 6, young ? 4 : kind === 1 ? 9 : kind === 2 ? 5 : 7, kind === 2 ? 0.6 : kind === 0 ? 0.68 : 0.72, g, seed, kind === 2 ? 0.6 : 0, false, kind === 0 ? 0.5 : 0, kind === 1 ? 'jungle' : kind === 2 ? 'small' : 'broad');
  return s.build();
}

/** A five-petalled bloom lying on a surface whose outward direction is `out`. */
function bloom(s: Soup, p: THREE.Vector3, out: THREE.Vector3, rad: number, petal: THREE.Color, eye: THREE.Color, spin: number): void {
  const t1 = Math.abs(out.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
  t1.cross(out).normalize();
  const t2 = out.clone().cross(t1);
  const n = out.clone().addScaledVector(UP, 0.7).normalize();
  const at = (a: number, k: number, lift: number) => p.clone().addScaledVector(t1, Math.cos(a) * rad * k).addScaledVector(t2, Math.sin(a) * rad * k).addScaledVector(out, lift);
  const deep = petal.clone().multiplyScalar(0.8);
  for (let i = 0; i < 5; i++) {
    const a = spin + (i / 5) * Math.PI * 2;
    s.tri(at(0, 0, 0.02), at(a - 0.5, 1, 0.05), at(a + 0.5, 1, 0.05), deep, petal, petal, n);
  }
  for (let i = 0; i < 3; i++) {
    const a = spin + (i / 3) * Math.PI * 2;
    s.tri(at(0, 0, 0.07), at(a, 0.3, 0.06), at(a + 2.094, 0.3, 0.06), eye, eye, eye, n);
  }
}

const PETALS: [number, number][] = [[0xf43c50, 0xffd23a], [0xf8f2ec, 0xffc83a], [0xf880b8, 0xfff0a0], [0xf6ba36, 0xf8742a]];

/**
 * A bush: a mound of lobes with leaves standing out of it. `flowers` picks a petal colour (0..3) or none (-1);
 * `big` is the head-high bush of a thicket (more, smaller lobes heaped on a wide skirt).
 */
export function bush(seed: number, flowers = -1, big = false): THREE.BufferGeometry {
  const r = rng(seed);
  const s = new Soup();
  const g: Greens = big ? [0x166a3a, 0x339a42, 0x8cd052] : [0x1a743c, 0x3ca446, 0x94d656];
  const heart = V(0, 0.2, 0);
  const L: Lobe[] = [];
  const n = big ? 7 : 4 + (seed % 2);
  for (let i = 0; i < n; i++) {
    const top = big && i >= 5;
    const a = (i / (big ? 5 : n)) * 6.28 + r() * 0.8, d = i === 0 ? 0 : top ? 0.18 + r() * 0.12 : 0.36 + r() * 0.2, rad = i === 0 ? 0.6 : top ? 0.34 + r() * 0.08 : 0.4 + r() * 0.16;
    const c = V(Math.cos(a) * d, top ? 0.74 + r() * 0.1 : rad * 0.6 + (i === 0 ? 0.12 : 0), Math.sin(a) * d);
    L.push({ c, r: rad, squash: 0.78, detail: 1, bend: 0.4, tone: top ? 1.05 : 1, seed: seed + i * 5.1 });
  }
  const cell: LeafCell = big ? 'broad' : 'small';
  s.far(() => foliage(s, r, L, heart, 1, g, 0, big ? 1.15 : 1.0, cell, 9, 0.7, true));
  if (flowers >= 0) {
    const [pc, ec] = PETALS[flowers % PETALS.length];
    // blooms in threes and fours, the way a bush flowers on its sunny shoulders
    for (let k = 0; k < (big ? 6 : 4); k++) {
      const l = L[(k + (big ? 2 : 0)) % n];
      const a0 = r() * 6.28, e0 = 0.45 + r() * 0.7;
      const m = 2 + Math.floor(r() * 2.5);
      for (let j = 0; j < m; j++) {
        const a = a0 + (r() - 0.5) * 0.9, e = e0 + (r() - 0.5) * 0.5;
        const out = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
        const p = l.c.clone().add(V(out.x * l.r * 1.05, out.y * l.r * 0.84, out.z * l.r * 1.05));
        bloom(s, p, out, 0.11 + r() * 0.05, new THREE.Color(pc).multiplyScalar(0.94 + r() * 0.06), new THREE.Color(ec), r() * 6.28);
      }
    }
  }
  s.mark();
  foliage(s, r, L, heart, 1, g, 0, big ? 1.15 : 1.0, cell, 9, 0.7, false);
  return s.build();
}

/** A fern: a rosette of feathered fronds from the ground. */
export function fern(seed: number, big = false): THREE.BufferGeometry {
  const r = rng(seed);
  const s = new Soup();
  const n = big ? 9 : 8;
  const heart = V(0, -0.3, 0);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28 + r() * 0.4, L = (big ? 1.7 : 0.9) * (0.8 + r() * 0.4);
    const up = i % 3 === 2; // every third frond stands, the rest arch out: a mound, not a star
    frond(s, V(0, 0.04, 0), V(Math.cos(a), 0, Math.sin(a)), L * (up ? 0.8 : 1), up ? 1.3 + r() * 0.2 : 0.8 + r() * 0.3, up ? 0.7 : 0.8 + r() * 0.25, L * 0.27, big ? 5 : 4, big ? 0x1b8048 : 0x278e44, big ? 0x86d85e : 0xaee462, heart, r);
  }
  return s.build();
}

/**
 * Spear grass (and the yucca and young pandanus of a beach's edge): a rosette of long stiff narrow blades, the
 * inner ones standing, the outer ones arching out and over, each folded on its rib so one half is lit and one in
 * shade. About 1 m tall and 1.5 m across at scale 1.
 */
export function spear(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const s = new Soup();
  const heart = V(0, -0.2, 0);
  const rib = new THREE.Color(0x9ede5a), edge = new THREE.Color(0x2c9648), tipC = new THREE.Color(0xdcf272);
  const n = 15 + (seed % 3);
  for (let i = 0; i < n; i++) {
    const ring = i / n; // 0 the middle, 1 the rim
    const a = i * 2.39996 + r() * 0.5;
    const d = V(Math.cos(a), 0, Math.sin(a));
    const L = (1.25 - 0.35 * ring) * (0.8 + r() * 0.4);
    const sh = 0.8 + r() * 0.24;
    blade(s, V(d.x * 0.04, 0.02, d.z * 0.04), d, L, L * (0.06 + r() * 0.025), 2.3 - 1.7 * ring + r() * 0.3, 0.25 + 0.75 * ring + r() * 0.2,
      rib.clone().multiplyScalar(sh), edge.clone().multiplyScalar(sh), tipC.clone().multiplyScalar(sh), heart, 0.5, 3);
  }
  return s.build();
}

/**
 * Grass that grows at a cliff's lip, facing +z (out over the drop): long blades that rise a little, arch out and
 * hang over the face, with a few short ones standing behind them. Near white: it is tinted by the turf it hangs from.
 */
export function lipGrass(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const s = new Soup();
  const heart = V(0, -0.4, -0.5);
  const rib = new THREE.Color(0.9, 0.9, 0.9), edge = new THREE.Color(0.72, 0.72, 0.72), tipC = new THREE.Color(1.12, 1.12, 1.0);
  for (let i = 0; i < 9; i++) {
    const a = ((i + r() * 0.8) / 9 - 0.5) * 2.3;
    const d = V(Math.sin(a), 0, Math.cos(a));
    const L = 0.75 + r() * 0.45, sh = 0.86 + r() * 0.2;
    blade(s, V(d.x * 0.08, 0, -0.06 + r() * 0.1), d, L, L * (0.06 + r() * 0.03), 0.5 + r() * 0.4, 1.25 + r() * 0.45,
      rib.clone().multiplyScalar(sh), edge.clone().multiplyScalar(sh), tipC.clone().multiplyScalar(sh), heart, 0.45, 2);
  }
  for (let i = 0; i < 4; i++) {
    const a = r() * 6.283, d = V(Math.sin(a), 0, Math.cos(a)), L = 0.4 + r() * 0.25, sh = 0.9 + r() * 0.16;
    blade(s, V(d.x * 0.05, 0, -0.12 + d.z * 0.05), d, L, L * 0.08, 1.5 + r() * 0.4, 0.6 + r() * 0.3,
      rib.clone().multiplyScalar(sh), edge.clone().multiplyScalar(sh), tipC.clone().multiplyScalar(sh), heart, 0.45, 2);
  }
  return s.build();
}

/** the greens of a broad-leaved plant: [rib, blade, tip] */
const LEAFY: [number, number, number][] = [[0x8ed860, 0x2e9a46, 0x5cc050], [0x74c85a, 0x1c8050, 0x3ea85a], [0xa4dc5c, 0x449e3c, 0x7cc44c]];

/**
 * A broad-leaved plant of the understorey (taro, young banana, ginger): a rosette of big arching blades from
 * one root, the inner ones standing, the outer ones lying out. `spike` adds red flower spikes among the leaves.
 * About 1.1 m tall and 1.8 m across at scale 1.
 */
export function leafy(seed: number, kind = 0, spike = false): THREE.BufferGeometry {
  const r = rng(seed);
  const s = new Soup();
  const [ribH, edgeH, tipH] = LEAFY[kind % LEAFY.length];
  const rib = new THREE.Color(ribH), edge = new THREE.Color(edgeH), tipC = new THREE.Color(tipH);
  const heart = V(0, -0.5, 0);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const inner = i >= 5;
    const a = (i / (inner ? 3 : 5)) * 6.28 + r() * 0.5 + (inner ? 0.6 : 0);
    const d = V(Math.cos(a), 0, Math.sin(a));
    const L = (inner ? 0.95 : 1.05) * (0.8 + r() * 0.4);
    const sh = 0.82 + r() * 0.22;
    blade(s, V(d.x * 0.05, 0.02, d.z * 0.05), d, L, L * (0.27 + r() * 0.07), inner ? 1.25 + r() * 0.2 : 0.62 + r() * 0.3, inner ? 0.55 : 0.6 + r() * 0.3, rib.clone().multiplyScalar(sh), edge.clone().multiplyScalar(sh), tipC.clone().multiplyScalar(sh), heart, 0.3 + r() * 0.2);
  }
  if (spike) {
    // ginger: a stalk with red bracts stacked up it, each a pair of small pointed leaves
    const red = new THREE.Color(0xe83838), orange = new THREE.Color(0xf8843a), stem = new THREE.Color(0x4a9a40);
    for (let k = 0; k < 2; k++) {
      const a = r() * 6.28, x = Math.cos(a) * 0.14, z = Math.sin(a) * 0.14, h = 1.0 + r() * 0.3;
      const foot = V(x, 0, z), head = V(x + Math.cos(a) * 0.16, h, z + Math.sin(a) * 0.16), sd = V(-Math.sin(a) * 0.02, 0, Math.cos(a) * 0.02);
      s.tri(foot.clone().add(sd), foot.clone().sub(sd), head, stem, stem, stem, UP);
      for (let j = 0; j < 5; j++) {
        const t = 0.55 + j * 0.1, p = foot.clone().lerp(head, t), w = 0.09 * (1.15 - j * 0.14), sp = j * 1.9 + k;
        const o = V(Math.cos(sp), 0, Math.sin(sp)), q = V(-o.z, 0, o.x);
        const nn = o.clone().addScaledVector(UP, 0.8).normalize(), nb = V(-nn.x, nn.y, -nn.z);
        s.tri(p.clone().addScaledVector(q, w), p.clone().addScaledVector(q, -w), p.clone().addScaledVector(o, w * 1.6).add(V(0, w * 1.5, 0)), red, red, orange, nn);
        s.tri(p.clone().addScaledVector(q, -w), p.clone().addScaledVector(q, w), p.clone().addScaledVector(o, -w * 1.6).add(V(0, w * 1.5, 0)), red, red, orange, nb);
      }
    }
  }
  return s.build();
}

/** the two petal colours of a flower bed, and its eye */
const BEDS: [number, number, number][] = [[0xf8f4ee, 0xf8ec8a, 0xf6b830], [0xf23c4c, 0xf8789a, 0xffd640], [0xf886bc, 0xf8f0f0, 0xf8c63a], [0xf6c238, 0xf88a34, 0xb85a26]];

/**
 * A bed of flowers: a low cushion of leaf with open blooms standing over it on short stems, two colours to a
 * bed. The blooms are a hand across, so a drift of beds reads as flowers from across a clearing.
 */
export function flowerBed(seed: number, palette = 0): THREE.BufferGeometry {
  const r = rng(seed);
  const s = new Soup();
  const g: Greens = [0x23803e, 0x48aa46, 0x8ed458];
  const heart = V(0, -0.1, 0);
  const L: Lobe[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 6.28 + r(), d = i === 0 ? 0 : 0.3 + r() * 0.1;
    L.push({ c: V(Math.cos(a) * d, 0.06, Math.sin(a) * d), r: i === 0 ? 0.42 : 0.3, squash: 0.5, detail: 0, bend: 0.5, tone: 1, seed: seed + i * 2.9 });
  }
  lobes(s, L, heart, g, -0.1, 0.3, 0.2);
  sprigs(s, r, L, 9, 0.24, mixc(g[1], g[2], 0.4), new THREE.Color(0xc8ec74), 0.6);
  const [c0, c1, eyeH] = BEDS[palette % BEDS.length];
  const stem = new THREE.Color(0x58a844), eye = new THREE.Color(eyeH);
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r() * 0.6, d = 0.1 + 0.58 * Math.sqrt((i + 0.5) / n);
    const x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.26 + r() * 0.2 - d * 0.12;
    const foot = V(x, 0.05, z), head = V(x + (r() - 0.5) * 0.08, h, z + (r() - 0.5) * 0.08);
    const sd = V(Math.cos(a) * 0.012, 0, Math.sin(a) * 0.012);
    s.tri(foot.clone().add(sd), foot.clone().sub(sd), head, stem, stem, stem, UP);
    const out = V(Math.cos(a) * 0.35 + (r() - 0.5) * 0.3, 1, Math.sin(a) * 0.35 + (r() - 0.5) * 0.3).normalize();
    bloom(s, head, out, 0.1 + r() * 0.045, new THREE.Color(i % 3 === 0 ? c1 : c0).multiplyScalar(0.94 + r() * 0.06), eye, r() * 6.28);
  }
  return s.build();
}

/**
 * A clump of grass: soft blades that rise from one root and bend over, the middle ones standing and the outer
 * ones lying out, so the clump is a low dome and not a fan of points. Each blade is three joints with a blunt
 * tip, dark at the foot and bright at the tip (white-ish: scatter tints it to the turf it stands on). Normals
 * lean to the sky and a little outward, so a clump takes the light as one rounded thing and no blade is a
 * shard (§6.1 trap). `spread` is the dome's width against its height.
 */
export function grassTuft(seed: number, blades = 12, tall = 0.3, spread = 0.35, wide = 1): THREE.BufferGeometry {
  const r = rng(seed);
  const s = new Soup();
  const foot = new THREE.Color(0.5, 0.62, 0.52), body = new THREE.Color(0.9, 0.94, 0.78), tipC = new THREE.Color(1.16, 1.15, 0.8);
  for (let i = 0; i < blades; i++) {
    const ring = (i + 0.5) / blades; // 0 the middle of the clump, 1 its rim
    const a = i * 2.39996 + r() * 0.7, d = spread * 0.55 * Math.sqrt(ring) * (0.6 + r() * 0.5);
    const h = tall * (1.0 - 0.45 * ring) * (0.75 + r() * 0.4), w = (0.045 + r() * 0.03) * (0.8 + tall) * wide, lean = spread * (0.25 + 1.0 * ring) * (0.7 + r() * 0.5) + h * 0.2;
    const out = V(Math.cos(a), 0, Math.sin(a)), sd = V(-out.z, 0, out.x);
    const root = out.clone().multiplyScalar(d);
    // the blade bends over: it leans further the higher it goes, and its last joint dips
    const at = (t: number) => root.clone().addScaledVector(out, lean * t * t).add(V(0, h * (1.3 * t - 0.3 * t * t) - (t > 0.8 ? (t - 0.8) * h * 0.5 : 0), 0));
    const J = [0, 0.42, 0.8, 1], W = [1, 0.95, 0.62, 0], C = [foot, body, body.clone().lerp(tipC, 0.6), tipC];
    for (let k = 0; k < 3; k++) {
      const p0 = at(J[k]), p1 = at(J[k + 1]);
      const n = out.clone().multiplyScalar(0.2 + 0.45 * J[k + 1]).add(UP).normalize();
      const a0 = p0.clone().addScaledVector(sd, w * W[k]), b0 = p0.clone().addScaledVector(sd, -w * W[k]);
      if (k === 2) { s.tri(a0, b0, p1, C[k], C[k], C[k + 1], n); continue; }
      const a1 = p1.clone().addScaledVector(sd, w * W[k + 1]), b1 = p1.clone().addScaledVector(sd, -w * W[k + 1]);
      s.tri(a0, b0, b1, C[k], C[k], C[k + 1], n);
      s.tri(a0, b1, a1, C[k], C[k + 1], C[k + 1], n);
    }
  }
  return s.build();
}

/** Wildflowers: stems with an open bloom turned to the sky and a leaf at the foot. White petals: scatter tints them. */
export function flower(seed: number, stems = 4): THREE.BufferGeometry {
  const r = rng(seed);
  const s = new Soup();
  const stem = new THREE.Color(0x7fc24a), white = new THREE.Color(0xffffff), eye = new THREE.Color(0xffd23a);
  for (let i = 0; i < stems; i++) {
    const x = (r() - 0.5) * 0.6, z = (r() - 0.5) * 0.6, h = 0.24 + r() * 0.24;
    const a = r() * 6.28, sd = V(Math.cos(a) * 0.014, 0, Math.sin(a) * 0.014);
    const foot = V(x, 0, z), head = V(x + (r() - 0.5) * 0.08, h, z + (r() - 0.5) * 0.08);
    s.tri(foot.clone().add(sd), foot.clone().sub(sd), head, stem, stem, stem, UP);
    // a leaf at the foot
    s.tri(foot, foot.clone().add(V(sd.z * 6, h * 0.35, -sd.x * 6)), foot.clone().add(V(sd.x * 5, h * 0.2, sd.z * 5)), stem, stem, stem, UP);
    const out = V((r() - 0.5) * 0.7, 1, (r() - 0.5) * 0.7).normalize();
    bloom(s, head, out, 0.15 + r() * 0.06, white, eye, r() * 6.28);
  }
  return s.build();
}
