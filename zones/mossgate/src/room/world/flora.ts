// Trees, boulders, bushes, reeds: modelled here and scattered over the zones.
import { COURSES_AT } from '../game/data/population.ts';
import { STAMPEDE_CLEARINGS } from './stampede.ts';
import * as THREE from 'three';
import { Geo } from '../art/geo.ts';
import { fbm, mulberry32, segDist } from '../core/math.ts';
import type { Rng } from '../core/math.ts';
import { InstanceField } from '../render/instances.ts';
import type { KindDef } from '../render/instances.ts';
import { toon } from '../render/toon.ts';
import { waterAt } from '../render/water.ts';
import { DRESSING_CLEARINGS } from './dressing-clearings.ts';
import { shrineCoppice } from './shrine-coppice.ts';
import { hazelStool } from './hazel.ts';
import { foldedLeaf, leafShelf } from './crown.ts';
import { orchardGrass } from './meadow-grass.ts';
import { LOOK } from '../render/look.ts';
import { willowBoughs } from './willow.ts';
import { birchBough, oakCrown, oakLeafPigment } from './oak-crown.ts';
import { fieldBoulder } from './field-boulder.ts';
import { villagePollard } from './village-pollard.ts';
import { distantFieldFlowers, fieldFlowers, fieldStone } from './field-flowers.ts';
import type { Heights } from './heights.ts';
import { BOG_WATER_Y, P, roadDist, streamDist, zoneAt } from './layout.ts';
import type { V2 } from './layout.ts';

/** Places kept clear of scattered scenery: [x, z, radius]. */
export const CLEARINGS: [number, number, number][] = [
  [0, 0, 42],
  [P.archery[0], P.archery[1] + 10, 30], [P.millpond[0], P.millpond[1], 35], [P.boar_paddock[0], P.boar_paddock[1], 36],
  [P.thornring[0], P.thornring[1], 38], [P.nine_wicks[0], P.nine_wicks[1], 17], [P.barrow[0], P.barrow[1], 30],
  [P.great_oak[0], P.great_oak[1], 21], [P.tumbledown[0], P.tumbledown[1], 24], [P.quarry_floor[0], P.quarry_floor[1], 62],
  [P.sinkhole[0], P.sinkhole[1], 15], [P.high_beacon[0], P.high_beacon[1], 11], [P.drift_start[0], P.drift_start[1], 9],
  [P.tarn[0], P.tarn[1], 27], [P.hobs_crag[0], P.hobs_crag[1], 14], [P.quarry_top[0], P.quarry_top[1], 10],
  [P.sedge_tor[0], P.sedge_tor[1], 10], [P.barrow_hill[0], P.barrow_hill[1], 11], [P.toadstool_dell[0], P.toadstool_dell[1], 16],
  [P.gate_north[0], P.gate_north[1], 15], [P.gate_south[0], P.gate_south[1], 15], [P.gate_east[0], P.gate_east[1], 15], [P.gate_west[0], P.gate_west[1], 15],
  [P.stile[0], P.stile[1], 8], [P.ford[0], P.ford[1], 10], [P.causeway[0], P.causeway[1], 8], [P.thicket_edge[0], P.thicket_edge[1], 9],
  // the barrow door's trench
  [-186, 178, 9],
  ...DRESSING_CLEARINGS, ...STAMPEDE_CLEARINGS,
];

export function inClearing(x: number, z: number, pad = 0): boolean {
  for (const [cx, cz, r] of CLEARINGS) if ((x - cx) * (x - cx) + (z - cz) * (z - cz) < (r + pad) * (r + pad)) return true;
  return false;
}

export interface TrunkCollider { x: number; y: number; z: number; r: number; h: number; }

// ------------------------------------------------------------------ tree models
type TreeKind = 'oak' | 'birch' | 'pine' | 'willow' | 'hawthorn' | 'apple';

/** One colour a share of the way to another. */
function tone(a: number, b: number, k: number): number {
  const ch = (s: number): number => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** A crown grows in overlapping branches, with separate shadows under the outer sprays. */
function canopy(g: Geo, r: Rng, blobs: [number, number, number, number][], bottom: number, top: number, detail: number, squash = 0.82): void {
  const deep = tone(bottom, 0x1b4653, 0.32);
  const sun = tone(top, 0xf3df69, 0.28);
  for (const [index, [x, y, z, rad]] of blobs.entries()) {
    const seed = Math.floor(r() * 8000), yaw = r() * Math.PI * 2;
    leafShelf(g, x, y, z, rad * 1.10, squash, yaw, seed, deep, top, detail > 0);
    const branches = detail ? 3 : index === 0 ? 1 : 0;
    for (let i = 0; i < branches; i++) {
      const a = yaw + i * 2.22, h = i === 0 ? 0.48 : 0.1;
      const out = rad * (i === 0 ? 0.26 : 0.69);
      leafShelf(g, x + Math.cos(a) * out, y + rad * squash * h, z + Math.sin(a) * out,
        rad * (i === 0 ? 0.65 : 0.51), squash * 0.84, a + 0.7, seed + 3 + i, bottom, sun, false);
    }
  }
}

type RootBed = (vertex: THREE.Vector3) => void;

function buildTree(kind: TreeKind, lod: 0 | 1, seed: number, sheltered = false, bed?: RootBed): THREE.BufferGeometry {
  const g = new Geo();
  const r = mulberry32(seed);
  let rootVertices = 0;
  const det = lod === 0 ? 1 : 0;
  const seg = lod === 0 ? 7 : 5;
  if (kind === 'oak') {
    const bark = 0x5c4630, barkTop = 0x7d6447;
    g.sweep([[0,-0.12,0,0.81],[0.08,1.12,0.13,0.55],[-0.12,2.48,0.08,0.45],
      [0.22,3.64,-0.05,0.37],[0.46,5.61,-0.46,0.19]],
      seg, {color:bark,colorTop:barkTop,speckle:0.06});
    if (bed) {
      // Broad flutes leave the bole at different heights and narrow into the soil.
      const roots = lod === 0 ? 6 : 4;
      for (let i = 0; i < roots; i++) {
        const angle = i * Math.PI * 2 / roots + r() * .46;
        const dx = Math.cos(angle), dz = Math.sin(angle), bend = .09 * Math.sin(2*angle);
        const reach = .98 + .38 * r();
        g.sweep([[dx*.24,.94+r()*.25,dz*.24,.31],
          [dx*.46,.58,dz*.46,.30], [dx*.70-dz*bend,.27,dz*.70+dx*bend,.21],
          [dx*reach-dz*bend,.015,dz*reach+dx*bend,.115],
          [dx*(reach+.25),-.19,dz*(reach+.25),.04]], lod === 0 ? 6 : 4,
          {color:0x4e3e2d,colorTop:0x79654b,speckle:.045}, .84);
      }
      rootVertices = g.vertexCount;
    } else if (lod === 0) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI*2 + r();
        g.limb(Math.cos(a)*0.35, 0.5, Math.sin(a)*0.35, Math.cos(a)*1.15, -0.2, Math.sin(a)*1.15,
          0.3, 0.12, 5, {color:bark});
      }
    }
    oakCrown(g, seed, lod === 0, sheltered);
  } else if (kind === 'birch') {
    g.cyl(0.11, 0.2, 5.2, seg, [0, 0, 0, 0.03, 0, 0.04], { color: 0xdedacb, colorTop: 0xf3f0e6 });
    if (lod === 0) for (let i = 0; i < 6; i++) g.box(0.26, 0.07, 0.26, [0.01 * i, 0.6 + i * 0.75 + r() * 0.3, 0.02 * i, 0, r() * 3, 0], { color: 0x3b382f });
    birchBough(g,seed,lod===0);
  } else if (kind === 'pine') {
    g.cyl(0.14, 0.34, 2.2, seg, [0, 0, 0], { color: 0x4f3b2a, colorTop: 0x6b513a });
    const tiers = lod === 0 ? 5 : 3;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const rad = 2.3 - t * 1.6, y = 1.5 + t * 5.2;
      // Spruce boughs droop in the middle and curl upward at the outer tips.
      // The radial notches break the silhouette on both LODs.
      const steps = lod === 0 ? 14 : 10, phase = r()*Math.PI*2, high = 2.6 - t*0.7;
      const points: number[] = [0, 0.05, 0], faces: number[] = [];
      for (const [width, lift] of [[1,0.1],[0.58,0.36]]) {
        for (let j = 0; j < steps; j++) {
          const a = phase + j*Math.PI*2/steps, branch = j % 2 === 0;
          const d = rad * width * (branch ? 1 : 0.68) * (1 + 0.20 * Math.cos(a - phase * 0.5));
          points.push(Math.cos(a)*d, high*lift + (branch ? -0.19 : 0.16) + Math.sin(a * 2 + phase) * rad * 0.09, Math.sin(a)*d);
        }
      }
      const top = points.length/3;
      points.push(t * 0.26, high, -t * 0.18);
      for (let j = 0; j < steps; j++) {
        const k=(j+1)%steps, q=1+steps;
        faces.push(0,1+j,1+k, 1+j,q+j,1+k, 1+k,q+j,q+k, q+j,top,q+k);
      }
      const boughs = new THREE.BufferGeometry();
      boughs.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
      boughs.setIndex(faces); boughs.computeVertexNormals();
      g.push().move(0,y,0);
      g.add(boughs, {color:0x225344,colorTop:0x73a76b,sway:[0.1+t*0.2,0.3+t*0.4]});
      g.pop();
    }
  } else if (kind === 'willow') {
    // Carry the limbs into the leafy head at both distances. The shortened
    // trunk used to stop below the canopy, especially clear across the marsh.
    g.sweep([[0,-0.18,0,0.65],[-0.10,0.75,0.06,0.49],[-0.24,2.15,0.08,0.36],
      [0.15,3.15,0.19,0.27],[0.58,4.42,0.14,0.12]],seg,{color:0x4a4232,colorTop:0x846d4b});
    g.limb(-0.17,2.08,0.07,-1.13,3.97,-0.28,0.25,0.10,5,{color:0x65543c});
    g.limb(0.10,2.94,0.17,1.64,4.06,0.40,0.23,0.09,5,{color:0x796043});
    canopy(g, r, lod === 0 ? [[0.3, 4.4, 0, 2.4], [1.6, 3.9, 0.5, 1.7], [-1.3, 4.0, -0.4, 1.8]] : [[0.3, 4.3, 0, 2.6]], 0x4f8236, 0xb4cf62, det, 0.7);
    willowBoughs(g, seed, lod === 0);
  } else if (kind === 'hawthorn') {
    // bent by a hundred years of west wind
    g.limb(0, 0, 0, 0.5, 1.6, 0.1, 0.3, 0.2, seg, { color: 0x4b3b2c });
    g.limb(0.5, 1.6, 0.1, 1.5, 2.7, 0.3, 0.2, 0.13, seg, { color: 0x5f4b37 });
    canopy(g, r, lod === 0 ? [[1.9, 3.1, 0.3, 1.5], [3.0, 3.0, 0.6, 1.2], [0.9, 3.0, -0.2, 1.1], [2.4, 3.7, 0.2, 1.0]] : [[2.0, 3.1, 0.3, 1.8]], 0x356f30, 0x9cc457, det, 0.62);
    if (lod === 0) canopy(g, r, [[2.2, 3.75, 0.5, 0.7], [3.1, 3.4, 0.2, 0.55], [1.2, 3.5, 0.0, 0.5]], 0xf6d8e2, 0xffffff, 1, 0.5);
  } else {
    // apple, in blossom
    g.cyl(0.2, 0.32, 1.9, seg, [0, 0, 0, 0, 0, 0.06], { color: 0x5a4533, colorTop: 0x77604a });
    g.limb(0, 1.7, 0, 0.9, 2.7, 0.3, 0.16, 0.09, 5, { color: 0x77604a });
    g.limb(0, 1.7, 0, -0.8, 2.8, -0.3, 0.16, 0.09, 5, { color: 0x77604a });
    canopy(g, r, [[0, 3.4, 0, 1.7], [1.3, 3.0, 0.4, 1.2], [-1.2, 3.1, -0.4, 1.25]], 0x3f8236, 0x93c552, det, 0.8);
    if (lod === 0) canopy(g, r, [[0.5, 4.1, 0.3, 0.8], [-0.7, 3.8, 0.5, 0.7], [1.5, 3.5, -0.2, 0.65], [-1.3, 3.6, -0.8, 0.6], [0.1, 3.4, -1.3, 0.6]], 0xf7b8cc, 0xfff0f4, 1, 0.6);
  }
  const mesh = g.build();
  if (bed && rootVertices) {
    const p = mesh.getAttribute('position'), normals = mesh.getAttribute('normal');
    const original = new Float32Array(normals.array), vertex = new THREE.Vector3();
    for (let i=0; i<rootVertices; i++) {
      vertex.fromBufferAttribute(p,i);
      if (vertex.y > 1.2) continue;
      bed(vertex);
      p.setXYZ(i,vertex.x,vertex.y,vertex.z);
    }
    mesh.computeVertexNormals();
    // The crown retains the original artist-authored normals and pigment.
    (normals.array as Float32Array).set(original.subarray(rootVertices*3),rootVertices*3);
    mesh.userData.roots = rootVertices;
  }
  return mesh;
}

// The tarn and its glacial banks share water-rounded grey stone.
function tarnBoulder(seed: number): THREE.BufferGeometry {
  const g = new Geo();
  const r = mulberry32(seed);
  g.ico(1, 1, [0, 0.35, 0, r(), r() * 6, r(), 1, 0.68 + r() * 0.2, 0.85 + r() * 0.3], { color: 0x77766c, colorTop: 0x9d9b8c, lumpy: 0.2, flat: true, seed, speckle: 0.05 });
  if (r() > 0.4) g.ico(0.55, 1, [0.8, 0.1, 0.35, r(), r() * 6, r(), 1, 0.7, 1], { color: 0x6f6e66, colorTop: 0x94927f, lumpy: 0.12, flat: true, seed: seed + 1 });
  return g.build();
}

function buildBush(seed: number, berries: boolean, detail = 1, spreading = false): THREE.BufferGeometry {
  const g = new Geo();
  const r = mulberry32(seed);
  // The interior holds its shape from across the field. In reach of the
  // player, forked woody stems carry overlapping pairs of folded leaves.
  for (let i = 0; i < 5; i++) {
    const a = i * 2.40, spread = i ? 0.34 : 0;
    const y = (i ? 0.33 : 0.53) * (spreading ? 0.72 : 1);
    const radius = (i ? 0.46 : 0.55) * (spreading ? 0.82 : 1);
    leafShelf(g, Math.cos(a) * spread, y, Math.sin(a) * spread, radius,
      spreading ? 0.66 : 0.82, a, seed + i, 0x244d3c, 0x567c39, false);
  }
  const blade = foldedLeaf(detail > 0);

  for (let stem = 0; stem < 13; stem++) {
    const bearing = stem * 2.40 + r() * 0.35, upper = stem % 3 === 0;
    // The shrubs at the western bend have spreading laterals and a few
    // taller leaders. Their leaf pairs taper together towards each twig tip.
    const lateral = spreading && stem % 4 !== 0;
    const reach = (upper ? 0.38 : 0.83) + r() * 0.16 + (lateral ? 0.10 : 0);
    const height = ((upper ? 0.83 : 0.49) + r() * 0.18) * (lateral ? 0.68 : 1);
    const dx = Math.cos(bearing), dz = Math.sin(bearing);
    const root = spreading ? 0 : 0.10, baseY = spreading ? -0.045 : 0.07;
    if (detail) g.sweep([[dx * root, baseY, dz * root, spreading ? 0.025 : 0.031],
      [dx * reach * 0.52, height * 0.52 + 0.12, dz * reach * 0.52, spreading ? 0.013 : 0.024],
      [dx * reach, height, dz * reach, spreading ? 0.0025 : 0.013]], 4, { color: 0x62462f, colorTop: 0x8c703e });
    const pairs = detail ? 4 : 2;
    for (let j = 0; j < pairs; j++) {
      const t = 0.40 + j * (spreading ? 0.60 : 0.50) / (pairs - 1);
      const bend = t < 0.52 ? t / 0.52 : (1 - t) / 0.48;
      const y = spreading ? height * t + 0.12 * bend + baseY * Math.max(0, 1 - t / 0.52)
        : height * t + Math.sin(t * Math.PI) * 0.12;
      const size = (detail ? 0.32 : 0.39) + (1 - t) * 0.12 + r() * 0.055;
      const terminal = spreading && j === pairs - 1;
      for (const side of terminal ? [0] : [-1, 1]) {
        const angle = bearing + side * (spreading ? 0.28 + (1 - t) * 0.70 : 0.61 + (1 - t) * 0.76);
        const length = spreading ? size * (1.06 - 0.29 * t) : size;
        const width = spreading ? size * (0.80 - 0.33 * t) : size;
        const tilt = terminal ? (upper ? 0.42 : 0.22) : spreading ? 0.37 - 0.52 * t : 0.68 - t * 0.41;
        g.push().move(dx * reach * t, y, dz * reach * t)
          .rot(side * (0.32 + 0.27 * Math.sin(stem + j)), -angle,
            tilt + 0.25 * Math.sin(stem * 1.7 + j * 1.3))
          .scale(length, spreading ? length * 0.65 : length, width);
        g.add(blade, { color: upper ? 0x4e783b : 0x315a3d,
          colorTop: tone(0x7aa243, 0xb0bc58, upper ? 0.64 : 0.18 + 0.24 * t), sway: [0.19, 0.5] });
        g.pop();
      }
    }
    if (berries && detail && stem % 2 === 0) {
      for (const shift of [-0.04, 0.04]) g.ico(0.052, 0, [dx * reach * 0.78 + dz * shift,
        height * 0.79, dz * reach * 0.78 - dx * shift], { color: 0xad3546, colorTop: 0xe65a60 });
    }
  }
  return g.build();
}

function buildReeds(seed: number): THREE.BufferGeometry {
  const g = new Geo();
  const r = mulberry32(seed);
  for (let i = 0; i < 9; i++) {
    const x = (r() - 0.5) * 0.9, z = (r() - 0.5) * 0.9, h = 1.3 + r() * 1.1, lean = (r() - 0.5) * 0.25;
    g.limb(x, 0, z, x + lean, h, z + lean * 0.6, 0.03, 0.014, 3, { color: 0x5d7a36, colorTop: 0xa8b860, sway: [0, 0.8] });
    if (i % 3 === 0) g.cyl(0.05, 0.05, 0.3, 5, [x + lean * 0.92, h * 0.86, z + lean * 0.55], { color: 0x5b3d24, sway: [0.7, 0.8] });
  }
  // Broad, keeled sedge blades fill the bank below the slender seed heads.
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, len = 0.64 + r()*0.35, h = 0.64 + r()*0.50;
    const dx = Math.cos(a), dz = Math.sin(a);
    g.sweep([[dx*0.09,0,dz*0.09,0.04],[dx*0.29,h*0.52,dz*0.29,0.10],
      [dx*len*0.78,h,dz*len*0.78,0.055],[dx*len,h*0.82,dz*len,0.008]], 3,
      {color:0x446d46,colorTop:0x9fb451,sway:[0,0.55]}, 0.4);
  }
  return g.build();
}

function buildFern(seed: number, distant = false): THREE.BufferGeometry {
  const g = new Geo(), random = mulberry32(seed);
  const pos: number[] = [], index: number[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i + random() * 0.44) * Math.PI * 2 / 7;
    const dx = Math.cos(a), dz = Math.sin(a), length = 0.65 + random() * 0.46;
    if (distant && i % 3 === 1) continue;
    const tipLift = i % 3 === 0 ? 0.20 : 0;
    // The rachis rises steeply from the root, arches, then falls at the tip.
    function vertex(t: number, cross: number, lift: number) {
      const height = 0.04 + (Math.sin(t * 2.72) * 0.55 + t * tipLift) * length;
      pos.push(dx*t*length - dz*cross, height+lift, dz*t*length + dx*cross);
      return pos.length/3 - 1;
    }
    const pairs = distant ? 4 : 6;
    let stem = vertex(0,-0.009,0);
    vertex(0,0.009,0);
    for (let j = 0; j < pairs; j++) {
      const t = 0.15 + j * 0.77 / pairs, end = t + 0.77 / pairs;
      const next = vertex(end, -0.008*(1-t), 0);
      vertex(end, 0.008*(1-t), 0);
      index.push(stem,stem+1,next,stem+1,next+1,next);
      stem = next;
      const span = length * 0.185 * Math.sin((0.10 + t*0.87) * Math.PI);
      for (const side of [-1,1]) {
        const base = vertex(t,0,0);
        const breadth = (distant ? 0.067 : 0.052) * (1-t*0.4);
        vertex(t+0.04-breadth*0.5, side*span*0.56,0.007);
        vertex(t+0.052,side*span*0.70,0.026);
        vertex(t+0.05+breadth*0.5,side*span*0.61,-0.003);
        vertex(t+0.10,side*span,-0.012);
        const faces = [0,1,2, 0,2,3, 1,4,2, 2,4,3];
        for(let k=0;k<faces.length;k+=3) {
          index.push(base+faces[k],base+faces[side===1?k+1:k+2],base+faces[side===1?k+2:k+1]);
        }
      }
    }
    const tip = vertex(1.02,0,-0.023);
    index.push(stem,stem+1,tip);
  }
  const fronds = new THREE.BufferGeometry();
  fronds.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  fronds.setIndex(index);
  fronds.computeVertexNormals();
  g.add(fronds,{color:0x396b49,colorTop:0x93b56b,sway:[0,0.45]});
  return g.build();
}

function buildToadstool(seed: number): THREE.BufferGeometry {
  const g = new Geo();
  const r = mulberry32(seed);
  for (let i = 0; i < 3; i++) {
    const x = (r() - 0.5) * 0.5, z = (r() - 0.5) * 0.5, s = 0.5 + r() * 0.8;
    g.cyl(0.035 * s, 0.05 * s, 0.22 * s, 5, [x, 0, z], { color: 0xf1e9d6 });
    g.lathe([[0.0, 0.1], [0.11, 0.08], [0.17, 0.02], [0.16, -0.01], [0.0, 0.0]], 7, [x, 0.21 * s, z, 0, 0, 0, s], { color: 0xb4382c, colorTop: 0xe8553c });
    g.ico(0.022 * s, 0, [x + 0.07 * s, 0.26 * s, z + 0.03], { color: 0xffffff });
    g.ico(0.018 * s, 0, [x - 0.06 * s, 0.27 * s, z - 0.05], { color: 0xffffff });
  }
  return g.build();
}

function buildHeather(seed: number): THREE.BufferGeometry {
  const g = new Geo();
  const r = mulberry32(seed);
  // Heather carries clustered bells up each stem. A low spreading cushion
  // remains visible in the spaces between its taller mauve flowering tips.
  for (let i=0;i<7;i++) {
    const a=i*2.40, d=r()*0.48, x=Math.cos(a)*d, z=Math.sin(a)*d;
    const h=0.27+r()*0.34;
    g.ico(0.30,0,[x,0.15,z,0,a,0,1.22,0.57,1],{color:0x405d3d,colorTop:0x78834f});
    g.limb(x,0.08,z,x+0.08,h,z+0.07,0.033,0.012,3,{color:0x5e6140});
    for(let j=0;j<3;j++) g.ico(0.065,0,[x+j*0.035,h-0.15+j*0.075,z+0.04,0,a,0,1,1.28,0.85],
      {color:i%2?0x925673:0x825d91,colorTop:i%2?0xcd9aaf:0xb599c5,sway:[0.24,0.48]});
  }
  return g.build();
}

// ------------------------------------------------------------------ scatter
export interface CrownFootprint { x: number; y: number; z: number; radius: number; }
export interface Flora { field: InstanceField; trunks: TrunkCollider[]; canopy: CrownFootprint[]; }

export function buildFlora(H: Heights): Flora {
  const field = new InstanceField();
  const trunks: TrunkCollider[] = [];
  const canopy: CrownFootprint[] = [];
  const movedTrunks: { trunk: TrunkCollider; x: number; z: number }[] = [];
  const rock = toon({ vertexColors: true, moss: 0.8, mossColor: 0x557f36, mottle: 0.5 });
  const low = toon({ vertexColors: true, wind: 0.1, noShadow: false });

  const crowns: Record<TreeKind, [number, number]> = {
    oak: [6.6, 3.6], birch: [5.6, 1.7], pine: [3.5, 1.9],
    willow: [4.1, 2.7], hawthorn: [3.25, 1.8], apple: [3.4, 2.1],
  };
  const oakKinds = new Map<string, KindDef>();
  for (const k of Object.keys(crowns) as TreeKind[]) {
    const leaf = toon({ vertexColors: true, wind: 0.22, rim: 0.16, dabs: true, mottle: 0.22, treeCrown: crowns[k] });
    if (k === 'oak') {
      leaf.defines.OAK_FOLIAGE = '';
      leaf.uniforms.uOakPigment = { value: oakLeafPigment() };
    }
    const openLeaf = k === 'oak' ? toon({vertexColors:true,wind:.22,rim:.07,mottle:.12,treeCrown:crowns[k]}) : leaf;
    if (k === 'oak') {
      openLeaf.defines.OAK_FOLIAGE = '';
      openLeaf.defines.PASTURE_OAK = '';
      openLeaf.uniforms.uOakPigment = {value:oakLeafPigment(true)};
    }
    for (let v = 0; v < 2; v++) {
      const seed = 100 + v * 7 + k.length;
      const treeKind = { geo: buildTree(k,0,seed), far: buildTree(k,1,seed), mat: openLeaf, lodAt:73, shadow:true };
      field.define(`${k}${v}`, treeKind);
      if (k === 'oak') {
        oakKinds.set(`oak${v}`, treeKind);
        const woodland = { ...treeKind, mat:leaf, geo: buildTree(k,0,seed,true), far: buildTree(k,1,seed,true) };
        field.define(`woodlandOak${v}`,woodland);
        oakKinds.set(`woodlandOak${v}`,woodland);
      }
    }
  }
  const pollardLeaves = toon({ vertexColors:true, wind:.16, rim:.12, treeCrown:[9.8,6.9] });
  pollardLeaves.defines.OAK_FOLIAGE = '';
  pollardLeaves.uniforms.uOakPigment = { value:oakLeafPigment() };
  field.define('villagePollard', {geo:villagePollard(true),far:villagePollard(false),
    mat:pollardLeaves,lodAt:92,shadow:true});
  const fieldstone = toon({ vertexColors: true, moss: 0.36, mossColor: 0x788252, mottle: 0.40 });
  fieldstone.defines.FIELD_BOULDER = '';
  for (let v = 0; v < 3; v++) {
    const seed = 40 + v;
    field.define(`tarnBoulder${v}`, { geo: tarnBoulder(seed), mat: rock, maxDist: 330, shadow: true });
    field.define(`boulder${v}`, { geo: fieldBoulder(seed), far: fieldBoulder(seed, true), lodAt: 38, mat: fieldstone, maxDist: 330, shadow: true });
  }
  const farBush = buildBush(5, false, 0);
  field.define('bush', { geo: buildBush(5, false), far: farBush, lodAt: 52, mat: low, maxDist: 190, shadow: true });
  field.define('berry', { geo: buildBush(6, true), far: farBush, lodAt: 52, mat: low, maxDist: 190, shadow: true });
  field.define('reeds', { geo: buildReeds(7), mat: low, maxDist: 150 });
  field.define('fern', { geo: buildFern(8), far: buildFern(8, true), lodAt: 15, mat: low, maxDist: 120 });
  field.define('toadstool', { geo: buildToadstool(9), mat: toon({ vertexColors: true }), maxDist: 80 });
  field.define('heather', { geo: buildHeather(10), mat: low, maxDist: 150 });
  const petals = toon({vertexColors:true,wind:0.13,side:THREE.DoubleSide});
  // Widen the gaps' bordering petals according to the projected scale of
  // this plant, even when its cell still draws the detailed foreground mesh.
  petals.vertexShader = 'attribute vec3 aHeadSpread;\n' + petals.vertexShader.replace(
    'wp = instanceMatrix * wp;',
    `vec4 plantEye = viewMatrix * modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.);
     float range = -plantEye.z / max(length(instanceMatrix[0].xyz) * projectionMatrix[1][1], .1);
     wp.xyz += aHeadSpread * smoothstep(1.6, 6.0, range);
     wp = instanceMatrix * wp;`);
  field.define('oxeye', { geo: fieldFlowers(false), far: distantFieldFlowers(false), lodAt: 15, mat: petals, maxDist: 125 });
  field.define('vetch', { geo: fieldFlowers(true), far: distantFieldFlowers(true), lodAt: 15, mat: petals, maxDist: 120 });
  field.define('field-slate', { geo: fieldStone(), mat: rock, shadow: true, maxDist: 140 });
  const bankNormal = new THREE.Vector3();
  const stoneOnBank = (x: number, z: number, bearing: number, width: number, height: number, depth: number) => {
    H.normal(x, z, bankNormal);
    // Bed the broad lower face into the hillside so the downhill side cannot
    // appear perched on a corner. Yaw remains free within the tangent plane.
    const tilt = Math.acos(Math.min(1, bankNormal.y));
    field.add('field-slate', x, H.h(x, z) - 0.13, z, bearing, width, height, depth, 1, tilt, Math.atan2(-bankNormal.x, bankNormal.z));
  };

  const r = mulberry32(20240);
  const { start: [cragX, cragZ], gates: [firstLedge] } = COURSES_AT.crag!;
  const tree = (kind: TreeKind, x: number, z: number, scale: number, plantedPollard = false, dice: Rng = r) => {
    // The eastern fork looks back toward the Hollow pond. Keep its viewing
    // gap open by planting the young birch out on the shoulder of the grove.
    const fromX = x, fromZ = z;
    if (kind === 'birch' && Math.hypot(x - 24, z - 71) < 2) { x += 6.6; z -= 4.8; }
    // The starting flag is at the foot of the crag. Give the course a full
    // crown's clearance behind the line, with the hillside trees on its flank.
    const clearance = crowns[kind][1] * scale + 3.8;
    if (Math.hypot(x - cragX, z - cragZ) < clearance) {
      const turn = Math.atan2(z - cragZ, x - cragX);
      x = cragX + Math.cos(turn) * clearance;
      z = cragZ + Math.sin(turn) * clearance;
    }
    const y = H.h(x, z) - 0.15;
    const v = dice() < 0.5 ? 0 : 1;
    const sy = scale * (0.9 + dice() * 0.25);
    const zone = zoneAt(x,z);
    const model = kind === 'oak' && (zone === 'thicket' || zone === 'hollow') ? 'woodlandOak' : kind;
    // Veteran oaks occupy the old boundary at the meadow, Inn and west lane.
    // Keep the roots, orientation and seeded placement of the surrounding wood.
    const veteran = plantedPollard || (kind === 'oak' && (Math.hypot(x-34,z-24)<.35 ||
      Math.hypot(x+23,z+29)<.35 || Math.hypot(x+50.9,z-23.2)<.35));
    const yaw=dice()*6.28, tint=.86+dice()*.28, tilt=(dice()-.5)*.08, tiltDir=dice()*6.28;
    let name = veteran ? 'villagePollard' : `${model}${v}`;
    // On the steep western escarpment the base spans metres of height change.
    // Fit its downhill flutes in world space, using the same planting transform as the instance.
    if (kind==='oak' && !veteran && Math.hypot((x+60)/36,(z+30)/32)<1 &&
        Math.hypot(H.h(x+1,z)-H.h(x-1,z),H.h(x,z+1)-H.h(x,z-1))>1.36) {
      const turn=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);
      const lean=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(tiltDir),0,Math.sin(tiltDir)),tilt);
      const matrix=new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),lean.multiply(turn),new THREE.Vector3(scale,sy,scale));
      const inverse=matrix.clone().invert();
      const bed:RootBed = point => {
        const level=point.y, weight=1-THREE.MathUtils.smoothstep(level,.06,1.2);
        point.applyMatrix4(matrix);
        const foot=point.y-level*sy;
        point.y+=Math.min(0,H.h(point.x,point.z)-foot-.24)*weight;
        point.applyMatrix4(inverse);
      };
      const parent=oakKinds.get(name)!, seed=103+v*7;
      name=`bankOak-${x.toFixed(2)}-${z.toFixed(2)}`;
      field.define(name,{...parent,like:parent.geo,geo:buildTree(kind,0,seed,model==='woodlandOak',bed),
        far:buildTree(kind,1,seed,model==='woodlandOak',bed)});
    }
    field.add(name,x,y,z,yaw,scale,sy,scale,tint,tilt,tiltDir);
    const tr = kind === 'oak' ? 0.62 : kind === 'willow' ? 0.45 : kind === 'pine' ? 0.28 : 0.2;
    // Preserve the seeded clearance check used by subsequent groves. Publish
    // the collider at the planted root when all other placements are settled.
    const trunk = { x: fromX, y, z: fromZ, r: (veteran ? .83 : tr) * scale, h: (veteran ? 3.6 : 3.2) * sy };
    trunks.push(trunk);
    if (x !== fromX || z !== fromZ) movedTrunks.push({ trunk, x, z });
    canopy.push({ x, y: y + (veteran ? 9.8 : crowns[kind][0]) * sy, z, radius: (veteran ? 6.9 : crowns[kind][1]) * scale });
  };

  // one pass over a jittered grid; each zone decides what, if anything, grows in a cell
  const step = 6.5;
  for (let gz = -246; gz < 246; gz += step) for (let gx = -246; gx < 246; gx += step) {
    const x = gx + r() * step, z = gz + r() * step;
    const roll = r(), roll2 = r(), size = r();
    const h = H.h(x, z);
    const slope = H.slope(x, z);
    const zone = zoneAt(x, z);
    const rd = roadDist(x, z);
    const [sd] = streamDist(x, z);
    const wet = waterAt(H, x, z) > -1e8;
    const clear = inClearing(x, z);
    const copse = fbm(x * 0.018, z * 0.018, 3, 811); // -1..1: where woods gather
    const onRoad = rd < 2.2 || sd < 5;

    // ---- small things first (they can live nearer the roads)
    if (!wet && !clear && rd > 0.8 && slope < 0.3) {
      if (zone === 'thicket' && roll2 < 0.32) field.add('fern', x, h - 0.05, z, r() * 6.28, 0.8 + size * 0.8);
      else if (zone === 'thicket' && roll2 < 0.37) field.add('toadstool', x, h - 0.02, z, r() * 6.28, 1 + size * 1.6);
      else if ((zone === 'ridge' || zone === 'downs') && roll2 < 0.2 && copse < 0.2) field.add('heather', x, h - 0.05, z, r() * 6.28, 0.9 + size * 0.9, 0.9 + size * 0.5, 0.9 + size * 0.9, zone === 'downs' ? 0xfff1c0 : 1);
      else if (zone === 'meadow' && roll2 < 0.035) field.add(roll2 < 0.012 ? 'berry' : 'bush', x, h - 0.1, z, r() * 6.28, 0.9 + size * 0.9);
      else if (zone === 'downs' && roll2 > 0.975) field.add('bush', x, h - 0.1, z, r() * 6.28, 0.8 + size * 0.6, 0.6 + size * 0.4, 0.8 + size * 0.6);
    }
    if (zone === 'bog' && h < BOG_WATER_Y + 0.5 && h > BOG_WATER_Y - 0.7 && roll2 < 0.42 && !clear) field.add('reeds', x, Math.min(h, BOG_WATER_Y) - 0.1, z, r() * 6.28, 0.9 + size * 0.7);

    // ---- boulders
    const rocky = zone === 'quarry' ? 0.07 : zone === 'ridge' ? 0.075 : zone === 'downs' ? 0.022 : zone === 'bog' ? 0.012 : zone === 'thicket' ? 0.03 : 0.012;
    if (!onRoad && !wet && !clear && roll > 1 - rocky && slope < 0.55) {
      const s = 0.5 + size * size * 2.6;
      // The glacial bowl includes the banks above the 22 m water disc.
      const inTarnBowl = zone === 'ridge' && Math.hypot(x - P.tarn[0], z - P.tarn[1]) < 44;
      const kind = inTarnBowl ? 'tarnBoulder' : 'boulder';
      field.add(`${kind}${Math.floor(roll2 * 3)}`, x, h - 0.25 * s, z, r() * 6.28, s, s * (0.7 + r() * 0.5), s, 0.9 + r() * 0.2, (r() - 0.5) * 0.4, r() * 6.28);
      continue;
    }

    // ---- trees
    if (onRoad || wet || clear || slope > 0.3) continue;
    if (zone === 'thicket') {
      if (roll < 0.36 + copse * 0.12) tree(roll2 < 0.86 ? 'oak' : 'birch', x, z, 0.95 + size * 0.85);
      else if (roll < 0.47) field.add('bush', x, h - 0.1, z, r() * 6.28, 1 + size);
    } else if (zone === 'meadow') {
      const d = Math.hypot(x, z);
      if (copse > 0.28 && roll < 0.2) tree(roll2 < 0.55 ? 'birch' : roll2 < 0.85 ? 'oak' : 'apple', x, z, 0.85 + size * 0.5);
      else if (roll < 0.012 && d > 62) tree(roll2 < 0.6 ? 'birch' : 'apple', x, z, 0.9 + size * 0.4);
    } else if (zone === 'bog') {
      if (h > BOG_WATER_Y + 0.6 && roll < 0.075) tree('willow', x, z, 0.9 + size * 0.7);
    } else if (zone === 'quarry') {
      if (roll < 0.03 + Math.max(0, copse) * 0.1 && h > 215) tree('pine', x, z, 0.8 + size * 0.7);
    } else if (zone === 'ridge') {
      if (h < 400 && roll < 0.05 + Math.max(0, copse) * 0.3) tree('pine', x, z, 0.85 + size * 0.9);
    } else if (zone === 'downs') {
      if (roll < 0.011) tree('hawthorn', x, z, 0.9 + size * 0.6);
    }
  }
  // In uncropped pasture the taller orchard grass grows in broken drifts.
  // Every tiller is planted separately, including across a sloping road verge.
  if (LOOK === 'cel') {
    const sward = toon({ vertexColors: true, wind: 0.17, side: THREE.DoubleSide });
    sward.defines.THIN_GRASS = '';
    field.define('orchard-grass', { geo: orchardGrass(false), far: orchardGrass(true), mat: sward, lodAt: 22, maxDist: 112 });
    const dice = mulberry32(48621);
    for (let iz = -245; iz < 245; iz += 5) for (let ix = -245; ix < 245; ix += 5) {
      const cx = ix + 5 * dice(), cz = iz + 5 * dice();
      if (zoneAt(cx, cz) !== 'meadow' || inClearing(cx, cz)) continue;
      const bank = fbm(cx * 0.055, cz * 0.055, 3, 649);
      const verge = roadDist(cx, cz);
      if (bank < (verge > 1 && verge < 8 ? -0.16 : 0.02)) continue;
      const angle = 3.5 * bank + dice(), alongX = Math.cos(angle), alongZ = Math.sin(angle);
      const length = 2 + 5 * dice(), height = 0.61 + 0.40 * dice();
      for (let shoot = 0; shoot < 13; shoot++) {
        const along = (dice() - 0.5) * length, across = (dice() - 0.5) * 1.9;
        const x = cx + alongX * along - alongZ * across, z = cz + alongZ * along + alongX * across;
        if (H.isHole(x, z) || H.slope(x, z) > 0.47 || roadDist(x, z) < 0.85 || inClearing(x, z) || Number.isFinite(waterAt(H, x, z))) continue;
        const size = (0.65 + 0.7 * dice()) * height;
        field.add('orchard-grass', x, H.h(x, z) - 0.06, z, angle + dice() * 2.4, size, size, size, 0.87 + 0.17 * dice());
      }
    }
  }
  // Meadows flower in colonies. Each shoot stands on the sampled ground, so a
  // drift can follow a bank without floating across a hollow or through a road.
  const meadowDice = mulberry32(81726);
  for (let iz = -245; iz < 245; iz += 8)
    for (let ix = -245; ix < 245; ix += 8) {
      const centerX = ix + meadowDice() * 7,
        centerZ = iz + meadowDice() * 7;
      const zone = zoneAt(centerX, centerZ);
      if (zone !== 'meadow' && zone !== 'downs' && zone !== 'thicket') continue;
      const verge = roadDist(centerX, centerZ);
      const bloom = fbm(centerX * 0.034, centerZ * 0.034, 2, 819);
      if (bloom < (verge > -1 && verge < 9 ? -0.22 : 0.04) || inClearing(centerX, centerZ)) continue;
      const kind = zone === 'thicket' || meadowDice() < 0.28 ? 'vetch' : 'oxeye';
      const bearing = meadowDice() * Math.PI, cos = Math.cos(bearing), sin = Math.sin(bearing);
      const stony = zone !== 'thicket' && meadowDice() < 0.25;
      for (let j = 0; j < 7; j++) {
        const along = (meadowDice() - 0.5) * 7, across = (meadowDice() - 0.5) * 2.8;
        const x = centerX + along * cos - across * sin, z = centerZ + along * sin + across * cos;
        if (H.isHole(x, z) || H.slope(x, z) > 0.27 || roadDist(x, z) < 0.7 || waterAt(H, x, z) > -1e8 || inClearing(x, z)) continue;
        const nearTrunk = trunks.some(t => (t.x - x) ** 2 + (t.z - z) ** 2 < (t.r + 0.95) ** 2);
        if (j === 0 && stony) {
          const width = 0.85 + meadowDice() * 0.88;
          const height = 0.63 + meadowDice() * 0.31;
          if (!nearTrunk) stoneOnBank(x, z, bearing, width, height, width * 0.86);
          continue;
        }
        const s = 0.95 + meadowDice() * 0.8;
        const yaw = meadowDice() * 6.28, height = s * (0.8 + meadowDice() * 0.4);
        if (!nearTrunk) field.add(kind, x, H.h(x, z) - 0.045, z, yaw, s, height, s);
      }
    }
  // Banks at the meadow entrance, the Downs lane and the woodland edge. Low
  // outcrops pin each clump on the slope; the flowers follow the turf around
  // its base rather than floating at the height of the middle of the patch.
  const bankDice = mulberry32(82091);
  for (const [cx, cz, span, heading] of [
    [34, 43, 6.3, 0.71], [-7, 65, 5.2, -0.48], [19, 71, 4.0, 1.15],
    [54, 85, 5.7, 2.53], [-21, 77, 5.1, 0.48], [-122, -106, 5.8, 1.84],
    [84, -86, 6.6, -0.66], [96, -59, 5.4, 2.41], [-89, 78, 4.3, 0.14],
  ]) {
    const ca = Math.cos(heading), sa = Math.sin(heading);
    for (let j = 0; j < 27; j++) {
      const along = j === 0 ? 0 : (bankDice() * 2 - 1) * span;
      const across = (bankDice() * 2 - 1) * (1 - 0.60 * Math.abs(along) / span) * 2.4;
      const x = cx + ca * along - sa * across, z = cz + sa * along + ca * across;
      if (roadDist(x, z) < 1.5 || H.slope(x, z) > 0.34 || H.isHole(x, z) || inClearing(x, z) || Number.isFinite(waterAt(H, x, z))) continue;
      const y = H.h(x, z);
      if (j === 0 || j === 10) {
        const w = j === 0 ? 1.72 : 0.86;
        stoneOnBank(x, z, heading, w, 0.97, w * 0.82);
      } else {
        const scale = 1.1 + 0.70 * bankDice();
        const kind = j % 5 === 0 ? 'fern' : across + 0.25 * along < 0 ? 'vetch' : 'oxeye';
        field.add(kind, x, y - 0.05, z, bankDice() * Math.PI * 2, scale);
      }
    }
  }
  // Tidal shelves carry broad islands of reeds, with open channels between
  // them. Multiple heights form a shore that reads from the causeway and tor.
  const marshDice=mulberry32(11971);
  for (let z=80;z<238;z+=4.8) for (let x=79;x<239;x+=4.8) {
    const px=x+marshDice()*4.2, pz=z+marshDice()*4.2, y=H.h(px,pz);
    if (zoneAt(px,pz)!=='bog' || y<BOG_WATER_Y-1.2 || y>BOG_WATER_Y+0.61 ||
      inClearing(px,pz) || roadDist(px,pz)<3.3 || fbm(px*0.048,pz*0.048,2,38)<0.13) continue;
    for (let j=0;j<4;j++) {
      const xx=px+(marshDice()-0.5)*4, zz=pz+(marshDice()-0.5)*3, hh=H.h(xx,zz);
      if(hh<BOG_WATER_Y-1.3 || roadDist(xx,zz)<3.2) continue;
      const size=0.76+marshDice()*0.65;
      field.add('reeds',xx,hh-0.12,zz,marshDice()*6.28,size*1.29,size,size*1.29);
    }
  }
  // ---- a stand of hawthorns along the crest of the bank above the Ford: seen from the pool it was the one bare
  // skyline in the meadow. Every one leans the same way, down the wind. (Their own dice: the pass above is not moved.)
  {
    const q = mulberry32(8112);
    for (const [x0, z0] of [[102, 67], [96, 71], [90, 82.5], [87, 85], [84, 90.5], [80, 96], [76, 99], [71.3, 103.6], [68, 105.3]] as const) {
      const x = x0 + (q() - 0.5) * 1.2, z = z0 + (q() - 0.5) * 1.2;
      const s = 1.3 + q() * 0.7, v = q() < 0.5 ? 0 : 1, turn = 0.35 + (q() - 0.5) * 0.4, tall = 0.95 + q() * 0.3, tint = 0.88 + q() * 0.2, tilt = 0.06 + q() * 0.06;
      if (roadDist(x, z) < 4.5 || inClearing(x, z) || waterAt(H, x, z) > -1e8 || H.slope(x, z) > 0.7) continue;
      const y = H.h(x, z) - 0.2;
      field.add(`hawthorn${v}`, x, y, z, turn, s, s * tall, s, tint, tilt, 0);
      trunks.push({ x, y, z, r: 0.2 * s, h: 3.2 * s * tall });
      canopy.push({ x, y: y + crowns.hawthorn[0] * s * tall, z, radius: crowns.hawthorn[1] * s });
    }
  }
  // Three tiers of woodland above the shrine terrace, and field trees around the
  // Hollow. Keeping the trunks in clumps leaves gaps for the sky and the roads.
  const groveDice = mulberry32(29053);
  const groves: [number, number, number, number, number][] = [
    [-53, -37, 13, 9, 1.38], [-64, -56, 17, 13, 1.52], [-42, -75, 19, 12, 1.32],
    [-83, -83, 25, 18, 1.42], [-107, -56, 20, 14, 1.30], [-24, -68, 14, 8, 1.20],
    [-54, 19, 12, 7, 1.4], [43, 18, 13, 7, 1.27], [19, -48, 12, 8, 1.20],
    [-22, 51, 14, 7, 1.32], [72, 43, 16, 9, 1.18], [58, -85, 20, 11, 1.28],
  ];
  // The open grazing land has wooded stream bends and dry headlands.
  // Varying heights within each stand leaves the old roads readable from above.
  for (const [cx, cz, radius, height] of [
    [-85,42,19,1.54], [-67,79,13,1.32], [-122,68,24,1.62], [-173,138,15,1.28],
    [34,79,14,1.36], [67,107,20,1.62], [112,32,17,1.52], [139,55,21,1.67],
    [-61,-111,16,1.44], [-150,-51,18,1.3],
    [71,-129,15,1.60], [107,-71,24,1.35], [-22,118,18,1.51],
  ]) groves.push([cx, cz, radius, 17, height]);
  for (const [cx, cz, radius, attempts, size] of groves) {
    for (let i = 0; i < attempts; i++) {
      const angle = i * 2.4 + groveDice(), spread = Math.sqrt(groveDice()) * radius;
      const x = cx + Math.cos(angle) * spread, z = cz + Math.sin(angle) * spread;
      if (inClearing(x, z, 1) || roadDist(x, z) < 5 || streamDist(x, z)[0] < 6 ||
          H.slope(x, z) > 0.56 || waterAt(H, x, z) > -1e8 ||
          trunks.some(t => Math.hypot(t.x - x, t.z - z) < 4.7)) continue;
      const kind = groveDice() < 0.78 ? 'oak' : 'birch';
      tree(kind, x, z, size * (0.68 + groveDice() * 0.73));
    }
  }
  // Shrub skirts fill the sheltered side of the groves. The lower, spreading
  // crowns visually join groups even when the individual trees are far apart.
  const scrub = new Geo();
  for (const [x,y,z,radius] of [[0,1.09,0,1.67],[-1.1,0.69,0.16,1.28],[0.95,0.60,0.32,1.26],[0.18,0.59,-0.93,1.24]]) {
    const twigs = 3;
    for (let j = 0; j < twigs; j++) {
      const a = j * 2.4 + x, sx = x * 0.60 + Math.cos(a) * radius * 0.28;
      const sz = z * 0.60 + Math.sin(a) * radius * 0.28;
      const sy = y * (0.70 + j * 0.13);
      scrub.limb(x * 0.18, -0.04, z * 0.18, sx, sy, sz, 0.066, 0.025, 4, { color: 0x675137 });
      leafShelf(scrub, sx, sy, sz, radius * (0.41 + 0.04 * j), 0.79, a, Math.round(radius * 180) + j,
        0x254f40, 0x86a742, false);
    }
  }
  field.define('grove-scrub', {geo:scrub.build(), mat:low, maxDist:330});
  for (const [cx, cz, radius, count] of groves) {
    for (let i = 0; i < count * 2; i++) {
      const a = groveDice() * Math.PI*2, d = radius*(0.47+groveDice()*0.65);
      const x = cx+Math.cos(a)*d, z = cz+Math.sin(a)*d;
      if (inClearing(x,z) || roadDist(x,z)<3.6 || waterAt(H,x,z)>-1e8 || H.slope(x,z)>0.65) continue;
      const size = 0.75+groveDice()*0.96;
      const tall = size*(0.8+groveDice()*0.65), tint = 0.85+groveDice()*0.24;
      // Meadows have an open, flowering verge. Keep the dense woody skirt
      // inside woodland and leave the lanes readable at a walker's eye height.
      const fork = cx === 34 && cz === 79;
      const roadMargin = roadDist(x, z) < 7 + size;
      const atVerge = fork || roadMargin;
      // Flowering heather hugs the stepped climb; tall scrub belongs outside
      // the rope approach and should leave the rungs and the runner in view.
      const onClimb = segDist(x, z, cragX, cragZ, firstLedge.x, firstLedge.z)[0] < 4;
      if (onClimb) {
        field.add('heather', x, H.h(x, z) - 0.05, z, a, size, tall * 0.42, size, tint);
      } else {
        const plant = atVerge && i % 4 !== 0 ? (i % 3 === 0 ? 'fern' : 'heather') : 'grove-scrub';
        field.add(plant, x, H.h(x, z) - 0.05, z, a, size, atVerge ? tall * 0.56 : tall, size, tint);
      }
    }
  }
  // The walls enclose a flat radius of 31.5 m. Between that and the outer
  // woodland, hedges and smaller oak crowns stand immediately behind the shrine
  // and shade the lane outside the cottages.
  for (const [x,z,scale] of [
    // The west lane passes between the garden and its hillside. Plant the
    // smaller shelter oak on the outer verge alongside the mature oak.
    [-36,9.5,0.84], [-30,-23,0.85], [-23,-29,1.12], [-15,-34,0.86],
    [-33,14,1.68], [-24,27,0.94], [34,24,1.56], [33,14,1.02],
  ]) {
    if (roadDist(x,z) > 3.8) tree('oak', x, z, scale);
  }
  field.add('grove-scrub', 21, H.h(21,-28)-0.08, -28, 1.0, 1.05, 1.35, 1.0);
  if (LOOK === 'cel') field.define('west-verge-bush', {
    geo: buildBush(5, false, 1, true), far: buildBush(5, false, 0, true),
    lodAt: 52, mat: low, maxDist: 190, shadow: true,
  });
  for (let i = 0; i < 33; i++) {
    const a = Math.PI + 0.10 + i * 0.046, radius = 33.5 + groveDice()*5.1;
    const x = Math.cos(a)*radius, z = Math.sin(a)*radius;
    if (roadDist(x,z) < 2.2) continue;
    const wide = 1.45 + groveDice()*0.89;
    const kind = LOOK === 'cel' && ((i >= 1 && i <= 3) || i === 6) ? 'west-verge-bush' : 'bush';
    field.add(kind, x, H.h(x,z)-0.1, z, groveDice()*6.28, wide, wide*(0.9+groveDice()*0.6), wide, 0.69+groveDice()*0.21);
  }
  for (const moved of movedTrunks) {
    moved.trunk.x = moved.x;
    moved.trunk.z = moved.z;
  }
  // A mature field oak stands at the heel of the bank on the way out of
  // the Hollow. Both paths skirt its roots and its silhouette frames the fork.
  if (!inClearing(41.4, 38.9) && roadDist(41.4, 38.9) > 6 &&
      !trunks.some(t => Math.hypot(t.x - 41.4, t.z - 38.9) < 4)) {
    tree('oak', 41.4, 38.9, 1.21);
  }
  // The western lane has a single oak rooted on its upper lip. Open grass
  // continues around the bend and down to the shrine wall.
  tree('oak',-75,4,1.05);
  // The eastern pollard has its own planting seed; regrowth along the
  // opposite bank leaves its fork, lean and crown footprint in place.
  tree('oak',24,24.9,.98,true,mulberry32(2054162773));
  if (LOOK === 'cel') {
    const leaf = toon({ vertexColors: true, wind: 0.18, mottle: 0.16, dabs: true });
    // Several stools share a patch of shade, with daylight falling between
    // patches. Keep the arch, brazier and whole western road inside their edges.
    for (const variant of [0, 1]) {
      const seed = 5649 + variant * 13;
      field.define('shrine-coppice' + variant, {
        geo: shrineCoppice(seed, true), far: shrineCoppice(seed, false), mat: leaf,
        lodAt: 9, maxDist: 185, shadow: 'far',
      });
    }
    // Pull the leading edge uphill where the lane turns past the small oak.
    // Lower stools under its crown leave room to see the forked trunk.
    const bank = mulberry32(9407);
    for (const [x, z, size] of [
      [-41.2, -10.1, 0.89], [-45, -10.5, 1.55], [-39.7, -14.1, 0.98],
      [-38.3, -17.8, 1.47], [-40.6, -18.9, 1.48], [-36.5, -21, 0.83],
      [-35.8, -23.4, 1.03], [-33.8, -26.7, 1.07], [-30.6, -28.2, 1.17],
      [-50.9, -9.4, 1.33], [-46.1, -15.5, 1.35], [-45.5, -23.7, 1.71],
    ]) {
      const kind = 'shrine-coppice' + (bank() < 0.5 ? 0 : 1);
      field.add(kind, x, H.h(x, z) - 0.13, z, bank() * Math.PI * 2,
        size, size * (0.87 + bank() * 0.42), size, 0.84 + bank() * 0.12);
    }
    field.define('hazel', { geo: hazelStool(true), far: hazelStool(false), mat: leaf,
      lodAt: 18, maxDist: 190, smallCells: true, shadow: 'far' });
    // Outer shoulders collect woody growth while the hollow between them
    // remains open grazing land. Leave the west lane's descending flower bank
    // between the distant copse and the two small groups on the southern crest.
    const dice = mulberry32(690153);
    for (const [cx, cz, span, spread, bearing] of [
      [-54, -34, 9, 3.6, -0.22], [-76, -31, 9, 3.2, -0.39],
      [-93, -16, 8, 3.2, 0.19], [-116, 3, 9, 3.6, -0.13],
    ]) {
      for (let i = 0; i < 21; i++) {
        const along = (dice() - 0.5) * 2, cross = (dice() - 0.5) * 2;
        if (along * along + cross * cross > 1) continue;
        const x = cx + Math.cos(bearing) * along * span - Math.sin(bearing) * cross * spread;
        const z = cz + Math.sin(bearing) * along * span + Math.cos(bearing) * cross * spread;
        const size = 0.86 + dice() * 0.74;
        if (inClearing(x, z, 1) || roadDist(x, z) < 4.7 + size || waterAt(H, x, z) > -1e8 ||
            trunks.some(t => Math.hypot(t.x - x, t.z - z) < 1.25 + size)) continue;
        const y = H.h(x, z) - 0.12;
        field.add('hazel', x, y, z, dice() * Math.PI * 2, size, size * (0.88 + dice() * 0.31), size, 0.86 + dice() * 0.16);
        trunks.push({ x, y, z, r: 0.15 * size, h: 1.35 * size });
        canopy.push({ x, y: y + 2.25 * size, z, radius: 1.85 * size });
      }
    }
  }
  // A broken seam of fieldstone follows the meadow shoulder below the trees.
  // Flowers gather against its downhill face and thin out between exposures.
  const shoulderDice = mulberry32(4973);
  for (const [x, z, width, height, turn, variant] of [
    [32.0, 43.7, 2.8, 2.4, -0.82, 1],
    [27.6, 57.8, 2.1, 1.85, -0.49, 0],
    [26.0, 60.2, 0.86, 0.68, -0.30, 2],
  ]) {
    field.add(`boulder${variant}`, x, H.h(x, z) - height * 0.18, z, turn, width, height, width * 0.83);
    for (let j = 0; j < 17; j++) {
      const along = (shoulderDice() - 0.5) * width * 3.8;
      const skirt = width * (0.92 + shoulderDice() * 0.6) + Math.sin(along * 0.7) * 0.47;
      const px = x - skirt - along * 0.27, pz = z + along;
      const size = 1.1 + shoulderDice() * 0.85;
      field.add(j % 7 === 0 || along > width * 0.65 ? 'oxeye' : 'vetch',
        px, H.h(px, pz) - 0.05, pz, shoulderDice() * Math.PI * 2, size);
    }
  }
  // A wind-bent thorn leans out from the older stand above the exposed seam.
  // The lower oak sets its crown back from the downhill flower fringe.
  tree('hawthorn', 37.9, 46.8, 1.43, false, shoulderDice);
  tree('oak', 32.8, 61.4, 0.91, false, shoulderDice);
  field.build();
  field.group.name = 'flora';
  return { field, trunks, canopy };
}

export type { V2 };
