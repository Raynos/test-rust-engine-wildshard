import type { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { noise2 } from '../../util/noise.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { stem } from '../growth.ts';
import { strike } from '../geology.ts';
import { cliffPoint } from '../scarps.ts';
import type { Zone } from '../zone.ts';
import { V } from './craft.ts';
import { leaf, star } from './orchardEdge.ts';

const foliage = [0x69962f, 0x7b9644, 0x95b538, 0x60833f, 0xa3bc48];
const shadow = [0x727c2d, 0x586d36, 0x447142, 0x5f7933, 0x375d39];
const heads = [0xf3c03a, 0xffad4a, 0xffe988, 0xffefad, 0xffefe1, 0xf39277];
const shale = [0xceaa86, 0xe5bf96, 0xc59178, 0xb89177, 0xdcad98, 0xdab18d];
type Local = (across: number, up: number, out: number) => Vector3;

/** Broken cap pieces follow the same gentle dip as the ledges below. */
function chip(b: MeshBuilder, local: Local, rng: Rng, size: number) {
  const width = size * rng.range(.58, .91);
  const height = size * rng.range(.255, .81);
  const offset = size * rng.range(.11, .34);
  const face = rng.pick(shale), level = local(0, 0, 0);
  const grade = strike(level.x, level.z);
  const corners = [[-1, -.33], [.94, -.46], [.98, .22], [.56, .72], [-.78, .78], [-.92, .54]];
  const crown = [], shoulder = [], foot = [];
  const block = { color: face, kind: KIND.rock, jitter: .052 };
  const bevel = { ...block, ao: .87 };
  const wall = { ...block, ao: [.44, .84] as [number, number] };
  for (const [u, v] of corners) {
    const x = u * width, z = v * size * .799;
    const point = local(x, 0, z);
    const y = (strike(point.x, point.z) - grade) * .67 - offset;
    crown.push(local(x * .814, y + rng.gauss() * .068, z * .69));
    shoulder.push(local(x, y - height * .25, z));
    foot.push(local(x * .687 - .144, y - height * rng.range(1.13, 1.61), z * .63 - .178));
  }
  b.quad(crown[0], crown[1], crown[2], crown[3], block);
  b.quad(crown[3], crown[4], crown[5], crown[0], block);
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    b.quad(crown[i], shoulder[i], shoulder[j], crown[j], bevel);
    b.quad(shoulder[i], foot[i], foot[j], shoulder[j], wall);
  }
  b.quad(foot[3], foot[2], foot[1], foot[0], wall);
  b.quad(foot[0], foot[5], foot[4], foot[3], wall);
}

function runner(b: MeshBuilder, c: MeshBuilder, local: Local, tangent: Vector3, rng: Rng, length: number) {
  const n = Math.max(4, Math.floor(length * 6.1)), drift = rng.range(-.54, .54);
  const path: Vector3[] = [];
  const width = rng.range(.271, .534);
  const side = rng.range(-.217, .217);
  for (let j = 0; j <= n; j++) {
    const u = j / n;
    const y = .016 - u * length;
    const bow = width * Math.sin(1.59 * Math.min(1, u * 4));
    const p = local(side + drift * u + .061 * Math.sin(7.183 * u), y, .079 + bow);
    path.push(p);
    if (!j) continue;
    const s = j % 2 ? -1 : 1;
    const tip = p.clone().addScaledVector(tangent, s * rng.range(.109, .223));
    tip.y -= rng.range(.131, .273);
    const stemWidth = tangent.clone().multiplyScalar(.063 * s);
    stemWidth.y += .048;
    stemWidth.x += rng.gauss() * .046;
    leaf(c, p, tip, stemWidth, rng.pick(u < .44 ? foliage : shadow));
  }
  stem(b, path, { r: .031, end: .008, sides: 3, colour: 0x747439, flex: .037, kind: KIND.foliage });
}

/** A thick finger of the root crown turns over the lip, forks at
 * the first joint, then presses back into the softer band below. */
function root(b: MeshBuilder, local: Local, rng: Rng) {
  const dir = rng.chance(.5) ? 1 : -1;
  const length = rng.range(1.11, 2.37), width = rng.range(.118, .217);
  const main = [local(-.72 * dir, -.049, -.84), local(-.27 * dir, .087, -.234),
    local(.056 * dir, .021, .23), local(.241 * dir, -.23, .553),
    local(.302 * dir, -.677, .699), local(.424 * dir, -length * .717, .407),
    local(1.137 * dir, -length, .269), local(1.484 * dir, -length * 1.27, -.334)];
  stem(b, main, { r: width, end: .045, sides: 6, colour: 0x785038, tip: 0x4b3940, grain: 2, twist: 1.46 });
  const spur = [main[3], local(-.034, -.506, .654), local(-.176 * dir, -.88, .718),
    local(-.635 * dir, -length, .422), local(-.862 * dir, -length * 1.2, -.291)];
  stem(b, spur, { r: width * .56, end: .021, sides: 5, colour: 0x99633a, tip: 0x593c35, grain: 1, twist: .87 });
  const path = [main[4], local(.297 * dir, -.774, .716),
    local(.242 * dir, -length * 1.215, .843), local(.393 * dir, -length * 1.74, .933)];
  stem(b, path, { r: .037, end: .006, sides: 4, colour: 0x824e35, flex: .19 });
}

export function verge(zone: Zone) {
  for (const id of ['orchard1', 'orchard2', 'westgate']) {
    const island = zone.isl(id), d = island.def;
    const wall = { ...island.flank, pos: island.colliderVerts };
    const k = zone.kit(id).at(0, 0, 0);
    const c = k.cloth, b = k.b, rng = new Rng(d.seed * 1279 + 83);
    const tops = detail(b, 'throughMid');
    const cover = detail(c, 'near');
    for (let i = 0; i < wall.segments; i++) {
      const a = cliffPoint(wall, i, 0), e = cliffPoint(wall, i + 1, 0);
      const n = Math.max(1, Math.round(a.distanceTo(e) / .971));
      for (let j = 0; j < n; j++) {
        const p = a.clone().lerp(e, (j + rng.range(.34, .66)) / n);
        if (id === 'orchard1' && p.x > -186.43 && p.z < 8.51) continue;
        if (id === 'westgate' && (p.x < -211 || Math.abs(p.z) > 12)) continue;
        const out = V(p.x - d.x, 0, p.z - d.z).normalize();
        const across = V(-out.z, 0, out.x);
        const local: Local = (x, y, z) => p.clone().addScaledVector(out, z)
          .addScaledVector(across, x).setY(p.y + y);
        const path = island.pathMask(p.x - d.x, p.z - d.z, true) > .38;
        if (rng.chance(.782)) chip(b, local, rng, rng.range(.67, path ? .931 : 1.263));
        if (path) continue;

        const cluster = noise2(p.x * .448, p.z * .448, d.seed + 3179);
        if (cluster < -.41 || rng.chance(.11)) continue;
        const size = rng.range(.368, .817) * (1 + cluster * .491);
        const moss = local(rng.gauss() * .135, -.147, rng.range(-.183, .089));
        b.push().translate(moss.x, moss.y, moss.z).rotateY(rng.range(-1, 1)).rotateZ(rng.range(-.18, .18));
        b.blob(size, rng.range(.162, .284), size * rng.range(.44, .873), 1,
          { color: [0x465630, rng.pick(foliage)], kind: KIND.grass, ao: [.51, 1], lump: [.163, 4.8] });
        b.pop();
        if (rng.chance(.256)) root(b, local, rng);
        const close = detail(b, 'near');
        if (rng.chance(.649 + cluster * .38)) {
          const length = rng.range(.543, rng.chance(.16) ? 3.01 : 1.774);
          runner(b, c, local, across, rng, length);
          if (rng.chance(.491)) runner(b, c, local, across, rng, length * .694);
        }
        const shade = rng.pick(heads);
        const flower = rng.chance(.708);
        for (let l = 0; l < 18; l++) {
          const x = rng.range(-.434, .434), z = rng.range(-.233, .254);
          const y = rng.range(.09, .453) + cluster * .101;
          const base = local(x, -.114, z);
          const tip = local(x + rng.gauss() * .163, y, z + rng.range(-.066, .221));
          leaf(c, base, tip, across.clone().multiplyScalar(rng.range(.016, .042)), rng.pick(foliage));
          if (flower && l % 7 === 0) star(c, tip, rng.range(.051, .104), shade);
        }
        close();
      }
    }
    tops();
    cover();
  }
}
