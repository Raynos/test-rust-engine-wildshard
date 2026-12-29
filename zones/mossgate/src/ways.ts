// The two ways into the hills that the room's game builds, and not its world (the room: game/underhill.ts): the shaft under the Great Oak,
// its lid of roots drawn aside for good, and the root lift between the village and the Lantern Market.
import * as THREE from 'three';
import { Geo } from './room/art/geo.ts';
import { C, PropSet } from './room/art/kit.ts';
import { clamp } from './room/core/math.ts';
import { glow, toon } from './room/render/toon.ts';
import type { Heights } from './room/world/heights.ts';

const WAY = { x: -170, z: -28 }, SHAFT = { x: -36.5, z: 5.5 };
// The deck stands 0.15 m west of its shaft's middle, so it stays clear of the shaft's east edge.
const LIFT = { x: -36.65, z: SHAFT.z };
/** What fills the strip of deck outside the root lift's straight rail, in the deck's own metres: at the rail as high as the rail, at the deck's rim 0.1 m, so 60 degrees and more: nobody stands on it. */
export function railFill(): THREE.BufferGeometry {
  const at = (deg: number, r: number, y: number): number[] => { const a = (deg - 30) * Math.PI / 180 + 0.52; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  const RAIL = 1.85, MID = RAIL * Math.cos(Math.PI / 6), RIM = 2.1, p: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]): void => { p.push(...a, ...b, ...c, ...a, ...c, ...d); };
  // The posts stand at 90, 150, 210, 270 and 330 degrees; from 330 to 90 is the way on.
  for (let d = 90; d < 330; d += 60) {
    const m = d + 30, e = d + 60;
    quad(at(d, RAIL, 0), at(e, RAIL, 0), at(e, RAIL, 1.02), at(d, RAIL, 1.02));
    for (const [f, rf, g, rg] of [[d, RAIL, m, MID], [m, MID, e, RAIL]] as const) {
      quad(at(f, rf, 1.02), at(g, rg, 1.02), at(g, RIM, 0.1), at(f, RIM, 0.1));
      quad(at(f, RIM, 0.1), at(g, RIM, 0.1), at(g, RIM, -0.3), at(f, RIM, -0.3));
    }
  }
  quad(at(90, RAIL, 0), at(90, RAIL, 1.02), at(90, RIM, 0.1), at(90, RIM, -0.3));
  quad(at(330, RAIL, 1.02), at(330, RAIL, 0), at(330, RIM, -0.3), at(330, RIM, 0.1));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex([...Array(p.length / 3).keys()]); g.computeVertexNormals();
  return g;
}

export interface Ways { lid: THREE.Group; down: THREE.Group; deck: THREE.Group; lift: { x: number; z: number; top: number; bottom: number } }

/** Two pitches of 53 degrees that the room's hero climbs and a walker here can't (50 at most). Each gets a few steps like the stairs' own:
 *  from where, which way down, how high its top lies, how many, and how wide. */
const STEPS = [
  { x: 131.6, z: 40.0, way: [-.913, -.408], top: 78.45, n: 7, wide: 6, dark: 0x6e6a78, pale: 0x9a96a6 },       // the last flight's foot, into the Cold Hearth
  { x: 174.4, z: -92.9, way: [.975, .22], top: 89.45, n: 8, wide: 4.5, dark: 0x4c5484, pale: 0x7a86b4 },       // into the Updraft Hall
] as const;

export function ways(H: Heights): Ways {
  const wood = toon({ vertexColors: true, mottle: 0.3, rim: 0.1 }), lid = new THREE.Group(), down = new THREE.Group(), deck = new THREE.Group();
  lid.name = 'way lid'; down.name = 'under:ways';
  // ---- the roots that lay over the shaft, as they stand once they have parted
  let edge = -1e9;
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; edge = Math.max(edge, H.h(WAY.x + Math.cos(a) * 5.4, WAY.z + Math.sin(a) * 5.4)); }
  const lidY = edge + 0.05;
  const rg = new Geo();
  rg.limb(0, -0.5, -0.9, 0.25, 0.26, 2.0, 0.36, 0.27, 6, { color: 0x4a3626, colorTop: 0x6e5236, lumpy: 0.05 });
  rg.limb(0.25, 0.26, 2.0, -0.15, 0.2, 3.9, 0.27, 0.18, 6, { color: 0x5a422c, colorTop: 0x7a5a3a, lumpy: 0.03 });
  rg.limb(-0.15, 0.2, 3.9, 0.1, 0.12, 5.7, 0.18, 0.06, 5, { color: 0x5a422c, colorTop: 0x7a5a3a });
  rg.ico(0.34, 1, [0.2, 0.42, 1.6, 0, 0, 0, 1.5, 0.45, 2.2], { color: 0x4f8a45, colorTop: 0x86bd4c, lumpy: 0.15 });
  rg.ico(0.22, 1, [-0.1, 0.34, 3.6, 0, 0, 0, 1.4, 0.45, 2.0], { color: 0x4f8a45, colorTop: 0x9ac85a, lumpy: 0.15 });
  rg.limb(0.2, 0.3, 1.9, 1.4, 0.2, 3.6, 0.16, 0.05, 4, { color: 0x5a422c });
  rg.limb(0.0, 0.25, 3.4, -1.2, 0.14, 4.6, 0.13, 0.04, 4, { color: 0x5a422c });
  const rootGeo = rg.build();
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2 + 0.2, m = new THREE.Mesh(rootGeo, wood);
    m.position.set(WAY.x + Math.cos(a) * 5.3, lidY + (i % 2) * 0.16, WAY.z + Math.sin(a) * 5.3);
    m.rotation.set(-(1.15 + (i % 3) * 0.14), Math.atan2(-Math.cos(a), -Math.sin(a)) + (i % 3 - 1) * 0.12, ((i % 2) - 0.5) * 0.5, 'YXZ');
    m.scale.setScalar(0.9 + (i % 4) * 0.07);
    lid.add(m);
  }
  // ---- the shaft: the oak's roots wind down its walls, hung with shelf fungus that burns amber by the daylight and turns to the
  // Root Halls' sea-green as you go down, and with glowworm threads at the foot
  {
    const top = lidY - 1.2, bot = Math.min(top - 20, H.ceilAt(WAY.x, WAY.z));
    const sg = new Geo();
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const deep = (y: number) => clamp((top - y) / (top - bot), 0, 1);
    const hue = new THREE.Color(), teal = new THREE.Color(0x4fe6cc);
    const cap = (x: number, y: number, z: number, r: number) => {
      const a = Math.atan2(x, z), k = clamp(deep(y) * 1.5 - 0.2 + (rnd() - 0.5) * 0.3, 0, 1);
      hue.setHex(0xff8f30).lerp(teal, k);
      const tiers = 1 + ((rnd() * 3) | 0);
      for (let t = 0; t < tiers; t++) {
        const rr = r * (1 - t * 0.22), in0 = 1 - (0.1 + rr * 0.09);
        sg.ico(rr, 1, [x * in0, y - t * (0.3 + r * 0.25), z * in0, 0, a + (rnd() - 0.5) * 0.5, 0, 1.35, 0.2, 1], { color: hue.getHex(), glow: 0.15 + rnd() * 0.3 + k * 0.25 });
      }
    };
    const N = 7;
    for (let r = 0; r < N; r++) {
      const dir = r % 2 ? 1 : -1, a0 = (r / N) * 6.2832 + rnd() * 0.5, tw = 0.03 + rnd() * 0.03, thick = 0.36 + rnd() * 0.3;
      const at = (y: number): [number, number, number] => {
        const d = top - y, a = a0 + dir * d * tw + Math.sin(d * 0.21 + r) * 0.24, R = 3.75 + Math.sin(d * 0.13 + r * 2.1) * 0.32;
        return [Math.cos(a) * R, y, Math.sin(a) * R];
      };
      // each root trails out of the shaft's foot and hangs into the hall below
      const end = bot - 4 - rnd() * 9;
      let y = top + 1.6, p = at(y);
      while (y > end) {
        const y2 = Math.max(end, y - 4.5), q = at(y2), last = y2 <= end;
        const k0 = thick * (1 - 0.5 * deep(y)), k1 = last ? 0.04 : thick * (1 - 0.5 * deep(y2));
        const bark = hue.setHex(0x6e5236).lerp(teal.clone().setHex(0x3e2c1e), deep(y) * 0.8 + (rnd() - 0.5) * 0.12).getHex();
        sg.limb(p[0], p[1], p[2], q[0], q[1], q[2], k0, k1, 6, { color: bark, lumpy: 0.05 });
        sg.ico(k0 * 1.12, 1, [p[0], p[1], p[2], rnd() * 3, rnd() * 3, 0, 1, 1.25, 1], { color: bark, lumpy: 0.12 });
        // a rootlet feeling for the middle
        if (rnd() < 0.35 && !last) {
          const b = Math.atan2(p[2], p[0]) + (rnd() - 0.5) * 1.6, l = 0.9 + rnd() * 1.5;
          sg.limb(p[0], p[1], p[2], p[0] - Math.cos(b) * l, p[1] - 1.2 - rnd() * 1.6, p[2] - Math.sin(b) * l, k0 * 0.36, 0.02, 4, { color: bark });
        }
        // moss in the reach of the daylight
        if (deep(y) < 0.22 && rnd() < 0.8) sg.ico(0.34 + rnd() * 0.3, 1, [p[0] * 0.93, p[1], p[2] * 0.93, 0, rnd() * 6, 0, 1.3, 0.6, 1.3], { color: 0x3f7a3a, colorTop: 0x86bd4c, lumpy: 0.2 });
        if (rnd() < 0.6 && !last) cap(p[0], p[1] - rnd() * 2, p[2], 0.2 + rnd() * 0.3);
        y = y2; p = q;
      }
    }
    // loose shelves straight on the rock between the roots
    for (let i = 0; i < 22; i++) { const a = rnd() * 6.2832, yy = top - 3 - rnd() * (top - bot - 4); cap(Math.cos(a) * 4.0, yy, Math.sin(a) * 4.0, 0.16 + rnd() * 0.22); }
    // glowworm threads, thick toward the foot
    for (let i = 0; i < 34; i++) {
      const a = rnd() * 6.2832, R = 2.7 + rnd() * 0.9, yy = bot - 2 + (1 - rnd() ** 0.6) * (top - bot) * 0.75, len = 1.6 + rnd() * 3.4;
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      sg.cyl(0.012, 0.012, len, 3, [x, yy - len, z], { color: 0x8a8272 });
      for (let b = 0, nb = 3 + ((rnd() * 4) | 0); b < nb; b++) sg.ico(0.05 + rnd() * 0.035, 0, [x, yy - len * (0.25 + 0.75 * (b / (nb - 1))), z], { color: 0x9aefff, glow: 1.4 });
    }
    const shaft = new THREE.Mesh(sg.build(), wood); shaft.position.set(WAY.x, 0, WAY.z); down.add(shaft);
  }
  // ---- the root lift: its deck, and the root it climbs
  const lift = { ...LIFT, top: H.h(SHAFT.x, SHAFT.z) + 0.16, bottom: H.floorAt(SHAFT.x, SHAFT.z) + 0.16 };
  const dg = new Geo();
  dg.cyl(1.95, 2.05, 0.24, 12, [0, -0.24, 0], { color: C.plank, colorTop: C.plankLight, flat: true });
  dg.cyl(2.1, 2.1, 0.1, 12, [0, -0.3, 0], { color: 0x4a3626 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.52;
    if (i === 0) continue; // the gap you step on by
    dg.limb(Math.cos(a) * 1.8, -0.1, Math.sin(a) * 1.8, Math.cos(a) * 1.85, 1.05, Math.sin(a) * 1.85, 0.07, 0.06, 5, { color: C.timber });
    const b = ((i + 1) / 6) * Math.PI * 2 + 0.52;
    if (i < 5) dg.limb(Math.cos(a) * 1.85, 1.0, Math.sin(a) * 1.85, Math.cos(b) * 1.85, 1.0, Math.sin(b) * 1.85, 0.04, 0.04, 4, { color: 0x8a6a42 });
  }
  // four roots gather overhead into the one that hauls it
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.3; dg.limb(Math.cos(a) * 1.9, 0.9, Math.sin(a) * 1.9, 0, 4.4, 0, 0.09, 0.14, 5, { color: 0x4a3626, colorTop: 0x6e5236 }); }
  dg.cone(0.26, 0.2, 6, [0, 3.72, 0], { color: C.iron });
  const lamp = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), glow(0xffc46b, 1.8));
  lamp.scale.y = 1.3; lamp.position.y = 3.42; deck.add(new THREE.Mesh(dg.build(), wood), lamp);
  // (in the room the root is paid out from above as the deck goes; a mover can't grow, so here it hangs all the way and the deck runs along it)
  const long = lift.top + 4.9 - lift.bottom, haul = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, long, 6, 12).translate(0, long / 2, 0), toon({ color: 0x4a3626 }));
  haul.position.set(LIFT.x, lift.bottom, LIFT.z); down.add(haul);
  const ps = new PropSet();
  for (const s of STEPS) for (let i = 0; i < s.n; i++) {
    const d = (i + .5) * .5; ps.stone.box(s.wide * (.94 + ((i * 7) % 5) * .03), .9, .56, [s.x + s.way[0] * d, s.top - i * .4 - .45, s.z + s.way[1] * d, 0, Math.atan2(s.way[0], s.way[1]), 0], { color: s.dark, colorTop: s.pale, lumpy: .02, seed: i });
  }
  down.add(ps.build('ways steps'));
  return { lid, down, deck, lift };
}
