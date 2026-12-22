// What the travel version builds: four wire bridges from the canyon's rims to an iron tower on top of the Widow, and the
// timbers of the tunnel through the High Rim. Made with the room's own kit, so it gets the room's wood, iron, lamps and light.
import { Euler, Quaternion, Vector3 } from 'three';
import { GROUPS_PLATFORM } from './cuts/solids.ts';
import { HUB, ROAD_Y, WAYS, type Gate, type Way } from './travel.ts';
import { shade, type MeshBuilder } from './room/chars/build.ts';
import { hash1 } from './room/core/noise.ts';
import type { Dresser } from './room/world/dress.ts';
import { lanternBody } from './room/world/props/town.ts';

type V3 = [number, number, number];
const RUST = 0x9a4028, IRON = 0x3a302c, DECK = 0xc09c6e, CREAM = 0xe6d6ac, TIMBER = 0x54382a, STONE = 0x8e6f5c;
const SIGN = { bg: '#3a2418', ink: '#f0dca8', border: '#b8893a' };
/** The round floor on the tower, where the bridges end on it, half a bridge's floor, and how far apart its railings and its cables stand. */
const FLOOR = 19, END = 15.5, HALF = 7.1, RAIL = 7.3, CABLE = 8.1, TOP = 16, BAY = 4;
/** What each bridge says to someone standing on the tower. */
const TO: Record<Gate, [string, string]> = { north: ['Brasscap', 'Fort Mercy road · North gate'], east: ['Lazy K', 'Ranch road · East gate'], south: ['High Rim', 'Tunnel road · South gate'], west: ['Boot Hill', 'Mission road · West gate'] };

export interface Bridge { way: Way; /** Where its floor starts, and the way it runs. */ from: [number, number]; along: [number, number]; long: number }
/** The floor's height over the road's, `s` metres along: a little arch, as wire bridges have. */
export const arch = (b: Bridge, s: number): number => { const t = Math.min(1, Math.max(0, s / b.long)); return .1 + 5.6 * t * (1 - t); };
/** Lays the bridges out: each starts where the rock ends under any part of its floor. */
export function bridges(height: (x: number, z: number) => number): Bridge[] {
  return WAYS.map((way) => {
    const [x, z] = way.rim, far = Math.hypot(HUB[0] - x, HUB[1] - z), a: [number, number] = [(HUB[0] - x) / far, (HUB[1] - z) / far]; let s = -10;
    const rock = (t: number): boolean => [-7, -3.5, 0, 3.5, 7].every((u) => height(x + a[0] * t - a[1] * u, z + a[1] * t + a[0] * u) > ROAD_Y - .5);
    while (s < 40 && rock(s + .5)) s += .5;
    return { way, from: [x + a[0] * s, z + a[1] * s], along: a, long: far - END - s };
  });
}

const at = new Vector3(), half = new Vector3(), turn = new Quaternion(), lean = new Euler();
/** A solid floor whose top runs from a to b. */
function floor(d: Dresser, a: V3, b: V3, wide: number, thick: number): void {
  const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], run = Math.hypot(x, z);
  turn.setFromEuler(lean.set(-Math.atan2(y, run), Math.atan2(x, z), 0, 'YXZ')); at.set(0, -thick / 2, 0).applyQuaternion(turn);
  d.physics.addBox(at.add(new Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)), half.set(wide, thick / 2, Math.hypot(run, y) / 2 + .05), turn, GROUPS_PLATFORM);
}
function lantern(d: Dresser, m: MeshBuilder, x: number, y: number, z: number, radius: number, size = 1.6): void {
  lanternBody(m, x, y, z, true, .12, size); d.lamps.push({ pos: m.xf(x, y, z), color: 0xffa040, radius, flicker: 0, intensity: 1.2 });
}
const wire = (m: MeshBuilder, a: V3, b: V3, r: number, sides = 4): void => void m.rod(a, b, r, r, sides, IRON, .3);
/** A gate of two iron legs and two beams, astride the road. `down`: how far the legs reach below it. */
function tower(d: Dresser, m: MeshBuilder, down: number, name: [string, string], face: 1 | -1): void {
  const y0 = -down;
  for (const s of [-1, 1]) {
    m.taper(s * CABLE, (TOP + y0) / 2, 0, 1.25, TOP - y0, 1.5, .7, .7, RUST, .25);
    for (const y of [.35, 5.4, 10.6]) m.box(s * CABLE, y, 0, 1.4 - y * .028, .3, 1.66 - y * .03, shade(RUST, .75), .3);
    m.taper(s * CABLE, TOP + .35, 0, 1.3, .7, 1.5, .5, .5, CREAM, .2);
    m.rod([s * (CABLE - .4), 6.2, 0], [s * 4.6, 8.7, 0], .16, .16, 5, RUST, .25);
    m.box(s * (CABLE - .95), 4.6, 0, 1, .1, .1, IRON, .4); lantern(d, m, s * (CABLE - 1.35), 4.2, 0, 15);
    d.solid(...spot(m), 0, s * CABLE, 4, 0, .62, 4.5, .75);
  }
  for (const [y, h] of [[9, .8], [14.6, .9]]) m.box(0, y, 0, CABLE * 2, h, .7, RUST, .25);
  for (const s of [-1, 1]) m.rod([s * (CABLE - .5), 9.5, 0], [-s * (CABLE - .5), 14.1, 0], .13, .13, 5, shade(RUST, .85), .25);
  m.push().translate(0, 11.2, 0).rotate(0, face > 0 ? 0 : Math.PI, 0);
  m.box(0, 0, .5, 8.7, 1.9, .12, TIMBER); d.sign(m, name[0], 0, 0, .58, 8.4, 1.7, { ...SIGN, sub: name[1] });
  m.pop();
}
/** Where a builder's own middle lies and which way it looks, for a solid beside what it draws. */
function spot(m: MeshBuilder): [number, number, number] { const o = m.xf(0, 0, 0), f = m.xf(0, 0, 1); return [o.x, o.z, Math.atan2(f.x - o.x, f.z - o.z)]; }

function bridge(d: Dresser, b: Bridge): void {
  const [x0, z0] = b.from, [ax, az] = b.along, yaw = Math.atan2(ax, az), L = b.long, y = (s: number): number => arch(b, s), low = 4.4;
  const cable = (s: number): number => low + (TOP - low) * (2 * s / L - 1) ** 2;
  const part = (from: number, to: number, draw: (m: MeshBuilder) => void): void => { const c = (from + to) / 2; d.place(x0 + ax * c, z0 + az * c, yaw, (m) => { m.push().translate(0, 0, -c); draw(m); m.pop(); }, ROAD_Y); };
  const world = (s: number): V3 => [x0 + ax * s, ROAD_Y + y(s), z0 + az * s], bays = Math.round(L / BAY), bay = L / bays;
  for (let k = 0; k < bays; k += 6) {
    const last = Math.min(bays, k + 6), from = k * bay, to = last * bay;
    part(from, to, (m) => {
      const boards = Math.round((to - from) / 1.05), wide = (to - from) / boards;
      for (let i = 0; i < boards; i++) { const s = from + (i + .5) * wide, h = hash1(i * 3.7 + k * 11.3 + L); m.push().translate(0, y(s) - .06, s).rotate(-Math.atan2(y(s + .1) - y(s - .1), .2), 0, 0); m.box((h - .5) * .16, 0, 0, HALF * 2, .12, wide - .05, shade(DECK, .82 + .3 * h)); m.pop(); }
      for (let i = k; i < last; i++) {
        const a = i * bay, c = a + bay, ya = y(a), yc = y(c);
        m.box(0, ya - .42, a, CABLE * 2 + .3, .5, .28, shade(RUST, .7), .2);                                  // a beam under the floor
        for (const s of [-1, 1]) {
          m.rod([s * 6.72, ya + .1, a], [s * 6.72, yc + .1, c], .17, .17, 4, CREAM, 0);                        // the pale kerb that shows the way from afar
          m.box(s * RAIL, (ya + 1.45 + ya - .3) / 2, a, .16, 1.75, .2, RUST, .25);
          m.rod([s * RAIL, ya + 1.45, a], [s * RAIL, yc + 1.45, c], .11, .11, 4, RUST, .25); m.rod([s * RAIL, ya - .3, a], [s * RAIL, yc - .3, c], .12, .12, 4, RUST, .25);
          m.rod([s * RAIL, (i & 1 ? ya - .3 : ya + 1.45), a], [s * RAIL, (i & 1 ? yc + 1.45 : yc - .3), c], .06, .06, 4, shade(RUST, .85), .25);
          m.rod([s * 3.6, ya - .8, a], [s * 3.6, yc - .8, c], .2, .2, 4, shade(TIMBER, .9), 0);
          wire(m, [s * CABLE, cable(a), a], [s * CABLE, cable(c), c], .16, 6);
          if (i) wire(m, [s * CABLE, ya - .3, a], [s * CABLE, cable(a), a], .04, 3);
          if (i && i % 5 === 0) { m.box(s * RAIL, ya + 2, a, .1, 1.2, .1, IRON, .3); lantern(d, m, s * RAIL, ya + 2.75, a, 9); }
        }
      }
    });
  }
  for (let k = 0; k < bays; k++) {
    const a = world(k * bay), c = world((k + 1) * bay); floor(d, a, c, HALF, .5);
    for (const s of [-1, 1]) floor(d, [a[0] - az * RAIL * s, a[1] + 1.5, a[2] + ax * RAIL * s], [c[0] - az * RAIL * s, c[1] + 1.5, c[2] + ax * RAIL * s], .12, 1.6);
  }
  part(-1.6, -1.6, (m) => { m.push().translate(0, 0, -1.6); tower(d, m, 5, [TO[b.way.gate][0] === 'Brasscap' ? 'Widow Bridge' : `${TO[b.way.gate][0]} Bridge`, 'All roads meet on the Widow'], -1); m.pop(); });
  part(L + .9, L + .9, (m) => { m.push().translate(0, 0, L + .9); tower(d, m, 1.5, TO[b.way.gate], 1); m.pop(); });
  // The cables run on over the towers: into blocks of stone on the land side, and down to the floor's rim on the other.
  part(-15, -1.6, (m) => { for (const s of [-1, 1]) { wire(m, [s * CABLE, TOP, -1.6], [s * (CABLE + .5), .5, -14], .16, 6); m.taper(s * (CABLE + .7), .5, -14.6, 1.9, 2.4, 2.4, .8, .8, STONE); d.solid(...spot(m), 0, s * (CABLE + .7), .5, -14.6 - spotAlong, .9, 1.2, 1.2); } });
}
/** `spot` gives the frame's own zero, so nothing has to be taken off along it. */
const spotAlong = 0;

function hub(d: Dresser, list: readonly Bridge[], base: number): void {
  const [x, z] = HUB, tall = ROAD_Y - 1 - base, open = (a: number): boolean => list.some((b) => { const w = Math.atan2(-b.along[0], -b.along[1]); return Math.abs(((a - w + Math.PI * 5) % (Math.PI * 2)) - Math.PI) < .47; });
  d.place(x, z, 0, (m) => {
    for (let k = 0; k < 36; k++) { const u = -FLOOR + (k + .5) * (FLOOR * 2 / 36), l = Math.sqrt(FLOOR * FLOOR - u * u), h = hash1(k * 5.1 + 2); m.box(0, .02, u, l * 2, .14, FLOOR * 2 / 36 - .05, shade(DECK, .82 + .3 * h)); }
    const N = 36, on = (i: number, r: number): [number, number] => { const a = i / N * Math.PI * 2; return [Math.sin(a) * r, Math.cos(a) * r]; };
    for (let i = 0; i < N; i++) {
      const p = on(i, FLOOR), q = on(i + 1, FLOOR), shut = !open((i + .5) / N * Math.PI * 2);
      m.rod([p[0], -.45, p[1]], [q[0], -.45, q[1]], .42, .42, 4, RUST, .25);
      if (shut) { m.rod([p[0], .2, p[1]], [q[0], .2, q[1]], .17, .17, 4, CREAM, 0); for (const h of [.8, 1.45]) m.rod([p[0], h, p[1]], [q[0], h, q[1]], .09, .09, 4, RUST, .25); m.box(p[0], .75, p[1], .16, 1.5, .16, RUST, .25); d.solid(x, z, (i + .5) / N * Math.PI * 2, ROAD_Y, 0, .8, FLOOR, 1.7, .8, .1); }
      if (i % 3 === 0) { const c = on(i, 6), far = on(i, FLOOR - .4), knee = on(i, 8.2); m.rod([c[0], -.55, c[1]], [far[0], -.55, far[1]], .26, .26, 4, shade(RUST, .75), .2); m.rod([knee[0], -10, knee[1]], [far[0], -.8, far[1]], .2, .2, 5, RUST, .25); }
    }
    // The ring the braces stand on.
    for (let i = 0; i < 12; i++) { const p = on(i * 3, 8.2), q = on(i * 3 + 3, 8.2); m.rod([p[0], -10, p[1]], [q[0], -10, q[1]], .3, .3, 5, RUST, .25); }
  }, ROAD_Y);
  // The tower: four legs on stone feet, with crossed ties on every side.
  const R = 6.1, storeys = 9, step = (tall - .5) / storeys;
  for (let k = 0; k < storeys; k += 3) d.place(x, z, 0, (m) => {
    for (let j = k; j < k + 3; j++) for (let f = 0; f < 4; f++) {
      const y0 = .3 + j * step, y1 = y0 + step, c = (i: number): [number, number] => [[-R, -R], [R, -R], [R, R], [-R, R]][i % 4] as [number, number], [p, q] = [c(f), c(f + 1)];
      m.box(p[0], (y0 + y1) / 2, p[1], 1.05, step, 1.05, RUST, .25); m.box(p[0], y1, p[1], 1.4, .34, 1.4, shade(RUST, .75), .3);
      m.rod([p[0], y1, p[1]], [q[0], y1, q[1]], .3, .3, 4, RUST, .25);
      m.rod([p[0], y0, p[1]], [q[0], y1, q[1]], .15, .15, 4, shade(RUST, .85), .25); m.rod([q[0], y0, q[1]], [p[0], y1, p[1]], .15, .15, 4, shade(RUST, .85), .25);
      if (!j) m.taper(p[0], -.2, p[1], 3, 2.4, 3, .72, .72, STONE);
    }
  }, base);
  d.physics.addCylinder(new Vector3(x, ROAD_Y - .16, z), .25, FLOOR - .4, GROUPS_PLATFORM);
  for (const s of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) d.solid(x, z, 0, base, s[0] * R, tall / 2, s[1] * R, .55, tall / 2, .55);
}

/** Timber sets through the High Rim, a lantern on every second one, and a portal where the road goes in. */
function tunnel(d: Dresser): void {
  const x = 250, from = 458, to = 497, n = 6;
  for (let k = 0; k <= n; k++) {
    const z = from + (to - from) * k / n, door = k === 0 || k === n, w = door ? .8 : .5, tone = shade(TIMBER, .85 + .3 * hash1(k * 7.1));
    d.place(x, z, door && k ? 0 : Math.PI, (m) => {
      for (const s of [-1, 1]) {
        m.box(s * 7.35, 3.6, 0, w, 7.4, w, tone); m.rod([s * 7.35, 5.6, 0], [s * 4.4, 8.4, 0], .2, .2, 4, tone, 0); d.solid(x, z, 0, ROAD_Y, s * 7.35, 3.6, 0, w / 2, 3.7, w / 2);
        if (k % 2 === 0) { m.box(s * 6.9, 4.7, 0, .6, .1, .1, IRON, .4); lantern(d, m, s * 6.72, 4.3, 0, 17, 1.9); }
      }
      m.box(0, 8.6, 0, 15.6, w, w, tone);
      if (door) { m.box(0, 10.2, .1, 9.4, 2.1, .14, shade(TIMBER, .7)); d.sign(m, 'High Rim Tunnel', 0, 10.2, .2, 9, 1.8, { ...SIGN, sub: k ? 'Straight on to Brasscap' : 'Straight on to the south gate' }); }
    }, ROAD_Y);
  }
}

export function buildWays(d: Dresser): void {
  const list = bridges((x, z) => d.ground.heightAt(x, z)); for (const b of list) bridge(d, b);
  hub(d, list, d.ground.heightAt(HUB[0], HUB[1])); tunnel(d);
}
