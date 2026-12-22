import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import { M, S, latheGeo } from './kit.ts';
import type { Batch } from './kit.ts';

export type TimberPoint = [number, number, number];
const frame = new THREE.Matrix4();
const origin = new THREE.Vector3(), along = new THREE.Vector3(), face = new THREE.Vector3(), across = new THREE.Vector3();
const warmWood = { surf: S.WOOD, ground: null };
const iron = { surf: S.METAL, color: 0x433a31, color2: 0x857567, ground: null };
const tau = Math.PI * 2;

function plankIndices(rows: number[], ring: number[]) {
  const triangles: number[] = [];
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    triangles.push(rows[j] * 8 + a, rows[j + 1] * 8 + a, rows[j] * 8 + b,
      rows[j] * 8 + b, rows[j + 1] * 8 + a, rows[j + 1] * 8 + b);
  }
  const end = rows.at(-1)! * 8;
  for (let i = 1; i + 1 < ring.length; i++) triangles.push(ring[0], ring[i], ring[i + 1], end + ring[0], end + ring[i + 1], end + ring[i]);
  return triangles;
}

/** A sawn board with retained side grain, a bevel, and rough endgrain at the crack. */
export function plank(b: Batch, a: TimberPoint, z: TimberPoint, normal: TimberPoint,
  width: number, thickness: number, color: number, seed: number, split = 0) {
  const r = mulberry32(seed);
  origin.set(...a);
  along.set(...z).sub(origin);
  const length = along.length();
  along.multiplyScalar(1 / length);
  face.set(...normal).addScaledVector(along, -face.dot(along)).normalize();
  across.crossVectors(along, face).normalize();
  frame.makeBasis(across, along, face).setPosition(origin);
  const p: number[] = [], uv: number[] = [], colors: number[] = [];
  const rings = [0, .18, .49, .84, 1];
  const surface: number[] = [];
  const colorV = new THREE.Color(color), shade = new THREE.Color();
  const jitter = Array.from({length: 8}, () => r() - .5);
  for (const t of rings) {
    const w = width * (.48 + r() * .047);
    const d = thickness * (.46 + r() * .065);
    const c = Math.min(w, d) * (.27 + .27 * r());
    surface.push(d);
    const offset = (.5 - r()) * width * .10 * Math.sin(Math.PI * t);
    const edge = [[-w+c,-d],[w-c,-d],[w,-d+c],[w,d-c],[w-c,d],[-w+c,d],[-w,d-c],[-w,-d+c]];
    for (let i = 0; i < 8; i++) {
      const [x, z] = edge[i];
      const end = t === 1 ? split * (jitter[i] - .19 + .22 * Math.sin(i * .9)) : 0;
      p.push(x + offset, t * length + end, z + .014 * Math.sin(t * 12 + seed) * Math.sin(Math.PI * t));
      uv.push(x + z, t * length + end);
      shade.copy(colorV).multiplyScalar(.94 + r() * .12 + (t === 1 ? split * .68 : 0));
      colors.push(shade.r, shade.g, shade.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(plankIndices([0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5, 6, 7]));
  g.userData.panelLevels = [
    plankIndices([0, 2, 4], [0, 1, 2, 3, 4, 5, 6, 7]),
    plankIndices([0, 4], [0, 2, 4, 6]),
    plankIndices([0, 4], [0, 2, 4, 6]),
  ];
  g.computeVertexNormals();
  b.add(g, frame, {...warmWood,shadowLevel:0});
  g.dispose();
  if (width < .105 || length < .65) return;
  const chips: number[] = [], chipUV: number[] = [], lines: number[] = [], chipsColor: number[] = [];
  const grain = (t: number) => {
    let j = 1;
    while (j < rings.length - 1 && t > rings[j]) j++;
    const f = (t - rings[j - 1]) / (rings[j] - rings[j - 1]);
    const warp = (u: number) => .014 * Math.sin(u * 12 + seed) * Math.sin(Math.PI * u);
    return (1 - f) * surface[j - 1] + f * surface[j] + .0021 + (1 - f) * warp(rings[j - 1]) + f * warp(rings[j]);
  };
  for (let i = 0; i < 4; i++) {
    const start = .045 + .55 * r(), duration = Math.min(.949 - start, .197 + .38 * r());
    const shift = (r() - .50) * width * .62;
    const shade = new THREE.Color(i % 3 === 0 ? 0x816040 : 0x65472d);
    const at = chips.length / 3;
    for (let j = 0; j <= 5; j++) {
      const t = j / 5, run = start + t * duration, grainZ = grain(run);
      const x = shift + .018 * width * Math.sin(t * 19. + i * 1.72) + .031 * width * Math.sin(t * 4 - i);
      const widthK = (.001 + .0019 * r()) * Math.sin(Math.PI * t) + .0003;
      chips.push(x-widthK,length*run,grainZ,x+widthK,length*run,grainZ);
      chipUV.push(x-widthK,length*run,x+widthK,length*run);
      chipsColor.push(shade.r,shade.g,shade.b,shade.r,shade.g,shade.b);
      if (j !== 5) {
        const a = at + j*2;
        lines.push(a,a+1,a+2,a+1,a+3,a+2);
      }
    }
  }
  const splitGrain = new THREE.BufferGeometry();
  splitGrain.setAttribute('position',new THREE.Float32BufferAttribute(chips,3));
  splitGrain.setAttribute('uv',new THREE.Float32BufferAttribute(chipUV,2));
  splitGrain.setAttribute('color',new THREE.Float32BufferAttribute(chipsColor,3));
  splitGrain.setIndex(lines);
  splitGrain.computeVertexNormals();
  b.add(splitGrain,frame,{...warmWood,close:true});
  splitGrain.dispose();
}


function rim(b: Batch, angle: number, span: number, r0: number, r1: number, half: number,
  ox: number, oy: number, oz: number, color: number, metal: boolean, warp = 0) {
  const vertices: number[] = [], uv: number[] = [], index: number[] = [];
  const profile = [[-half,r0], [-half,r1], [half,r1], [half,r0]];
  const count = Math.max(3, Math.ceil(span * 5));
  for (let k = 0; k <= count; k++) {
    const t = k / count, a = angle + t * span;
    for (let j = 0; j < profile.length; j++) {
      const [x,r] = profile[j];
      vertices.push(x + ox + warp * Math.sin(3 * a), oy + Math.cos(a) * r, oz + Math.sin(a) * r);
      uv.push(x + r, (angle + t * span) * r1);
      if (k === count) continue;
      const a0 = k*4+j, b0 = k*4+(j+1)%4;
      index.push(a0, a0+4, b0, b0, a0+4, b0+4);
    }
  }
  const tip = count*4;
  index.push(0,1,3,1,2,3,tip,tip+3,tip+1,tip+1,tip+3,tip+2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  b.add(g, null, { ...(metal ? iron : warmWood), color });
  g.dispose();
}

/** Six bent felloe arcs carry a separate iron tyre, hub and keyed spokes. */
export function wagonWheel(b: Batch, x: number, y: number, z: number, radius: number, seed: number, damaged = false) {
  const r = mulberry32(seed);
  const gap = damaged ? .72 : 0;
  const phase = damaged ? -.79 : 0;
  const span = (tau - gap) / 6;
  const wood = [0x765739, 0x906e4b, 0x664a32, 0x927544];
  for (let i = 0; i < 6; i++) {
    const t = phase + gap + span * i;
    const ch = (r() - .5) * .018;
    rim(b, t + .008, span - .015, radius - .095 + ch, radius + ch * .53, .066, x,y,z,
      wood[Math.floor(r() * wood.length)], false, damaged ? .025 : .004);
  }
  rim(b, phase + gap - .008, tau - gap, radius - .008, radius + .022, .070, x,y,z, 0x4a4037, true, damaged ? .025 : .004);
  for (let i = 0; i < 10; i++) {
    const t = phase + gap + (tau - gap) * (i + .3) / 10;
    const tip = damaged && i === 2 ? radius * .49 : radius - .064;
    const start: TimberPoint = [x, y + Math.cos(t) * .134, z + Math.sin(t) * .134];
    const end: TimberPoint = [x + (damaged && i === 2 ? .052 : 0), y + Math.cos(t) * tip, z + Math.sin(t) * tip];
    plank(b, start, end, [1,0,0], .054 + .013 * r(), .067, wood[i % 4], seed + i * 379, damaged && i === 2 ? .084 : 0);
  }
  b.cyl(x - .115, y, z, .144, .178, .244, { ...warmWood, color: 0x694b30, color2: 0x946f47, seg: 12, rz: -Math.PI / 2 });
  for (const dx of [-.113,.103]) b.cyl(x + dx, y, z, .145, .145, .018, { ...iron, seg: 12, rz: -Math.PI / 2 });
  b.cyl(x - .147, y, z, .077, .08, .304, { ...iron, seg: 8, rz: -Math.PI / 2 });
}

/** Twelve staves with their lids sunk under the hoop. */
export function waterCask(b: Batch, x: number, y: number, z: number, yaw: number, tilt: number, scale: number, seed: number) {
  const profile: [number, number][] = [[.257,0],[.281,.09],[.318,.24],[.326,.43],[.292,.62],[.257,.728]];
  const backing: [number, number][] = profile.map(([r,h]) => [r - .010, h]);
  const shell = latheGeo(backing, 24), r = mulberry32(seed), n = 13;
  const p: number[] = [], uv: number[] = [], rgb: number[] = [], idx: number[] = [];
  const hues = [0x785331,0x98724e,0x8f6947,0x86613c,0x775431];
  for (let i = 0; i < n; i++) {
    const start = (i + .023 + r() * .041) * tau / n, end = (i + .961 - r() * .031) * tau / n;
    const base = p.length / 3, chip = r() < .21 ? .018 + r() * .025 : 0;
    const tint = new THREE.Color(hues[i % hues.length]).multiplyScalar(.87 + .23 * r());
    for (let j = 0; j < profile.length; j++) {
      const [radius, height] = profile[j];
      for (const angle of [start, (start + end) * .5, end]) {
        const lift = j === profile.length - 1 ? (i % 2 === 0 ? -.5 : .6) * chip : 0;
        const radiusK = radius + .005 * Math.sin(height * 16 + i);
        p.push(Math.cos(angle) * radiusK, height + lift, Math.sin(angle) * radiusK);
        uv.push(angle * radius, height);
        rgb.push(tint.r, tint.g, tint.b);
      }
      if (j + 1 < profile.length) {
        const a = base + j * 3;
        idx.push(a,a+3,a+1,a+1,a+3,a+4, a+1,a+4,a+2,a+2,a+4,a+5);
      }
    }
  }
  const staves = new THREE.BufferGeometry();
  staves.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  staves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  staves.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  staves.setIndex(idx);
  staves.computeVertexNormals();
  b.frame(x, y, z, yaw, () => {
    const m = M(0,0,0,0,tilt,0,scale);
    b.add(shell, m, { ...warmWood, color: 0x493324 });
    b.add(staves, m, warmWood);
    const lid = new THREE.CylinderGeometry(.249,.251,.039,14).translate(0,.701,0);
    b.add(lid, m, { ...warmWood, color: 0x856245 });
    lid.dispose();
    const l = new THREE.Vector3();
    const point = (x:number,y:number,z:number): TimberPoint => l.set(x,y,z).applyMatrix4(m).toArray();
    for (const dx of [-.131,.014,.139]) {
      const reach = Math.sqrt(.239 ** 2 - dx ** 2);
      b.beam(...point(dx,.724,-reach), ...point(dx,.724,reach), .011 * scale,
        { ...warmWood, color: 0x513925 });
    }
    for (const [height, radius] of [[.103,.290],[.634,.289]]) {
      const band = new THREE.CylinderGeometry(radius,radius,.041,16,1,true).translate(0,height,0);
      b.add(band,m,iron);
      band.dispose();
    }
    const [px, py, pz] = point(.052, .761, -.061);
    b.cyl(px, py, pz, .034*scale, .048*scale, .036*scale, { ...warmWood, color: 0x6b4e36, seg: 7, rx: tilt });
  });
  staves.dispose();
  shell.dispose();
}
