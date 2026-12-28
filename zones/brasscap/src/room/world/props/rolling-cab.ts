import * as THREE from 'three';
import { MeshBuilder } from '../../chars/build.ts';
import { CORD } from '../../story/sets/marks.ts';
import { movingParts } from './rolling-batch.ts';
import { ironLoop } from './rolling-coach.ts';

const brass = 0xb29353, copper = 0x66513a, red = 0xb12418, iron = 0x19191c;
const sides = [-1, 1];

function dial(m: MeshBuilder, x: number, y: number, angle: number) {
  m.rod([x, 2.587, -0.972], [x, y, -0.998], 0.032, 0.032, 6, brass, 0.58);
  m.rod([x, y, -0.93], [x, y, -1.067], 0.18, 0.156, 16, brass, 0.6);
  m.rod([x, y, -1.066], [x, y, -1.074], 0.133, 0.133, 16, 0xf6d399);
  for (let i = -3; i <= 3; i++) {
    m.push().translate(x, y, -1.076).rotate(0, 0, i * 0.64);
    m.box(0, 0.104, 0, 0.012, 0.033, 0.006, i === 3 ? red : iron).pop();
  }
  m.push().translate(x, y, -1.085).rotate(0, 0, angle);
  m.box(0, 0.034, 0, 0.016, 0.132, 0.016, iron);
  m.box(0, 0, 0, 0.031, 0.031, 0.02, copper).pop();
}

/** The close-up set has its own moving prop and fire. This insert comes
 * out for that shot. The running cord hangs 15 cm inboard of the pulled grip. */
export function cabInterior(material: THREE.Material) {
  const m = new MeshBuilder();
  m.poly([[-1.48, 3.51, -0.8], [-0.9, 3.84, -0.8], [0, 3.93, -0.8], [0.9, 3.84, -0.8], [1.48, 3.51, -0.8]], 0x42241c, 0, 0, true);
  m.box(0, 2.14, -0.837, 2.12, 1.17, 0.145, iron, 0.33);
  // The steam-space arch meets the plate at its spring line.
  for (let i = 0; i < 16; i++) {
    const a = Math.PI * i / 16, b = Math.PI * (i + 1) / 16;
    const x = 1.06 * Math.cos(a), y = 2.725 + 0.793 * Math.sin(a);
    const x1 = 1.06 * Math.cos(b), y1 = 2.725 + 0.793 * Math.sin(b);
    m.poly([[0, 2.725, -0.91], [x, y, -0.91], [x1, y1, -0.91]], iron, 0.31, 0, true);
    m.rod([x, y, -0.91], [x1, y1, -0.91], 0.047, 0.047, 5, 0x48413c, 0.63);
    m.box(x * 0.919, 2.725 + (y - 2.725) * 0.9, -0.937, 0.034, 0.034, 0.052, 0x59504a, 0.54);
  }
  m.box(0, 2.101, -0.927, 1.37, 1.042, 0.101, 0x282729, 0.43);
  m.box(0, 1.995, -0.984, 0.85, 0.68, 0.09, iron, 0.38);
  m.box(0, 2, -1.033, 0.655, 0.454, 0.033, [2.05, 0.55, 0.12]);
  m.box(0, 1.921, -1.055, 0.558, 0.182, 0.021, [4, 1.84, 0.25]);
  for (let i = -2; i <= 2; i++) {
    m.box(i * 0.121, 1.99, -1.077, 0.033, 0.49, 0.042, iron, 0.36);
    m.box(i * 0.175, 2.295, -1.036, 0.033, 0.032, 0.024, brass, 0.55);
  }
  m.box(0, 1.746, -1.08, 0.86, 0.049, 0.171, iron);
  for (const s of sides) {
    const x = s * 0.794;
    m.cyl(x, 1.57, 3.34, -1, 0.044, 0.044, 7, copper, 0.62);
    for (const y of [1.72, 2.26, 2.73, 3.27]) m.cyl(x, y - 0.045, y + 0.045, -1, 0.067, 0.067, 7, brass, 0.6);
    m.rod([x, 2.44, -0.94], [x, 2.44, -1.233], 0.069, 0.047, 7, brass, 0.65);
    m.push().translate(x, 2.44, -1.206);
    for (let i = 0; i < 12; i++) {
      m.push().rotate(0, 0, i * Math.PI / 6);
      m.box(0, 0.197, 0, 0.114, 0.035, 0.044, red, 0.53);
      if (i % 2 === 0) m.box(0, 0.102, 0, 0.025, 0.191, 0.03, red, 0.47);
      m.pop();
    }
    m.pop();
    m.box(1.282 * s, 2.297, -1.715, 0.25, 0.091, 1.825, 0x6f3925);
    m.box(1.239 * s, 2.345, -1.715, 0.068, 0.023, 1.825, brass, 0.5);
    dial(m, 0.436 * s, 2.94, s > 0 ? 1.09 : -0.73);
  }
  dial(m, 0, 3.133, 0.44);
  m.rod([-0.79, 3.335, -1], [0.79, 3.335, -1], 0.04, 0.04, 6, copper, 0.6);
  m.rod([0.48, 1.65, -1], [0.54, 2.31, -1.397], 0.027, 0.027, 5, brass, 0.54);
  m.blob(0.54, 2.32, -1.397, 0.065, 0.074, 0.065, 7, 3, 0x55251b, 0.24);
  const { y, z } = CORD;
  const x = CORD.x + 0.15;
  m.cyl(x, y - 0.347, 3.816, z, 0.014, 0.014, 6, 0xc38a47);
  m.cyl(x, y - 0.39, y - 0.239, z, 0.047, 0.024, 6, brass, 0.65);
  m.cyl(x, 3.68, 3.811, z, 0.054, 0.072, 6, brass, 0.63);
  m.rod([x - 0.145, y + 0.425, z], [x - 0.145, 3.818, z], 0.022, 0.026, 6, iron);
  const chain = new MeshBuilder();
  for (let i = 0; i < 6; i++) {
    chain.push().translate(0, -i * 0.068, 0).rotate(0, i % 2 ? 0.79 : -0.7, 0);
    ironLoop(chain, 0.031, 0.054, 0.012);
    chain.pop();
  }
  chain.translate(0, -0.432, 0);
  ironLoop(chain, 0.055, 0.056, 0.014, true, true);
  const cuff = new THREE.Object3D();
  cuff.name = 'Sam’s open cuff';
  cuff.position.set(x - 0.145, y + 0.425, z);
  const { mesh: face, pose } = movingParts([{ shape: chain, node: cuff }, { shape: m, node: new THREE.Object3D() }], material);
  face.name = 'Cab fittings';
  face.add(cuff);
  return { face, cuff, pose, grip: new THREE.Vector3(x, y, z) };
}
