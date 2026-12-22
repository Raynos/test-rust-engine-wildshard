// The Sorrow: a ribbon of moving water along the canyon floor. Depth is
// sampled from the baked ground so shallows run clear over the stones and
// the channel goes dark; the surface throws the sunset back at you.
import * as THREE from 'three';
import { RIVER_POOLS, RIVER_Y, riverPath } from './layout.ts';

/** The bed texture stores ground height from BED_ABOVE over the water down to BED_RANGE below that. */
const BED_ABOVE = 1.5;
const BED_RANGE = 8;

/** Half-width of the ribbon at a point (it runs under the banks; the ground hides the rest). */
function halfWidth(x: number, z: number): number {
  let w = 15.5;
  for (const p of RIVER_POOLS) {
    const d = Math.hypot(x - p[0]!, z - p[1]!);
    if (d < p[2]!) w += p[3]! * (1 - THREE.MathUtils.smoothstep(d, p[2]! * 0.35, p[2]!));
  }
  return w;
}

export function buildRiver(heightAt: (x: number, z: number) => number): THREE.Mesh {
  // ground height near the waterline, as a texture the shader can read smoothly
  const BN = 720;
  const bx0 = -110;
  const bsize = 720;
  const bedData = new Uint8Array(BN * BN);
  for (let j = 0; j < BN; j++) {
    for (let i = 0; i < BN; i++) {
      const h = heightAt(bx0 + ((i + 0.5) / BN) * bsize, bx0 + ((j + 0.5) / BN) * bsize);
      bedData[j * BN + i] = Math.round(255 * THREE.MathUtils.clamp((h - (RIVER_Y + BED_ABOVE - BED_RANGE)) / BED_RANGE, 0, 1));
    }
  }
  const bed = new THREE.DataTexture(bedData, BN, BN, THREE.RedFormat, THREE.UnsignedByteType);
  bed.minFilter = bed.magFilter = THREE.LinearFilter;
  bed.unpackAlignment = 1;
  bed.needsUpdate = true;
  const path = riverPath();
  const ACROSS = 12;
  const step = 3;
  const rows = Math.floor(path.length / step) + 1;
  const pos: number[] = [];
  const depth: number[] = [];
  const flow: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const p: [number, number, number] = [0, 0, 0];
  const tg: [number, number, number] = [0, 0, 0];
  for (let r = 0; r < rows; r++) {
    const s = Math.min(path.length, r * step);
    path.at(s, p);
    path.tangent(s, tg);
    const tl = Math.hypot(tg[0], tg[2]) || 1;
    const tx = tg[0] / tl;
    const tz = tg[2] / tl;
    const hw = halfWidth(p[0], p[2]);
    for (let c = 0; c <= ACROSS; c++) {
      const u = (c / ACROSS) * 2 - 1;
      const x = p[0] - tz * u * hw;
      const z = p[2] + tx * u * hw;
      pos.push(x, RIVER_Y, z);
      // the river runs east to west: against the path's parameter
      flow.push(-tx, -tz);
      uv.push(u, s);
      const inZone = x > -108 && x < 608 && z > -108 && z < 608;
      depth.push(inZone ? RIVER_Y - heightAt(x, z) : 2);
    }
  }
  const W = ACROSS + 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < ACROSS; c++) {
      const a = r * W + c;
      const b = a + 1;
      const d = a + W;
      const e = d + 1;
      // skip quads that are wholly dry
      if (depth[a]! < -0.3 && depth[b]! < -0.3 && depth[d]! < -0.3 && depth[e]! < -0.3) continue;
      idx.push(a, d, b, b, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
  g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  // The render base draws the water from nodes (src/base/ports.ts, `river`): it knows this
  // material by the tBed in its source, and reads the bed and its box from these uniforms.
  const mat = new THREE.ShaderMaterial({
    // (uBed: x0, z0, 1/sizeX, 1/sizeZ)
    uniforms: { tBed: { value: bed }, uBed: { value: new THREE.Vector4(bx0, bx0, 1 / bsize, 1 / bsize) } },
    fragmentShader: 'uniform sampler2D tBed;',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.renderOrder = 2;
  mesh.name = 'river';
  return mesh;
}
