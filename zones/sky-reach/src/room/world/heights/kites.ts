/** Suli recognises the dye. A stolen bolt makes a scarlet wing and
 * leaves enough selvage for several of the little red tails. */
import type { Vector3 } from 'three';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, V, brass, hemp, panel } from '../kitewick/craft.ts';
import { bone, honey, hide, ink, iron, oak, plain, sew, wine } from '../camp/thread.ts';

const { sin, abs } = Math;
const scarlet = 0xe72e24;
const touches = [scarlet, 0xae3055, 0xf46626];
const tints = [0x981f36, 0x591b44, 0xaa2939];

/** Wing stations, wing root to leading tip. The scallops are cuts in
 * the reed frame, rather than a pattern floating on top of the silk. */
const edge = [
  [0, 0.386, -0.532],
  [0.146, 0.288, -0.307],
  [0.312, 0.314, -0.364],
  [0.454, 0.423, -0.127],
  [0.59, 0.51, -0.211],
  [0.664, 0.546, 0.067],
  [0.83, 0.607, -0.027],
  [0.844, 0.617, 0.227],
  [0.921, 0.686, 0.232],
  [1.038, 0.849, 0.725],
];

function wingPoint(s: number, dye: number, j: number, v: number, p = 0) {
  const [x, lead, hem] = edge[j];
  const drop = dye === 1 ? 0.214 * x * x : dye === 2 ? -0.152 * x * x : 0;
  return V(
    s * (x + (0.047 + sin(PI * x) * 0.148) * v * x),
    lead + (hem - lead) * v - drop,
    0.104 * (1 - x) - 0.071 * x * x + 0.089 * sin(v * PI) * sin(x * PI) + p,
  );
}

function wing(k: Kit, s: number, dye: number, large: boolean) {
  const c = k.cloth,
    b = k.b;
  // Each strip is cut around the rising wing spar. The trailing
  // feathers are swept out from it, leaving a notch beneath each.
  const point = (j: number, v: number, p = 0) => wingPoint(s, dye, j, v, p);
  const lead = point(0, 0);
  for (let j = 0; j < edge.length - 1; j++) {
    const a = point(j, 0),
      d = point(j + 1, 0);
    const paint = j % 4 === 0 ? tints[dye] : touches[dye];
    const stripe = (t: number) => {
      const crown = abs(t - 4) * 0.047;
      return [0, 0.074, 0.148, 0.298 + crown, 0.423 + crown, 0.861, 1];
    };
    const colors = [
      ink,
      honey,
      paint,
      j === 4 || j === 5 ? bone : honey,
      j >= 6 ? tints[dye] : paint,
      j % 2 === 1 ? ink : wine,
    ];
    const cuts = stripe(j),
      next = stripe(j + 1);
    for (let i = 0; i < colors.length; i++) {
      const A = point(j, cuts[i]),
        B = point(j + 1, next[i]),
        C = point(j + 1, next[i + 1]),
        D = point(j, cuts[i + 1]);
      sew(
        c,
        2,
        2,
        (u, v) => {
          const p = A.clone().lerp(B, u).lerp(D.clone().lerp(C, u), v);
          p.z += 0.019 * sin(PI * u) * sin(PI * v);
          return p;
        },
        colors[i],
        large ? 0.055 : 0.023,
        0.922,
      );
    }
    // The splits in the tips are bound with narrow, doubled cane.
    b.pole(a, d, 0.0115, 4, oak);
    if (j % 2 === 0) b.pole(a, point(j, 0.963), 0.0064, 4, hemp);
    if (j === 0) continue;
    const near = detail(b, 'near');
    b.pole(a.clone().lerp(d, 0.83), d, 0.016, 5, hemp);
    if (j % 2 === 0) {
      const p = point(j, 0.682, 0.009);
      b.push()
        .translate(p.x, p.y, p.z)
        .rotateZ(s * 0.29);
      b.box(0.033, 0.088, 0.011, plain(bone, 0));
      b.pop();
    }
    near();
  }
  b.pole(lead, point(4, 0.16), 0.012, 5, oak);
  b.pole(point(4, 0.16), point(8, 0.094), 0.009, 5, oak);
  const tip = point(9, 0.071);
  b.pole(point(8, 0.094), tip, 0.009, 4, oak);
  return point(4, 0.16);
}

function tails(c: MeshBuilder, s: number, span: number) {
  const width = 0.052;
  const at = (u: number, v: number) => {
    const edge = v - 0.5;
    const stream = 0.214 * sin(PI * 3.071 * u + s * 1.444) * u + 0.194 * sin(u * 4.31) * u;
    return V(
      s * (0.214 + 0.231 * u + stream + (width - 0.018 * u) * edge),
      -0.698 - u * span,
      0.061 - 0.439 * u + 0.174 * sin(u * 7.813 + s) * u + edge * 0.046 * sin(u * 4.8),
    );
  };
  for (let i = 0; i < 25; i++) {
    const a = i / 25,
      d = (i + 1) / 25;
    panel(
      c,
      at(a, 0),
      at(d, 0),
      at(d, 1),
      at(a, 1),
      i === 2 || i === 16 || i === 21 ? honey : scarlet,
      0.786 * a,
      0.786 * d,
    );
  }
}

/** Local XY carries a kite of span 2.1. Keep the bridles behind it on
 * the racks. On the big mast the collecting knot faces the viewer. */
function hawk(k: Kit, dye: number, air = false) {
  const c = k.cloth,
    b = k.b;
  const knot = bridle;
  for (const s of SIDES) {
    const tow = wing(k, s, dye, air);
    if (air) b.pole(tow, knot, 0.0034, 4, hemp);
    const root = V(s * 0.051, -0.236, 0.144);
    const tip = V(s * 0.283, -0.788, 0.031);
    const waist = V(0, -0.619, 0.091);
    const cut = V(s * 0.049, -0.718, 0.048);
    c.tri(waist, root, tip, plain(tints[dye], 0));
    c.tri(waist, cut, tip, plain(touches[dye], 0));
    b.pole(root, tip, 0.009, 5, oak);
    if (air) tails(c, s, s === 1 ? 0.868 : 1.098);
    c.tri(V(0, 0.589, 0.137), V(s * 0.218, 0.31, 0.137), V(0, -0.332, 0.131), plain(ink, 0));
    c.tri(V(0, 0.595, 0.146), V(s * 0.071, 0.416, 0.144), V(s * 0.157, 0.363, 0.144), plain(touches[dye], 0));
    c.tri(V(0.179 * s, 0.304, 0.155), V(0.026 * s, 0.193, 0.155), V(0.074 * s, 0.297, 0.155), plain(bone, 0));
    c.tri(V(0.096 * s, 0.19, 0.152), V(0.027 * s, 0.14, 0.152), V(0.053 * s, -0.09, 0.147), plain(honey, 0));
    b.pole(V(s * 0.21, 0.272, 0.125), V(0, -0.381, 0.113), 0.007, 5, oak);
  }
  b.pole(V(0, 0.632, 0.123), V(0, -0.544, 0.12), 0.014, 6, oak);
  if (air) b.pole(V(0, -0.531, 0.121), knot, 0.0047, 4, hemp);
  b.push()
    .translate(0, 0.196, 0.178)
    .rotateZ(PI / 4)
    .scale(0.061, 0.061, 0.074);
  b.box(1.431, 1.431, 0.317, brass);
  b.box(0.62, 0.62, 0.419, iron);
  b.pop();
}

/** Small hoop canopy at the head of the landing lane. Its back faces
 * east. Let a half-spanned wing dry between the two end battens. */
export function tentWing(k: Kit, s: number) {
  const b = k.b,
    c = k.cloth;
  const wood = detail(b, 'throughMid'),
    fabric = detail(c, 'throughMid');
  b.push().scale(s);
  for (const t of SIDES) {
    b.beam(V(t * 1.562, 0.149, -1.607), V(t * 0.662, 2.109, -1.621), 0.051, oak);
    b.pole(V(t * 1.024, 1.726, -1.654), V(t * 1.413, 0.333, -1.546), 0.019, 4, hemp);
    b.pole(V(t * 0.959, 1.682, -1.666), V(0, 2.277, -1.534), 0.016, 4, hemp);
    b.pole(V(t * 0.917, 1.651, -1.71), V(t * 1.014, 1.654, -1.716), 0.059, 6, brass);
    b.pole(V(t * 0.323, 0.417, -1.682), V(t * 1.562, 0.149, -1.607), 0.011, 4, hemp);
    b.beam(V(t * 0.879, -0.461, -1.554), V(t * 0.921, 0.327, -1.639), 0.089, oak);
  }
  b.box(2.677, 0.141, 0.141, oak, 0, 0.188, -1.635);
  b.box(2.089, 0.076, 0.083, oak, 0, 1.667, -1.644);
  b.pop();
  for (const m of [b, c]) m.push().scale(s).translate(0, 0.967, -1.749).rotateY(PI).scale(0.981);
  hawk(k, 0);
  c.pop();
  b.pop();
  fabric();
  wood();
}

export function rack(k: Kit, index: number) {
  const b = k.b,
    c = k.cloth;
  const top = 3.043 + 0.121 * index;
  for (const s of SIDES) {
    const foot = V(s * 1.762, -0.666, 0),
      crown = V(s * 1.7, top + 0.227, 0.058);
    b.pole(foot, crown, 0.121, 7, oak, 0.074);
    b.pole(V(1.729 * s, 0.255, 0), V(1.721 * s, 0.47, 0), 0.139, 6, iron);
    b.beam(V(1.715 * s, top - 0.514, 0.04), V(1.121 * s, top, 0.021), 0.102, oak);
    b.pole(V(1.716 * s, top - 0.136, 0.055), V(1.705 * s, top + 0.123, 0.055), 0.123, 7, hemp);
    b.box(0.19, 0.073, 0.211, brass, 1.705 * s, top + 0.154, 0.059);
  }
  b.box(3.868, 0.102, 0.174, oak, 0, top, 0.041);
  b.box(3.58, 0.111, 0.104, oak, 0, 0.572, -0.029);
  const work = detail(b, 'throughMid');
  const cloth = detail(c, 'throughMid');
  const center = 1.583 + 0.134 * index;
  const span = 1.427 - index * 0.072;
  const rake = (index - 1) * 0.071;
  const tied = (p: Vector3) =>
    p
      .multiplyScalar(span)
      .applyAxisAngle(V(0, 0, 1), rake)
      .add(V(0, center, 0.192));
  for (const s of SIDES) {
    const x = 1.37 * s;
    b.pole(V(1.664 * s, top, 0.134), V(x, top + 0.051, 0.137), 0.057, 5, hide);
    b.pole(V(x, top + 0.031, 0.137), tied(wingPoint(s, index, 9, 0)), 0.017, 4, hemp);
    b.pole(V(1.681 * s, 0.551, -0.012), tied(V(0.283 * s, -0.788, 0.031)), 0.014, 4, hemp);
    b.torus(0.087, 0.016, 4, 9, brass, x, top - 0.088, 0.147);
  }
  for (const m of [b, c]) m.push().translate(0, center, 0.192).rotateZ(rake).scale(span);
  hawk(k, index);
  b.pop();
  c.pop();
  cloth();
  work();
  const close = detail(b, 'near');
  for (const s of SIDES) {
    // The last of the spool still hangs behind the drying wing.
    const x = s * 1.677;
    for (let i = 0; i < 3; i++) {
      const y = 0.783 + i * 0.171;
      b.cyl(0.148, 0.15, 0.162, 8, plain(i === 1 ? honey : wine, 0), x, y, 0.025);
      b.cyl(0.16, 0.165, 0.044, 8, i === 2 ? brass : oak, x, y - 0.023, 0.025);
    }
    b.pole(V(x, 0.046, -0.181), V(x, 1.414, -0.179), 0.032, 4, oak);
    b.pole(V(s * 1.703, top + 0.207, 0.025), V(s * 1.804, top - 0.231, 0.038), 0.039, 4, hemp);
  }
  close();
  const far = detail(c, 'far');
  c.tri(V(-1.546, top, 0.027), V(1.531, top, 0.022), V(0, 0.511, 0.219), plain(touches[index]));
  far();
  k.solid(0, 1.4, 0, 1.9, 1.5, 0.2);
}

const bridle = V(0, -0.146, 0.438);
const tilt = 0.134,
  list = -0.061;
const span = 5.644,
  rise = 12.047,
  depth = 0.906;
function aboard(p: Vector3) {
  return p
    .clone()
    .multiplyScalar(span)
    .applyAxisAngle(V(0, 0, 1), list)
    .applyAxisAngle(V(1, 0, 0), tilt)
    .add(V(0, rise, depth));
}

/** Hoist the red signal on the old mast. Looking east to west, its
 * shadow misses the landing party and its tips clear the tents. */
export function kiteMast(k: Kit) {
  const b = k.b,
    c = k.cloth;
  b.push().rotateY(1.38);
  c.push().rotateY(1.38);
  const top = 12.839;
  b.pole(V(0, -0.718, 0), V(0, top, 0), 0.225, 9, oak, 0.115);
  b.cyl(0.287, 0.315, 0.421, 9, iron, 0, -0.041);
  b.beam(V(-3.904, top - 0.376, 0), V(3.92, top - 0.376, 0), 0.176, oak);
  const mid = detail(b, 'throughMid');
  for (let j = 0; j < 5; j++) {
    const y = 0.45 + ((top - 0.71) * j) / 4;
    const r = 0.258 - j * 0.021;
    b.cyl(r, r, 0.211, 7, j % 2 ? iron : hide, 0, y);
    b.cyl(r + 0.012, r + 0.007, 0.046, 7, brass, 0, y + 0.209);
  }
  for (const s of SIDES) {
    b.beam(V(0, top - 2.191, 0), V(2.966 * s, top - 0.412, 0), 0.127, oak);
    b.pole(V(3.502 * s, top - 0.319, 0), V(3.823 * s, top - 0.321, 0), 0.169, 6, hemp);
    b.pole(V(3.112 * s, top - 0.372, 0.011), aboard(wingPoint(s, 0, 4, 0.16)), 0.046, 5, iron);
    b.pole(V(3.863 * s, top - 0.371, 0), V(0.203 * s, 4.313, 0), 0.028, 5, hemp);
    b.pole(V(0.222 * s, 2.114, 0.155), V(0.193 * s, 4.411, 0.068), 0.027, 4, oak);
  }
  b.pole(V(0, top, 0.075), aboard(V(0, 0.598, 0.116)), 0.064, 6, oak);
  b.pole(V(0, 2.202, 0.132), aboard(bridle), 0.032, 5, hemp);
  b.pole(V(0.015, 2.202, 0.132), aboard(V(0, -0.518, 0.146)), 0.022, 4, hemp);
  mid();
  for (const m of [b, c]) m.push().translate(0, rise, depth).rotateX(tilt).rotateZ(list).scale(span);
  hawk(k, 0, true);
  b.pop();
  c.pop();
  const near = detail(b, 'near');
  b.box(0.55, 0.194, 0.496, iron, 0, 0.358, 0);
  b.cyl(0.267, 0.249, 0.326, 9, plain(wine, 0), 0, 1.151);
  for (const s of SIDES) {
    b.pole(V(0.107 * s, 1.021, 0.221), V(0.102 * s, 1.648, 0.232), 0.047, 5, oak);
    for (const h of [1.11, 1.52]) b.box(0.127, 0.061, 0.166, brass, 0.109 * s, h, 0.241);
  }
  b.box(0.089, 1.226, 0.088, iron, 0, 1.832, 0.224);
  b.box(0.477, 0.068, 0.108, hemp, 0, 2.114, 0.217);
  near();
  b.pop();
  c.pop();
  k.solid(0, 3, 0, 0.25, 3.2, 0.25);
}
