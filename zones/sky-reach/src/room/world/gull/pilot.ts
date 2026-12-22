import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, brass } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import { ash, chestnut, copper, iron, russet, tar, teal } from './naval.ts';

const ink: Paint = { color: 0x613145 };
const ivory: Paint = { color: [0xf1b972, 0xffefc1] };

function wheel(b: MeshBuilder): void {
  b.push().translate(-2.432, 4.5, -62.813);
  b.box(0.591, 0.271, 0.825, tar, 0, 0.131, 0);
  b.box(0.361, 1.371, 0.451, chestnut, 0, 0.719, 0);
  b.box(0.433, 0.071, 0.493, brass, 0, 0.385, 0);
  b.pole(V(0, 1.359, -0.491), V(0, 1.359, 0.418), 0.143, 8, copper);
  b.push().translate(0, 1.359, 0.271);
  b.torus(0.876, 0.094, 5, 18, russet);
  b.torus(0.838, 0.029, 4, 18, brass, 0, 0, 0.058);
  b.torus(0.277, 0.051, 5, 12, copper);
  for (let i = 0; i < 8; i++) {
    b.push().rotateZ(TAU * i / 8);
    b.box(0.088, 1.026, 0.091, chestnut, 0, 0.646, 0);
    b.cyl(0.081, 0.073, 0.142, 7, brass, 0, 0.789, 0);
    b.blob(0.087, 0.111, 0.087, 0, i === 0 ? teal : russet, 0, 1.179, 0);
    b.pop();
  }
  b.blob(0.121, 0.121, 0.081, 0, brass, 0, 0, 0.146);
  b.pop();
  b.pop();
}

function spyglass(b: MeshBuilder): void {
  b.push().translate(-0.741, 0.096, 0.011).rotateY(-1.051).rotateZ(PI / 2);
  b.cyl(0.049, 0.042, 0.642, 9, brass, 0, -0.346, 0);
  b.cyl(0.069, 0.07, 0.281, 9, tar, 0, -0.063, 0);
  b.cyl(0.117, 0.089, 0.259, 9, brass, 0, 0.149, 0);
  b.cyl(0.094, 0.092, 0.018, 10, { color: P.chalk, kind: 4, emissive: 0.628 }, 0, 0.393, 0);
  b.cyl(0.063, 0.054, 0.051, 8, iron, 0, -0.367, 0);
  b.pop();
}

function logbook(b: MeshBuilder): void {
  b.push().translate(0.125, 0.038, -0.008).rotateY(-0.196);
  b.box(0.993, 0.044, 0.671, { color: P.plum, finish: 20 });
  for (const s of SIDES) {
    b.push().translate(s * 0.233, 0.053, 0).rotateZ(0.096 * s);
    b.box(0.457, 0.098, 0.616, ivory);
    b.box(0.423, 0.003, 0.013, ink, 0, 0.051, -0.178);
    b.push().translate(0, 0.055, -0.241).rotateX(-PI / 2);
    caption(b, s < 0 ? 'LOG' : 'WAKE', 0.065, 0.319, ink);
    b.pop();
    if (s < 0) {
      for (let i = 0; i < 8; i++) {
        const w = 0.247 + Math.cos(i * 4.92) * 0.074;
        b.box(w, 0.004, 0.012, ink, -0.166 + w / 2, 0.051, i * 0.051 - 0.126);
      }
      b.box(0.042, 0.005, 0.374, { color: P.red }, 0.164, 0.056, 0.221);
    } else {
      b.ring(0.142, 0.008, 3, 12, ink, 0, 0.053, 0.048);
      b.blob(0.055, 0.006, 0.042, 0, { color: P.green }, 0, 0.058, 0.048);
      b.push().translate(0.112, 0.058, 0.141).rotateY(PI / 4)
        .box(0.084, 0.005, 0.015, { color: P.red }).box(0.015, 0.006, 0.084, { color: P.red }).pop();
    }
    b.pop();
  }
  b.pop();
  b.cyl(0.085, 0.104, 0.114, 8, teal, 0.819, 0, -0.213);
  b.cyl(0.064, 0.058, 0.056, 7, copper, 0.819, 0.113, -0.213);
  const stem = V(0.819, 0.116, -0.213), tip = V(0.951, 0.793, -0.269);
  b.beam(stem, tip, 0.015, ash);
  for (let j = 0; j < 8; j++) {
    const p = stem.clone().lerp(tip, 0.276 + j * 0.086);
    for (const s of SIDES) {
      const out = V(p.x + s * Math.sin((j + 1) * 0.338) * 0.091, p.y + 0.091, p.z);
      b.tri(p, p.clone().add(V(0.014, 0.069, 0)), out, j > 5 ? ink : ivory, true);
    }
  }
}

/** A lookout above the forward wall of the casting room, reached
 * along the ridge of the hatch. Leave the middle of the rail open. */
export function pilotHouse(k: Kit): void {
  const b = k.b;
  const mid = detail(b, 'throughMid');
  wheel(b);
  b.push().translate(2.734, 4.5, -62.949);
  b.box(2.311, 0.161, 0.833, chestnut, 0, 0.884, 0);
  b.box(2.342, 0.041, 0.839, copper, 0, 0.831, 0);
  for (const s of SIDES) {
    b.box(0.168, 0.869, 0.542, tar, s * 0.953, 0.414, 0);
    b.box(0.212, 0.123, 0.574, copper, s * 0.953, 0.064, 0);
  }
  b.push().translate(0, 0.967, 0);
  const near = detail(b, 'near');
  logbook(b);
  spyglass(b);
  near();
  b.pop().pop();
  mid();
  k.solid(-2.432, 5.104, -62.813, 0.277, 0.602, 0.311);
  k.solid(2.734, 4.991, -62.949, 1.138, 0.492, 0.389);
}
