import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, panel, stay } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import { band } from './mosaic.ts';
import { basalt, brass, chalk, cool, gold, jade, steel } from './palette.ts';
import type { stone } from './palette.ts';
import { heartAngle } from './roots.ts';
import { lodestar } from './stonework.ts';

const celadon: Paint = { color: [0x396068, 0x619b90], kind: KIND.metal };
const ivory: Paint = { color: [0xa2766f, 0xf3ceb3], kind: KIND.rock };
const turquoise: Paint = { color: [0x43b6c2, 0x99fff1], kind: KIND.glow, emissive: 1.51 };
const marine: Paint = { color: [0x284064, 0x338ba6], kind: KIND.glow, emissive: 0.796 };

/** The pedestal is an inverted crown. The open bowl preserves clearance
 * under the low paper strip and the deepest of the five spinning pipes. */
export function basin(b: MeshBuilder): void {
  b.cyl(1.152, 1.291, 0.16, 10, basalt, 0, -0.014, 0);
  b.cyl(1.094, 1.151, 0.112, 10, chalk, 0, 0.146, 0);
  b.cyl(0.859, 0.943, 0.357, 10, jade, 0, 0.235, 0);
  b.lathe([[0.647, 0.348], [0.863, 0.506], [1.125, 0.721], [1.027, 0.879],
    [0.923, 0.901], [0.76, 0.833], [0.579, 0.697], [0, 0.656]], 20, celadon);
  b.cyl(0.703, 0.605, 0.119, 20, marine, 0, 0.676, 0);
  const mid = detail(b, 'throughMid');
  b.cyl(1.156, 1.163, 0.049, 10, brass, 0, 0.129, 0);
  b.cyl(1.015, 1.071, 0.053, 10, gold, 0, 0.241, 0);
  b.ring(1.112, 0.032, 5, 20, brass, 0, 0.718, 0);
  b.ring(0.953, 0.027, 4, 20, gold, 0, 0.899, 0);
  band(b, 0.604, 0.026, 0.797, 20, cool);
  band(b, 0.521, 0.063, 0.798, 20, brass);
  band(b, 0.183, 0.038, 0.799, 20, turquoise);
  for (let j = 0; j < 5; j++) {
    b.push().rotateY((j + 0.5) * TAU / 5);
    b.pole(V(0, 0.19, 0.731), V(0, 0.759, 1.053), 0.133, 6, gold, 0.097);
    b.push().translate(0, 0.774, 1.061).rotateX(-0.162);
    b.blob(0.176, 0.139, 0.188, 0, steel);
    b.torus(0.124, 0.024, 4, 9, brass, 0, 0, 0.087);
    b.blob(0.093, 0.09, 0.093, 0, cool, 0, 0, 0.132);
    b.pop().pop();
  }
  mid();
  const near = detail(b, 'near');
  for (let i = 0; i < 20; i++) {
    b.push().rotateY(i * TAU / 20);
    b.beam(V(0, 0.483, 0.854), V(0, 0.723, 1.143), 0.024, brass);
    b.push().translate(0, 0.38, 0.908).rotateX(-0.193).rotateZ(PI/4);
    b.box(0.098, 0.098, 0.051, i % 2 ? brass : gold);
    b.pop();
    b.tri(V(0, 0.859, 0.799), V(-0.073, 0.902, 0.943), V(0.073, 0.902, 0.943), gold);
    b.tri(V(0, 0.84, 0.934), V(-0.097, 0.801, 0.426), V(0.097, 0.801, 0.426), gold, true);
    b.pop();
  }
  near();
}

/** The copper straps disappear into the floor at each living root.
 * Eight hoods repeat the silhouette of the Chime's crown. */
export function rootFoot(b: MeshBuilder, index: number): void {
  b.cyl(0.671, 0.723, 0.302, 8, basalt);
  b.cyl(0.466, 0.559, 2.702, 8, ivory, 0, 0.267, 0);
  b.cyl(0.538, 0.433, 0.297, 8, jade, 0, 2.94, 0);
  b.cone(0.577, 0.531, 8, celadon, 0, 3.223, 0);
  const mid = detail(b, 'throughMid');
  b.cyl(0.621, 0.682, 0.162, 8, brass, 0, 0.288, 0);
  b.cyl(0.542, 0.581, 0.097, 8, jade, 0, 0.471, 0);
  b.cyl(0.482, 0.499, 0.081, 8, jade, 0, 2.751, 0);
  b.cyl(0.469, 0.481, 0.135, 8, cool, 0, 2.832, 0);
  b.ring(0.536, 0.054, 4, 8, gold, 0, 3.235, 0);
  b.cyl(0.064, 0.119, 0.272, 7, brass, 0, 3.666, 0);
  mid();
  const near = detail(b, 'near');
  for (const s of SIDES) {
    b.push().rotateY(s < 0 ? PI : 0);
    b.beam(V(0, 0.313, 0.61), V(0, 2.878, 0.483), 0.129, jade);
    b.beam(V(0, 0.367, 0.678), V(0, 2.836, 0.551), 0.034, gold);
    b.push().translate(0, 1.658, 0.563).rotateX(-0.039);
    lodestar(b, 0.356, index % 2 ? gold : cool);
    b.pop().pop();
  }
  near();
}

function spar(b: MeshBuilder, length: number, seed: number, base: Paint, tip: Paint): void {
  const width = length * 0.182;
  b.cyl(width, width*0.881, length*0.634, 5, base, 0, -length*0.634, 0);
  for (let i = 0; i < 5; i++) {
    const a = i*TAU/5, c = (i+1)*TAU/5;
    b.tri(V(Math.sin(c)*width*0.881, -length*0.634, Math.cos(c)*width*0.881),
      V(Math.sin(a)*width*0.881, -length*0.634, Math.cos(a)*width*0.881),
      V(seed*width*0.61, -length, width*0.286), i % 2 ? base : tip);
  }
}

const bed = [
  { color: [0x221c39, 0x584764], kind: KIND.rock },
  { color: [0x372744, 0x8d5c5d], kind: KIND.rock },
  { color: [0x5e4151, 0x9b7571], kind: KIND.rock },
  { color: [0x56425a, 0xa87165], kind: KIND.rock },
] satisfies Paint[];

/** Alternating shelves of eroded rose rock over a heart of basalt.
 * The wavy section line is shared by both layers on either side. */
function bedrock(b: MeshBuilder, rng: Rng): void {
  const n = 24;
  const profile = [[0.031,-15.154], [4.569,-12.378], [6.12,-10.234], [9.144,-8.826],
    [9.347,-7.891], [10.418,-7.716], [13.497,-5.463], [13.22,-4.274], [15.271,-3.693], [15.213,-2.165]];
  const ridges = Array.from({length:n}, () => rng.range(0.931, 1.051));
  const rings = profile.map(([radius, y], level) => ridges.map((ridge, i) => {
    const a = (i + 0.27*Math.sin(level*0.923))*TAU/n;
    const r = ridge * radius;
    const offset = (1 - level/profile.length) * 0.98;
    return V(Math.sin(a)*r + offset, y + (level === profile.length - 1 ? 0 : Math.sin(a*4 + 0.139)*0.516), Math.cos(a)*r - offset);
  }));
  const sequence = [0,1,0,2,0,1,2,0,3];
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < n; i++) {
      const next = (i+1)%n;
      b.quad(rings[j][i], rings[j][next], rings[j+1][next], rings[j+1][i], bed[sequence[j]]);
    }
  }
}

export function keel(b: MeshBuilder): void {
  const rng = new Rng(73164);
  bedrock(b, rng);
  // Long irregular outcrops break the outline from the Underglow.
  for (let i = 0; i < 19; i++) {
    const a = i*TAU/19 + 0.22;
    const r = rng.range(8.309, 13.141);
    const h = (i % 3 ? 3.876 : 7.047) + rng.range(1.861, 5.044);
    b.push().rotateY(a).translate(0, -2.251, r).rotateX(rng.range(0.022, 0.237)).rotateZ(rng.range(-0.195, 0.158));
    const width = rng.range(1.348, 2.501);
    b.cyl(width, width*0.587, h*0.593, 6, bed[i%4], 0, -h*0.593, 0);
    b.cyl(width*0.587, width*0.091, h*0.428, 6, bed[(i+1)%3], 0, -h, 0);
    const mid = detail(b, 'throughMid');
    for (const side of SIDES) {
      const join = (side === 1 ? 0.381 : 0.279)*h;
      b.push().translate(side*width*0.589, -join, 0.487).rotateZ(0.133*side).rotateX(-0.133);
      const size = i % 3 ? 2.771 : 4.092;
      spar(b, size, side, i % 3 ? bed[0] : marine, i % 3 ? bed[1] : turquoise);
      b.pop();
    }
    mid();
    b.pop();
  }
  b.cyl(2.671, 2.564, 1.217, 12, jade, 0, -15.211, 0);
  b.ring(2.624, 0.147, 4, 12, brass, 0, -15.241, 0);
  b.ring(2.671, 0.091, 4, 12, gold, 0, -14.161, 0);
  b.ring(2.647, 0.058, 4, 12, cool, 0, -14.922, 0);
  b.push().translate(0, -14.456, 0);
  spar(b, 7.034, 0.66, marine, turquoise);
  for (let i = 0; i < 6; i++) {
    b.push().rotateY(i*PI/3).translate(0,-0.165,1.733).rotateX(-0.202);
    spar(b, i % 2 ? 4.803 : 3.616, 1, celadon, marine);
    b.pop();
  }
  b.pop();
  const mid = detail(b, 'throughMid');
  b.ring(15.277, 0.204, 4, 40, gold, 0, -3.113, 0);
  b.ring(15.458, 0.113, 4, 40, jade, 0, -3.301, 0);
  for (let i = 0; i < 8; i++) {
    b.push().rotateY(PI/2 - heartAngle(i) - 0.4);
    const foot = V(0, -14.767, 2.502), middle = V(0.722, -10.067, 10.869);
    const end = V(0, -2.114, 16.192);
    stay(b, foot, middle, 1.198, 0.12, gold, 5);
    stay(b, middle, end, 1.773, 0.137, gold, 6);
    b.pole(V(0, -5.143, 11.179), middle, 0.446, 7, steel, 0.264);
    b.blob(0.573, 0.541, 0.545, 0, brass, middle.x, middle.y, middle.z);
    b.push().translate(middle.x, middle.y, middle.z).rotateX(-0.19);
    spar(b, 2.414, 0.63, marine, cool);
    b.pop().pop();
  }
  mid();
}

/** Two tapered standards at the Keel Current, whose crosspiece hangs
 * above a mounted rider. Keep the whole lane open between them. */
export function currentGate(k: Kit): void {
  const b = k.b, c = k.cloth;
  for (const s of SIDES) {
    const x = s*3;
    if (s < 0) {
      b.pole(V(x, 3.493, -0.435), V(x, 4.557, 0), 0.143, 8, jade);
      b.cyl(0.111, 0.128, 0.527, 8, jade, x, 4.441, 0);
    } else {
      b.cyl(0.211, 0.341, 0.478, 8, basalt, x, -0.159, 0);
      b.cyl(0.111, 0.181, 4.719, 8, jade, x, 0.251, 0);
    }
    b.pole(V(x, 4.71, 0), V(s*1.817, 4.71, 0), 0.061, 6, brass);
    for (const y of s < 0 ? [4.616, 4.794] : [0.322, 0.614, 4.616, 4.794]) b.cyl(0.174, 0.212, 0.119, 8, gold, x, y, 0);
    k.lantern(x, 5.188, 0, 1.493, 0x8af4ff);
    for (let j = 0; j < 7; j++) {
      const at = (t: number, side: number) => V(s*2.388 + side*0.402*(1-t*0.245),
        4.693 - 2.104*t + side*0.211*t**5*s, 0.093*Math.sin(t*PI) + 0.561*t*t);
      const u = j/7, v = (j+1)/7;
      panel(c, at(u,-1), at(v,-1), at(v,1), at(u,1), j === 1 || j === 5
        ? P.gold : j === 0 ? P.ivory : 0x318d8a, u*0.189, v*0.189);
    }
    b.pole(V(x, 4.767, 0), V(s*1.241, 4.412, 0), 0.029, 6, brass);
  }
  b.box(2.561, 0.567, 0.129, gold, 0, 4.316, 0);
  b.box(2.422, 0.489, 0.139, jade, 0, 4.316, 0);
  const mid = detail(b, 'throughMid');
  b.push().translate(0,4.315,-0.074).rotateY(PI);
  caption(b, 'KEEL CURRENT', 0.212, 2.043, {color:P.ivory});
  b.pop();
  mid();
}
