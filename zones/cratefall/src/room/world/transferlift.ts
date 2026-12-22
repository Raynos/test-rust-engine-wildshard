import * as THREE from 'three';
import type { RAPIER } from '../core/physics.ts';
import { Geo } from '../gfx/geo.ts';
import { addGlow } from '../gfx/lighting.ts';
import type { Glow } from '../gfx/lighting.ts';
import { worldMat } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import type { Game } from '../../cuts/types.ts';

const iron = { color: 0x67665e, layer: T.FLAT } as const;
const brass = { color: 0xb49b71, layer: T.BRASS, uvScale: 0.19 } as const;
const oak = { color: 0x997554, layer: T.PLANKS, uvScale: 0.42 } as const;
const stone = { color: 0xc6bba5, layer: T.FREESTONE, uvScale: 0.39 } as const;
const half = 1.6,
  panelWidth = half / 2;

// Travellers board from local +Z. The rear panel and the intake grilles are part of
// the car; the two paired landing gates fold inward alongside the car when called.
function stationShell() {
  const g = new Geo();
  const lintel = 3.2;
  g.box(4.7, 0.18, 2.71, { at: [0, -0.035, -0.99], ...stone, bevel: 0.045 });
  g.box(3.38, 0.08, 2.26, { at: [0, 0.055, -1.07], ...iron });
  for (let i = 0; i < 13; i++) g.box(0.235, 0.034, 2.13, { at: [(i - 6) * 0.25, 0.108, -1.07], ...oak, bevel: 0.005 });
  g.box(3.36, 0.09, 0.2, { at: [0, 0.073, 0.11], ...brass });
  for (const side of [-1, 1]) {
    const x = side * 2.01;
    g.box(0.83, 4.01, 2.4, { at: [x, 2, -1.04], color: 0x766d5c, layer: T.BRICK, uvScale: 0.27 });
    for (let i = 0; i < 7; i++) {
      const w = i === 0 ? 0.98 : i === 6 ? 0.94 : 0.84;
      g.box(w, 0.442, 0.71, {
        at: [x, 0.25 + i * 0.46, -0.016],
        ...stone,
        color: [0xb8ac94, 0xc9bfaa, 0xbcb39f][(i + (side + 1)) % 3],
        bevel: 0.034,
      });
    }
    g.box(0.96, 0.14, 0.83, { at: [x, lintel, 0.006], ...stone, bevel: 0.025 });
    g.box(0.14, 2.95, 0.19, { at: [side * (half + 0.044), 1.58, 0], ...iron });
    g.box(0.14, 3.11, 2.21, { at: [side * 1.66, 1.65, -1.12], ...oak });
    for (const z of [-1.87, -0.58]) {
      g.box(0.22, 0.09, 0.12, { at: [side * 1.54, 1.06, z], ...iron });
    }
    g.cyl(0.04, 0.04, 1.57, 10, { at: [side * 1.45, 1.08, -1.21], rot: [Math.PI / 2, 0, 0], ...brass });
    g.box(0.15, 3.52, 0.16, { at: [side * 1.57, 1.85, -2.12], ...iron });
    // A caged oil lamp with a wall bracket; the glass is the only luminous surface.
    g.box(0.19, 0.33, 0.07, { at: [x, 2.46, 0.37], ...iron });
    g.box(0.09, 0.095, 0.32, { at: [x, 2.55, 0.51], ...iron });
    const z = 0.64;
    g.cyl(0.12, 0.2, 0.15, 8, { at: [x, 2.51, z], ...iron });
    g.cyl(0.145, 0.12, 0.28, 8, { at: [x, 2.3, z], color: 0xe0bd86, emit: 1.1 });
    g.cyl(0.13, 0.09, 0.08, 8, { at: [x, 2.118, z], ...brass });
    for (const dx of [-0.105, 0.105]) g.box(0.024, 0.31, 0.05, { at: [x + dx, 2.3, z + 0.085], ...iron });
  }
  // Mortared wedge stones bear on the pier capitals. Individual geometry keeps
  // the intrados continuous and gives the arch its own depth at oblique angles.
  for (let i = 0; i < 13; i++) {
    const a = (i * Math.PI) / 13 + 0.004,
      b = ((i + 1) * Math.PI) / 13 - 0.004;
    const key = i === 6;
    const shape = new THREE.Shape();
    function spot(t: number, outer: boolean) {
      return [(outer ? 2.46 : 1.62) * Math.cos(t), lintel + (outer ? (key ? 1.73 : 1.57) : 1.11) * Math.sin(t)];
    }
    const [p, q, r, s] = [spot(a, false), spot(a, true), spot(b, true), spot(b, false)];
    shape.moveTo(p[0], p[1]);
    shape.lineTo(q[0], q[1]);
    shape.lineTo(r[0], r[1]);
    shape.lineTo(s[0], s[1]);
    shape.closePath();
    const wedge = new THREE.ExtrudeGeometry(shape, { depth: 0.65, bevelEnabled: false });
    g.add(wedge, {
      at: [0, 0, -0.32],
      ...stone,
      color: key ? 0xc8b89c : [0xb4a993, 0xc3b8a2, 0xb9ad97][i % 3],
      grad: 0.94,
    });
    wedge.dispose();
  }
  // The station name is screwed to a board spanning the two masonry capitals.
  g.box(4.0, 0.78, 0.14, { at: [0, 3.54, 0.22], color: 0x544c3c, layer: T.TIMBER, bevel: 0.035 });
  // The car is visible through the open doors. At the rear a tool rail, timber
  // lining and the vent above the seat give depth in both sunlight and mine light.
  g.box(3.4, 3.91, 0.16, { at: [0, 2.04, -2.22], color: 0xaea893, layer: T.PLASTER, uvScale: 0.3 });
  for (let i = 0; i < 12; i++) {
    // Each stave takes a long strip along a single photographed board. Orient
    // the grain along the wood fibre, with the end joints at the rail.
    const stave = new THREE.BoxGeometry(0.259, 2.04, 0.061);
    const pos = stave.getAttribute('position'),
      uv = stave.getAttribute('uv');
    for (let j = 0; j < pos.count; j++) {
      uv.setXY(j, pos.getY(j) * 0.39 + i * 0.213, 0.05 + (i % 6) / 6 + pos.getX(j) * 0.26);
    }
    g.add(stave, {
      at: [(i - 5.5) * 0.276, 1.14, -2.1],
      layer: T.PLANKS,
      color: i % 3 ? 0xb9a185 : 0xaf967b,
      uv: 'fit',
    });
    stave.dispose();
  }
  for (const y of [0.24, 2.16, 3.27]) g.box(3.3, 0.105, 0.13, { at: [0, y, -2.07], ...brass });
  for (let i = 0; i < 12; i++) g.box(0.046, 0.84, 0.072, { at: [(i - 5.5) * 0.247, 2.71, -2.1], ...iron });
  g.box(2.4, 0.11, 0.39, { at: [0, 0.63, -1.87], ...oak, bevel: 0.027 });
  for (const x of [-0.93, 0.93]) g.box(0.1, 0.49, 0.13, { at: [x, 0.35, -1.77], ...iron });
  // Fixed light and reflector above the bench, with the supply conduit entering the car roof.
  g.cyl(0.026, 0.026, 0.47, 8, { at: [0, 3.06, -2.02], ...brass });
  g.box(0.68, 0.24, 0.1, { at: [0, 2.84, -2.0], ...iron, bevel: 0.036 });
  g.box(0.51, 0.13, 0.067, { at: [0, 2.83, -1.925], color: 0xffd69e, emit: 1.05, bevel: 0.03 });
  g.box(0.76, 0.053, 0.24, { at: [0, 2.99, -1.97], ...brass, bevel: 0.015 });
  g.box(3.41, 0.15, 2.24, { at: [0, 3.42, -1.13], ...iron });
  g.box(3.45, 0.16, 0.25, { at: [0, 3.1, -0.015], ...brass, bevel: 0.02 });
  g.box(3.42, 0.23, 0.22, { at: [0, 2.96, -0.016], ...iron });
  // A weather hood covers the cab. Its overlapping rolled seams follow the roof pitch.
  g.box(4.88, 0.15, 2.39, { at: [0, 4.17, -1.14], rot: [-0.13, 0, 0], ...iron });
  for (const x of [-2.16, -1.44, -0.72, 0, 0.72, 1.44, 2.16])
    g.box(0.046, 0.09, 2.38, { at: [x, 4.27, -1.14], rot: [-0.13, 0, 0], ...iron });
  return g.mesh(worldMat());
}

function gatePanel(side: number, handle: boolean) {
  const g = new Geo(),
    direction = -side,
    across = (direction * panelWidth) / 2;
  for (const x of [direction * 0.023, direction * (panelWidth - 0.023)])
    g.box(0.046, 2.72, 0.065, { at: [x, 1.49, 0], ...iron });
  for (const y of [0.15, 0.54, 2.23, 2.84]) g.box(panelWidth, 0.055, 0.075, { at: [across, y, 0], ...iron });
  g.box(panelWidth - 0.07, 0.32, 0.045, { at: [across, 0.345, -0.006], color: 0x4b564e, layer: T.PANEL });
  for (let i = 1; i <= 4; i++)
    g.cyl(0.014, 0.014, 2.27, 6, { at: [(direction * panelWidth * i) / 5, 1.68, 0], ...brass });
  for (const y of [0.48, 1.55, 2.58]) g.cyl(0.042, 0.042, 0.19, 8, { at: [0, y, 0], ...brass });
  if (handle) {
    for (const y of [1.01, 1.31])
      g.box(0.045, 0.045, 0.14, { at: [direction * (panelWidth - 0.09), y, 0.06], ...brass });
    g.cyl(0.025, 0.025, 0.34, 8, { at: [direction * (panelWidth - 0.09), 1.16, 0.13], ...brass });
  }
  return g.mesh(worldMat());
}

const shells = new Map<string, THREE.Mesh>();
function reusable(name: string, make: () => THREE.Mesh) {
  let mesh = shells.get(name);
  if (!mesh) {
    mesh = make();
    shells.set(name, mesh);
  }
  return mesh.clone();
}

function stationSign(title: string, sub: string, works: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 160;
  const c = canvas.getContext('2d')!;
  c.fillStyle = works ? '#563b30' : '#364b49';
  c.fillRect(0, 0, 768, 160);
  c.strokeStyle = '#bba47b';
  c.lineWidth = 4;
  c.strokeRect(7, 7, 754, 146);
  c.textAlign = 'center';
  c.fillStyle = '#e5d6b7';
  c.font = 'bold 52px Georgia, serif';
  c.fillText(title, 384, 78, 710);
  c.font = 'bold 25px Georgia, serif';
  c.fillText(sub, 384, 124, 680);
  for (const x of [21, 747])
    for (const y of [22, 138]) {
      c.beginPath();
      c.arc(x, y, 4, 0, Math.PI * 2);
      c.fill();
    }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 0.708),
    new THREE.MeshStandardMaterial({
      map,
      roughness: 0.69,
      metalness: 0.12,
      emissiveMap: map,
      emissive: 0xffffff,
      emissiveIntensity: 0.12,
    }),
  );
}

export class TransferLift {
  readonly root = new THREE.Group();
  private leaves: Array<{ side: number; outer: THREE.Object3D; inner: THREE.Object3D }> = [];
  private frame: RAPIER.Collider[] = [];
  private barrier?: RAPIER.Collider;
  private carLight: Glow;
  open = -1;
  private game: Game;
  private yaw: number;
  private scale: number;
  constructor(
    game: Game,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    yaw: number,
    scale: number,
    title: string,
    sub: string,
    works: boolean,
    initial: number,
    landed = true,
  ) { this.game = game; this.yaw = yaw; this.scale = scale;
    const root = this.root;
    root.name = 'Transfer lift · ' + title;
    root.position.set(x, y, z);
    root.rotation.y = yaw;
    root.scale.setScalar(scale);
    parent.add(root);
    root.add(reusable('housing', stationShell));
    const sign = reusable('sign ' + title + sub, () => stationSign(title, sub, works));
    sign.position.set(0, 3.54, 0.344);
    root.add(sign);
    for (const side of [-1, 1]) {
      const outer = reusable('landing ' + side, () => gatePanel(side, false));
      const inner = reusable('leading ' + side, () => gatePanel(side, true));
      outer.position.set(side * half, 0, 0.15);
      inner.position.x = -side * panelWidth;
      outer.add(inner);
      root.add(outer);
      this.leaves.push({ side, outer, inner });
    }
    this.carLight = addGlow(0, 0, 0, 0xf3c490, { size: 0.21, reach: 4.6 * scale, power: 1.4, on: false });
    this.setOpen(initial);
    if (landed) this.land(true);
  }
  private box(x: number, y: number, z: number, w: number, h: number, d: number) {
    const centre = this.root.localToWorld(new THREE.Vector3(x, y, z)),
      s = this.scale * 0.5;
    return this.game.physics.toggle(this.game.physics.addBox(centre.x, centre.y, centre.z, w * s, h * s, d * s, this.yaw));
  }
  land(on: boolean) {
    if (on === !!this.frame.length) return;
    this.carLight.on = on;
    if (on) {
      const source = this.root.localToWorld(new THREE.Vector3(0, 2.83, -1.83));
      this.carLight.x = source.x;
      this.carLight.y = source.y;
      this.carLight.z = source.z;
      this.frame.push(this.box(0, 0, -0.99, 4.7, 0.18, 2.71), this.box(0, 1.9, -2.21, 3.46, 3.8, 0.18));
      this.frame.push(this.box(0, 0.31, -1.87, 2.4, 0.73, 0.39));
      for (const side of [-1, 1]) this.frame.push(this.box(side * 2.01, 1.76, -1.04, 0.84, 3.52, 2.4));
    } else {
      for (const col of this.frame) this.game.physics.remove(col);
      this.frame.length = 0;
    }
    this.syncGate();
  }
  private syncGate() {
    const shut = this.frame.length > 0 && this.open < 0.66;
    if (shut && !this.barrier) this.barrier = this.box(0, 1.5, 0.15, 3.2, 2.8, 0.1);
    if (!shut && this.barrier) {
      this.game.physics.remove(this.barrier);
      this.barrier = undefined;
    }
  }
  setOpen(value: number) {
    if (this.open === value) return;
    this.open = value;
    const angle = value * (2 - value) * Math.PI * 0.47;
    for (const { side, outer, inner } of this.leaves) {
      outer.rotation.y = -side * angle;
      inner.rotation.y = 2 * side * angle;
    }
    this.syncGate();
  }
}
