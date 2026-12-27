// The Brass Bell and the well it goes down, for whoever moves them while the
// game runs. Where they stand is modelled in places/cistern.ts, well-head.ts
// and mission-top.ts; nothing of the builders comes in here, for the running
// game must not carry them.
import * as THREE from 'three';
import { shade } from '../chars/build.ts';
import type { Col, MeshBuilder } from '../chars/build.ts';
import type { Hinges } from './hinges.ts';
import { turned } from './props/joinery.ts';
import type { V3 } from './props/joinery.ts';

const TAU = Math.PI * 2;
const BRASS: Col = 0xb8893a;

/** The names of what comes and goes here and at the well-head above (well-head.ts), for `Hinges.show`. */
export const WELL_WHOLE = 'cistern-ring';
export const WELL_BROKEN = 'cistern-ring-broken';
export const BELL = 'cistern-bell';

/** Has the bell come down the well? Safe to say at any time, the land built or not: `world.dresser.hinges` remembers. */
export function setWellBroken(hinges: Hinges, on: boolean): void {
  hinges.show(WELL_WHOLE, !on);
  hinges.show(WELL_BROKEN, on);
  hinges.show(BELL, on);
}

export const TOWER_BELL = 'tower-bell';

/** Does the Brass Bell still hang in its tower? (Down the well: `setWellBroken`.) Safe to say at any time. */
export function setTowerBell(hinges: Hinges, on: boolean): void {
  hinges.show(TOWER_BELL, on);
}

/** How the bell lies in the Cistern's pool, from the middle of the pool's floor: on its side, the crown sunk lower than the lip. */
export function lyingBell(): THREE.Matrix4 {
  const turn = new THREE.Matrix4();
  return new THREE.Matrix4()
    .makeTranslation(-0.1, 0.8, -0.1)
    .multiply(turn.clone().makeRotationY(-0.35))
    .multiply(turn.clone().makeRotationZ(Math.PI / 2 + 0.15))
    .multiply(turn.clone().makeTranslation(0, -0.95, 0));
}

/** The corners of a solid round it as it lies there: nobody walks through a ton and a half of bronze. */
export function lyingBellHull(): Float32Array {
  const at = lyingBell();
  const v = new THREE.Vector3();
  const out: number[] = [];
  for (const [r, y] of [[1.06, 0], [1.06, 0.1], [0.83, 0.55], [0.64, 1.38], [0.4, 1.78]] as const)
    for (let i = 0; i < 12; i++) out.push(...v.set(Math.cos((i / 12) * TAU) * r, y, Math.sin((i / 12) * TAU) * r).applyMatrix4(at).toArray());
  return new Float32Array(out);
}

/** The Brass Bell as it hung in the tower (mission-top.ts: a metre and more at the lip), about its own axis: crown up, lip at y = 0. */
export function brassBell(m: MeshBuilder): void {
  // (old bronze, near black where the weather had it, green in the grooves, and bright only along the rim where it
  // struck: the cave's lamps are strong, so what looks like brass there is a third of brass)
  const old: Col = 0x38260f;
  const rub: Col = 0x4d3a20;
  const green: Col = 0x2a3626;
  const bright = shade(BRASS, 0.75);
  turned(m, [
    [1.06, 0, bright], [1.07, 0.035, bright], [1.07, 0.05, rub], [1.065, 0.11, rub], [1.0, 0.18, green], [0.96, 0.23], [0.86, 0.38], [0.8, 0.51, green], [0.825, 0.55, rub], [0.825, 0.6, rub], [0.77, 0.64, green], [0.755, 0.7],
    [0.68, 1.02], [0.62, 1.31, green], [0.645, 1.35, rub], [0.645, 1.4, rub], [0.6, 1.43, green], [0.56, 1.58], [0.44, 1.74, rub], [0.24, 1.82], [0.2, 1.84, green],
  ], 24, old, 0.55, false, 1);
  turned(m, [[1.06, 0, bright], [1.0, 0.05, rub], [0.9, 0.12, old], [0.72, 0.5, shade(old, 0.6)], [0.6, 1.2, shade(old, 0.35)], [0.3, 1.66, shade(old, 0.2)], [0, 1.7, shade(old, 0.15)]], 24, old, 0.3, true);
  // four panels cast on its waist
  for (let k = 0; k < 4; k++) {
    m.push().rotate(0, (k / 4) * TAU + 0.4, 0).translate(0, 0.98, 0.695).rotate(-0.17, 0, 0);
    for (const [x, y, w, h] of [[0, 0.24, 0.56, 0.035], [0, -0.24, 0.56, 0.035], [-0.27, 0, 0.035, 0.5], [0.27, 0, 0.035, 0.5]] as const) m.box(x, y, 0, w, h, 0.05, rub, 0.55);
    m.pop();
  }
  // the loops it hung by
  for (const a of [0, Math.PI / 2]) {
    m.push().rotate(0, a, 0);
    const n = 7;
    for (let i = 0; i < n; i++) {
      const p = (j: number): V3 => [Math.cos((j / n) * Math.PI) * 0.19, 1.8 + Math.sin((j / n) * Math.PI) * 0.3, 0];
      m.rod(p(i), p(i + 1), 0.055, 0.055, 6, i % 3 ? old : green, 0.45);
    }
    m.pop();
  }
}
