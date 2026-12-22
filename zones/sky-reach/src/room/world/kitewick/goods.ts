import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { P, PI, SIDES, TAU, V, beam, brass, hemp, redwood } from './craft.ts';
import { caption } from './lettering.ts';

const willow: Paint = { color: [0x9a442a, 0xe0a959], grain: true };
const dark: Paint = { color: [0x342e3c, 0x5a4854], kind: KIND.metal };
const stamp: Paint = { color: [0x802536, 0xe84e34] };
const cream: Paint = { color: [0xcc9b5d, 0xffdfa2] };

/** The thick jar with the octagonal lip is Ora's own. Honey drops,
 * the stronger red concentrate and a major tonic from the upper air
 * share the same flat shoulder so they can be packed in one tray. */
function tonic(b: MeshBuilder, x: number, y: number, z: number, size: number, grade: number): void {
  b.push().translate(x, y, z).scale(size);
  const dye = [0xffaf34, 0xf64132, 0xad63df][grade];
  b.lathe(
    [
      [0.021, 0],
      [0.118, 0.012],
      [0.154, 0.051],
      [0.157, 0.143],
      [0.065, 0.319],
      [0.062, 0.413],
      [0.006, 0.41],
    ],
    8,
    { color: [[0x9f3c16, 0x821335, 0x592478][grade], dye], ao: [0.71, 1], emissive: grade === 2 ? 0.74 : 0.19 },
  );
  b.cyl(0.056, 0.052, 0.076, 6, willow, 0, 0.416, 0);
  b.cyl(0.084, 0.079, 0.049, 8, brass, 0, 0.375, 0);
  b.cyl(0.087, 0.077, 0.019, 8, stamp, 0, 0.406, 0, true);
  b.cyl(0.158, 0.157, 0.019, 8, brass, 0, 0.057, 0, true);
  b.push()
    .translate(0, 0.133, 0.158)
    .rotateZ(PI / 4);
  b.box(0.124, 0.124, 0.011, cream);
  b.box(0.064, 0.064, 0.013, { color: dye }, 0, 0, 0.005);
  b.box(0.057, 0.012, 0.007, cream, 0, 0, 0.014);
  b.box(0.012, 0.057, 0.007, cream, 0, 0, 0.014);
  b.pop();
  b.push().translate(-0.104, 0.19, 0.081).rotateZ(-0.41);
  b.box(0.023, 0.112, 0.013, { color: 0xffedcf, emissive: 0.33 });
  b.pop();
  b.pop();
}

function bowl(b: MeshBuilder, x: number, z: number, size: number): void {
  b.push().translate(x, 0, z).scale(size);
  b.lathe(
    [
      [0.013, 0],
      [0.129, 0],
      [0.232, 0.103],
      [0.269, 0.216],
      [0.232, 0.209],
      [0.186, 0.099],
      [0.012, 0.079],
    ],
    10,
    { color: [P.brick, 0xf89966], ao: [0.54, 1] },
  );
  b.cyl(0.271, 0.266, 0.022, 10, brass, 0, 0.182, 0, true);
  b.pop();
}

/** Broad folded leaves grow in opposed pairs up the sprig. */
function mint(b: MeshBuilder, x: number, z: number, h: number): void {
  const vein: Paint = { color: 0x918c36 };
  b.push().translate(x, 0.131, z).scale(h * .774, h, h * .774);
  for (let j = 0; j < 7; j++) {
    b.push()
      .rotateY(j * 2.42)
      .rotateZ(-0.83 * (1 - j / 7));
    b.boxOn(0.025, 0.799, 0.025, vein);
    for (const s of SIDES) {
      const a = V(0, 0.36, 0),
        c = V(0.071 * s, 0.48, 0),
        d = V(0.41 * s, 0.681, 0.02);
      for (const t of SIDES) {
        const e = V(0.242 * s, 0.482, 0.119 * t);
        const green: Paint = { color: t > 0 ? 0x5d8c36 : 0x80ac4e, sss: 0.46 };
        b.tri(a, c, e, green, true);
        b.tri(c, d, e, green, true);
      }
    }
    b.pop();
  }
  b.pop();
}

function pell(b: MeshBuilder): void {
  // Ora's mortar is at local (-.69,.94,.35). Her right wrist and
  // the pestle sweep the full width of the gap in the two trays.
  b.box(1.86, 0.178, 0.463, redwood, 0.992, 0.091, -0.243);
  b.box(1.9, 0.034, 0.476, brass, 0.992, 0.186, -0.241);
  for (let i = 0; i < 5; i++) tonic(b, 0.263 + i * 0.363, 0.202, -0.248, 0.93 + i * 0.051, i < 3 ? 1 : 2);
  for (let i = 0; i < 4; i++) tonic(b, 0.362 + i * 0.31, 0, 0.217, 0.766 + 0.084 * (i % 2), i % 2);
  bowl(b, -0.035, 0.223, 0.876);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.39,
      r = 0.169 * Math.sqrt(i / 14);
    b.blob(
      0.065,
      0.071,
      0.071,
      0,
      { color: [0x64256c, 0xdf538c], ao: [0.76, 1] },
      -0.035 + r * Math.cos(a),
      0.26 - r * 0.41,
      0.223 + r * Math.sin(a),
    );
  }
  bowl(b, 1.698, 0.206, 1.084);
  mint(b, 1.698, 0.206, 0.624);
  // The honey pot, its dipper and a leather thong with one lucky acorn.
  b.lathe(
    [
      [0.009, 0],
      [0.187, 0],
      [0.241, 0.136],
      [0.234, 0.307],
      [0.176, 0.36],
      [0.218, 0.402],
      [0.193, 0.426],
      [0.152, 0.34],
      [0.01, 0.306],
    ],
    12,
    { color: [0x7f431f, 0xfbb955] },
    -1.627,
    0,
    0.104,
  );
  b.cyl(0.179, 0.161, 0.034, 12, { color: 0xdb6d12, emissive: 0.26 }, -1.627, 0.334, 0.104);
  b.cyl(0.244, 0.237, 0.063, 12, stamp, -1.627, 0.147, 0.104, true);
  b.push().translate(-1.61, 0.367, 0.087).rotateZ(-0.59);
  b.cyl(0.019, 0.019, 0.343, 6, willow);
  for (let j = 0; j < 4; j++) b.cyl(0.053, 0.051, 0.028, 7, hemp, 0, 0.307 + j * 0.04, 0);
  b.pop();
  bowl(b, -1.148, -0.236, 0.926);
  mint(b, -1.148, -0.236, 0.428);
  for (const s of SIDES) b.beam(V(-1.78 + 0.19 * s, 0.91, -0.31), V(-1.78, 0.584, -0.298), 0.015, dark);
  b.box(0.042, 0.91, 0.042, redwood, -1.78, 0.451, -0.322);
  b.box(0.481, 0.035, 0.042, brass, -1.78, 0.915, -0.322);
  b.blob(0.082, 0.116, 0.082, 0, willow, -1.78, 0.506, -0.263);
  b.blob(0.097, 0.068, 0.097, 0, brass, -1.78, 0.559, -0.263);
}

/** Flat portions of the weave catch the sun, with darker splints
 * holding it together and the two handles bent over the fruit. */
function basket(b: MeshBuilder, x: number, turn: number, hue: number): void {
  b.push().translate(x, 0.018, 0).rotateY(turn).scale(1.16, 1, 0.84);
  b.cyl(0.493, 0.357, 0.306, 12, willow);
  for (let j = 0; j < 4; j++) {
    const r = 0.363 + j * 0.041;
    b.cyl(r + 0.016, r, 0.032, 12, j === 2 ? stamp : hemp, 0, 0.022 + 0.087 * j, 0, true);
  }
  b.ring(0.483, 0.035, 4, 12, hemp, 0, 0.309, 0);
  for (let j = 0; j < 12; j++) {
    b.push().rotateY((TAU * j) / 12);
    b.beam(V(0, 0.009, 0.354), V(0, 0.308, 0.493), 0.029, redwood, 0.019);
    if (j % 6 === 0) {
      b.push().translate(0, 0.31, 0.485).rotateX(0.29);
      b.torus(0.104, 0.023, 4, 7, hemp, 0, 0, 0, PI);
      b.pop();
    }
    b.pop();
  }
  const palette = [
    [0xab1726, 0xfa4b2f],
    [0xd95a19, 0xffc345],
    [0x55772c, 0xb9c741],
  ];
  for (let j = 0; j < 13; j++) {
    const a = j * 2.41,
      r = 0.378 * Math.sqrt(j / 13);
    const x = r * Math.sin(a),
      z = r * Math.cos(a),
      y = 0.497 - 0.193 * (j / 13);
    b.push()
      .translate(x, y, z)
      .rotateY(0.37 * j)
      .rotateZ(0.391 * Math.sin(a));
    // Put the stem into a dimple; leave the bottom of the lower
    // layer buried in the shavings rather than drawing a whole apple.
    b.push().scale(0.907, 1, 1.164);
    b.lathe(
      [
        [0.058, -0.118],
        [0.113, -0.067],
        [0.142, 0.015],
        [0.123, 0.087],
        [0.071, 0.124],
        [0.006, 0.089],
      ],
      j < 7 ? 8 : 6,
      { color: [palette[hue][0], palette[hue][1]], ao: [0.66, 1] },
    );
    b.pop();
    if (j < 8) {
      b.boxOn(0.022, 0.091, 0.019, beam, 0, 0.091, 0);
      b.tri(V(0, 0.157, 0), V(0.074, 0.14, 0.056), V(0.149, 0.197, 0.008), { color: 0x78993a, sss: 0.36 }, true);
    }
    b.pop();
  }
  b.pop();
}

function harvest(b: MeshBuilder): void {
  b.push().scale(1,.77,1);
  basket(b, -1.32, 0.093, 0);
  basket(b, 0, -0.178, 2);
  basket(b, 1.32, -0.052, 1);
  b.pop();
  b.push().translate(0.657, 0.019, 0.39).rotateY(-0.267);
  b.lathe(
    [
      [0.009, 0.041],
      [0.105, 0.058],
      [0.142, 0.033],
      [0.169, 0.027],
      [0.162, 0.014],
      [0.11, 0.003],
      [0.021, 0],
    ],
    10,
    brass,
  );
  b.blob(0.122, 0.042, 0.048, 0, cream, -0.023, 0.078, 0.012);
  b.blob(0.094, 0.058, 0.042, 0, cream, 0.044, 0.093, -0.031);
  b.pop();
}

function parcel(b: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number, yaw: number): void {
  b.push().translate(x, y, z).rotateY(yaw);
  b.boxOn(w, h, d, { color: [0xa36342, 0xe5ab72], finish: 16 });
  b.boxOn(0.051, h + 0.026, d + 0.02, cream, 0.127 * w);
  b.boxOn(w + 0.016, h + 0.02, 0.047, cream);
  b.box(0.244, 0.017, 0.117, { color: P.ivory }, -0.217 * w, h, 0);
  b.box(w * 0.31, h * 0.54, 0.012, cream, -w * 0.212, h * 0.46, d / 2);
  b.box(w * 0.18, 0.016, 0.017, redwood, -w * 0.219, h * 0.52, d / 2);
  b.box(w * 0.12, 0.013, 0.017, redwood, -w * 0.249, h * 0.36, d / 2);
  b.push()
    .translate(w * 0.271, h * 0.738, d / 2)
    .rotateZ(0.192);
  b.box(w * 0.146, 0.091, 0.014, stamp);
  b.box(w * 0.1, 0.014, 0.017, cream);
  b.pop();
  b.cyl(0.062, 0.062, 0.038, 6, stamp, 0.13 * w, h + 0.014, 0);
  for (let i = -1; i <= 1; i++) b.box(0.151 - 0.048 * i, 0.011, 0.012, beam, -0.21 * w, h + 0.009, i * 0.031);
  b.pop();
}

function post(b: MeshBuilder): void {
  parcel(b, 1.32, 0, -0.02, 1.14, 0.354, 0.804, 0.036);
  parcel(b, 1.103, 0.378, 0.057, 0.791, 0.226, 0.576, -0.142);
  parcel(b, 1.05, 0.628, 0.044, 0.646, 0.149, 0.441, 0.119);
  parcel(b, -1.658, 0, -0.217, 0.572, 0.426, 0.471, -0.082);
  parcel(b, -1.633, 0, 0.217, 0.49, 0.28, 0.334, 0.09);
  parcel(b, 0.312, 0, -0.289, 0.436, 0.61, 0.377, 0.166);
  b.push().translate(-0.516, 0, -0.041);
  b.cyl(0.314, 0.351, 0.127, 10, dark);
  b.cyl(0.055, 0.102, 1.011, 8, brass);
  b.cyl(0.32, 0.333, 0.026, 10, brass, 0, 0.082, 0);
  b.cyl(0.182, 0.222, 0.128, 8, redwood, 0, 0.119, 0);
  for (const h of [0.277, 0.819]) b.cyl(0.106, 0.11, 0.055, 8, dark, 0, h, 0);
  b.blob(0.088, 0.13, 0.088, 0, brass, 0, 1.051, 0);
  b.push().translate(0, 0.969, 0.111).rotateZ(-0.084);
  b.box(1.426, 0.067, 0.094, dark);
  for (const s of SIDES) {
    b.push()
      .translate(s * 0.631, 0, 0)
      .rotateZ(0.084);
    for (let j = 0; j < 3; j++)
      b.beam(V(0, 0, 0), V(0.24 * Math.sin((j * TAU) / 3), -0.547, 0.24 * Math.cos((j * TAU) / 3)), 0.019, brass);
    b.lathe(
      [
        [0.01, 0.039],
        [0.184, 0.066],
        [0.259, 0.104],
        [0.276, 0.076],
        [0.174, 0.018],
        [0.011, 0],
      ],
      9,
      brass,
      0,
      -0.612,
      0,
    );
    if (s === 1)
      for (let j = 0; j < 3; j++) b.cyl(0.089 - 0.011 * j, 0.089 - 0.01 * j, 0.075, 8, dark, 0, -0.563 + j * 0.075, 0);
    b.pop();
  }
  b.pop();
  b.pop();
  b.push().translate(0.407, 0.029, 0.201).rotateY(-0.248);
  b.box(0.422, 0.055, 0.389, beam);
  b.box(0.391, 0.013, 0.361, cream, 0, 0.033, 0);
  for (let i = 0; i < 7; i++) b.box(i === 6 ? 0.179 : 0.281, 0.007, 0.009, redwood, -0.007, 0.041, (i - 3) * 0.04);
  b.box(0.021, 0.024, 0.421, dark, 0.169, 0.064, 0);
  b.pop();
}

function silk(b: MeshBuilder): void {
  // The upright bolts have open cores, selvedges and unwound ends.
  const swatches = [P.plum, P.petal, P.ivory, P.red, P.amber];
  b.box(1.995, 0.231, 0.61, beam, 0.985, 0.113, -0.124);
  for (let i = 0; i < 5; i++) {
    const h = 0.606 + 0.093 * ((i * 7) % 4);
    b.push()
      .translate(0.216 + i * 0.382, 0.15, -0.113)
      .rotateX(-0.144);
    const fabric: Paint = { color: swatches[i], finish: 16, ao: [0.61, 1] };
    b.lathe(
      [
        [0.178, 0],
        [0.178, h],
        [0.067, h],
        [0.067, h - 0.096],
      ],
      10,
      fabric,
    );
    b.cyl(0.071, 0.074, 0.063, 8, redwood, 0, h, 0, true);
    b.cyl(0.182, 0.182, 0.071, 10, hemp, 0, h * 0.46, 0, true);
    b.cyl(0.182, 0.182, 0.026, 10, { color: i === 2 ? P.red : P.ivory }, 0, h - 0.046, 0, true);
    b.box(0.116, h * 0.5, 0.025, fabric, 0.059, h * 0.553, 0.166);
    b.pop();
  }
  for (let i = 0; i < 5; i++) {
    b.push()
      .translate(-1.479, 0.051 + i * 0.116, -0.153)
      .rotateY(0.049 * Math.sin(i * 3));
    b.box(0.942, 0.119, 0.596, { color: swatches[i], finish: 16, ao: [0.58, 1] });
    b.box(0.857, 0.012, 0.6, redwood, 0, 0.017, 0);
    for (const s of SIDES) b.box(0.028, 0.128, 0.604, { color: i === 2 ? P.brick : P.chalk }, s * 0.315, 0, 0);
    b.pop();
  }
  for (let i = 0; i < 4; i++) {
    const x = -1.788 + i * 0.437;
    b.push()
      .translate(x, 0.018, 0.309)
      .rotateZ(-PI / 2);
    b.cyl(0.132, 0.132, 0.391, 9, { color: swatches[i], finish: 16, ao: [0.79, 1] }, -0.13);
    b.cyl(0.139, 0.139, 0.061, 9, brass, -0.13, 0.163, 0, true);
    b.pop();
  }
  // Sailmaker's palm and flat shuttle beside the open sample.
  b.box(0.69, 0.028, 0.727, { color: P.ivory, finish: 16 }, -0.496, 0.014, -0.097);
  for (let i = 0; i < 5; i++)
    b.box(0.614, 0.014, 0.069, { color: swatches[i], finish: 16 }, -0.481, 0.032, -0.273 + 0.098 * i);
  b.push().translate(-0.463, 0.094, -0.013).rotateY(0.656);
  b.blob(0.351, 0.034, 0.069, 0, willow);
  b.box(0.213, 0.066, 0.143, hemp);
  b.pop();
}

export function vendorStep(b: MeshBuilder) {
  const done=detail(b,'throughMid');
  // The vendors stand one step above the customers. The looms
  // and the postal scales used to mask their whole working hand.
  b.boxOn(3.72,.164,1.21,beam,0,0,-1.081);
  for(let j=0;j<3;j++)b.box(3.81,.074,.388,j===0?redwood:willow,0,.191,-1.462+j*.399);
  b.box(3.82,.034,.035,brass,0,.217,-1.663);
  done();
}

const signs = ['ORCHARD', 'PELL’S GOODS', 'PARCELS', 'SAILCLOTH'];
export function stockCounter(b: MeshBuilder, s: number, d: number): void {
  const shop = (s > 0 ? 2 : 0) + (d > 0 ? 1 : 0);
  const color = [0x73883e, P.red, 0x536775, P.plum][shop];
  const base = detail(b, 'throughMid');
  b.box(4.12, 0.621, 0.096, { color, grain: 'y', ao: [0.63, 1] }, 0, 0.489, 0.448);
  for (const t of SIDES) {
    b.box(0.167, 0.863, 1.012, beam, t * 1.931, 0.44, -0.019);
    b.box(0.201, 0.109, 1.026, brass, t * 1.931, 0.113, -0.019);
  }
  b.box(4.197, 0.064, 0.099, brass, 0, 0.847, 0.493);
  base();
  const near = detail(b, 'near');
  for (let i = -5; i <= 5; i++) {
    b.box(0.024, 0.603, 0.019, redwood, i * 0.348, 0.481, 0.497);
    if (Math.abs(i) < 3) continue;
    b.push()
      .translate(i * 0.348, 0.51, 0.507)
      .rotateZ(PI / 4);
    b.box(0.162, 0.162, 0.017, cream);
    b.box(0.107, 0.107, 0.016, { color }, 0, 0, 0.009);
    b.pop();
  }
  b.box(1.938, 0.438, 0.047, beam, 0, 0.497, 0.517);
  b.box(1.877, 0.386, 0.046, { color: 0x692e32, grain: 'x' }, 0, 0.497, 0.53);
  for (const t of SIDES) b.box(1.892, 0.024, 0.024, brass, 0, 0.496 + t * 0.183, 0.551);
  b.push().translate(0, 0.495, 0.564);
  caption(b, signs[shop], 0.213, 1.692);
  b.pop();
  b.push().translate(0, 0.935, 0);
  [harvest, pell, post, silk][shop](b);
  b.pop();
  near();
}
