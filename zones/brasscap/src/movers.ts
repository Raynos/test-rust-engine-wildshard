// What moves in the zone: the Brasscap & Sorrow goes round its loop as the room runs it; the lifts run by a
// timetable, the mission's door stands open, and the carts, the handcar and the trolleys wait for a rider.
import { BufferAttribute, BufferGeometry, Euler, Group, Matrix4, Mesh, Quaternion, Vector3, type Material, type Object3D } from 'three';
import type { Zone } from '@engine2/sdk';
import { MIDDLE } from '../shaders/common.ts';
import { plume } from './fires.ts';
import { CAGE_H, DOOR, cage, cart, doorLeaf, handcar, trolley } from './rides.ts';
import { HOUSES } from './room/world/houses.ts';
import { trackPath } from './room/world/layout.ts';
import { SHAFTS, galleryPath } from './room/world/mines.ts';
import { LONG_DROP } from './room/world/places/canyon.ts';
import { LONGROPE, PRUITT_LINE } from './room/world/places/crossings.ts';
import { poi } from './room/world/pois.ts';
import { buildBoxcar, buildCaboose, buildCoach, buildFlatcar, buildLoco, buildTender, type VehicleModel } from './room/world/props/rolling.ts';

type P3 = [number, number, number];
/** Seconds: how long a lift waits at a landing, and what setting off and stopping add to each ride. */
const LIFT_WAIT = 8, LIFT_EASE = 3;
const at = (x = 0, y = 0, z = 0, pitch = 0, yaw = 0): Matrix4 => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, 'YXZ')), new Vector3(1, 1, 1));
const mirrored = (m: Matrix4): Matrix4 => m.multiply(new Matrix4().makeScale(-1, 1, 1));

/** Shapes joined into one, with a flat face for every triangle and `tint` in their paint, as the room's shader draws them. */
function joined(parts: readonly (readonly [BufferGeometry, Matrix4?])[], tint: number): BufferGeometry {
  const place: number[] = [], paint: number[] = [], v = new Vector3();
  for (const [from, matrix = new Matrix4()] of parts) {
    const P = from.attributes.position!, C = from.attributes.color!, I = from.index!.array, back = matrix.determinant() < 0;
    for (let t = 0; t < I.length; t += 3) for (const k of back ? [0, 2, 1] : [0, 1, 2]) {
      const i = I[t + k]!; v.fromBufferAttribute(P, i).applyMatrix4(matrix); place.push(v.x, v.y, v.z);
      paint.push(C.getX(i) * tint, C.getY(i) * tint, C.getZ(i) * tint, C.itemSize > 3 ? C.getW(i) : 0);
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(place), 3)); g.setAttribute('color', new BufferAttribute(Float32Array.from(paint), 4));
  g.computeVertexNormals(); g.setIndex(new BufferAttribute(Uint32Array.from({ length: place.length / 3 }, (_, i) => i), 1)); return g;
}

export function movers(zone: Zone, look: Material, heightAt: (x: number, z: number) => number): void {
  const mesh = (name: string, tint: number, ...parts: (readonly [BufferGeometry, Matrix4?])[]): Mesh => { const m = new Mesh(joined(parts, tint), look); m.name = name; return m; };
  const RIDE = .8, holder = (o: Object3D, x: number, y: number, z: number): Group => { const g = new Group(); g.add(o); g.position.set(x - MIDDLE, y - MIDDLE, z - MIDDLE); return g; };

  // ---- the train: eight cars, each a mover on the one loop, sitting on the rail by two points
  const path = trackPath(), CRUISE = 12.8, GAP = .3, seconds = path.length / CRUISE, halt = poi('brasscap_halt')!, p: P3 = [0, 0, 0], q: P3 = [0, 0, 0];
  let haltS = 0, near = Infinity; for (let s = 0; s < path.length; s++) { path.at(s, p); const d = (p[0] - halt.x) ** 2 + (p[2] - halt.z) ** 2; if (d < near) { near = d; haltS = s; } }
  const cars: { m: VehicleModel; front?: number; rear?: number; za?: number; zb?: number }[] = [
    { m: buildLoco(), front: 6.8, rear: -3.45, za: .25, zb: 4.15 }, { m: buildTender() }, { m: buildBoxcar(0x7a2e22, 1) }, { m: buildFlatcar(1) },
    { m: buildCoach(0x2f4a3a, 1) }, { m: buildBoxcar(0x8a6a30, 2) }, { m: buildFlatcar(2) }, { m: buildCaboose() },
  ];
  let behind = 0;
  cars.forEach(({ m, ...c }, n) => {
    const front = c.front ?? m.length / 2, rear = c.rear ?? -m.length / 2, za = c.za ?? rear + 2, zb = c.zb ?? front - 2, origin = haltS + path.length * .55 - behind - front, car = new Group();
    behind += front - rear + GAP;
    car.add(mesh(`train ${n + 1} ${m.kind}`, .82, [m.mesh.geometry]));
    zone.mover(`train ${n + 1} ${m.kind}`, car, { seconds, samples: Math.round(path.length / 2.5), pose: (t, o) => {
      const s = origin + (t % 1) * path.length; path.at(s + za, p); path.at(s + zb, q);
      const dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1;
      o.position.set(p[0] - dx / l * za - MIDDLE, (p[1] + q[1]) / 2 - MIDDLE, p[2] - dz / l * za - MIDDLE); o.rotation.set(0, Math.atan2(dx, dz), 0);
    } });
    if (m.stack) { const over = plume(); over.position.set(...m.stack); car.add(over); }
    // the drivers turn as fast as they roll, and the side rods go round on their pins
    for (const [k, d] of m.drivers.entries()) {
      const wheel = mesh(`driver ${k + 1}`, .82, [d.mesh.geometry]); wheel.position.copy(d.mesh.position); car.add(wheel);
      zone.mover(`driver ${k + 1}`, wheel, { seconds: Math.PI * 2 * d.r / CRUISE, spin: { axis: [1, 0, 0], turns: 1 } });
    }
    for (const [k, r] of m.rods.entries()) {
      const rod = mesh(`rod ${k + 1}`, .82, [r.geometry]), dr = m.drivers[0]!.r; car.add(rod);
      zone.mover(`rod ${k + 1}`, rod, { seconds: Math.PI * 2 * dr / CRUISE, samples: 24, pose: (t, o) => {
        const a = (t % 1) * Math.PI * 2, y = Math.cos(a) * m.crank, z = Math.sin(a) * m.crank; if (k === 0) o.position.set(.93, dr + y, .25 + z); else o.position.set(-.93, dr - z, .25 + y);
      } });
    }
  });

  // ---- the lifts, on a timetable: down with a wait at every landing, up again without one between. In the room they
  // come when called, and a chain hangs across every landing where the cage isn't; here nobody could take it down.
  const lifts = [
    { name: 'the Long Drop', x: LONG_DROP.x, z: LONG_DROP.z, stops: [LONG_DROP.top, LONG_DROP.bottom], open: -1, speed: 17, head: 7.2 },
    { name: 'the Powder Hoist', x: HOUSES.hoist.x, z: HOUSES.hoist.z, stops: [HOUSES.hoist.top, HOUSES.hoist.bottom], open: -1, speed: 15, head: HOUSES.hoist.head as number },
    ...SHAFTS.map((s) => ({ name: s.name, x: s.x, z: s.z, stops: [...s.stops].reverse(), open: 0, speed: s.speed, head: s.open ? 9.2 : 4.6 })),
  ];
  for (const l of lifts) {
    const body = new Group(); body.add(mesh('cage', RIDE, [cage(l.x, l.open, l.head - CAGE_H - .9)]));
    body.position.set(l.x - MIDDLE, l.stops[0]! - MIDDLE, l.z - MIDDLE);
    const way: { at: number; y: number }[] = []; let time = 0;
    const wait = (y: number, long: number): void => { way.push({ at: time, y }); time += long; way.push({ at: time, y }); };
    const ride = (a: number, b: number): void => { time += Math.abs(a - b) / l.speed + LIFT_EASE; };
    l.stops.forEach((y, k) => { if (k > 0) ride(l.stops[k - 1]!, y); wait(y, LIFT_WAIT); });
    ride(l.stops.at(-1)!, l.stops[0]!); way.push({ at: time, y: l.stops[0]! });
    zone.mover(`lift ${l.name}`, body, { seconds: time, ease: 'smooth', keys: way.map((k) => ({ at: k.at / time, position: [l.x - MIDDLE, k.y - MIDDLE, l.z - MIDDLE] as const })) });
  }

  // ---- the mission's door, two leaves. It rests open: the only way up to the mission goes through it
  for (const side of [-1, 1]) {
    const leaf = new Group(), turned = at(0, 0, 0, 0, Math.PI / 2); leaf.add(mesh('door leaf', RIDE, [doorLeaf(), side > 0 ? mirrored(turned) : turned]));
    leaf.position.set(DOOR.x - MIDDLE, DOOR.y - MIDDLE, DOOR.z - side * DOOR.half - MIDDLE); leaf.rotation.y = side * 1.75;
    zone.mover(`mission door ${side < 0 ? 'left' : 'right'}`, leaf, { kind: 'switch', seconds: 2.4, ease: 'smooth', stops: [{ rotation: [0, side * 1.75, 0] }, { rotation: [0, 0, 0] }] });
  }

  // ---- the ore cart at the top of its line, the handcar set off beside the rails, a trolley at the top of each wire
  const craft = (name: string, body: Mesh, place: P3, pitch: number, yaw: number): void => {
    const g = new Group(); g.add(body); g.position.set(place[0] - MIDDLE, place[1] - MIDDLE, place[2] - MIDDLE); g.rotation.set(pitch, yaw, 0, 'YXZ'); zone.mover(name, g, { kind: 'craft' });
  };
  const four = (wheel: BufferGeometry, x: number, y: number, z: number): (readonly [BufferGeometry, Matrix4])[] => [-1, 1].flatMap((sz) => [-1, 1].map((sx) => [wheel, sx < 0 ? mirrored(at(sx * x, y, sz * z)) : at(sx * x, y, sz * z)] as const));
  const line = galleryPath('ore_line'), c = cart(); line.at(3, p); const cartAt: P3 = [p[0], p[1] + .185, p[2]]; line.at(3 - .55, p); line.at(3 + .55, q);
  craft('ore cart', mesh('ore cart', RIDE, [c.tub], ...four(c.wheel, .305, .2, .48)), cartAt, Math.atan2(p[1] - q[1], Math.hypot(q[0] - p[0], q[2] - p[2])), Math.atan2(q[0] - p[0], q[2] - p[2]));
  const h = handcar(), tangent: P3 = [0, 0, 0]; path.at(haltS - 9, p); path.tangent(haltS - 9, tangent);
  const yaw = Math.atan2(tangent[0], tangent[2]), hx = p[0] + Math.cos(yaw) * 2.9, hz = p[2] - Math.sin(yaw) * 2.9, ground = heightAt(hx, hz);
  craft('handcar', mesh('handcar', RIDE, [h.car], [h.beam, at(0, 1.42, 0)], ...four(h.wheel, .72, .27, .74)), [hx, ground + .17, hz], 0, yaw + Math.PI);
  const setOff = holder(mesh('set-off', RIDE, [h.setOff]), hx, ground, hz); setOff.rotation.y = yaw; zone.add(setOff);
  for (const [name, w] of [['the Old Wire', PRUITT_LINE], ['the Longrope', LONGROPE]] as const) {
    const point = (t: number): P3 => [0, 1, 2].map((k) => w.top[k]! + (w.bottom[k]! - w.top[k]!) * t - (k === 1 ? 4 * w.sag * t * (1 - t) : 0)) as P3;
    const long = Math.hypot(...[0, 1, 2].map((k) => w.bottom[k]! - w.top[k]!)), t = 1.4 / long, a = point(t), b = point(t + .01);
    craft(`trolley on ${name}`, mesh('trolley', RIDE, [trolley()]), a, Math.atan2(a[1] - b[1], Math.hypot(b[0] - a[0], b[2] - a[2])), Math.atan2(w.bottom[0] - w.top[0], w.bottom[2] - w.top[2]));
  }
}
