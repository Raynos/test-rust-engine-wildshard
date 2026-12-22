import * as THREE from 'three';
import type { Game } from '../../../cuts/types.ts';
import type { Geo } from '../../gfx/geo.ts';
import { hasModel } from '../../gfx/models.ts';
import { T } from '../../gfx/textures.ts';
import { makeHoverboard } from '../../entities/humanoid/mounts.ts';
import { pixelText } from '../props.ts';
import { dynMesh } from './kitA.ts';
import { PARK } from './kitB.ts';

const pi = Math.PI;
const iron = { color: 0x515a52, layer: T.METAL, uvScale: 0.80, col: false };
const copper = { ...iron, color: 0x97815f, layer: T.BRASS };
const green = { ...iron, color: 0x67786b };
const oak = { color: 0x8c7558, layer: T.TIMBER, uvScale: 0.80, col: false };
const stone = { color: 0xa59c85, layer: T.FREESTONE, uvScale: 0.78, col: true };
const porcelain = { color: 0xccc0a3, layer: T.FLAT, col: false };
const bays = [-1.16, 0, 1.16];
const dialHeight = 2.98;
const dialZ = -0.62;

function plate(g: Geo, label: string, width: number, height: number, cell: number, back = false) {
  g.box(width, height, 0.09, { ...green, bevel: 0.035 });
  g.box(width - 0.08, height - 0.07, 0.015, { ...porcelain, at: [0, 0, 0.049] });
  g.push().translate(0, 0, 0.060);
  pixelText(g, label, cell, { color: 0x383e35, depth: 0.010 });
  g.pop();
  if (back) {
    g.push().translate(0, 0, -0.052).rotateY(pi);
    pixelText(g, label, cell, { color: 0xdfd2ad, depth: 0.010 });
    g.pop();
  }
  for (const x of [-1, 1]) for (const y of [-1, 1])
    g.cyl(0.022, 0.022, 0.022, 6, { ...copper, at: [x * (width / 2 - 0.074), y * (height / 2 - 0.065), 0.061], rot: [pi / 2, 0, 0] });
}

/** The two bus bars carry the three cradles. Each tail fits the lower shoe and
 * each board leans against an insulated contact on the upper bar. */
export function chargingRack(g: Geo) {
  for (const x of [-1.65, 0, 1.65]) {
    g.box(x ? 0.92 : 2.35, 0.20, 1.16, { ...stone, at: [x, 0.10, 0], bevel: 0.031 });
  }
  for (const x of [-1.89, 1.89]) {
    g.box(0.46, 0.15, 0.58, { ...iron, at: [x, 0.28, -0.20], bevel: 0.027 });
    g.box(0.23, 2.42, 0.25, { ...oak, at: [x, 1.50, -0.20], col: true });
    g.box(0.28, 0.41, 0.32, { ...iron, at: [x, 0.50, -0.20] });
    g.beam([x, 2.08, -0.20], [x, 2.65, 0.41], 0.105, 0.125, iron);
    g.beam([x, 2.24, -0.20], [x * 0.71, 2.68, -0.20], 0.113, 0.13, oak);
    for (const z of [-0.39, -0.01]) g.cyl(0.045, 0.045, 0.035, 6, { ...copper, at: [x + Math.sign(x) * 0.14, 0.37, z] });
  }
  g.box(3.93, 0.31, 0.23, { ...oak, at: [0, 0.78, -0.24] });
  g.box(3.93, 0.22, 0.25, { ...oak, at: [0, 1.75, -0.23] });
  for (const y of [1.64, 1.84])
    g.cyl(0.036, 0.036, 3.78, 8, { ...copper, at: [0, y, -0.035], rot: [0, 0, pi / 2] });
  for (const [index, x] of bays.entries()) {
    g.box(0.40, 0.11, 0.54, { ...iron, at: [x, 0.716, -0.094], bevel: 0.03 });
    for (const side of [-1, 1]) {
      g.box(0.052, 0.21, 0.35, { ...copper, at: [x + side * 0.17, 0.80, -0.14], bevel: 0.016 });
      g.cyl(0.065, 0.060, 0.095, 10, { ...porcelain, at: [x + side * 0.14, 1.72, -0.023], rot: [pi / 2, 0, 0] });
    }
    g.box(0.43, 0.16, 0.10, { ...green, at: [x, 0.55, -0.22] });
    g.push().translate(x, 0.55, -0.162);
    pixelText(g, String(index + 1), 0.021, { color: 0xe0d6b8, depth: 0.008 });
    g.pop();
  }
  // Seamed copper hood drains to the rear, clear of the issue rail.
  g.box(4.20, 0.20, 0.25, { ...oak, at: [0, 2.68, -0.2], col: true });
  g.box(4.36, 0.10, 1.34, { ...green, at: [0, 2.77, 0.015], rot: [-0.13, 0, 0], col: true });
  for (const x of [-2.15, -1.40, -0.70, 0, 0.70, 1.40, 2.15])
    g.box(0.038, 0.048, 1.35, { ...copper, at: [x, 2.833, 0.015], rot: [-0.13, 0, 0] });
  for (const x of [-1.42, 1.42])
    g.beam([x, 2.68, -0.20], [x, 2.72, 0.64], 0.095, 0.095, iron);
  for (const x of [-1.16, 1.16]) g.box(0.068, 0.29, 0.081, { ...iron, at: [x, 2.60, 0.54] });
  g.at(0, 2.37, 0.54, 0, () => plate(g, 'BOARD ISSUE', 2.86, 0.40, 0.053, true));
  // Side isolator connects the charge bars to an armoured cable at the sill.
  g.box(0.35, 0.65, 0.27, { ...green, at: [1.84, 1.42, 0.024], bevel: 0.045 });
  g.cyl(0.090, 0.091, 0.045, 12, { ...porcelain, at: [1.84, 1.56, 0.18], rot: [pi / 2, 0, 0] });
  g.box(0.022, 0.076, 0.014, { ...iron, at: [1.85, 1.58, 0.209], rot: [0, 0, -0.63] });
  g.tube([[1.84, 1.13, 0], [1.84, 0.44, 0], [1.73, 0.29, 0], [1.73, 0.20, -0.14]], 0.040, 8, { ...iron, curve: false });
}

function dialFace(g: Geo) {
  g.cyl(0.895, 0.895, 0.055, 48, { ...porcelain, rot: [pi / 2, 0, 0] });
  g.torus(0.907, 0.046, 6, 48, { ...copper, at: [0, 0, 0.028] });
  g.torus(0.640, 0.009, 4, 48, { ...copper, at: [0, 0, 0.036] });
  for (let sec = 0; sec < 60; sec++) {
    const a = sec * pi / 30, major = sec % 5 === 0, len = major ? 0.14 : 0.057;
    const r = 0.85 - len / 2;
    g.box(major ? 0.044 : 0.016, len, 0.016, { ...iron, at: [r * Math.sin(a), r * Math.cos(a), 0.036], rot: [0, 0, -a] });
  }
  for (const [n, x, y] of [['60', 0, 0.535], ['15', 0.51, 0], ['30', 0, -0.51], ['45', -0.51, 0]] as const) {
    g.push().translate(x, y, 0.046); pixelText(g, n, 0.040, { color: 0x394036, depth: 0.012 }); g.pop();
  }
}

/** The drum and detent are on the original console. The double-faced dial is
 * carried on its own stone cheeks directly behind the operator. */
export function timingStand(g: Geo) {
  for (const x of [-0.92, 0.92]) {
    g.box(0.53, 0.18, 0.74, { ...stone, at: [x, 0.09, dialZ], bevel: 0.025 });
    for (let j = 0; j < 4; j++) {
      const width = 0.45 - j * 0.019;
      g.box(width, 0.28, 0.57 - j * 0.021, { ...stone, at: [x, 0.33 + j * 0.29, dialZ], color: j % 2 ? 0xa49b85 : 0xb3a78e, bevel: 0.020 });
    }
    g.box(0.49, 0.14, 0.64, { ...stone, at: [x, 1.41, dialZ], bevel: 0.024 });
    g.box(0.29, 1.39, 0.34, { ...green, at: [x, 2.14, dialZ], col: true, bevel: 0.033 });
    for (const y of [1.56, 2.63])
      g.box(0.37, 0.12, 0.44, { ...copper, at: [x, y, dialZ], bevel: 0.021 });
  }
  g.box(2.25, 0.25, 0.47, { ...green, at: [0, 2.15, dialZ], col: true, bevel: 0.039 });
  g.cyl(0.994, 1.035, 0.62, 48, { ...green, at: [0, dialHeight, dialZ], rot: [pi / 2, 0, 0], col: true });
  for (const side of [-1, 1])
    g.at(0, dialHeight, dialZ + side * 0.335, side > 0 ? 0 : pi, () => dialFace(g));
  for (const side of [-1, 1]) {
    const z = dialZ + side * 0.27;
    for (const x of [-0.72, 0.72]) g.box(0.065, 0.35, 0.10, { ...iron, at: [x, 2.03, z] });
    g.at(0, 1.86, z, side > 0 ? 0 : pi, () => plate(g, 'TRICK SESSION', 2.32, 0.39, 0.039));
  }
  g.cyl(0.38, 0.54, 0.16, 12, { ...stone, at: [0, 0.080, 0.38] });
  g.cyl(0.18, 0.31, 0.72, 10, { ...green, at: [0, 0.51, 0.38], col: true });
  for (const [y, rad] of [[0.22, 0.30], [0.84, 0.23]])
    g.cyl(rad, rad, 0.075, 12, { ...copper, at: [0, y, 0.38] });
  g.push().translate(0, 1.04, 0.38).rotateX(-0.18);
  g.box(0.86, 0.29, 0.58, { ...green, bevel: 0.045, col: true });
  for (const side of [-1, 1])
    g.box(0.14, 0.25, 0.36, { ...copper, at: [side * 0.265, 0.22, -0.008], bevel: 0.034 });
  g.cyl(0.084, 0.084, 0.80, 10, { ...iron, at: [0, 0.25, 0], rot: [0, 0, pi / 2] });
  g.pop();
  g.at(0, 0.98, 0.68, 0, () => plate(g, '60 SEC', 0.67, 0.20, 0.023));
}

export function boardShopMechanism(game: Game, duration: number) {
  const { rack, console: stand, base } = PARK;
  const display = new THREE.Group();
  display.position.set(rack.x, base, rack.z);
  if (hasModel('board')) for (const x of bays) {
    const board = makeHoverboard();
    board.root.position.set(x, 1.345, -0.020);
    board.root.rotation.x = -1.285;
    // The left cradle faces out for inspection of the opposite grip surface.
    if (x < 0) board.root.rotateZ(pi);
    board.update(0, 0);
    display.add(board.root);
  }
  game.scene.add(display);
  const unit = new THREE.Group();
  unit.position.set(stand.x, base, stand.z);
  const hand = dynMesh(g => {
    g.beam([0, -0.17, 0], [0, 0.55, 0], 0.067, 0.048, iron);
    g.beam([0, 0.52, 0], [0, 0.77, 0], 0.030, 0.040, iron);
    g.cyl(0.082, 0.082, 0.085, 12, { ...copper, rot: [pi / 2, 0, 0] });
  });
  hand.position.set(0, dialHeight, dialZ + 0.407);
  const rear = hand.clone();
  rear.position.z = dialZ - 0.407;
  rear.rotation.y = pi;
  const lever = dynMesh(g => {
    for (const side of [-1, 1])
      g.beam([side * 0.16, 0, 0], [side * 0.16, 0.37, 0.15], 0.058, 0.061, copper);
    g.cyl(0.066, 0.066, 0.47, 10, { ...oak, at: [0, 0.37, 0.15], rot: [0, 0, pi / 2] });
  });
  lever.position.set(0, 1.285, 0.336);
  unit.add(hand, rear, lever);
  game.scene.add(unit);
  game.addSystem({ update() {
    const nearby = !game.interior && game.player.pos.distanceToSquared(display.position) < 100 * 100;
    display.visible = unit.visible = nearby;
    if (nearby && display.children[1]) display.children[1].visible = game.player.mode?.name !== 'board';
  } });
  return (seconds: number, running: boolean) => {
    const a = (1 - Math.max(0, seconds) / duration) * pi * 2;
    hand.rotation.z = rear.rotation.z = -a;
    lever.rotation.x = running ? 0.64 : -0.34;
  };
}
