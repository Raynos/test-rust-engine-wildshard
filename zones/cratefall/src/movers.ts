// What moves in Cratefall, as plain loops. The room's own code sets each pose and this reads it back, so nothing here repeats its numbers.
// Doors, gates, the express lift and the wagon crane wait at their first stop: they are switches, and nobody is here to throw them.
import { travel } from './travel.ts';
import { Box3, Group, Matrix4, Quaternion, Vector3, type BufferGeometry, type InstancedMesh, type Mesh, type Object3D } from 'three';
import { far, solid, type Space, type Zone } from '@engine2/sdk';
import { rng } from './chance.ts';
import type { buildRoom } from './build-room.ts';
import type { Place } from './convert.ts';

type Room = Awaited<ReturnType<typeof buildRoom>>;
/** Something the room moves, taken out of the still world: `root` is the room's object, `from` where it stood. */
interface Held { root: Object3D; group: Group; from: Matrix4; over: Held | null }
const ONE = new Vector3(1, 1, 1), within = (o: Object3D | null, root: Object3D): boolean => { for (; o; o = o.parent) if (o === root) return true; return false; };
/** Where an object is and how it is turned, without its size. */
const rigid = (o: Object3D): Matrix4 => { const p = new Vector3(), q = new Quaternion(); o.updateWorldMatrix(true, false); o.matrixWorld.decompose(p, q, new Vector3()); return new Matrix4().compose(p, q, ONE); };
const TAU = Math.PI * 2, clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));

/** The shapes of the eleven decks that carry people: three sliders, the course lift, two orbiting decks, the vault's shuttles and its two lifts. */
export function rides(room: Room): Set<number> {
  const list = room.movers.list as any[], express = (room.game as any).systems.find((s: any) => 'liftDrives' in s)?.express, lift = list.find((m) => m.obj.position.distanceTo(new Vector3(-78.9, 3.5, 99.6)) < 6);
  const all = new Set<number>([...[0, 1, 2, 3, 26, 27, 28, 30, 31].map((i) => list[i]), lift, express].map((m) => m.collider.handle)); if (all.size !== 11) throw new Error(`cratefall: ${all.size} decks instead of 11`); return all;
}

export function movers(zone: Zone, places: Record<Place, Space>, room: Room, loose: Map<Object3D, Object3D>, dress: (g: BufferGeometry, at: Place) => Mesh[]): string[] {
  const game = room.game as any, list = room.movers.list as any[], taken = new Set<Object3D>(), told: string[] = [];
  const system = (has: string): any => { const s = game.systems.find((q: any) => has in q); if (!s) throw new Error(`cratefall: no system has ${has}`); return s; };
  /** Takes everything drawn for `root`, but not what hangs from `but`, which moves by itself. */
  const hold = (root: Object3D, over: Held | null = null, but: readonly Object3D[] = [], firm = false): Held => {
    const from = rigid(root), group = new Group(), back = from.clone().invert();
    group.applyMatrix4(over ? over.from.clone().invert().multiply(from) : from);
    for (const [mesh, of] of loose) if (!taken.has(mesh) && within(of, root) && !but.some((b) => within(of, b))) { taken.add(mesh); mesh.removeFromParent(); mesh.applyMatrix4(back); if (firm) solid(mesh, { surface: 'metal' }); if (travel.on && from.elements[13] < -30) far(mesh, 'none'); group.add(mesh); }     // (under the yard: a mover may not be told where to leave)
    minor(group);
    if (over) over.group.add(group);
    if (!group.children.length && !but.length) throw new Error(`cratefall: nothing is drawn for ${root.name || 'a mover'}`);
    return { root, group, from, over };
  };
  const poseOf = (h: Held, o: Object3D): void => { const m = rigid(h.root); if (h.over) m.premultiply(rigid(h.over.root).invert()); m.decompose(o.position, o.quaternion, new Vector3()); };
  /** A loop: `at` puts the room's objects where they are after so many seconds. */
  const track = (space: Space, name: string, h: Held, seconds: number, samples: number, at: (seconds: number) => void): void => { space.mover(name, h.group, { seconds, samples, pose: (t, o) => { at(t * seconds); poseOf(h, o); } }); at(0); told.push(`${name}: ${seconds.toFixed(1)} s`); };
  /** Poses the room can't be asked for out of order are played once and kept. */
  const record = (held: Held[], seconds: number, samples: number, step: (dt: number) => void): ((h: Held) => (t: number, o: Object3D) => void) => {
    const kept = new Map(held.map((h) => [h, [] as { p: Vector3; q: Quaternion }[]])), o = new Group();
    for (let i = 0; i <= samples; i++) { if (i) step(seconds / samples); for (const h of held) { poseOf(h, o); kept.get(h)!.push({ p: o.position.clone(), q: o.quaternion.clone() }); } }
    return (h) => (t, into) => { const f = kept.get(h)![Math.round(t * samples) % samples]; into.position.copy(f.p); into.quaternion.copy(f.q); };
  };
  const put = (m: any) => (t: number): void => { const turn = m.path(t, m.obj.position); if (turn !== undefined) m.obj.rotation.y = turn; };
  const near = (x: number, y: number, z: number): any => list.find((m) => m.obj.position.distanceTo(new Vector3(x, y, z)) < 6) ?? (() => { throw new Error(`cratefall: no mover near ${x}, ${y}, ${z}`); })();

  // ---- the Movers Run: three sliders, the lift on its three rams, and two decks that go round the hub
  for (const [i, w] of [1.15, 1.4, 1.25].entries()) { const m = list[26 + i]; track(zone, `slider ${i + 1}`, hold(m.obj, null, [], true), TAU / w, 48, put(m)); }
  const lift = near(-78.9, 3.5, 99.6), rams = room.scene.children.filter((o) => o !== lift.obj && Math.hypot(o.position.x + 78.9, o.position.z - 99.6) < .05 && o.position.y < 3.2 && (o as Mesh).isMesh).slice(1);
  const deck = hold(lift.obj, null, [], true); for (const [i, r] of rams.entries()) track(zone, `lift ram ${i + 2}`, hold(r), 7.5, 75, put(lift));
  track(zone, 'course lift', deck, 7.5, 75, put(lift));
  const round = TAU / .62, arms = room.scene.children.find((o) => (o as Mesh).isMesh && Math.hypot(o.position.x + 83.6, o.position.z - 107) < .01)!;
  for (const i of [30, 31]) track(zone, `orbiting deck ${i - 29}`, hold(list[i].obj, null, [], true), round, 72, put(list[i]));
  arms.rotation.y = Math.PI; track(zone, 'the hub’s arms', hold(arms), round, 72, (t) => { arms.rotation.y = t * .62 + Math.PI; });

  // ---- the vault's three shuttles and its gallery lift with the pinion that climbs the rack
  for (const [i, seconds] of [[0, 7], [2, 9], [3, 9]]) track(places.vault, `vault shuttle ${i ? i : 1}`, hold(list[i].obj, null, [], true), seconds, 90, put(list[i]));
  const vault = system('liftDrives'), gallery = list[1], pinion = gallery.obj.children.at(-1), drive = (t: number): void => { put(gallery)(t); vault.liftDrives[0](-70); };
  drive(0); { const h = hold(gallery.obj, null, [pinion], true), p = hold(pinion, h); track(places.vault, 'gallery lift', h, 8, 80, drive); places.vault.mover('gallery lift’s pinion', p.group, { seconds: 8, samples: 160, pose: (t, o) => { drive(t * 8); poseOf(p, o); } }); drive(0); }
  { const e = vault.express, at = put(e); at(0); vault.liftDrives[1](-70); const h = hold(e.obj, null, [], true), low = h.group.position.toArray(), high: [number, number, number] = [low[0], low[1] + 8.7, low[2]]; places.vault.mover('express lift', h.group, { kind: 'switch', seconds: 2.7, ease: 'smooth', stops: [{ position: low }, { position: high }] }); }

  // ---- the two rope bridges: nineteen planks that sway behind one another
  const sway = TAU / .3;      // (0.9 and 2.1 turns a second meet again after three and seven rounds)
  for (let i = 7; i < 26; i++) track(zone, `rope bridge ${i < 16 ? 1 : 2} plank ${i < 16 ? i - 6 : i - 15}`, hold(list[i].obj, null, [], true), sway, 147, put(list[i]));

  // ---- the Mainspring over the fountain: the brass heavens go round, and the globe turns in them
  const spring = room.scene.getObjectByName('Mainspring')!, orbit = spring.children.flatMap((c) => c.children).find((c) => c.type === 'Group')!, globe = orbit.children.find((c) => c.children.length > 2)!;
  orbit.rotation.set(.39, 0, .38); globe.rotation.y = 0;
  { const h = hold(orbit, null, [globe]), g = hold(globe, h); track(zone, 'the Mainspring', h, TAU / .14, 96, (t) => { orbit.rotation.set(.39, t * .14, .38); }); track(zone, 'the Mainspring’s globe', g, TAU / .22, 48, (t) => { globe.rotation.y = -t * .22; }); }

  // ---- the windmill, the range's moving target, and the shift bell
  const sails = room.scene.getObjectByProperty('uuid', find(room.scene, (o) => (o as Mesh).isMesh && o.parent!.position.distanceTo(new Vector3(-147.7, 13.4, 25.4)) < .3).uuid)!;
  track(zone, 'windmill', hold(sails), TAU / .62, 48, (t) => { sails.rotation.z = -t * .62; });
  const lane = room.scene.children.filter((o) => (o as Mesh).isMesh && Math.abs(o.position.x + 74) < .01 && o.position.z < -109 && o.position.z > -117), z0 = lane[0].position.z, z1 = -109.2;
  for (const [i, o] of lane.entries()) track(zone, i ? 'the target’s carriage' : 'moving target', hold(o), TAU / .9, 48, (t) => { o.position.z = z0 + (z1 - z0) * (.5 - .5 * Math.cos(t * .9)); });
  const bell = system('beaconLit').bell, swing = bell.swing as Object3D, tongue = bell.tongue as Object3D;
  { const h = hold(swing, null, [tongue]), c = hold(tongue, h), SECONDS = 60, N = 480; bell.ring(7, .85); const by = record([h, c], SECONDS, N, (dt) => { for (let i = 0; i < 4; i++) bell.update(dt / 4); });
    zone.mover('shift bell', h.group, { seconds: SECONDS, samples: N, pose: by(h) }); zone.mover('shift bell’s clapper', c.group, { seconds: SECONDS, samples: N, pose: by(c) }); told.push('shift bell: 60 s, rung for the first 7'); }

  // ---- the dock's travelling hoist: 49 s, thirteen poses. Its falls would have to shrink, so they come in two halves that slide past each other
  const hoist = room.scene.getObjectByName('Pallet Docks travelling hoist')!, cart = hoist.children[0], [drumA, drumB, falls, load] = cart.children, run = game.systems.find((s: any) => String(s.update).includes('poses.findIndex'));
  game.player.pos.set(hoist.position.x, 0, hoist.position.z);
  { const h = hold(cart, null, [drumA, drumB, falls, load]), a = hold(drumA, h), b = hold(drumB, h), l = hold(load, h, [], true), fixed = hold(falls, h), ropes = fixed.group.children.splice(0) as Mesh[];
    for (const r of ropes) { const [top, low] = halves(r); fixed.group.add(top); l.group.add(low); }
    const by = record([h, a, b, l], 49, 196, (dt) => run.update(dt));
    for (const [n, q] of [['dock hoist', h], ['dock hoist’s first drum', a], ['dock hoist’s second drum', b], ['dock hoist’s freight', l]] as const) zone.mover(n, q.group, { seconds: 49, samples: 196, pose: by(q) }); told.push('dock hoist: 49 s'); }

  /** Something that waits for a hand. Nobody works it in the travel version, so there it just stands at its first stop. */
  const waiting = (name: string, h: Held, seconds: number, ease: 'smooth' | 'linear', stops: { position?: [number, number, number]; rotation?: Quaternion }[]): void => {
    if (!travel.on) { zone.mover(name, h.group, { kind: 'switch', seconds, ease, stops }); return; }
    const { position, rotation } = stops[0]; if (position) h.group.position.set(...position); if (rotation) h.group.quaternion.copy(rotation); if (!h.over) zone.add(h.group);
  };
  // ---- what waits: the vault's doors, the gates between the bands, the arena's door, and the wagon crane
  for (const [i, d] of (vault.doors as any[]).entries()) for (const [k, leaf] of (d.mesh.children as Object3D[]).entries()) { const h = hold(leaf, null, [], true), p = h.group.position; places.vault.mover(`vault door ${i + 1} ${k ? 'right' : 'left'}`, h.group, { kind: 'switch', seconds: .9, ease: 'smooth', stops: waits([{ position: p.toArray() }, { position: [p.x + (k ? 1 : -1) * (d.half + .12), p.y, p.z] }]) }); }
  for (const frame of room.scene.children.filter((o) => o.name.startsWith('Freight gate '))) {
    const [blade, , drums] = frame.children.slice(-3), h = hold(blade, null, [], true), w = hold(drums), p = h.group.position, up = 5.25 - blade.position.y; if (up < .1) continue;
    waiting(frame.name.toLowerCase(), h, 1.6, 'smooth', waits([{ position: p.toArray() }, { position: [p.x, p.y + up, p.z] }]));
    const q = w.group.quaternion.clone(), stops = Array.from({ length: 9 }, (_, i) => ({ rotation: q.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -up * i / 8 / .29)) }));
    waiting(`${frame.name.toLowerCase()}’s drums`, w, 1.6 / 8, 'linear', waits(stops));
  }
  const crane = room.scene.getObjectByName('North Road wheel crane')!, jib = crane.children[0], part = (n: string): Object3D => jib.children.find((c) => c.name === n)!, tyres = part('Wheel tyres and lifting skid');
  { const h = hold(jib, null, [tyres], true), l = hold(tyres, h, [], true), turn = h.group.quaternion.clone(), p = l.group.position.toArray(), spin = (a: number): Quaternion => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), a - 1.17).multiply(turn);
    waiting('wagon crane', h, 4.4, 'smooth', [{ rotation: spin(1.17) }, { rotation: spin(1.49) }]);
    waiting('wagon crane’s tyres', l, 5.6, 'smooth', [29.2, 1.48, 5.8, .88].map((y) => ({ position: [p[0], y, p[2]] as [number, number, number] }))); }
  told.push(`${vault.doors.length * 2} vault door leaves, the gates, the express lift and the wagon crane wait at their first stop`);

  // ---- the air: the freighter goes round over the yards and lets its crates fall; nine drones fly between the landmarks
  air(zone, room, dress, told);
  return told;
}
/** What moves can't be told where to leave: it goes by 500 m or stays. So in the travel version only what is two pixels wide by then goes. */
function minor(group: Object3D): void { group.updateMatrixWorld(true); const b = new Box3().setFromObject(group); if (!b.isEmpty() && b.max.distanceTo(b.min) < (travel.on ? .6 : 3)) far(group, 'none'); }
const find = (from: Object3D, is: (o: Object3D) => boolean): Object3D => { let hit: Object3D | null = null; from.traverse((o) => { if (!hit && is(o)) hit = o; }); if (!hit) throw new Error('cratefall: a moving part is gone'); return hit; };
/** The four pairs of ropes as two sets: the upper half stays with the trolley, the lower rides with the load, and they overlap a little. */
function halves(ropes: Mesh): [Mesh, Mesh] {
  const P = ropes.geometry.attributes.position, which = (i: number): string => `${P.getX(i) > 0} ${P.getZ(i) > 0} ${Math.abs(P.getX(i)) > .76}`, ends = new Map<string, number[]>(); let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < P.count; i++) { lo = Math.min(lo, P.getY(i)); hi = Math.max(hi, P.getY(i)); }
  for (let i = 0; i < P.count; i++) { const e = ends.get(which(i)) ?? Array(8).fill(0), k = P.getY(i) > hi - .1 ? 4 : P.getY(i) < lo + .1 ? 0 : -1; if (k >= 0) [P.getX(i), P.getY(i), P.getZ(i), 1].forEach((v, j) => { e[k + j] += v; }); ends.set(which(i), e); }
  const part = (from: number, to: number): Mesh => {
    const m = ropes.clone(), g = (m.geometry = ropes.geometry.clone()), Q = g.attributes.position;
    for (let i = 0; i < Q.count; i++) { const e = ends.get(which(i))!, t = (P.getY(i) - lo) / (hi - lo), by = from + t * (to - from) - t, d = [0, 1, 2].map((j) => (e[4 + j] / e[7] - e[j] / e[3]) * by); Q.setXYZ(i, P.getX(i) + d[0], P.getY(i) + d[1], P.getZ(i) + d[2]); }
    return m;
  };
  return [part(.47, 1), part(0, .5)];
}

/** Metres the freighter's round is from its middle, and how it is laid: over the freight yards, inside the zone's own square. */
/** A door's stops: shut first, or open first in the travel version, where nothing is locked. */
const waits = <T>(stops: T[]): T[] => (travel.on ? [...stops].reverse() : stops);
const SHIP = { x: 60, z: 0, straight: 85, r: 105, y: 168, speed: 24 };
export const LAP = (4 * SHIP.straight + TAU * SHIP.r) / SHIP.speed;
/** The middle of its keel after so many seconds, and the way its bow points. */
export function shipAt(t: number): { x: number; y: number; z: number; yaw: number; lean: number } {
  const { straight: L, r } = SHIP, bend = Math.PI * r, whole = 4 * L + 2 * bend; let s = ((t * SHIP.speed) % whole + whole) % whole; const y = SHIP.y + Math.sin(t / LAP * TAU * 2) * 2.5;
  // the bank eases in over the first and last 30 m of each bend
  const lean = (d: number): number => { const e = clamp(Math.min(d, bend - d) / 30 + .5); return e * e * (3 - 2 * e) * .16; }, flat = (d: number): number => { const e = clamp(.5 - d / 30); return e * e * (3 - 2 * e) * .16; };
  if (s < 2 * L) return { x: SHIP.x + r, y, z: SHIP.z - L + s, yaw: 0, lean: flat(Math.min(s, 2 * L - s)) }; s -= 2 * L;
  if (s < bend) { const a = s / r; return { x: SHIP.x + r * Math.cos(a), y, z: SHIP.z + L + r * Math.sin(a), yaw: -a, lean: lean(s) }; } s -= bend;
  if (s < 2 * L) return { x: SHIP.x - r, y, z: SHIP.z + L - s, yaw: -Math.PI, lean: flat(Math.min(s, 2 * L - s)) }; s -= 2 * L;
  const a = s / r; return { x: SHIP.x - r * Math.cos(a), y, z: SHIP.z - L - r * Math.sin(a), yaw: -Math.PI - a, lean: lean(s) };
}
function air(zone: Zone, room: Room, dress: (g: BufferGeometry, at: Place) => Mesh[], told: string[]): void {
  const game = room.game as any, terrain = room.terrain as any, r = rng('air'), named = (n: string): InstancedMesh => room.scene.getObjectByName(n) as InstancedMesh, whole = (n: string, g: BufferGeometry): Group => { const o = new Group(); o.name = n; o.add(...dress(g, 'outside')); return o; };
  const turned = (yaw: number, pitch: number, roll: number, o: Object3D): void => { o.rotation.set(pitch, yaw, roll, 'YXZ'); };
  zone.mover('freighter', whole('freighter', named('traffic-freighter').geometry), { seconds: LAP, samples: 180, pose: (t, o) => { const s = shipAt(t * LAP); o.position.set(s.x, s.y, s.z); turned(s.yaw, 0, s.lean, o); } });
  told.push(`freighter: ${LAP.toFixed(1)} s round, ${(2 * SHIP.r).toFixed(0)} m by ${(2 * (SHIP.straight + SHIP.r)).toFixed(0)} m, ${SHIP.speed} m/s`);
  // each crate rides hidden in the hull, falls 5.4 s, lies there for the rest of the round, and is back aboard for the next
  const FALL = 5.4, crate = named('traffic-crates').geometry;
  for (let i = 0, n = 0; i < 60 && n < 3; i++) {
    const at = (n + .25 + r() * .5) * LAP / 3, s = shipAt(at), ahead = 30 + r() * 25, x = s.x - Math.sin(s.yaw + Math.PI) * ahead + (r() - .5) * 40, z = s.z - Math.cos(s.yaw + Math.PI) * ahead + (r() - .5) * 40;
    if (x < 20 || x > 232 || Math.abs(z) > 232 || terrain.slope(x, z) > .16 || room.physics.world.castRay?.({ origin: { x, y: 60, z }, dir: { x: 0, y: -1, z: 0 } } as never, 60 - terrain.h(x, z) - .6, true)) continue;
    const y = terrain.h(x, z), spin = r() * TAU, tilt = (r() - .5) * .2, turn = (a: number, b: number): Quaternion => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), a).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), b));
    const keys: { at: number; position: [number, number, number]; rotation: Quaternion }[] = [], aboard = (t: number): void => { const p = shipAt(t); keys.push({ at: t / LAP, position: [p.x, p.y - 4, p.z], rotation: turn(p.yaw, 0) }); };
    for (let k = 0; k <= 48; k++) aboard(at * k / 48);
    for (let k = 1; k <= 27; k++) { const u = k / 27, h = 1 - (1 - u) ** 2, v = u ** 1.7, a = shipAt(at); keys.push({ at: (at + FALL * u) / LAP, position: [a.x + (x - a.x) * h, a.y - 4 + (y - a.y + 4) * v, a.z + (z - a.z) * h], rotation: turn(a.yaw + (spin - a.yaw) * h, tilt + (1 - u) * 2 * Math.sin(u * 5)) }); }
    keys.push({ at: 1, position: [x, y, z], rotation: turn(spin, tilt) });
    zone.mover(`falling crate ${++n}`, whole('falling crate', crate), { seconds: LAP, keys, jump: true });
  }
  // way-points over each landmark and the town's depot (the room: vista/traffic.ts); its three beyond the square are left out
  const info = game.dressing.info, nodes: [number, number, number][] = [];
  for (const n of ['L1', 'L2', 'L3', 'L4', 'L5', 'L6']) { const a = info.anchors[n]; if (!a) continue; let top = a.y + 24; for (const l of info.lamps) if (Math.hypot(l.x - a.x, l.z - a.z) < 34) top = Math.max(top, l.y); nodes.push([a.x + 9, top + 9, a.z + 6]); }
  nodes.push([-34, terrain.h(-34, 6) + 30, 6]);
  const drone = named('traffic-drones').geometry;
  for (let i = 0; i < 9; i++) {
    const legs: { a: number[]; b: number[]; m: number[]; dur: number; hold: number }[] = [], start = i % nodes.length; let here = start;
    for (let k = 0; k < 4; k++) {
      let to = start; if (k < 3) do to = Math.floor(r() * nodes.length); while (to === here || (k === 2 && to === start)); if (to === here) break;
      const a = nodes[here], b = nodes[to], d = Math.hypot(b[0] - a[0], b[2] - a[2]), side = (r() - .5) * .44 * d, lim = (v: number): number => clamp(v, -236, 236);
      legs.push({ a, b, m: [lim((a[0] + b[0]) / 2 + (b[2] - a[2]) / d * side), Math.max(a[1], b[1]) + 14 + r() * 22 + d * .05, lim((a[2] + b[2]) / 2 - (b[0] - a[0]) / d * side)], dur: d / (12 + 5 * r()), hold: 2 + 3 * r() }); here = to;
    }
    const total = legs.reduce((s, l) => s + l.dur + l.hold, 0), n = Math.round(total * 2.5), hum = Math.max(1, Math.round(total * 1.9 / TAU)), rock = Math.max(1, Math.round(total * 1.3 / TAU)), frames: { p: Vector3; yaw: number; lean: number }[] = [];
    let yaw = 0; for (let pass = 0; pass < 2; pass++) for (let k = 0; k < n; k++) {      // (the second round starts with the turn the first one ended on)
      let t = k / n * total, j = 0; while (t > legs[j].dur + legs[j].hold && j < legs.length - 1) t -= legs[j].dur + legs[j++].hold;
      const l = legs[j], u = clamp(t / l.dur), e = u * u * (3 - 2 * u), q = 1 - e, p = new Vector3(...[0, 1, 2].map((c) => q * q * l.a[c] + 2 * q * e * l.m[c] + e * e * l.b[c]) as [number, number, number]), go = u > 0 && u < 1;
      if (go) { const want = Math.atan2(2 * q * (l.m[0] - l.a[0]) + 2 * e * (l.b[0] - l.m[0]), 2 * q * (l.m[2] - l.a[2]) + 2 * e * (l.b[2] - l.m[2])); yaw += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * Math.min(1, total / n * 3); }
      if (pass) frames.push({ p, yaw, lean: go ? .2 * Math.sin(u * Math.PI) : 0 });
    }
    const body = whole('cargo drone', drone); for (const m of body.children) m.scale.setScalar(1.35);
    zone.mover(`cargo drone ${i + 1}`, body, { seconds: total, samples: n, pose: (t, o) => { const f = frames[Math.round(t * n) % n]; o.position.copy(f.p); o.position.y += Math.sin(t * TAU * hum) * .5; turned(f.yaw, f.lean, Math.sin(t * TAU * rock) * .05, o); } });
  }
  told.push('nine cargo drones, each on a round of four legs');
}
