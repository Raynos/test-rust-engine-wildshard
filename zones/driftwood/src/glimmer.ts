// What glimmers under water, as the room draws it from the start: the two strings of lights and the lantern jellies of the Trench, the ribbons and
// bubbles of the rivers in the sea, the bubbles in the risers, and the great whales with lamps along their sides that cross the Deep's sky.
// The room: render/deep/trenchDive.ts, seaLife.ts, currentFx.ts, worldFx.ts. The shafts of sun are in shafts.ts. The beam and the glow over
// each of the three great lanterns aren't here: in the room, too, they come only when the story lights a lantern.
import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, Vector3, Color, type Object3D } from 'three';
import { far, solid, throwsShade, type Space, type Zone } from '@engine2/sdk';
import { CEIL, TRENCH } from '../shaders/common.ts';
import { bead, bubble, BUBBLES_APART, ribbon, spray, SPRAY_LAID } from '../shaders/glimmer.ts';
import { PLANT } from '../shaders/things.ts';
import { rowsOf, type Maker } from './convert.ts';
import { CURRENTS, type Current } from './currents.ts';
import { SHAFT } from './room/render/deep/descent.ts';
import { Builder, T } from './room/render/geo.ts';
import { glowc } from './room/render/models/flora.ts';
import { TRENCH as SHAFTS } from './room/world/layout.ts';
import type { Travels } from './ways.ts';

export interface Waters { sea: Space; trench: Space; deep: Space }
/** Paint knows neither the picture on these cards nor that they go with distance: in Low the ribbons stood as white planks from the sea to the Deep. Paint has the
 * points' own opacity, so with none it isn't there. Their shaders don't read it. */
const unpainted = (g: BufferGeometry): BufferGeometry => g.setAttribute('color', new Float32BufferAttribute(new Float32Array(g.attributes.position.count * 4).map((_, i) => (i % 4 === 3 ? 0 : 1)), 4));
/** Nothing here can be stood on or throws shade. */
const light = <M extends Object3D>(o: M, name: string): M => { o.name = name; solid(o, false); throwsShade(o, false); return o; };
const under = (w: Waters, y: number): Space => (y > CEIL ? w.sea : w.trench);

// ---- the strings of lights
const LIGHTS = 150, TOP = -40, FOOT = -214, TINTS = [0xffc878, 0x74f4e2, 0xff9ac4, 0xc4a4ff];
function strings(w: Waters, make: Maker): void {
  const shape = new IcosahedronGeometry(.24, 1), rows: { m: Matrix4; c: Color; y: number }[] = [];
  for (let i = 0; i < LIGHTS; i++) {
    const s = i % 2, t = (i - s) / (LIGHTS - 2), y = TOP + (FOOT - TOP) * t, a = t * 13.5 + s * Math.PI, r = 13.6 + Math.sin(i * 1.9) * .5, k = .8 + .7 * ((i * .618) % 1);
    rows.push({ m: new Matrix4().makeScale(k, k * 1.3, k).setPosition(SHAFT.x + Math.sin(a) * r, y, SHAFT.z + Math.cos(a) * r), c: new Color(TINTS[Math.floor(t * 7.99) % 4]), y });
  }
  for (const space of [w.sea, w.trench]) {
    const here = rows.filter((q) => under(w, q.y) === space), all = new InstancedMesh(shape, make(bead, {}, { fog: false }), here.length);
    here.forEach((q, i) => { all.setMatrixAt(i, q.m); all.setColorAt(i, q.c); });
    space.add(far(light(all, 'lights of the Trench'), 'none', { gone: 170, thin: 120 }));
  }
}

// ---- the lantern jellies: the Trench is lit by what lives in it
function jellyShape(tint: number, seed: number): BufferGeometry {
  const b = new Builder(seed);
  b.lathe([[.001, .42], [.22, .4], [.42, .26], [.5, .06], [.44, 0], [.3, .05], [.001, .1]], 7, glowc(tint, .3), T(), { jitter: .02 });
  b.ico(.16, 0, glowc(tint, .9), T(0, .2, 0, 0, 0, 0, 1, .8, 1));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + .3, r = .3, L = .9 + (i % 3) * .45; b.cone(.035, L, 3, glowc(tint, .45), T(Math.cos(a) * r, -L / 2 + .03, Math.sin(a) * r, Math.PI + Math.sin(a) * .12, 0, Math.cos(a) * .12)); }
  return b.build();
}
function jellies(w: Waters, make: Maker, kitHigh: number): void {
  let seed = 77; const next = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  [0x7ffff0, 0xff8ad8, 0xb89aff].forEach((tint, k) => {
    const shape = rowsOf(jellyShape(tint, 90 + k), 'plant', 'sea', kitHigh).geometry(), rows: { m: Matrix4; y: number }[] = [];
    for (let i = 0; i < 30; i++) {
      const a = next() * 6.283, out = Math.sqrt(next()) * .86, deep = next(), y = SHAFTS.floorY + 7 + deep * deep * 170, s = .7 + next() * next() * 2.6, turn = next() * 6.283; next(); next();
      rows.push({ m: new Matrix4().makeRotationY(turn).scale(new Vector3(s, s, s)).setPosition(TRENCH.x + Math.cos(a) * out * (TRENCH.rx - 6), y, TRENCH.z + Math.sin(a) * out * (TRENCH.rz - 6)), y });
    }
    for (const space of [w.sea, w.trench]) {
      const here = rows.filter((q) => under(w, q.y) === space); if (!here.length) continue;
      const all = new InstancedMesh(shape, make(PLANT.sea, { beat: 1, rim: .9 }, { side: 'double' }), here.length); here.forEach((q, i) => all.setMatrixAt(i, q.m));
      space.add(far(light(all, `lantern jellies ${k + 1}`), 'none', { gone: 190, thin: 130 }));
    }
  });
}

// ---- the rivers in the sea
/** Points along a river 3 m apart, as the room lays them. */
function course(c: Current): { at: Vector3[]; length: number } {
  const curve = new CatmullRomCurve3(c.points.map((p) => new Vector3(...p)), !!c.round, 'centripetal'), length = curve.getLength();
  return { at: curve.getSpacedPoints(Math.max(4, Math.round(length / 3))), length };
}
/** The room's number of ribbons in a river of 5 m, and its bubbles: 0.35 a second for each metre, 1.6 s each. */
const RIBBONS = 11, ALIVE = .35 * 1.6;
/** A river is kept in pieces so long, so that each leaves with its own distance. (The room makes a step of 0.6 m; at 1 m the bend is off by 1 cm.) */
const PIECE = 24, STEP = 1;
class Threads {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; extra: number[] = []; index: number[] = [];
  mesh(name: string, look: ReturnType<Maker>): Mesh {
    const mid = new Vector3(), g = new BufferGeometry(), count = this.pos.length / 3; for (let i = 0; i < count; i++) mid.add(new Vector3(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2])); mid.divideScalar(count);
    g.setAttribute('position', new Float32BufferAttribute(this.pos.map((v, i) => v - mid.getComponent(i % 3)), 3)); g.setAttribute('normal', new Float32BufferAttribute(this.nrm, 3)); g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    ['aHalf', 'aChance', 'aLength', 'aSpeed'].forEach((a, k) => g.setAttribute(a, new Float32BufferAttribute(this.extra.filter((_, i) => i % 4 === k), 1)));
    g.setIndex(this.index); const m = light(new Mesh(unpainted(g), look), name); m.position.copy(mid); return m;
  }
}
/** Which way a ribbon lies flat before the shader turns it (shaders/glimmer.ts, `flat`). */
const laid = (d: Vector3): Vector3 => new Vector3().crossVectors(d, Math.abs(d.y) > .7 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize();
function rivers(w: Waters, make: Maker): void {
  const look = make(ribbon, {}, { alpha: 'blend', fog: false, side: 'double' });
  for (const c of CURRENTS) {
    const { at, length } = course(c), n = at.length - 1, step = length / n, count = Math.round(RIBBONS * c.radius / 5), threads = Math.max(1, Math.round(ALIVE * BUBBLES_APART)), pieces = new Map<string, { space: Space; t: Threads }>();
    // a frame carried along the line, so that the ribbons wind evenly and never twist at a bend
    const rs: Vector3[] = [], us: Vector3[] = [], r = new Vector3(1, 0, 0);
    for (let i = 0; i <= n; i++) { const d = at[Math.min(n, i + 1)].clone().sub(at[Math.max(0, i - 1)]).normalize(); if (!i && Math.abs(d.x) > .9) r.set(0, 0, 1); r.addScaledVector(d, -r.dot(d)).normalize(); rs.push(r.clone()); us.push(new Vector3().crossVectors(d, r)); }
    const lay = (k: number, of: number, half: number, chance: number, fine: number): void => {
      const seed = (k * .618) % 1, line = at.map((p, i) => { const a = k * 2.4 + i * step * .045 * (k % 2 ? 1 : .6), R = c.radius * (.22 + .7 * Math.sqrt((k + .5) / of)) * (1 + .12 * Math.sin(i * step * .21 + seed * 9)); return p.clone().addScaledVector(rs[i], Math.cos(a) * R).addScaledVector(us[i], Math.sin(a) * R); });
      const curve = new CatmullRomCurve3(line, false, 'centripetal'), N = Math.ceil(length / fine), rows = Array.from({ length: N + 1 }, (_, i) => { const d = curve.getTangent(i / N), s = laid(d).multiplyScalar(half); return { p: curve.getPoint(i / N), d, s, on: i / N * length }; });
      let last: Threads | null = null;
      for (let i = 0; i < N; i++) {
        const a = rows[i], b = rows[i + 1], space = under(w, (a.p.y + b.p.y) / 2), key = `${space.name} ${Math.floor(a.on / PIECE)}`; let piece = pieces.get(key); if (!piece) pieces.set(key, (piece = { space, t: new Threads() }));
        const { t: to } = piece, row = (q: typeof a): void => { for (const e of [-1, 1]) { to.pos.push(q.p.x + q.s.x * e, q.p.y + q.s.y * e, q.p.z + q.s.z * e); to.nrm.push(q.d.x, q.d.y, q.d.z); to.uv.push(e, q.on); to.extra.push(half, chance, c.round ? 1e4 : length, c.speed); } };
        if (to !== last) row(a); row(b); last = to;
        const at0 = to.pos.length / 3 - 4; to.index.push(at0, at0 + 1, at0 + 2, at0 + 1, at0 + 3, at0 + 2);
      }
    };
    for (let k = 0; k < count; k++) lay(k, count, .15 + .13 * ((k * .377) % 1), (k * .618) % 1, STEP);
    for (let k = 0; k < threads; k++) lay(k * 2 + 1, threads * 2, .13, 2 + (k * .377 + .1) % 1, 1.5);
    for (const [key, { space, t }] of pieces) space.add(far(t.mesh(`${c.id} river, ${key}`, look), 'none', { gone: 80, thin: 62 }));
  }
}

// ---- the bubbles of the risers: forty a second in the lowest forty metres of each
const EACH = 50, HIGH = 40;
function bubbles(zone: Zone, w: Waters, travel: Travels, keep: { x: number; z: number; r: number; y0: number; y1: number }, make: Maker): void {
  const look = make(bubble, {}, { alpha: 'blend', fog: false, side: 'double' }), random = zone.random('bubbles in the risers');
  const all = [...travel.risers.map((r) => ({ name: r.id, x: r.x, z: r.z, r: r.r, y0: r.floorY, y1: r.topY, wet: !!r.water })), { name: 'riser_keep_eye', ...keep, wet: false }];
  for (const r of all) {
    const pos: number[] = [], uv: number[] = [], nrm: number[] = [], extra: number[] = [], up = Math.min(HIGH, r.y1 - r.y0);
    for (let i = 0; i < EACH; i++) {
      const a = random.next() * 6.283, d = random.next() * r.r, x = Math.cos(a) * d, y = random.next() * up, z = Math.sin(a) * d, size = .04 + random.next() * .09, life = .8 + random.next() * .9, climb = Math.min(2.6, (1.2 + random.next() * 1.4) * life * .8), begin = random.next();
      for (const [u, v] of [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) { pos.push(x + u * size, y, z + v * size); uv.push(u, v); nrm.push(0, 1, 0); extra.push(size, life, begin, climb); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    ['aSize', 'aLife', 'aBegin', 'aClimb'].forEach((name, k) => g.setAttribute(name, new Float32BufferAttribute(extra.filter((_, i) => i % 4 === k), 1)));
    const m = light(new Mesh(unpainted(g), look), `bubbles of ${r.name}`); m.position.set(r.x, r.y0, r.z); (r.wet ? w.trench : w.deep).add(far(m, 'none', { gone: 90, thin: 60 }));
  }
}

// ---- the spray at the four falls' feet: puffs and drops, as many as the room has in the air at once
/** Whether the falls throw spray. Off, they keep their foam, their mist and the crown of water at the foot. */
const SPRAY = true;
const PUFFS = 60, DROPS = 18;
export interface Foot { x: number; y: number; z: number; r: number }
function sprays(zone: Zone, w: Waters, falls: readonly Foot[], make: Maker): void {
  const look = make(spray, {}, { alpha: 'blend', fog: false, side: 'double' }), random = zone.random('spray at the falls');
  falls.forEach((f, n) => {
    const pos: number[] = [], uv: number[] = [], nrm: number[] = [], extra: number[] = [], way = new Vector3(), at = new Vector3();
    /** Where the shader has it after `t` seconds (shaders/glimmer.ts, `flown`). */
    const flown = (t: number, drop: boolean): Vector3 => { const drag = drop ? .4 : 1.6; return at.copy(way).multiplyScalar((1 - Math.exp(-drag * t)) / drag).setY(way.y * (1 - Math.exp(-drag * t)) / drag - (drop ? 7 : .25) * t * t); };
    const lay = (x: number, y: number, z: number, life: number, begin: number, chance: number, when: number, drop: boolean): void => {
      const mid = flown(life * when, drop), speed = way.length(), size = SPRAY_LAID[drop ? 1 : 0];
      for (const [u, v] of [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) { pos.push(x + mid.x + u * size, y + mid.y, z + mid.z + v * size); uv.push(u, v); nrm.push(way.x / speed, way.y / speed, way.z / speed); extra.push(speed, life, begin, chance); }
    };
    for (let i = 0; i < PUFFS; i++) {
      const a = random.next() * 6.283, d = random.next() * f.r * 1.3, v = 2 + random.next() * 3, life = .7 + random.next() * .6, begin = random.next(), chance = random.next() * .99; way.set(Math.cos(a) * v, 1.5 + random.next() * 2.5, Math.sin(a) * v);
      lay(Math.cos(a) * d, .4, Math.sin(a) * d, life, begin, chance, .25, false); lay(Math.cos(a) * d, .4, Math.sin(a) * d, life, begin, chance + 2, .75, false);
    }
    for (let i = 0; i < DROPS; i++) { const a = random.next() * 6.283; way.set(Math.cos(a) * 4, 5 + random.next() * 4, Math.sin(a) * 4); lay(Math.cos(a) * f.r, .5, Math.sin(a) * f.r, .9, random.next(), 4 + random.next() * .99, .5, true); }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    ['aSpeed', 'aLife', 'aBegin', 'aChance'].forEach((name, k) => g.setAttribute(name, new Float32BufferAttribute(extra.filter((_, i) => i % 4 === k), 1)));
    const m = light(new Mesh(unpainted(g), look), `spray of fall ${n + 1}`); m.position.set(f.x, f.y, f.z); w.deep.add(far(m, 'none', { gone: 110, thin: 80 }));
  });
}

// ---- the whales with lamps along their sides, 9 m under the ceiling: 22 m long, a round in 140 to 224 s, up and down three times in it
function whaleShape(): BufferGeometry {
  const b = new Builder(72), body = (p: Vector3): number => (p.y < -.6 ? 0x8a9ad8 : 0x2a3a7a);
  b.lathe([[.001, -11], [1.2, -8.5], [2.4, -4], [3.1, 1], [3, 5], [2.2, 8.5], [.9, 10.6], [.001, 11]], 9, body, T(0, 0, 0, Math.PI / 2, 0, 0, 1, 1, .82), { jitter: .05 });
  for (const s of [1, -1]) { b.box(4.6, .3, 1.9, 0x2a3a7a, T(s * 3.6, -1.2, 4.2, 0, s * .5, s * -.3)); b.box(3.4, .25, 2.2, 0x2a3a7a, T(s * 1.7, 0, -11.2, 0, s * -.5, 0)); }
  for (let i = 0; i < 9; i++) for (const s of [1, -1]) b.octa(.22, glowc(0x7ffff0, 1.2), T(s * (2.3 + Math.sin(i) * .3), -.9 - (i % 2) * .5, 6.5 - i * 1.6));
  return b.build();
}
/** The middle of the round, how wide it is, and how much of a circle a second. */
const WHALES = [[-40, 20, 120, .035], [60, -40, 150, -.028], [-120, 120, 70, .045]] as const;
function whales(deep: Space, make: Maker, kitHigh: number): void {
  const shape = rowsOf(whaleShape(), 'plant', 'deep', kitHigh).geometry(), look = make(PLANT.deep, { rim: .6 }, { side: 'double' });
  WHALES.forEach(([x, z, r, speed], i) => {
    const one = light(new Mesh(shape, look), `lamp whale ${i + 1}`), round = new Group(), way = Math.sign(speed); round.name = one.name;
    one.position.set(Math.sin(x) * r, 0, Math.cos(x) * r); one.rotation.y = x + way * Math.PI / 2; round.add(one); round.position.set(x, CEIL - 9, z);
    deep.mover(one.name, round, { seconds: Math.PI * 2 / Math.abs(speed), spin: { axis: [0, 1, 0], turns: way }, wave: { axis: [0, 1, 0], metres: 2.5, times: 3 } });
  });
}

export function glimmer(zone: Zone, w: Waters, travel: Travels, keep: { x: number; z: number; r: number; y0: number; y1: number }, make: Maker, kitHigh: number, falls: readonly Foot[]): void {
  if (SPRAY) sprays(zone, w, falls, make);
  strings(w, make); jellies(w, make, kitHigh); rivers(w, make); bubbles(zone, w, travel, keep, make); whales(w.deep, make, kitHigh);
}
