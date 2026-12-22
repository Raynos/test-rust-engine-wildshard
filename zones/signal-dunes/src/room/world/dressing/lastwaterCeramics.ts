import * as THREE from 'three';
import { latheGeo, M, S, tubeGeo } from './kit.ts';
import type { Area, Batch } from './kit.ts';

// Wheel-thrown profiles run from the foot, round the shoulder and lip, and back into the mouth.
export const JARS: [number, number][][] = [
  [[0, 0], [.146, 0], [.16, .035], [.265, .13], [.313, .285], [.31, .44], [.272, .555],
    [.228, .617], [.168, .667], [.136, .73], [.141, .796], [.171, .829], [.177, .864], [.154, .885],
    [.129, .865], [.109, .78], [.102, .685], [.057, .36], [0, .29]],
  [[0, 0], [.115, 0], [.119, .03], [.169, .08], [.206, .21], [.207, .366], [.184, .485],
    [.144, .588], [.106, .66], [.086, .742], [.088, .817], [.11, .852], [.102, .881],
    [.079, .88], [.064, .84], [.065, .736], [.04, .59], [0, .53]],
  [[0, 0], [.171, 0], [.182, .047], [.233, .072], [.281, .127], [.311, .216], [.323, .261],
    [.314, .292], [.279, .293], [.271, .269], [.241, .197], [.196, .138], [.117, .105], [0, .101]],
  [[0, 0], [.228, 0], [.24, .03], [.311, .09], [.361, .217], [.375, .427], [.363, .592],
    [.324, .742], [.245, .845], [.185, .864], [.181, .907], [.218, .942], [.222, .981], [.193, .996],
    [.165, .98], [.162, .898], [.201, .824], [.236, .701], [.102, .418], [0, .38]],
];

type KilnFinish = 'bare' | 'painted' | 'glazed';
type Ware = {
  kind: number;
  scale: number;
  base: number;
  yaw: number;
  tilt?: number;
  finish?: KilnFinish;
  detail?: boolean;
  footing?: Area;
  /** Height at the centre of the wheel foot, already fitted to a support. */
  seat?: number;
  water?: boolean;
};

const FINISH_U: Record<KilnFinish, number> = { bare: 0, painted: 2, glazed: 4 };

export function wheelRadius(angle: number, height: number, yaw: number) {
  return 1 + .0125 * Math.cos(9 * angle + yaw) + .0131 * Math.cos(angle * 6 + height * 9);
}

export function earthenware(b: Batch, x: number, y: number, z: number, ware: Ware) {
  const { kind, scale, base, yaw, tilt = 0, finish = 'bare', detail = true, footing, water } = ware;
  const full = JARS[kind % JARS.length];
  const rim = full.reduce((height, p) => Math.max(height, p[1]), 0);
  const profile = detail ? full : full.filter((_, i) => i % 2 === 0 || i === full.length - 1);
  const lip = profile.reduce((j, p, i) => p[1] > profile[j][1] ? i : j, 0);
  const slices = detail ? (scale > .68 ? 18 : 13) : 8;
  const g = latheGeo(profile, slices);
  const position = g.getAttribute('position'), uv = g.getAttribute('uv');
  const color = new THREE.Color(), clay = new THREE.Color(base);
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const vx = position.getX(i), vy = position.getY(i), vz = position.getZ(i);
    const angle = 2 * Math.PI * uv.getX(i), h = vy / rim;
    const mineral = .96 + .077 * Math.cos(angle * 2 + h * 7 + yaw) + .071 * Math.sin(angle * 11 + h * 23);
    color.copy(clay).multiplyScalar(mineral);
    if (detail && h > .095) {
      const wheel = wheelRadius(angle, vy, yaw);
      const chipped = h > .96 ? -.014 * Math.max(0, Math.cos(angle * 9 + yaw) - .56) : 0;
      position.setXYZ(i, vx * wheel, vy + chipped, vz * wheel);
    }
    uv.setXY(i, FINISH_U[finish] + uv.getX(i), i % profile.length > lip ? 2 - h : h);
    colors.push(color.r, color.g, color.b);
  }
  if (detail) {
    g.computeVertexNormals();
    g.computeBoundingBox();
    // A lathe repeats its first ring at the seam. Average the normals so
    // small distortions from the wheel carry around that seam too.
    const normals = g.getAttribute('normal');
    const normal = new THREE.Vector3();
    const end = normals.count - profile.length;
    for (let i = 0; i < profile.length; i++) {
      const j = end + i;
      normal.set(normals.getX(i) + normals.getX(j), normals.getY(i) + normals.getY(j), normals.getZ(i) + normals.getZ(j)).normalize();
      normals.setXYZ(i, normal.x, normal.y, normal.z);
      normals.setXYZ(j, normal.x, normal.y, normal.z);
    }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const foot = full.reduce((low, [radius, height]) =>
    Math.min(low, height * Math.cos(tilt) - radius * Math.abs(Math.sin(tilt))), 0);
  let seat = ware.seat ?? y - .016 - foot * scale;
  if (footing && tilt && ware.seat === undefined) {
    const axis = new THREE.Euler(tilt, yaw, 0, 'YXZ');
    const sample = new THREE.Vector3();
    for (const [radius, height] of profile) for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      sample.set(radius * Math.sin(a), height, radius * Math.cos(a)).applyEuler(axis).multiplyScalar(scale);
      seat = Math.max(seat, footing.h(x + sample.x, z + sample.z) - sample.y - .026);
    }
  }
  b.add(g, M(x, seat, z, yaw, tilt, 0, scale), {
    surf: S.CERAMIC, ground: footing ? y : null, ao: .13, tint: .12,
  });
  if (water && kind === 2 && !tilt) {
    // Use the *actual* cut through the inner wall. Even the simplified
    // bowl has its own cut, so there is no hole around the waterline.
    const line = .168;
    const k = profile.findIndex((p, i) => i > lip && p[1] < line);
    const level = (line - profile[k-1][1]) / (profile[k][1] - profile[k-1][1]);
    const vertices = [0, line, 0], coordinates = [1024, 0], indices: number[] = [];
    const frameYaw = b.xf ? Math.atan2(b.xf.elements[8], b.xf.elements[10]) : 0;
    for (let i = 0; i < slices; i++) {
      const j = i * profile.length + k;
      const x = THREE.MathUtils.lerp(position.getX(j - 1), position.getX(j), level);
      const z = THREE.MathUtils.lerp(position.getZ(j - 1), position.getZ(j), level);
      vertices.push(x * 1.009, line, z * 1.009);
      const angle = frameYaw + yaw + 2 * Math.PI * i / slices;
      coordinates.push(1024 + Math.sin(angle), Math.cos(angle));
      indices.push(0, i + 1, (i + 1) % slices + 1);
    }
    const pool = new THREE.BufferGeometry();
    pool.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    pool.setAttribute('uv', new THREE.Float32BufferAttribute(coordinates, 2));
    pool.setIndex(indices);
    pool.computeVertexNormals();
    b.add(pool, M(x, seat, z, yaw, 0, 0, scale), { surf: S.GLASS, color: 0x497874, ground: null });
    pool.dispose();
  }
  g.dispose();
  if (kind === 1 && detail) {
    const handle = [[.105, .802, 0], [.211, .778, 0], [.24, .664, 0], [.194, .511, 0]]
      .map(([px, py, pz]) => new THREE.Vector3(px, py, pz));
    const loop = tubeGeo(handle, .022, 6, { caps: true });
    const uv = loop.getAttribute('uv'), p = loop.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * .98, p.getY(i) / rim);
    b.add(loop, M(x, seat, z, yaw, tilt, 0, scale), { surf: S.CERAMIC, color: base, ground: null });
    loop.dispose();
  }
}
