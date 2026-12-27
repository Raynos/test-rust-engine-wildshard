// The hoverboard that waits at the gates and by the well: the shape and colours of the one under the hero's feet, in some 400 triangles.
import { BufferGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three';
import { Mesher, hex, tint } from '../trailer/mesh.js';
import type { Zone } from '@engine2/sdk';
import { matterMaterial } from '../shaders/index.ts';
import { height } from './land.ts';

type C = [number, number, number];
const WOOD = hex(0x86422b) as C, SAP = hex(0xf2ac58) as C, TRIM = hex(0xedb74d) as C, DARK = hex(0x4a2a2c) as C, SAIL = hex(0xf9dfad) as C, GLOW = new Color(0x78faff);
const AFT = -0.872, FORE = 0.975, STEPS = 16, BIG = 1.12;
/** How the bow and the stern rise, and half the width, at each place along it. */
const rise = (z: number): number => 0.19 * (Math.max(z - 0.48, 0) / (FORE - 0.48)) ** 2 + 0.054 * (Math.max(-0.462 - z, 0) / (-0.462 - AFT)) ** 2;
const wide = (z: number): number => 0.235 + 0.021 * Math.sin(Math.PI * z) ** 2 - 0.176 * (Math.max(0, z - 0.25) / (FORE - 0.25)) ** 1.88 - 0.085 * (Math.max(0, -z - 0.29) / (-AFT - 0.29)) ** 2;
/** Across it from the middle: share of the half width, height, and the colour from there to the next. */
const ACROSS: [number, number, C][] = [[0, 0.042, WOOD], [0.1, 0.042, SAP], [0.6, 0.041, WOOD], [0.86, 0.04, TRIM], [1, 0.022, WOOD], [0.93, -0.024, DARK], [0, -0.036, DARK]];

export function hoverboard(): Group {
  const m = new Mesher() as any, light = new Mesher() as any, board = new Group(), at = (u: number, h: number, z: number): C => [u * wide(z), h + rise(z), z];
  for (const s of [-1, 1]) {
    for (let i = 0; i < STEPS; i++) for (let k = 0; k + 1 < ACROSS.length; k++) {
      const z0 = AFT + ((FORE - AFT) * i) / STEPS, z1 = AFT + ((FORE - AFT) * (i + 1)) / STEPS, [u0, h0, c] = ACROSS[k], [u1, h1] = ACROSS[k + 1], q = [at(s * u0, h0, z0), at(s * u0, h0, z1), at(s * u1, h1, z1), at(s * u1, h1, z0)];
      m.face(s > 0 ? q : q.reverse(), c);
    }
    for (const z of [AFT, FORE]) { const ring = [0, 3, 4, 5, 6].map((k) => at(s * ACROSS[k][0], ACROSS[k][1], z)); m.face(s * z < 0 ? ring : ring.reverse(), TRIM); }
    // The two sails at the stern, seen from both sides.
    const sail: C[] = [[s * 0.1, 0.09, -0.52], [s * 0.1, 0.1, -0.84], [s * 0.17, 0.3, -1.04], [s * 0.15, 0.27, -0.9]]; m.face(sail, SAIL); m.face([...sail].reverse(), tint(SAIL, 0.9));
    m.beam(sail[0], sail[3], 0.022, 0.022, TRIM); m.beam([s * 0.11, -0.02, -0.7], [s * 0.05, 0.0, 0.62], 0.04, 0.05, DARK);
    m.place(s * 0.02, 0.048, s * 0.33, 0.35 * s, () => m.box(0, 0, 0, 0.17, 0.008, 0.075, DARK));     // where the feet go
  }
  m.tube([[0, 0.036, 0, 0.1], [0, 0.052, 0, 0.092]], 12, TRIM); light.tube([[0, 0.05, 0, 0.035], [0, 0.062, 0, 0.03]], 8, [1, 1, 1]);
  // The spine that carries it: light in a ring of brass at the stern, thinner towards the bow.
  light.tube([[0, -0.1, -0.8, 0.075], [0, -0.1, -0.4, 0.07], [0, -0.075, 0.1, 0.05], [0, -0.035, 0.6, 0.025]], 8, [1, 1, 1]);
  for (const [z, y, r] of [[-0.8, -0.1, 0.1], [-0.4, -0.1, 0.088], [0.1, -0.075, 0.068]]) m.tube([[0, y, z - 0.02, r], [0, y, z + 0.02, r]], 10, TRIM);
  const mesh = (from: any, name: string, material: Mesh['material']): void => { const g = from.geometry() as BufferGeometry; g.deleteAttribute('extra'); if (name === 'board light') g.deleteAttribute('color'); g.name = name; g.rotateY(Math.PI).scale(BIG, BIG, BIG); const one = new Mesh(g, material); one.name = name; board.add(one); };
  mesh(m, 'board', matterMaterial('plain')); mesh(light, 'board light', new MeshStandardMaterial({ name: 'board light', color: '#000000', emissive: GLOW, emissiveIntensity: 1.6, roughness: 1 }));
  return board;
}

/** Free boards beside the roads near each border, and one past the well: small and in the shade from the film's path, in full view from the crossroads. */
export function boards(zone: Zone): void {
  const spots: [string, number, number, number][] = [['north', 3.5, -236, Math.PI], ['south', 3.5, 236, 0], ['east', 236, 3.5, Math.PI / 2], ['west', -236, 3.5, -Math.PI / 2], ['middle', 13.2, 8.7, -1.1]];
  for (const [name, x, z, facing] of spots) zone.ride(`board-${name}`, { kind: 'board', at: [x, height(x, z) + 0.45, z], facing, craft: hoverboard() });
}
