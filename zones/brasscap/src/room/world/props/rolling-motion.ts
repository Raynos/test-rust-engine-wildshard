import * as THREE from 'three';
import type { Game } from '../../../cuts/types.ts';
import type { Vehicle } from '../../../cuts/types.ts';
import type { StarOpts } from '../../../cuts/types.ts';
import type { MeshBuilder } from '../../chars/build.ts';

interface Knuckle { start: number; end: number; dir: number; z: number; reach: number }
const knuckles = new WeakMap<MeshBuilder, Knuckle[]>();

/** The pocket stays fixed. The drawbar slides inside it and takes up
 * compression at the joint without shifting a jump target or collider. */
export function coupler(m: MeshBuilder, z: number, dir: number, reach = 0.4) {
  m.box(0, 0.838, z, 0.365, 0.236, 0.31, 0x242128);
  const start = m.count;
  m.box(0, 0.838, z + dir * (reach / 2 - 0.053), 0.179, 0.149, reach + 0.154, 0x4a4241, 0.39);
  const face = z + dir * reach;
  m.box(0, 0.838, face - dir * 0.064, 0.295, 0.191, 0.105, 0x312f31, 0.54);
  m.box(dir * 0.084, 0.838, face + dir * 0.034, 0.132, 0.174, 0.123, 0x524942, 0.48);
  m.cyl(dir * 0.107, 0.749, 0.953, face - dir * 0.041, 0.037, 0.037, 5, 0x9e7040, 0.53);
  const ranges = knuckles.get(m) ?? [];
  ranges.push({ start, end: m.count, dir, z, reach });
  knuckles.set(m, ranges);
}

export type BrakeWheel = THREE.Object3D & { grip_r: THREE.Object3D };
interface Brake { start: number; end: number; wheel: BrakeWheel }
const brakes = new WeakMap<MeshBuilder, Brake>();

/** The post stays fixed. The wheel and grip share its own local frame.
 * Positive yaw carries the grip at +X toward -Z, along its local +Y. */
export function brakeWheel(m: MeshBuilder, x: number, y: number, z: number): BrakeWheel {
  const wheel = Object.assign(new THREE.Object3D(), { grip_r: new THREE.Object3D() });
  wheel.name = 'Brake wheel';
  wheel.position.set(x, y + 0.9, z);
  wheel.grip_r.name = 'grip_r';
  wheel.grip_r.position.x = 0.24;
  wheel.grip_r.rotation.x = -Math.PI / 2;
  wheel.add(wheel.grip_r);
  m.cyl(x, y, y + 0.9, z, 0.029, 0.024, 6, 0x302e30, 0.35);
  const start = m.count;
  m.push().translate(x, y + 0.9, z);
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = i * Math.PI * 2 / n;
    const c = Math.cos(a), s = Math.sin(a);
    const col = i === 0 || i === n - 1 ? 0xd99a48 : 0x9b3024;
    for (const [r, h] of [[0.261, 0], [0.24, 0.022], [0.219, 0], [0.24, -0.022]]) m.vert(c * r, h, -s * r, col, 0.56);
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4, p = start + 4 * i, q = start + 4 * ((i + 1) % n);
      m.quadI(p + j, q + j, q + k, p + k);
    }
  }
  for (let i = 0; i < 3; i++) {
    m.push().rotate(0, i * Math.PI / 3, 0);
    m.box(0, 0, 0, 0.457, 0.023, 0.025, 0x493e39, 0.37).pop();
  }
  m.cyl(0, -0.034, 0.036, 0, 0.051, 0.046, 7, 0xc48a3f, 0.54);
  m.pop();
  brakes.set(m, { start, end: m.count, wheel });
  return wheel;
}

interface Axle { start: number; end: number; z: number; r: number }
const wheels = new WeakMap<MeshBuilder, Axle[]>();

export function markAxle(m: MeshBuilder, start: number, z: number, r: number) {
  const ranges = wheels.get(m) ?? [];
  ranges.push({ start, end: m.count, z, r });
  wheels.set(m, ranges);
}

// A sliding freight door or the hinged end door of the caboose. Keep
// both poses in car space and change just these vertices in the car draw.
interface Door { start: number; shut: Float32Array; open: Float32Array }
const doors = new WeakMap<MeshBuilder, Door>();

export function markDoor(m: MeshBuilder, first: number, motion: THREE.Matrix4): void {
  const start = first * 3;
  const shut = new Float32Array(m.pos.slice(start));
  const open = shut.slice();
  const p = new THREE.Vector3();
  for (let i = 0; i < open.length; i += 3) p.fromArray(shut, i).applyMatrix4(motion).toArray(open, i);
  doors.set(m, { start, shut, open });
}

/** Wheel webs and drawbars occupy disjoint ranges of the car's own draw.
 * Always start from the rest shape so long journeys cannot deform them. */
export function drawGear(m: MeshBuilder, geometry: THREE.BufferGeometry) {
  const ranges = knuckles.get(m) ?? [], axles = wheels.get(m) ?? [];
  geometry.userData.axles = axles; // (ours: src/movers.ts turns them)
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  pos.setUsage(THREE.StreamDrawUsage);
  const bars = ranges.map(({ start, end }) => pos.array.slice(start * 3, end * 3));
  const webs = axles.map(({ start, end }) => pos.array.slice(start * 3, end * 3));
  const brake = brakes.get(m);
  const rim = brake && pos.array.slice(brake.start * 3, brake.end * 3);
  const door = doors.get(m);
  let opened = false, pending = false;
  let last = Infinity, travelled = 0, lead = 0, tail = 0, angle = 0;
  return (slack: number, distance: number, front = 0, rear = 0, open = false) => {
    const turn = brake && brake.wheel.rotation.y !== angle;
    const slide = door && opened !== open;
    if (!turn && !slide && Math.abs(last - slack) < 0.0005 && travelled === distance && front === lead && rear === tail) return;
    last = slack;
    travelled = distance;
    lead = front;
    tail = rear;
    // A car outside the lens may miss an upload. Carry the door range
    // forward until the renderer has consumed it, even if the wheels turn.
    if (pending && !pos.updateRanges.length) pending = false;
    pos.clearUpdateRanges();
    for (let i = 0; i < ranges.length; i++) {
      const { start, end, dir, z, reach } = ranges[i], rest = bars[i];
      const angle = Math.atan2(dir * (dir > 0 ? front : rear), reach);
      const c = Math.cos(angle), s = Math.sin(angle);
      for (let j = start; j < end; j++) {
        const p = (j - start) * 3, x = rest[p], dz = rest[p + 2] - z + dir * slack;
        pos.setX(j, x * c + dz * s);
        pos.setZ(j, z - x * s + dz * c);
      }
      pos.addUpdateRange(start * 3, (end - start) * 3);
    }
    for (let i = 0; i < axles.length; i++) {
      const { start, end, z, r } = axles[i], rest = webs[i];
      const sin = Math.sin(distance / r), cos = Math.cos(distance / r);
      for (let j = start; j < end; j++) {
        const p = (j - start) * 3;
        const y0 = rest[p + 1] - r, z0 = rest[p + 2] - z;
        pos.setY(j, r + y0 * cos - z0 * sin);
        pos.setZ(j, z + y0 * sin + z0 * cos);
      }
      pos.addUpdateRange(start * 3, (end - start) * 3);
    }
    if (turn && brake && rim) {
      const { start, end, wheel } = brake;
      const { x, z } = wheel.position;
      angle = wheel.rotation.y;
      const c = Math.cos(angle), s = Math.sin(angle);
      for (let j = start; j < end; j++) {
        const p = (j - start) * 3, a = rim[p] - x, b = rim[p + 2] - z;
        pos.setX(j, x + a * c + b * s);
        pos.setZ(j, z - a * s + b * c);
      }
      pos.addUpdateRange(start * 3, (end - start) * 3);
    }
    if (slide) {
      opened = open;
      pos.array.set(open ? door.open : door.shut, door.start);
      pending = true;
    }
    if (door && pending) pos.addUpdateRange(door.start, door.shut.length);
    pos.needsUpdate = true;
  };
}

const limit = THREE.MathUtils.clamp;

/** Swing each knuckle toward the midpoint of the two facing drawbars.
 * The last 15 cm on either side bridge the game's fixed 30 cm gap. */
function across(v: Vehicle, adjacent: Vehicle | undefined, forward: boolean) {
  if (!adjacent) return 0;
  const end = forward ? adjacent.rear - 0.15 : adjacent.front + 0.15;
  const dx = adjacent.pos.x - v.pos.x, dz = adjacent.pos.z - v.pos.z;
  const x = dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw) + end * Math.sin(adjacent.yaw - v.yaw);
  return limit(x * 0.5, -0.18, 0.18);
}

export class Suspension {
  private readonly at = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly spray: StarOpts = {
    dir: this.dir, n: 5, fan: 0.39, hole: 0.04, r: 0.55, w: 0.019, tip: 0,
    c0: [7, 2.6, 0.43], c1: [9, 5.6, 1.7], life: 0.105, add: true,
  };
  private readonly springs: { load: number; rate: number; roll: number }[];
  private speed?: number;
  private phase = 0;
  private sparks = 0;
  private beat = 0;

  private readonly cars: Vehicle[];
  constructor(cars: Vehicle[]) { this.cars = cars;
    this.springs = cars.map(() => ({ load: 0, rate: 0, roll: 0 }));
  }

  update(g: Game, dt: number, far: boolean) {
    const speed = g.train.speed;
    const acceleration = limit((speed - (this.speed ?? speed)) / Math.max(0.001, dt), -2.6, 1.6);
    this.speed = speed;
    this.phase += speed * dt;
    const step = Math.min(1 / 24, dt);
    this.sparks -= dt;
    const k = Math.min(1, speed / 12);
    const open = !far && g.train.passengerDoorsOpen;
    for (let i = 0; i < this.cars.length; i++) {
      const v = this.cars[i], spring = this.springs[i];
      const target = i ? this.springs[i - 1].load : acceleration / 2.6;
      // Spring and damper in each draft pocket transmit load down the line.
      spring.rate += ((target - spring.load) * 165 - spring.rate * 20) * step;
      spring.load = limit(spring.load + spring.rate * step, -1, 1);
      const turn = Math.sin(v.yaw - v.pyaw) / Math.max(dt, 0.001);
      const lean = limit(turn * speed * 0.0022, -0.008, 0.008);
      spring.roll += (lean - spring.roll) * Math.min(1, dt * 4);
      if (far) continue;
      const body = v.model.mesh;
      const wave = Math.sin((this.phase - v.off) * 0.79);
      body.rotation.z = spring.roll + 0.0028 * k * wave;
      body.position.x = k * 0.009 * wave;
      body.position.z = -spring.load * (i - (this.cars.length - 1) / 2) * 0.009;
      v.model.running(spring.load * 0.023, this.phase, across(v, this.cars[i - 1], true), across(v, this.cars[i + 1], false), open);
    }
    if (far || acceleration > -0.35 || speed < 1 || this.sparks > 0) return;
    this.sparks = 0.073;
    const v = this.cars[this.beat++ % 2 ? 1 : 0];
    const z = v.model.kind === 'loco' ? 2.15 : -0.93;
    for (let side = -1; side <= 1; side += 2) {
      this.at.set(side * 0.746, 0.078, z);
      g.train.toWorld(v, this.at, this.at);
      this.dir.set(-Math.sin(v.yaw) + side * 0.43 * Math.cos(v.yaw), 0.31, -Math.cos(v.yaw) - side * 0.43 * Math.sin(v.yaw)).normalize();
      g.vfx.sparks(this.at, this.dir, 5);
      g.vfx.star(this.at, this.spray);
    }
  }
}
