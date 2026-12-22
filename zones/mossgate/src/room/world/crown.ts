// Foliage grows in overlapping sprays at the ends of each broadleaf branch.
import * as THREE from 'three';
import type { Geo } from '../art/geo.ts';
import { mulberry32 } from '../core/math.ts';

interface Surface { pos: number[]; idx: number[] }
interface Crown { leaves: THREE.BufferGeometry; lights: THREE.BufferGeometry }
const shapes = new Map<number, Crown>();

function finish(surface: Surface): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.pos, 3));
  geometry.setIndex(surface.idx);
  geometry.computeVertexNormals();
  return geometry;
}

// The branches share one uneven lower bowl. A scalloped rim holds the sprays
// together when viewed from underneath, with wide shoulders exposed to the sky.
function crownShape(variant: number, near: boolean): Crown {
  const key = variant * 2 + Number(near);
  const cached = shapes.get(key);
  if (cached) return cached;

  const rand = mulberry32(4019 + variant * 53);
  const leaves: Surface = { pos: [0, -0.37, 0], idx: [] };
  const lights: Surface = { pos: [], idx: [] };
  const lobes = 5 + variant % 3;
  const samples = near ? 4 : 2;
  const sides = lobes * samples;
  const phase = rand() * Math.PI * 2;
  const margin = Array.from({ length: lobes }, () => 0.65 + rand() * 0.32);
  const folds = Array.from({ length: lobes }, () => 0.08 + rand() * 0.13);
  const rings = near
    ? [[0.62, -0.30], [1, -0.045], [0.86, 0.34], [0.44, 0.60]]
    : [[1, -0.08], [0.66, 0.43]];

  for (const [width, height] of rings) {
    for (let i = 0; i < sides; i++) {
      const lobe = Math.floor(i / samples), fraction = (i % samples) / samples;
      const angle = phase + i * 2 * Math.PI / sides + (1 - width) * 0.11;
      const bow = Math.sin(fraction * Math.PI), end = margin[(lobe + 1) % lobes];
      const scallop = bow * (0.26 + 0.045 * Math.sin(fraction * Math.PI * 2 + lobe));
      const radius = width * (margin[lobe] + fraction * (end - margin[lobe]) + scallop);
      const y = height + 0.12 * Math.sin(2 * angle + phase) + 0.05 * Math.cos(3 * angle)
        - folds[lobe] * bow * width;
      leaves.pos.push(Math.cos(angle) * radius - height * 0.13, y, Math.sin(angle) * radius + height * 0.07);
    }
  }
  const top = leaves.pos.length / 3;
  leaves.pos.push(-0.16, 0.72, 0.10);
  for (let i = 0; i < sides; i++) {
    const edge = 1 + i, next = 1 + (i + 1) % sides;
    leaves.idx.push(0, edge, next);
    for (let band = 0; band < rings.length - 1; band++) {
      const a = edge + band * sides, b = next + band * sides;
      leaves.idx.push(a, a + sides, b, b, a + sides, b + sides);
    }
    const last = (rings.length - 1) * sides;
    leaves.idx.push(edge + last, top, next + last);
  }

  // A short spray follows each rain channel down the cheek. Each blade
  // starts on the shell and curves back toward it beyond the raised midrib.
  if (near) for (let lobe = 0; lobe < lobes; lobe++) {
    const angle = phase + (lobe + 0.48) * 2 * Math.PI / lobes;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const rim = (margin[lobe] + margin[(lobe + 1) % lobes]) * 0.5 + 0.26 - 0.045 * Math.sin(lobe);
    const bias = 0.12 * Math.sin(2 * angle + phase) + 0.05 * Math.cos(3 * angle);
    const atEdge = (lobe + variant) % 3 !== 1;
    const root = atEdge ? 0.84 : 0.58 + 0.04 * Math.cos(lobe);
    for (const side of [-1, 0, 1]) {
      const begin = lights.pos.length / 3;
      for (const [along, cross, fold] of [
        [0, 0, 0], [0.30, -0.075, 0.016], [0.70, -0.083, 0.014], [1, -0.015, 0],
        [0.79, 0.065, 0.015], [0.40, 0.082, 0.018], [0.51, 0, 0.065],
      ]) {
        const t = root + along * (atEdge ? 0.23 : 0.24) * (1.10 - 0.17 * Math.abs(side));
        const across = side * (0.032 + along * 0.092) + cross * 0.67;
        const height = t < 0.86
          ? 0.60 - (t - 0.44) * (0.26 / 0.42)
          : 0.34 - (Math.min(t, 1.0) - 0.86) * (0.385 / 0.14) - Math.max(0, t - 1.0) * 0.48;
        const y = height + bias - folds[lobe] * t + fold * 0.81 + 0.026;
        lights.pos.push(dx * rim * t - dz * across - height * 0.13, y, dz * rim * t + dx * across + height * 0.07);
      }
      for (let k = 0; k < 6; k++) lights.idx.push(begin + k, begin + 6, begin + (k + 1) % 6);
    }
  }
  const crown = { leaves: finish(leaves), lights: finish(lights) };
  shapes.set(key, crown);
  return crown;
}

const shade = new THREE.Color(), tint = new THREE.Color();
function mix(a: number, b: number, amount: number): number {
  return shade.setHex(a).lerp(tint.setHex(b), amount).getHex();
}

export function leafShelf(g: Geo, x: number, y: number, z: number, radius: number, squash: number, yaw: number, seed: number, bottom: number, top: number, near: boolean, sway: [number, number] = [0.18, 0.62]): void {
  const variant = Math.abs(seed | 0) % 8, crown = crownShape(variant, near);
  g.push().move(x, y, z).rot(0, yaw, 0).scale(radius, radius * squash * (0.82 + variant * 0.031), radius * (0.76 + variant * 0.032));
  g.add(crown.leaves, {
    color: mix(bottom, 0x446347, 0.32), colorTop: mix(top, 0x789849, 0.15 + variant * 0.025),
    speckle: near ? 0.055 : 0.025, seed: variant, sway,
  });
  if (near) g.add(crown.lights, { color: mix(bottom, 0x587446, 0.34), colorTop: mix(top, 0xb0c45a, 0.24), sway });
  g.pop();
}

/** A folded blade with separate normals on its upper and lower surfaces. */
export function foldedLeaf(detail: boolean): THREE.BufferGeometry {
  const blade = new THREE.BufferGeometry();
  const edges = [
    [0, 0, 0], [0.26, 0.03, -0.20], [0.62, 0.01, -0.27], [0.85, -0.06, -0.18],
    [1, -0.12, 0.02], [0.75, -0.06, 0.22], [0.33, -0.02, 0.26],
  ];
  // Separate upper and lower rim vertices so their opposing normals do not
  // average into a horizontal normal on the sunlit side of a thin leaf.
  const underside = edges.length + 1;
  const vertices = [...edges.flat(), 0.51, 0.16, 0];
  if (detail) vertices.push(...edges.flat(), 0.51, -0.07, 0);
  blade.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  const faces: number[] = [];
  for (let i = 0; i < edges.length; i++) {
    const next = (i + 1) % edges.length;
    faces.push(i, edges.length, next);
    if (detail) faces.push(i + underside, next + underside, edges.length + underside);
  }
  blade.setIndex(faces);
  blade.computeVertexNormals();
  return blade;
}
