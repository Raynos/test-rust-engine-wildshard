import * as THREE from 'three';
import { G } from '../../core/g.ts';
import { mulberry32 } from '../../core/math.ts';
import type { Rng } from '../../core/math.ts';
import { TOWN } from '../zone.ts';
import { makePropMaterial, M, S } from './kit.ts';
import type { Area, Batch } from './kit.ts';
import { loomPanel } from './shelter.ts';

type Point = [number, number];
const pi = Math.PI;
export type HouseStyle = 'warden' | 'archive' | 'nettle' | 'forge' | 'kettle' | 'shore';

const STYLE = {
  warden: { door: 0x253f51, stone: 0xbf9d70, frieze: 0x455e6a, metal: 0xb6803e, wood: 0x65452d },
  archive: { door: 0x4b5c48, stone: 0xbba17d, frieze: 0x657458, metal: 0xab8554, wood: 0x745435 },
  nettle: { door: 0x76523c, stone: 0xa48968, frieze: 0x946344, metal: 0x976641, wood: 0x5d432d },
  forge: { door: 0x49372e, stone: 0x9f7858, frieze: 0x6d4b3d, metal: 0x65554a, wood: 0x49342a },
  kettle: { door: 0x78503c, stone: 0xc2a279, frieze: 0x9e744d, metal: 0xc3965c, wood: 0x674f39 },
  shore: { door: 0x3e5a54, stone: 0xb69b77, frieze: 0x8f775d, metal: 0x997348, wood: 0x634a32 },
};

const timber = { surf: S.WOOD, ground: null };
const sandrock = { surf: S.STONE, ground: null };
const fitting = { surf: S.METAL, ground: null };

function oxide(base: number, v: number) {
  return new THREE.Color(base).multiplyScalar(v).getHex();
}

/** Convex facing stone, tapered into the earthen wall, with its own hard edges. */
function facing(b: Batch, front: Point[], z: number, thickness: number, color: number, surf: number = S.STONE) {
  const xy = front.slice();
  const centreX = xy.reduce((s, p) => s + p[0], 0) / xy.length;
  const centreY = xy.reduce((s, p) => s + p[1], 0) / xy.length;
  const n = xy.length;
  const orientation = xy.reduce((sum, [x, y], i) => sum + x * xy[(i + 1) % n][1] - xy[(i + 1) % n][0] * y, 0);
  if (orientation < 0) xy.reverse();
  const positions = xy.flatMap(([x, y]) => [x, y, z]);
  positions.push(...xy.flatMap(([x, y]) => [x + (x - centreX) * .047, y + (y - centreY) * .047, z - thickness]));
  const indices: number[] = [];
  for (let i = 1; i < n - 1; i++) indices.push(0, i, i + 1);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    indices.push(i, n + i, j, j, n + i, n + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  const faces = g.toNonIndexed();
  faces.computeVertexNormals();
  b.add(faces, null, { color, surf, ground: null });
}

function block(b: Batch, x: number, y: number, z: number, w: number, h: number, depth: number, color: number, r: Rng) {
  const left = x - w / 2, right = x + w / 2;
  const l = .018 + .058 * r(), t = .016 + .036 * r(), a = r() * .016, d = r() * .013;
  facing(b, [
    [left, y + t], [left + l, y + a], [right - l * .8, y], [right, y + t * .56],
    [right - .009, y + h - t], [right - l, y + h - d], [left + l * .7, y + h], [left + .01, y + h - t * .7],
  ], z, depth, color);
}

function baseCourses(b: Batch, w: number, d: number, style: HouseStyle, seed: number) {
  const look = STYLE[style];
  const r = mulberry32(seed);
  for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const front = Math.abs(Math.sin(a)) < .01;
    const radius = (front ? d : w) / 2;
    const half = (front ? w : d) / 2;
    b.frame(0, 0, 0, a, () => {
      for (let course = 0; course < 3; course++) {
        const foot = -.24 + course * .296;
        let left = -half + .055;
        while (left < half - .18) {
          const size = Math.min(.41 + r() * .52 - course * .042, half - .044 - left);
          const cx = left + size / 2;
          left += size + .012 + r() * .014;
          if (a === 0 && Math.abs(cx) - size / 2 < .654) continue;
          const weathered = oxide(look.stone, .71 + .31 * r() + course * .049);
          block(b, cx, foot + .025 * r(), radius + .026 + (3 - course) * .014 + r() * .021,
            size, .278 - r() * .029, .135 + r() * .032, weathered, r);
        }
      }
    });
  }
}

function upperFrieze(b: Batch, width: number, depth: number, height: number, style: HouseStyle, seed: number) {
  const r = mulberry32(seed ^ 0x3c9715c);
  const look = STYLE[style];
  const z = depth * .4795, y = height + .016;
  const left = -width * .47;
  const right = width * .47;
  const painted = style === 'archive' || style === 'warden' || style === 'kettle' || style === 'shore';
  b.box(0, y + .345, z - .141, width * .951, .071, .314, { ...sandrock, color: oxide(look.stone, 1.048) });
  b.box(0, y + .04, z + .019, width * .929, .095, .037, { ...sandrock, color: oxide(look.stone, .846) });
  if (style === 'shore') {
    const returnZ = depth * .477;
    for (const side of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const front = Math.abs(Math.sin(side)) < .01;
      const half = (front ? width : depth) * .468;
      b.frame(0, 0, 0, side, () => {
        const edge = front ? returnZ : width * .477;
        for (let x = -half + .28; x < half - .14; ) {
          const w = Math.min(half - x, .446 + .314 * r());
          const ht = .142 + .079 * r();
          b.box(x, height + .405 + .016 * r(), edge - .099, w - .019, ht, .296,
            { ...sandrock, color: oxide(look.stone, .91 + .11 * r()), taper: .035, rz: .033 * (r() - .5) });
          x += w + .218 + r() * .042;
        }
      });
    }
  }
  if (painted) {
    b.box(0, y + .169, z + .015, width * .907, .103, .023,
      { ...sandrock, color: oxide(look.stone, .966) });
    for (let x = left + .18; x < right - .202; x += .28 + r() * .065) {
      if (r() < .124) continue;
      const dy = .013 * (r() - .5), s = .076 + r() * .02;
      facing(b, [[x - s, y + .2 + dy], [x, y + .254 + dy], [x + s, y + .2 + dy], [x, y + .176 + dy]],
        z + .031, .015, oxide(look.frieze, .73 + .23 * r()));
    }
  }
}

function wornPlaster(b: Batch, w: number, d: number, style: HouseStyle, seed: number) {
  const r = mulberry32(seed ^ 0xde25cb);
  const look = STYLE[style];
  for (const sign of [-1, 1]) {
    const z = d / 2;
    const centre = w * (.277 + r() * .082) * sign;
    const eye = .72 + .18 * r();
    for (let j = 0; j < 3; j++) {
      const y = eye + .158 * j;
      for (let i = 0; i < 3 - j; i++) {
        const x = centre + ((i + .5 * j) * .286 - .275) * sign + .039 * r();
        const color = oxide(look.stone, .85 + .14 * r());
        block(b, x, y, z + .006 + .021 * r(), .247 + .024 * r(), .128 + .012 * r(), .044, color, r);
      }
    }
  }
}

function tradeMark(b: Batch, w: number, d: number, h: number, style: Exclude<HouseStyle, 'shore'>) {
  const look = STYLE[style];
  const markSize = style === 'warden' ? .94 : .727;
  const cy = h - .59, cx = w * .27, z = .479 * d + .061;
  b.box(cx, cy - markSize * .28, z - .025, markSize, markSize * .64, .081,
    { ...timber, color: oxide(look.wood, .72), taper: .021, rz: -.024 });
  b.box(cx, cy - markSize * .249, z + .022, markSize * .931, .021, .022, { ...fitting, color: look.metal });
  const draw = (points: Point[]) => facing(b, points.map(([x, y]) => [cx + x * markSize, cy + y * markSize]),
    z + .034, .018, oxide(look.stone, 1.28));
  const line = (ax: number, ay: number, bx: number, by: number, r = .028) =>
    b.beam(cx + ax * markSize, cy + ay * markSize, z + .033, cx + bx * markSize, cy + by * markSize,
      z + .033, r, { ...sandrock, color: oxide(look.stone, 1.29), round: true });
  if (style === 'forge') {
    draw([[-.34,.15],[.33,.15],[.241,.036],[.102,.015],[-.154,.015],[-.298,.053]]);
    draw([[-.154,.025],[.102,.025],[.069,-.091],[-.097,-.091]]);
    draw([[-.097,-.08],[.069,-.08],[.194,-.135],[.191,-.176],[-.177,-.176],[-.181,-.134]]);
  } else if (style === 'archive') {
    draw([[-.266,-.164], [.249,-.164], [.249,.199], [-.203,.199], [-.266,.118]]);
    for (let i = 0; i < 3; i++) b.beam(cx - .15 * markSize, cy + (.092 - i * .088) * markSize, z + .043,
      cx + (.086 + .02 * i) * markSize, cy + (.092 - i * .088) * markSize, z + .043, .014, { ...timber, color: look.wood });
  } else if (style === 'nettle') {
    const coil = new THREE.TorusGeometry(markSize * .107, .015, 5, 12);
    b.add(coil, M(cx - .14 * markSize, cy + .038 * markSize, z + .042), { ...sandrock, color: oxide(look.stone, 1.27) });
    coil.dispose();
    line(-.22,-.027,-.102,-.141);
    line(-.102,-.141,.087,-.123);
    line(.087,-.123,.225,.011);
    line(.225,.011,.262,.164);
  } else if (style === 'kettle') {
    draw([[-.185,.017],[.181,.017],[.294,-.05],[.184,-.12],[.114,-.18],[-.105,-.17],[-.194,-.112]]);
    line(-.066,.056,-.098,.132);
    line(-.098,.132,-.047,.224);
    line(.076,.054,.112,.141);
    line(.112,.141,.083,.216);
  } else {
    draw([[-.247,.164],[.247,.164],[.219,-.013],[.094,-.137],[0,-.192],
      [-.106,-.137],[-.22,-.013]]);
    b.beam(cx, cy - .078 * markSize, z + .05, cx, cy + .11 * markSize, z + .05,
      .021, { ...fitting, color: look.wood });
  }
}

export function houseTrim(b: Batch, w: number, d: number, h: number, style: HouseStyle, seed: number) {
  baseCourses(b, w, d, style, seed);
  upperFrieze(b, w, d, h, style, seed);
  wornPlaster(b, w, d, style, seed);
  if (style !== 'shore') tradeMark(b, w, d, h, style);
}

export function stonestairs(b: Batch, w: number, d: number, h: number, style: HouseStyle, seed: number) {
  const r = mulberry32(seed ^ 0x3b9d1b7a);
  const stone = STYLE[style].stone;
  const count = Math.ceil(h / .3);
  for (let i = 0; i < count; i++) {
    const y = (i + 1) * h / count;
    const x = w / 2 + .55, z = d / 2 - .4 - i * .42;
    b.box(x, y - .036, z, .995, .045, .438, {
      ...sandrock, color: oxide(stone, .83 + .19 * r()), ry: .012 * (r() - .5), taper: .013,
    });
    block(b, x + .003 * r(), y - .223, z + .228, .972 - .014 * r(), .204, .055, oxide(stone, .78 + .14 * r()), r);
  }
}

export function closedDoor(b: Batch, d: number, style: HouseStyle) {
  const look = STYLE[style], z = d / 2 + .041;
  // The inner door belongs to the same wall as the collider. Bright stone and
  // thick timber jambs push past it far enough to cast real reveal shadows.
  b.box(0, .103, z - .024, 1.119, 1.974, .097, { ...timber, color: oxide(look.door, .71), tint: .1 });
  b.box(0, 1.908, z + .016, 1.164, .17, .122, { ...timber, color: look.wood, ry: -.008 });
  for (const sign of [-1, 1]) b.box(sign * .578, .101, z + .053, .128, 1.825, .18,
    { ...timber, color: oxide(look.wood, .892 + sign * .061), rz: sign * .013 });
  b.box(0, -.031, z + .207, 1.56, .143, .519, { ...sandrock, color: oxide(look.stone, .929), taper: .026 });
}

export function portal(b: Batch, d: number, style: HouseStyle, seed: number) {
  const r = mulberry32(seed ^ 0xde229);
  const look = STYLE[style], z = d / 2 + .041;
  const rise = 1.402;
  // The planks follow the barrel arch, and are packed into its existing sill.
  for (let i = 0; i < 7; i++) {
    const x = -.499 + i * .167;
    const tip = rise + .497 * Math.sqrt(Math.max(.068, 1 - (x / .64) ** 2));
    b.box(x, .13, z + .041 - .007 * r(), .156 - .009 * r(), tip - .13, .068,
      { ...timber, color: oxide(look.door, .76 + .35 * r()), rz: .009 * (r() - .5) });
  }
  for (const sign of [-1, 1]) {
    for (let course = 0; course < 4; course++) {
      block(b, sign * (.664 + .024 * (course % 2)), .096 + course * .327, z + .184 + .011 * r(),
        .219 + .052 * r(), .304, .151, oxide(look.stone, .88 + .17 * r()), r);
    }
  }
  for (let i = 0; i < 9; i++) {
    const a = i * Math.PI / 9 + .015, e = (i + 1) * Math.PI / 9 - .015;
    const hole = (t: number): Point => [.568 * Math.cos(t), rise + .483 * Math.sin(t)];
    const brim = (t: number): Point => [.8 * Math.cos(t), rise + (.705 + (i === 4 ? .055 : 0)) * Math.sin(t)];
    facing(b, [hole(a), brim(a), brim(e), hole(e)], z + .163 + .019 * r(), .162,
      oxide(look.stone, .849 + .18 * r()));
  }
  for (const yy of [.471, 1.152]) {
    b.box(0, yy, z + .079, .974, .083, .038, { ...timber, color: oxide(look.wood, .85) });
    for (const hx of [-.423, .42]) b.cyl(hx, yy + .039, z + .107, .023, .024, .028,
      { ...fitting, color: look.metal, seg: 6, rx: Math.PI / 2 });
  }
  b.add(new THREE.TorusGeometry(.053, .012, 4, 10), M(.174, .867, z + .118, .018, -.12),
    { ...fitting, color: look.metal });
}

export function windowJamb(b: Batch, x: number, y: number, d: number, style: HouseStyle) {
  const look = STYLE[style], z = d / 2 + .016;
  b.box(x, y - .085, z + .049, .687, .101, .187, { ...sandrock, color: look.stone });
  b.box(x, y + .676, z + .018, .632, .115, .128, { ...timber, color: look.wood, rz: .009 });
  for (const sign of [-1, 1]) b.box(x + .264 * sign, y + .013, z + .021, .095, .665, .126,
    { ...sandrock, color: oxide(look.stone, sign < 0 ? .915 : .98), rz: .021 * sign });
  for (let i = -1; i <= 1; i++) b.beam(x - .211, y + .298 + .097 * i, z + .043,
    x + .213, y + .541 + .097 * i, z + .043, .017, { ...timber, color: oxide(look.wood, .88) });
}

/** Both trade awnings hang from the live workshop. Keep the same draw
 * stream and footprint as the old stalls. */
export function tradeCanopy(A: Area, x: number, y: number, z: number, yaw: number, w: number, d: number, h: number, reach: number, style: 'nettle' | 'forge') {
  const b = A.props, look = STYLE[style], r = A.rng;
  const sag = .174 + r() * .071, fold = .071 + r() * .036;
  const colors = style === 'nettle' ? [0x924532, 0xd1ac77] : [0x4d3f37, 0x985d41];
  const top = (u: number, v: number): [number, number, number] => [
    (u - .5) * w,
    h - .434 * v - sag * Math.sin(v * Math.PI) * (.82 + .18 * Math.sin(u * Math.PI)) +
      fold * Math.sin(Math.PI * u * 8) * Math.sin(v * Math.PI),
    d + .047 + (reach - .047) * v,
  ];
  b.frame(x, y, z, yaw, () => {
    for (const sign of [-1, 1]) b.beam(sign * (w / 2 - .147), -.19, d + reach - .081,
      sign * (w / 2 - .087), h - .414, d + reach - .061, .043,
      { ...timber, color: look.wood, round: true, t2: .036 });
    b.beam(-w / 2 - .04, h - .463, d + reach - .057, w / 2 + .055, h - .454, d + reach - .05, .043,
      { ...timber, color: look.wood, round: true });
    b.add(loomPanel(16, 8, top), null, { surf: S.FLY, color: colors[0], dye: colors[1], ground: null, double: true });
    b.add(loomPanel(16, 2, (u, v) => {
      const [x0, y0, z0] = top(u, 1);
      return [x0, y0 - v * (.118 + .039 * Math.cos(u * Math.PI * 16)), z0 + v * .02];
    }), null, { surf: S.CLOTH, color: colors[0], ground: null, double: true });
  });
}

export function finishTownDetail(
  A: Area, batch: Batch, parent: THREE.Object3D,
  name = 'masonry', center: { x: number; y: number; z: number } = TOWN, range = 65,
) {
  const mesh = batch.build(makePropMaterial(A.dust), `lastwater:${name}`);
  mesh.userData.sunCaster = true;
  parent.add(mesh);
  G.stage?.late.push(() => {
    const eye = G.camera.position;
    const limit = range + (mesh.visible ? 2 : -2);
    mesh.visible = (eye.x - center.x) ** 2 + (eye.y - center.y) ** 2 + (eye.z - center.z) ** 2 < limit ** 2;
  });
}

export function gateTextile(b: Batch, dye: number) {
  const dyedWood = { ...timber, color: 0x644934, color2: 0x99714a, round: true };
  b.beam(-4.075, 5.497, -0.038, 4.08, 5.507, .012, .161, { ...dyedWood, t2: .144 });
  b.beam(-4.025, 4.908, -0.021, 4.05, 4.895, .015, .092, { ...dyedWood, t2: .106 });
  for (const s of [-1, 1]) {
    b.beam(s * 4.01, 4.47, .034, s * 3.305, 4.913, -.007, .118, { ...dyedWood, t2: .089 });
    for (let i = 0; i < 3; i++) {
      b.beam(s * (3.879 + .051 * i), 5.526, -.022, s * (3.921 + .051 * i), 5.526, -.022, .172,
        { ...dyedWood, color: 0x9b754e, round: true });
    }
  }
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 1.234, broad = i === 2;
    const w = broad ? 1.031 : .804 + .065 * (i % 2);
    const l = broad ? 1.82 : 1.534 - Math.abs(2 - i) * .081;
    const at = (u: number, v: number): [number, number, number] => [
      x + (u - .5) * w + .035 * v * Math.sin(i),
      4.876 - v * l + Math.max(0, v - .76) * (.36 - Math.abs(u - .5) * .72),
      .015 + .091 * Math.sin(pi * v) * (.5 + Math.sin(pi * u) * .5),
    ];
    b.add(loomPanel(4, 6, at), null, {
      surf: S.FLY, color: i % 2 ? 0xc6ac77 : dye, dye: i % 2 ? dye : 0x8d744f,
      ground: null, double: true, sway: (_x,y) => Math.pow(Math.max(0, (4.876 - y) / l), 1.3) * .53,
    });
    for (const s of [-1, 1]) {
      b.beam(x + s * w * .363, 4.94, -.091, x + s * w * .379, 4.802, .071, .019,
        { ...dyedWood, color: 0xbf9860, close: true });
    }
  }
}

export function approachBands(A: Area, detail: Batch, x: number, z: number, yaw: number) {
  const r = mulberry32(0xd0a2c ^ Math.round(x * 74));
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const side of [-1, 1]) {
    for (let j = 0; j < 19; j++) {
      const v = (j - 10) * .619;
      const u = side * (2.333 + (.064 * Math.cos(j * .63) + .066 * r()) + .045 * Math.pow(j * .212 - 2, 2));
      const px = x + c * u + s * v, pz = z + c * v - s * u;
      const y = A.h(px,pz), w = .457 + .261 * r(), d = .565 + .029 * r();
      if (j > 1 && r() < .127) continue;
      const h0 = A.h(px - s * .34,pz - c * .34), h1 = A.h(px + s * .34,pz + c * .34);
      const sx = A.h(px + c * .35,pz - s * .35) - A.h(px - c * .35,pz + s * .35);
      detail.box(px, y - .025 - .025 * Math.pow(Math.abs(j - 10) / 10, 1.8), pz, w, .055, d,
        { ...sandrock, color: oxide(0xad8c67, .95 + .2 * r()), taper: .082, ry: yaw + .084 * (r() - .5),
          rx: -.5 * (h1 - h0) / .34, rz: .5 * sx / .35 });
    }
  }
}
