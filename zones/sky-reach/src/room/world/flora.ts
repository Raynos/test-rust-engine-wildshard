/**
 * Everything that grows: trees, bushes, mushrooms, boulders and flowers,
 * baked per island into one mesh.
 */
import { Vector3 } from 'three';
import { KIND } from '../util/meshBuilder.ts';
import type { MeshBuilder } from '../util/meshBuilder.ts';
import { Rng } from '../util/rng.ts';
import type { Biome, Island } from './island.ts';
import { broadTree, fir, season, tuft } from './crownGrowth.ts';
import { stem } from './growth.ts';
import { detail } from './artDistance.ts';
import { noise2 } from '../util/noise.ts';
import { travel } from '../../travel.ts';
import { pickAt, stamp, stand } from '../../stamps.ts';

export interface TrunkCollider {
  x: number;
  y: number;
  z: number;
  r: number;
  h: number;
  /** A solid crown (a giant mushroom's cap): you can land on it and the camera stays out of it. */
  cap?: { x: number; y: number; z: number; r: number; h: number };
}

/** Circles on an island that must stay clear of flora (buildings, paths, arenas). */
export interface Clearing {
  x: number;
  z: number;
  r: number;
}

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

interface LeafPal {
  lo: number;
  hi: number;
}
const LEAF: Record<string, LeafPal> = {
  green: { lo: 0x3f8436, hi: 0xa6cf4c },
  deep: { lo: 0x357538, hi: 0x86bd48 },
  lime: { lo: 0x5d9a38, hi: 0xc6dc58 },
  gold: { lo: 0xc98a2c, hi: 0xf6d256 },
  amber: { lo: 0xb8642a, hi: 0xf0a444 },
  red: { lo: 0xa8422e, hi: 0xee8146 },
  blossom: { lo: 0xd9768e, hi: 0xffd2d8 },
  cream: { lo: 0xdcb88a, hi: 0xfff0cc },
  pine: { lo: 0x2f6a40, hi: 0x79ac50 },
  olive: { lo: 0x8f8a36, hi: 0xdfcd5e },
  willow: { lo: 0x5a9644, hi: 0xc2da5c },
  storm: { lo: 0x7c7a66, hi: 0xc0b684 },
};
const BARK = { lo: 0x5e3f34, hi: 0x9a6c4e };

/** Orchard and road trees keep the scatter seed and old solid trunk
 * dimensions. Paint and secondary branching have their own spatial seed. */
export function roundCrown(rng: Rng, x: number, y: number, z: number, s: number) {
  const lean = rng.range(0, Math.PI * 2);
  const bend = rng.range(0.15, 0.55) * s;
  const h = rng.range(3.2, 4.8) * s;
  const tip = V(x + Math.cos(lean) * bend, y + h, z + Math.sin(lean) * bend);
  const forks = rng.int(1,2);
  for(let i=0;i<forks*3;i++)rng.next();
  const R = rng.range(1.7, 2.4) * s;
  const lobes=rng.int(3,5);
  for(let i=0;i<lobes*4;i++)rng.next();
  return { h, tip, R };
}

export function roundTree(b: MeshBuilder, rng: Rng, x: number, y: number, z: number, s: number, leaf: LeafPal, bark = BARK): TrunkCollider {
  const { h, tip, R } = roundCrown(rng, x, y, z, s);
  b.reset();
  { // travel: four grown shapes for each colour, leaning the way this one leans
    const n=pickAt(x,z,4),x0=n*17.3;
    if(stamp(b,`tree ${leaf.lo} ${leaf.hi} ${bark.lo} ${n}`,stand(x,y,z,-Math.atan2(tip.z-z,tip.x-x),R/2.05,h/4,R/2.05),(own)=>broadTree(own,x0,0,0,1,4,V(x0+.35,4,0),2.05,leaf,bark,'round'),x0))
      return {x,y,z,r:.3*s*1.1,h:h*.9};
  }
  broadTree(b,x,y,z,s,h,tip,R,leaf,bark,'round');
  return {x,y,z,r:.3*s*1.1,h:h*.9};
}

/** Tall layered conifer. */
export function pineTree(b: MeshBuilder, rng: Rng, x: number, y: number, z: number, s: number, leaf: LeafPal): TrunkCollider {
  const h = rng.range(6, 9.5) * s;
  b.reset();
  for(let i=0;i<12;i++)rng.next();
  { const n=pickAt(x,z,4),x0=n*17.3;
    if(stamp(b,`fir ${leaf.lo} ${n}`,stand(x,y,z,pickAt(z,x,360)/57.3,s,h/7.75,s),(own)=>fir(own,x0,0,0,1,7.75,leaf),x0)) return { x, y, z, r: 0.34 * s, h: h * 0.5 };
  }
  fir(b,x,y,z,s,h,leaf);
  return { x, y, z, r: 0.34 * s, h: h * 0.5 };
}

/** Wind-carved tree of the heights: trunk thrown sideways, leaf in flat pads. */
export function windTree(b: MeshBuilder, rng: Rng, x: number, y: number, z: number, s: number, leaf: LeafPal, windX: number, windZ: number): TrunkCollider {
  const h = rng.range(2.4, 3.8) * s;
  const reach = rng.range(1.6, 2.8) * s;
  const p2 = V(x + windX * reach, y + h, z + windZ * reach);
  const r0 = 0.26 * s;
  b.reset();
  const pads = rng.int(3, 5);
  for(let i=0;i<pads*4;i++)rng.next();
  { const n=pickAt(x,z,3),x0=n*17.3;     // the wind bends them all one way, so they are not turned
    if(stamp(b,`windtree ${leaf.lo} ${n}`,stand(x,y,z,0,s,h/3.1,s),(own)=>broadTree(own,x0,0,0,1,3.1,V(x0+windX*2.2,3.1,windZ*2.2),1.89,leaf,BARK,'running'),x0)) return { x, y, z, r: r0, h: h * 0.7 };
  }
  broadTree(b,x,y,z,s,h,p2,1.89*s,leaf,BARK,'running');
  return { x, y, z, r: r0, h: h * 0.7 };
}

/** Willow: a dome of hanging strands. */
export function willowHeight(rng: Rng, s: number): number {
  const h = rng.range(4, 5.5) * s;
  for (let i = 0; i < 33; i++) rng.next();
  return h;
}

export function willowTree(b: MeshBuilder, rng: Rng, x: number, y: number, z: number, s: number, leaf: LeafPal): TrunkCollider {
  const h = willowHeight(rng, s);
  b.reset();
  { const n=pickAt(x,z,3),x0=n*17.3;
    if(stamp(b,`willow ${leaf.lo} ${n}`,stand(x,y,z,pickAt(z,x,360)/57.3,s,h/4.75,s),(own)=>broadTree(own,x0,0,0,1,4.75,V(x0,4.75,0),2.44,leaf,BARK,'willow'),x0)) return { x, y, z, r: 0.4 * s, h: h * 0.9 };
  }
  broadTree(b,x,y,z,s,h,V(x,y+h,z),2.44*s,leaf,BARK,'willow');
  return { x, y, z, r: 0.4 * s, h: h * 0.9 };
}

/** Giant mushroom with glowing gills (the Underglow's lamps). */
export function mushroom(b: MeshBuilder, rng: Rng, x: number, y: number, z: number, s: number, cap: LeafPal, glow = 0xffb45a, at?: number): TrunkCollider {
  const h = at ?? rng.range(2.2, 5.5) * s;
  const lean = at === undefined ? rng.range(0, Math.PI * 2) : 0;
  const tip = V(x + Math.cos(lean) * h * 0.14, y + h, z + Math.sin(lean) * h * 0.14);
  const r0 = (0.22 + h * 0.035) * s;
  b.reset();
  // travel: three heights of each colour, with their spots where they first fell
  const tall = h / s < 3.2 ? 2.7 : h / s < 4.3 ? 3.75 : 4.9, wide = (0.9 + h * 0.34) * s;
  if (at === undefined && stamp(b, `mushroom ${cap.lo} ${glow} ${tall}`, stand(x, y, z, -lean, wide / (0.9 + tall * 0.34), h / tall, wide / (0.9 + tall * 0.34)), (own) => { mushroom(own, new Rng(Math.round(tall * 100)), 0, 0, 0, 1, cap, glow, tall); })) {
    const spots = rng.int(3, 6); for (let i = 0; i < spots * 2; i++) rng.next();
    return { x, y, z, r: r0 * 1.1, h: h * 0.9, cap: { x: tip.x, y: tip.y - wide * 0.12, z: tip.z, r: wide * 0.8, h: wide * 0.42 } };
  }
  b.pole(V(x, y - 0.3, z), tip, r0, 7, { color: [0xbfa58e, 0xf2e2c8], ao: [0.6, 1] }, r0 * 0.7);
  const R = (0.9 + h * 0.34) * s;
  b.push().translate(tip.x, tip.y - R * 0.08, tip.z).rotateZ(Math.cos(lean) * -0.16).rotateX(Math.sin(lean) * 0.16);
  // cap: a squashed dome with a paler rim, gills glowing underneath
  b.lathe(
    [
      [R * 0.9, -0.05 * R],
      [R * 1.0, 0],
      [R * 0.96, R * 0.1],
      [R * 0.72, R * 0.32],
      [R * 0.35, R * 0.48],
      [0.001, R * 0.52],
    ],
    12,
    { color: [cap.lo, cap.hi], kind: KIND.foliage, sss: 0.35, ao: [0.8, 1], jitter: 0.04 },
  );
  b.cyl(R * 0.9, r0 * 0.8, R * 0.16, 12, { color: glow, kind: KIND.glow, emissive: 2.2 }, 0, -0.2 * R, 0, true);
  // spots
  const spots = rng.int(3, 6);
  for (let i = 0; i < spots; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = R * rng.range(0.2, 0.75);
    const sy = R * (0.5 - (d / R) * (d / R) * 0.38);
    b.blob(R * 0.1, R * 0.04, R * 0.1, 0, { color: 0xfff0d8, ao: 1 }, Math.cos(a) * d, sy, Math.sin(a) * d);
  }
  b.pop();
  return { x, y, z, r: r0 * 1.1, h: h * 0.9, cap: { x: tip.x, y: tip.y - R * 0.12, z: tip.z, r: R * 0.8, h: R * 0.42 } };
}

/** Dead, lightning-bitten tree of the storm heights. */
export function bareTree(b: MeshBuilder, rng: Rng, x: number, y: number, z: number, s: number): TrunkCollider {
  const h = rng.range(3, 5) * s;
  b.reset();
  const top = V(x + rng.range(-0.5, 0.5), y + h, z + rng.range(-0.5, 0.5));
  // Stay on the same scatter sequence. The breaks are local to this
  // particular tree and consume no more random numbers from the island.
  const { sin, cos } = Math;
  const axis = sin(.391 * x + .569 * z) * 4.17;
  const bark = 0x8f5d46, heart = 0xdb9a5d, char = 0x4a3040;
  const foot = V(x, y, z);
  const trunk = (v: number) => {
    const sway = sin(v * Math.PI) * cos(9.43 * v) * s;
    return foot.clone().lerp(top, v).add(V(.155 * sway * cos(axis), 0, .177 * sway * sin(axis)));
  };
  const line = [V(x, y - .45, z), foot, trunk(.279), trunk(.494), trunk(.741), top];
  stem(b, line, { r: .35 * s, end: .093 * s, sides: 6, colour: bark, tip: char, grain: 8, rib: .17, twist: .488 });
  const close = detail(b, 'near');
  for (let j = 0; j < 4; j++) {
    const a = axis + j * 1.569;
    const point = (r: number, height: number) => V(x + cos(a) * r * s, y + height * s, z + sin(a) * r * s);
    stem(b, [point(.05, .83), point(.346, .124), point(.816, -.287)],
      { r: .119 * s, end: .042 * s, sides: 4, colour: char, tip: bark, twist: .656, rib: .134 });
  }
  // A pale fresh splinter juts out of the hollow, blackened fork.
  for (const sign of [-1, 1]) {
    const shoulder = top.clone().add(V(.053 * s * sign, -.114 * s, 0));
    const peak = top.clone().add(V(.178 * s * sign, (.327 + .139 * sign) * s, -.063 * s));
    b.pole(shoulder, peak, .081 * s, 4, { color: [char, sign > 0 ? heart : bark] }, .008 * s);
  }
  close();
  for (let i = 0; i < 4; i++) {
    const t = rng.range(0.4, 0.9);
    const a = rng.range(0, Math.PI * 2);
    const len = rng.range(0.8, 1.8) * s;
    const start = trunk(t);
    const lift = .91 + .424 * sin(1.882 * i + axis);
    const at = (u: number, v: number, offset: number) => start.clone()
      .add(V(cos(a + offset) * len * u, len * v * lift, sin(a + offset) * len * u));
    const crook = at(.383, .191, .17);
    const elbow = at(.695, .531, -.092);
    stem(b, [start, crook, elbow, at(1, .782, -.244)],
      { r: .133 * s, end: .019 * s, sides: 4, colour: i % 2 ? bark : 0x855344, tip: char, grain: 8, twist: -.319 });
    const mid = detail(b, 'throughMid');
    stem(b, [elbow, at(.77, .941, .035), at(.907, 1.168, .039)],
      { r: .048 * s, end: .009 * s, sides: 3, colour: char, tip: heart });
    if (i % 2 === 1) {
      stem(b, [crook, at(.573, .513, .484), at(.602, .92, .773)],
        { r: .071 * s, end: .012 * s, sides: 3, colour: bark, tip: char });
    }
    mid();
  }
  return { x, y, z, r: 0.26 * s, h: h * 0.8 };
}

export function bush(b: MeshBuilder, rng: Rng, x: number, y: number, z: number, s: number, leaf: LeafPal): void {
  b.reset();
  const n = rng.int(2, 3), kind = pickAt(x, z, 4), x0 = kind * 17.3;
  const stamped = stamp(b, `bush ${leaf.lo} ${leaf.hi} ${kind}`, stand(x, y, z, pickAt(z, x, 360) / 57.3, s), (own) => {
    for (let i = 0; i < 2 + (kind & 1); i++) { const a = i * 2.4 + kind, r = .6 + .12 * i; tuft(own, season(x0, i, 0), V(x0 + Math.cos(a) * .3, r * .36, Math.sin(a) * .3), r * 1.04, leaf, 12, .89, .29); }
  }, x0);
  for (let i = 0; i < n; i++) {
    const r = rng.range(0.5, 0.9) * s;
    const p=V(x+rng.range(-.5,.5)*s,y+r*.36,z+rng.range(-.5,.5)*s);
    if (stamped) continue;
    tuft(b,season(p.x,p.y,p.z),p,r*1.04,leaf,12,.89,.29);
  }
}

export function boulder(b: MeshBuilder, rng: Rng, x: number, y: number, z: number, s: number, color: [number, number]): void {
  b.reset();
  const turn = rng.range(0, 6), tip = rng.range(-0.3, 0.3), wide = [rng.range(0.8, 1.3), rng.range(0.55, 0.9), rng.range(0.8, 1.2)], kind = pickAt(x, z, 4);
  if (stamp(b, `boulder ${color} ${kind}`, stand(x, y + s * 0.25, z, turn, s * wide[0], s * wide[1], s * wide[2]), (own) => { (own as unknown as { seed: number }).seed = 1 + kind; own.rotateX(tip); own.blob(1, 1, 1, 1, { color, kind: KIND.rock, ao: [0.6, 1], lump: [0.22, 0.9] }); })) return;
  b.push().translate(x, y + s * 0.25, z).rotateY(turn).rotateX(tip);
  b.blob(s * wide[0], s * wide[1], s * wide[2], 1, { color, kind: KIND.rock, ao: [0.6, 1], lump: [0.22, 0.9] });
  b.pop();
}

/** Standing stone / ruin shard. */
export function menhir(b: MeshBuilder, rng: Rng, x: number, y: number, z: number, s: number, color: [number, number]): void {
  b.reset();
  b.push().translate(x, y - 0.3, z).rotateY(rng.range(0, 6)).rotateZ(rng.range(-0.12, 0.12));
  b.cyl(0.35 * s, 0.6 * s, rng.range(2.2, 4.2) * s, 5, { color, kind: KIND.rock, ao: [0.6, 1] });
  b.pop();
}

function flowerPatch(b: MeshBuilder, rng: Rng, isl: Island, cx: number, cz: number, radius: number, count: number, color: number, center = 0xffe27a): void {
  b.reset();
  for (let i = 0; i < count; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = radius * Math.sqrt(rng.next());
    const x = cx + Math.cos(a) * d;
    const z = cz + Math.sin(a) * d;
    const y = isl.topY(x, z, 0.04);
    if (y === null) continue;
    const s = rng.range(0.1, 0.17);
    const h = rng.range(0.3, 0.55);
    b.push().translate(x, y + h, z).rotateY(rng.range(0, 3));
    b.blob(s, s * 0.45, s, travel.on ? -1 : 0, { color, kind: KIND.foliage, sway: 0.7, sss: 0.8, ao: 1 });
    b.blob(s * 0.4, s * 0.4, s * 0.4, 0, { color: center, kind: KIND.foliage, sway: 0.7, ao: 1 }, 0, s * 0.3, 0);
    b.pop();
  }
}

const FLOWER_COLORS = [0xfff4e0, 0xffd95a, 0xff8f6a, 0xf7a8c4, 0xffc27a, 0xe8607a];

interface BiomeFlora {
  /** trees per 1000 m² */
  trees: number;
  bushes: number;
  boulders: number;
  flowers: number;
  tree: (b: MeshBuilder, rng: Rng, x: number, y: number, z: number, s: number) => TrunkCollider;
  bushLeaf: LeafPal;
  rock: [number, number];
}

const WIND = { x: 0.86, z: 0.5 };
const pick = (rng: Rng, ...names: string[]) => LEAF[rng.pick(names)];

const BIOME_FLORA: Record<Biome, BiomeFlora> = {
  meadow: {
    trees: 2.2, bushes: 3, boulders: 1.6, flowers: 9,
    tree: (b, r, x, y, z, s) => (r.chance(0.2) ? pineTree(b, r, x, y, z, s * 0.9, LEAF.pine) : roundTree(b, r, x, y, z, s, pick(r, 'green', 'green', 'lime', 'gold'))),
    bushLeaf: LEAF.lime, rock: [0xb99676, 0xe8d2b0],
  },
  village: {
    trees: 1.6, bushes: 2.5, boulders: 0.6, flowers: 10,
    tree: (b, r, x, y, z, s) => roundTree(b, r, x, y, z, s, pick(r, 'green', 'lime', 'blossom', 'gold')),
    bushLeaf: LEAF.lime, rock: [0xbd9a7a, 0xecd6b4],
  },
  forest: {
    trees: 9, bushes: 5, boulders: 1.4, flowers: 4,
    tree: (b, r, x, y, z, s) => (r.chance(0.45) ? pineTree(b, r, x, y, z, s, LEAF.pine) : roundTree(b, r, x, y, z, s * 1.15, pick(r, 'deep', 'green', 'deep', 'amber'))),
    bushLeaf: LEAF.deep, rock: [0xa88a72, 0xd8c2a2],
  },
  farm: {
    trees: 1.0, bushes: 2, boulders: 0.5, flowers: 6,
    tree: (b, r, x, y, z, s) => roundTree(b, r, x, y, z, s * 0.9, pick(r, 'lime', 'gold', 'green')),
    bushLeaf: LEAF.gold, rock: [0xb99676, 0xe8d2b0],
  },
  lake: {
    trees: 2.6, bushes: 3.5, boulders: 2, flowers: 8,
    tree: (b, r, x, y, z, s) => (r.chance(0.5) ? willowTree(b, r, x, y, z, s, LEAF.willow) : roundTree(b, r, x, y, z, s, pick(r, 'green', 'lime'))),
    bushLeaf: LEAF.willow, rock: [0xb49a80, 0xe2d0b4],
  },
  orchard: {
    trees: 5, bushes: 2, boulders: 0.6, flowers: 12,
    tree: (b, r, x, y, z, s) => roundTree(b, r, x, y, z, s * 0.85, pick(r, 'blossom', 'blossom', 'cream', 'lime')),
    bushLeaf: LEAF.lime, rock: [0xbd9a7a, 0xecd6b4],
  },
  ruin: {
    trees: 1.8, bushes: 3, boulders: 2.4, flowers: 6,
    tree: (b, r, x, y, z, s) => roundTree(b, r, x, y, z, s, pick(r, 'green', 'gold', 'lime')),
    bushLeaf: LEAF.green, rock: [0xbfa890, 0xf0e2c8],
  },
  underglow: {
    trees: 4.5, bushes: 3, boulders: 2.5, flowers: 2,
    tree: (b, r, x, y, z, s) => (r.chance(0.7) ? mushroom(b, r, x, y, z, s, r.chance(0.5) ? { lo: 0xa85a78, hi: 0xf2a37c } : { lo: 0xb8805a, hi: 0xf6d8a0 }) : willowTree(b, r, x, y, z, s * 0.8, LEAF.olive)),
    bushLeaf: LEAF.olive, rock: [0x8a6878, 0xc4a0a0],
  },
  mushroom: {
    trees: 8, bushes: 2, boulders: 2, flowers: 2,
    tree: (b, r, x, y, z, s) => mushroom(b, r, x, y, z, s * r.range(0.8, 1.5), r.chance(0.5) ? { lo: 0xb05a70, hi: 0xf7a877 } : { lo: 0xc08a50, hi: 0xffe2a6 }),
    bushLeaf: LEAF.olive, rock: [0x8e6a7c, 0xc8a4a4],
  },
  heights: {
    trees: 4.5, bushes: 4, boulders: 3.5, flowers: 10,
    tree: (b, r, x, y, z, s) => (r.chance(0.45) ? roundTree(b, r, x, y, z, s * 0.9, pick(r, 'red', 'gold', 'amber')) : windTree(b, r, x, y, z, s * 1.2, pick(r, 'olive', 'gold', 'red'), WIND.x, WIND.z)),
    bushLeaf: LEAF.olive, rock: [0xc4a288, 0xf0dcc0],
  },
  shrine: {
    trees: 4.2, bushes: 3.5, boulders: 2.4, flowers: 14,
    tree: (b, r, x, y, z, s) => (r.chance(0.6) ? roundTree(b, r, x, y, z, s * 0.95, pick(r, 'blossom', 'blossom', 'cream', 'red')) : windTree(b, r, x, y, z, s * 1.2, pick(r, 'blossom', 'cream', 'red'), WIND.x, WIND.z)),
    bushLeaf: LEAF.gold, rock: [0xd0bca4, 0xf6ead4],
  },
  crag: {
    trees: 2.6, bushes: 3, boulders: 5, flowers: 5,
    tree: (b, r, x, y, z, s) => (r.chance(0.4) ? pineTree(b, r, x, y, z, s * 0.75, LEAF.olive) : windTree(b, r, x, y, z, s, pick(r, 'red', 'olive'), WIND.x, WIND.z)),
    bushLeaf: LEAF.olive, rock: [0xb8947c, 0xe6ccb0],
  },
  storm: {
    trees: 0.8, bushes: 0.8, boulders: 4, flowers: 0,
    tree: (b, r, x, y, z, s) => bareTree(b, r, x, y, z, s),
    bushLeaf: LEAF.storm, rock: [0x8c7a98, 0xc6b4c4],
  },
  pirate: {
    trees: 2.8, bushes: 3.5, boulders: 3, flowers: 3,
    tree: (b, r, x, y, z, s) => (r.chance(0.5) ? bareTree(b, r, x, y, z, s) : windTree(b, r, x, y, z, s, LEAF.olive, WIND.x, WIND.z)),
    bushLeaf: LEAF.olive, rock: [0xa88672, 0xd8bea4],
  },
};

/** Scatter biome flora over an island, avoiding clearings and paths. */
export function dressIsland(isl: Island, b: MeshBuilder, rng: Rng, clearings: Clearing[], colliders: TrunkCollider[], densityMul = 1): void {
  const d = isl.def;
  const f = BIOME_FLORA[d.biome];
  const area = Math.PI * d.r * d.r * 0.82;
  const k = (area / 1000) * densityMul;
  const blocked = (x: number, z: number, pad: number): boolean => {
    for (const c of clearings) if (Math.hypot(c.x - x, c.z - z) < c.r + pad) return true;
    if (isl.pathMask(x - d.x, z - d.z) > 0.15) return true;
    if (d.ponds) for (const p of d.ponds) if (Math.hypot(d.x + p.x - x, d.z + p.z - z) < p.r * 1.05 + pad) return true;
    return false;
  };
  const placed: { x: number; z: number; r: number }[] = [];
  const far = (x: number, z: number, r: number) => {
    for (const p of placed) if (Math.hypot(p.x - x, p.z - z) < p.r + r) return false;
    return true;
  };

  // trees clump: noise field decides where the groves are
  const treeN = Math.round(f.trees * k);
  for (let i = 0, tries = 0; i < treeN && tries < treeN * 14; tries++) {
    const p = isl.randomPoint(rng, 0.86);
    if (blocked(p.x, p.z, 2.2)) continue;
    const grove = noise2(p.x * 0.06 + d.seed, p.z * 0.06, d.seed + 3);
    if (grove < -0.15 && rng.chance(0.75)) continue;
    const s = rng.range(0.8, 1.35) * (d.r < 12 ? 0.75 : 1);
    if (!far(p.x, p.z, 2.4 * s)) continue;
    placed.push({ x: p.x, z: p.z, r: 2.4 * s });
    colliders.push(f.tree(b, rng, p.x, p.y, p.z, s));
    i++;
  }
  const bushN = Math.round(f.bushes * k);
  for (let i = 0; i < bushN; i++) {
    const p = isl.randomPoint(rng, 0.93);
    if (blocked(p.x, p.z, 0.8)) continue;
    bush(b, rng, p.x, p.y, p.z, rng.range(0.7, 1.3), f.bushLeaf);
  }
  const rockN = Math.round(f.boulders * k);
  for (let i = 0; i < rockN; i++) {
    const p = isl.randomPoint(rng, 0.97, 0.2);
    if (blocked(p.x, p.z, 1)) continue;
    const s = rng.range(0.35, 1.5) * (rng.chance(0.12) ? 1.8 : 1);
    boulder(b, rng, p.x, p.y, p.z, s, f.rock);
    if (s > 1.1) colliders.push({ x: p.x, y: p.y, z: p.z, r: s * 0.85, h: s * 0.9 });
  }
  if (d.biome === 'ruin' || d.biome === 'shrine' || d.biome === 'crag' || d.biome === 'storm') {
    const n = Math.round(k * 1.8);
    for (let i = 0; i < n; i++) {
      const p = isl.randomPoint(rng, 0.9, 0.3);
      if (blocked(p.x, p.z, 1.2)) continue;
      menhir(b, rng, p.x, p.y, p.z, rng.range(0.7, 1.4), f.rock);
      colliders.push({ x: p.x, y: p.y, z: p.z, r: 0.6, h: 2.5 });
    }
  }
  // flowers in drifts of one colour
  const patches = Math.round((f.flowers * k) / 3);
  for (let i = 0; i < patches; i++) {
    const p = isl.randomPoint(rng, 0.9);
    if (blocked(p.x, p.z, 0.5)) continue;
    flowerPatch(b, rng, isl, p.x, p.z, rng.range(1.2, 3.4), rng.int(9, 22), rng.pick(FLOWER_COLORS));
  }
}
