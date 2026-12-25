// What the water mirrors. The engine draws no second picture of the world, so all that stands still in the fen is there a second time, upside down below
// the water, in a shader that says how high the water is. The engine then shows it wherever one sees the water there.
import * as THREE from 'three';
import { castsShadow, far, surface, throwsShade, type Zone } from '@engine2/sdk';
import { driftLow, mirrored, riseLow, WATER_LEVEL } from '../shaders/index.ts';

/** What doesn't show in the water: the water and the land, which only reaches it at its edge, and what lies flat on it or moves. */
const LEFT_OUT = ['water', 'ground', 'west-east', 'north-south', 'lily-pads', 'raft'];

export function inTheWater(zone: Zone): void {
  const over = new THREE.Matrix4().makeTranslation(0, 2 * WATER_LEVEL, 0).scale(new THREE.Vector3(1, -1, 1)), low = new THREE.Group(), looks = new Map<string, THREE.Material>();
  low.name = 'in the water';
  const look = (of: THREE.Material): THREE.Material => {
    if (of.name === 'fireflies') return surface(driftLow, {}, { alpha: 'add', side: 'double', name: 'fireflies in the water' });
    if (of.name === 'spores') return surface(riseLow, {}, { alpha: 'add', side: 'double', name: 'spores in the water' });
    const m = of as THREE.MeshStandardMaterial, shine = m.emissive ? m.emissive.clone().multiplyScalar(m.emissiveIntensity) : new THREE.Color(0, 0, 0);
    return surface(mirrored, { shine: [shine.r, shine.g, shine.b] }, { name: `in the water ${shine.getHexString()}`, side: of.side === THREE.DoubleSide ? 'double' : 'front' });
  };
  zone.scene.updateMatrixWorld(true);
  const walk = (o: THREE.Object3D): void => {
    if (LEFT_OUT.includes(o.name) || !o.visible) return;
    o.children.forEach(walk);
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const of = mesh.material as THREE.Material, many = o as THREE.InstancedMesh;
    if (!looks.has(of.name)) looks.set(of.name, look(of));
    let copy: THREE.Mesh;
    if (many.isInstancedMesh) {
      const all = new THREE.InstancedMesh(mesh.geometry, looks.get(of.name)!, many.count), m = new THREE.Matrix4();
      for (let i = 0; i < many.count; i++) { many.getMatrixAt(i, m); all.setMatrixAt(i, m.premultiply(mesh.matrixWorld).premultiply(over)); }
      copy = all;
    } else {
      copy = new THREE.Mesh(mesh.geometry, looks.get(of.name)!);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(over).multiply(mesh.matrixWorld);
    }
    copy.name = `${mesh.name} in the water`;
    // Far off the painted look has it, which knows nothing of the water and leaves it under the ground.
    low.add(far(throwsShade(castsShadow(copy, false), false), 'none'));
  };
  [...zone.scene.children].forEach(walk);
  zone.scene.add(low);
}
