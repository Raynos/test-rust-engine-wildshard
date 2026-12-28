import * as THREE from 'three';
import { MeshBuilder, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { fitRoom } from './railway-room.ts';
import { buildCoach, rollingMaterial } from './rolling.ts';

const sides = [-1, 1];
const timber = 0x674737;
const green = 0x244434;
const brass = 0xe3a343;
const cream = 0xffd592;
const iron = 0x29262e;
const glow: Col = [4.8, 2.1, 0.4];
const bay = 10.2 * 0.973 / 8;
const lit = (stage: number, i: number) => stage === 4 || (stage >= 1 && i === 0) || (stage >= 2 && i === 5);

// The glass catches the room's light from outside only. Look out through
// every sash from inside. A warmer lower edge gives the lamp its pool.
function glass(m: MeshBuilder, side: number, z: number, on: boolean) {
  const k = m.count;
  for (const y of [2, 2.68, 3.08]) {
    const col: Col = on ? y === 2 ? [2.9, 1.18, 0.22] : y === 2.68 ? [1.51, 0.57, 0.11] : [0.65, 0.26, 0.06]
      : y === 2 ? 0x31242a : 0x392f34;
    for (const edge of sides) m.vert(side * 1.347, y, z + side * edge * 0.532, col);
  }
  for (const j of [k, k + 2]) m.idx.push(j, j + 2, j + 1, j + 1, j + 2, j + 3);
}

function curtains(m: MeshBuilder, s: number, z: number) {
  // Pinched at a gold tie, flaring again below. The inner hems are
  // staggered in depth so their folds read from inside as well as outside.
  for (const e of sides) {
    for (let j = 0; j < 4; j++) {
      const k = m.count;
      for (const [y, width] of [[2.006, 0.187], [2.46, 0.142], [3.085, 0.472]]) {
        for (const col of [j, j + 1]) m.vert(s * (1.371 + 0.041 * (col % 2)), y,
          z + e * (0.544 - width * col / 4), j % 2 ? 0xa2292b : 0x75151f);
      }
      for (const n of [k, k + 2])
        m.idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n, n + 2, n + 1, n + 1, n + 2, n + 3);
    }
    m.box(s * 1.38, 2.46, z + e * 0.458, 0.105, 0.055, 0.17, brass, 0.65);
  }
}

// Rising sun in gold leaf. Faces towards local +X.
function sun(m: MeshBuilder) {
  const base = m.count;
  m.vert(0, 0, 0, brass);
  for (let i = 0; i <= 12; i++) {
    const a = i * Math.PI / 12;
    m.vert(0, 0.22 * Math.sin(a), 0.32 * Math.cos(a), cream);
    if (i) m.idx.push(base, base + i + 1, base + i);
  }
  for (let i = 1; i < 12; i++) {
    const a = i * Math.PI / 12, k = m.count;
    for (const d of [-0.09, 0.09]) m.vert(0, 0.25 * Math.sin(a + d), 0.37 * Math.cos(a + d), brass);
    m.vert(0, 0.51 * Math.sin(a), 1.02 * Math.cos(a), cream);
    m.idx.push(k, k + 1, k + 2);
  }
}

function finish(stage: number) {
  const m = new MeshBuilder();
  for (const s of sides) {
    const lower = stage ? green : timber;
    const trim = stage >= 3 ? brass : stage ? 0xb58849 : 0x986945;
    m.box(s * 1.477, 1.54, 0, 0.045, 0.787, 10.2, lower);
    for (const [z, width] of [[-3.69, 2.52], [0, 4.58], [3.69, 2.52]]) {
      m.box(s * 1.503, 1.54, z, 0.017, 0.57, width, shade(lower, 1.21));
      for (const d of sides) {
        m.box(s * 1.52, 1.54 + d * 0.268, z, 0.024, 0.034, width - 0.14, trim, 0.42);
        m.box(s * 1.52, 1.54, z + d * width / 2, 0.024, 0.414, 0.033, trim, 0.42);
        for (const e of sides) m.box(s * 1.52, 1.54 + e * 0.211, z + d * (width / 2 - 0.05), 0.026, 0.11, 0.101, trim);
      }
    }
    if (stage >= 2) {
      m.box(s * 1.481, 3.21, 0, 0.055, 0.244, 10.2, green);
      if (stage < 4) m.box(s * 1.526, 1.86, 0, 0.034, 0.154, 10.2, cream);
      for (let i = -4; i <= 4; i++) m.box(s * 1.471, 2.54, i * bay, 0.052, 1.16, Math.abs(i) === 4 ? 0.26 : 0.139, green);
    }
    for (let i = 0; i < 8; i++) {
      const z = (i - 3.5) * bay;
      glass(m, s, z, lit(stage, i));
      if (stage >= 3) {
        curtains(m, s, z);
        for (const e of sides) m.box(s * 1.509, 2.54, z + e * 0.515, 0.045, 1.135, 0.045, trim, 0.62);
        m.box(s * 1.509, 3.097, z, 0.045, 0.054, 1.07, trim, 0.62);
      }
    }
    if (stage === 4) {
      sun(m.push().translate(s * 1.542, 1.29, 0).rotate(0, s < 0 ? Math.PI : 0, 0));
      m.pop();
      for (const e of sides) {
        m.box(e * 1.188, 2.828, s * 5.73, 0.22, 0.3, 0.22, glow);
        for (const y of [2.653, 3.003]) m.box(e * 1.188, y, s * 5.73, 0.29, 0.055, 0.29, brass, 0.52);
        m.cyl(e * 1.188, 3.03, 3.32, s * 5.73, 0.028, 0.028, 5, iron);
      }
    }
    m.box(0, 3.358, s * 5.708, 2.964, 0.135, 1.237, iron);
  }
  fitRoom(m, stage);
  return m.geometry();
}

export function homeSilhouette(stage: number) {
  const m = new MeshBuilder();
  m.box(0, 1, 0, 2.7, 0.32, 12.35, 0x493126);
  for (const s of sides) m.box(0, 0.49, s * 4.4, 1.9, 0.88, 2.42, iron);
  m.box(0, 1.54, 0, 2.96, 0.85, 10.2, stage ? green : timber);
  m.box(0, 2.64, 0, 2.89, 1.42, 10.2, stage >= 2 ? green : timber);
  m.box(0, 3.4, 0, 3.1, 0.23, 12.6, iron);
  m.box(0, 3.77, 0, 1.72, 0.48, 10.2, iron);
  if (stage >= 2) m.box(0, 1.89, 0, 3, 0.13, 10.21, cream);
  for (let i = 0; i < 8; i++) {
    const z = (i - 3.5) * bay;
    if (stage >= 3) m.box(0, 2.54, z, 2.93, 1.09, 1.045, 0x9d2126);
    m.box(0, 2.54, z, 2.95, 1, stage >= 3 ? 0.6 : 1.02, lit(stage, i) ? glow : 0x34282a);
  }
  for (const s of sides) for (const e of sides) m.box(e * 1.31, 2.245, s * 6.205, 0.1, 2.15, 0.1, timber);
  if (stage === 4) for (const s of sides) {
    for (const e of sides) m.box(e * 1.18, 2.83, s * 5.73, 0.31, 0.31, 0.28, glow);
    sun(m.push().translate(s * 1.512, 1.23, 0).rotate(0, s < 0 ? Math.PI : 0, 0));
    m.pop();
  }
  return m;
}

/** One C10 with a permanent running frame. Only the fittings and their
 * distance model are replaced on purchase. */
export function buildRailwayCar(stage: number) {
  const mesh = new THREE.Group();
  mesh.name = 'Drifter’s car';
  const frame = buildCoach(timber, 1, true).mesh;
  const decor = new THREE.Mesh(finish(stage), rollingMaterial());
  const far = new THREE.Mesh(homeSilhouette(stage).geometry(), rollingMaterial());
  far.visible = false;
  mesh.add(frame, decor, far);
  return {
    mesh, frame, decor, far,
    setStage(next: number) {
      if (next === stage) return;
      stage = next;
      decor.geometry.dispose();
      far.geometry.dispose();
      decor.geometry = finish(stage);
      far.geometry = homeSilhouette(stage).geometry();
    },
    setFar(distant: boolean) {
      frame.visible = decor.visible = !distant;
      far.visible = distant;
    },
  };
}

// Car five keeps the boxcar roof, ladders, trucks, deck and solid volumes.
// Its road panels carry the same eight bays over the shorter 9.9 m body.
export function roadPanels(stage: number) {
  const m = new MeshBuilder();
  const trim = stage >= 3 ? brass : 0x996437;
  for (const s of sides) {
    m.box(s * 1.42, 1.566, 0, 0.08, 0.915, 9.9, stage ? green : timber);
    m.box(s * 1.42, 2.838, 0, 0.08, 1.69, 9.9, stage >= 2 ? green : timber);
    for (const y of [1.247, 1.941, 3.416]) m.box(s * 1.47, y, 0, 0.052, stage >= 2 && y === 1.941 ? 0.12 : 0.048, 9.9, stage >= 2 && y === 1.941 ? cream : trim, 0.46);
    for (let i = 0; i < 8; i++) {
      const z = (i - 3.5) * 9.9 / 8;
      m.box(s * 1.463, 2.679, z, 0.043, 1.197, 1.086, trim, 0.46);
      m.box(s * 1.49, 2.679, z, 0.033, 1.105, 0.987, lit(stage, i) ? [2.44, 0.92, 0.22] : 0x352b31);
      if (stage >= 3) for (const e of sides) {
        m.push().translate(s * 1.522, 2.75, z + e * 0.375).rotate(-e * 0.23, 0, 0);
        m.box(0, 0, 0, 0.029, 1.038, 0.236, 0x902027).pop();
      }
      m.box(s * 1.544, 2.985, z, 0.03, 0.042, 1, 0x382929);
    }
    if (stage === 4) {
      sun(m.push().translate(s * 1.514, 1.266, 0).rotate(0, s < 0 ? Math.PI : 0, 0));
      m.pop();
      for (const e of sides) m.box(s * 1.493, 2.8, e * 4.9, 0.224, 0.266, 0.175, glow);
    }
  }
  return m;
}
