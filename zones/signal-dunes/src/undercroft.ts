// The Undercroft under the Sink, built by the room's own src/dungeon/layout.ts and src/render/dungeonVisual.ts. As in the room one is put on
// the landing by a touch at the Sink, and climbs out by the rope: both are `doors`. The five chords are found: all doors inside are
// open. The chimes hang high, as the room holds them until its wardens are beaten.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Group, MathUtils, Matrix4, Mesh, Quaternion, Vector3, type Material, type Texture } from 'three';
import { far, solid, type Space, type Zone } from '@engine2/sdk';
import { lookOf, undercroftLooks, type Look } from '../shaders/undercroft.ts';
import { Counterweight } from './room/dungeon/balance.ts';
import { apertures } from './room/render/galleryLight.ts';
import { beamMaterial } from '../shaders/beam.ts';
import { UNDERCROFT_LAYOUT as PLAN, type BoxShape } from './room/dungeon/layout.ts';
import { VOICE_COLOR } from './room/dungeon/signals.ts';
import { G } from './room/core/g.ts';
import { DUNGEON } from './room/world/zone.ts';
import { DungeonVisual } from './room/render/dungeonVisual.ts';
import { Builder, MAT_ID } from './room/render/undercroftStone.ts';

/** Gone by here: nobody looks in from farther away. */
const INDOORS = { gone: 260, thin: 180 };

/** The room's ways in and out: where one touches, from how far, and where one stands then. `height` is the land's. */
export function doors(winds: Zone['winds'], height: (x: number, z: number) => number): void {
  const { entry, exit_rope: rope, exit_shortcut: supply } = PLAN.points, up = PLAN.surface, SINK = DUNGEON.entrance, out = { to: [up.x, height(up.x, up.z), up.z] as const, facing: up.yaw + Math.PI, out: true };
  winds.door('the Sink', { at: [SINK.x, height(SINK.x, SINK.z), SINK.z], reach: 7, to: [entry.x, entry.y, entry.z], facing: entry.yaw + Math.PI });
  winds.door('the rope out', { at: [rope.x, rope.y, rope.z], reach: 3, ...out });
  winds.door('the supply rope', { at: [supply.x, supply.y, supply.z], reach: 3, ...out });
}

/** Builds it all. Says where the braziers burn. */
export function undercroft(space: Space, noise: Texture): { fires: [number, number, number][]; triangles: number } {
  // ---- the room's plan
  G.dungeon = { layout: PLAN };
  const room = new DungeonVisual(new Group()) as any, root = room.root as Group, weight = new Counterweight(PLAN), not = new Set<unknown>([room.heart, room.dust.mesh, ...room.doors.map((d: any) => d.mesh), ...room.lids.map((l: any) => l.mesh.parent)]);
  for (const [i, rack] of room.frameRooms.entries()) rack.position.y = i === 0 ? 3.85 : 5.7;
  room.balance.position.set(weight.x, weight.y, weight.z); room.balance.rotation.y = weight.yaw;

  // ---- light: what the room's own shader works out at each point, with every lamp as bright as it is on average
  const lamps = PLAN.lights.map((l) => ({ ...l, k: l.kind === 'brazier' ? .86 : l.kind === 'signal' ? .85 : l.kind === 'crack' ? .5 : 1 })).map((l) => ({ ...l, rgb: new Color(l.color).multiplyScalar(l.k * l.intensity * 1.15), r: l.range * 1.9 }));
  const heaps = {} as Record<Look, { pos: number[]; nrm: number[]; col: number[]; mat: number[]; ray: number[]; idx: number[] }>, v = new Vector3(), n = new Vector3(), LUMA = [.23, .61, .16];
  root.updateMatrixWorld(true); root.traverse((o) => {
    const mesh = o as Mesh; if (!mesh.isMesh || !(mesh.material as any).uniforms?.uLPos) return; for (let q: any = o; q; q = q.parent) if (not.has(q)) return;
    const g = mesh.geometry, P = g.getAttribute('position'), N = g.getAttribute('normal'), M = g.getAttribute('aMat'), S = g.getAttribute('aShade'), I = g.index!.array, to = new Map<string, number>();
    for (let t = 0; t < I.length; t += 3) {
      const look = lookOf(Math.round(M.getX(I[t]))), h = (heaps[look] ??= { pos: [], nrm: [], col: [], mat: [], ray: [], idx: [] });
      for (let k = 0; k < 3; k++) {
        const i = I[t + k], key = `${look} ${i}`; let at = to.get(key);
        if (at === undefined) {
          to.set(key, (at = h.pos.length / 3)); v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); n.fromBufferAttribute(N, i).transformDirection(mesh.matrixWorld); const sum = [0, 0, 0], ray = [0, 0, 0];
          for (const l of lamps) { const dx = l.x - v.x, dy = l.y - v.y, dz = l.z - v.z, d = Math.max(Math.hypot(dx, dy, dz), .001); let a = Math.max(0, 1 - d / l.r); if (!a) continue; a = a * a / (1 + d * d * .02) * (Math.max((n.x * dx + n.y * dy + n.z * dz) / d, 0) * .8 + .2); const w = (l.rgb.r * LUMA[0] + l.rgb.g * LUMA[1] + l.rgb.b * LUMA[2]) * a; sum[0] += l.rgb.r * a; sum[1] += l.rgb.g * a; sum[2] += l.rgb.b * a; ray[0] += dx / d * w; ray[1] += dy / d * w; ray[2] += dz / d * w; }
          // The daylight under the grilles, without their pattern: the stone's shader draws that itself.
          if (look !== 'stone') for (const { base: [x, y, z, tall], slope: [sx, sz, rx, rz], light } of apertures) {
            const up = v.y - y, q = ((v.x - x - sx * up) / rx) ** 2 + ((v.z - z - sz * up) / rz) ** 2; if (up < -.25 || up > tall || q >= 1) continue;
            const l = Math.hypot(sx, 1, sz), key = (1 - MathUtils.smoothstep(q, .11, .93)) * .74 + .316 * (1 - MathUtils.smoothstep(q, 0, .18)), a = key * (.163 + .756 * Math.max(0, (n.x * sx + n.y + n.z * sz) / l)), w = key * (light[0] * LUMA[0] + light[1] * LUMA[1] + light[2] * LUMA[2]);
            sum[0] += light[0] * a / .831; sum[1] += light[1] * a / .776; sum[2] += light[2] * a / .64; ray[0] += sx / l * w; ray[1] += w / l; ray[2] += sz / l * w;
          }
          if (look !== 'stone') {
            // The chamber's golden light, by the stone shader's own rule.
            const foot = v.y + 86, S = [-.5064, .818, -.2727], vault = 1 - MathUtils.smoothstep(foot, 11, 18), dx = v.x - 64, dz = v.z - 172, ax = dx - S[0] / S[1] * (foot - 5), az = dz - S[2] / S[1] * (foot - 5), bell = (a: number, b: number, size: number) => Math.exp(-(a * a + b * b) / size);
            const gold = vault * (.71 * bell((dx - 1) * .46, dz - 3, 29) + .47 * bell(ax * .63, az, 22) + .42 * bell(ax + 5, (az - .8) * .63, 5)), a = gold * (.42 + .73 * Math.max(0, n.x * S[0] + n.y * S[1] + n.z * S[2])), w = gold * .4;
            sum[0] += .49 * a / .831; sum[1] += .372 * a / .776; sum[2] += .218 * a / .64; for (let c = 0; c < 3; c++) ray[c] += S[c] * w;
          }
          const grille = apertures[Math.round(M.getX(i)) - 32]; if (grille) { const { base: [x, y, z], slope: [sx, sz, rx, rz] } = grille, up = v.y - y; ray[0] = (v.x - x - sx * up) / rx; ray[1] = (v.z - z - sz * up) / rz; ray[2] = 0; }
          h.pos.push(v.x, v.y, v.z); h.nrm.push(n.x, n.y, n.z); h.col.push(...sum.map((s) => Math.min(1, s / 2)), Math.min(1, S ? S.getX(i) : 1)); h.mat.push(M.getX(i)); h.ray.push(...ray);
        }
        h.idx.push(at);
      }
    }
  });
  const voices = Array.from({ length: 13 }, (_, i) => new Color(VOICE_COLOR[PLAN.chimes[i]?.voice] ?? 0).toArray()), looks = undercroftLooks(noise, voices); let triangles = 0;
  for (const [look, h] of Object.entries(heaps) as [Look, (typeof heaps)[Look]][]) {
    const g = new BufferGeometry(), put = (name: string, a: number[], size: number): void => void g.setAttribute(name, new BufferAttribute(Float32Array.from(a), size)); put('position', h.pos, 3); put('normal', h.nrm, 3); put('color', h.col, 4); put('aMat', h.mat, 1); put('aRay', h.ray, 3); g.setIndex(new BufferAttribute(Uint32Array.from(h.idx), 1));
    const m = new Mesh(g, looks[look]); m.name = `undercroft ${look}`; space.add(far(m, 'none', { ...INDOORS, from: 'own middle' })); triangles += h.idx.length / 3;
  }

  // ---- the beams under the grilles
  { const pos: number[] = [], nrm: number[] = [], col: number[] = [], at: number[] = [], idx: number[] = [], SIDES = 28, RISE = 6;
    for (const { base: [x, y, z, tall], slope: [sx, sz, rx, rz], light } of apertures) for (let j = 0, first = pos.length / 3; j <= RISE; j++) for (let i = 0; i < SIDES; i++) {
      const a = i / SIDES * Math.PI * 2, u = Math.cos(a), w = Math.sin(a), h = j / RISE, k = .93; pos.push(x + sx * h * tall + rx * u * k, y + h * tall, z + sz * h * tall + rz * w * k); n.set(u / rx, 0, w / rz).normalize(); nrm.push(n.x, n.y, n.z); col.push(...light.map((l) => Math.min(1, l / 1.6)), 1); at.push(u, w, h);
      if (j < RISE) { const p = first + j * SIDES + i, q = first + j * SIDES + (i + 1) % SIDES; idx.push(p, p + SIDES, q, q, p + SIDES, q + SIDES); }
    }
    const g = new BufferGeometry(), put = (name: string, a: number[], size: number): void => void g.setAttribute(name, new BufferAttribute(Float32Array.from(a), size)); put('position', pos, 3); put('normal', nrm, 3); put('color', col, 4); put('aBeam', at, 3); g.setIndex(idx);
    const m = new Mesh(g, beamMaterial(noise)); m.name = 'undercroft beams'; space.add(far(m, 'none', { ...INDOORS, from: 'own middle' })); triangles += idx.length / 3; }

  // ---- what one stands on and bumps into: the room's own colliders
  const pos: number[] = [], idx: number[] = [], add = (s: BufferGeometry, m: Matrix4): void => { const base = pos.length / 3; s.applyMatrix4(m); pos.push(...s.getAttribute('position').array); for (const i of s.index!.array) idx.push(base + i); };
  for (const s of PLAN.shapes) if (s.solid && s.role !== 'door') { if (s.kind === 'box') add(new BoxGeometry(s.hx * 2, s.hy * 2, s.hz * 2), new Matrix4().compose(new Vector3(s.cx, s.cy, s.cz), new Quaternion().setFromEuler(new Euler(s.pitch, s.yaw, 0, 'YXZ')), new Vector3(1, 1, 1))); else add(new CylinderGeometry(s.r, s.r, s.hh * 2, 10), new Matrix4().makeTranslation(s.cx, s.cy, s.cz)); }
  for (const t of PLAN.traps) if (t.kind === 'collapse') add(new BoxGeometry((t.hx ?? t.r) * 2, .4, (t.hz ?? t.r) * 2), new Matrix4().makeTranslation(t.x, t.y - .2, t.z));
  const hull = new BufferGeometry(); hull.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); hull.setIndex(idx); hull.computeVertexNormals(); const firm = solid(new Mesh(hull), { surface: 'stone' }); firm.name = 'solid undercroft'; firm.visible = false; space.add(firm);
  return { fires: PLAN.lights.filter((l) => l.kind === 'brazier').map((l) => [l.x, l.y - .3, l.z]), triangles };
}
