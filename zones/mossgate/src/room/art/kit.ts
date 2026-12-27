import { oakLeafPigment } from '../world/oak-crown.ts';
// The building kit: cottages, walls, braziers, carts... everything hand-placed.
// Props are merged into a few big meshes per PropSet (stone, wood, leaf, glow).
import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';
import type { Rng } from '../core/math.ts';
import { castShadow } from '../../cuts/engine.ts';
import { glow, toon } from '../render/toon.ts';
import { Geo } from './geo.ts';
import { aside, either, travel } from '../../travel.ts';
import { roofGarden, turfPigment } from './roof-garden.ts';
import { innDoorBay } from './inn-portal.ts';
import { dryStoneBay } from './field-wall.ts';

/** A colour made lighter or darker by a factor (sRGB hex in and out). */
function shadeHex(c: number, k: number): number {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return (f((c >> 16) & 255) << 16) | (f((c >> 8) & 255) << 8) | f(c & 255);
}

export type Collider =
  | { type: 'box'; x: number; y: number; z: number; hx: number; hy: number; hz: number; ry: number }
  | { type: 'cyl'; x: number; y: number; z: number; r: number; hh: number }
  /** a walkable slab: its top face runs from A to B along the centre line, `hw` to each side, `thick` deep */
  | { type: 'ramp'; ax: number; ay: number; az: number; bx: number; by: number; bz: number; hw: number; thick: number };

export interface Spot { x: number; y: number; z: number; ry: number; }

let _mats: { stone: THREE.Material; wood: THREE.Material; leaf: THREE.Material; glow: THREE.Material } | null = null;
let _bare: THREE.Material | null = null;
function mats() {
  if (!_mats) {
    _mats = {
      stone: toon({ vertexColors: true, moss: 0.75, mossColor: 0x5a8a3c, mottle: 0.45, cracks: true, course: true }),
      wood: toon({ vertexColors: true, mottle: 0.3, grain: true }),
      leaf: toon({ vertexColors: true, wind: 0.12, rim: 0.15, dabs: true }),
      glow: glow(0xffffff, 2.4, { vertexColors: true }),
    };
  }
  return _mats;
}

const WHITE = new THREE.Color(1, 1, 1);

export class PropSet {
  readonly stone = new Geo();
  readonly wood = new Geo();
  readonly oldOak = new Geo();
  readonly turf = new Geo();
  readonly leaf = new Geo();
  readonly glowG = new Geo();
  /** Painted as leaf is, but casts no shadow: for what hangs in the air (a ring over a tarn would lay a dark ring on it). */
  readonly air = new Geo();
  readonly colliders: Collider[] = [];
  readonly spots = new Map<string, Spot>();
  private m = new THREE.Matrix4();
  private yaw = 0;
  private stack: { m: THREE.Matrix4; yaw: number }[] = [];
  constructor() { this.oldOak.stamping = true; }
  private geos = [this.stone, this.wood, this.leaf, this.glowG, this.air, this.oldOak, this.turf];

  /** Run `fn` with everything placed at (x,y,z), turned by ry, scaled by s. */
  at(x: number, y: number, z: number, ry: number, s: number, fn: () => void): void {
    // travel: what the room set beside its narrow road steps out to the wide one's side, onto the land there
    if (travel.on && travel.height && this.stack.length === 0 && y > travel.height(x, z) - 4) {
      const [ax, az] = aside(x, z);
      if (ax !== x || az !== z) { y += travel.height(ax, az) - travel.height(x, z); x = ax; z = az; }
    }
    this.stack.push({ m: this.m.clone(), yaw: this.yaw });
    for (const g of this.geos) g.push().move(x, y, z).rot(0, ry, 0).scale(s);
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(_up, ry), new THREE.Vector3(s, s, s)));
    this.yaw += ry;
    fn();
    for (const g of this.geos) g.pop();
    const top = this.stack.pop()!;
    this.m = top.m; this.yaw = top.yaw;
  }

  /**
   * Something the room makes anew each time, of which a few do. The first `keep` of a kind are kept as they are; each later one becomes a copy of the
   * kept one nearest to it in width and height, stretched to its own. It is still built first, so that the room's dice and its solid shapes stay the same.
   */
  like(kind: string, keep: number, wide: number, high: number, fn: () => void): void {
    if (!PropSet.sharing) { fn(); return; }
    const marks = this.geos.map((g) => g.mark()); fn();
    const parts = this.geos.map((g, i) => g.take(marks[i])), all = PropSet.kept.get(kind) ?? []; PropSet.kept.set(kind, all);
    const off = (o: { wide: number; high: number }): number => Math.abs(Math.log(wide / o.wide)) + Math.abs(Math.log(high / o.high)) + Math.abs(Math.log(wide / o.wide * o.high / high));
    let as = all.length ? all.reduce((a, b) => off(b) < off(a) ? b : a) : null;
    if (!as || all.length < keep && off(as) > .05) all.push((as = { name: `${kind} ${all.length}`, wide, high, made: parts.map((p, i) => p && { build: () => p.build({ grain: this.geos[i] === this.wood, course: this.geos[i] === this.stone }), g: null as THREE.BufferGeometry | null }) }));
    this.geos.forEach((g, i) => { const m = as!.made[i]; if (!m) return; g.push().scale(wide / as!.wide, high / as!.high, wide / as!.wide); g.stamp(as!.name, WHITE, () => (m.g ??= m.build())); g.pop(); });
  }
  static sharing = true;
  static readonly kept = new Map<string, { name: string; wide: number; high: number; made: ({ build: () => THREE.BufferGeometry; g: THREE.BufferGeometry | null } | null)[] }[]>();

  /** Resolve a light or attachment in the same placement transform as the mesh. */
  world(x: number, y: number, z: number): THREE.Vector3 { return new THREE.Vector3(x, y, z).applyMatrix4(this.m); }
  private scaleNow(): number { return Math.hypot(this.m.elements[0], this.m.elements[1], this.m.elements[2]); }

  box(x: number, y: number, z: number, hx: number, hy: number, hz: number, ry = 0): void {
    const p = this.world(x, y, z), s = this.scaleNow();
    this.colliders.push({ type: 'box', x: p.x, y: p.y, z: p.z, hx: hx * s, hy: hy * s, hz: hz * s, ry: this.yaw + ry });
  }
  cyl(x: number, y: number, z: number, r: number, hh: number): void {
    const p = this.world(x, y, z), s = this.scaleNow();
    this.colliders.push({ type: 'cyl', x: p.x, y: p.y, z: p.z, r: r * s, hh: hh * s });
  }
  /** A sloping (or level) walkway collider from A to B: stairs, ramps, gangplanks, bridges. */
  ramp(ax: number, ay: number, az: number, bx: number, by: number, bz: number, hw: number, thick = 0.3): void {
    const a = this.world(ax, ay, az), b = this.world(bx, by, bz), s = this.scaleNow();
    this.colliders.push({ type: 'ramp', ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, hw: hw * s, thick: thick * s });
  }
  spot(name: string, x: number, y: number, z: number, ry = 0): void {
    const p = this.world(x, y, z);
    this.spots.set(name, { x: p.x, y: p.y, z: p.z, ry: this.yaw + ry });
  }

  /** `bare`: stone with no moss on it (under the hills, indoors). */
  /** `cell` > 0 cuts the set into square tiles that many metres wide, so only the tiles in view are drawn. */
  build(name: string, bare = false, cell = 0): THREE.Group {
    const g = new THREE.Group();
    g.name = name;
    const m = bare ? { ...mats(), stone: (_bare ??= toon({ vertexColors: true, mottle: 0.45, cracks: true })) } : mats();
    const add = (geo: Geo, mat: THREE.Material, shadow: boolean) => {
      const same = new Map<string, Geo['stamps']>(); for (const s of geo.stamps) same.set(s.name, [...(same.get(s.name) ?? []), s]);
      for (const [name, all] of same) { const copies = new THREE.InstancedMesh(all[0].make(), mat, all.length); copies.name = name; all.forEach((s, i) => { copies.setMatrixAt(i, s.at); copies.setColorAt(i, s.tint); }); if (shadow) castShadow(copies); g.add(copies); }
      if (!geo.vertexCount) return;
      const bo = { grain: geo === this.wood, course: geo === this.stone };
      for (const part of cell > 0 ? splitByCell(geo.build(bo), cell) : [geo.build(bo)]) {
        const mesh = new THREE.Mesh(part, mat);
        mesh.matrixAutoUpdate = false;
        if (shadow) castShadow(mesh);
        g.add(mesh);
      }
    };
    add(this.stone, m.stone, true);
    add(this.wood, m.wood, true);
    add(this.leaf, m.leaf, true);
    if (this.oldOak.vertexCount || this.oldOak.stamps.length) {
      if (!oldOakMaterial) {
        oldOakMaterial = toon({ vertexColors: true, wind: 0.12, rim: 0.10 });
        oldOakMaterial.defines.OAK_FOLIAGE = '';
        oldOakMaterial.defines.ANCIENT_CROWN = '';
        oldOakMaterial.uniforms.uOakPigment = { value: oakLeafPigment() };
      }
      add(this.oldOak, oldOakMaterial, true);
    }
    if (this.turf.vertexCount || this.turf.stamps.length) {
      if (!turfMaterial) {
        turfMaterial=toon({vertexColors:true,rim:.10});
        turfMaterial.defines.ROOF_TURF='';
        turfMaterial.uniforms.uTurfPigment={value:turfPigment()};
      }
      add(this.turf,turfMaterial,true);
    }
    add(this.glowG, m.glow, false);
    add(this.air, m.leaf, false);
    return g;
  }
}
let turfMaterial: THREE.ShaderMaterial | undefined;
let oldOakMaterial: THREE.ShaderMaterial | undefined;
const _up = new THREE.Vector3(0, 1, 0);

/** Cut a merged geometry into one geometry per `cell`-metre tile (by triangle centre), keeping every attribute. */
export function splitByCell(geo: THREE.BufferGeometry, cell: number): THREE.BufferGeometry[] {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute, idx = geo.index;
  const tris = (idx ? idx.count : pos.count) / 3;
  const buckets = new Map<number, number[]>();
  for (let t = 0; t < tris; t++) {
    const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const key = (Math.floor(cx / cell) + 2048) * 4096 + Math.floor(cz / cell) + 2048;
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    list.push(a, b, c);
  }
  if (buckets.size <= 1) { geo.computeBoundingSphere(); return [geo]; }
  const names = Object.keys(geo.attributes), out: THREE.BufferGeometry[] = [];
  for (const list of buckets.values()) {
    const remap = new Map<number, number>(), order: number[] = [], index = new Uint32Array(list.length);
    for (let i = 0; i < list.length; i++) {
      let v = remap.get(list[i]);
      if (v === undefined) { v = order.length; remap.set(list[i], v); order.push(list[i]); }
      index[i] = v;
    }
    const part = new THREE.BufferGeometry();
    for (const name of names) {
      const src = geo.getAttribute(name) as THREE.BufferAttribute, n = src.itemSize, from = src.array as unknown as ArrayLike<number>;
      const to = new (src.array.constructor as new (len: number) => THREE.TypedArray)(order.length * n);
      for (let i = 0; i < order.length; i++) for (let k = 0; k < n; k++) to[i * n + k] = from[order[i] * n + k];
      part.setAttribute(name, new THREE.BufferAttribute(to, n, src.normalized));
    }
    part.setIndex(order.length > 65535 ? new THREE.BufferAttribute(index, 1) : new THREE.BufferAttribute(new Uint16Array(index), 1));
    part.computeBoundingSphere();
    part.computeBoundingBox();
    out.push(part);
  }
  geo.dispose();
  return out;
}

// palette
export const C = {
  stone: 0x8f8d80, stoneDark: 0x6e6f68, stoneLight: 0xb0ab98, slate: 0x5d6570,
  plaster: 0xeadfc6, plasterWarm: 0xf0d9b0, plasterShade: 0xcdbf9f,
  timber: 0x4f3826, timberLight: 0x7a5a3c, plank: 0x93704a, plankLight: 0xb08b5e,
  turf: 0x4f9038, turfLight: 0x93c552, thatch: 0xc9a85a,
  // a roof is old thatch gone to moss: deep moss at the eaves, weathered straw at the ridge, so it never reads as
  // one more piece of the hill behind it
  roofMoss: 0x3f8058, roofStraw: 0xd2b76a,
  iron: 0x4d515e, brass: 0xd0a444, rope: 0xb99a66, cloth: 0xc9493a, clothBlue: 0x3f6fae, clothGold: 0xe2b23c, clothGreen: 0x4d8a4a,
  glowWarm: 0xffc66e, glowHot: 0xffe6a8, coal: 0x2a2523,
};

/** A dressed block with clipped corners and a narrower top catching the sun. */
export function hewnStone(g: Geo, x: number, y: number, z: number, w: number, h: number, d: number, shade: number, light: number, yaw = 0): void {
  const cut = Math.min(w * 0.17, h * 0.18, d * 0.19);
  const pos: number[] = [], idx: number[] = [];
  for (const [lift, inset] of [[0, cut * 0.38], [cut * 0.44, 0], [h - cut * 0.66, 0], [h, cut * 0.66]]) {
    const a = w / 2 - inset, b = d / 2 - inset;
    for (const [sx, sz] of [[a-cut,b],[a,b-cut],[a,-b+cut],[a-cut,-b],[-a+cut,-b],[-a,-b+cut],[-a,b-cut],[-a+cut,b]]) pos.push(sx,lift,sz);
  }
  for (let i=0; i<8; i++) {
    const j=(i+1)%8;
    for(let ring=0; ring<3; ring++) {
      const a=ring*8;
      idx.push(a+i,a+j,a+8+i, a+j,a+8+j,a+8+i);
    }
    if(i>0 && i<7) idx.push(0,i+1,i, 24,24+i,25+i);
  }
  const shape=new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  shape.setIndex(idx);
  g.push().move(x,y,z).rot(0,yaw,0);
  g.add(shape,{color:shade,colorTop:light,plain:true,flat:true});
  g.pop();
}

// ---------------------------------------------------------------- roofs
/** Half-ellipse turf roof, ridge along X. Returns geometry centred on the ridge line's midpoint at eave height. */
function roofSag(x: number, length: number, seed: number): number {
  const t = 2 * x / length;
  return -(0.19 + 0.012 * (seed % 9)) * (1 - t*t) * (1 + 0.27 * Math.sin(t*4 + seed));
}

/** Shallow arches carry the eave across the window bays. The ridge stays on
 * its original rafters, and the springing vanishes into the gable boards. */
function eaveLift(x: number, angle: number, length: number, seed: number): number {
  const u = x / length;
  const bays = length > 10 ? 3 : length > 6 ? 2 : 1;
  const spring = Math.cos(Math.PI * 2 * (u * bays + 0.12 + (seed % 4) * 0.018));
  const end = Math.min(1, (0.5 - Math.abs(u)) * 12);
  const strength = Math.max(0, 1 - Math.max(0, Math.sin(angle)) * 1.38);
  return (0.05 + spring * 0.24) * Math.max(0, end) * strength * strength;
}

/** Bent rafters make a rising pitch above the eave and meet at a defined ridge. */
function turfProfile(a: number): number {
  const rounded = Math.sin(a);
  if (rounded < 0) return rounded;
  const pitched = 1 - Math.abs(Math.cos(a)) ** 1.12;
  return rounded * 0.80 + pitched * 0.20;
}

function archRoof(len: number, half: number, rise: number, seg = 9, droop = 0.25, inside = false, seed?: number): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  const a0 = -droop, a1 = Math.PI + droop, n = seg + 1;
  const bays = seed === undefined ? 1 : Math.max(4, Math.ceil(len / 1.4));
  for (let e = 0; e <= bays; e++) {
    const x = (e / bays - 0.5) * len;
    const sag = seed === undefined ? 0 : roofSag(x, len, seed);
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg;
      pos.push(x, (seed === undefined ? Math.sin(a) : turfProfile(a)) * rise + sag + (seed === undefined ? 0 : eaveLift(x,a,len,seed)), Math.cos(a) * half);
      if (i === seg || e === bays) continue;
      const k = e*n+i;
      if (inside) idx.push(k, k+1, k+n, k+1, k+n+1, k+n);
      else idx.push(k, k+n, k+1, k+1, k+n, k+n+1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Flat half-ellipse (a gable end) in the YZ plane facing +X. */
function gableFan(half: number, rise: number, seg = 12, profile = turfProfile): THREE.BufferGeometry {
  const pos: number[] = [0, 0, 0], idx: number[] = [];
  for (let i = 0; i <= seg; i++) { const a = (Math.PI * i) / seg; pos.push(0, profile(a) * rise, Math.cos(a) * half); }
  for (let i = 1; i <= seg; i++) idx.push(0, i + 1, i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A curved oak verge sawn to the roof profile, with an exposed lower edge. */
function stableVerge(wood: Geo, x: number, y: number, side: number, half: number, rise: number): void {
  const outline = new THREE.Shape();
  for (let edge = 0; edge < 2; edge++) {
    for (let i = 0; i <= 24; i++) {
      const t = (edge ? 24 - i : i) / 24;
      const a = -.17 + t * (Math.PI + .34);
      const z = Math.cos(a) * (half + (edge ? -.16 : .09));
      const height = turfProfile(a) * rise + (edge ? -.22 : .08);
      if (!edge && !i) outline.moveTo(z, height);
      else outline.lineTo(z, height);
    }
  }
  outline.closePath();
  const verge = new THREE.ExtrudeGeometry(outline, { depth: .22, bevelEnabled: false });
  const at = new THREE.Matrix4().makeRotationY(side * Math.PI / 2).setPosition(x, y, 0);
  wood.add(verge, { color: 0x815b3c, colorTop: 0xb39771, flat: true }, at);
  for (const a of [.27, .89, 1.51, 2.18, 2.83]) {
    const z = Math.cos(a) * (half - .035), height = y + turfProfile(a) * rise - .075;
    wood.cyl(.04, .04, .03, 6, [x + side * .225, height, z, 0, 0, Math.PI / 2],
      { color: 0x514232 });
  }
}

export interface CottageOpts {
  w?: number; d?: number; h?: number; rise?: number;
  wall?: number; doorColor?: number; shutter?: number;
  deepTurf?: boolean;
  chimney?: boolean; seed?: number; windows?: number; doorX?: number; name?: string;
  /** Leave the front open (stable, stall). */
  open?: boolean;
}

/** A turf-roofed cottage. Front (door) faces +Z. Origin on the ground at the centre. */
export function cottage(ps: PropSet, o: CottageOpts = {}): void {
  const w = o.w ?? 6, d = o.d ?? 4.6, wallHeight = o.h ?? 2.4, rise = o.rise ?? 2.0;
  const occupied = !o.open && ['inn', 'ashby', 'teasel'].includes(o.name ?? '');
  const h = wallHeight + (occupied ? (o.name === 'ashby' ? 1.38 : 1.02) : 0);
  const r = mulberry32(o.seed ?? 1);
  const base = 0.45;
  const wall = o.wall ?? C.plaster;
  const S = ps.stone, W = ps.wood, L = ps.leaf, Gl = ps.glowG;
  // footing of rough stones
  const dx = o.doorX ?? -w * 0.12;
  const inn = o.name === 'inn' && !o.open;
  if (inn) innDoorBay(ps,w,d,h,base,dx,wall,wallHeight);
  else S.box(w + 0.45, base + 0.2, d + 0.45, [0, base / 2 - 0.1, 0], { color: C.stoneDark, colorTop: C.stone, lumpy: 0.06, seed: o.seed });
  for (let i = 0; i < 10; i++) {
    const side = i % 2 ? 1 : -1, along = (r() - 0.5) * w;
    S.ico(0.22 + r() * 0.16, 0, [along, 0.12, side * (d / 2 + 0.28), r(), r(), r(), 1, 0.7, 1], { color: C.stone, flat: true, lumpy: 0.05, seed: i });
  }
  // walls
  if (!o.open && !inn) W.box(w, h, d, [0, base + h / 2, 0], { color: C.plasterShade, colorTop: wall, plain: true, speckle: 0.03 });
  else if (o.open) {
    // A low kick wall contains the boars. Above the rail the open bays admit
    // daylight from the side, including when the far gable is out of view.
    const penHeight = h * .52;
    W.box(w, penHeight, .25, [0, base + penHeight / 2, -d / 2 + .12],
      { color: 0xa58e70, colorTop: 0xcdbd9c, plain: true });
    W.box(w, .13, .34, [0, base + penHeight, -d / 2 + .12], { color: C.plankLight });
    for (const end of [-1, 1]) {
      const bays = Math.ceil(d / .30), width = d / bays;
      for (let bay = 0; bay < bays; bay++) {
        W.box(.18, penHeight, width - .011,
          [end * (w / 2 - .11), base + penHeight / 2, -d / 2 + (bay + .5) * width],
          { color: bay % 3 === 0 ? 0x715b43 : 0x836a4e, colorTop: 0xab8e65 });
      }
      W.box(.27, .13, d + .12, [end * (w / 2 - .10), base + penHeight, 0],
        { color: C.timber, colorTop: C.timberLight });
      // A linen windbreak hangs from the end rail. Its gathered outer hem
      // leaves the inner half of the bay open to the working stock pen.
      const railX = end * (w / 2 - .25);
      const railY = base + h - .11;
      const railZ = -d * .22;
      W.limb(railX, railY, railZ - d * .23, railX, railY, railZ + d * .23,
        .05, .05, 6, { color: C.timberLight });
      const cloth = new THREE.PlaneGeometry(d * .42, 1, 12, 6);
      const points = cloth.getAttribute('position');
      for (let i = 0; i < points.count; i++) {
        const across = points.getX(i) / (d * .42) + .5, down = .5 - points.getY(i);
        const fold = Math.cos(across * Math.PI * 8 + down * 1.2);
        const hem = .53 + .81 * (1 - across) + .13 * Math.sin(across * Math.PI * 2);
        const width = (.42 - .12 * down) * d;
        points.setXYZ(i, railX + end * (.044 + .075 * fold * (.55 + down)),
          railY - down * hem - .055 * (1 - fold) * (1 - down), railZ + width * (across - .5) - .18 * down);
      }
      // Both sides of the narrow linen folds can be seen through open bays.
      const faces = Array.from(cloth.index!.array);
      cloth.setIndex(faces.concat([...faces].reverse()));
      W.add(cloth, { color: 0xd9bc8b, colorTop: 0xf6e7c5, flat: true, plain: true });
      W.box(0.22, 0.14, d, [end * (w / 2 - 0.04), base + h * 0.40, 0], { color: C.timber });
    }
  }
  // timber frame
  const post = (x: number, z: number) => W.box(0.24, h + 0.1, 0.24, [x, base + h / 2, z], { color: C.timber });
  post(-w / 2, d / 2); post(w / 2, d / 2); post(-w / 2, -d / 2); post(w / 2, -d / 2);
  W.box(w + 0.3, 0.22, 0.26, [0, base + h, d / 2], { color: C.timber });
  W.box(w + 0.3, 0.22, 0.26, [0, base + h, -d / 2], { color: C.timber });
  W.box(0.26, 0.22, d + 0.3, [w / 2, base + h, 0], { color: C.timber });
  W.box(0.26, 0.22, d + 0.3, [-w / 2, base + h, 0], { color: C.timber });
  if (!o.open) {
    if (!inn) W.box(w, 0.14, 0.1, [0, base + h * 0.52, d / 2 + 0.02], { color: C.timber });
    W.box(0.14, h * 0.75, 0.1, [w * 0.28, base + h * 0.6, d / 2 + 0.02, 0, 0, 0.5], { color: C.timber });
    W.box(0.14, h * 0.75, 0.1, [-w * 0.34, base + h * 0.6, d / 2 + 0.02, 0, 0, -0.5], { color: C.timber });
  }
  if (o.open) {
    // The open manger has a braced rear wall. Rails and uprights face the
    // lane on the back of the barn, with slatted vents under the eaves.
    const rear = -d / 2 - 0.08, panel = w / 3;
    W.box(w, 0.17, 0.19, [0, base + h * 0.35, rear], { color: C.timber, colorTop: C.timberLight });
    for (const side of [-1, 1]) {
      W.box(0.19, h, 0.20, [side * panel / 2, base + h / 2, rear], { color: C.timber });
      W.limb(side * (w / 2 - 0.12), base + 0.14, rear, side * (panel / 2 + 0.08), base + h - 0.14, rear,
        0.11, 0.09, 4, { color: C.timber, colorTop: C.timberLight });
    }
    const inner = -d / 2 + 0.29;
    // The kickboards protect the limewash inside the stall. Frame them at
    // the same stud positions as the rails on the lane side.
    for (let board = 0; board < 3; board++) {
      W.box(w - 0.26, 0.19, 0.12, [0, base + 0.12 + board * 0.21, inner],
        { color: board % 2 ? 0x72583f : 0x806449, colorTop: 0x927958 });
    }
    for (const side of [-1, 1]) {
      W.box(0.17, h, 0.17, [side * panel / 2, base + h / 2, inner], { color: C.timber });
      W.limb(side * (w / 2 - 0.22), base + 0.73, inner, side * (panel / 2 + 0.09), base + h - 0.12, inner,
        0.10, 0.08, 4, { color: C.timber, colorTop: C.timberLight });
    }
    W.box(1.42, 0.69, 0.12, [0, base + h * 0.29, rear - 0.035], { color: 0x46392c });
    for (let slat = 0; slat < 3; slat++) {
      W.box(1.27, 0.08, 0.14, [0, base + h * 0.29 + (slat - 1) * 0.16, rear - 0.105, 0.15, 0, 0],
        { color: C.plank, colorTop: C.plankLight });
    }
  }
  // the end walls are framed like the front: corner posts, a rail at shoulder height and a pair of braces under it,
  // with a small shuttered loft hatch in the gable, so a cottage seen end-on is not a blank slab of plaster
  const recess = Math.min(1.12, w * 0.16);
  if (!o.open) for (const sx of [-1, 1]) {
    const ex = sx * (w / 2 + 0.03);
    for (const sz of [-1, 1]) {
      W.box(0.1, h, 0.16, [ex, base + h / 2, sz * (d / 2 - 0.1)], { color: C.timber });
      W.box(0.09, h * 0.62, 0.11, [ex, base + h * 0.3, sz * d * 0.24, sz * 0.62, 0, 0], { color: C.timber });
    }
    W.box(0.1, 0.13, d - 0.1, [ex, base + h * 0.6, 0], { color: C.timber });
    // Boarded end doors face the approach when the long wall runs along a lane.
    const doorZ = d*0.18, front = sx*(w/2+0.16);
    W.box(0.16,1.84,1.07,[front,base+0.89,doorZ],{color:0x47372d,colorTop:0x63503d});
    for (let j=0;j<5;j++) W.box(0.09,1.53,0.157,[front+sx*0.09,base+0.77,doorZ+(j-2)*0.176],
      {color:j%2?0x68503c:0x786044,colorTop:j%2?0x91734c:0x957853});
    for (const side of [-1,1]) W.limb(front+sx*0.09,base+0.12,doorZ+side*0.54,front+sx*0.09,base+1.83,doorZ+side*0.54,
      0.095,0.08,5,{color:C.timber,colorTop:C.timberLight});
    W.box(0.37,0.15,1.58,[front,base+1.85,doorZ],{color:C.timberLight});
    S.box(0.64,0.16,1.40,[front,0.15,doorZ],{color:C.stone,colorTop:C.stoneLight});
    // Deep-set twin lights beneath one lintel fill the other half of the bay.
    const lightZ = -d * 0.24, lightY = base + h * 0.58;
    ps.spot(`window:${ps.spots.size}`, front+sx*0.15, lightY+0.05, lightZ, sx*Math.PI/2);
    W.box(0.24,0.98,1.27,[front,lightY,lightZ],{color:0x423629});
    for (const pane of [-1,1]) {
      Gl.box(0.025,0.53,0.34,[front+sx*0.13,lightY+0.05,lightZ+pane*0.25],{color:0xeaac59});
      W.box(0.08,0.06,0.38,[front+sx*0.15,lightY+0.03,lightZ+pane*0.25],{color:C.timber});
    }
    W.box(0.40,0.12,1.52,[front,lightY-0.48,lightZ],{color:C.timberLight});
    W.box(0.1, 0.13, d - 0.1, [ex, base + 0.08, 0], { color: C.timber });
    W.box(0.06, 0.5, 0.46, [sx * (w / 2 - recess + 0.08), base + h + rise * 0.2, 0], { color: o.shutter ?? C.clothGreen, flat: true });
    W.box(0.08, 0.07, 0.6, [sx * (w / 2 - recess + 0.10), base + h + rise * 0.2 - 0.29, 0], { color: C.timber });
  }
  if (!o.open) for (const side of [-1,1]) {
    // Worn lime reveals short runs of fieldstone at the damp foot of the wall.
    const z = side*(d/2+0.045);
    for (const end of [-1,1]) {
      for (let block=0;block<4;block++) {
        const x = end*(w/2 - 0.36 - block*0.41);
        const hh = 0.48 - block*0.068;
        S.ico(1,0,[x,base+hh*0.20,z,0,0,end*0.08,0.34,hh,0.15],
          {color:0x797455,colorTop:0xb0a084});
      }
    }
  }
  // The garden elevation steps out above a stone plinth. The broad lime
  // panels and oak posts meet the soffit just inside the turf drip line.
  const rearBayDepth = occupied ? .145 : 0;
  if (occupied) {
    const rear = -d / 2, face = rear - rearBayDepth;
    const span = w - .34, sill = base + .26;
    S.box(span + .18, sill, rearBayDepth + .04, [0, sill / 2, rear - rearBayDepth / 2],
      { color: 0x817666, colorTop: 0xae9d80, built: true });
    W.box(span, h + base - sill, rearBayDepth, [0, (sill + h + base) / 2, rear - rearBayDepth / 2],
      { color: 0xcba98b, colorTop: 0xf1dfbc, plain: true });
    const bays = inn ? 4 : 3;
    for (let i = 0; i <= bays; i++) {
      const x = span * (i / bays - .5);
      W.box(.16, h + base - sill + .06, .19, [x, (sill + h + base) / 2, face],
        { color: 0x594231, colorTop: 0x84664b });
      if (i === 0 || i === bays) {
        const sign = i === 0 ? 1 : -1;
        W.limb(x + sign * .06, sill + .48, face - .035, x + sign * span / bays * .76,
          sill + 1.59, face - .035, .085, .065, 4, { color: 0x745740 });
      }
    }
    W.box(span + .25, .18, .22, [0, sill + .03, face], { color: C.timber, colorTop: C.timberLight });
  }
  const half = d / 2 + (occupied ? .72 : .98), len = w + 1.78;
  const roofSeed = o.seed ?? 1;
  // Occupied rooms end at a recessed plaster partition. The stable has
  // an open hayloft with daylight visible through its opposite end frame.
  if (!o.open) for (const side of [-1, 1]) {
    const x = side * (w / 2 - recess);
    const partitionTop = (a: number) => turfProfile(a) * (rise + .3) +
      roofSag(x, len, roofSeed) + eaveLift(x, a, len, roofSeed) - .015;
    W.add(gableFan(half - .07, 1, 22, partitionTop),
      { color: wall, colorTop: C.plasterWarm, plain: true },
      new THREE.Matrix4().compose(new THREE.Vector3(x, base + h, 0),
        new THREE.Quaternion().setFromAxisAngle(_up, side > 0 ? 0 : Math.PI), new THREE.Vector3(1, 1, 1)));
    W.box(recess + .18, .15, d + .16,
      [side * (w / 2 - recess * .5), base + h - .03, 0], { color: C.plank });
    W.box(.12, .12, d * .79, [x + side * .065, base + h + rise * .39, 0], { color: C.timber });
    W.box(.16, rise * .87, .14, [x + side * .052, base + h + rise * .435, 0], { color: C.timber });
  }
  // the turf roof, thick, with a plank fascia
  const sod = [[0x486d35, 0x89a545], [0x526e32, 0xb1b451], [0x3e6943, 0x819d4e], [0x536e36, 0xa2ab46]][Math.abs(roofSeed) % 4];
  L.add(archRoof(len, half, rise + 0.35, 14, 0.14, false, o.seed ?? 1), { color: sod[0], colorTop: sod[1] }, new THREE.Matrix4().makeTranslation(0, base + h - 0.05, 0));
  // the underside: dark boards, for anyone standing in a doorway looking up
  W.add(archRoof(len - 0.06, half - 0.05, rise + 0.3, 14, 0.14, true, o.seed ?? 1), { color: o.open ? 0x35302c : C.timber, colorTop: o.open ? 0x67533e : C.plank }, new THREE.Matrix4().makeTranslation(0, base + h - 0.07, 0));
  for (const sx of [-1, 1]) {
    // The roof projects past the limewash. A bent bargeboard follows the curve;
    // daylight under the overhang separates the end wall from the turf.
    if (o.open) stableVerge(W, sx * (len / 2 - .07), base + h - .07, sx, half, rise + .35);
    else for (let j = 0; j < 14; j++) {
      const a = -0.17 + j*(Math.PI+0.34)/14, b = -0.17 + (j+1)*(Math.PI+0.34)/14;
      const x = sx*(len/2+0.025);
      W.limb(x, base+h-0.14+turfProfile(a)*(rise+0.35), Math.cos(a)*half,
        x, base+h-0.14+turfProfile(b)*(rise+0.35), Math.cos(b)*half, 0.20, 0.20, 5,
        {color: j%4 === 0 ? 0x5c4230 : 0x503927, colorTop:0x856749});
    }
    const end = sx*(w/2+0.085), eave = base+h;
    // Feet of the end truss brace outward beneath the long verge.
    for (const side of [-1,1]) {
      const foot=side*(d*0.5+0.36);
      W.limb(end,0.12,foot,end,eave+0.22,side*d*0.47,0.19,0.13,5,{color:C.timber,colorTop:C.timberLight});
      W.limb(end,base+0.11,side*d*0.42,end,base+h*0.55,side*d*0.19,0.088,0.073,4,{color:C.timber});
    }
    // A pegged tie and two rising struts stand proud of the end wall. The
    // rafter feet bear on longitudinal plates running back into the roof.
    const outer = sx * (len / 2 - .19);
    const tieY = eave + .23;
    W.box(.28, .27, half * 1.86, [outer, tieY, 0], { color: 0x795634, colorTop: 0xae8653 });
    W.limb(outer, tieY, 0, outer, eave + rise + .10, 0, .12, .085, 5,
      { color: 0x805d3c, colorTop: 0xab885c });
    for (const side of [-1, 1]) {
      W.limb(outer, tieY + .03, side * half * .12, outer, eave + rise * .78, side * half * .52,
        .122, .085, 5, { color: 0x926c46, colorTop: 0xb49465 });
      W.box(recess + 1.09, .19, .22, [sx * (w / 2 - recess * .5 + .4), tieY, side * half * .83],
        { color: 0x5d4532, colorTop: 0x866642 });
      W.limb(end, eave - .40, side * d * .47, outer, tieY - .10, side * half * .83,
        .11, .085, 5, { color: C.timber, colorTop: C.timberLight });
      W.cyl(.045, .045, .034, 6, [outer + sx * .142, tieY, side * half * .14, 0, 0, -sx * Math.PI / 2],
        { color: 0x463728 });
    }

  }
  // Longitudinal purlins and two interior roof frames give the open loft
  // real visual depth even with sun on the ground beyond the opposite end.
  if (o.open) {
    for (const z of [-.63, 0, .63]) {
      const y = base + h + turfProfile(Math.acos(z)) * (rise + .3) - .29;
      W.box(len - .4, .16, .17, [0, y, z * half], { color: 0x594635, colorTop: 0x81664c });
    }
    for (const x of [-w * .23, w * .23]) {
      for (let j = 0; j < 8; j++) {
        const a = j * Math.PI / 8, b = (j + 1) * Math.PI / 8;
        const y = (angle: number) => base + h - .16 + roofSag(x, len, roofSeed) + turfProfile(angle) * (rise + .3);
        W.limb(x, y(a), Math.cos(a) * (half - .12), x, y(b), Math.cos(b) * (half - .12),
          .10, .10, 5, { color: 0x6a523a, colorTop: 0x927354 });
      }
    }
  }
  // Rain cuts irregular shelves across the slope. Each strip folds back under
  // its own green edge, leaving a visible bank of peat above the next course.
  const profileHeight = rise + 0.35;
  for (const side of [-1, 1]) {
    for (let course = 0; course < 3; course++) {
      const pos: number[] = [], idx: number[] = [];
      const green: number[] = [], straw: number[] = [];
      const columns = Math.ceil(len * 3.8);
      for (let col = 0; col <= columns; col++) {
        const u = col / columns;
        const x = (u - 0.5) * (len - 0.19);
        const phase = roofSeed + side * 4.7 + course * 2.9;
        const wave = 0.12 * Math.sin(x * 0.95 + phase) + 0.07 * Math.sin(x * 2.1 - phase)
          + 0.053 * Math.cos(x * 5.2 + phase);
        // Sod is cut back above the tie beam and held by a timber curb.
        // At the gables it thins onto the bargeboards instead of hiding them.
        const lip = course === 0 ? -0.035 + wave * 0.42 : -0.18 + course * 0.56 + wave;
        const top = course === 2 ? Math.PI / 2 + 0.018 : 0.76 + course * 0.56 + wave * 0.18;
        const edgeRoll = 1 - 0.75 * Math.pow(Math.abs(2 * u - 1), 7);
        const bulge = (0.25 + 0.085 * Math.cos(x * 1.3 + phase)) * edgeRoll;
        const rows = [[lip + 0.02, 0.01], [lip, bulge * 0.7], [lip + 0.10, bulge],
          [lip * 0.6 + top * 0.4, bulge * 0.88], [lip * 0.26 + top * 0.74, bulge * 0.56], [top, 0.065]];
        for (let row = 0; row < rows.length; row++) {
          const [angle, depth] = rows[row];
          const end = (Math.pow(Math.abs(2 * u - 1), 10)) * (0.065 * Math.cos(angle * 6 + phase));
          pos.push(x + Math.sign(x) * end, base + h - 0.05 + turfProfile(angle) * profileHeight
            + roofSag(x, len, roofSeed) + eaveLift(x,angle,len,roofSeed) + depth * Math.sin(angle),
            side * (half + depth) * Math.cos(angle));
          if (col === 0 || row === 0) continue;
          const k = col * rows.length + row, n = rows.length;
          const quad = side === 1
            ? [k - n - 1, k - 1, k, k - n - 1, k, k - n]
            : [k - n - 1, k, k - 1, k - n - 1, k - n, k];
          idx.push(...quad);
          // Grass dries in connected sweeps on the sunny banks of the turf.
          // Use the same skin and normals for both coats, with no second layer.
          const field = Math.sin(x * 0.67 + row * 0.59 + course * 1.6 + side)
            + 0.52 * Math.cos(x * 1.25 - row * 0.51 + roofSeed);
          (field > 0.81 ? straw : green).push(...quad);
        }
      }
      // A cut end shows a thin skin of roots and soil above the bargeboard.
      // Close the lifted courses onto the underlying arch at both loft verges.
      if (o.open) for (const col of [0, columns]) {
        const column = col*6;
        const bottom = pos.length/3;
        for (let j=0;j<6;j++) {
          const i = (column+j)*3;
          pos.push(pos[i], pos[i+1]-.21, pos[i+2]*.982);
          if (!j) continue;
          const a = column+j-1, b = bottom+j-1;
          const face = (col===0) === (side===1)
            ? [a,a+1,b+1,a,b+1,b]
            : [a,b+1,a+1,a,b,b+1];
          idx.push(...face);
          green.push(...face);
        }
      }
      const turf = new THREE.BufferGeometry();
      turf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      turf.setIndex(idx);
      turf.computeVertexNormals();
      const colors = [[0x425331,0x829244],[0x566b31,0xa0a749],[0x74863c,0xbcaf59]][course];
      if (green.length) {
        turf.setIndex(green);
        L.add(turf, { color: colors[0], colorTop: colors[1], speckle: 0.035, seed: roofSeed + course });
      }
      if (straw.length) {
        const dry = [[0x666538, 0x969b52], [0x6b7840, 0xb6af61], [0x929148, 0xc5b76a]][course];
        turf.setIndex(straw);
        L.add(turf, { color: dry[0], colorTop: dry[1], speckle: 0.05, seed: roofSeed + course });
      }
    }
    // A continuous hewn curb keeps the soil on the roof. The rafter ends
    // beneath it project past the fascia, exposing end grain along the eave.
    const bays = Math.ceil(len / 1.5), span = len / bays;
    const eaveY = (x: number) => base + h - 0.05 - 0.13 * profileHeight
      + roofSag(x, len, roofSeed) + eaveLift(x, 0, len, roofSeed);
    // The bevel catches daylight between hanging plants. Its continuous face
    // follows the carved arch and exposes amber end grain at the rafter tails.
    const board: number[] = [], faces: number[] = [], cuts = Math.ceil(len * 3);
    for (let j=0; j<=cuts; j++) {
      const x=len*(j/cuts-.5), y=eaveY(x);
      for (const [height,depth] of [[.16,.01],[.095,.15],[-.085,.145],[-.15,.065],[-.14,-.045]]) {
        board.push(x,y+height,side*(half+depth));
      }
      if(j) for(let row=0;row<4;row++) {
        const a=(j-1)*5+row,b=j*5+row;
        if(side>0)faces.push(a,a+1,b,a+1,b+1,b);
        else faces.push(a,b,a+1,a+1,b,b+1);
      }
    }
    const fascia=new THREE.BufferGeometry();
    fascia.setAttribute('position',new THREE.Float32BufferAttribute(board,3));
    fascia.setIndex(faces);fascia.computeVertexNormals();
    W.add(fascia,{color:0x5c4030,colorTop:0x936c49});fascia.dispose();
    for (let bay = 0; bay < bays; bay++) {
      const left = -len / 2 + bay * span, right = left + span, x = (left + right) / 2;
      W.limb(x, eaveY(x)-.005, side*(half+.13), x, eaveY(x)-.005, side*(half+.165),
        .051,.047,6,{color:0x664730,colorTop:0x977246});
      W.limb(x, base + h - 0.05, side * (d / 2 - 0.12), x, eaveY(x) - 0.10, side * (half + 0.16),
        0.135, 0.115, 4, { color: C.timber, colorTop: C.timberLight });
    }
    for (const end of [-1, 1]) {
      const x = end * w * 0.42;
      W.limb(x, base + h - 0.63, side * (d / 2 + 0.04), x, eaveY(x) - 0.08, side * (half - 0.09),
        0.10, 0.095, 4, { color: C.timber, colorTop: C.timberLight });
    }
  }
  const dormers = o.open || w < 4 ? [] : w >= 9
    ? [[-0.25, 1], [0.22, 1], [-0.12, -1]]
    : [[0.12, 1], [-0.24, -1]];
  const gardenFace = (x: number, angle: number, side: number, offset: number): [number, number, number] => [
    x, base+h-0.05 + turfProfile(angle)*profileHeight + roofSag(x,len,roofSeed)
      + eaveLift(x,angle,len,roofSeed) + offset*Math.sin(angle),
    side*(half+offset)*Math.cos(Math.max(0,angle)),
  ];
  const plantingFace: typeof gardenFace = (x,angle,side,offset) => {
    // The ridge planting stops on the soil inside the last bargeboard.
    // Retain the trailing flower beds on the low eave.
    if (o.open && angle > .82) {
      const edge = Math.min(1, Math.max(0, (len*.48-Math.abs(x))/.63));
      x = Math.max(-len*.48, Math.min(len*.48,x));
      offset = -.11 + (offset+.11)*edge;
    }
    return gardenFace(x,angle,side,offset);
  };
  roofGarden(L,ps.turf,len,roofSeed,plantingFace,(x,angle,side,offset) => {
    const z = side*half*Math.cos(angle);
    let clearance = 1;
    // Earth settles against the cheeks of an occupied dormer. Turn it down
    // along the sill and flank, leaving the main ridge behind the gable.
    for (const [fraction, face] of dormers) {
      if (face !== side) continue;
      const along = (Math.abs(x-fraction*w)-.64)/.58;
      const behind = (half*.71-Math.abs(z))/.62;
      clearance = Math.min(clearance, Math.max(0,along,behind));
    }
    if (o.chimney ?? true) {
      const distance = Math.max(Math.abs(x-(w/2-.9)), Math.abs(z+d*.18));
      clearance = Math.min(clearance, Math.max(0,(distance-.53)/.70));
    }
    return gardenFace(x, angle, side, -.12 + (offset+.12)*clearance);
  },o.deepTurf,inn || o.name === 'ashby');
  // Gabled dormers mark occupied rooms from across the pond.
  if (dormers.length) {
    for (const [fraction, side] of dormers) {
      const x = fraction*w, z = side*(half*0.91 + 0.08), y = base+h+rise*0.40+roofSag(x,len,roofSeed);
      ps.at(x, y, z, side === 1 ? 0 : Math.PI, 1, () => {
        W.box(1.24,0.86,0.92,[0,0.34,-0.37],{color:C.plasterShade,colorTop:wall,plain:true});
        W.add(gableFan(0.72,0.54),{color:C.plasterWarm,plain:true},new THREE.Matrix4().makeRotationY(-Math.PI/2).setPosition(0,0.75,0.11));
        for (const side of [-1,1]) {
          W.box(0.12,0.94,0.20,[side*0.56,0.38,0.11],{color:C.timber});
          W.limb(side*0.84,0.69,0.21,0,1.37,0.21,0.095,0.075,4,{color:C.timber,colorTop:C.timberLight});
          L.box(1.08,0.18,1.58,[side*0.43,1.03,-0.47,0,0,-side*0.65],{color:0x4b7232,colorTop:0x93b84b});
        }
        W.box(1.32,0.13,0.46,[0,-0.02,0.08],{color:C.timber,colorTop:C.plankLight});
        W.box(0.77,0.70,0.16,[0,0.45,0.12],{color:C.timber});
        Gl.box(0.44,0.43,0.03,[0,0.46,0.20],{color:C.glowWarm});
        ps.spot(`window:${ps.spots.size}`, 0, 0.46, 0.22);
        W.box(0.055,0.45,0.07,[0,0.46,0.22],{color:C.timber});
      });
    }
  }
  // door
  if (!o.open) {
    if (!inn) {
      const dc = o.doorColor ?? 0x7d4a2a;
      W.box(1.0, 1.55, 0.14, [dx, base + 0.78, d / 2 + 0.05], { color: dc, colorTop: dc });
      W.cyl(0.5, 0.5, 0.14, 10, [dx, base + 1.55, d / 2 - 0.02, Math.PI / 2, 0, 0], { color: dc, flat: true });
      W.box(1.34,0.11,0.43,[dx,base+0.02,d/2+0.18],{color:C.plankLight});
      for (const side of [-1,1]) {
        W.box(0.17,1.63,0.31,[dx+side*0.66,base+0.78,d/2+0.15],{color:C.timber,colorTop:C.timberLight});
        W.limb(dx+side*0.66,base+1.5,d/2+0.20,dx+side*0.39,base+1.83,d/2+0.20,0.105,0.083,4,{color:C.timber});
      }
      W.box(1.6,0.15,0.64,[dx,base+1.93,d/2+0.24],{color:C.timberLight});
      for (const s of [-1, 1]) W.box(0.12, 1.6, 0.2, [dx + s * 0.58, base + 0.8, d / 2 + 0.06], { color: C.timber });
      W.box(0.08, 1.4, 0.03, [dx - 0.25, base + 0.8, d / 2 + 0.13], { color: 0x5e351c });
      W.box(0.08, 1.4, 0.03, [dx + 0.25, base + 0.8, d / 2 + 0.13], { color: 0x5e351c });
      W.ico(0.06, 0, [dx + 0.32, base + 0.85, d / 2 + 0.16], { color: C.brass });
      // the door stands a finger ajar: a slender warm edge down its jamb and a slip of light on the step, so by night
      // the lit panes have a doorway beside them
      Gl.box(0.04, 1.5, 0.03, [dx + 0.5, base + 0.8, d / 2 + 0.125], { color: C.glowWarm, colorTop: C.glowHot });
      Gl.box(0.3, 0.012, 0.5, [dx + 0.42, 0.166, d / 2 + 0.5, 0, 0.25, 0], { color: C.glowWarm });
      S.box(1.5, 0.16, 0.8, [dx, 0.08, d / 2 + 0.55], { color: C.stoneLight, lumpy: 0.03 });
    }
    ps.spot(`door:${o.name ?? o.seed}`, dx, 0, d / 2 + 1.4, 0);
    // windows, lit from inside
    const nw = o.windows ?? 2;
    const shut = o.shutter ?? C.clothGreen;
    const win = (x: number, z: number, ry: number) => {
      ps.spot(`window:${ps.spots.size}`, x, base + 1.45, z, ry);
      const mtx = new THREE.Matrix4().compose(new THREE.Vector3(x, base + 1.45, z), new THREE.Quaternion().setFromAxisAngle(_up, ry), new THREE.Vector3(1, 1, 1));
      Gl.add(new THREE.PlaneGeometry(0.74, 0.74), { color: C.glowWarm, colorTop: C.glowHot }, mtx);
      const fr = (fx: number, fy: number, fw: number, fh: number, col: number, fz = 0.03) => W.add(new THREE.BoxGeometry(fw, fh, 0.08), { color: col, flat: true }, mtx.clone().multiply(new THREE.Matrix4().makeTranslation(fx, fy, fz)));
      fr(0, 0.41, 0.9, 0.1, C.timber); fr(0, -0.41, 0.98, 0.12, C.timber); fr(-0.41, 0, 0.1, 0.8, C.timber); fr(0.41, 0, 0.1, 0.8, C.timber);
      fr(0, 0, 0.05, 0.74, C.timber, 0.02); fr(0, 0, 0.74, 0.05, C.timber, 0.02);
      fr(-0.66, 0, 0.36, 0.86, shut, 0.01); fr(0.66, 0, 0.36, 0.86, shut, 0.01);
      // window box
      fr(0, -0.58, 0.9, 0.2, C.plank, 0.14);
      for (let i = 0; i < 5; i++) {
        const p = new THREE.Vector3(-0.36 + i * 0.18, -0.4 + r() * 0.08, 0.16).applyMatrix4(mtx);
        L.ico(0.09, 0, [p.x, p.y, p.z], { color: [0xf2452e, 0xffd93b, 0xf58fc0, 0xffffff][Math.floor(r() * 4)], sway: [0.3, 0.3] });
      }
    };
    if (nw >= 1) win(dx + w * 0.38, d / 2 + 0.04, 0);
    if (nw >= 2) win(dx - w * 0.3 < -w / 2 + 0.9 ? w * 0.36 : dx - w * 0.3, d / 2 + 0.04, 0);
    if (occupied) {
      const span = w - .34;
      const xs = inn ? [-span * .125, span * .125] : [0];
      for (const x of xs) win(x, -d / 2 - rearBayDepth - .045, Math.PI);
    } else if (nw >= 3) win(w * 0.1, -d / 2 - 0.04, Math.PI);
    if (!inn) ps.box(0, base + wallHeight / 2, 0, w / 2 + 0.15, wallHeight / 2 + base, d / 2 + 0.15);
  } else {
    ps.box(0, base + h / 2, -d / 2 + 0.12, w / 2, h / 2 + base, 0.2);
    ps.box(-w / 2 + 0.12, base + h / 2, 0, 0.2, h / 2 + base, d / 2);
    ps.box(w / 2 - 0.12, base + h / 2, 0, 0.2, h / 2 + base, d / 2);
  }
  // chimney
  if (o.chimney ?? true) {
    const cx = w / 2 - 0.9, cz = -d * 0.18, ch = h + rise + 1.43;
    S.box(0.95, ch, 0.95, [cx, ch / 2, cz], { color: C.stoneDark, colorTop: C.stoneLight, lumpy: 0.07, seed: 3 });
    S.box(1.15, 0.2, 1.15, [cx, ch, cz], { color: C.stone, lumpy: 0.04 });
    for (const side of [-1,1]) {
      hewnStone(S,cx+side*0.43,ch+0.09,cz,0.25,0.29,1.10,C.stone,C.stoneLight);
      hewnStone(S,cx,ch+0.09,cz+side*0.43,0.64,0.27,0.24,C.stone,C.stoneLight);
    }
    W.box(0.58,0.02,0.59,[cx,ch+0.11,cz],{color:0x382e29,plain:true});
    ps.spot(`smoke:${o.name ?? o.seed}`, cx, ch + 0.7, cz);
  }
}

// ---------------------------------------------------------------- stone
/** Dry-stone wall from a to b (local coords), following `ground(x,z)` (world coords are resolved by the caller's `at`). */
export function stoneWall(ps: PropSet, ax: number, az: number, bx: number, bz: number, ground: (x: number, z: number) => number, r: Rng, height = 1.15, collide = true): void {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.round(len / 1.5));
  const ry = -Math.atan2(bz - az, bx - ax);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    const y = ground(x, z);
    // Keep the caller's seed stream stable for props placed after this wall.
    const rolls = Array.from({ length: 11 }, () => r());
    const hh = height * (0.85 + rolls[0] * 0.3);
    const width = len / n, depth = 0.65 + rolls[1] * 0.11;
    ps.stone.push().move(x, y, z).rot(0, ry, 0);
    dryStoneBay(ps.stone, width, hh, depth, Math.floor(rolls[2] * 0xffffffff));
    ps.stone.pop();
  }
  if (collide) {
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    ps.box(mx, ground(mx, mz) + height / 2, mz, len / 2, height / 2 + 0.5, 0.4, ry);
  }
}

/** A standing stone, leaning a little. */
export function menhir(ps: PropSet, h: number, seed: number, lean = 0.1): void {
  const r = mulberry32(seed);
  const w = h * (0.26 + r() * 0.1);
  ps.stone.push().move(0, -0.3, 0).rot((r() - 0.5) * lean * 2, r() * 6, (r() - 0.5) * lean * 2).scale(1, 1, 0.62);
  const cleft = (r() - 0.5) * w * 0.54;
  ps.stone.sweep([[0,0,0,w],[-cleft*0.18,h*0.29,0,w*0.95],[cleft*0.23,h*0.72,0,w*0.81],
    [cleft,h*0.93,w*0.05,w*0.53],[cleft+w*0.18,h,w*0.08,w*0.23]], 6,
    { color: C.stoneDark, colorTop: C.stoneLight, flat: true, seed, speckle: 0.05, megalith: true });
  // A few waystones retain their weathered spiral boss on one broad face.
  if (h > 2.8 && Math.abs(seed) % 3 === 2) {
    const middle = h * 0.59, radius = w * 0.38, face = w * 0.91;
    ps.stone.cyl(radius, radius * 1.22, w * 0.21, 9, [0,middle,face - w * 0.19,Math.PI/2,0,0],
      {color:0x73796e,colorTop:0xbeb6a2,flat:true,plain:true});
    const groove: [number,number,number,number][] = [];
    for (let i = 0; i <= 15; i++) {
      const t = i / 15, a = t * Math.PI * 2.64, d = radius * (0.12 + t * 0.74);
      groove.push([Math.cos(a)*d,middle+Math.sin(a)*d,face+w*0.027,w*(0.021+0.012*t)]);
    }
    ps.stone.sweep(groove, 5, {color:0x525a54,colorTop:0x787d6e,plain:true}, 0.45);
  }
  ps.stone.pop();
  ps.cyl(0, h / 2, 0, w * 0.8, h / 2);
}

/** A brazier on a stone plinth. The fire sits at the `fire:<id>` spot. */
export function brazier(ps: PropSet, id: string, scale = 1): void {
  ps.at(0, 0, 0, 0, scale, () => {
    const S = ps.stone, W = ps.wood;
    S.cyl(0.62, 0.78, 0.3, 7, [0, -0.05, 0], { color: C.stoneDark, colorTop: C.stone, lumpy: 0.04, flat: true });
    S.cyl(0.42, 0.52, 0.34, 7, [0, 0.25, 0, 0, 0.4, 0], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.03, flat: true });
    for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + 0.5; W.limb(Math.cos(a) * 0.3, 0.55, Math.sin(a) * 0.3, Math.cos(a) * 0.42, 1.05, Math.sin(a) * 0.42, 0.045, 0.035, 4, { color: C.iron }); }
    // the bowl is blue-black iron, not a hole in the page: seen from below it still has a form
    W.lathe([[0.0, 0.98], [0.3, 1.0], [0.5, 1.12], [0.58, 1.3], [0.55, 1.33], [0.44, 1.18], [0.0, 1.12]], 9, [0, 0, 0], { color: 0x6a6f80, colorTop: 0x969bab, flat: true });
    W.lathe([[0.53,1.23],[0.59,1.25],[0.60,1.29],[0.55,1.30]], 12, [0,0,0], {color:0x433f3e,colorTop:0xc09254,flat:true});
    for (let i=0; i<3; i++) {
      const a = i*Math.PI*2/3 + 0.5;
      W.limb(Math.cos(a)*0.43,1.06,Math.sin(a)*0.43,Math.cos(a)*0.64,1.44,Math.sin(a)*0.64,0.056,0.027,4,{color:0x51483d,colorTop:0xc29456});
    }
    W.cyl(0.4, 0.4, 0.06, 8, [0, 1.17, 0], { color: C.coal });
    for (let i = 0; i < 5; i++) { const a = i * 1.3; W.limb(Math.cos(a) * 0.3, 1.2, Math.sin(a) * 0.3, -Math.cos(a) * 0.2, 1.3, -Math.sin(a) * 0.25, 0.05, 0.05, 4, { color: 0x4a3423 }); }
    ps.cyl(0, 0.6, 0, 0.55, 0.7);
    ps.spot(`fire:${id}`, 0, 1.3, 0);
  });
}

/** A lantern on a crooked post. Glows always (it is only a little light). */
export function lanternPost(ps: PropSet, h = 2.6, seed = 1): void {
  const W = ps.wood;
  W.limb(0, -0.2, 0, 0.06, h, 0.02, 0.09, 0.07, 5, { color: C.timber, colorTop: C.timberLight });
  W.limb(0.06, h - 0.1, 0.02, 0.62, h + 0.12, 0.02, 0.05, 0.04, 4, { color: C.timber });
  W.limb(0.6, h + 0.1, 0.02, 0.6, h - 0.2, 0.02, 0.012, 0.012, 3, { color: C.iron });
  W.cone(0.17, 0.14, 6, [0.6, h - 0.24, 0.02], { color: C.iron });
  ps.glowG.cyl(0.1, 0.12, 0.26, 6, [0.6, h - 0.5, 0.02], { color: C.glowHot, colorTop: C.glowWarm });
  W.cyl(0.14, 0.14, 0.04, 6, [0.6, h - 0.54, 0.02], { color: C.iron });
  ps.cyl(0, h / 2, 0, 0.14, h / 2);
  ps.spot(`lamp:${seed}`, 0.6, h - 0.4, 0.02);
}

// ---------------------------------------------------------------- wood
export function barrel(ps: PropSet, x: number, z: number, y = 0, s = 1): void {
  const W = ps.wood;
  W.lathe([[0.0, 0], [0.3, 0], [0.37, 0.25], [0.39, 0.45], [0.37, 0.65], [0.3, 0.9], [0.0, 0.9]], 9, [x, y, z, 0, 0, 0, s], { color: C.plank, colorTop: C.plankLight, flat: true });
  W.cyl(0.385 * s, 0.385 * s, 0.05 * s, 9, [x, y + 0.2 * s, z], { color: C.iron });
  W.cyl(0.385 * s, 0.385 * s, 0.05 * s, 9, [x, y + 0.66 * s, z], { color: C.iron });
  ps.cyl(x, y + 0.45 * s, z, 0.38 * s, 0.45 * s);
}
export function crate(ps: PropSet, x: number, z: number, y = 0, s = 0.7, ry = 0): void {
  const W = ps.wood;
  W.box(s, s, s, [x, y + s / 2, z, 0, ry, 0], { color: C.plank, colorTop: C.plankLight });
  for (const e of [-1, 1]) {
    W.box(s * 1.04, s * 0.12, s * 1.04, [x, y + s / 2 + e * s * 0.42, z, 0, ry, 0], { color: C.timberLight });
  }
  ps.box(x, y + s / 2, z, s / 2, s / 2, s / 2, ry);
}
export function fence(ps: PropSet, ax: number, az: number, bx: number, bz: number, ground: (x: number, z: number) => number, collide = true): void {
  const W = ps.wood;
  const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 2));
  let px = ax, pz = az, py = ground(ax, az);
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ground(x, z);
    W.limb(x, y - 0.2, z, x + 0.03, y + 1.05, z, 0.07, 0.06, 5, { color: C.timber, colorTop: C.timberLight });
    if (i > 0) {
      W.limb(px, py + 0.85, pz, x, y + 0.9, z, 0.045, 0.045, 4, { color: C.timberLight });
      W.limb(px, py + 0.45, pz, x, y + 0.5, z, 0.045, 0.045, 4, { color: C.plank });
    }
    px = x; pz = z; py = y;
  }
  if (collide) { const mx = (ax + bx) / 2, mz = (az + bz) / 2; ps.box(mx, ground(mx, mz) + 0.5, mz, len / 2, 0.7, 0.12, -Math.atan2(bz - az, bx - ax)); }
}
export function bench(ps: PropSet): void {
  const W = ps.wood;
  W.box(1.6, 0.1, 0.42, [0, 0.46, 0], { color: C.plankLight });
  W.box(1.6, 0.36, 0.08, [0, 0.82, -0.2, -0.12, 0, 0], { color: C.plank });
  for (const s of [-1, 1]) { W.box(0.1, 0.46, 0.4, [s * 0.68, 0.23, 0], { color: C.timber }); W.box(0.08, 0.5, 0.08, [s * 0.68, 0.72, -0.2, -0.12, 0, 0], { color: C.timber }); }
  ps.box(0, 0.3, 0, 0.8, 0.3, 0.25);
}
export function signPost(ps: PropSet, color = C.plankLight, h = 2.3): void {
  const W = ps.wood;
  W.limb(0, -0.2, 0, 0.02, h, 0, 0.08, 0.06, 5, { color: C.timber });
  W.box(1.15, 0.5, 0.07, [0.1, h - 0.45, 0.06, 0, 0, -0.04], { color, colorTop: color });
  W.box(1.25, 0.07, 0.09, [0.1, h - 0.18, 0.06, 0, 0, -0.04], { color: C.timber });
  ps.cyl(0, h / 2, 0, 0.12, h / 2);
}
export function hayBale(ps: PropSet, x: number, z: number, y = 0, ry = 0): void {
  ps.wood.cyl(0.55, 0.55, 0.9, 10, [x, y + 0.55, z, 0, ry, Math.PI / 2], { color: 0xcaa64e, colorTop: 0xe6c768, flat: true });
  ps.box(x, y + 0.5, z, 0.55, 0.55, 0.55, ry);
}
export function woodPile(ps: PropSet): void {
  const W = ps.wood;
  let k = 0;
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) {
    W.cyl(0.14, 0.14, 1.0, 6, [(i - (3 - row) / 2) * 0.3, 0.14 + row * 0.25, -0.5, Math.PI / 2, 0, 0], { color: k++ % 2 ? 0x7a5a3c : 0x8d6b47, flat: true });
  }
  ps.box(0, 0.4, 0, 0.7, 0.4, 0.55);
}

/** The pedlar's painted cart. */
export function pedlarCart(ps: PropSet): void {
  const W = ps.wood, L = ps.leaf;
  W.box(3.0, 0.18, 1.7, [0, 0.95, 0], { color: C.timberLight });
  W.box(3.0, 1.2, 0.1, [0, 1.6, -0.82], { color: C.cloth, colorTop: 0xe0604a });
  for (const s of [-1, 1]) W.box(0.1, 1.2, 1.7, [s * 1.47, 1.6, 0], { color: C.clothBlue, colorTop: 0x5a8fd0 });
  // barrel roof in stripes
  for (let i = 0; i < 6; i++) {
    W.add(archRoof(0.52, 0.98, 0.72, 7, 0.1), { color: i % 2 ? C.clothGold : C.cloth }, new THREE.Matrix4().makeTranslation(-1.3 + i * 0.52, 2.2, 0));
  }
  // The striped hood ends in stitched scallops. Each front panel turns into a
  // pointed hanging tab, keeping the cart's identity visible over the wares.
  for (let i=0; i<6; i++) {
    const x = -1.3 + i*0.52, color = i%2 ? C.clothGold : C.cloth;
    L.box(0.52,0.20,0.06,[x,2.10,0.98],{color,colorTop:shadeHex(color,1.13),plain:true,sway:[0.28,0.04]});
    L.cone(0.29,0.17,3,[x,2.02,0.98,Math.PI,Math.PI/2,0,1,1,0.13],{color,plain:true,sway:[0.28,0.16]});
  }
  // spoked wheels you can see through: a worn pale felloe, eight spokes, a brass-capped hub, an axle under the bed
  for (const e of [-1, 1]) W.limb(e * 0.95, 0.52, -1.0, e * 0.95, 0.52, 1.0, 0.05, 0.05, 5, { color: C.timber });
  for (const s of [-1, 1]) for (const e of [-1, 1]) {
    const cx = e * 0.95, cz = s * 1.0;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      W.box(0.29, 0.085, 0.1, [cx + Math.cos(a) * 0.5, 0.52 + Math.sin(a) * 0.5, cz, 0, 0, a + Math.PI / 2], { color: k % 3 ? 0xb89a68 : 0xcdb283 });
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.2;
      W.limb(cx, 0.52, cz, cx + Math.cos(a) * 0.48, 0.52 + Math.sin(a) * 0.48, cz, 0.028, 0.022, 4, { color: C.timberLight });
    }
    W.cyl(0.11, 0.11, 0.2, 7, [cx, 0.52, cz, Math.PI / 2, 0, 0], { color: C.timber });
    W.cyl(0.06, 0.06, 0.24, 6, [cx, 0.52, cz, Math.PI / 2, 0, 0], { color: C.brass });
  }
  // shop shelf folded down on the front, with wares
  W.box(2.6, 0.08, 0.7, [0, 1.05, 1.15], { color: C.plankLight });
  // a lip along the shelf's front edge, and the lantern's own light lying on the boards under it and up the side panel
  W.box(2.64, 0.05, 0.045, [0, 1.105, 1.49], { color: C.timber });
  W.cyl(0.3, 0.3, 0.01, 10, [0.96, 1.096, 1.14, 0, 0, 0, 1.12, 1, 0.88], { color: 0xd4a860, plain: true });
  W.cyl(0.16, 0.16, 0.012, 8, [1.1, 1.099, 1.14, 0, 0, 0, 1.1, 1, 0.9], { color: 0xe6c07a, plain: true });
  W.box(0.012, 0.52, 0.66, [1.412, 1.52, 0.5], { color: 0xb7a67a, colorTop: 0xd9c48c, plain: true });
  for (const s of [-1, 1]) W.limb(s * 1.2, 0.0, 1.45, s * 1.2, 1.05, 1.45, 0.05, 0.05, 4, { color: C.timber });
  // the awning: sun-faded strips that sag between their two poles, more in the middle than at the ends. Its front
  // edge is folded down into a red lip that follows the sag, and the bunting hangs from the lip.
  for (let i = 0; i < 7; i++) {
    const u = (i - 3) / 3, sag = (1 - u * u) * 0.17, rx = 0.3 + sag * 0.8;
    const x = -1.35 + i * 0.45, ey = 2.36 - sag - 0.61 * Math.sin(rx), ez = 1.3 + 0.61 * Math.cos(rx);
    W.box(0.47, 0.05, 1.22, [x, 2.36 - sag, 1.3, rx, 0, Math.atan(0.25 * u)], { color: i % 2 ? 0xe9dcb4 : 0xd9a441, colorTop: i % 2 ? 0xf3ead0 : 0xe8bd5c, plain: true });
    W.box(0.49, 0.12, 0.035, [x, ey - 0.04, ez + 0.005, 0.12, 0, Math.atan(0.37 * u)], { color: 0xa83a30, colorTop: 0xd0523f, plain: true });
    W.cone(0.19, 0.2, 4, [x, ey - 0.09, ez, Math.PI, 0.78, 0], { color: i % 2 ? C.cloth : C.clothBlue });
  }
  for (const s of [-1, 1]) W.limb(s * 1.5, 1.05, 1.45, s * 1.5, 2.2, 1.85, 0.03, 0.03, 4, { color: C.timber });
  // shafts
  for (const s of [-1, 1]) W.limb(s * 0.6, 0.9, -0.85, s * 0.5, 0.45, -2.6, 0.05, 0.04, 4, { color: C.timber });
  // a framed lantern on an iron bracket at the corner of the shelf
  W.limb(1.47, 1.98, 0.86, 1.36, 2.02, 1.12, 0.022, 0.018, 4, { color: C.iron });
  W.limb(1.36, 2.02, 1.12, 1.36, 1.93, 1.12, 0.012, 0.012, 3, { color: C.iron });
  W.cone(0.12, 0.09, 4, [1.36, 1.86, 1.12, 0, 0.78, 0], { color: C.iron });
  W.box(0.19, 0.03, 0.19, [1.36, 1.645, 1.12, 0, 0.78, 0], { color: C.iron });
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.78; W.limb(1.36 + Math.cos(a) * 0.1, 1.65, 1.12 + Math.sin(a) * 0.1, 1.36 + Math.cos(a) * 0.1, 1.86, 1.12 + Math.sin(a) * 0.1, 0.012, 0.012, 3, { color: C.iron }); }
  ps.glowG.cyl(0.065, 0.075, 0.18, 6, [1.36, 1.67, 1.12], { color: C.glowHot });
  // three kinds of ware on the shelf: bolts of cloth, glazed jugs, and blades on a rack
  const bolts = [0xb8443a, 0x3f6fae, 0xe2b23c];
  bolts.forEach((c, i) => W.cyl(0.085, 0.085, 0.5, 7, [-1.05 + (i % 2) * 0.09, 1.175 + (i === 2 ? 0.15 : 0), 1.02 + (i === 2 ? 0.09 : i * 0.18), Math.PI / 2, 0, 0.1 * i], { color: c, colorTop: shadeHex(c, 1.25), plain: true }));
  for (let i = 0; i < 3; i++) {
    const x = -0.35 + i * 0.3, z = 1.27 + (i % 2) * 0.1, c = [0x4d8a7a, 0xc98a3c, 0x7a5aa6][i];
    W.lathe([[0.0, 0.0], [0.08, 0.0], [0.11, 0.1], [0.09, 0.2], [0.045, 0.25], [0.055, 0.3]], 8, [x, 1.09, z], { color: shadeHex(c, 0.8), colorTop: shadeHex(c, 1.3), plain: true });
    W.cyl(0.15, 0.15, 0.008, 8, [x - 0.04, 1.094, z + 0.03, 0, 0, 0, 1.15, 1, 0.8], { color: 0x6a4e30, plain: true });
  }
  W.box(0.9, 0.05, 0.05, [0.85, 1.42, 0.92], { color: C.timber });
  for (const sx of [0.5, 1.2]) W.limb(sx, 1.09, 0.92, sx, 1.42, 0.92, 0.022, 0.022, 4, { color: C.timber });
  for (let i = 0; i < 3; i++) {
    const x = 0.6 + i * 0.25;
    W.box(0.05, 0.36 - i * 0.04, 0.012, [x, 1.26 + i * 0.02, 0.95, 0.12, 0, 0], { color: 0xaab2bc, colorTop: 0xe4e9ee, plain: true });
    W.box(0.14, 0.025, 0.03, [x, 1.44, 0.955], { color: C.brass, plain: true });
    W.box(0.035, 0.1, 0.03, [x, 1.5, 0.955], { color: 0x5b3d24, plain: true });
  }
  for (let i = 0; i < 2; i++) { L.ico(0.09, 0, [0.44 + i * 0.2, 1.17, 1.36], { color: [0xd8344a, 0x6fae3e][i] }); W.cyl(0.11, 0.11, 0.008, 7, [0.42 + i * 0.2, 1.094, 1.38], { color: 0x6a4e30, plain: true }); }
  W.box(0.62, 0.008, 0.2, [-1.0, 1.094, 1.16], { color: 0x6a4e30, plain: true });
  ps.box(0, 1.2, 0.2, 1.55, 1.2, 1.3);
  ps.spot('pedlar', 2.1, 0, 1.4, -0.6);
}

/** The charcoal burner's kiln: a turf-covered dome that always smokes. */
export function kiln(ps: PropSet): void {
  const S = ps.stone, W = ps.wood, L = ps.leaf;
  S.lathe([[1.9, 0], [1.95, 0.5], [1.7, 1.3], [1.15, 2.0], [0.5, 2.35], [0.28, 2.45], [0.28, 2.7], [0.2, 2.7]], 10, [0, 0, 0], { color: 0x6b5a4a, colorTop: 0x8c7b66, lumpy: 0.08, flat: true, seed: 4 });
  L.lathe([[1.98, 0.35], [1.76, 1.3], [1.2, 2.02], [0.7, 2.3]], 10, [0, 0.02, 0], { color: C.roofMoss, colorTop: 0x8fae5c, lumpy: 0.07, speckle: 0.08 });
  // the fire mouth
  W.box(0.9, 0.8, 0.3, [0, 0.4, 1.8], { color: 0x241a16 });
  ps.glowG.box(0.62, 0.42, 0.06, [0, 0.36, 1.96], { color: 0xff7a2a, colorTop: 0xffc66e });
  S.box(1.15, 0.2, 0.4, [0, 0.9, 1.85], { color: C.stoneDark, lumpy: 0.05 });
  for (const s of [-1, 1]) S.box(0.2, 0.9, 0.4, [s * 0.55, 0.45, 1.85], { color: C.stone, lumpy: 0.05 });
  ps.cyl(0, 1.2, 0, 1.95, 1.3);
  ps.spot('smoke:kiln', 0, 2.9, 0);
  ps.spot('kilnmouth', 0, 0.4, 2.0);
}

/** Market stall with a striped awning. */
export function stall(ps: PropSet, c1 = C.clothGreen, c2 = 0xf2ead8): void {
  const W = ps.wood;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) W.limb(sx * 1.1, -0.1, sz * 0.7, sx * 1.1, sz > 0 ? 2.0 : 2.5, sz * 0.7, 0.06, 0.05, 4, { color: C.timber });
  W.box(2.3, 0.1, 1.3, [0, 0.95, 0], { color: C.plankLight });
  W.box(2.3, 0.6, 0.08, [0, 0.62, 0.62], { color: C.plank });
  for (let i = 0; i < 6; i++) W.box(0.41, 0.05, 1.75, [-1.02 + i * 0.41, 2.27, 0, 0.3, 0, 0], { color: i % 2 ? c1 : c2 });
  ps.box(0, 0.6, 0, 1.2, 0.6, 0.7);
}

/** A woven basket. */
export function basket(ps: PropSet, x: number, z: number, y = 0, s = 1): void {
  ps.wood.lathe([[0.0, 0], [0.22, 0], [0.32, 0.3], [0.3, 0.34], [0.26, 0.3], [0.0, 0.06]], 8, [x, y, z, 0, 0, 0, s], { color: 0xb08a4e, colorTop: 0xd9b775, flat: true });
}

// Cut a single through-stone from a face profile. The small bevel leaves a
// narrow weathered joint that reads on the road and on the reverse face.
function gateStone(ps: PropSet, outline: [number, number][], depth: number, color: number): void {
  const profile = new THREE.Shape();
  for (const [i, [x, y]] of outline.entries()) {
    if (i === 0) profile.moveTo(x, y); else profile.lineTo(x, y);
  }
  profile.closePath();
  const block = new THREE.ExtrudeGeometry(profile, {
    depth: depth - 0.08, bevelEnabled: true, bevelSize: 0.035,
    bevelThickness: 0.04, bevelSegments: 1, steps: 1,
  });
  block.translate(0, 0, -depth / 2 + 0.04);
  ps.stone.add(block, { color, flat: true, megalith: true });
  block.dispose();
}

/** One of the four old gates on the edge of the zone. Road runs through along Z. */
export function oldGate(ps: PropSet, seed: number): void {
  const S = ps.stone, W = ps.wood;
  const r = mulberry32(seed), leg = either(4.6, 9.7), more = leg - 4.6;   // travel: wide enough for the wide road
  // Ridge slate, sun-worn meadow sandstone, pale quarry stone, damp thicket grit.
  const [body, pale, footing] = [
    [0x87939a, 0xbec5c2, 0x697775], [0xb09d83, 0xd4bf9b, 0x948573],
    [0xa5a8a4, 0xd7d2be, 0x8e938c], [0x909182, 0xb6b5a0, 0x717d5c],
  ][(seed - 1) % 4];
  const blockColor = new THREE.Color(), light = new THREE.Color(pale);
  for (const s of [-1, 1]) {
    // Alternate the joint between the road and side faces, bonding adjacent
    // courses across the pier instead of stacking seven single slabs.
    for (let i = 0; i < 7; i++) {
      const width = 3.6 * (1 - i * 0.035), split = (r() - 0.5) * 0.48;
      const alongX = i % 2 === 0;
      for (const half of [-1, 1]) {
        const length = width / 2 - half * split - 0.035;
        const offset = half * width / 4 + split / 2;
        const x = s * leg + (alongX ? offset : 0), z = alongX ? 0 : offset;
        const tint = blockColor.setHex(i < 2 ? footing : body).lerp(light, 0.06 + r() * 0.33).getHex();
        S.box(alongX ? length : width, 1.23, alongX ? width : length,
          [x, i * 1.25 + 0.5, z], { color: tint, colorTop: tint, lumpy: 0.035, flat: true, megalith: true, seed: i * 5 + seed });
      }
    }
    S.box(4.1, 0.5, 4.1, [s * leg, 9.0, 0], { color: body, colorTop: pale, lumpy: 0.055 });
    for (let c = 0; c < 4; c++) {
      const broken = (seed + c + s) % 4 === 0, x = s * leg + (c % 2 ? 1.5 : -1.5), z = c < 2 ? 1.48 : -1.48;
      ps.at(x,9.22,z,0.16 * c,1,() => S.loft([[0,0.64,0.56,0,0],[0.23,0.64,0.53,0.03,0],
        [broken ? 0.45 : 0.91,0.47,0.48,0.07,0],[broken ? 0.56 : 1.01,0.36,0.4,-0.02,0]], 6,
        {color:0x99988a,colorTop:0xc8c0a6,plain:true,flat:true}));
    }
    ps.box(s * leg, 4.5, 0, 1.85, 5.2, 1.85);
    ps.at(s * leg, 6.1, 1.72, 0, 1, () => {
      W.limb(0,0.48,0,0,0.74,0.65,0.075,0.065,5,{color:C.iron,plain:true});
      W.cyl(0.23,0.31,0.11,6,[0,-0.36,0.57],{color:C.iron,plain:true});
      ps.glowG.cyl(0.18,0.21,0.48,6,[0,-0.27,0.57],{color:C.glowWarm,colorTop:C.glowHot});
      for (const sx of [-1,1]) W.limb(sx*0.2,-0.3,0.66,sx*0.18,0.22,0.66,0.024,0.021,4,{color:C.iron,plain:true});
      W.cone(0.33,0.31,6,[0,0.2,0.57],{color:0x4d514c,colorTop:0x8a806b,plain:true});
      W.limb(0,0.5,0.57,0,0.71,0.62,0.035,0.035,5,{color:C.iron,plain:true});
    });
  }
  const blocks = either(11, 21);
  const archPoint = (a: number, outer: boolean, key: boolean): [number, number] =>
    [Math.cos(a) * (more + (outer ? 3.56 : 2.66)), 5.55 + Math.sin(a) * (outer ? (key ? 3.44 : 3.04) : 2.00)];
  for (let i = 0; i < blocks; i++) {
    const a = Math.PI * i / blocks + either(0.014, 0.004), b = Math.PI * (i + 1) / blocks - either(0.014, 0.004);
    const key = i === (blocks - 1) / 2;
    gateStone(ps, [archPoint(a, false, key), archPoint(a, true, key),
      archPoint(b, true, key), archPoint(b, false, key)], key ? 3.03 : 2.68 + r() * 0.08,
      key ? pale : blockColor.setHex(body).lerp(light, 0.10 + r() * 0.45).getHex());
  }
  // The spandrels bed onto the arch shoulders and meet the level cap course.
  for (const side of [-1, 1]) {
    for (let i = 0; i < (blocks - 1) / 2; i++) {
      const a = (i + 0.12) * Math.PI / blocks, b = (i + 0.93) * Math.PI / blocks;
      const [ax, ay] = archPoint(a, true, false), [bx, by] = archPoint(b, true, false);
      gateStone(ps, [[side * ax, ay + 0.08], [side * bx, by + 0.08],
        [side * bx, 8.64], [side * ax, 8.64]], 2.48, body);
    }
  }
  for (const side of [-1, 1]) {
    S.box(3.56 + more, 0.86, 2.76, [side * (1.8 + more / 2), 9.11, 0], { color: body, colorTop: pale, flat: true, plain: true });
  }
  // old oak doors, standing open
  for (const side of [-1, 1]) ps.at(side*(2.75 + more),0,1.9,side*0.35,1,() => {
    W.box(0.25,5.4,2.6,[0,2.7,0],{color:C.timber,colorTop:C.timberLight});
    for (const y of [0.87,3.16,4.83]) {
      for (const face of [-1,1]) {
        W.box(0.05,0.15,2.25,[face*0.14,y,-0.06],{color:0x4c4941,colorTop:0x736952,plain:true});
        for (const z of [-0.94,-0.2,0.72]) W.ico(0.073,0,[face*0.181,y,z],{color:0x9b8965,plain:true});
      }
    }
    W.limb(-side*0.16,0.79,-1.13,-side*0.16,4.72,1.05,0.093,0.088,4,{color:0x5b4833,colorTop:0x8b6846});
  });
  // The split lintel bears a carved sun: shallow, chipped rays around a shadowed central boss.
  for (const face of [-1,1]) ps.at(0,8.47,face*1.52,face>0?0:Math.PI,1,() => {
    S.cyl(0.33,0.43,0.13,9,[0,0,0,Math.PI/2,0,0],{color:0x7f8275,colorTop:0xb9b398,plain:true,flat:true});
    S.cyl(0.157,0.196,0.09,8,[0,0,0.12,Math.PI/2,0,0],{color:0xa39c80,colorTop:0xd4c8a6,plain:true,flat:true});
    for (let k=0;k<7;k++) {
      const a=k*Math.PI*2/7,dx=Math.cos(a),dy=Math.sin(a);
      S.limb(dx*0.235,dy*0.235,0.131,dx*0.304,dy*0.304,0.13,0.025,0.037,4,{color:0x5e665e,plain:true});
    }
  });
}

/** One tapered course with a deep, splayed lantern opening on either face. */
function beaconCourse(ps: PropSet, y: number, h: number, lower: number, upper: number, tier: number, id: string): void {
  const limestone = id === 'beacon_bog' || id === 'beacon_downs';
  const warm = id === 'beacon_bog';
  const wornEdges: number[] = [];
  const sides = 12, stone: number[] = [], lights: number[] = [], ashlar = [[], [], [], []] as number[][];
  type Point = [number, number, number];
  const quad = (out: number[], a: Point, b: Point, c: Point, d: Point) => out.push(...a, ...b, ...d, ...b, ...c, ...d);
  for (let face = 0; face < sides; face++) {
    const a = (face - 0.5) * Math.PI * 2 / sides, b = a + Math.PI * 2 / sides;
    const point = (u: number, v: number, depth = 0): Point => {
      const radius = lower + (upper - lower) * v - depth;
      return [(Math.sin(a) * (1-u) + Math.sin(b) * u) * radius, y + h*v,
        (Math.cos(a) * (1-u) + Math.cos(b) * u) * radius];
    };
    const windowFace = tier % 2 === 1 && (face + (tier % 4 === 1 ? 1 : 0)) % 4 === 0;
    const panel = (x0: number, y0: number, x1: number, y1: number) =>
      quad(stone, point(x0, y0), point(x1, y0), point(x1, y1), point(x0, y1));
    // Large fitted stones form a drum. A few short joints interrupt it;
    // the deep courses, rather than a repeating grid, carry its weight.
    const block = (left: number, bottom: number, right: number, top: number, n: number) => {
      const tone = (face * 9 + tier * 5 + n) % 4, out = ashlar[tone];
      const relief = limestone ? -.073 - tone * .016 : -.048 - tone * .012;
      const outer = [point(left,bottom), point(right,bottom), point(right,top), point(left,top)];
      const inner = [point(left+.012,bottom+.009,relief), point(right-.010,bottom+.013,relief),
        point(right-.014,top-.007,relief), point(left+.009,top-.011,relief)];
      quad(out,inner[0],inner[1],inner[2],inner[3]);
      for (let k=0;k<4;k++) {
        const worn = limestone && k === 2 && (face + tier + n) % 4 !== 0;
        quad(worn ? wornEdges : out,outer[k],outer[(k+1)%4],inner[(k+1)%4],inner[k]);
      }
    };
    if (limestone) {
      // Each four-metre drum has three beds. Long stretchers cross the
      // middle of one face and the cut ends turn into the next face.
      const bed1 = 0.285, bed2 = 0.667;
      for (const [row, [bottom, top]] of [[0.016, bed1], [bed1+.014, bed2], [bed2+.014,.982]].entries()) {
        if (windowFace && row === 1) {
          block(.008,bottom,.337,top,row);
          block(.664,bottom,.992,top,row+1);
          continue;
        }
        const bond = face + row + tier;
        if (bond % 3 === 0) {
          block(.008,bottom,.992,top,bond);
        } else {
          const seam = .48 + .21 * Math.sin(face*2.21 + tier*1.67 + row*2.83);
          block(.008,bottom,seam-.012,top,bond);
          block(seam+.012,bottom,.992,top,bond+1);
        }
      }
    } else if (windowFace) {
      block(.008,.02,.337,.975,0); block(.664,.02,.993,.975,1);
      block(.346,.02,.655,.284,2); block(.346,.672,.655,.975,0);
    } else if ((face + tier * 3) % 4 === 0) {
      const seam = .52 + .095 * Math.sin(face * 1.7 + tier);
      block(.008,.02,.992,seam,1); block(.008,seam+.015,.992,.98,0);
    } else if ((face + tier * 3) % 7 === 1) {
      const joint = .42 + .12 * Math.sin(tier);
      block(.008,.02,joint,.98,0); block(joint+.014,.02,.992,.98,2);
    } else block(.008,.02,.992,.98,0);
    if (!windowFace) {
      panel(0, 0, 1, 1);
      continue;
    }
    panel(0, 0, 1, 0.29); panel(0, 0.66, 1, 1);
    panel(0, 0.29, 0.34, 0.66); panel(0.66, 0.29, 1, 0.66);
    const jamb = [point(0.34,0.29), point(0.66,0.29), point(0.66,0.66), point(0.34,0.66)];
    const glass = [point(0.38,0.32,0.34), point(0.62,0.32,0.34), point(0.62,0.63,0.34), point(0.38,0.63,0.34)];
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4;
      quad(stone, jamb[j], jamb[k], glass[k], glass[j]);
    }
    quad(lights, glass[0], glass[1], glass[2], glass[3]);
  }
  const mesh = (verts: number[]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    return geo;
  };
  ps.stone.add(mesh(stone), {color: limestone ? 0x686456 : 0x393841, colorTop: limestone ? 0x8e8b78 : 0x4e4d57, plain: true});
  const blocks = warm ? [0xa99c79,0xb7aa88,0x938971,0xa29d81] : limestone ? [0xa4a591,0xb6b3a1,0x939789,0xafa599] : [0x51515a,0x595761,0x53535b,0x5d5961];
  const litStone = warm ? [0xc2b394,0xd1c3a0,0xb8ae92,0xbeb89b] : limestone ? [0xc0bfaa,0xccc7b2,0xb1b5a6,0xc1b9a7] : [0x686770,0x6c6871,0x666771,0x706b73];
  for (let i = 0; i < ashlar.length; i++) ps.stone.add(mesh(ashlar[i]),
    {color: blocks[i], colorTop: litStone[i], speckle: .085, seed: tier * 17 + i, flat: true, plain: true});
  if (wornEdges.length) ps.stone.add(mesh(wornEdges), {color: warm ? 0xc1ad88 : 0xc1bdab, colorTop: warm ? 0xd6c7a3 : 0xd0cbb7, flat:true, plain:true});
  if (lights.length) ps.glowG.add(mesh(lights), {color: 0xe59243, colorTop: 0xffd584});
}

/** A stone beacon tower. The fire basket sits at `fire:<id>`. */
export function beaconTower(ps: PropSet, id: string, h = 34, seed = 1): void {
  const S = ps.stone, W = ps.wood;
  const tiers = Math.round(h / 4.15), warm = id === 'beacon_bog';
  for (let i = 0; i < tiers; i++) {
    const rad = 4.6 - i / tiers * 1.7, y = i * h / tiers;
    beaconCourse(ps, y, h / tiers, rad, rad - 1.7 / tiers, i, id);
    if (!i) continue;
    // Dressed sills expose bare cut stone beneath the upper drum.
    W.lathe([[rad-.03,-.22],[rad+.10,-.20],[rad+.235,-.085],[rad+.235,.026],
      [rad+.13,.105],[rad-.015,.13]],12,[0,y,0,0,Math.PI/12,0],
      {color:warm?0x594e44:0x42414b,colorTop:warm?0x9d8972:0x85818a,flat:true,plain:true});
  }
  // The battered plinth stops on either side of the door. The threshold stays level with the step.
  const foot = new THREE.LatheGeometry([new THREE.Vector2(4.65,-0.19),new THREE.Vector2(5.07,-0.17),
    new THREE.Vector2(5.02,0.32),new THREE.Vector2(4.79,0.88),new THREE.Vector2(4.52,0.96)],
    16,0.225,Math.PI*2-0.45);
  S.add(foot,{color:0x7e8177,colorTop:0xb6b19b,flat:true,built:true});
  foot.dispose();
  // the door: set back in a porch of dressed stone under a lintel with a keystone, iron straps, a worn step
  W.box(1.5, 2.6, 0.24, [0, 1.3, 4.42], { color: 0x4a3423, colorTop: C.timber });
  for (const y of [0.62, 1.95]) W.box(1.42, 0.1, 0.27, [0, y, 4.43], { color: C.iron, colorTop: C.iron, plain: true });
  W.cyl(0.09, 0.09, 0.05, 8, [0.5, 1.3, 4.57, Math.PI / 2, 0, 0], { color: C.brass, flat: true });
  for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) S.box(0.62 + (k % 2) * 0.16, 0.74, 0.86, [sx * (1.08 + (k % 2) * 0.08), 0.37 + k * 0.74, 4.62], { color: k % 2 ? C.stone : C.stoneLight, colorTop: C.stoneLight, lumpy: 0.04, plain: true, seed: seed + k });
  S.box(3.1, 0.6, 0.95, [0, 3.2, 4.64], { color: C.stoneLight, colorTop: C.stoneLight, lumpy: 0.04, plain: true });
  S.box(0.6, 0.86, 1.02, [0, 3.26, 4.66, 0, 0, 0], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.04, plain: true });
  // (the step in the plain paint: the stone paint mosses whatever faces up, and a step is all top)
  ps.wood.box(2.7, 0.22, 1.3, [0, 0.05, 5.15], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.05, plain: true });
  // The corbels bear against a continuous projecting stone collar. Its
  // undercut, vertical face and sloped coping are separate courses in relief.
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    ps.at(Math.sin(a) * 2.93, h - 2.58, Math.cos(a) * 2.93, a, 1, () => {
      S.loft([[0,.35,.20,0,0],[.48,.40,.24,0,.09],[1.08,.49,.34,0,.22],
        [1.63,.62,.43,0,.44]],8,{color:0x4c4851,colorTop:warm?0x857664:0x77717a,flat:true,plain:true});
    });
  }
  W.lathe([[2.98,-1.54],[3.31,-1.42],[3.49,-1.05],[3.59,-.96],[3.67,-.94],
    [4.20,-.63],[4.42,-.57],[4.43,-.40]], 20, [0,h,0],
    {color:warm?0x50443e:0x35333f,colorTop:warm?0x6c5a4d:0x56505b,flat:true,plain:true});
  W.lathe([[4.43,-.41],[4.42,-.19],[4.31,-.11],[4.30,.19],[4.43,.24],
    [4.45,.39],[4.24,.51],[4.13,.67],[0,.69]], 20,[0,h,0],
    {color:warm?0x695a49:0x504b55,colorTop:warm?0xae9771:0x9e927e,flat:true,plain:true});
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, high = (i + Math.abs(seed)) % 4 === 0 ? 0.82 : 1.18;
    ps.at(Math.sin(a) * 3.78, h + 0.67, Math.cos(a) * 3.78, a, 1, () => {
      S.loft([[0,0.73,0.39,0,0],[0.26,0.75,0.40,0,0],[high,0.60,0.35,0.05,0],
        [high+0.12,0.54,0.31,0.03,0.02]], 6, {color:warm?0x776854:0x6a6262,colorTop:warm?0xb49a72:0xa99a81,flat:true,plain:true});
    });
  }
  // Radial flagstones take the wear where the keeper walks around the basket.
  const flagTones = [0xb9ac91, 0xa8a593, 0xb9b5a1, 0xa99a81];
  for (let i=0;i<16;i++) {
    const flag = new THREE.RingGeometry(1.23,3.87,3,1,i*Math.PI/8+0.009,Math.PI/8-0.018);
    flag.rotateX(-Math.PI/2); flag.translate(0,h+0.705,0);
    W.add(flag,{color:flagTones[(i*7)%4],plain:true}); flag.dispose();
  }
  // Four splayed legs stand in sockets and meet a single forged ring under the bowl.
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.4, c = Math.cos(a), s = Math.sin(a);
    S.cyl(0.29,0.37,0.21,7,[c*1.63,h+0.7,s*1.63],{color:0x7b7d73,colorTop:0xa7a38b,plain:true});
    W.sweep([[c*1.63,h+0.84,s*1.63,0.17],[c*1.59,h+1.07,s*1.59,0.21],
      [c*1.36,h+1.51,s*1.36,0.13],[c*1.06,h+2.1,s*1.06,0.12],
      [c*0.91,h+2.87,s*0.91,0.17]],6,{color:0x484543,colorTop:0x86796b,plain:true});
    W.limb(c*1.39,h+1.47,s*1.39,Math.cos(a+Math.PI/2)*1.39,h+1.47,Math.sin(a+Math.PI/2)*1.39,
      0.059,0.059,5,{color:0x695744,colorTop:0x9d8162,plain:true});
  }
  W.lathe([[0.0, 2.7], [0.8, 2.75], [1.4, 3.1], [1.6, 3.7], [1.5, 3.75], [1.2, 3.3], [0.0, 3.1]], 10, [0, h, 0], { color: 0x2d2f35, colorTop: 0x55585f, flat: true });
  for (let i = 0; i < 7; i++) { const a = i * 0.9; W.limb(Math.cos(a) * 0.9, h + 3.3, Math.sin(a) * 0.9, -Math.cos(a) * 0.7, h + 3.7, -Math.sin(a) * 0.8, 0.13, 0.13, 5, { color: 0x4a3423 }); }
  W.lathe([[1.45,3.38],[1.69,3.47],[1.71,3.62],[1.54,3.67]], 12, [0,h,0],
    {color:0x4f4236,colorTop:0xc69a5a,flat:true,plain:true});
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    ps.at(0, h, 0, a, 1, () => {
      W.sweep([[0,2.87,0.78,0.20],[0,3.13,1.22,0.23],[0,3.55,1.59,0.22],
        [0,3.98,1.83,0.25],[0,4.58,1.92,0.16],[0,4.92,1.82,0.023]], 6,
        {color:0x403a34,colorTop:0xad946e,flat:true,plain:true}, 0.61);
      W.ico(0.128,0,[0,3.57,1.72],{color:0xba9054,plain:true});
    });
  }
  ps.cyl(0, h / 2, 0, 4.4, h / 2);
  ps.spot(`fire:${id}`, 0, h + 3.7, 0);
  ps.spot(`beaconfoot:${id}`, 0, 0, 6.2);
  ps.spot(`beacontop:${id}`, 0, h + 0.7, 2.6);
}
