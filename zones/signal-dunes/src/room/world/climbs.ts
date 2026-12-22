// Whip climbs: cliffs too tall for one throw get timber stages pinned to the face, each a whip
// hop above the last. This file only says where; dressing/setpieces.ts builds them (decks,
// colliders, grapple points) and the quest sites read the foot from here.
import { MASSIFS } from './zone.ts';
import type { MassifDef } from './zone.ts';
import { massifD } from './height.ts';

export interface ClimbDef {
  id: string;
  massif: string;
  /** A point out on the open ground: the stages go up the face that looks at it. */
  toward: [number, number];
  /** Pennant colour. */
  color: number;
}

export const CLIMBS: ClimbDef[] = [
  { id: 'pulpit', massif: 'mesa_pulpit', toward: [150, -8], color: 0x8f1f1a },
  { id: 'kestrel', massif: 'mesa_kestrel', toward: [214, 112], color: 0x8f1f1a },
  { id: 'farseer', massif: 'farseer', toward: [40, -44], color: 0xe8dcc0 },
  { id: 'roost', massif: 'kite_roost', toward: [-66, -168], color: 0xd9b25a },
  { id: 'pool', massif: 'mesa_north', toward: [214, -14], color: 0x2f6f6a },
];

export interface ClimbFoot {
  m: MassifDef;
  /** Unit vector from the cliff out to the open ground. */
  dx: number;
  dz: number;
  /** Rim radius along that bearing. */
  r: number;
  /** Where the climber stands for the first throw. */
  x: number;
  z: number;
}

export function climbFoot(id: string): ClimbFoot {
  const c = CLIMBS.find((v) => v.id === id)!;
  const m = MASSIFS.find((v) => v.id === c.massif)!;
  let dx = c.toward[0] - m.x, dz = c.toward[1] - m.z;
  const l = Math.hypot(dx, dz);
  dx /= l; dz /= l;
  const r = climbRimRadius(m, dx, dz);
  return { m, dx, dz, r, x: m.x + dx * (r + 12), z: m.z + dz * (r + 12) };
}

export function climbRimRadius(m: MassifDef, dx: number, dz: number): number {
  let lo = 0, hi = (m.rx + m.rz) * 1.6;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (massifD(m, m.x + dx * mid, m.z + dz * mid) < 1) lo = mid; else hi = mid;
  }
  return lo;
}

const PF = climbFoot('pulpit');
/** The Pulpit gate stands at the foot of the stages, on open ground. */
export const PULPIT_GATE = { x: Math.round(PF.x + PF.dx * 5), z: Math.round(PF.z + PF.dz * 5) };
