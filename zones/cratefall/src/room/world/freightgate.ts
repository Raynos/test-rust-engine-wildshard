import * as THREE from 'three';
import { Geo } from '../gfx/geo.ts';
import { wallParts } from '../gfx/wall-cull.ts';
import { worldMat } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import type { Game } from '../../cuts/types.ts';
import { BANDS } from './layout.ts';
import type { Band, BandGate } from './layout.ts';

const iron = { color: 0x645d52, layer: T.METAL, col: 'none' } as const;
const stone = { color: 0xb2a68f, layer: T.ROCK, uvScale: 0.36, col: 'none' } as const;
const bladeHeight = 5.08,
  travel = 5.25,
  shaftY = 10.84;
const boardY = 7.8,
  boardW = 9.2,
  boardH = 1.52;
const enamels = ['#334947', '#273f49', '#4e4c36', '#553c31', '#3e4751', '#384747'];

function brace(g: Geo, x0: number, y0: number, x1: number, y1: number, z: number, thick: number, depth: number) {
  g.box(Math.hypot(x1 - x0, y1 - y0), thick, depth, {
    at: [(x0 + x1) / 2, (y0 + y1) / 2, z],
    rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)],
    ...iron,
  });
}

/** The lift runs in two guide channels between masonry abutments. Its winding drums share
 * a through-shaft, seated in the cheek plates directly above the guides. */
export function freightGateFrame(g: Geo, half: number) {
  for (const s of [-1, 1]) {
    const x = s * (half + 1.06);
    g.box(2.06, 10.7, 2.47, { at: [x, 5.1, 0], color: 0x817767, layer: T.ROCK, col: true });
    for (let row = 0; row < 13; row++) {
      const inset = row < 3 ? 0.22 - row * 0.065 : 0;
      const w = 2.1 + 2 * inset,
        d = 2.52 + 2 * inset;
      const opts = { ...stone, layer: row < 3 || row % 5 === 2 ? T.ROCK : T.SAND, bevel: 0.034, grad: 0.93 };
      const y = 0.14 + row * 0.81;
      if (row % 2 === 0) {
        for (const k of [-1, 1]) g.box(w / 2 - 0.012, 0.796, d, { at: [x + (k * w) / 4, y, 0], ...opts });
      } else {
        for (const k of [-1, 1]) g.box(w, 0.796, d / 2 - 0.012, { at: [x, y, (k * d) / 4], ...opts });
      }
    }
    for (const y of [2.15, 6.95, 10.47]) g.box(2.38, 0.19, 2.79, { at: [x, y, 0], ...stone, bevel: 0.04 });
    g.box(2.16, 0.29, 2.6, { at: [x, 10.68, 0], ...stone, bevel: 0.055 });
    // Oil lamps mount against solid pier faces and light both approaches.
    const face = s,
      lampZ = face * 1.7;
    g.box(0.36, 0.48, 0.11, { at: [x, 4.82, face * 1.31], ...iron });
    g.box(0.12, 0.14, 0.53, { at: [x, 4.92, face * 1.53], ...iron });
    g.cyl(0.1, 0.29, 0.21, 8, { at: [x, 4.74, lampZ], ...iron });
    g.cyl(0.212, 0.158, 0.43, 8, { at: [x, 4.44, lampZ], color: 0xedc493, emit: 1.2, col: 'none' });
    g.cyl(0.19, 0.13, 0.12, 8, { at: [x, 4.18, lampZ], ...iron });
    for (const offset of [-0.12, 0.12])
      g.box(0.034, 0.49, 0.05, { at: [x + offset, 4.43, lampZ + face * 0.14], ...iron });
    // The two lips capture the runner; the middle of the channel stays clear.
    for (const face of [-1, 1]) g.box(0.24, 10.6, 0.14, { at: [s * (half - 0.025), 5.23, face * 0.29], ...iron });
    g.box(0.19, 10.6, 0.66, { at: [s * (half + 0.115), 5.23, 0], ...iron });
  }
  // A deep open-web transom leaves room for the blade in its raised position.
  const bays = 8,
    span = half * 2;
  for (const face of [-1, 1]) {
    const z = face * 0.85;
    const arch = (x: number) => 6.05 + 1.08 * (1 - (x / half) ** 2);
    g.box(span + 0.18, 0.2, 0.34, { at: [0, 5.19, z], ...iron });
    for (let i = 0; i < bays; i++) {
      const a = -half + (span * i) / bays,
        b = -half + (span * (i + 1)) / bays;
      brace(g, a, arch(a), b, arch(b), z, 0.22, 0.28);
      const mid = (a + b) / 2;
      g.box(0.085, arch(mid) - 5.21, 0.12, { at: [mid, (arch(mid) + 5.21) / 2, z], ...iron });
      if (i < bays / 2) brace(g, a, 10.12, b, arch(b), z, 0.115, 0.16);
      else brace(g, a, arch(a), b, 10.12, z, 0.115, 0.16);
      g.box(0.12, 10.22 - arch(a), 0.19, { at: [a, (10.22 + arch(a)) / 2, z], ...iron });
    }
    g.box(span + 1.0, 0.34, 0.48, { at: [0, 10.26, z], ...iron, bevel: 0.035 });
    for (const x of [-boardW * 0.36, boardW * 0.36]) {
      g.box(0.13, 1.98, 0.15, { at: [x, 9.18, face * 1.08], ...iron });
      g.box(0.31, 0.17, 0.6, { at: [x, 10.16, face * 0.96], ...iron });
    }
    g.box(boardW + 0.1, boardH + 0.09, 0.14, { at: [0, boardY, face * 1.09], ...iron, bevel: 0.05 });
  }
  // The narrower pocket is capped by a slate shed roof, pitched to both sides.
  for (const face of [-1, 1]) {
    g.box(span + 2.45, 0.16, 1.67, {
      at: [0, 11.32, face * 0.79],
      rot: [face * 0.24, 0, 0],
      color: 0x65645e,
      layer: T.ROOF,
      uvScale: 0.7,
      col: 'none',
    });
  }
  g.box(span + 2.6, 0.17, 0.22, { at: [0, 11.51, 0], ...iron });
  for (const x of [-half + 0.46, half - 0.46]) {
    // Bushes at either end of each drum support the shaft within a steel saddle.
    for (const offset of [-0.32, 0.32]) {
      g.box(0.12, 0.54, 0.73, { at: [x + offset, shaftY - 0.2, 0], ...iron });
      g.box(0.19, 0.13, 1.9, { at: [x + offset, shaftY - 0.49, 0], ...iron });
    }
  }
  g.cyl(0.105, 0.105, span + 0.6, 12, { at: [0, shaftY, 0], rot: [0, 0, Math.PI / 2], ...iron });
  g.colBox(span, 5.35, 1.88, { at: [0, 7.76, 0] });
}

const signs = new Map<number, THREE.MeshStandardMaterial>();
const faceGeometry = new THREE.PlaneGeometry(boardW, boardH);

function enamelSign(b: Band) {
  const previous = signs.get(b.id);
  if (previous) return previous;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 172;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = enamels[b.id - 1];
  ctx.fillRect(0, 0, 1024, 172);
  ctx.strokeStyle = '#bfaa7e';
  ctx.lineWidth = 3;
  ctx.strokeRect(11, 10, 1002, 152);
  ctx.strokeStyle = '#84775e';
  ctx.lineWidth = 1;
  ctx.strokeRect(17, 16, 990, 140);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eee5cf';
  ctx.font = 'bold 75px Georgia, serif';
  ctx.fillText(b.name, 512, 93, 900);
  ctx.fillStyle = '#d8c79f';
  ctx.font = 'bold 31px Georgia, serif';
  ctx.fillText('LEVELS ' + b.lo + '–' + b.hi, 512, 139);
  for (const x of [38, 986])
    for (const y of [32, 140]) {
      ctx.fillStyle = '#191f20';
      ctx.beginPath();
      ctx.arc(x + 1, y + 2, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b7a47f';
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.66,
    metalness: 0.1,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.14,
  });
  signs.set(b.id, mat);
  return mat;
}

/** Both sides of the passage carry their own destination. The mesh, ropes and collider
 * use the same lift distance, including when the gate is restored from a save. */
export function freightGateLift(game: Game, def: BandGate, y: number, yaw: number) {
  const half = def.half;
  const frame = new THREE.Group();
  frame.name = 'Freight gate ' + def.id;
  frame.position.set(def.x, y, def.z);
  frame.rotation.y = yaw;
  game.scene.add(frame);
  for (const face of [-1, 1]) {
    const sign = new THREE.Mesh(faceGeometry, enamelSign(BANDS[(face < 0 ? def.to : def.from) - 1]));
    sign.position.set(0, boardY, face * 1.166);
    sign.rotation.y = face < 0 ? Math.PI : 0;
    sign.receiveShadow = true;
    frame.add(sign);
  }
  const grill = new Geo();
  const bars = half * 2 + 1,
    step = (half * 2 - 0.24) / (bars - 1);
  for (let i = 0; i < bars; i++) {
    const x = -half + 0.12 + step * i;
    grill.box(i % 3 === 0 ? 0.145 : 0.09, bladeHeight - 0.08, 0.14, { at: [x, bladeHeight / 2, 0], ...iron });
  }
  for (const by of [0.17, 1.32, 3.64, bladeHeight - 0.12]) {
    grill.box(half * 2 + 0.12, 0.22, 0.32, { at: [0, by, 0], ...iron, bevel: 0.02 });
  }
  // Oak kickboards take wheel strikes. A ledge and diagonal in each of four bays
  // transfer that load through the stiles instead of hanging boards from the bars.
  for (let i = 0; i < half * 5; i++) {
    const width = (half * 2 - 0.18) / (half * 5);
    grill.box(width - 0.019, 1.04, 0.135, {
      at: [-half + 0.09 + width * (i + 0.5), 0.745, 0],
      color: i % 4 === 0 ? 0x70583e : 0x62503d,
      layer: T.TIMBER,
      uvScale: 0.9,
    });
  }
  for (let i = 0; i < 4; i++) {
    const x = -half + (i * half) / 2;
    brace(grill, x, i % 2 ? 3.64 : 1.32, x + half / 2, i % 2 ? 1.32 : 3.64, 0.1, 0.13, 0.15);
  }
  const cables = new Geo(),
    drumGeo = new Geo();
  for (const side of [-1, 1]) {
    const x = side * (half - 0.46);
    cables.cyl(0.037, 0.037, 1, 7, { at: [x, 0.5, -0.29], ...iron });
    drumGeo.cyl(0.29, 0.29, 0.54, 20, { at: [x, 0, 0], rot: [0, 0, Math.PI / 2], ...iron });
    for (const offset of [-0.26, 0.26]) {
      drumGeo.cyl(0.34, 0.34, 0.05, 20, { at: [x + offset, 0, 0], rot: [0, 0, Math.PI / 2], ...iron });
    }
    for (let j = 0; j < 8; j++)
      drumGeo.torus(0.294, 0.018, 4, 20, {
        at: [x - 0.19 + j * 0.054, 0, 0],
        rot: [0, Math.PI / 2, 0],
        color: 0x8c816e,
        layer: T.METAL,
      });
    // The wire ends in a clamp across the top channel, directly under the drum.
    grill.box(0.24, 0.2, 0.48, { at: [x, bladeHeight - 0.08, -0.12], ...iron });
  }
  const blade = grill.mesh(worldMat());
  frame.add(blade);
  const wire = cables.mesh(worldMat(), false);
  const drums = drumGeo.mesh(worldMat());
  drums.position.y = shaftY;
  frame.add(wire, drums);
  for (const part of frame.children) wallParts.add(part);
  const col = game.physics.toggle(game.physics.addBox(def.x, y + bladeHeight / 2, def.z, half + 0.04, bladeHeight / 2, 0.21, yaw));
  return (open: number) => {
    const rise = travel * open * open * (3 - 2 * open);
    blade.position.y = rise;
    col.setTranslation({ x: def.x, y: y + rise + bladeHeight / 2, z: def.z });
    wire.position.y = rise + bladeHeight - 0.05;
    wire.scale.y = shaftY - wire.position.y;
    drums.rotation.x = -rise / 0.29;
  };
}
