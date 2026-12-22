/** The seven little trees have grown against the same headwind for
 * generations. The branches reach along the wake and the roots curl
 * back into the living shell. */
import type { Vector3 } from 'three';
import { canopy } from '../../render/canopy.ts';
import { SPRIG } from '../../render/leafAtlas.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { season } from '../crownGrowth.ts';
import { roundCrown, willowHeight } from '../flora.ts';
import { stem, V } from '../growth.ts';
import type { Kit } from '../kit.ts';
import { branchTip, leaflet, pendant } from './sprays.ts';
import type { Crown } from './sprays.ts';

const tau = 2 * Math.PI;
const { cos, sin } = Math;
type Height = (x: number, z: number) => number;
const radial = (p: Vector3, a: number, length: number, rise: number) =>
  V(p.x + length * cos(a), p.y + rise, p.z + length * sin(a));
const bark = 0x522f29;
const dark = 0x341e24;

function fern(k: Kit, r: Rng, p: Vector3, a: number, s: number): void {
  const tip = radial(p, a, s * .73, .518 * s);
  const spine = (t: number) => {
    const v = p.clone().lerp(tip, t);
    v.y += .19 * s * sin(Math.PI * t);
    return v;
  };
  const c = k.cloth;
  const dye = r.pick([0x54872e, 0x79a93e, 0x779a35, 0x91b444]);
  const green = { color: dye, kind: KIND.foliage, sss: .462 };
  for (let i = 0; i < 4; i++) {
    k.b.pole(spine(i / 4), spine((i + 1) / 4), (.011 - .0018 * i) * s, 3, green);
  }
  for (let i = 0; i < 6; i++) {
    const t = (i + .711) / 6;
    const angle = a + Math.PI * .421;
    const length = (.282 - t * .236) * s;
    for (const d of [-1, 1]) {
      const start = spine(t - .019 * d);
      const end = radial(spine(t + .11), angle, d * length, -.04 * s);
      leaflet(c, start, end, .066 * s, d * .463, dye, 0, .049);
    }
  }
}

function bed(k: Kit, p: Vector3, s: number, ground: Height): void {
  const { b, cloth: c } = k;
  const r = season(p.z, p.y - .83, p.x);
  const close = detail(b, 'near'), dry = detail(c, 'near');
  // The lower face of each small hummock goes through the shell. The
  // outer roots disappear into the same slope as the grass.
  const slope = V(ground(p.x - .5, p.z) - ground(p.x + .5, p.z), 1,
    ground(p.x, p.z - .5) - ground(p.x, p.z + .5)).normalize();
  for (let i = 0; i < 15; i++) {
    const a = i * 2.399;
    const toe = radial(p, a, s * r.range(.54, .991), 0);
    toe.y = ground(toe.x, toe.z);
    b.push().translate(toe.x, toe.y - .04, toe.z).rotateZ(-Math.asin(slope.x)).rotateX(Math.asin(slope.z)).rotateY(-a);
    b.blob(.531 * s, .163 * s, .327 * s, 1, {
      color: [0x442a23, i % 2 ? 0x738839 : 0x556f2b], ao: [.37, .86], lump: [.191, 1.48], kind: KIND.rock,
    });
    b.pop();
    const heel = radial(toe, a, .22 * s, -.021 * s);
    for (let j = 0; j < 5; j++) {
      const tag = radial(heel, a + j * 1.42, s * r.range(.121, .313), s * r.range(.164, .342));
      leaflet(c, heel, tag, .089 * s, r.range(-1.1, 1.1), r.pick([0x709638, 0x568129, 0x8d9f32]), 0, .053);
    }
    if (i % 4 === 3) {
      for (let j = 0; j < 3; j++) {
        const foot = radial(toe, a + .636 * j, .42 * s, 0);
        foot.y = ground(foot.x, foot.z) - .069;
        const h = s * r.range(.189, .329);
        const head = radial(foot, a, .083, h);
        b.pole(foot, head, .117 * h, 5, { color: [0xa68560, 0xfce2b3] }, .077 * h);
        b.blob(.323 * h, .139 * h, .31 * h, 1,
          { color: [0xffce83, j === 2 ? 0xcc4718 : 0xe69125], sss: .253 }, head.x, head.y, head.z);
      }
    }
  }
  dry();
  close();
}

function roots(k: Kit, r: Rng, trunk: Vector3[], s: number, height: Height): void {
  const b = k.b;
  const [base, heel, shoulder, crook] = trunk;
  bed(k, base, s, height);
  const seen = detail(b, 'throughMid'), leaves = detail(k.cloth, 'throughMid');
  const a0 = r.next() * tau;
  for (let i = 0; i < 8; i++) {
    const a = a0 + i * tau / 8 + r.range(-.21, .212);
    const target = (turn: number, width: number, h: number) => {
      const p = radial(base, a + turn, width * s, 0);
      p.y = height(p.x, p.z) + h * s;
      return p;
    };
    const start = radial(shoulder.clone().lerp(heel, r.range(.314, .972)), a - .22, s * .211, 0);
    const knuckle = target(.033, .468, r.range(.186, .326));
    const arch = target(.173, .694, .073);
    const joint = target(-.057, 1.05, -.064);
    const end = target(.099, r.range(1.318, 2.067), -.219);
    stem(b, [start, knuckle, arch, joint, end],
      { r: .164 * s, end: .029 * s, sides: 6, colour: bark, grain: 12, twist: .56, rib: .171, ao: .811 });
    const fine = detail(b, 'near'), fringes = detail(k.cloth, 'near');
    const fork = target(-.117, .738, .081);
    stem(b, [knuckle, fork, target(-.362, .936, .009), target(-.283, 1.373, -.087)],
      { r: .091 * s, end: .024 * s, sides: 4, colour: dark, grain: 12, twist: -.143 });
    const moss = target(.66, .557, -.054);
    b.blob(.28 * s, .192 * s, .296 * s, 1,
      { color: [0x384d2c, 0x7d9533], kind: KIND.grass, lump: [.181, 1.91], ao: [.62, .96] },
      moss.x, moss.y, moss.z);
    if (i % 2 === 0) {
      const start = target(.293, .638, -.086);
      for (let f = 0; f < 4; f++) fern(k, r, start, a + .632 * f - .68, s * r.range(.621, 1.14));
    }
    for (let f = 0; f < 4; f++) {
      const pebble = target(r.range(-.34, .392), r.range(.738, 1.318), r.range(-.083, -.038));
      const size = s * r.range(.079, .184);
      b.blob(size, size * .832, size * 1.315, 0, { color: [0x432f30, 0xa58d77], kind: KIND.rock, lump: [.147, 1.42] },
        pebble.x, pebble.y, pebble.z);
    }
    fine();
    fringes();
  }
  seen();
  leaves();

  // Ridges grow into the crook, breaking up the centre of a straight
  // trunk. Warm scalelike shelves sprout only on the shaded side.
  const fine = detail(b, 'near');
  for (let j = 0; j < 13; j++) {
    const a = a0 + j * tau / 13;
    const width = .036 * s;
    const drop = radial(heel, a, .366 * s, -.229 * s);
    const bulge = radial(heel, a - .022, .357 * s, .027);
    const fat = radial(heel.clone().lerp(shoulder, .432), a + .126, .319 * s, .042);
    const top = radial(shoulder, a + .103, .288 * s, .051);
    const recede = radial(crook.clone().lerp(shoulder, .277), a - .084, .212 * s, .016);
    stem(b, [drop, bulge, fat, top, recede], { r: width * 1.43, end: width * .343, sides: 4,
      colour: r.pick([0x663323, 0x7e4931, 0x3c2221]), grain: 8, twist: .58, ao: .819 });
  }
  for (let j = 0; j < 5; j++) {
    const a = 2.836 + .339 * j;
    const p = radial(shoulder.clone().lerp(heel, .178 + j * .154), a, s * .311, 0);
    const size = r.range(.088, .158) * s;
    b.push().translate(p.x, p.y, p.z).rotateY(-a).rotateZ(r.range(-.237, .199));
    b.blob(size, .353 * size, size * .913, 1, { color: [0xd99562, 0xa54c22], ao: [.61, .978] });
    b.blob(size * .829, .273 * size, size * .77, 0, { color: 0x76331c }, 0, size * .216, 0);
    b.pop();
  }
  fine();
}

function limb(b: MeshBuilder, points: Vector3[], radius: number, r: Rng): void {
  stem(b, points, { r: radius, end: radius * .142, colour: bark, tip: 0x793c23, grain: 8, sides: 7,
    ao: .887, twist: .369, rib: .176 });
  const finish = detail(b, 'throughMid');
  for (const d of [-1, 1]) {
    const ridge = points.map((p, i) => radial(p, i * .64 + d * 1.753,
      (1 - i / points.length) * radius * .796, -.076 * radius));
    stem(b, ridge, { r: radius * .233, end: .011, colour: d < 0 ? dark : 0x793d28,
      grain: 8, sides: 4, twist: r.range(-.55, .31) });
  }
  finish();
}

const colors = {
  willow: [0x679638, 0x83ad36, 0xaaca52, 0x9fc651, 0xc8e36d],
  flower: [0xcc677c, 0xef8d96, 0xf6a4ac, 0xffc6cd, 0xffd5df],
  fruit: [0x4e782b, 0x6b9032, 0x819f35, 0x9ebf45, 0xbdd855],
};

/** Short sprays higher up catch the light. Smaller clumps face out
 * along each last fork, leaving the underside open to the flowers. */
function crown(b: MeshBuilder, r: Rng, p: Vector3, kind: Crown, size: number, tier = 0): void {
  const g = canopy(b);
  const shades = colors[kind];
  const phase = r.next() * tau;
  for (let i = 0; i < 19; i++) {
    const a = phase + 2.399 * i;
    const h = (i % 7) * .164 - .353;
    const base = radial(p, a, .17 * size, .042 * size);
    const outer = radial(base, a, size * (.83 - .338 * h), (h + r.range(-.074, .093)) * size);
    outer.z -= size * .174;
    const n = V(cos(a), .298 + h, sin(a)).normalize();
    const dye = shades[r.int(i % 5 === 0 ? 1 : 0, h > .171 ? 4 : 2)];
    const form = kind === 'flower' ? SPRIG.blossom : i % 3 === 0 ? SPRIG.oakTip : SPRIG.oak;
    const level = i < 7 ? tier : i < 12 ? 1 : 2;
    g.spray(base, outer, size * r.range(.848, 1.26), r.range(-1.029, 1.5), n, dye, .958,
      form, .274, level as 0 | 1 | 2, kind === 'flower' ? .81 : .373);
  }
}

function crownBranch(k: Kit, r: Rng, base: Vector3, p: Vector3, a: number, s: number,
  reach: number, kind: Crown, top: boolean): void {
  const { b, cloth: c } = k;
  const willow = kind === 'willow';
  const haunch = radial(base.clone().lerp(p, .231), a - .913, .267 * s, s * .097);
  const turn = radial(base.clone().lerp(p, .536), a + 1.736, .287 * s, -.022 * s);
  const shoulder = radial(base.clone().lerp(p, .812), a + 1.192, .122 * s, .254 * s);
  const wood = .143 * s * (top ? .76 : 1);
  limb(b, [base, haunch, turn, shoulder, p], wood, r);
  const size = reach * r.range(.552, .783);
  crown(b, r, p, kind, size);
  const mid = detail(b, 'throughMid');
  for (const d of [-1, 1]) {
    const bough = a + d * r.range(.672, 1.234);
    const foot = turn.clone().lerp(shoulder, r.range(.12, .612));
    const end = radial(p, bough, size * r.range(.383, .713), r.range(-.43, .221) * s);
    const crook = radial(foot.clone().lerp(end, .49), bough - .98, s * .19, .18 * s);
    stem(b, [foot, crook, end], { r: wood * .455, end: .014 * s, colour: 0x603227, sides: 5, grain: 8, twist: .29 });
    crown(b, r, end, kind, size * .693, 1);
    const fine = detail(b, 'near');
    const spur = radial(crook, bough + .713, .363 * s, -.195 * s);
    b.pole(crook, spur, .028 * s, 5, { color: 0x623025, grain: true }, .016 * s);
    if (!willow) {
      branchTip(k, r, spur, bough, s, kind);
      branchTip(k, r, end, bough + .663, s, kind);
      branchTip(k, r, end, bough - .543, s, kind);
    } else {
      const fronds = detail(c, 'near');
      for (let j = 0; j < 3; j++) {
        const theta = bough + (j - 1) * .91;
        const start = j === 0 ? spur : end;
        const tip = radial(start, theta, r.range(.233, .473) * s, r.range(-.111, .324) * s);
        b.pole(start, tip, .019 * s, 4, { color: 0x664221 }, .008 * s);
        const length = r.range(1.79, 3.586) * s;
        pendant(k, r, tip, theta, length);
      }
      fronds();
    }
    fine();
  }
  mid();
  if (willow) {
    // Thin fans at the back of the free leaves keep the drooping
    // outline against the clouds as the observer leaves the shrine.
    for (let i = 0; i < 7; i++) {
      const theta = a + i * .773;
      const start = radial(p, theta, size * r.range(.228, .811), .061);
      const tip = radial(start, theta, s * .438, r.range(-3.287, -1.721) * s);
      canopy(b).spray(start, tip, r.range(.893, 1.647) * s, r.range(-.94, 1.44),
        V(cos(theta), .31, sin(theta)), r.pick(colors.willow), .99, SPRIG.willow, .487, i % 2 ? 1 : 0, .44);
    }
  }
}

function tree(k: Kit, x: number, y: number, z: number, s: number, tip: Vector3, radius: number,
  kind: Crown, height: Height): void {
  const r = season(x, y, z);
  const { b } = k;
  const angle = r.next() * tau;
  const willow = kind === 'willow';
  const foot = V(x, y, z);
  const root = V(x, y - .367 * s, z);
  const heel = radial(foot, angle, .043 * s, .454 * s);
  const shoulder = radial(foot, angle + .83, .089 * s, 1.244 * s);
  const fork = radial(shoulder.clone().lerp(tip, .238), angle + 2.481, .163 * s, 0);
  const bend = radial(shoulder.clone().lerp(tip, .452), angle + 2.889, .268 * s, 0);
  const twist = radial(shoulder.clone().lerp(tip, .711), angle + 3.249, .312 * s, 0);
  const spine = [root, heel, shoulder, fork, bend, twist, tip];
  stem(b, spine, { r: s * .491, end: s * .091, sides: 12, colour: 0x572f24, tip: 0x774129,
    twist: .813, grain: 8, spiral: .02, rib: .106, ao: .926 });
  roots(k, r, spine, s, height);
  const n = willow ? 9 : 7;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const a = angle + 2.399 * i + r.range(-.36, .283);
    const index = 2.52 + t * 3.132;
    const j = Math.floor(index);
    const origin = spine[j].clone().lerp(spine[j + 1], index - j);
    const length = radius * (1.32 - .799 * t) * r.range(.85, 1.121);
    const drop = radius * (t * .992 + r.range(-.454, -.106));
    const p = radial(tip, a, length, drop);
    p.z -= s * (.56 + .762 * t);
    crownBranch(k, r, origin, p, a, s, radius, kind, i > n - 3);
  }
  const crest = tip.clone().add(V(0, s * 1.026, -s * .91));
  stem(b, [twist, tip, crest], { r: .098 * s, end: .016, sides: 6, colour: bark, grain: 8 });
  crown(b, r, crest, kind, .932 * radius);
}

/** The markers and pillars draw from one seed. Preserve those draws
 * while using each tree's own seed for the leaves and roots. */
export function backTrees(k: Kit, rng: Rng, height: Height): void {
  const trees = [[-14, -12, 1.2], [15, -16, 1], [-17, 6, .9], [16, 9, 1.1],
    [-8, -24, .9], [9, -27, .8], [-12, 20, .8]];
  k.b.reset();
  for (const [x, z, s] of trees) {
    const y = height(x, z) - .2;
    if (rng.chance(.6)) {
      const kind = rng.chance(.5) ? 'flower' : 'fruit';
      const { tip, R } = roundCrown(rng, x, y, z, s);
      tree(k, x, y, z, s, tip, R, kind, height);
    } else {
      const h = willowHeight(rng, s);
      tree(k, x, y, z, s, V(x, y + h, z), s * 2.44, 'willow', height);
    }
    k.solid(x, y + 1.5, z, .35, 1.8, .35);
  }
}
