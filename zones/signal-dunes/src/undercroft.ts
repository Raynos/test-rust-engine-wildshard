// The Undercroft under the Sink, built by the room's own src/dungeon/layout.ts and src/render/dungeonVisual.ts, with the way into it that
// the room doesn't have: there one is put on the landing by a touch at the Sink. Here a well is open in the Sink's floor, above the room's
// first ramp, and a stair goes down its east side to the landing. The five chords are found: all doors are open. The chimes hang high, as the room holds them until its wardens are beaten.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Group, MathUtils, Matrix4, Mesh, Quaternion, Vector3, type Material, type Texture } from 'three';
import { far, solid, type Space, type Zone } from '@engine2/sdk';
import { lookOf, undercroftLooks, type Look } from '../shaders/undercroft.ts';
import { Counterweight } from './room/dungeon/balance.ts';
import { apertures } from './room/render/galleryLight.ts';
import { beamMaterial } from '../shaders/beam.ts';
import { UNDERCROFT_LAYOUT as PLAN, type BoxShape } from './room/dungeon/layout.ts';
import { VOICE_COLOR } from './room/dungeon/signals.ts';
import { G } from './room/core/g.ts';
import { DungeonVisual } from './room/render/dungeonVisual.ts';
import { Builder, MAT_ID } from './room/render/undercroftStone.ts';

/** The well: open from the Sink's floor to the ramp below. `south` is where the stair begins. */
export const WELL = { west: 60, east: 68, north: 90, south: 98.5 };
/** The stair in it: 3 m wide, from the Sink's floor to the landing. */
const STAIR = { x0: 65, x1: 68, top: -24, foot: -30, steps: 19, end: 89.7 };
/** Above this the stair stands in daylight, and below it in the Undercroft's own light. */
const DAY = -27;
/** Gone by here: nobody looks in from farther away. */
const INDOORS = { gone: 260, thin: 180 };

/** The height of the room's first ramp, which runs on under the stair. */
const ramp = (z: number): number => { const r = PLAN.ramps.find((q) => q.id === 'ramp_sink')!; return r.y0 + (r.y1 - r.y0) * Math.min(1, Math.max(0, (z - r.z0) / (r.z1 - r.z0))); };

/** The land without the well. Triangles across its rim are cut along it, so the sand ends exactly at the walls. */
export function holed(g: BufferGeometry): BufferGeometry {
  const P = g.getAttribute('position'), N = g.getAttribute('normal'), I = g.index!.array, pos = [...P.array], nrm = [...N.array], idx: number[] = [], R = { x0: WELL.west - .5, x1: WELL.east + .5, z0: WELL.north - .5, z1: WELL.south };
  const mid = (a: number, b: number, axis: 0 | 2, at: number): number => { const t = (at - pos[a * 3 + axis]) / (pos[b * 3 + axis] - pos[a * 3 + axis]); for (const v of [pos, nrm]) for (let k = 0; k < 3; k++) v.push(v[a * 3 + k] + (v[b * 3 + k] - v[a * 3 + k]) * t); pos[pos.length - 3 + axis] = at; return pos.length / 3 - 1; };
  /** The part of a face below (or, with -1, above) a line. */
  const part = (face: number[], axis: 0 | 2, at: number, side: 1 | -1): number[] => {
    const out: number[] = []; for (let i = 0; i < face.length; i++) { const a = face[i], b = face[(i + 1) % face.length], da = (at - pos[a * 3 + axis]) * side, db = (at - pos[b * 3 + axis]) * side; if (da >= 0) out.push(a); if (da * db < 0) out.push(mid(a, b, axis, at)); } return out;
  };
  const fan = (f: number[]): void => { for (let i = 1; i + 1 < f.length; i++) idx.push(f[0], f[i], f[i + 1]); };
  for (let t = 0; t < I.length; t += 3) {
    const f = [I[t], I[t + 1], I[t + 2]], xs = f.map((i) => pos[i * 3]), zs = f.map((i) => pos[i * 3 + 2]);
    if (Math.max(...xs) <= R.x0 || Math.min(...xs) >= R.x1 || Math.max(...zs) <= R.z0 || Math.min(...zs) >= R.z1) { idx.push(...f); continue; }
    fan(part(f, 0, R.x0, 1)); fan(part(f, 0, R.x1, -1)); const between = part(part(f, 0, R.x0, -1), 0, R.x1, 1); if (between.length < 3) continue; fan(part(between, 2, R.z0, 1)); fan(part(between, 2, R.z1, -1));
  }
  const out = new BufferGeometry(); out.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); out.setAttribute('normal', new BufferAttribute(Float32Array.from(nrm), 3)); out.setIndex(new BufferAttribute(Uint32Array.from(idx), 1)); return out;
}

/** Boxes in one shape, each `[x0, y0, z0, x1, y1, z1]`. */
function boxes(list: readonly (readonly number[])[]): BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  for (const [x0, y0, z0, x1, y1, z1] of list) { const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0, Math.ceil((x1 - x0) / 2), Math.ceil((y1 - y0) / 2), Math.ceil((z1 - z0) / 2)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), base = pos.length / 3; pos.push(...g.getAttribute('position').array); nrm.push(...g.getAttribute('normal').array); for (const i of g.index!.array) idx.push(base + i); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(nrm), 3)); g.setIndex(idx); return g;
}

/** Builds it all. `rock` is the pale sandstone of the land, for what stands in daylight. Says where the braziers burn. */
export function undercroft(zone: Zone, space: Space, noise: Texture, rock: Material, height: (x: number, z: number) => number): { fires: [number, number, number][]; triangles: number } {
  // ---- the room's plan, but for the well
  const lid = PLAN.shapes.findIndex((s) => s.id === 'descent_ceiling'), c = PLAN.shapes[lid] as BoxShape, piece = (id: string, x0: number, z0: number, x1: number, z1: number): BoxShape => ({ ...c, id: `${c.id}_${id}`, cx: (x0 + x1) / 2, hx: (x1 - x0) / 2, cz: (z0 + z1) / 2, hz: (z1 - z0) / 2 });
  PLAN.shapes.splice(lid, 1, piece('s', c.cx - c.hx, WELL.south, c.cx + c.hx, c.cz + c.hz), piece('w', c.cx - c.hx, c.cz - c.hz, WELL.west, WELL.south), piece('e', WELL.east, c.cz - c.hz, c.cx + c.hx, WELL.south), piece('n', WELL.west, c.cz - c.hz, WELL.east, WELL.north));
  G.dungeon = { layout: PLAN };
  const room = new DungeonVisual(new Group()) as any, root = room.root as Group, weight = new Counterweight(PLAN), not = new Set<unknown>([room.heart, room.dust.mesh, ...room.doors.map((d: any) => d.mesh), ...room.lids.map((l: any) => l.mesh.parent)]);
  for (const [i, rack] of room.frameRooms.entries()) rack.position.y = i === 0 ? 3.85 : 5.7;
  room.balance.position.set(weight.x, weight.y, weight.z); room.balance.rotation.y = weight.yaw;

  // ---- the stair, on a block of its own that stands on the ramp
  const b = new Builder(), open: number[][] = [], run = (WELL.south - STAIR.end) / STAIR.steps, drop = (STAIR.top - STAIR.foot) / STAIR.steps;
  for (let i = 0; i < STAIR.steps; i++) {
    const z1 = WELL.south - i * run, z0 = z1 - run, y = STAIR.top - (i + 1) * drop, low = ramp(z0) - .3;
    const put = (x0: number, x1: number, bottom: number, top: number, kind: number): void => { if (bottom < DAY) b.box((x0 + x1) / 2, (bottom + Math.min(top, DAY)) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (Math.min(top, DAY) - bottom) / 2, run / 2, 0, 0, kind, 1.2); if (top > DAY) open.push([x0, Math.max(bottom, DAY), z0, x1, top, z1]); };
    put(STAIR.x0, STAIR.x1, low, y, MAT_ID.stair); put(STAIR.x0 - .35, STAIR.x0, low, y + .95, MAT_ID.stone_block);     // (and a parapet on the side of the drop)
  }
  const stair = new Mesh(b.build(), room.mat); root.add(stair);

  // ---- light: what the room's own shader works out at each point, with every lamp as bright as it is on average
  const lamps = [...PLAN.lights.map((l) => ({ ...l, k: l.kind === 'brazier' ? .86 : l.kind === 'signal' ? .85 : l.kind === 'crack' ? .5 : 1 })), { x: 63.5, y: -25.5, z: 94, color: 0xffe2b0, intensity: 3.2, range: 9, k: 1 }].map((l) => ({ ...l, rgb: new Color(l.color).multiplyScalar(l.k * l.intensity * 1.15), r: l.range * 1.9 }));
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

  // ---- what stands in daylight: the well's walls up to the sand, the stair's upper steps, and two posts at its head
  const { west, east, north, south } = WELL, rim = (x0: number, z0: number, x1: number, z1: number): void => {
    const long = Math.max(x1 - x0, z1 - z0), k = Math.ceil(long / .9), alongX = x1 - x0 > z1 - z0;
    for (let i = 0; i < k; i++) { const a = i / k, e = (i + 1) / k, q = alongX ? [x0 + long * a, z0, x0 + long * e, z1] : [x0, z0 + long * a, x1, z0 + long * e]; open.push([q[0], c.cy + c.hy, q[1], q[2], Math.max(height(q[0], q[1]), height(q[2], q[1]), height(q[0], q[3]), height(q[2], q[3])) + .55, q[3]]); }
  };
  rim(west - 1, north - 1, west, south + 1); rim(east, north - 1, east + 1, south); rim(west, north - 1, east, north); rim(west, south, STAIR.x0 - .35, south + 1);
  for (const x of [STAIR.x0 - .75, STAIR.x1 + .15]) { const y = height(x, south + .4); open.push([x - .1, y - 1.5, south - .1, x + .7, y + 2.6, south + .7], [x - .2, y + 2.6, south - .2, x + .8, y + 2.85, south + .8]); }
  // The sill follows the sand, which slopes across the stair's head and away from it: two strips deep, with a half step before it, so nobody has to climb half a metre at once.
  const tread = STAIR.top - (STAIR.top - STAIR.foot) / STAIR.steps, STRIP = .4;
  for (let i = 0; i < 7; i++) {
    const x0 = STAIR.x0 - .35 + i * .5, x1 = x0 + .5, over = (z: number): number => Math.max(tread + .3, ...[x0, x1].flatMap((x) => [height(x, z), height(x, z + STRIP / 2), height(x, z + STRIP)])) + .04, first = over(south);
    open.push([x0, STAIR.top - 1.6, south, x1, first, south + STRIP], [x0, STAIR.top - 1.6, south + STRIP, x1, over(south + STRIP), south + STRIP * 2]);
    if (first - tread > .4 && x1 > STAIR.x0 && x0 < STAIR.x1) open.push([Math.max(x0, STAIR.x0), tread - .1, south - .23, Math.min(x1, STAIR.x1), (tread + first) / 2, south]);
  }
  const g = boxes(open), count = g.getAttribute('position').count; g.setAttribute('aDust', new BufferAttribute(new Float32Array(count), 1)); g.setAttribute('aHollow', new BufferAttribute(new Float32Array(count * 2), 2));
  const mouth = new Mesh(g, rock); mouth.name = 'undercroft mouth'; zone.add(solid(mouth, { surface: 'stone' })); triangles += g.index!.count / 3;

  // ---- what one stands on and bumps into: the room's own colliders and the stair
  const pos: number[] = [], idx: number[] = [], add = (s: BufferGeometry, m: Matrix4): void => { const base = pos.length / 3; s.applyMatrix4(m); pos.push(...s.getAttribute('position').array); for (const i of s.index!.array) idx.push(base + i); };
  for (const s of PLAN.shapes) if (s.solid && s.role !== 'door') { if (s.kind === 'box') add(new BoxGeometry(s.hx * 2, s.hy * 2, s.hz * 2), new Matrix4().compose(new Vector3(s.cx, s.cy, s.cz), new Quaternion().setFromEuler(new Euler(s.pitch, s.yaw, 0, 'YXZ')), new Vector3(1, 1, 1))); else add(new CylinderGeometry(s.r, s.r, s.hh * 2, 10), new Matrix4().makeTranslation(s.cx, s.cy, s.cz)); }
  for (const t of PLAN.traps) if (t.kind === 'collapse') add(new BoxGeometry((t.hx ?? t.r) * 2, .4, (t.hz ?? t.r) * 2), new Matrix4().makeTranslation(t.x, t.y - .2, t.z));
  const own = b.build(); own.deleteAttribute('aMat'); own.deleteAttribute('aShade'); add(own, new Matrix4());
  const hull = new BufferGeometry(); hull.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); hull.setIndex(idx); hull.computeVertexNormals(); const firm = solid(new Mesh(hull), { surface: 'stone' }); firm.name = 'solid undercroft'; firm.visible = false; space.add(firm);
  return { fires: PLAN.lights.filter((l) => l.kind === 'brazier').map((l) => [l.x, l.y - .3, l.z]), triangles };
}
