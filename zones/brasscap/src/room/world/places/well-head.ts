// The well-head in the mission's cloister: the top end of the Cistern's well
// (cistern.ts). A ring of field stone under a timber frame, with the rope
// going down over a wheel, and the garth's paving worn round it.
//
// The Brass Bell comes in over its north-east side: what stands there comes
// and goes with the ring below, and `setWellBroken` (mission-bell.ts) says which.
import * as THREE from 'three';
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { OCULUS } from '../mission.ts';
import { baulk, hoop, mbox, rope } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { WELL_BROKEN, WELL_WHOLE } from '../mission-bell.ts';
import { flagRing, go, side } from './cistern.ts';
import { turned } from './furniture.ts';
import { IRON, STONE, STONE_D, STONE_L, TIMBER } from './mission.ts';

const TAU = Math.PI * 2;
const RING = { ro: 1.78, ri: 1.32, top: 0.92, courses: 4 } as const;
const POST = { x: 1.95, h: 2.55 } as const;
const JAR: Col = 0x9a5434;
const ROPE: Col = 0x8a7650;
const MOSS: Col = 0x4c5a3a;
const EARTH: Col = 0xb27a5e;
const MORTAR: Col = 0x866a55;
/** How far back from the stones' faces the lime lies. */
const BED = 0.075;
/** The way the bell comes in: north-east. */
const NE = (3 / 4) * Math.PI;
const UP: V3 = [0, 1, 0];

const R = (n: number): number => hash1(Math.round(n * 131.7) + 3307);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const at = (a: number, r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r];
/** How far round from the north-east, radians. */
const from = (a: number): number => Math.abs(((((a - NE + Math.PI) % TAU) + TAU) % TAU) - Math.PI);

/** Is the stone at `a` of course `k` one the bell takes with it? (A ragged step down to the gap, the footing left.) */
const taken = (a: number, k: number): boolean => k > 0.4 + 5.2 * (from(a) / 1.05) ** 2 + 0.9 * (R(a * 7 + k) - 0.5);

/** The ring's stones, those `pick` says: courses of field stone, no two alike, and the worn flat ones along the top. */
function stones(m: MeshBuilder, pick: (a: number, k: number) => boolean): void {
  const { ro, ri, top, courses } = RING;
  const lift = (top - 0.13) / courses;
  m.grainPush(2);
  for (let k = 0; k < courses; k++) {
    const n = 21 + (k % 2) * 2;
    const joint = (i: number): number => ((i + 0.5 * (k % 2) + 0.62 * (R(k * 23 + (i % n) * 3.1) - 0.5)) / n) * TAU;
    /** The bed between this course and the one under it, never quite level. */
    const bed = (j: number, a: number): number => j * lift + (j && j < courses ? 0.022 * Math.sin(a * 4 + j * 2.1) + 0.012 * Math.sin(a * 11 + j) : 0);
    for (let i = 0; i < n; i++) {
      const [a0, a1] = [joint(i), joint(i + 1)];
      const mid = (a0 + a1) / 2;
      if (!pick(mid, k)) continue;
      const s = k * 53 + i * 2.3;
      const c = shade(mixCol(R(s) > 0.6 ? STONE_D : R(s) < 0.2 ? STONE_L : STONE, k ? 0x8c6a58 : MOSS, k ? 0.5 * R(s + 4) : 0.3), 0.66 + 0.42 * R(s + 1));
      const g = 0.01;
      const [y0, y1] = [bed(k, mid) + g, bed(k + 1, mid) - g - 0.02 * R(s + 2)];
      const r = ro - 0.012 * k + 0.06 * (R(s + 3) - 0.3);
      const e = 0.03 + 0.016 * R(s + 5);
      // its outline, corners knocked off, each by its own amount: [round the ring in metres, up]
      const [w, h, cy] = [((a1 - a0) * r) / 2 - g, (y1 - y0) / 2, (y0 + y1) / 2];
      const nick = (q: number): number => 0.03 + 0.055 * R(s * 1.7 + q);
      const [n0, n1, n2, n3] = [nick(1), nick(2), nick(3), nick(4)];
      const line: [number, number][] = [
        [-w + n0, -h], [w - n1, -h], [w, -h + n1 * 0.8], [w, h - n2 * 0.8], [w - n2, h], [-w + n3, h], [-w, h - n3 * 0.8], [-w, -h + n0 * 0.8],
      ];
      const [lean, nod] = [0.05 * (R(s + 6) - 0.5), 0.03 * (R(s + 7) - 0.5)];
      const face = ([u, v]: [number, number]): V3 => at(mid + (u * (1 - e / w)) / r, r + (lean * u) / w + (nod * v) / h, cy + v * (1 - e / h));
      const foot = ([u, v]: [number, number]): V3 => at(mid + u / r, ro - 0.1, cy + v);
      const out = at(mid, 1, 0);
      const tone = (v: number): Col => shade(c, 0.95 + (0.11 * v) / h);
      // the face in three strips, then the eight worn edges round it, going back into the lime
      for (const [p, q, t, u] of [[0, 1, 2, 7], [7, 2, 3, 6], [6, 3, 4, 5]] as const)
        side(m, [face(line[p]!), face(line[q]!), face(line[t]!), face(line[u]!)], out, [tone(line[p]![1]), tone(line[q]![1]), tone(line[t]![1]), tone(line[u]![1])]);
      for (let j = 0; j < 8; j++) {
        const [p, q] = [line[j]!, line[(j + 1) % 8]!];
        const [du, dv] = [(p[0] + q[0]) / 2 / w, (p[1] + q[1]) / 2 / h];
        const lit = 0.86 + 0.3 * dv;
        side(m, [face(p), face(q), foot(q), foot(p)], go(go(out, [Math.cos(mid), 0, -Math.sin(mid)], du), UP, dv), [shade(c, lit), shade(c, lit), shade(c, lit * 0.6), shade(c, lit * 0.6)]);
      }
    }
  }
  // the flat ones on top, polished by forearms, a hand over the edge outside
  const n = 13;
  const y0 = top - 0.12;
  for (let i = 0; i < n; i++) {
    const [a0, a1] = [((i + 0.25 * (R(i * 5) - 0.5)) / n) * TAU + 0.008, ((i + 1 + 0.25 * (R(((i + 1) % n) * 5) - 0.5)) / n) * TAU - 0.008];
    const mid = (a0 + a1) / 2;
    if (!pick(mid, courses)) continue;
    const c = shade(R(i * 3.7) > 0.7 ? STONE_D : STONE_L, 0.76 + 0.24 * R(i * 1.9));
    const t = top + 0.03 * (R(i * 2.7) - 0.5);
    const o = ro + 0.05 + 0.05 * R(i * 4.1);
    const e = 0.035;
    const [out, inn] = [at(mid, 1, 0), at(mid, -1, 0)];
    side(m, [at(a0, o - e, t), at(a1, o - e, t), at(a1, ri + e, t - 0.012), at(a0, ri + e, t - 0.012)], UP, [c, shade(c, 1.06), shade(c, 1.18), shade(c, 1.12)], 0.08);
    side(m, [at(a0, o - e, t), at(a1, o - e, t), at(a1, o, t - e), at(a0, o, t - e)], go(out, UP, 1), shade(c, 1.2));
    side(m, [at(a0, o, t - e), at(a1, o, t - e), at(a1, o - 0.01, y0), at(a0, o - 0.01, y0)], out, [c, c, shade(c, 0.62), shade(c, 0.62)]);
    side(m, [at(a0, o - 0.01, y0), at(a1, o - 0.01, y0), at(a1, ro - 0.08, y0), at(a0, ro - 0.08, y0)], [0, -1, 0], shade(c, 0.3));
    side(m, [at(a0, ri + e, t - 0.012), at(a1, ri + e, t - 0.012), at(a1, ri, t - e), at(a0, ri, t - e)], go(inn, UP, 1), shade(c, 1.12));
    side(m, [at(a0, ri, t - e), at(a1, ri, t - e), at(a1, ri, y0), at(a0, ri, y0)], inn, [c, c, shade(c, 0.5), shade(c, 0.5)]);
    for (const [q, w] of [[a0, -1], [a1, 1]] as const) side(m, [at(q, o - 0.01, y0), at(q, o - e, t - 0.01), at(q, ri + e, t - 0.02), at(q, ri, y0)], [Math.cos(q) * w, 0, -Math.sin(q) * w], shade(c, 0.4));
  }
  m.grainPop();
}

/** The rubble the stones are bedded in, and the ring's inside going down into the dark: seen in the joints and where stones are gone. */
function core(m: MeshBuilder): void {
  const n = 26;
  const { ro, ri, courses, top } = RING;
  const lift = (top - 0.13) / courses;
  const high = (a: number): number => {
    let k = 0;
    while (k < courses && !taken(a, k)) k++;
    return k * lift - 0.03;
  };
  m.grainPush(2);
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * TAU, ((i + 1) / n) * TAU];
    const h = Math.max(0.12, high((a + b) / 2));
    const [out, inn] = [at((a + b) / 2, 1, 0), at((a + b) / 2, -1, 0)];
    const wet = shade(mixCol(STONE_D, MOSS, 0.5), 0.62);
    side(m, [at(a, ro - BED, 0), at(b, ro - BED, 0), at(b, ro - BED, h), at(a, ro - BED, h)], out, [shade(MORTAR, 0.6), shade(MORTAR, 0.6), MORTAR, MORTAR]);
    side(m, [at(a, ro - BED, h), at(b, ro - BED, h), at(b, ri, h), at(a, ri, h)], UP, shade(STONE_D, 0.55 + 0.2 * R(i * 3)));
    side(m, [at(a, ri, h), at(b, ri, h), at(b, ri, 0.02), at(a, ri, 0.02)], inn, [wet, wet, shade(wet, 0.3), shade(wet, 0.3)]);
  }
  m.grainPop();
}

/** The ring's inside, and the lime in its joints, where stones stand on the core: only there while they are. */
function lip(m: MeshBuilder): void {
  const n = 26;
  const { ro, ri, top } = RING;
  const wet = shade(mixCol(STONE_D, MOSS, 0.35), 0.8);
  m.grainPush(2);
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * TAU, ((i + 1) / n) * TAU];
    if (from((a + b) / 2) > 1.35) continue;
    side(m, [at(a, ri, top - 0.12), at(b, ri, top - 0.12), at(b, ri, 0.08), at(a, ri, 0.08)], at((a + b) / 2, -1, 0), [wet, wet, shade(wet, 0.35), shade(wet, 0.35)]);
    const r = ro - BED + 0.004;
    side(m, [at(a, r, 0.1), at(b, r, 0.1), at(b, r, top - 0.12), at(a, r, top - 0.12)], at((a + b) / 2, 1, 0), [shade(MORTAR, 0.65), shade(MORTAR, 0.65), MORTAR, MORTAR]);
  }
  m.grainPop();
}

/** A post of the frame on its stone, `h` high, leaning a little. */
function post(m: MeshBuilder, s: number, h: number): void {
  mbox(m, s * POST.x, 0.05, 0, 0.36, 0.16, 0.34, shade(STONE_D, 0.9));
  baulk(m, [s * POST.x, 0.1, 0], [s * (POST.x - 0.05), h, 0], 0.17, 0.17, TIMBER, { arris: true });
}

/** What hangs over the well: the beam on its braces, the wheel in its iron, the rope down into the green and round the cleat. */
function frame(m: MeshBuilder): void {
  const { x, h } = POST;
  post(m, 1, h);
  baulk(m, [-x - 0.3, h + 0.09, 0], [x + 0.3, h + 0.11, 0], 0.2, 0.2, shade(TIMBER, 1.12), { arris: true });
  for (const s of [-1, 1]) baulk(m, [s * (x - 0.03), h - 0.72, 0], [s * (x - 0.7), h + 0.02, 0], 0.11, 0.11, shade(TIMBER, 0.92));
  // the wheel, grooved, on a pin between two straps
  const [wx, wy, wr] = [0.16, h - 0.24, 0.15];
  for (const z of [-0.055, 0.055]) m.box(wx, h - 0.1, z, 0.05, 0.36, 0.012, IRON, 0.35);
  m.push().translate(wx, wy, 0).rotate(Math.PI / 2, 0, 0);
  turned(m, [[wr, -0.032], [wr - 0.03, 0], [wr, 0.032]], 14, shade(TIMBER, 1.3), 0.1);
  m.cyl(0, -0.08, 0.08, 0, 0.02, 0.02, 6, IRON, 0.4);
  m.pop();
  const over: V3[] = Array.from({ length: 7 }, (_, i) => {
    const a = (i / 6) * Math.PI;
    return [wx + Math.cos(a) * (wr - 0.012), wy + Math.sin(a) * (wr - 0.012), 0];
  });
  // (it goes on down to the bucket's own length of it, cistern.ts `bucket`)
  rope(m, [[0.3, -4.36, 0.2], [0.3, -0.6, 0.2], [0.3, 1.2, 0.1], ...over, [-x + 0.35, 1.32, 0.07], [-x + 0.1, 1.2, 0.1]], 0.016, ROPE);
  // the cleat on the west post, turns of rope on it and the tail hanging
  m.box(-x + 0.03, 1.18, 0.12, 0.05, 0.28, 0.05, IRON, 0.35);
  for (let i = 0; i < 3; i++) hoop(m, -x + 0.03, 0.12, 1.12 + i * 0.045, 0.045, 7, 0.035, ROPE);
  rope(m, [[-x + 0.03, 1.12, 0.17], [-x + 0.05, 0.8, 0.2], [-x + 0.01, 0.52, 0.19]], 0.014, ROPE);
}

/** What the bell leaves: the east post snapped, the beam down across the gap with an end on the ground, stones thrown out over the flags. */
function wreck(m: MeshBuilder): void {
  const { x, h } = POST;
  post(m, 1, 0.86);
  for (let i = 0; i < 4; i++) m.rod([x - 0.06 + 0.045 * i, 0.84, 0.05 * (R(i) - 0.5)], [x - 0.07 + 0.05 * i, 0.98 + 0.12 * R(i * 3), 0.02], 0.03, 0.004, 3, 0x9a7650, 0);
  baulk(m, [-x + 0.12, h - 0.02, -0.12], [1.55, 0.1, -1.95], 0.2, 0.2, shade(TIMBER, 1.12), { arris: true });
  baulk(m, [2.35, 0.09, -0.5], [3.35, 0.11, -1.6], 0.17, 0.17, TIMBER, { arris: true });
  for (let i = 0; i < 13; i++) {
    const a = NE + 1.7 * (R(i * 3.3) - 0.5);
    const r = 2.05 + 1.5 * R(i * 5.7) ** 1.5;
    const k = 0.14 + 0.15 * R(i * 7.9);
    m.push().translate(Math.sin(a) * r, k * 0.32, Math.cos(a) * r).rotate(0.7 * (R(i * 2) - 0.5), R(i * 9) * 6, 0.7 * (R(i * 4) - 0.5));
    mbox(m, 0, 0, 0, k * 2, k * 0.95, k * 1.35, shade(i % 3 ? STONE : STONE_D, 0.75 + 0.35 * R(i)));
    m.pop();
  }
}

/** How far out the rock dips round its hole (up to 0.76 m, at the ring's foot), and so how far the trodden earth has to go. */
const APRON = 3.45;

/** Trodden earth under the paving, level, from the ring's foot out over the dip and into the ground. */
function apron(m: MeshBuilder): void {
  const n = 30;
  const out = [1.6, 2.1, 2.7, 3.15, APRON];
  const p = (i: number, k: number): V3 => at((i / n) * TAU, out[k]! + (k > 1 ? 0.22 * (R((i % n) * 3.3 + k) - 0.5) : 0), k === out.length - 1 ? -0.05 : 0.007);
  const tone = (i: number, k: number): Col => shade(EARTH, 0.86 + 0.24 * R((i % n) * 2.1 + k * 5));
  for (let k = 0; k < out.length - 1; k++)
    for (let i = 0; i < n; i++) side(m, [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)], UP, [tone(i, k), tone(i + 1, k), tone(i + 1, k + 1), tone(i, k + 1)]);
}

/** A clay jar, `h` high, open at the neck. */
function jar(m: MeshBuilder, x: number, z: number, h: number, seed: number): void {
  const c = shade(JAR, 0.85 + 0.3 * R(seed));
  m.push().translate(x, 0, z).rotate(0, R(seed + 1) * 6, 0);
  turned(m, [[h * 0.2, 0, shade(c, 0.55)], [h * 0.34, h * 0.2, shade(c, 0.85)], [h * 0.41, h * 0.45], [h * 0.4, h * 0.56], [h * 0.3, h * 0.78], [h * 0.19, h * 0.87, shade(c, 0.8)], [h * 0.19, h * 0.93], [h * 0.245, h * 0.97, shade(c, 1.15)], [h * 0.24, h, shade(c, 1.2)]], 14, c, 0.1, false, 0);
  turned(m, [[h * 0.15, h * 0.7, 0x0e0908], [h * 0.19, h * 0.93, shade(c, 0.4)], [h * 0.24, h, shade(c, 1.1)]], 14, c, 0, true);
  // a band scratched round its shoulder
  hoop(m, 0, 0, h * 0.6, h * 0.385, 14, h * 0.025, shade(c, 0.6));
  m.pop();
}

export function buildWellHead(d: Dresser, y: number): void {
  const { x, z } = OCULUS;
  d.place(
    x,
    z,
    0,
    (m) => {
      core(m);
      stones(m, (a, k) => !taken(a, k));
      post(m, -1, POST.h);
      apron(m);
      d.hinges.piece(WELL_WHOLE, m, true, () => {
        stones(m, taken);
        lip(m);
        frame(m);
      });
      d.hinges.piece(WELL_BROKEN, m, false, () => wreck(m));
      // the paving, walked down to the dirt the further out it goes
      m.grainPush(2);
      const skip = (px: number, pz: number): boolean => pz < -3.35 || Math.hypot(px + 4.3, pz + 0.6) < 0.95;
      flagRing(m, 0, 1.98, 2.56, 19, (_, px, pz) => skip(px, pz));
      flagRing(m, 1, 2.56, 3.24, 22, (s, px, pz) => R(s) < 0.16 || skip(px, pz));
      flagRing(m, 2, 3.24, 3.88, 27, (s, px, pz) => R(s) < 0.34 || skip(px, pz));
      flagRing(m, 3, 3.88, 4.6, 31, (s, px, pz) => R(s) < 0.62 || skip(px, pz));
      m.grainPop();
      // jars somebody still fills, and the spare bucket on the ring
      jar(m, -1.62, 1.58, 0.78, 3);
      jar(m, -1.08, 2.02, 0.46, 9);
      m.push().translate(-0.98, RING.top, 1.18);
      turned(m, [[0.125, 0], [0.165, 0.27]], 11, shade(TIMBER, 1.25), 0, false, 2);
      turned(m, [[0.115, 0.04, 0x120c08], [0.155, 0.27, shade(TIMBER, 0.8)]], 11, TIMBER, 0, true);
      for (const u of [0.05, 0.21]) hoop(m, 0, 0, u, 0.13 + u * 0.13, 11, 0.03);
      rope(m, Array.from({ length: 8 }, (_, i): V3 => [Math.cos((i / 7) * Math.PI) * 0.16, 0.27 + Math.sin((i / 7) * Math.PI) * 0.07, lerp(0, 0.13, Math.sin((i / 7) * Math.PI))]), 0.009, IRON);
      m.pop();
    },
    y,
  );
  // small stones trodden into the earth between the flags, as on the ground round about
  for (let i = 0; i < 11; i++) {
    const [a, r] = [i * 2.4, 2.1 + 1.4 * R(i * 3.1)];
    d.put('stones', x + Math.sin(a) * r, y + 0.01, z + Math.cos(a) * r, R(i) * 6, 0.5 + 0.35 * R(i * 7));
  }
  d.post(x, y, z, 1.86, 0.95);
  d.post(x - POST.x, y, z, 0.1, POST.h);
  // (the east one is a stump once the bell has come through)
  d.post(x + POST.x, y, z, 0.1, 1.0);
  d.post(x - 1.62, y, z + 1.58, 0.3, 0.76);
  // the ground under the paving: the rock dips round its hole, and nobody may sink in there, or fall down the well
  d.post(x, y - 0.95, z, APRON - 0.1, 0.95);
  // (the pool's green on the shaft; low down, so that it leaves the rope and the timber to the sun)
  d.lamps.push({ pos: new THREE.Vector3(x, y - 1.6, z + 0.4), color: 0x3f8f76, radius: 3, flicker: 0.05 });
}
