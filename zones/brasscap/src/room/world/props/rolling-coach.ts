import * as THREE from 'three';
import { MeshBuilder, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import { plank } from './rolling-finish.ts';
import { movingParts } from './rolling-batch.ts';

const gold = 0xd89a46;
const oak = 0x594132;
const walnut = 0x35292a;
const iron = 0x28242b;
const sides = [-1, 1];
const bay = 10.2 / 8;

export function coachBody(m: MeshBuilder, paint: Col, seed: number, home = false) {
  const trim = home ? 0x946338 : gold;
  // Open sashes. The lower half is lined in oak, so the green stays outside.
  for (const s of sides) {
    m.box(s * 1.405, 1.535, 0, 0.09, 0.85, 10.2, paint);
    m.box(s * 1.405, 3.25, 0, 0.09, 0.3, 10.2, paint);
    m.box(s * 1.35, 1.55, 0, 0.04, 0.82, 10.15, walnut);
    m.box(s * 1.35, 3.24, 0, 0.04, 0.28, 10.15, oak);
    for (const y of [1.17, 1.92, 3.31]) m.box(s * 1.45, y, 0, 0.05, 0.045, 10.2, trim, 0.56);
    for (let i = 0; i <= 8; i++) {
      const z = (i - 4) * bay;
      m.box(s * 1.395, 2.54, z * 0.973, 0.11, 1.18, i === 0 || i === 8 ? 0.28 : 0.13, paint);
      m.box(s * 1.325, 2.53, z * 0.973, 0.06, 1.18, 0.14, walnut);
      if (i === 8) break;
      const centre = (z + bay / 2) * 0.973;
      for (const edge of sides) {
        m.box(s * 1.403, 2.54, centre + edge * 0.537, 0.129, 1.15, 0.062, trim, 0.44);
        m.push().translate(s * 1.4, 3.064, centre + edge * 0.462).rotate(edge * 0.55, 0, 0);
        m.box(0, 0, 0, 0.14, 0.09, 0.17, trim, 0.4).pop();
      }
      m.box(s * 1.4, 2.8, centre, 0.084, 0.044, 1.06, walnut);
      m.box(s * 1.4, 1.98, centre, 0.23, 0.07, 1.15, oak);
      m.box(s * 1.41, 3.09, centre, 0.115, 0.05, 1.1, trim, 0.42);
    }
    if (!home) {
      for (let i = 0; i < 4; i++) {
        const z = (i - 1.5) * bay * 2;
        m.box(s * 1.455, 1.55, z, 0.022, 0.56, 2.34, shade(paint, 1.35));
        for (const d of sides) {
          m.box(s * 1.473, 1.55 + d * 0.258, z, 0.02, 0.033, 2.18, gold, 0.45);
          m.box(s * 1.473, 1.55, z + d * 1.13, 0.02, 0.39, 0.033, gold, 0.45);
          for (const e of sides) m.box(s * 1.473, 1.55 + e * 0.212, z + d * 1.088, 0.03, 0.116, 0.093, gold, 0.5);
        }
      }
      // Long benches, rolled front edge and iron legs.
      for (let i = 0; i < 3; i++) {
        m.box(s * (0.85 + i * 0.186), 1.613, 0.5, 0.18, 0.094, 6.6, shade(0x785842, 1 - i * 0.12));
        m.box(s * 1.297, 1.77 + i * 0.158, 0.5, 0.058, 0.149, 6.6, shade(oak, 1 + i * 0.15));
      }
      m.box(s * 0.78, 1.54, 0.5, 0.065, 0.08, 6.6, walnut);
      for (let j = -2.6; j < 4; j += 1.55) {
        m.box(s * 0.91, 1.38, j, 0.09, 0.41, 0.105, walnut);
        m.box(s * 1.03, 1.51, j, 0.54, 0.085, 0.105, iron);
      }
    }

    // A flat running surface exactly between the deck limits. The roof over
    // each platform stops below it, outside the jump.
    m.box(s * 0.78, 3.686, 0, 0.1, 0.515, 10.2, walnut);
    m.box(s * 0.85, 3.921, 0, 0.094, 0.061, 10.2, trim, 0.5);
    for (let i = -4; i < 4; i++) {
      m.box(s * 0.833, 3.758, (i + 0.5) * bay, 0.018, 0.172, 1.1, home ? 0x413638 : [1.53, 0.79, 0.26]);
    }
    for (let i = 0; i < 13; i++) {
      m.push().translate(s * 1.157, 3.47, (i - 6) * 0.785).rotate(0, 0, -s * 0.31);
      m.box(0, 0, 0, 0.86, 0.119, 0.783, shade(iron, 0.92 + hash1(i + seed) * 0.39), 0.22).pop();
    }
    m.box(s * 1.52, 3.32, 0, 0.084, 0.148, 10.2, iron);
    // Brass rail outboard of the clerestory, below the running surface.
    // Keep the open end and all 1.6 m of the deck free.
    m.box(s * 0.998, 3.977, 0, 0.047, 0.053, 10.15, 0xb48848, 0.63);
    for (let j = -3; j <= 3; j++) m.box(s * 0.998, 3.772, j * 1.643, 0.047, 0.408, 0.051, 0x8d6138, 0.54);
  }
  for (let i = 0; i < 13; i++) m.box((i - 6) * 0.21, 1.147, 0, 0.204, 0.078, 10.2, shade(0x443736, 0.68 + hash1(seed + i) * 0.66));
  m.box(0, 3.939, 0, 1.71, 0.13, 10.2, iron);
  for (let i = -3; i <= 3; i++) {
    m.box(0, 3.817, i * bay, 1.48, 0.111, 0.099, walnut);
    for (const s of sides) {
      m.box(s * 0.719, 3.658, i * bay, 0.077, 0.358, 0.107, walnut);
      m.box(s * 0.714, 3.56, i * bay, 0.083, 0.055, 0.126, gold, 0.52);
    }
  }
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) {
    m.push().translate(0.317 * i, 4.008, 3.4 * j);
    plank(m, 0.305, 3.377, i * 8 + j + seed, Math.abs(i) === 2 ? 0x48342d : 0x604535);
    m.pop();
  }

  for (const s of sides) {
    const z = 5.06 * s;
    // 0.78 by 1.04 m clear glass, centre y 2.59. No pane in front of the lens.
    if (!home) m.box(0, 1.59, z, 0.99, 0.96, 0.085, oak);
    m.box(0, 3.241, z, home ? 1.32 : 0.99, 0.262, 0.085, oak);
    m.box(0, 3.61, z, 1.58, 0.56, 0.08, paint);
    if (!home) m.box(0, 1.64, z + s * 0.05, 0.73, 0.54, 0.032, walnut);
    m.box(0, 1.15, s * 5.69, 2.71, 0.081, 1.18, oak);
    for (const e of sides) {
      if (home) {
        m.box(1.036 * e, 2.25, z, 0.79, 2.28, 0.088, paint);
        m.box(0.636 * e, 2.25, z, 0.068, 2.19, 0.135, walnut);
      } else {
        m.box(0.445 * e, 2.57, z, 0.11, 1.14, 0.091, oak);
        m.box(0.963 * e, 2.25, z, 0.926, 2.28, 0.088, paint);
        m.box(0.519 * e, 2.25, z, 0.068, 2.19, 0.135, walnut);
        m.box(0.415 * e, 2.59, z, 0.047, 1.052, 0.115, gold, 0.52);
        m.box(0, 2.59 + e * 0.54, z, 0.87, 0.046, 0.115, walnut, 0.09);
      }
      for (const x of [home ? 0.63 : 0.47, 0.88, 1.32]) m.box(e * x, 1.65, s * 6.21, 0.048, 0.931, 0.048, gold, 0.5);
      m.box(e * (home ? 0.99 : 0.9), 2.124, s * 6.21, home ? 0.745 : 0.924, 0.059, 0.06, gold, 0.55);
      for (let i = 0; i < 3; i++) {
        m.box(e * (1.34 + i * 0.15), 0.91 - i * 0.29, s * 5.72, 0.33, 0.073, 0.74, walnut);
        m.box(e * (1.49 + i * 0.15), 0.93 - i * 0.29, s * 5.72, 0.043, 0.045, 0.75, gold);
      }
      m.box(s * 1.018 + e * 0.212, 2.55, s * 5.235, 0.049, 2.71, 0.055, gold, 0.58);
    }
    for (let i = 0; i < 8; i++) m.box(s * 1.018, 1.42 + 0.33 * i, s * 5.245, 0.47, 0.044, 0.07, gold, 0.48);
    if (!home) m.box(-0.39, 2, s * 5.139, 0.102, 0.153, 0.076, gold, 0.5);
  }
}

export type CoachState = 'bound' | 'empty' | 'free';

// Flattened iron links, each tilted through its neighbour. The thicker cuffs
// have a second lip and a lock instead of the last quarter in the open pose.
export function ironLoop(m: MeshBuilder, r: number, ry: number, width: number, open = false, band = false) {
  const n = band ? 12 : 6;
  const end = open ? n * 0.75 : n;
  for (let i = 0; i <= end; i++) {
    const a = 2 * Math.PI * i / n;
    const c = Math.cos(a), s = Math.sin(a);
    const b = m.count;
    m.vert(c * r, s * ry, 0, 0x827973, 0.75);
    m.vert(c * (r - width), s * (ry - width), 0, 0x332f35, 0.52);
    if (band) m.vert(c * r, s * ry, -0.046, 0x4c4646, 0.61);
    if (i === 0) continue;
    const j = b - (band ? 3 : 2);
    m.idx.push(j, b, b + 1, j, b + 1, j + 1, j, b + 1, b, j, j + 1, b + 1);
    if (band) m.idx.push(j, j + 2, b, b, j + 2, b + 2, j, b, j + 2, b, b + 2, j + 2);
  }
  if (band) m.box(r, 0, -0.018, 0.027, 0.026, 0.049, 0x796242, 0.61);
}

function lampShape() {
  const m = new MeshBuilder();
  m.cyl(0, -0.17, 0, 0, 0.018, 0.027, 5, gold, 0.56);
  m.taper(0, -0.235, 0, 0.251, 0.083, 0.251, 0.33, 0.33, walnut);
  m.box(0, -0.348, 0, 0.181, 0.206, 0.181, [5.4, 2.64, 0.64]);
  for (const s of sides) {
    m.box(0, -0.348 + s * 0.11, 0, 0.229, 0.036, 0.229, gold, 0.48);
    for (const e of sides) m.box(s * 0.092, -0.348, e * 0.092, 0.02, 0.22, 0.02, walnut);
  }
  return m;
}

export function furnishCoach(root: THREE.Mesh, material: THREE.Material) {
  const seats = Array.from({ length: 9 }, (_, i) => ({
    x: i < 5 ? -1.04 : 1.04, y: 1.66, z: i < 5 ? i - 2 : 7.5 - i, yaw: i < 5 ? Math.PI / 2 : -Math.PI / 2,
  }));
  const cuffs = seats.map(p => new THREE.Vector3(Math.sign(p.x) * 0.69, 1.915, p.z));
  const chain = new THREE.Group();
  chain.name = 'One chain';
  root.add(chain);
  const runs = [false, true].map(open => {
    const links = new MeshBuilder();
    const pivots = cuffs.map((p, i) => {
      const node = new THREE.Object3D();
      node.position.copy(p);
      const shape = new MeshBuilder();
      if (open) {
        const s = Math.sign(p.x);
        links.rod([p.x + s * 0.19, 1.64, p.z], [p.x + s * 0.09, p.y, p.z], 0.019, 0.014, 5, iron, 0.45);
        links.box(p.x + s * 0.047, p.y, p.z, 0.115, 0.024, 0.035, 0x73543a, 0.56);
        links.box(p.x + s * 0.19, 1.668, p.z, 0.104, 0.026, 0.107, iron);
      }
      shape.translate(0, open ? -0.046 : 0, 0).rotate(open ? 0 : 0.45, 0.45 * Math.sign(p.x), 0);
      ironLoop(shape, 0.052, 0.051, 0.012, open, true);
      if (i) {
        const a = cuffs[i - 1];
        const n = Math.ceil(p.distanceTo(a) / 0.106);
        const yaw = Math.atan2(p.x - a.x, p.z - a.z) + Math.PI / 2;
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n;
          const q = a.clone().lerp(p, t);
          links.push().translate(q.x, q.y - (i === 5 ? 0.65 : 0.39) * t * (1 - t), q.z);
          links.rotate(k % 2 ? 0.92 : -0.56, yaw, 0.38 * (1 - 2 * t));
          ironLoop(links, 0.073, 0.039, 0.016);
          links.pop();
        }
      }
      return { node, shape };
    });
    const run = movingParts([...pivots, { shape: links, node: new THREE.Object3D() }], material);
    run.mesh.name = open ? 'Open cuffs' : 'Closed cuffs';
    chain.add(run.mesh);
    return { ...run, pivots };
  });
  const lamps = [-3.1, -1.15, 1.1, 3.1].map((z, i) => {
    const lamp = new THREE.Object3D();
    lamp.name = 'Coach lamp ' + (i + 1);
    lamp.position.set(i % 2 ? 1.16 : -1.16, 3.43, z);
    root.add(lamp);
    return lamp;
  });
  const light = lampShape();
  const shades = movingParts(lamps.map(node => ({ shape: light, node })), material);
  root.add(shades.mesh);
  function setState(state: CoachState) {
    chain.visible = state !== 'free';
    runs[0].mesh.visible = state === 'bound';
    runs[1].mesh.visible = state === 'empty';
  }
  setState('empty');
  function swing(time: number, speed: number) {
    const k = Math.min(1, speed / 12.8);
    for (let i = 0; i < lamps.length; i++) lamps[i].rotation.z = (0.036 + 0.15 * k) * Math.sin(4.2 * time + i * 0.68);
    shades.pose();
    if (chain.visible && runs[1].mesh.visible) {
      for (let i = 0; i < 9; i++) runs[1].pivots[i].node.rotation.x = (0.14 + k * 0.33) * Math.sin(6 * time + i * 0.63);
      runs[1].pose();
    }
  }
  return { seats, cuffs, lamps, chain, setState, swing };
}
