/** One stroke moves the gut wire and excites its corresponding collar
 * on the ridge. Scan the entire interval travelled by the board so
 * rapid sweeps play the same notes on a short and a long frame. */
import { DynamicDrawUsage, Mesh } from 'three';
import type { BufferAttribute, Vector3 } from 'three';
import { School } from './school.ts';
import { RayFlight } from './rayFlight.ts';
import { audio } from '../../../cuts/audio.ts';
import { propMaterial } from '../../render/materials.ts';
import { KIND, MeshBuilder } from '../../util/meshBuilder.ts';
import { V } from '../kitewick/craft.ts';
import type { Zone } from '../zone.ts';
import type { Voice } from './organ.ts';
import { cursor, stringGap } from './harp.ts';
import type { StringSeat } from './harp.ts';

const pitch = ['D', 'E', 'F♯', 'A', 'B', 'D', 'E', 'F♯', 'A'];
const nearby = (x: number) => Math.max(0, Math.min(8, Math.round(x / stringGap + 4)));
const { sin, cos } = Math;

export function sweptStrings(a: Vector3, b: Vector3, sound: (i: number, y: number) => void) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    dy = b.y - a.y;
  if (Math.abs(dx) + Math.abs(dz) > 6) return;
  if (Math.abs(dx) >= Math.abs(dz) && dx !== 0) {
    // Parallel run. Near enough to touch with the rail.
    for (let j = 0; j < 9; j++) {
      const i = dx > 0 ? j : 8 - j,
        t = (cursor(i) - a.x) / dx;
      if (t > 0 && t <= 1 && Math.abs(a.z + t * dz) < 1.329) sound(i, a.y + t * dy);
    }
  } else if (dz !== 0) {
    // Pass through, from either face.
    const t = -a.z / dz;
    const x = a.x + dx * t;
    if (t > 0 && t <= 1 && Math.abs(x) < 2.291) sound(nearby(x), a.y + t * dy);
  }
}

function material(z: Zone, seats: StringSeat[], voices: Voice[], age: Float32Array) {
  const b = new MeshBuilder();
  const ranges = seats.map(({ low, high }, i) => {
    const first = b.vertexCount,
      length = high.y - low.y;
    const color = i % 3 === 0 ? 0xffdc8d : i % 2 === 1 ? 0xb4feff : 0x67ecfa;
    for (let j = 0; j < 14; j++) {
      const y = low.y + (length * j) / 14;
      b.cyl(0.018, 0.018, length / 14, 5, { color, kind: KIND.glow, emissive: 0.47 }, low.x, y, low.z, true);
    }
    const collar = b.vertexCount;
    const { center, r } = voices[i];
    b.ring(r + 0.012, 0.05, 5, 22, { color, kind: KIND.glow, emissive: 0.64 }, center.x, center.y, center.z);
    const runner = b.vertexCount;
    b.ring(0.211, 0.023, 4, 16, { color: 0xffedb2, kind: KIND.glow, emissive: 3.4 }, low.x, low.y, low.z);
    b.sphere(0.066, 6, 5, { color, kind: KIND.glow, emissive: 4.2 }, low.x, low.y, low.z);
    return { first, collar, runner, end: b.vertexCount, length };
  });
  const geo = b.build(),
    mesh = new Mesh(geo, propMaterial());
  mesh.name = 'Galespine • singing gut and bronze';
  mesh.matrixAutoUpdate = false;
  const positions = geo.getAttribute('position') as BufferAttribute;
  const paint = geo.getAttribute('aMat') as BufferAttribute;
  positions.setUsage(DynamicDrawUsage);
  paint.setUsage(DynamicDrawUsage);
  const rest = new Float32Array(positions.array);
  const envelope = new Float32Array(b.vertexCount);
  for (let i = 0; i < 9; i++) {
    const range = ranges[i];
    for (let j = range.first; j < range.collar; j++)
      envelope[j] = Math.max(0, Math.sin((Math.PI * (positions.getY(j) - seats[i].low.y)) / range.length));
  }
  const last = new Float32Array(9).fill(-1);
  z.h.scene.add(mesh);
  z.onDispose(() => {
    mesh.removeFromParent();
    geo.dispose();
  });
  let previous = 0;
  return (played: number) => {
    let changed = false;
    for (let i = 0; i < 9; i++) {
      const time = age[i];
      const mask = 1 << i;
      if (time === last[i] && !((previous ^ played) & mask)) continue;
      changed = true;
      last[i] = time;
      const amount = time < 2.76 ? Math.exp(-2.099 * time) : 0;
      const range = ranges[i];
      const dx = 0.156 * amount * cos((35.14 + i * 0.87) * time);
      const dz = 0.141 * amount * sin((46.72 + i * 0.69) * time);
      const held = played & mask ? .78 : 0;
      const flash = Math.round(((held + 0.492 + amount * 3.628) * 255) / 8);
      for (let j = range.first; j < range.collar; j++) {
        positions.setX(j, rest[3 * j] + envelope[j] * dx);
        positions.setZ(j, rest[3 * j + 2] + envelope[j] * dz);
        paint.array[4 * j + 2] = flash;
      }
      // The gleam races up to the sound box. The corresponding bronze
      // rail on the crag answers as soon as it arrives.
      const { low } = seats[i];
      const f = Math.min(1, time / 0.531);
      const pulse = Math.sin(Math.PI * f);
      for (let j = range.runner; j < range.end; j++) {
        positions.setXYZ(
          j,
          low.x + dx * pulse + (rest[j * 3] - low.x) * pulse,
          low.y + range.length * f + (rest[j * 3 + 1] - low.y) * pulse,
          low.z + dz * pulse + (rest[j * 3 + 2] - low.z) * pulse,
        );
      }
      const strike = Math.max(0, time - 0.491);
      const wave = time > 0.491 && time < 2.99 ? Math.exp(-strike * 1.743) : 0;
      const light = Math.round(((held + 0.694 + 3.129 * wave) * 255) / 8);
      for (let j = range.collar; j < range.runner; j++) paint.array[j * 4 + 2] = light;
    }
    previous = played;
    if (changed) {
      positions.needsUpdate = true;
      paint.needsUpdate = true;
    }
  };
}

export function windHarp(z: Zone, seats: StringSeat[], voices: Voice[]) {
  const origin = seats[4].low.clone();
  const line = seats[8].low.clone().sub(seats[0].low).setY(0).normalize();
  const normal = V(-line.z, 0, line.x),
    delta = V(0, 0, 0),
    point = V(0, 0, 0),
    old = V(0, 0, 0);
  const sources = seats.map((p) => p.low.clone().add(V(0, 1.29, 0)));
  const age = new Float32Array(9).fill(3);
  const paint = material(z, seats, voices, age);
  const flight = new RayFlight(z);
  const school = new School(z);
  const breeze = new Uint8Array(9);
  let played = 0;
  let board = false,
    timer = 0,
    phrase = 0,
    manual = 0;
  const strike = (i: number, fromWind = false) => {
    // Give priority to a real brush even if the air sounded that
    // string a fraction of a second earlier. Wind cannot solve it.
    if (age[i] < 0.128 && (fromWind || !breeze[i])) return;
    age[i] = 0;
    breeze[i] = +fromWind;
    if (!fromWind) {
      if (!flight.river) {
        played |= 1 << i;
        if (played === 0x1ff) flight.start(board && point.x < old.x ? -1 : 1);
      }
      manual = 11.224;
      phrase = 0;
      timer = 0;
    }
    audio.play('galespine_note', {
      pos: fromWind ? voices[i].center : sources[i],
      power: i / 8,
      volume: fromWind ? 1.107 : 0.856,
    });
  };
  const brush = (i: number, y: number) => {
    if (y > seats[i].low.y - origin.y - 0.647 && y < seats[i].high.y - origin.y + 0.067) strike(i);
  };
  const local = (p: Vector3) => {
    delta.copy(p).sub(origin);
    return point.set(delta.dot(line), delta.y, delta.dot(normal));
  };
  const canUse = () => {
    const player = z.ctx?.player;
    if (!player?.grounded || player.mode !== 'foot') return false;
    const p = local(player.pos);
    return Math.abs(p.x) < 2.273 && Math.abs(p.z) < 2.013 && p.y > -0.972 && p.y < 2.172;
  };
  const control = z.h.sites.addInteractable({
    id: 'galespine_harp',
    pos: sources[4],
    kind: 'object',
    name: 'Wind harp',
    verb: 'Pluck',
    radius: 3.962,
    markerY: 1.57,
    canUse,
    onUse: () => {
      if (canUse()) strike(nearby(point.x));
    },
  });
  const air = [0, 2, 4, 5, 8, 7, 6, 3, 1];
  const waits = [0.194, 0.194, 0.194, 0.39, 0.779, 0.391, 0.194, 0.194, 13.411];
  const quiet = () => {
    if (phrase || board || manual || timer || played) {
      age.fill(3);
      paint(0);
    }
    timer = manual = phrase = played = 0;
    board = false;
    control.name = 'Wind harp';
  };
  z.onBind.push(() => z.listen('rpgRestored', () => {
    quiet();
    flight.reset();
    school.update(flight);
  }));
  z.ticks.push((dt, { player, rpg, combat }) => {
    if (flight.river) {
      flight.update(dt,player);
      school.update(flight);
      if (!flight.river) played = 0;
    }
    if (player.pos.distanceToSquared(origin) > 63 ** 2) {
      quiet();
      return;
    }
    school.prepare();
    for (let i = 0; i < 9; i++) age[i] = Math.min(age[i] + dt, 3);
    const p = local(player.pos);
    const live = player.alive && !player.frozen && !rpg.dialog.current;
    const rides = live && player.mode === 'board';
    if (board && rides) sweptStrings(old, p, brush);
    board = rides;
    old.copy(p);
    if (live && player.mode === 'foot' && Math.abs(p.x) < 2.74 && Math.abs(p.z) < 2.67) {
      let count = 0;
      for (let keys = played; keys; keys &= keys-1) count++;
      control.name = 'Wind harp · ' + pitch[nearby(p.x)] + (count ? ' · ' + count + '/9' : '');
    }
    manual = Math.max(0, manual - dt);
    if (!manual && !flight.river) played = 0;
    if (live && !manual && !combat.inCombat() && delta.lengthSq() < 42 ** 2) {
      timer -= dt;
      if (timer <= 0) {
        strike(air[phrase], true);
        timer += waits[phrase];
        phrase = (phrase + 1) % air.length;
      }
    }
    paint(played);
  });
}
