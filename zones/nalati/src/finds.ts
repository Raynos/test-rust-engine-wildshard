// What lies in the valley to be found: herbs and berries, the cirque's lotus, feathers, ribbons, scratched stones, a herder's seat, things for a
// yurt's wall and the raiders' hoards. The room draws each as itself and stands a shaft of light over what can be taken (src/vapours.ts
// `shafts`); here nothing can be taken yet. The shapes are the room's own, line by line (play/worldviews.ts `pickupGeometry`).
import * as THREE from 'three';
import { MeshBuilder, col } from './room/gfx/materials.ts';
import { PICKUPS } from './room/play/placements.ts';

/** The lambs are animals of a quest. The three things of a kind the room shows from the saddle alone, and the three stones it shows only while
 *  the sun is low (5 to 8:30 and 17 to 20:30, game/data/finds.ts); here it is 8:42. */
const LEFT_OUT = new Set(['wall_2', 'wall_5', 'wall_7', 'petroglyph_3', 'petroglyph_6', 'petroglyph_8']);
/** How much bigger the room draws them than they are built, so that they stand over the grass. */
const BIG: Record<string, number> = { snow_lotus: 1.5, feather: 1.25, wall: 1.2, tune: 1.2, wormwood: 2.2, thyme: 1.5, buckthorn: 1.3, currant: 1.5 };
/** The three paints the room gives them: cloth in the wind, thin things seen from both sides, and all the rest. */
export const PAINTS = {
  cloth: [{ sway: .35, wrap: .6, sheen: .3, brush: .14, scale: .9 }, { side: 'double' }], thin: [{ wrap: .5, sheen: .3, brush: .14, scale: .9, glow: 1.4 }, { side: 'double' }], solid: [{ wrap: .45, brush: .2, scale: 3, glow: 1.6 }, {}],
} as const;
export interface Find { kind: string; paint: keyof typeof PAINTS; shape: THREE.BufferGeometry; at: THREE.Matrix4[] }

/** Every find that a person on foot sees in the room at this hour, by shape. `ground` is what they stand on. */
export function finds(ground: (x: number, z: number) => number): Find[] {
  const all = new Map<string, Find>(), up = new THREE.Vector3(0, 1, 0);
  PICKUPS.forEach(({ id, kind, x, z }, n) => {
    if (kind === 'lamb' || LEFT_OUT.has(id)) return;
    const variant = kind === 'ribbon' ? n % 4 : kind === 'wall' ? n % 3 : 0, key = `${kind} ${variant}`;
    let find = all.get(key);
    if (!find) all.set(key, (find = { kind, paint: kind === 'ribbon' ? 'cloth' : kind === 'feather' || kind === 'snow_lotus' ? 'thin' : 'solid', shape: FLAT.has(kind) ? faceted(pickupGeometry(kind, variant)) : pickupGeometry(kind, variant), at: [] }));
    find.at.push(new THREE.Matrix4().compose(new THREE.Vector3(x, ground(x, z), z), new THREE.Quaternion().setFromAxisAngle(up, (n * 2.399) % (Math.PI * 2)), new THREE.Vector3().setScalar(BIG[kind] ?? 1)));
  });
  return [...all.values()];
}

/** What is made of flat faces but for a stem, a hoop or a shaft. Not the pot, the cup, the flute's stone, the scratched stones and the ribbons:
 *  they are round or bent, one would see their faces, and they have few points to spare. */
const FLAT = new Set(['wormwood', 'thyme', 'buckthorn', 'currant', 'snow_lotus', 'cache', 'feather']);
/** Every point looks the way its face does. The cook joins the points of a shape that is flat all over and lets the shader find each face's
 *  direction, but one round stem was enough to keep three points for every face: 18,924 for a currant with 3,816 corners. The leaves were flat
 *  already; what changes are the stems, a few centimetres thick, and the domes under the thyme's blossoms. */
function faceted(shape: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = shape.toNonIndexed(); g.computeVertexNormals();
  return g.setIndex([...Array(g.getAttribute('position').count).keys()]);
}

/** A pole between two points. */
function pole(b: MeshBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, c: THREE.Color, sides = 6): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dy, dz);
  b.push()
    .translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    .rotate(Math.acos(dy / len), Math.atan2(dx, dz), 0)
    .add(new THREE.CylinderGeometry(r * 0.85, r, len, sides), c)
    .pop();
}

function pickupGeometry(kind: string, variant: number): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const box = new THREE.BoxGeometry(1, 1, 1);
  if (kind === 'cache') {
    // an iron-bound chest half hidden in a little cairn
    const stone = col(0x7c766e);
    b.push().translate(-0.42, 0.1, 0.12).scale(0.3, 0.2, 0.26).add(ico, stone).pop();
    b.push().translate(0.44, 0.08, -0.1).rotate(0, 1, 0).scale(0.26, 0.17, 0.22).add(ico, col(0x8a847a)).pop();
    b.push().translate(0.1, 0.06, 0.34).rotate(0, 2, 0).scale(0.22, 0.13, 0.18).add(ico, col(0x6e6860)).pop();
    b.push().translate(0, 0.22, 0).scale(0.72, 0.36, 0.44).add(box, col(0x6b4a2a)).pop();
    b.push().translate(0, 0.39, 0).rotate(0, 0, Math.PI / 2).scale(0.55, 1, 1).add(new THREE.CylinderGeometry(0.225, 0.225, 0.73, 12), col(0x7a5632)).pop();
    for (const x of [-0.26, 0.26]) b.push().translate(x, 0.26, 0).scale(0.06, 0.46, 0.47).add(box, col(0x2e2a28)).pop();
    b.push().translate(0, 0.36, 0.23).scale(0.09, 0.11, 0.04).add(box, col(0xf0c040), [0, 0.6]).pop();
  } else if (kind === 'petroglyph') {
    // a standing stone with an ochre ibex and a sun scratched into its face
    b.push().translate(0, 0.62, 0).rotate(0.04, 0, 0.05).scale(0.52, 0.7, 0.16).add(new THREE.IcosahedronGeometry(1, 1), (p, _n, out) => out.set(0x7d766c).multiplyScalar(0.85 + 0.2 * Math.sin(p.x * 9 + p.y * 7))).pop();
    const och = col(0xb4532a);
    const line = (x0: number, y0: number, x1: number, y1: number): void => pole(b, x0, y0, 0.158, x1, y1, 0.158, 0.014, och, 4);
    line(-0.18, 0.62, 0.14, 0.64);
    line(-0.16, 0.62, -0.2, 0.44);
    line(-0.06, 0.63, -0.04, 0.45);
    line(0.06, 0.64, 0.04, 0.46);
    line(0.13, 0.64, 0.17, 0.46);
    line(0.14, 0.64, 0.22, 0.76);
    line(0.22, 0.76, 0.3, 0.74);
    line(0.21, 0.77, 0.12, 0.92);
    line(0.12, 0.92, 0.0, 0.96);
    line(0.23, 0.77, 0.18, 0.95);
    line(-0.18, 0.62, -0.24, 0.68);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      line(-0.14 + Math.cos(a) * 0.05, 1.0 + Math.sin(a) * 0.05, -0.14 + Math.cos(a) * 0.1, 1.0 + Math.sin(a) * 0.1);
    }
  } else if (kind === 'ribbon') {
    // a wish-ribbon snagged on a dry stem, streaming downwind
    const tint = [0xd43a30, 0x2f6fd0, 0xf0c63a, 0xf2efe6][variant % 4];
    pole(b, 0, 0, 0, 0.08, 0.95, 0.04, 0.016, col(0x6a5a40), 5);
    const seg = 8;
    const c = col(tint);
    let prevA = -1;
    let prevB = -1;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const x = 0.08 + t * 0.95;
      const y = 0.92 - t * t * 0.18 + Math.sin(t * 7) * 0.03;
      const a = b.vert(x, y + 0.055, 0.04 + Math.sin(t * 5) * 0.05, 0, 0, 1, c, t * t * 1.4, 0);
      const d = b.vert(x, y - 0.055, 0.04 + Math.sin(t * 5 + 0.6) * 0.05, 0, 0, 1, c, t * t * 1.4, 0);
      if (prevA >= 0) b.quad(prevA, prevB, d, a);
      prevA = a;
      prevB = d;
    }
  } else if (kind === 'snow_lotus') {
    // pale cupped petals round a golden heart, low among dark leaves
    const leaf = col(0x4c7a4a);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      b.push().translate(Math.cos(a) * 0.16, 0.05, Math.sin(a) * 0.16).rotate(0.25, -a + Math.PI / 2, 0).scale(0.07, 0.015, 0.2).add(ico, leaf).pop();
    }
    pole(b, 0, 0, 0, 0, 0.2, 0, 0.02, col(0x5c8a52), 5);
    for (let ring = 0; ring < 2; ring++) {
      const n = ring ? 6 : 8;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + ring * 0.4;
        const tilt = ring ? 1.05 : 0.6;
        b.push().translate(Math.cos(a) * 0.05, 0.24 + ring * 0.03, Math.sin(a) * 0.05).rotate(-tilt, -a + Math.PI / 2, 0).translate(0, 0, 0.1)
          .scale(0.055, 0.012, 0.13).add(ico, col(ring ? 0xf6f2e4 : 0xdfe8dc), [0, 0.12]).pop();
      }
    }
    b.push().translate(0, 0.29, 0).scale(0.05, 0.04, 0.05).add(ico, col(0xf2c84a), [0, 0.7]).pop();
  } else if (kind === 'feather') {
    // one great flight feather standing in the stones
    b.push().translate(-0.1, 0.05, 0.05).scale(0.14, 0.08, 0.12).add(ico, col(0x807a70)).pop();
    b.push().translate(0.1, 0.04, -0.04).scale(0.11, 0.07, 0.1).add(ico, col(0x6e6860)).pop();
    pole(b, 0, 0.02, 0, 0.1, 0.74, 0, 0.008, col(0xe8dcc0), 4);
    const seg = 7;
    let pa = -1;
    let pb = -1;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const w = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.075 + 0.006;
      const cx = 0.02 + t * 0.085;
      const y = 0.16 + t * 0.6;
      const c = col(0x3a281a).lerp(col(0xdccfb4), Math.max(0, 1 - t * 2.4));
      const a = b.vert(cx - w, y, 0, 0, 0, 1, c);
      const d = b.vert(cx + w * 0.7, y + 0.02, 0, 0, 0, 1, c);
      if (pa >= 0) b.quad(pa, pb, d, a);
      pa = a;
      pb = d;
    }
  } else if (kind === 'wall' || kind === 'tune' || kind === 'wormwood' || kind === 'thyme' || kind === 'buckthorn' || kind === 'currant') {
    foundGeometry(b, kind, variant, ico, box);
  }
  return b.build();
}

/**
 * The finds of orders 5.9 and 5.12a, each as itself in the grass: a thing good enough for your yurt's wall (a copper
 * pot, a horn cup, a bridle on a forked stick), a herder's stone with his flute and his cap left on it, and the four
 * plants picked from the saddle (wormwood's grey tufts, thyme's purple cushions, buckthorn in orange berry, a
 * currant in black). Built once a kind, about what the placements say: 0.6 m, 1.5 m, 1 m.
 */
function foundGeometry(b: MeshBuilder, kind: string, variant: number, ico: THREE.BufferGeometry, box: THREE.BufferGeometry): void {
  let seed = 7 + kind.length * 31 + variant * 17;
  const r = (): number => ((seed = (seed * 16807) % 2147483647) & 0xffff) / 0xffff;
  if (kind === 'wall') {
    // on a boulder that stands over the grass, so it is not lost in it
    b.push().translate(0, 0.22, 0).rotate(0.04, 0.5, 0.03).scale(0.46, 0.3, 0.38).add(new THREE.IcosahedronGeometry(1, 1), col(0x8a847a)).pop();
    b.push().translate(0.4, 0.1, 0.2).rotate(0, 1.1, 0).scale(0.22, 0.14, 0.18).add(ico, col(0x7a746a)).pop();
    b.push().translate(0, 0.36, 0);
    if (variant === 0) {
      // a copper pot with two ears
      const copper = col(0xc2702c);
      b.push().translate(0, 0.3, 0).add(new THREE.CylinderGeometry(0.2, 0.15, 0.3, 10), copper, [0, 0.25]).pop();
      b.push().translate(0, 0.45, 0).rotate(Math.PI / 2, 0, 0).add(new THREE.TorusGeometry(0.2, 0.022, 5, 12), col(0xd8924a), [0, 0.3]).pop();
      b.push().translate(0, 0.44, 0).add(new THREE.CylinderGeometry(0.18, 0.18, 0.01, 10), col(0x2a1a12)).pop();
      for (const s of [-1, 1]) b.push().translate(s * 0.215, 0.34, 0).rotate(0, 0, 0).add(new THREE.TorusGeometry(0.05, 0.012, 4, 8), col(0x3a3230)).pop();
    } else if (variant === 1) {
      // a horn cup, rimmed in silver, lying on its side
      // (it lies along the boulder's top, its curve flat on the stone: the boulder's crown is 0.52 m up)
      let px = -0.24, py = 0.175, pz = -0.06;
      for (let i = 0; i < 5; i++) {
        const t = i / 5, a = 0.15 + t * 0.9;
        const nx = px + Math.cos(a) * 0.1, ny = py - 0.011, nz = pz + Math.sin(a) * 0.1 * 0.7;
        pole(b, px, py, pz, nx, ny, nz, 0.075 - t * 0.055, col(0xe9dcb8).lerp(col(0x4a3524), t * t), 7);
        px = nx;
        py = ny;
        pz = nz;
      }
      b.push().translate(-0.245, 0.175, -0.06).rotate(0, 0, Math.PI / 2).add(new THREE.CylinderGeometry(0.082, 0.082, 0.03, 9), col(0xd6d8dc), [0, 0.35]).pop();
    } else {
      // a bridle hung on a forked stick: red straps, brass rings
      pole(b, 0, 0.1, 0, 0.03, 0.78, 0, 0.022, col(0x5a3d26), 5);
      pole(b, 0.03, 0.62, 0, 0.16, 0.8, 0, 0.016, col(0x5a3d26), 5);
      const red = col(0xa3271c);
      b.push().translate(0.05, 0.56, 0.02).rotate(0, 0, 0.2).scale(1, 1.5, 1).add(new THREE.TorusGeometry(0.11, 0.014, 4, 12), red).pop();
      b.push().translate(0.02, 0.5, 0.03).rotate(0, 0.9, 0.1).scale(1, 1.25, 1).add(new THREE.TorusGeometry(0.1, 0.012, 4, 12), red).pop();
      pole(b, 0.05, 0.4, 0.03, 0.12, 0.16, 0.12, 0.01, red, 4);
      pole(b, 0.0, 0.4, 0.03, -0.1, 0.14, 0.1, 0.01, red, 4);
      for (const [x, y] of [[0.05, 0.4], [-0.01, 0.42]]) b.push().translate(x, y, 0.04).add(new THREE.TorusGeometry(0.028, 0.008, 4, 8), col(0xe0a83a), [0, 0.5]).pop();
    }
    b.pop();
  } else if (kind === 'tune') {
    // the herder's stone, his felt folded on it, his flute across the felt and his white cap beside it
    // (a broad stone with a flat crown, 0.5 m up; the felt lies into it and hangs over its edge, it is not a box set
    // on a ball)
    b.push().translate(0, 0.2, 0).rotate(0.03, 0.4, 0.02).scale(0.62, 0.3, 0.52).add(new THREE.IcosahedronGeometry(1, 2), col(0x7d776d)).pop();
    b.push().translate(-0.6, 0.1, 0.3).rotate(0, 1.3, 0).scale(0.26, 0.13, 0.2).add(ico, col(0x8a847a)).pop();
    b.push().translate(0, 0.478, 0).rotate(0, 0.4, 0).scale(0.46, 0.035, 0.34).add(box, col(0xa3271c)).pop();
    b.push().translate(0, 0.498, 0).rotate(0, 0.4, 0).scale(0.4, 0.02, 0.28).add(box, col(0xe2d5b2)).pop();
    // (the felt's ends hang down the stone's sides)
    b.push().rotate(0, 0.4, 0).translate(0.265, 0.4, 0).rotate(0, 0, -1.0).scale(0.035, 0.2, 0.34).add(box, col(0xa3271c)).pop();
    b.push().rotate(0, 0.4, 0).translate(-0.265, 0.4, 0).rotate(0, 0, 1.0).scale(0.035, 0.2, 0.34).add(box, col(0xa3271c)).pop();
    pole(b, -0.3, 0.522, 0.1, 0.32, 0.522, -0.12, 0.014, col(0xd9b46a), 6);
    for (let i = 0; i < 4; i++) b.push().translate(0.02 + i * 0.07, 0.537, -0.012 - i * 0.025).scale(0.008, 0.004, 0.008).add(ico, col(0x2a1a12)).pop();
    b.push().translate(0.12, 0.605, 0.1).add(new THREE.ConeGeometry(0.1, 0.17, 8), col(0xf2ecdc)).pop();
    b.push().translate(0.12, 0.525, 0.1).add(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 8), col(0x1c1a18)).pop();
  } else if (kind === 'wormwood') {
    // grey-green tufts: a clump of thin upright stems, each feathered, paler at the tip
    for (let i = 0; i < 16; i++) {
      const a = r() * 6.283, d = r() * 0.2, h = 0.3 + r() * 0.28;
      const x = Math.cos(a) * d, z = Math.sin(a) * d, lx = Math.cos(a) * 0.3, lz = Math.sin(a) * 0.3;
      pole(b, x, 0, z, x + lx * h * 0.6, h, z + lz * h * 0.6, 0.009, col(0x8e9a84), 4);
      for (let j = 1; j <= 4; j++) {
        const t = j / 4.5;
        // (the leaves stand up along the stem, a feathered spike, not rungs)
        for (let q = 0; q < 2; q++) {
          b.push().translate(x + lx * h * 0.6 * t, h * t, z + lz * h * 0.6 * t).rotate(-1.0 - r() * 0.3, r() * 6.283, 0).translate(0, 0, 0.03).scale(0.016, 0.01, 0.05 * (1.2 - t * 0.5))
            .add(ico, col(0x7f8f7a).lerp(col(0xb2bfa8), t), [0, 0.04]).pop();
        }
      }
    }
  } else if (kind === 'thyme') {
    // purple cushions on dry ground: low green domes thick with flower, on a slab of pale rock that stands out of
    // the grass
    b.push().translate(0, 0.12, 0).rotate(0.03, 0.3, 0.02).scale(0.52, 0.2, 0.46).add(new THREE.IcosahedronGeometry(1, 1), col(0x9a948a)).pop();
    for (const [x, z, s, y0] of [[0, 0, 1, 0.3], [0.3, 0.12, 0.7, 0.24], [-0.22, 0.24, 0.6, 0.25], [-0.12, -0.28, 0.55, 0.25]]) {
      b.push().translate(x, y0, z).scale(0.24 * s, 0.11 * s, 0.22 * s).add(new THREE.IcosahedronGeometry(1, 1), col(0x56733f)).pop();
      for (let i = 0; i < 26 * s; i++) {
        const a = r() * 6.283, e = r() * 1.2;
        b.push().translate(x + Math.cos(a) * Math.sin(e) * 0.235 * s, y0 + Math.cos(e) * 0.118 * s, z + Math.sin(a) * Math.sin(e) * 0.215 * s).scale(0.026, 0.02, 0.026)
          .add(ico, col(r() < 0.3 ? 0xc79ae0 : 0x9a55c4), [0, 0.3]).pop();
      }
    }
  } else {
    // a bush about a metre high: buckthorn, thorny, narrow silver leaves and orange berries packed along the wood;
    // a currant, broad green leaves and strings of black berries
    const buck = kind === 'buckthorn';
    const wood = col(buck ? 0x6b5f52 : 0x5a4030);
    for (let i = 0; i < (buck ? 7 : 6); i++) {
      const a = (i / (buck ? 7 : 6)) * 6.283 + r(), lean = 0.25 + r() * 0.35, h = (buck ? 0.85 : 0.65) + r() * 0.3;
      const tx = Math.cos(a) * lean * h, tz = Math.sin(a) * lean * h;
      pole(b, Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05, tx, h, tz, 0.016, wood, 5);
      for (let j = 2; j <= 9; j++) {
        const t = j / 9.5;
        const x = tx * t, y = h * t, z = tz * t, la = r() * 6.283;
        if (buck) {
          b.push().translate(x, y, z).rotate(0.5, la, 0).translate(0, 0, 0.07).scale(0.014, 0.008, 0.075).add(ico, col(0x8fa08a).lerp(col(0xb9c4b0), r()), [0, 0.05]).pop();
          if (j > 3) for (let q = 0; q < 3; q++) b.push().translate(x + (r() - 0.5) * 0.06, y + (r() - 0.5) * 0.05, z + (r() - 0.5) * 0.06).scale(0.026, 0.026, 0.026).add(ico, col(r() < 0.5 ? 0xf2901c : 0xe6701a), [0, 0.45]).pop();
        } else {
          // (leaves every way about the wood, tilted each its own way, so the bush is a round mass and not shelves)
          for (let q = 0; q < 4; q++) {
            b.push().translate(x + (r() - 0.5) * 0.12, y + (r() - 0.5) * 0.1, z + (r() - 0.5) * 0.12).rotate(-0.5 + r() * 1.4, la + q * 1.57 + r(), (r() - 0.5) * 1.2).translate(0, 0, 0.07)
              .scale(0.075, 0.012, 0.085).add(ico, col(0x356b33).lerp(col(0x62a04c), r())).pop();
          }
          if (j % 2 === 0) for (let q = 0; q < 5; q++) b.push().translate(x + Math.cos(la) * 0.13, y - 0.02 - q * 0.036, z + Math.sin(la) * 0.13).scale(0.027, 0.027, 0.027).add(ico, col(0x1a0f22), [0, 0.12]).pop();
        }
      }
    }
  }
}
