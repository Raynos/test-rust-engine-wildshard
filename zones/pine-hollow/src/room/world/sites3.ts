// Thresholds and far corners of the forest floor: the Brakkenhold Gate, the Maw, the root door of the
// Heartpine, the Whisper Lift landing, Mossfall, the lost camp in the Hush and the crag zipline.
import * as THREE from 'three';
import type { Physics } from '../../cuts/types.ts';
import { wrapAngle } from '../core/noise.ts';
import { Kit } from './kit.ts';
import { groundHeight, poi, CRAG, WATERFALL } from './layout.ts';
import type { Lamps } from './lamps.ts';
import { rockMaterial } from './scatter.ts';
import { addDoor, RIDE_PATHS } from './doors.ts';
import { crate, barrel, bench } from './sites.ts';

let seed = 9917; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

interface Rock { x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw?: number }
/** Lumpy boulders (world space), one merged mesh with the cliff material; box colliders. */
function rocks(physics: Physics, list: Rock[], name: string): THREE.Mesh {
  const pos: number[] = [], idx: number[] = []; const v = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const r of list) {
    const g = new THREE.IcosahedronGeometry(1, 3); const p = g.getAttribute('position'); const base = pos.length / 3; const ph = rnd() * 40; const yaw = r.yaw ?? rnd() * 6.28;
    q.setFromAxisAngle(up, yaw);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p as THREE.BufferAttribute, i);
      // facet the sphere into strata and knuckles: a few big planes cut it, then low-frequency bulge
      const n = Math.sin(v.x * 2.3 + ph) * Math.sin(v.y * 3.1 + ph * 1.3) * Math.sin(v.z * 2.7 - ph);
      let k = 1 + n * 0.22 + Math.sin(v.y * 9 + ph) * 0.035;
      k *= 1 - 0.18 * Math.max(0, Math.abs(v.x) - 0.55) - 0.2 * Math.max(0, v.y - 0.6);
      v.multiplyScalar(k); v.set(v.x * r.sx, v.y * r.sy, v.z * r.sz).applyQuaternion(q);
      pos.push(v.x + r.x, v.y + r.y, v.z + r.z); idx.push(base + i);
    }
    g.dispose();
    // collide as drawn: the hull of this boulder's own points (it was a box 0.8 its size, with corners)
    const was = physics.label; physics.label = name;
    physics.addHull(new Float32Array(pos.slice(base * 3)), 'stone');
    physics.label = was;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const merged = mergeVerts(g); merged.computeVertexNormals(); merged.computeBoundingSphere();
  const m = new THREE.Mesh(merged, rockMaterial({ moss: 1, scale: 0.15, key: 'cliff' })); m.castShadow = true; m.receiveShadow = true; m.name = name;
  return m;
}
/** Weld coincident vertices so normals come out smooth. */
function mergeVerts(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'); const map = new Map<string, number>(); const out: number[] = [], idx: number[] = [];
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = Math.round(x * 200) + ',' + Math.round(y * 200) + ',' + Math.round(z * 200); let j = map.get(k); if (j === undefined) { j = out.length / 3; out.push(x, y, z); map.set(k, j); } idx.push(j); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); o.setIndex(idx); g.dispose(); return o;
}
const W = (k: Kit, x: number, y: number, z: number) => k.world(x, y, z);

/** Brakkenhold Gate: a dwarven portal set into a crag, doors a hand's width ajar with forge-light behind. */
function gate(physics: Physics, lamps: Lamps): THREE.Object3D[] {
  const p = poi('gate'); const y = groundHeight(p.x, p.z); const yaw = -0.47; const k = new Kit(p.x, y, p.z, yaw);
  const R: Rock[] = [];
  const rk = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number) => { const w = W(k, lx, ly, lz); R.push({ x: w.x, y: groundHeight(w.x, w.z) + ly, z: w.z, sx, sy, sz }); };
  rk(0, 4.5, -12.5, 9, 8.5, 6.5); rk(-10.5, 3.4, -8, 6.5, 6.5, 5.5); rk(10.8, 3.8, -8.2, 6.8, 7.2, 5.5); rk(-15.5, 1.8, -3.5, 4.6, 3.8, 4); rk(15.8, 2.0, -3.2, 4.4, 4.2, 4.2);
  rk(-4.5, 10.5, -11, 5.5, 4.5, 5); rk(5, 11.2, -11.5, 6, 4.6, 5); rk(-19, 0.8, 1.5, 2.6, 2, 2.4); rk(19.5, 0.7, 2.2, 2.4, 1.8, 2.6); rk(0, 12.6, -12, 4.5, 3, 4);
  // portal: stepped frame of dressed blocks, lintel with a bronze keystone
  for (const s of [-1, 1]) {
    k.box('blocks', s * 3.3, 3.2, -1.6, 1.7, 6.4, 2.2); k.box('blocks', s * 4.7, 2.5, -1.2, 1.3, 5.0, 1.8); k.box('stone', s * 3.3, 0.35, -0.3, 2.1, 0.7, 1.2);
    for (let j = 0; j < 4; j++) k.box('ember', s * 3.3, 1.5 + j * 1.15, -0.48, 0.5 - (j % 2) * 0.22, 0.12, 0.04, { solid: false });
    k.box('bronze', s * 3.3, 6.5, -1.6, 1.9, 0.22, 2.4, { solid: false });
  }
  k.box('blocks', 0, 7.3, -1.6, 9.2, 1.6, 2.3); k.box('stone', 0, 8.35, -1.7, 10.4, 0.5, 2.6, { solid: false }); k.box('bronze', 0, 7.3, -0.42, 1.5, 1.2, 0.14, { solid: false }); k.box('ember', 0, 7.3, -0.34, 0.16, 0.8, 0.04, { solid: false }); k.box('ember', 0, 7.3, -0.34, 0.8, 0.16, 0.04, { solid: false });
  k.box('black', 0, 3.2, -4.4, 5.4, 6.6, 3.4); k.box('blocks', 0, 4, -5.2, 12, 9, 4.6);
  // bronze leaves, ajar; the gap glows
  k.box('bronze', -1.32, 3.2, -1.9, 2.5, 6.3, 0.22, { yaw: 0.16 }); k.box('bronze', 1.32, 3.2, -1.9, 2.5, 6.3, 0.22, { yaw: -0.16 });
  for (const s of [-1, 1]) for (let j = 0; j < 3; j++) { k.box('rust', s * 1.35, 1.2 + j * 2.0, -1.72, 2.3, 0.2, 0.08, { yaw: -s * 0.16, solid: false }); k.log('plate', s * 0.5, 1.2 + j * 2.0, -1.62, s * 0.5, 1.2 + j * 2.0, -1.5, 0.1, { seg: 8 }); }
  k.box('ember', 0, 3.2, -2.25, 0.14, 6.2, 0.05, { solid: false }); k.lamp(0, 2.4, -0.8, 0xff7a30, 16, 16, 0.12);
  // approach: three broad steps, rune posts, braziers, rails running out to a tipped ore cart
  k.box('floor', 0, 0.42, 0.9, 8.6, 0.28, 2.6); k.box('floor', 0, 0.2, 2.6, 10.2, 0.28, 2.2); k.box('floor', 0, 0.02, 4.4, 11.6, 0.24, 2.2);
  for (const s of [-1, 1]) {
    k.log('rust', s * 5.3, 0, 3.2, s * 5.3, 1.2, 3.2, 0.16, { seg: 8, r2: 0.3 }); k.log('rust', s * 5.3, 1.2, 3.2, s * 5.3, 1.5, 3.2, 0.62, { seg: 10, r2: 0.74 }); k.box('ember', s * 5.3, 1.5, 3.2, 0.9, 0.06, 0.9, { solid: false });
    const w = W(k, s * 5.3, 1.6, 3.2); k.fires.push({ x: w.x, y: w.y, z: w.z, size: 0.9 }); k.lamp(s * 5.3, 2.2, 3.2, 0xff8038, 15, 17, 0.3);
    k.box('stone', s * 6.8, 1.5, 8.5, 1.1, 3.0, 1.1); k.box('bronze', s * 6.8, 3.1, 8.5, 1.3, 0.2, 1.3, { solid: false }); k.box('ember', s * 6.8, 1.9, 9.07, 0.12, 0.9, 0.04, { solid: false });
    k.beam('rust', s * 0.55, 0.2, 5.4, s * 0.55, 0.06, 16, 0.07, 0.1);
  }
  for (let i = 0; i < 9; i++) k.box('dark', 0, 0.04, 6 + i * 1.2, 1.7, 0.08, 0.2, { yaw: (rnd() - 0.5) * 0.1, solid: false });
  k.box('rust', 4.6, 0.5, 12.6, 1.3, 0.9, 2.1, { roll: 0.5, yaw: 0.4 }); k.log('plate', 4.2, 0.3, 12.0, 4.3, 0.3, 11.9, 0.27, { seg: 10 }); // (the cart lay on the trail in) crate(k, -3.2, 0, 11, 0.8, 0.3);
  k.anchor('gate_lock#1', -4.9, 2.4);
  const o = W(k, 0, 0.6, 1.2);
  addDoor({ id: 'gate_outside', x: o.x, y: o.y, z: o.z, yaw: yaw + Math.PI, r: 3.2, label: 'Enter Brakkenhold', to: 'gate_inside', lock: 'gate_lock', lockedLabel: 'The gate is sealed' });
  lamps.add(k.lamps, k.fires, k.smokes);
  return [k.finish(physics, 'gate'), rocks(physics, R, 'gate-crag')];
}

/** The Maw: a sinkhole ringed by broken rock, a hoist frame and a rope going down into the dark. */
function maw(physics: Physics, lamps: Lamps): THREE.Object3D[] {
  const p = poi('maw'); const y = groundHeight(p.x, p.z); const k = new Kit(p.x, y, p.z, -0.65); // the gap in the rocks faces the trail in
  const R: Rock[] = [];
  for (let i = 0; i < 11; i++) { if (i === 2 || i === 3) continue; const a = (i / 11) * 6.283; const r = 7.2 + rnd() * 1.2; const w = W(k, Math.sin(a) * r, 0, Math.cos(a) * r); const s = 1.8 + rnd() * 1.6; R.push({ x: w.x, y: groundHeight(w.x, w.z) + s * 0.35, z: w.z, sx: s * 1.2, sy: s, sz: s * 1.1 }); }
  k.log('black', 0, -0.4, 0, 0, 0.1, 0, 5.6, { seg: 22, solid: false }); k.log('stone', 0, -0.3, 0, 0, 0.16, 0, 6.4, { seg: 22, r2: 5.7, solid: false });
  for (let i = 0; i < 14; i++) { const a = rnd() * 6.283, r = 5.2 + rnd() * 1.2; const w = 0.8 + rnd(), h = 0.5 + rnd() * 0.5, d = 0.8 + rnd(), yaw = rnd() * 3, roll = (rnd() - 0.5) * 0.5; k.menhir('rock', Math.sin(a) * r, 0.2 - h / 2, Math.cos(a) * r, w * 1.15, h * 1.2, d * 1.15, { yaw, roll, dome: true, draws: 2, solid: false }); }   // (rubble, not crates of rock)
  { const c = k.world(0, 0.6, 0); physics.label = 'maw:pit'; physics.addCylinder(c.x, c.y, c.z, 0.8, 5.5, 'stone'); physics.label = ''; } // the pit, round as its rim is drawn
  // hoist: A-frames, a windlass, rope into the pit, lantern
  for (const s of [-1, 1]) { k.log('logs', s * 6.6, 0, -1.2, s * 0.4, 6.2, 0, 0.15, { seg: 7 }); k.log('logs', s * 6.6, 0, 1.2, s * 0.4, 6.2, 0, 0.15, { seg: 7 }); }
  k.log('logs', -1, 6.1, 0, 1, 6.1, 0, 0.2, { seg: 8 }); k.log('rope', 0, 6.0, 0, 0, 0.1, 0, 0.035, { seg: 5 }); k.lantern(0.5, 5.2, 0, { intensity: 9, dist: 13 });
  k.log('old', 6.2, 0.6, -2.6, 6.2, 0.6, -1.4, 0.4, { seg: 10 }); k.log('rust', 6.2, 0.6, -2.9, 6.2, 0.6, -2.6, 0.5, { seg: 8 }); crate(k, -7.6, 0, 0.6, 0.8, 0.5); barrel(k, -7.4, 0, 2.0, 0.9); // (on the far side from the trail in)
  // the door's yaw is the way one climbing out faces: out of the gap, away from the pit (lane N: it faced the pit)
  const a = (2.5 / 11) * 6.283; const o = W(k, Math.sin(a) * 6.3, 0.3, Math.cos(a) * 6.3);
  addDoor({ id: 'maw_outside', x: o.x, y: groundHeight(o.x, o.z), z: o.z, yaw: Math.atan2(-(o.x - p.x), -(o.z - p.z)), r: 2.6, label: 'Climb down into the Maw', to: 'maw_inside' });
  lamps.add(k.lamps, k.fires, k.smokes);
  return [k.finish(physics, 'maw'), rocks(physics, R, 'maw-rocks')];
}

/** The root door: two buttress roots lean into an arch over a slab of sealed heartwood veined with amber. */
function rootDoor(physics: Physics, lamps: Lamps, roots: number[]): THREE.Group {
  // stand in the widest gap between two great roots on the south side
  const ang: number[] = []; for (let i = 8; i < roots.length; i += 40) ang.push(Math.atan2(roots[i], roots[i + 2]));
  ang.sort((p, q) => p - q); let a = 0.24, best = 1e9;
  for (let i = 0; i < ang.length; i++) { const p = ang[i], q = i + 1 < ang.length ? ang[i + 1] : ang[0] + 6.283; const mid = (p + q) / 2; const wrapped = wrapAngle(mid); const score = Math.abs(wrapped) - (q - p) * 0.8; if (score < best) { best = score; a = wrapped; } }
  const R0 = 27.6; const cx = Math.sin(a) * R0, cz = Math.cos(a) * R0; const y = groundHeight(cx + Math.sin(a) * 2, cz + Math.cos(a) * 2); const k = new Kit(cx, y, cz, a);
  for (const s of [-1, 1]) {
    k.log('bark', s * 5.2, -1, 3.6, s * 3.4, 4.2, 0.6, 1.25, { seg: 10, r2: 0.95, solid: true }); k.log('bark', s * 3.4, 4.2, 0.6, s * 0.6, 8.2, -0.8, 0.95, { seg: 10, r2: 0.75 });
    
  }
  k.log('bark', -1.2, 8.2, -0.8, 1.2, 8.2, -0.8, 0.8, { seg: 10 });
  k.box('dark', 0, 3.6, -3.6, 6.4, 7.8, 5.2); k.box('black', 0, 3.4, -0.96, 4.6, 6.6, 0.1, { solid: false });
  // veins: a branching crack of amber up the slab, and a ring seal at chest height
  const vein = (x0: number, y0: number, x1: number, y1: number, w: number) => k.beam('ember', x0, y0, -0.88, x1, y1, -0.88, 0.03, w);
  vein(0, 0.2, 0.25, 2.2, 0.09); vein(0.25, 2.2, -0.2, 4.0, 0.08); vein(-0.2, 4.0, 0.3, 6.4, 0.07); vein(0.25, 2.2, 1.3, 3.4, 0.05); vein(1.3, 3.4, 1.7, 5.2, 0.04); vein(-0.2, 4.0, -1.4, 4.9, 0.05); vein(-1.4, 4.9, -1.8, 6.2, 0.035); vein(0, 1.2, -1.2, 1.9, 0.04);
  k.log('bark', 0, 2.6, -0.95, 0, 2.6, -0.8, 0.85, { seg: 16 }); k.log('ember', 0, 2.6, -0.84, 0, 2.6, -0.76, 0.6, { seg: 16 }); k.log('dark', 0, 2.6, -0.8, 0, 2.6, -0.72, 0.46, { seg: 12 });
  k.lamp(0, 3, 1.2, 0xffa040, 14, 16, 0.1);
  for (let i = 0; i < 4; i++) k.log('bark', -3.2, 0.1 + i * 0.02, 2 + i * 1.3, 3.2, 0.14, 2.2 + i * 1.3, 0.3 - i * 0.03, { seg: 7 });
  k.anchor('rootdoor_seal#1', 2.5, 1.9);
  const o = k.world(0, 0, 3.4);
  addDoor({ id: 'root_outside', x: o.x, y: groundHeight(o.x, o.z), z: o.z, yaw: a + Math.PI, r: 3.2, label: 'Enter the Heartwood', to: 'root_inside', lock: 'rootdoor_seal', lockedLabel: 'The root door is sealed' });
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'rootdoor');
}

/** Whisper Lift landing: a pale ring dais with moon lanterns and two slender pylons. */
function liftBase(physics: Physics, lamps: Lamps): THREE.Group {
  const p = poi('liftbase'); const y = groundHeight(p.x, p.z); const k = new Kit(p.x, y, p.z, 0.6);
  k.log('pale', 0, -0.5, 0, 0, 0.12, 0, 5.2, { seg: 24, solid: false }); k.log('stone', 0, -0.5, 0, 0, 0.04, 0, 5.9, { seg: 24, solid: false }); k.collider(0, -0.2, 0, 9.4, 0.6, 9.4, 'wood');
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.52; const x = Math.sin(a) * 5.0, z = Math.cos(a) * 5.0; k.log('pale', x, 0, z, x * 0.96, 2.4, z * 0.96, 0.07, { seg: 6, r2: 0.045 }); k.lantern(x * 0.96, 2.55, z * 0.96, { color: 0x9fe8ff, intensity: 8, dist: 12, mat: 'moon', size: 0.16 }); }
  for (const s of [-1, 1]) { k.log('pale', s * 3.2, 0, -4.6, s * 2.6, 11, -4.2, 0.2, { seg: 8, r2: 0.08, solid: true }); k.box('moon', s * 2.6, 11.2, -4.2, 0.22, 0.5, 0.22, { solid: false }); k.rope(s * 2.6, 10.8, -4.2, 0, 9.4, -3.6, 0.5, 0.02); }
  for (let i = 0; i < 8; i++) { const a = i * 0.785; k.box('moon', Math.sin(a) * 3.4, 0.14, Math.cos(a) * 3.4, 0.5, 0.02, 0.07, { yaw: a, solid: false }); }
  bench(k, -6.4, 0, 2, 1.2, 1.8);
  k.anchor('npc:lifttender', 3.9, 3.4);
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'liftbase');
}

/** Mossfall: boulders round the plunge pool, a fallen fir across the outflow, standing mist. */
function mossfall(physics: Physics, lamps: Lamps): THREE.Object3D[] {
  const [bx, bz, by] = WATERFALL.bottom, [tx, tz, ty] = WATERFALL.top; const R: Rock[] = [];
  const dx = bx - tx, dz = bz - tz; const l = Math.hypot(dx, dz); const ux = dx / l, uz = dz / l, px = -uz, pz = ux;
  for (let i = 0; i < 12; i++) { const s = i % 2 ? 1 : -1; const t = Math.floor(i / 2) / 5; const along = -3 + t * 17, side = s * (6.5 + rnd() * 3.5 - t * 1.2); const x = bx + ux * along + px * side, z = bz + uz * along + pz * side; const sc = 1.6 + rnd() * 2.6 * (1 - t * 0.5); R.push({ x, y: Math.max(groundHeight(x, z), by) + sc * 0.3, z, sx: sc * 1.2, sy: sc, sz: sc * 1.15 }); }
  for (const s of [-1, 1]) for (let j = 0; j < 3; j++) { const x = tx + px * s * (5.5 + j * 1.4) + ux * (1 + j * 2.2), z = tz + pz * s * (5.5 + j * 1.4) + uz * (1 + j * 2.2); const hgt = by + (ty - by) * (0.85 - j * 0.3); R.push({ x, y: hgt, z, sx: 3.6, sy: 5 + j, sz: 3.4 }); }
  const k = new Kit(bx + ux * 13, by, bz + uz * 13, Math.atan2(ux, uz));
  k.log('bark', -8.5, 2.2, 0.4, 8, 1.1, -0.6, 0.62, { seg: 10, r2: 0.4, solid: true }); for (let i = 0; i < 7; i++) { const t = -6 + i * 2; k.log('bark', t, 1.9 - i * 0.07, 0.2, t + 0.6, 3.2 + rnd(), 1.2 * (i % 2 ? 1 : -1), 0.07, { seg: 5, r2: 0.02 }); }
  bench(k, 11.5, groundHeight(k.world(11.5, 0, 6).x, k.world(11.5, 0, 6).z) - by, 6, 2.4, 1.8); k.lantern(10.4, groundHeight(k.world(10.4, 0, 5).x, k.world(10.4, 0, 5).z) - by + 0.2, 5, { intensity: 8, dist: 11, size: 0.14 });
  lamps.add(k.lamps, [], [{ x: bx, y: by + 1.2, z: bz, size: 2.6 }, { x: bx + ux * 3, y: by + 0.8, z: bz + uz * 3, size: 2.2 }, { x: bx - ux * 1.5 + px * 2, y: by + 2.5, z: bz - uz * 1.5 + pz * 2, size: 2.4 }]);
  return [k.finish(physics, 'mossfall'), rocks(physics, R, 'mossfall-rocks')];
}

/** A hunters' camp the Hush took: slashed tents, a cold ring of stones, pale fungus on everything. */
function lostCamp(physics: Physics, lamps: Lamps): THREE.Group {
  const p = poi('camp2'); const y = groundHeight(p.x, p.z); const k = new Kit(p.x, y, p.z, 1.1); const gy = (x: number, z: number) => { const w = k.world(x, 0, z); return groundHeight(w.x, w.z) - y; };
  for (let i = 0; i < 9; i++) { const a = i * 0.7; k.menhir('rock', Math.sin(a) * 1.1, -0.04, Math.cos(a) * 1.1, 0.46, 0.3, 0.4, { yaw: a, dome: true, draws: 2, solid: false }); }
  k.log('char', -0.6, 0.12, -0.2, 0.7, 0.16, 0.3, 0.09, { seg: 5 }); k.log('char', 0.1, 0.12, -0.7, -0.2, 0.2, 0.6, 0.08, { seg: 5 });
  k.tent(5, gy(5, 2), 2, 3, 3.8, 2.1, 0.6, 'hide'); k.tent(-4.8, gy(-4.8, -3), -3, 3, 3.6, 2.0, 2.4, 'canvas');
  // a third tent, collapsed
  k.quad('canvas', [[-2, 0.15, 5], [1.6, 0.5, 5.6], [1.9, 0.2, 8.4], [-1.8, 0.1, 8]], true); k.log('old', -2.2, 0.1, 6.4, 2.2, 0.9, 7, 0.05, { seg: 5 });
  for (let i = 0; i < 26; i++) { const a = rnd() * 6.283, r = 2 + rnd() * 8; const x = Math.sin(a) * r, z = Math.cos(a) * r; const h = 0.12 + rnd() * 0.3; const g = gy(x, z), cr = 0.05 + rnd() * 0.055;
    // a Hush cap: a pale dome on a thin stem, lit only in its gills (a flat lit hexagon read as a plastic lid)
    k.log('pale', x, g, z, x + 0.01, g + h, z, 0.013, { seg: 5, r2: 0.01 }); k.log('moon', x, g + h - 0.012, z, x, g + h - 0.004, z, cr * 0.5, { seg: 9, r2: cr * 0.92 });
    k.log('pale', x, g + h - 0.004, z, x, g + h + 0.024, z, cr, { seg: 9, r2: cr * 0.74 }); k.log('pale', x, g + h + 0.024, z, x, g + h + 0.05, z, cr * 0.74, { seg: 9, r2: cr * 0.16 }); }
  crate(k, 1.2, gy(1.2, -8.5), -8.5, 0.8, 0.4); crate(k, 0.2, gy(0.2, -8.8), -8.8, 0.6, 1.0); // (clear of the ring road) barrel(k, -6.6, gy(-6.6, 2.4), 2.4);
  k.box('old', -1.5, 0.5, -7, 1.6, 0.12, 3.2, { roll: 0.3 }); k.log('dark', -2.5, 0.5, -6, -2.6, 0.5, -6, 0.5, { seg: 12 });
  k.lamp(0, 1.2, 0, 0x7fe8ff, 6, 12, 0.05); k.lamp(5, 1.4, 2, 0x7fe8ff, 5, 9, 0.05);
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'camp2');
}

/** Crag zipline: from the arm on the lookout's south rail down over the treetops to a landing post on the sawmill road. */
function zipline(physics: Physics): THREE.Group {
  const top = groundHeight(CRAG.x, CRAG.z) + 20.8; const s = [CRAG.x - 1.5, top, CRAG.z + 6.3],   // (a full metre clear of the south rail: at 5.65 the rider began inside its box and the camera had to cut)
 e = [-169, groundHeight(-169, 10) + 0.6, 10]; const sag = 4, n = 28;
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t - Math.sin(t * Math.PI) * sag, s[2] + (e[2] - s[2]) * t]); }
  RIDE_PATHS.zip_crag = pts;
  const k = new Kit(0, 0, 0, 0); const H = 2.56;
  for (let i = 0; i < n; i++) k.log('black', pts[i][0], pts[i][1] + H, pts[i][2], pts[i + 1][0], pts[i + 1][1] + H, pts[i + 1][2], 0.022, { seg: 4 });
  // landing: A-frame post, a padded stop, a lantern
  const gx = e[0], gz = e[2], g0 = groundHeight(gx, gz);
  k.log('logs', gx - 1.6, g0 - 0.3, gz + 2.6, gx, e[1] + H + 0.3, gz + 1.2, 0.16, { seg: 7, solid: true }); k.log('logs', gx + 1.6, g0 - 0.3, gz + 2.6, gx, e[1] + H + 0.3, gz + 1.2, 0.16, { seg: 7, solid: true });
  k.log('black', pts[n][0], pts[n][1] + H, pts[n][2], gx, e[1] + H + 0.2, gz + 1.2, 0.022, { seg: 4 }); for (let r = 0; r < 5; r++) { const yy = g0 + 0.24 + r * 0.42, w = 0.82 - r * 0.05, ox = (r % 2 ? 0.07 : -0.05); k.log(r % 2 ? 'canvas' : 'hide', gx - w + ox, yy, gz + 1.75, gx + w + ox, yy + 0.02, gz + 1.75, 0.25, { seg: 8, solid: false }); }
  for (const sx of [-0.45, 0.45]) k.rope(gx + sx, g0 + 2.2, gz + 1.48, gx + sx, g0 + 0.1, gz + 1.48, 0.02, 0.018);
  k.beam('logs', gx - 1.15, g0 + 1.25, gz + 2.02, gx + 1.15, g0 + 1.25, gz + 2.02, 0.12, 0.12, { solid: false });
  k.beam('old', gx, e[1] + H + 0.1, gz + 1.2, gx + 0.7, e[1] + H + 0.22, gz + 1.2, 0.06, 0.06, { solid: false }); k.log('rust', gx + 0.66, e[1] + H + 0.18, gz + 1.2, gx + 0.66, e[1] + H - 0.12, gz + 1.2, 0.008, { seg: 4, solid: false });
  k.lantern(gx + 0.66, e[1] + H - 0.26, gz + 1.2, { intensity: 8, dist: 11, size: 0.14 });
  k.anchor('zip_anchor#1', CRAG.x - 4.3, CRAG.z + 3.3, top);
  return k.finish(physics, 'zipline');
}

export function buildSites3(physics: Physics, lamps: Lamps, roots: number[]): THREE.Group {
  const g = new THREE.Group(); g.name = 'sites3';
  g.add(...gate(physics, lamps), ...maw(physics, lamps), rootDoor(physics, lamps, roots), liftBase(physics, lamps), ...mossfall(physics, lamps), lostCamp(physics, lamps), zipline(physics));
  return g;
}
