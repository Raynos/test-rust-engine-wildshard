// Split fieldstones, with two faces of the same fracture rising from the turf.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';

type Foot = { x: number; z: number };
type RockVertex = readonly [x: number, y: number, z: number];

function splitFootprint(polygon: Foot[], cut: number, side: number): Foot[] {
  const result: Foot[] = [];
  const distance = (p: Foot) => p.x + p.z * 0.30 - cut;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const da = distance(a), db = distance(b);
    if (da * side >= 0) result.push(a);
    if (da * db < 0) {
      const t = da / (da - db);
      result.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  return result;
}

export function fieldBoulder(seed: number, distant = false): THREE.BufferGeometry {
  const random = mulberry32(seed);
  const positions: number[] = [], colors: number[] = [];
  const pigment = new THREE.Color();
  function facet(a: RockVertex, b: RockVertex, c: RockVertex, hue: number, value = 1): void {
    positions.push(...a, ...b, ...c);
    pigment.setHex(hue, THREE.SRGBColorSpace).multiplyScalar(value);
    for (let i = 0; i < 3; i++) colors.push(pigment.r, pigment.g, pigment.b);
  }

  const outline: Foot[] = [];
  const points = 10, turn = random() * Math.PI;
  for (let i = 0; i < points; i++) {
    const a = turn + (i + (random() - 0.5) * 0.41) * Math.PI * 2 / points;
    const r = 0.84 + 0.22 * random();
    outline.push({ x: Math.cos(a) * r * 1.08, z: Math.sin(a) * r * 0.93 });
  }
  const cut = -0.05 + random() * 0.18;
  const dip = (seed % 2 ? -1 : 1) * (0.18 + random() * 0.17);
  for (const side of [-1, 1]) {
    const polygon = splitFootprint(outline, cut, side);
    const cx = polygon.reduce((v, p) => v + p.x, 0) / polygon.length;
    const cz = polygon.reduce((v, p) => v + p.z, 0) / polygon.length;
    const height = side < 0 ? 0.74 + random() * 0.15 : 0.43 + random() * 0.13;
    const rockColor = side < 0 ? 0x867e78 : 0x797779;
    const root: RockVertex[] = [], shoulder: RockVertex[] = [], crown: RockVertex[] = [];
    const seamFoot: RockVertex[] = [], groove: RockVertex[] = [], lip: RockVertex[] = [];
    const fractures: number[] = [];
    for (const p of polygon) {
      const apex = height + p.x * dip + p.z * 0.12 + (random() - 0.5) * 0.10;
      const point = (scale: number, y: number): RockVertex =>
        [cx + (p.x - cx) * scale + side * 0.049, y, cz + (p.z - cz) * scale];
      // The lip overhangs the darker split face. Chips have different depth
      // around the shoulder, while both halves share their tilted bedding.
      root.push(point(0.86, -0.69));
      const strength = Math.max(0.04, 0.46 + 0.56 * Math.sin(Math.atan2(p.z, p.x) * 2 + seed));
      const bed = Math.max(0.07, Math.min(apex - 0.26, 0.29 + p.z * 0.20 - p.x * 0.12));
      seamFoot.push(point(1.035, bed));
      groove.push(point(1.035 - strength * 0.115, bed + 0.024));
      lip.push(point(1.03 + strength * 0.026, bed + 0.033 + strength * 0.062));
      fractures.push(strength);
      shoulder.push(point(0.95 + random() * 0.07, apex - 0.10 - random() * 0.07));
      crown.push(point(0.57 + random() * 0.23, apex));
    }
    const peak: RockVertex = [cx - 0.12 + side * 0.05, height + 0.12, cz - 0.03];
    const bottom: RockVertex = [cx, -0.48, cz];
    for (let i = 0; i < polygon.length; i++) {
      const j = (i + 1) % polygon.length;
      const cutFace = Math.abs(polygon[i].x + polygon[i].z * 0.3 - cut) < 0.001
        && Math.abs(polygon[j].x + polygon[j].z * 0.3 - cut) < 0.001;
      const tone = 0.89 + random() * 0.17;
      const cheek = cutFace ? 0x655e70 : rockColor;
      const ash = 0xa59686;
      if (distant) {
        facet(root[i], lip[i], lip[j], cheek, tone * 0.85);
        facet(root[i], lip[j], root[j], cheek, tone * 0.85);
      } else {
        facet(root[i], seamFoot[i], seamFoot[j], cheek, tone * 0.85);
        facet(root[i], seamFoot[j], root[j], cheek, tone * 0.85);
        const open = (fractures[i] + fractures[j]) * 0.5;
        const floor = open > 0.32 ? 0x554e5e : cheek;
        facet(seamFoot[i], groove[i], groove[j], floor);
        facet(seamFoot[i], groove[j], seamFoot[j], floor);
        facet(groove[i], lip[i], lip[j], cheek, 1.0 - 0.62 * open);
        facet(groove[i], lip[j], groove[j], cheek, 1.0 - 0.62 * open);
      }
      facet(lip[i], shoulder[i], shoulder[j], cheek, tone);
      facet(lip[i], shoulder[j], lip[j], cheek, tone * 0.97);
      facet(shoulder[i], crown[i], crown[j], ash, tone);
      facet(shoulder[i], crown[j], shoulder[j], rockColor, tone * 1.06);
      const weathered = Math.sin(i * 1.7 + seed) > 0.35 ? 0xaaa383 : 0xb6ac97;
      facet(peak, crown[j], crown[i], weathered, tone);
      facet(bottom, root[i], root[j], cheek);

      // Two short mineral stringers die out within a single fracture face;
      // the cut and the chipped silhouette remain in the far mesh.
      if (distant || (i + seed) % 3 !== 0) continue;
      const surfacePoint = (u: number, h: number): RockVertex => {
        const a = lip[i], b = lip[j], c = shoulder[i], d = shoulder[j];
        const axis = (k: number) => (1 - h) * (a[k] + u * (b[k] - a[k])) + h * (c[k] + u * (d[k] - c[k]));
        const x = axis(0), z = axis(2);
        return [x + (x - cx) * 0.012, axis(1), z + (z - cz) * 0.012];
      };
      const p = surfacePoint(0.08, 0.64), q = surfacePoint(0.40, 0.52);
      const q2 = surfacePoint(0.40, 0.56), tip = surfacePoint(0.84, 0.47);
      facet(p, q2, q, 0xc4b59b);
      facet(q, q2, tip, 0xaf9e8b);
    }
  }
  // Fallen spalls lean into the parent foot. Their low slopes meet the turf
  // around the circumference, including on the downhill face of the hill.
  for (let k = 0; k < 3; k++) {
    const angle = turn + k * 2.094 + 0.24;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const breadth = 0.23 + 0.11 * random();
    const heel = (out: number, across: number, y: number): RockVertex =>
      [dx * out - dz * across, y, dz * out + dx * across];
    const left = heel(0.82, -breadth, -0.53), right = heel(0.81, breadth, -0.53);
    const toe = heel(1.23, breadth * 0.30, -0.50);
    const ridge = heel(0.82, -breadth * 0.23, 0.40 + 0.08 * random());
    const nick = heel(1.17, breadth * 0.12, 0.12);
    const flank = heel(0.95, breadth, 0.27);
    facet(left, ridge, nick, 0x918c83);
    facet(left, nick, toe, 0x756f76);
    facet(toe, nick, flank, 0x8b8381);
    facet(toe, flank, right, 0x746f72);
    facet(nick, ridge, flank, 0xb1a894);
    facet(right, flank, ridge, 0x827975);
    facet(right, ridge, left, 0x736b71);
  }
  const stone = new THREE.BufferGeometry();
  stone.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  stone.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  stone.computeVertexNormals();
  return stone;
}
