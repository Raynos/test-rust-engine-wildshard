import { DynamicDrawUsage, Group, Mesh, Sphere } from 'three';
import type { Vector3, BufferAttribute, Object3D } from 'three';
import type { BoardPatch } from '../../game/data/journey.ts';
import { LAYER_SHADOW } from '../../../cuts/engine.ts';
import { propMaterialDouble } from '../../render/materials.ts';
import { hexRgb, KIND, MeshBuilder } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import type { Zone } from '../zone.ts';
import { P, PI, SIDES, V, brass } from './craft.ts';

export interface OdaKite {
  /** Origin at the knot. Paper faces -Z, the bridle extends toward +Z. */
  node: Group;
  pose(time: number, wind: number, patch: BoardPatch | null): void;
}
const mounted = new WeakMap<Zone, { kite:OdaKite; peg:Vector3; free:boolean }>();

/** Take the physical kite, including the loose tail, off its yard peg. */
export function setOdaKiteAway(zone: Zone, away: boolean): OdaKite | undefined {
  const slot=mounted.get(zone);
  if (!slot) return;
  if(slot.free&&!away)slot.kite.node.position.copy(slot.peg);
  slot.free=away;
  return slot.kite;
}

const { cos, sin } = Math;
const patchDye = { orchard: 0x829633, courier: 0xdc3631, gull: 0xfff5d9 };
const red = 0xe8422e, dark = 0x912235, gold = 0xffc262, eye = 0xfff9cc;
const edge = 0x771d30;

/** Map a point in the diamond to a cross-spar bent back at the tips. */
const bow = (u: number, v: number) => V(2.2 * u, 0.221 + 1.489 * v - 0.119 * u * u, -0.451 - 0.214 * u * u);

/** Radial seams pass through four curved appliqué points. The edge has
 * doubled paper, quartered tape and a different dye on each windward lap. */
export function createOdaKite(parent: Object3D): OdaKite {
  const b = new MeshBuilder();
  const sewn: number[] = [], billow: number[] = [];
  const slices = 14;
  for (let q = 0; q < 4; q++) {
    const s = (q & 1) === 0 ? -1 : 1, d = q > 1 ? -1 : 1;
    const spoke = (i: number) => {
      const a = (i / slices) * PI * 0.5;
      const t = i / slices;
      const x = s * t, y = d * (1 - t);
      const star = 0.748 - 0.308 * sin(2 * a) ** 0.465;
      const r = Math.hypot(x * 1.38, y);
      return [0, 0.106 / r, 0.126 / r, 0.149 / r, star * 0.696, star - 0.034, star, star + 0.011,
        0.776, 0.791, 0.849, 0.933, 0.968, 0.988, 1].map((radius) => {
        const u = radius * x, v = radius * y;
        const p = bow(u, v);
        const give = Math.pow(Math.max(0, sin(a * 2)), 0.63) * sin(PI * radius * 0.733);
        p.z -= give * 0.13;
        return { p, u, v, give };
      });
    };
    const tape = s < 0 ? dark : red;
    const palette = [eye, P.amber, dark, 0xbf2b33, 0xca3532, dark, P.ivory, gold, P.amber, tape,
      tape, dark, P.amber, edge];
    let start = spoke(0);
    for (let i = 0; i < slices; i++) {
      const end = spoke(i + 1);
      for (let j = 0; j < palette.length; j++) {
        const patch = q === 2 && i > 3 && i < 8 && j === 10;
        const stitch = j === 11 && i % 3 === 1;
        const color = patch ? P.sail : stitch ? P.ivory : palette[j];
        const [r, g, l] = hexRgb(color);
        const first = b.vertexCount;
        for (const { p, u, v, give } of [start[j], start[j + 1], end[j + 1], end[j]]) {
          const n = V(-0.212 * u, -0.068 * v, -1).normalize();
          billow.push(p.z, give, 4.91 * u - v * 5.36);
          if (patch) sewn.push(b.vertexCount * 4);
          b.rawVertex(p.x, p.y, p.z, n.x, n.y, n.z, r, g, l, 0.933 + give * 0.067,
            KIND.plain, 0, 0, j < 8 ? 0.846 : 0.316, undefined, 16);
        }
        const a = s * d > 0 ? 1 : 3, c = s * d > 0 ? 3 : 1;
        if (j || a === 1) b.rawTri(first, first + a, first + 2);
        if (j || a === 3) b.rawTri(first, first + 2, first + c);
        if (!patch) continue;
        // Loops of thread sit proud of the repair on both faces. Each
        // loop is sewn to both long hems so it undulates with the paper.
        for (const side of SIDES) for (const lo of [0.07, 0.79]) for (const t of [0.17, 0.65]) {
          const vertex = b.vertexCount;
          for (const [u0, v0] of [[0, 0], [0.17, 0], [0.17, 0.077], [0, 0.077]]) {
            const u = u0 + lo, v = v0 + t + u0;
            const p = start[j].p.clone().lerp(start[j + 1].p, u);
            const q = end[j].p.clone().lerp(end[j + 1].p, u);
            p.lerp(q, v);
            p.z += 0.011 * side;
            const amp = start[j].give * (1 - v) + end[j].give * v;
            billow.push(p.z, amp, 4.91 * p.x / 2.2 - (p.y - 0.221) * 3.6);
            b.rawVertex(p.x, p.y, p.z, 0, 0, side, 1, 0.926, 0.789, 1, KIND.plain, 0, 0, 0.18, undefined, 16);
          }
          b.rawTri(vertex, vertex + 1, vertex + 2);
          b.rawTri(vertex, vertex + 2, vertex + 3);
        }
      }
      start = end;
    }
  }
  spars(b);
  const tail = swallowTail(b);
  const geo = b.build();
  geo.boundingSphere = new Sphere(V(0, -0.607, -0.417), 3.26);
  geo.boundingBox = null;
  const position = geo.getAttribute('position') as BufferAttribute;
  const color = geo.getAttribute('color') as BufferAttribute;
  position.setUsage(DynamicDrawUsage);
  const node = new Group();
  node.name = 'Westgate • the Marshal’s kite';
  parent.add(node);
  const mesh = new Mesh(geo, propMaterialDouble());
  mesh.layers.enable(LAYER_SHADOW);
  node.add(mesh);
  const motion = new Float32Array(billow);
  let last: BoardPatch | null = null;
  function pose(t: number, wind: number, patch: BoardPatch | null): void {
    if (patch !== last) {
      const dye = patch ? patchDye[patch] : P.sail;
      for (const j of sewn) {
        color.array[j] = dye >> 16;
        color.array[j + 1] = (dye >> 8) & 255;
        color.array[j + 2] = dye & 255;
      }
      last = patch;
      color.needsUpdate = true;
    }
    const flutter = sin(1.3 * t) * 0.027 + sin(2.9 * t) * 0.012;
    for (let j = 0; j < motion.length; j += 3) {
      position.array[j + 2] = motion[j] + wind * motion[j + 1] * (flutter + 0.016 * sin(5.47 * t + motion[j + 2]));
    }
    tail(position.array as Float32Array, t, wind);
    position.needsUpdate = true;
  }
  pose(0, 0.8, null);
  return { node, pose };
}

function spars(b: MeshBuilder): void {
  const reed: Paint = { color: [0x563144, 0x883f2e], grain: true };
  const cd: Paint = { color: [0xcc8653, P.ivory] };
  const pin = (u: number, v: number) => {
    const p = bow(u, v);
    p.z += 0.026;
    return p;
  };
  const knot = V(0, 0, 0);
  b.pole(pin(0, -1.026), pin(0, 1.012), 0.017, 7, reed);
  for (let i = 0; i < 12; i++) b.pole(pin(i / 6 - 1, 0), pin((i + 1) / 6 - 1, 0), 0.014, 6, reed);
  for (const s of SIDES) {
    const x = 0.612 * s;
    const end = pin(x, 0);
    b.pole(pin(x - 0.026, 0), pin(x + 0.026, 0), 0.027, 6, cd);
    b.pole(pin(0, x - 0.033), pin(0, x + 0.033), 0.026, 6, cd);
    b.pole(knot, pin(0, x), 0.006, 4, cd);
    b.pole(knot, end, 0.007, 4, cd);
    b.pole(pin(0, 0.974 * s), pin(0, 1.027 * s), 0.029, 6, brass);
    b.pole(pin(0.959 * s, 0), pin(1.014 * s, 0), 0.026, 6, brass);
    b.pole(pin(0, 0.058 * s), pin(0, 0.087 * s), 0.022, 6, cd);
    b.pole(pin(0.021 * s, 0), pin(0.046 * s, 0), 0.021, 6, cd);
    const top = V(s * 0.129, 0.072, 0.024), low = V(s * 0.136, -0.061, 0.033);
    b.pole(knot, top, 0.012, 5, cd);
    b.pole(top, low, 0.012, 5, cd);
    b.pole(low, knot, 0.013, 5, cd);
  }
  b.torus(0.052, 0.015, 4, 10, brass);
  b.blob(0.031, 0.043, 0.034, 0, { color: edge, finish: 16 });
}

function swallowTail(b: MeshBuilder): (points: Float32Array, t: number, wind: number) => void {
  const start = b.vertexCount * 3;
  const n = 22;
  const root = bow(0, -1);
  for (let j = 0; j < n; j++) for (let stripe = 0; stripe < 3; stripe++) {
    const [r, g, l] = hexRgb(stripe === 1 ? (j % 7 === 4 ? P.ivory : red) : dark);
    const first = b.vertexCount;
    for (let i = 0; i < 4; i++) {
      b.rawVertex(0, 0, 0, 0, 0, -1, r, g, l, 1, KIND.plain, 0, 0, 0.57, undefined, 16);
    }
    b.rawTri(first, first + 1, first + 2);
    b.rawTri(first, first + 2, first + 3);
  }
  const ribbon = new Float32Array((n + 1) * 12);
  const widths = [-0.065, -0.051, 0.051, 0.065];
  return (points, t, wind) => {
    let x = root.x, y = root.y, z = root.z;
    let at = 0;
    for (let i = 0; i <= n; i++) {
      const f = i / n, phase = 5.83 * t - 12.31 * f;
      const lean = f * (0.43 + 0.66 * wind * cos(phase));
      const curl = f * (0.48 + 0.51 * wind * sin(phase + 0.86));
      const dx = sin(lean), dy = cos(lean);
      const twist = cos(phase * 0.752) * f;
      for (let j = 0; j < 4; j++) {
        const half = widths[j] * (1 + 0.08 * sin(phase + 1.46));
        ribbon[at++] = x + dy * half * cos(twist);
        ribbon[at++] = y + dx * half * cos(twist) + (i === n && j > 0 && j < 3 ? 0.081 : 0);
        ribbon[at++] = z + half * sin(twist);
      }
      const step = 1.796 / n;
      x += step * dx;
      y -= step * dy * cos(curl);
      z -= step * dy * sin(curl);
    }
    let j = start;
    for (let i = 0; i < n; i++) for (let stripe = 0; stripe < 3; stripe++) {
      const first = 12 * i + 3 * stripe;
      for (let corner = 0; corner < 4; corner++) {
        const offset = first + (corner > 1 ? 12 : 0) + (corner === 1 || corner === 2 ? 3 : 0);
        points[j++] = ribbon[offset];
        points[j++] = ribbon[offset + 1];
        points[j++] = ribbon[offset + 2];
      }
    }
  };
}

/** One peg and a reel just behind the end-of-journey meeting spot. */
export function installOdaKite(z: Zone): void {
  const k = z.put('westgate', 5.91, 5.896, 0.471, 2.38);
  const b = k.b, h = 3.308;
  const oiled: Paint = { color: [0x4f2735, 0x9c5941], grain: true };
  b.cyl(0.203, 0.349, 0.712, 8, { color: [0x885961, 0xe7ad76], kind: KIND.rock }, 0, -0.279, 0);
  b.cyl(0.119, 0.169, h + 0.124, 8, oiled, 0, 0.245, 0);
  b.box(0.17, 0.178, 0.761, oiled, 0, h, -0.286);
  b.beam(V(0, h - 0.571, 0), V(0, h, -0.483), 0.081, oiled);
  b.box(0.186, 0.187, 0.081, brass, 0, h, -0.631);
  b.blob(0.149, 0.189, 0.153, 0, brass, 0, h + 0.157, 0);
  for (const s of SIDES) {
    b.pole(V(s * 0.141, 1.329, 0), V(s * 0.431, 1.329, 0), 0.184, 10, { color: [0xc48553, P.ivory] });
    for (const t of [0.133, 0.433]) b.pole(V(t * s, 1.329, 0), V((t + 0.059) * s, 1.329, 0), 0.228, 10, oiled);
    b.pole(V(0.487 * s, 1.329, 0), V(0.548 * s, 1.329, 0), 0.091, 7, brass);
    b.pole(V(0.549 * s, 1.327, 0), V(0.549 * s, 1.138, 0.105), 0.037, 6, brass);
    b.pole(V(0.549 * s, 1.138, 0.105), V(0.696 * s, 1.138, 0.105), 0.058, 7, oiled);
    for (let j = 0; j < 7; j++) {
      b.push().translate((0.188 + 0.033 * j) * s, 1.329, 0).rotateY(PI / 2);
      b.torus(0.182, 0.015, 3, 10, { color: j % 2 ? P.sail : P.ivory });
      b.pop();
    }
  }
  k.solid(0, 1.737, 0, 0.174, 1.737, 0.174);
  const kite = createOdaKite(z.h.scene);
  const peg=k.world(0,h,-.691);
  const slot={kite,peg,free:false};
  mounted.set(z, slot);
  kite.node.position.copy(peg);
  const animate = (patch: BoardPatch | null) => {
    const t = z.time;
    kite.node.rotation.set(-0.091 + 0.084 * sin(t * 1.462), 0.477 + 0.161 * sin(t * 1.208),
      -0.133 + 0.143 * cos(1.601 * t) + 0.034 * sin(3.219 * t), 'YXZ');
    kite.pose(t, 0.86, patch);
  };
  animate(null);
  z.ticks.push((_, ctx) => {
    if (!slot.free && kite.node.visible && ctx.player.pos.distanceToSquared(kite.node.position) < 155 * 155) {
      animate(ctx.rpg.boardPatch);
    }
  });
}
