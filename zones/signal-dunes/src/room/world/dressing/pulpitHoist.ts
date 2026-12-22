import * as THREE from 'three';
import { G } from '../../core/g.ts';
import { atmo } from '../../render/atmosphere.ts';
import { PULPIT_HOIST } from '../pulpitHoist.ts';
import { PAL, lanternBody } from './furniture.ts';
import { Area, DUST, S } from './kit.ts';

const { board, overhang, landing, yaw } = PULPIT_HOIST;
const rope = 0x96794d;

export function buildPulpitHoist(parent: THREE.Object3D): void {
  const area = new Area('Banner windlass', 761, DUST.red, 'red');
  const b = area.props;
  const reach = Math.hypot(overhang.x - board.x, overhang.z - board.z);
  const arm = { x: overhang.x, y: board.y + 3.7, z: overhang.z };
  b.frame(board.x, board.y, board.z, yaw, () => {
    for (const side of [-1, 1]) {
      const x = side * 1.95;
      b.box(x, -0.6, -2.4, 1.2, 0.86, 2.15, { color: 0x9e7255, color2: 0xb88867, surf: S.STONE, ground: null, ao: 0.35 });
      b.beam(x, -0.28, -2.6, x, 6.2, -2.6, 0.42, { color: PAL.woodDark, surf: S.WOOD, ground: null });
      b.beam(x, 0.22, -3.65, x, 3.8, -2.6, 0.28, { color: PAL.wood, surf: S.WOOD, ground: null });
      b.beam(x, 3.46, -3.45, side * 0.54, 3.56, reach + 0.29, 0.34, { color: PAL.woodDark, surf: S.WOOD, ground: null });
      b.beam(x, 6.02, -2.6, side * 0.53, 3.65, reach - 0.08, 0.067, { color: rope, surf: S.CLOTH, ground: null });
      b.beam(x, 6.02, -2.6, x + side * 0.8, 0.09, -6.5, 0.052, { color: rope, surf: S.CLOTH, ground: null });
      b.box(x, 0.21, -3.05, 0.66, 0.35, 0.54, { color: PAL.iron, surf: S.METAL, ground: null });
      b.cyl(x, 0.92, -2.6, 0.51, 0.51, 0.16, { rz: Math.PI / 2, seg: 12, color: PAL.wood, surf: S.WOOD, ground: null });
      b.beam(x + side * 0.18, 0.99, -2.6, x + side * 0.58, 1.03, -2.35, 0.11, { color: PAL.iron, surf: S.METAL, ground: null });
      lanternBody(b, x * 0.91, 1.31, -0.47, 1.05);
    }
    b.beam(-2.11, 6.01, -2.6, 2.11, 6.01, -2.6, 0.38, { color: PAL.woodDark, surf: S.WOOD, ground: null });
    b.beam(-1.8, 1.03, -2.6, 1.8, 1.03, -2.6, 0.31, { color: PAL.wood, surf: S.WOOD, round: true, ground: null });
    for (let j = -8; j <= 8; j++) b.cyl(j * 0.068, 1.03, -2.6, 0.24, 0.24, 0.058, { rz: Math.PI / 2, seg: 9, color: rope, surf: S.CLOTH, ground: null, tint: 0.08 });
    for (let z = -0.6; z <= reach; z += 1.95) b.beam(-1.6 + z * 0.073, 3.37, z, 1.6 - z * 0.073, 3.37, z, 0.17, { color: PAL.wood, surf: S.WOOD, ground: null });
    b.cyl(0.3, 3.4, reach, 0.34, 0.34, 0.22, { rz: Math.PI / 2, seg: 15, color: PAL.iron, surf: S.METAL, ground: null });
    b.box(-1.9, 4.63, -2.41, 0.73, 1.12, 0.046, { color: PAL.madder, color2: PAL.cream, surf: S.CLOTH, ground: null, double: true, sway: 0.32 });
  });
  for (const side of [-1, 1]) {
    const x = landing.x + side * Math.cos(yaw) * 2.35;
    const z = landing.z - side * Math.sin(yaw) * 2.35;
    const y = area.h(x, z);
    b.box(x, y - 0.22, z, 0.65, 0.35, 0.62, { color: 0x90674f, surf: S.STONE, ground: y });
    b.beam(x, y, z, x, y + 0.86, z, 0.16, { color: PAL.woodDark, surf: S.WOOD, ground: y });
    lanternBody(b, x, y + 0.73, z, 0.72);
  }
  area.finish(parent);

  const wagon = new Area('Windlass carriage', 762, DUST.red, 'red');
  for (let j = -3; j <= 3; j++) wagon.props.box(j * 0.264, -0.17, 0, 0.251, 0.17, 2.05,
    { color: j % 2 ? PAL.wood : PAL.woodPale, surf: S.WOOD, ground: null, tint: 0.13 });
  for (const side of [-1, 1]) {
    const x = side * 0.89;
    for (const end of [-0.96, 0.96]) {
      wagon.props.beam(x, -0.23, end, x, 0.88, end, 0.13, { color: PAL.woodDark, surf: S.WOOD, ground: null });
      wagon.props.beam(x, 0.82, end, 0, 2.0, 0.09, 0.035, { color: rope, surf: S.CLOTH, ground: null });
    }
    wagon.props.beam(x, 0.72, -0.96, x, 0.72, 0.96, 0.059, { color: rope, surf: S.CLOTH, ground: null });
    wagon.props.beam(-0.94, -0.22, side * 0.78, 0.94, -0.22, side * 0.78, 0.22, { color: PAL.woodDark, surf: S.WOOD, ground: null });
  }
  const cab = wagon.finish(parent);
  cab.rotation.y = yaw;
  for (const mesh of cab.children) mesh.userData.sunCaster = false;
  const track = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.032, 1, 7), atmo(new THREE.MeshStandardMaterial({ color: rope, roughness: 0.95 })));
  track.name = 'Windlass rope';
  parent.add(track);
  const hook = new THREE.Vector3(), line = new THREE.Vector3(), pulley = new THREE.Vector3(arm.x, arm.y, arm.z);
  const up = new THREE.Vector3(0, 1, 0);
  const move = (at: { x: number; y: number; z: number }) => {
    cab.position.copy(at);
    hook.set(at.x, at.y + 2, at.z);
    line.copy(pulley).sub(hook);
    track.position.addVectors(hook, pulley).multiplyScalar(0.5);
    track.scale.y = line.length();
    track.quaternion.setFromUnitVectors(up, line.normalize());
  };
  move(board);
  const hoist = G.worldState?.pulpitHoist;
  if (hoist) hoist.moveVisual = move;
}
