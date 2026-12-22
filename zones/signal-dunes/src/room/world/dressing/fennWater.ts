import * as THREE from 'three';
import { G } from '../../core/g.ts';
import { FENN_CUP, FENN_STALL, fennServingPhase } from '../townTrades.ts';
import type { Area } from './kit.ts';

const RINGS = 11;
const SIDES = 7;

/** A timed cue alone is insufficient while returning to the counter.
 * Also check the current pitch of the jug and where the stream can fall. */
export function pouringInto(mouth: THREE.Vector3, foot: THREE.Vector3, cup: THREE.Vector3) {
  const rise = mouth.y - cup.y;
  return foot.y - mouth.y > .055 && rise > .09 && rise < .64 &&
    (cup.x - mouth.x) ** 2 + (cup.z - mouth.z) ** 2 < .117 ** 2;
}

/** Visible only when the actual jug hangs over the serving cup. */
export function makeServingStream(A: Area, parent: THREE.Object3D, ripple: THREE.Vector3) {
  const mouth = new THREE.Vector3(), foot = new THREE.Vector3();
  const cup = new THREE.Vector3(FENN_CUP.x, A.h(FENN_STALL.x, FENN_STALL.z) + FENN_CUP.surface + FENN_CUP.waterline, FENN_CUP.z);
  const positions = new THREE.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry().setAttribute('position', positions);
  const triangles: number[] = [];
  for (let i = 0; i + 1 < RINGS; i++) for (let j = 0; j < SIDES; j++) {
    const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES;
    triangles.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
  }
  geometry.setIndex(triangles);
  const material = new THREE.MeshStandardMaterial({
    color: 0xb3bcad, roughness: .20, metalness: .08, transparent: true, opacity: .57,
    depthWrite: false, side: THREE.DoubleSide,
  });
  const water = new THREE.Mesh(geometry, material);
  water.name = 'lastwater:fenn-serve';
  water.visible = false;
  // A new lip position is copied before each visible pass.
  water.frustumCulled = false;
  parent.add(water);
  return (near: boolean, dt: number) => {
    ripple.z = near ? Math.max(0, ripple.z - dt * 2.15) : 0;
    const actor = near ? G.npcs?.get('fenn') : null;
    const pose = actor?.body?.pose;
    if (!actor || !pose || actor.path.moving || pose.action === 'talk' || pose.task !== 'pour_cups') {
      water.visible = false;
      return;
    }
    const phase = fennServingPhase(pose.taskTime ?? 0);
    water.visible = !!(phase > .39 && phase < .65 && actor.body?.point('tool_tip', mouth) &&
      actor.body.point('tool_base', foot) && pouringInto(mouth, foot, cup));
    if (!water.visible) return;
    const dx = cup.x - mouth.x, dz = cup.z - mouth.z, dy = mouth.y - cup.y;
    // Grow a free end and let the tail drop as the wrist rolls back.
    const fallTime = Math.sqrt(2 * dy / 9.81) / 2.8;
    const start = Math.max(0, 1 - (.65 - phase) / fallTime);
    const end = Math.min(1, (phase - .39) / fallTime);
    const life = Math.min(1, (phase - .39) * 57, (.65 - phase) * 51);
    if (end >= 1) ripple.z = Math.min(1, ripple.z + dt * 14);
    for (let i = 0; i < RINGS; i++) {
      const t = start + (end - start) * i / (RINGS - 1), fall = t * (.19 + .81 * t);
      const swell = Math.sin(t * 12 - phase * 77);
      const r = life * (.011 - .006 * fall + .002 * swell);
      for (let j = 0; j < SIDES; j++) {
        const a = j * 2 * Math.PI / SIDES;
        positions.setXYZ(i * SIDES + j, mouth.x + dx * t + r * Math.cos(a), mouth.y - dy * fall,
          mouth.z + dz * t + r * Math.sin(a));
      }
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}
