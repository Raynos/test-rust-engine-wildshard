// The Walking Hill: a spirit as big as a hill that strides round the high east meadow and the mill pond. The shape and the walk are the room's
// (game/happenings.ts); there he is steered step by step, here one lap is walked beforehand and then repeats.
import * as THREE from 'three';
import { Geo } from './room/art/geo.ts';
import { mossSpirit } from './room/art/shrine-garden.ts';
import { damp, dampAngle, lerp, mulberry32 } from './room/core/math.ts';
import { toon } from './room/render/toon.ts';
import { HALF_ROAD, wideRoad } from './travel.ts';

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
const ease = (t: number): number => t * t * (3 - 2 * t);
/** His round: the high east meadow, over the east road and round the mill pond, where the ground lies easy. */
const HILL_PATH: [number, number][] = [[112, -22], [165, -24], [214, -10], [212, 40], [172, 50], [138, 42], [126, 16]];
const HIP_Y = 17.5, L1 = 11.5, L2 = 12.5;

function buildHillBody(): { body: THREE.BufferGeometry; head: THREE.BufferGeometry; upper: THREE.BufferGeometry; lower: THREE.BufferGeometry; pad: THREE.BufferGeometry } {
  const r = mulberry32(4411);
  const g = new Geo();
  const turf = { color: 0x4a8a36, colorTop: 0x9ccc58, lumpy: 0.045, seed: 3 };
  // the hill: a long green back over an earthen belly hung with roots
  g.sphere(1, [0, 0.4, 0, 0, 0, 0, 12.5, 8, 17], turf, 20, 12);
  g.sphere(1, [0, -0.6, 0, 0, 0, 0, 11.6, 4.2, 16], { color: 0x4d3b2a, colorTop: 0x7a6242, lumpy: 0.05, seed: 5 }, 16, 8);
  for (let i = 0; i < 18; i++) {
    const a = r() * TAU, d = Math.sqrt(r()), x = Math.cos(a) * d * 9, z = Math.sin(a) * d * 13, len = 1.2 + r() * 2.6;
    g.cone(0.2 + r() * 0.2, len, 5, [x, -4.0 + (d * d) * 2.6, z, Math.PI + (r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3], { color: 0x9a7c52, colorTop: 0x6a5238, sway: [0, 1.2] });
  }
  // the tail: a low spur of turf
  g.sphere(1, [0, 0.6, -17.5, 0.2, 0, 0, 4.2, 3, 7], turf, 10, 7);
  // what grows on a hill grows on this one
  const top = (x: number, z: number): number => 0.4 + 8 * Math.sqrt(Math.max(0, 1 - (x / 12.5) ** 2 - (z / 17) ** 2));
  const trees: [number, number, number][] = [[-5, -8, 6.5], [4.5, -10.5, 5.2], [-2, -3, 7.6], [6, -2.5, 5.6], [-7, 1.5, 4.8], [2.5, -13.5, 4.2], [7.5, 3.5, 4.4]];
  for (const [x, z, h] of trees) {
    const y = top(x, z) - 0.4;
    g.cyl(0.22, 0.36, h * 0.66, 6, [x, y, z, 0, r() * 6, (r() - 0.5) * 0.12], { color: 0x4f3826, colorTop: 0x7a5a3c });
    for (let k = 0; k < 3; k++) g.ico(h * (0.3 - k * 0.04), 1, [x + (r() - 0.5) * h * 0.24, y + h * (0.62 + k * 0.17), z + (r() - 0.5) * h * 0.24, 0, r() * 6, 0, 1, 0.82, 1], { color: [0x3f8a3a, 0x58a544, 0x7cc04a][k], colorTop: 0xb4dc66, lumpy: 0.12, seed: k + 1, sway: [0.3, 1] });
  }
  for (const [x, z, h] of [[3, 3, 2.6], [-3.5, 4.5, 2.0], [0.5, -7, 3.2]] as [number, number, number][]) {
    g.box(0.9, h, 0.55, [x, top(x, z) + h / 2 - 0.5, z, 0.05, r() * 6, 0.07], { color: 0x8f8d80, colorTop: 0xb8b3a0, lumpy: 0.08, seed: h * 10 | 0 });
  }
  // a wayside lantern on a crooked post, and three small passengers
  { const x = -1.5, z = 8.5, y = top(x, z) - 0.3; g.cyl(0.07, 0.09, 2.6, 5, [x, y, z, 0, 0, 0.04], { color: 0x4f3826 }); g.box(0.7, 0.07, 0.07, [x + 0.2, y + 2.55, z], { color: 0x4f3826 }); g.cyl(0.14, 0.16, 0.34, 6, [x + 0.5, y + 2.1, z], { color: 0xffc66e, glow: 1.6 }); }
  for (const [x, z, ry] of [[3.4, 9.5, 0.4], [-4.2, 8.2, -0.5], [1.2, 12.2, 0.1]] as [number, number, number][]) { g.push().move(x, top(x, z) - 0.25, z).rot(0, ry, 0); mossSpirit(g, 1.5); g.pop(); }
  for (let i = 0; i < 40; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.92, x = Math.cos(a) * d * 12, z = Math.sin(a) * d * 16.5;
    g.cone(0.14, 0.5 + r() * 0.5, 4, [x, top(x, z) - 0.1, z, 0, r() * 6, 0], { color: 0x4f9038, colorTop: [0xb4dc66, 0xf2e27a, 0xf0a8c8][i % 3], sway: [0.2, 1] });
  }
  const body = g.build({ smooth: true });

  // the head: an old kind face of mossy stone, with lamps for eyes
  const hd = new Geo();
  hd.sphere(1, [0, 0, 0, 0, 0, 0, 5.2, 4.3, 5], { color: 0x7d7b70, colorTop: 0xb5b09c, lumpy: 0.05, seed: 9 }, 14, 10);
  hd.sphere(1, [0, 2.2, -0.6, 0, 0, 0, 5.4, 2.6, 5.2], { color: 0x4a8a36, colorTop: 0x9ccc58, lumpy: 0.06, seed: 11 }, 12, 6);
  for (const sx of [-1, 1]) {
    hd.sphere(0.85, [sx * 2.1, 0.5, 4.25, 0, 0, 0, 1, 1, 0.5], { color: 0xffd98a, glow: 1.8 });
    hd.sphere(0.36, [sx * 2.1, 0.45, 4.7, 0, 0, 0, 1, 1.25, 0.5], { color: 0x2a2018 });
    hd.box(2.3, 0.5, 0.9, [sx * 2.1, 1.55, 4.2, 0.25, 0, sx * -0.12], { color: 0x6e6f68, colorTop: 0x8f8d80, lumpy: 0.1, seed: 13 + sx });
    hd.box(0.8, 2.6, 0.7, [sx * 3.7, 4.2, -0.4, 0, 0, sx * -0.28], { color: 0x8f8d80, colorTop: 0xc0bba8, lumpy: 0.1, seed: 17 + sx });
    hd.sphere(0.7, [sx * 3.4, -0.9, 3.6, 0, 0, 0, 1, 0.6, 0.5], { color: 0xd9a090 });
  }
  hd.sphere(1, [0, -0.2, 4.6, 0, 0, 0, 1.1, 0.9, 0.9], { color: 0x8f8d80, colorTop: 0xa8a493, lumpy: 0.05, seed: 21 });
  for (let i = -3; i <= 3; i++) hd.box(0.5, 0.2, 0.3, [i * 0.5, -1.9 - Math.cos(i * 0.5) * 0.35 + 0.35, 4.55 - Math.abs(i) * 0.12, 0, 0, i * -0.14], { color: 0x3a3630 });
  for (let i = 0; i < 9; i++) hd.cone(0.3, 1.6 + r() * 1.6, 5, [(r() - 0.5) * 6, -3.4 - r() * 0.8, 2.2 + r() * 1.6, Math.PI, 0, 0], { color: 0x4d8436, colorTop: 0xa3cf62, sway: [0, 1] });
  const head = hd.build({ smooth: true });

  const limb = (len: number, r0: number, r1: number, seed: number): THREE.BufferGeometry => {
    const l = new Geo();
    l.cyl(r1, r0, len, 9, [0, 0, 0], { color: 0x5d5346, colorTop: 0x8a8573, lumpy: 0.16, seed });
    l.sphere(r0 * 1.25, [0, 0, 0], { color: 0x4a8a36, colorTop: 0x8cc050, lumpy: 0.12, seed: seed + 1 }, 9, 7);
    for (let i = 0; i < 5; i++) { const a = i * 1.9 + seed; l.sphere(r0 * 0.5, [Math.cos(a) * r0 * 0.8, len * (0.2 + 0.15 * i), Math.sin(a) * r0 * 0.8, 0, 0, 0, 1, 1.4, 1], { color: 0x4a8a36, colorTop: 0x9ccc58, lumpy: 0.08, seed: seed + i }); }
    return l.build({ smooth: true });
  };
  const pg = new Geo();
  pg.cyl(2.3, 2.9, 1.6, 10, [0, 0, 0], { color: 0x6e6f68, colorTop: 0x9a9686, lumpy: 0.25, seed: 31 });
  for (let i = 0; i < 4; i++) { const a = -0.9 + i * 0.6; pg.sphere(0.8, [Math.sin(a) * 2.5, 0.5, Math.cos(a) * 2.5, 0, 0, 0, 1, 0.8, 1.2], { color: 0x8f8d80, colorTop: 0xb5b09c, lumpy: 0.1, seed: 33 + i }); }
  pg.sphere(2.4, [0, 1.6, 0, 0, 0, 0, 1, 0.35, 1], { color: 0x4a8a36, colorTop: 0x8cc050, lumpy: 0.04, seed: 37 });
  return { body, head, upper: limb(L1, 2.5, 1.9, 41), lower: limb(L2, 1.9, 2.3, 51), pad: pg.build({ smooth: true }) };
}

export interface Pose { p: THREE.Vector3; q: THREE.Quaternion }
export interface Hill { /** Seconds for one round. */ lap: number; /** Poses in one round, at even times; the first is also the last. */ steps: number; parts: { name: string; mesh: THREE.Mesh; poses: Pose[] }[]; /** Metres a foot is moved over the last seconds so that the round closes. */ seam: number }

/** Walks one round. `ground` is the room's height of the land, or of the bed under water. */
export function walkingHill(ground: (x: number, z: number) => number): Hill {
  const n = HILL_PATH.length, L = [0]; for (let i = 1; i <= n; i++) { const [p, q] = [HILL_PATH[i - 1], HILL_PATH[i % n]]; L.push(L[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const total = L[n], SPEED = 3.3, lap = total / SPEED, EACH = 15, steps = Math.round(lap * 60 / EACH), ticks = steps * EACH, dt = lap / ticks;
  const at = (u: number, out: THREE.Vector3): THREE.Vector3 => {
    u = ((u % total) + total) % total; let i = 1; while (L[i] < u) i++;
    const [p0, p1, p2, p3] = [HILL_PATH[(i - 2 + n) % n], HILL_PATH[(i - 1 + n) % n], HILL_PATH[i % n], HILL_PATH[(i + 1) % n]], k = (u - L[i - 1]) / (L[i] - L[i - 1]);
    const cr = (a: number, b: number, c: number, d: number): number => 0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k * k * k);
    return out.set(cr(p0[0], p1[0], p2[0], p3[0]), 0, cr(p0[1], p1[1], p2[1], p3[1]));
  };
  /** The room's slow swaying, each at the nearest whole number of times a round. */
  const wave = (rate: number, t: number): number => Math.sin(Math.max(1, Math.round(rate * lap / TAU)) * TAU * t / lap);
  /** `far`: how far a foot may trail before it steps, 6.5 m in the room. */
  const walk = (far: number): { poses: Pose[][]; seam: number } => {
    const pos = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), body = new THREE.Object3D(), stamp: number[][] = [], poses: Pose[][] = Array.from({ length: 14 }, () => []);
    let u = 0, yaw = 0, y = 0; at(0, pos); at(2, a); yaw = Math.atan2(a.x - pos.x, a.z - pos.z);
    const legs = ([[-8.5, 9.5], [8.5, 9.5], [-8.5, -9.5], [8.5, -9.5]] as const).map(([x, z], i) => ({ hip: new THREE.Vector3(x, -1.5, z), rest: new THREE.Vector3(x * 1.75, 0, z * 1.1), foot: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), t: -1, pair: i === 0 || i === 3 ? 0 : 1, side: Math.sign(x) }));
    const rest = (l: (typeof legs)[number], lead: number, out: THREE.Vector3): THREE.Vector3 => {
      const s = Math.sin(yaw), k = Math.cos(yaw), level = ground(pos.x, pos.z);
      // (where the hills rise steeply beside him he sets that foot closer in: in the room it climbs 10 m above his back)
      const at = (more: number, wide: number): number => { out.set(pos.x + l.rest.x * wide * k + (l.rest.z + more) * s, 0, pos.z - l.rest.x * wide * s + (l.rest.z + more) * k); return Math.abs(ground(out.x, out.z) - level); };
      const put = (more: number): THREE.Vector3 => { for (let wide = 1; wide > .35 && at(more, wide) > 3; wide -= .05); return out; };
      put(lead); if (!lead) return out;
      // travel: he steps over the wide road, never on it, if his stride can reach that far (a foot is 3 m wide to each side, its edge may touch the verge)
      const clear = HALF_ROAD + 1.8; if (wideRoad(out.x, out.z).d >= clear) return out;
      for (let d = .25; d <= 13; d += .25) for (const more of [lead + d, lead - d]) if (more >= -5 && more <= 13 && wideRoad(put(more).x, out.z).d >= clear) return out;
      put(lead);
      return out;
    };
    for (const l of legs) { rest(l, 0, l.foot); l.foot.y = ground(l.foot.x, l.foot.z); }
    for (let i = 0; i <= ticks * 3; i++) {
      const t = (i % ticks) * dt; if (i) u += SPEED * dt;
      const h = y; at(u, pos); pos.y = h; at(u + 6, a); yaw = dampAngle(yaw, Math.atan2(a.x - pos.x, a.z - pos.z), 0.8, dt);
      for (const l of legs) if (l.t >= 0) {
        l.t += dt / 1.55; l.foot.lerpVectors(l.from, l.to, ease(Math.min(1, l.t))); l.foot.y += Math.sin(Math.min(1, l.t) * Math.PI) * 4;
        if (l.t >= 1) { l.t = -1; l.foot.copy(l.to); }
      }
      // A pair lifts only while the other pair stands. In the room a pair could wait for ever on a bend, its legs 42 m long; here the pair that trails furthest goes next.
      if (legs.every((l) => l.t < 0)) {
        const trail = legs.map((l) => { rest(l, 0, b); return Math.hypot(b.x - l.foot.x, b.z - l.foot.z); }), most = trail.indexOf(Math.max(...trail));
        if (trail[most] > far) legs.forEach((l, k) => { if (l.pair === legs[most].pair && trail[k] > 2) { l.from.copy(l.foot); rest(l, 8.5, l.to); l.to.y = ground(l.to.x, l.to.z); l.t = 0; } });
      }
      const stepping = [0, 1].map((pair) => legs.some((l) => l.pair === pair && l.t >= 0));
      let fy = 0; for (const l of legs) fy += l.t >= 0 ? lerp(l.from.y, l.to.y, Math.min(1, l.t)) : l.foot.y;
      const by = fy / 4 + HIP_Y + wave(.9, t) * .35 + (stepping[0] || stepping[1] ? wave(2, t) * .25 : 0); y = pos.y = damp(y || by, by, 2.5, dt);
      if (i < ticks * 2 || (i - ticks * 2) % EACH || poses[0].length > steps) continue;
      // the third round is the one that is kept
      body.position.copy(pos); body.rotation.set(wave(.45, t) * .02, yaw, wave(.62, t) * .035 + (stepping[0] ? .02 : stepping[1] ? -.02 : 0)); body.updateMatrixWorld();
      const keep = (k: number, p: THREE.Vector3, q: THREE.Quaternion): void => void poses[k].push({ p: p.clone(), q: q.clone() });
      keep(0, body.position, body.quaternion);
      keep(1, a.set(0, 1.5, 17.5).applyMatrix4(body.matrixWorld), body.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(.12 + wave(.5, t) * .06, wave(.23, t) * .25, 0))));
      stamp.push(legs.flatMap((l) => l.foot.toArray()));
    }
    // Where the round ends, the feet are not quite where it began: the difference is walked off over the last eight seconds.
    const first = stamp[0], last = stamp.at(-1)!, off = first.map((v, k) => v - last[k]), seam = Math.max(...off.map(Math.abs)), tail = Math.round(8 / (dt * EACH));
    const q = new THREE.Quaternion(), turn = new THREE.Euler();
    /** A limb along `d` whose front keeps looking ahead. (The room lets it roll round its own length, which a mover would show as a spin.) */
    const limbAlong = (d: THREE.Vector3, way: number): THREE.Quaternion => { d.normalize(); const x = new THREE.Vector3(Math.cos(way), 0, -Math.sin(way)); x.addScaledVector(d, -x.dot(d)).normalize(); return q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, d, x.clone().cross(d))); };
    stamp.forEach((s, i) => {
      const w = ease(Math.max(0, 1 - (stamp.length - 1 - i) / tail)), hill = poses[0][i]; body.position.copy(hill.p); body.quaternion.copy(hill.q); body.updateMatrixWorld(); const way = turn.setFromQuaternion(hill.q, 'YXZ').y;
      legs.forEach((l, k) => {
        const foot = new THREE.Vector3(s[k * 3] + off[k * 3] * w, s[k * 3 + 1] + off[k * 3 + 1] * w, s[k * 3 + 2] + off[k * 3 + 2] * w), hip = a.copy(l.hip).applyMatrix4(body.matrixWorld);
        // hip, knee and foot; knees bend out and a little up (at most 8.5 m: folded further, they would swing about too fast)
        const d = b.subVectors(foot, hip), len = Math.min(d.length(), L1 + L2 - .2); d.normalize();
        const along = (L1 * L1 - L2 * L2 + len * len) / (2 * len), high = Math.min(8.5, Math.sqrt(Math.max(0, L1 * L1 - along * along))), out = c.set(Math.cos(way) * l.side, .55, -Math.sin(way) * l.side);
        out.addScaledVector(d, -out.dot(d)).normalize();
        const knee = hip.clone().addScaledVector(d, along).addScaledVector(out, high), put = (part: number, p: THREE.Vector3, r: THREE.Quaternion): void => void poses[2 + k * 3 + part].push({ p: p.clone(), q: r.clone() });
        put(0, hip, limbAlong(knee.clone().sub(hip), way));
        put(1, knee, limbAlong(new THREE.Vector3(foot.x - knee.x, foot.y + 1.2 - knee.y, foot.z - knee.z), way));
        put(2, foot, q.setFromAxisAngle(UP, way));
      });
    });
    for (const list of poses) list[list.length - 1] = list[0];
    return { poses, seam };
  };
  // The gait repeats only if his steps fit the round: the trailing distance nearest the room's 6.5 m that brings the feet back best.
  let best = walk(6.5); for (let far = 6.1; far <= 6.9; far += .05) { const w = walk(far); if (w.seam < best.seam * .8) best = w; }
  const shapes = buildHillBody(), skin = toon({ vertexColors: true, rim: .35, wind: .12 }), limb = toon({ vertexColors: true, rim: .3 }), leg = ['near left', 'near right', 'far left', 'far right'];
  const names = ['body', 'head', ...leg.flatMap((l) => [`${l} thigh`, `${l} shin`, `${l} foot`])], of = [shapes.body, shapes.head, ...leg.flatMap(() => [shapes.upper, shapes.lower, shapes.pad])];
  return { lap, steps, seam: best.seam, parts: names.map((name, i) => ({ name, mesh: new THREE.Mesh(of[i], i < 2 ? skin : limb), poses: best.poses[i] })) };
}
