// Permanent orchard-grass crowns stand between the fine grass and the distant
// ground. Each plant has a single rooted crown, folded leaves and a few culms.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';

export function orchardGrass(distant: boolean): THREE.BufferGeometry {
  const random = mulberry32(47316);
  const positions: number[] = [], colors: number[] = [], sway: number[] = [], indices: number[] = [];
  const color = new THREE.Color();
  const point = (x: number, y: number, z: number, pigment: number) => {
    const index = positions.length / 3;
    positions.push(x, y, z);
    color.setHex(pigment);
    colors.push(color.r, color.g, color.b);
    sway.push(Math.max(0, y) ** 1.6);
    return index;
  };
  for (let blade = 0; blade < 15; blade++) {
    const azimuth = blade * 2.4 + random() * 0.75;
    const dx = Math.cos(azimuth), dz = Math.sin(azimuth);
    const reach = 0.18 + random() * 0.42;
    const height = 0.35 + random() * 0.52;
    const width = (0.035 + random() * 0.043) * (distant ? 1.85 : 1);
    if (distant && blade % 3 !== 0) continue;
    const root = point(dx * 0.065, -0.025, dz * 0.065, 0x354c33);
    const shoulder = reach * 0.48;
    const left = point(dx * shoulder - dz * width, height * 0.56, dz * shoulder + dx * width, 0x779048);
    const right = point(dx * shoulder + dz * width, height * 0.54, dz * shoulder - dx * width, 0x4d733e);
    const tip = point(dx * reach, height * (1 - 0.32 * reach), dz * reach, blade % 4 ? 0x9fab54 : 0xc6bd75);
    if (distant) {
      indices.push(root, right, left, left, right, tip);
    } else {
      const ridge = point(dx * (shoulder + width * 0.62), height * 0.59, dz * (shoulder + width * 0.62), 0x91a14e);
      indices.push(root, right, ridge, root, ridge, left, right, tip, ridge, ridge, tip, left);
    }
  }
  for (let culm = 0; culm < (distant ? 2 : 3); culm++) {
    const angle = culm * 2.16 + 0.58;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const height = 0.91 + culm * 0.09, lean = 0.15 + culm * 0.07;
    const half = distant ? 0.018 : 0.013;
    const left = point(-dz * half, -0.025, dx * half, 0x4a6839);
    const right = point(dz * half, -0.025, -dx * half, 0x4a6839);
    let base = point(lean * dx, height, lean * dz, 0xa79d5a);
    const side = point(lean * dx - dz * half, height, lean * dz + dx * half, 0xabaa63);
    indices.push(left, right, side, right, base, side);
    // Each spikelet emerges from the previous one. At distance the two
    // remaining heads retain their combined width and their common stalk.
    for (let lobe = 0; lobe < (distant ? 2 : 3); lobe++) {
      const offset = (lobe % 2 ? -1 : 1) * 0.031;
      const y = height + 0.060 * lobe;
      const reach = lean + 0.024 * lobe;
      const x = dx * reach - dz * offset, z = dz * reach + dx * offset;
      const width = distant ? 0.044 : 0.035;
      const a = point(x - dz * width, y + 0.024, z + dx * width, 0xb4aa64);
      const b = point(x + dz * width, y + 0.032, z - dx * width, 0xddca83);
      const top = point(dx * (reach + 0.024), y + 0.069, dz * (reach + 0.024), 0xdac679);
      indices.push(base, a, b, a, top, b);
      base = top;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // A bent leaf receives diffuse sky on both sides. A narrow upright blade
  // still turns toward the key, but its reverse is translucent green.
  const normals = geo.getAttribute('normal');
  const normal = new THREE.Vector3();
  for (let i = 0; i < normals.count; i++) {
    normal.fromBufferAttribute(normals, i);
    normal.y = 0.88 + 0.32 * Math.abs(normal.y);
    normal.normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return geo;
}
