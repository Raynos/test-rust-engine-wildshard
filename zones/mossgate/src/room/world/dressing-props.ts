// Little story props for the hills, each modelled at the local origin facing
// +z on level ground (the caller seats it with `ps.at`). Things a villager
// could sit on bring a `seat:<name>` spot.
import { mulberry32 } from '../core/math.ts';
import { C, barrel, basket, crate, hayBale, signPost } from '../art/kit.ts';
import type { PropSet } from '../art/kit.ts';
import { GREENS, cairn, flowers, hangingLantern, leafBall, logSeat, rock, toadstool } from './dressing-kit.ts';
import { COUNTRY_PAINT, postById } from './posts.ts';

/**
 * A signpost with two to four arms pointing along `yaws` (radians, 0 = +z). `paints`: the tail of each board is
 * painted in a colour (the one its country has on the map), on both faces.
 */
export function fingerPost(ps: PropSet, yaws: number[], seed: number, paints?: number[]): void {
  const W = ps.wood;
  const r = mulberry32(seed);
  const top = 2.3 + Math.max(0, yaws.length - 3) * 0.42;
  W.limb(0, -0.3, 0, 0.02, top + 0.4, 0, 0.09, 0.07, 6, { color: C.timber, colorTop: C.timberLight });
  W.cone(0.14, 0.25, 6, [0.02, top + 0.38, 0], { color: C.timber });
  yaws.forEach((yaw, i) => {
    const cols = [0xe8d6a8, C.plankLight, 0xd9c79a];
    // board along local +x after turning, so x points along yaw
    ps.at(0, top - i * 0.42, 0, yaw - Math.PI / 2, 1, () => {
      W.box(1.05, 0.3, 0.06, [0.6, 0, 0, 0, 0, (r() - 0.5) * 0.06], { color: cols[i % 3] });
      W.cone(0.15, 0.2, 3, [1.22, 0, 0, 0, 0, -Math.PI / 2, 1, 1, 0.4], { color: cols[i % 3] });
      W.box(0.6, 0.04, 0.07, [0.62, 0.02, 0.01], { color: 0x5e4630 }); // painted lettering
      if (paints) W.box(0.17, 0.31, 0.075, [0.19, 0, 0], { color: paints[i], colorTop: paints[i] });
    });
  });
  ps.cyl(0, 1.3, 0, 0.14, 1.5);
}

/** The fingerpost at one of the roads' forks, its arms and their paint read from the table in posts.ts. */
export function forkPost(ps: PropSet, id: string): void {
  const p = postById(id);
  fingerPost(ps, p.arms.map((a) => Math.atan2(a.dx, a.dz)), p.seed, p.arms.map((a) => COUNTRY_PAINT[a.zone]));
}

export function hayCart(ps: PropSet, seed: number): void {
  const W = ps.wood;
  const r = mulberry32(seed);
  W.box(2.4, 0.14, 1.5, [0, 0.9, 0], { color: C.timberLight });
  for (const s of [-1, 1]) W.box(2.4, 0.5, 0.08, [0, 1.2, s * 0.72], { color: C.plank });
  for (const s of [-1, 1]) {
    W.cyl(0.55, 0.55, 0.1, 10, [0, 0.55, s * 0.82, Math.PI / 2, 0, 0], { color: C.timber, flat: true });
    W.cyl(0.12, 0.12, 0.16, 6, [0, 0.55, s * 0.82, Math.PI / 2, 0, 0], { color: C.iron });
  }
  // hay piled high
  W.ico(1.1, 1, [0, 1.6, 0, 0, r(), 0, 1.25, 0.55, 0.75], { color: 0xc49a48, colorTop: 0xe6c768, lumpy: 0.12, seed });
  for (let i = 0; i < 6; i++) ps.leaf.cone(0.08, 0.5, 3, [(r() - 0.5) * 2, 1.9, (r() - 0.5) * 1, r(), r() * 6, r() - 0.5], { color: 0xe0c060, sway: [0, 0.5] });
  for (const s of [-1, 1]) W.limb(1.2, 0.85, s * 0.45, 2.7, 0.3, s * 0.4, 0.05, 0.04, 4, { color: C.timber });
  W.limb(-1.3, 1.5, 0.3, -0.4, 2.4, 0.4, 0.03, 0.03, 3, { color: C.timberLight }); // a pitchfork
  ps.box(0, 1.0, 0, 1.3, 1.0, 0.85);
}

export function beehives(ps: PropSet, n: number, seed: number): void {
  const r = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 1.3;
    ps.wood.box(0.8, 0.5, 0.6, [x, 0.25, 0], { color: C.timber });
    // straw skeps
    ps.wood.lathe([[0, 0], [0.42, 0], [0.45, 0.25], [0.4, 0.55], [0.26, 0.8], [0, 0.88]], 9, [x, 0.5, 0, 0, r(), 0], { color: 0xc49a48, colorTop: 0xe0be62, flat: true });
    for (let k = 1; k < 4; k++) ps.wood.cyl(0.44 - k * 0.04, 0.45 - k * 0.04, 0.03, 9, [x, 0.5 + k * 0.2, 0], { color: 0x9c7a34 });
    ps.wood.box(0.14, 0.08, 0.05, [x, 0.56, 0.42], { color: 0x2a2523 });
    for (let k = 0; k < 3; k++) ps.glowG.ico(0.03, 0, [x + (r() - 0.5), 1.2 + r() * 0.6, (r() - 0.5) + 0.4], { color: 0xffd23a });
  }
  ps.box(0, 0.65, 0, n * 0.65, 0.65, 0.45);
}

export function scarecrow(ps: PropSet, seed: number): void {
  const W = ps.wood, L = ps.leaf;
  const r = mulberry32(seed);
  W.limb(0, -0.3, 0, 0, 2.4, 0, 0.07, 0.06, 5, { color: C.timber });
  W.limb(-1.0, 1.75, 0, 1.0, 1.75, 0, 0.05, 0.05, 4, { color: C.timber });
  W.box(0.75, 0.85, 0.4, [0, 1.5, 0, 0, 0, 0.05], { color: C.clothBlue, colorTop: 0x5a8fd0 });
  for (const s of [-1, 1]) W.box(0.7, 0.22, 0.24, [s * 0.6, 1.75, 0, 0, 0, s * -0.12], { color: C.clothBlue });
  for (const s of [-1, 1]) L.cone(0.1, 0.3, 4, [s * 1.0, 1.75, 0, 0, 0, s * Math.PI / 2], { color: 0xe0c060, sway: [0.3, 0.6] });
  W.ico(0.3, 1, [0, 2.2, 0, 0, 0, 0, 1, 1.1, 1], { color: 0xe8d6a8 });
  W.box(0.07, 0.07, 0.02, [-0.1, 2.25, 0.29], { color: C.coal });
  W.box(0.07, 0.07, 0.02, [0.1, 2.25, 0.29], { color: C.coal });
  W.cyl(0.45, 0.45, 0.04, 10, [0, 2.4, 0], { color: 0x8a6a3a });
  W.cone(0.25, 0.42, 8, [0, 2.42, 0, 0.1, 0, 0.1], { color: 0x8a6a3a, colorTop: 0xa8844a });
  W.box(0.2, 0.08, 0.02, [0.2, 1.6, 0.21, 0, 0, 0.3], { color: C.cloth }); // a patch
  // a crow on the arm
  W.ico(0.12, 0, [0.8 * (r() > 0.5 ? 1 : -1), 1.9, 0, 0, 0, 0, 1.3, 1, 1], { color: 0x2a2730 });
  ps.cyl(0, 1.2, 0, 0.15, 1.3);
}

export function washingLine(ps: PropSet, seed: number): void {
  const W = ps.wood;
  const r = mulberry32(seed);
  for (const s of [-1, 1]) W.limb(s * 2.6, -0.2, 0, s * 2.6, 2.1, 0, 0.06, 0.05, 4, { color: C.timber });
  W.limb(-2.6, 2.05, 0, 2.6, 2.05, 0, 0.012, 0.012, 3, { color: C.rope });
  const cols = [0xf2ead8, C.clothBlue, C.cloth, 0xf2ead8, C.clothGreen, C.clothGold];
  for (let i = 0; i < 6; i++) ps.leaf.box(0.5 + r() * 0.3, 0.6 + r() * 0.3, 0.03, [-2.0 + i * 0.8, 1.6, 0], { color: cols[i], sway: [0.5, 0], flat: true });
  for (const s of [-1, 1]) ps.cyl(s * 2.6, 1.0, 0, 0.1, 1.1);
}

/** A shepherd's hut on iron wheels, steps at the door; a smoking stovepipe. */
export function shepherdHut(ps: PropSet, name: string): void {
  const W = ps.wood, S = ps.stone;
  W.box(3.4, 1.7, 2.0, [0, 1.55, 0], { color: 0x3f6f5a, colorTop: 0x5a8f72 });
  for (let i = 0; i < 6; i++) W.box(3.42, 0.04, 2.02, [0, 0.85 + i * 0.28, 0], { color: 0x355e4c });
  // curved tin roof
  W.cyl(1.25, 1.25, 3.7, 10, [-1.85, 2.15, 0, 0, 0, -Math.PI / 2, 1, 1, 1], { color: 0x7a3a2c, colorTop: 0x9a4a36, flat: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    W.cyl(0.4, 0.4, 0.1, 9, [sx * 1.15, 0.4, sz * 1.05, Math.PI / 2, 0, 0], { color: C.iron, flat: true });
  }
  W.box(0.8, 1.3, 0.06, [0.6, 1.4, 1.02], { color: 0x8a3b2c });
  ps.glowG.box(0.5, 0.4, 0.04, [-0.8, 1.8, 1.02], { color: C.glowWarm, colorTop: C.glowHot });
  for (let i = 0; i < 3; i++) W.box(0.8, 0.08, 0.32, [0.6, 0.2 + i * 0.25, 1.9 - i * 0.28], { color: C.plank });
  W.cyl(0.08, 0.08, 1.2, 6, [-1.1, 2.8, -0.4], { color: C.iron });
  ps.spot(`smoke:${name}`, -1.1, 4.2, -0.4);
  S.ico(0.3, 0, [1.9, 0.1, 0.8], { color: C.stone, flat: true });
  ps.box(0, 1.4, 0, 1.75, 1.4, 1.1);
  ps.spot(`seat:${name}_step`, 0.6, 0.45, 1.6, 0);
}

/** A wayside shrine: a little stone house on a post, a candle, flowers and offerings. */
export function wayShrine(ps: PropSet, seed: number, moss = 0x5a8a3c): void {
  const S = ps.stone, W = ps.wood;
  S.cyl(0.6, 0.75, 0.3, 7, [0, -0.1, 0], { color: C.stoneDark, colorTop: C.stone, lumpy: 0.05, flat: true });
  S.box(0.4, 1.1, 0.4, [0, 0.7, 0], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.04, seed });
  S.box(0.8, 0.7, 0.6, [0, 1.6, 0], { color: C.stoneLight, lumpy: 0.03, seed });
  S.box(0.5, 0.45, 0.1, [0, 1.6, 0.26], { color: 0x3a3530 });
  W.cyl(0.03, 0.03, 0.12, 5, [0, 1.42, 0.2], { color: 0xf2ead8 });
  ps.glowG.ico(0.05, 0, [0, 1.6, 0.2], { color: C.glowHot });
  ps.leaf.cone(0.65, 0.5, 4, [0, 1.95, 0, 0, Math.PI / 4, 0], { color: moss, colorTop: 0x93c552, lumpy: 0.04 });
  flowers(ps, 0.4, 0, 0.5, seed, 4);
  basket(ps, -0.45, 0.5, 0, 0.6);
  ps.cyl(0, 1.0, 0, 0.45, 1.1);
}

/** A fallen statue's hand, big as a cart, fingers curled out of the turf. */
export function statueHand(ps: PropSet, seed: number, name: string): void {
  const S = ps.stone;
  const col = { color: 0x8d8a7c, colorTop: 0xb8b3a0, lumpy: 0.05, flat: true, seed };
  S.box(2.2, 0.9, 1.6, [0, 0.2, 0, 0.1, 0, 0.05], col); // palm, half sunk
  S.limb(-1.0, 0.3, 0.5, -1.7, 0.7, 1.1, 0.32, 0.28, 6, col); // thumb
  for (let i = 0; i < 4; i++) {
    const x = -0.75 + i * 0.5, len = 1.3 - Math.abs(i - 1.5) * 0.25;
    S.limb(x, 0.5, -0.7, x, 1.4 + len * 0.2, -1.1 - len * 0.4, 0.22, 0.2, 6, col);
    S.limb(x, 1.4 + len * 0.2, -1.1 - len * 0.4, x + 0.05, 1.9 + len * 0.3, -0.6 - len * 0.2, 0.2, 0.17, 6, col);
  }
  S.cyl(1.0, 1.05, 0.9, 8, [1.2, -0.3, 0.2, 0, 0, Math.PI / 2], { ...col, colorTop: 0xa09b8a }); // the broken wrist
  ps.leaf.ico(0.5, 1, [0.4, 0.75, 0.3, 0, 0, 0, 1.6, 0.25, 1.2], { color: 0x3f7a2e, colorTop: 0x7db548, lumpy: 0.06 });
  ps.box(0.1, 0.7, -0.2, 1.4, 0.8, 1.2);
  ps.spot(`seat:${name}`, 0.0, 0.66, 0.4, 0);
}

/** A fishing jetty out over water (local +z runs out over the water), with a rod propped at the end. */
export function fishingJetty(ps: PropSet, len: number, deckY: number, bedY: (z: number) => number, name: string): void {
  const W = ps.wood;
  for (let i = 0; i < Math.round(len / 0.4); i++) W.box(1.5, 0.08, 0.34, [0, deckY - 0.04, 0.2 + i * 0.4, 0, (i % 3 - 1) * 0.03, 0], { color: i % 2 ? C.plank : C.plankLight });
  for (let k = 0; k <= Math.round(len / 2); k++) for (const s of [-1, 1]) {
    const z = Math.min(len - 0.2, 0.3 + k * 2);
    W.limb(s * 0.7, bedY(z) - 0.4, z, s * 0.7, deckY + 0.3, z, 0.08, 0.07, 5, { color: C.timber });
  }
  ps.ramp(0, deckY, 0, 0, deckY, len, 0.75, 0.3);
  // the rod, the line and a float
  W.limb(0.4, deckY + 0.05, len - 0.6, 0.6, deckY + 2.2, len + 1.6, 0.03, 0.015, 3, { color: 0x6b4e34 });
  W.limb(0.6, deckY + 2.2, len + 1.6, 0.6, deckY - 0.3, len + 2.2, 0.006, 0.006, 3, { color: 0xeeeeee });
  ps.leaf.ico(0.06, 0, [0.6, deckY - 0.35, len + 2.2], { color: C.cloth });
  W.box(0.5, 0.3, 0.35, [-0.35, deckY + 0.15, len - 0.7], { color: 0x8d6b47 }); // tackle box
  basket(ps, 0.1, len - 1.4, deckY, 0.7);
  ps.spot(`seat:${name}`, 0.3, deckY + 0.05, len - 0.3, 0);
}

/** A ring of stones round a burnt-out fire, three log seats. */
export function campRing(ps: PropSet, name: string, seed: number): void {
  const r = mulberry32(seed);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; rock(ps, Math.cos(a) * 0.8, 0.05, Math.sin(a) * 0.8, 0.2, seed + i, false); }
  ps.wood.cyl(0.55, 0.6, 0.06, 8, [0, 0, 0], { color: C.coal });
  for (let i = 0; i < 4; i++) { const a = i * 1.6; ps.wood.limb(Math.cos(a) * 0.45, 0.05, Math.sin(a) * 0.45, -Math.cos(a) * 0.1, 0.35, -Math.sin(a) * 0.1, 0.06, 0.05, 4, { color: 0x3a2a1e }); }
  ps.glowG.ico(0.12, 0, [0, 0.08, 0], { color: 0xff7a2a }); // embers
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + r() * 0.4;
    logSeat(ps, Math.cos(a) * 2.3, 0, Math.sin(a) * 2.3, -a + Math.PI / 2, `${name}${i}`, 1.5);
  }
  // a spit and a pot
  for (const s of [-1, 1]) ps.wood.limb(s * 0.7, -0.1, 0, s * 0.62, 1.0, 0, 0.04, 0.03, 4, { color: C.timber });
  ps.wood.limb(-0.7, 0.98, 0, 0.7, 0.98, 0, 0.025, 0.025, 3, { color: C.iron });
  ps.wood.lathe([[0, 0], [0.22, 0.02], [0.26, 0.2], [0.2, 0.3], [0, 0.3]], 8, [0, 0.45, 0], { color: 0x2d2f35, flat: true });
}

/** A tinker's pack left by a stone: a big frame pack, pots and a dropped hat. */
export function tinkerPack(ps: PropSet, seed: number): void {
  const W = ps.wood;
  rock(ps, -0.6, 0.1, -0.5, 0.7, seed, true);
  W.box(0.9, 1.2, 0.5, [0.3, 0.55, 0, -0.25, 0.3, 0], { color: 0x7a5a3c, colorTop: 0x9a7a52 });
  W.box(0.95, 0.2, 0.55, [0.3, 1.2, -0.15, -0.25, 0.3, 0], { color: C.cloth });
  W.cyl(0.18, 0.18, 0.9, 7, [-0.1, 1.1, -0.3, 0, 0.3, Math.PI / 2], { color: C.clothBlue, flat: true }); // bedroll
  for (let i = 0; i < 3; i++) W.lathe([[0, 0], [0.14, 0], [0.16, 0.16], [0, 0.16]], 7, [0.9 + i * 0.05, 0.3 + i * 0.25, 0.35, 0, 0, 1.4], { color: i % 2 ? C.brass : 0x8a6a4a, flat: true });
  W.cyl(0.32, 0.32, 0.03, 9, [1.0, 0.02, 0.9], { color: 0x6a4a3a });
  W.cone(0.18, 0.25, 8, [1.0, 0.03, 0.9], { color: 0x6a4a3a });
  ps.leaf.box(0.12, 0.22, 0.02, [1.05, 0.15, 0.98, 0, 0, 0.6], { color: C.clothGold }); // a feather
  ps.box(0.3, 0.6, 0, 0.5, 0.6, 0.35, 0.3);
}

/** A fairy ring of mushrooms, some glowing faintly. */
export function mushroomRing(ps: PropSet, R: number, seed: number, glowCol = 0x9fe8d0): void {
  const r = mulberry32(seed);
  const n = Math.round(R * 7);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.1;
    toadstool(ps, Math.cos(a) * R, 0, Math.sin(a) * R, 0.6 + r() * 0.8, r() < 0.45 ? glowCol : null, seed + i);
  }
}

/** A toppled cart, one wheel in the air, its load spilled. */
export function toppledCart(ps: PropSet, seed: number): void {
  const W = ps.wood;
  ps.at(0, 0.7, 0, 0, 1, () => {
    ps.wood.push().rot(0, 0, 1.2); ps.stone.push(); ps.leaf.push(); ps.glowG.push();
    W.box(2.4, 0.12, 1.5, [0, 0, 0], { color: C.timberLight });
    for (const s of [-1, 1]) W.box(2.4, 0.5, 0.08, [0, 0.3, s * 0.72], { color: C.plank });
    W.box(0.08, 0.5, 1.5, [1.18, 0.3, 0], { color: C.plank });
    ps.wood.pop(); ps.stone.pop(); ps.leaf.pop(); ps.glowG.pop();
  });
  W.cyl(0.55, 0.55, 0.1, 10, [-0.1, 1.9, 0.82, Math.PI / 2, 0, 0], { color: C.timber, flat: true });
  W.cyl(0.55, 0.55, 0.1, 10, [1.3, 0.1, -1.6, 0, 0.4, 0], { color: C.timber, flat: true }); // a wheel come off
  crate(ps, 1.4, 0.6, 0, 0.6, 0.5);
  barrel(ps, -1.4, 1.0, 0, 0.9);
  for (let i = 0; i < 5; i++) ps.leaf.ico(0.12, 0, [0.9 + i * 0.25, 0.1, 1.2 + (i % 2) * 0.3], { color: i % 2 ? 0xd8344a : 0x6fae3e }); // spilled apples
  ps.box(0, 0.9, 0, 1.3, 0.9, 0.9);
}

/** A small tree with a kite caught in its crown, its tail fluttering. */
export function kiteTree(ps: PropSet, seed: number): void {
  const r = mulberry32(seed);
  ps.wood.limb(0, -0.3, 0, 0.3, 3.2, 0.1, 0.32, 0.2, 7, { color: 0x5c4630, colorTop: 0x7d6447 });
  ps.wood.limb(0.3, 3.0, 0.1, 1.6, 4.4, 0.3, 0.16, 0.08, 5, { color: 0x7d6447 });
  ps.wood.limb(0.3, 3.0, 0.1, -1.2, 4.6, -0.4, 0.16, 0.08, 5, { color: 0x7d6447 });
  const gc = GREENS[1];
  leafBall(ps, 0.3, 5.0, 0, 2.2, gc, seed);
  leafBall(ps, 1.7, 4.6, 0.4, 1.4, GREENS[3], seed + 1);
  leafBall(ps, -1.3, 4.7, -0.4, 1.5, GREENS[0], seed + 2);
  // the kite: a diamond in red and gold, stuck at an angle
  ps.at(1.4, 5.6, 1.6, 0.4, 1, () => {
    ps.leaf.box(0.9, 0.9, 0.03, [0, 0, 0, 0, 0, Math.PI / 4 + 0.3], { color: C.cloth, flat: true, sway: [0.1, 0.1] });
    ps.leaf.box(0.45, 0.45, 0.04, [0.15, 0.15, 0.01, 0, 0, Math.PI / 4 + 0.3], { color: C.clothGold, flat: true, sway: [0.1, 0.1] });
    for (let i = 0; i < 6; i++) ps.leaf.box(0.16, 0.08, 0.02, [-0.3 - i * 0.12, -0.6 - i * 0.35, 0.02, 0, 0, 0.5 * (i % 2 ? 1 : -1)], { color: [C.clothBlue, C.clothGold, C.cloth][i % 3], sway: [0.6, 0.9] });
    ps.wood.limb(-0.2, -0.4, 0, -0.9, -2.6, 0.2, 0.004, 0.004, 3, { color: 0xeeeeee });
  });
  ps.cyl(0, 1.6, 0, 0.35, 1.8);
  void r;
}

/** A bird table with crumbs and a little roof. */
export function birdTable(ps: PropSet, seed: number): void {
  const W = ps.wood;
  const r = mulberry32(seed);
  W.limb(0, -0.3, 0, 0, 1.5, 0, 0.06, 0.05, 5, { color: C.timber });
  for (let i = 0; i < 3; i++) { const a = i * 2.1; W.limb(0, 0.1, 0, Math.cos(a) * 0.4, -0.2, Math.sin(a) * 0.4, 0.04, 0.04, 4, { color: C.timber }); }
  W.box(0.7, 0.05, 0.55, [0, 1.5, 0], { color: C.plankLight });
  for (const s of [-1, 1]) W.limb(s * 0.3, 1.5, 0, s * 0.3, 1.9, 0, 0.025, 0.025, 4, { color: C.timber });
  for (const s of [-1, 1]) W.box(0.85, 0.04, 0.42, [0, 2.03, s * 0.17, s * 0.55, 0, 0], { color: 0x5b4028 });
  for (let i = 0; i < 2; i++) W.ico(0.08, 0, [(r() - 0.5) * 0.4, 1.6, (r() - 0.5) * 0.3, 0, 0, 0, 1.4, 1, 1], { color: [0xc9493a, 0x6a7a9a][i] }); // a robin and a tit
  ps.cyl(0, 0.8, 0, 0.12, 0.9);
}

/** A boot on a post (someone lost it; someone else found it). */
export function bootPost(ps: PropSet): void {
  const W = ps.wood;
  W.limb(0, -0.3, 0, 0.02, 1.3, 0, 0.07, 0.06, 5, { color: C.timber, colorTop: C.timberLight });
  W.box(0.16, 0.38, 0.2, [0.02, 1.48, 0], { color: 0x4a3020, colorTop: 0x6a4630 });
  W.box(0.16, 0.12, 0.38, [0.02, 1.32, 0.09], { color: 0x4a3020 });
  W.box(0.18, 0.04, 0.4, [0.02, 1.25, 0.09], { color: 0x2a1e16 });
  ps.cyl(0, 0.7, 0, 0.1, 0.8);
}

/** A woodcutter's corner: a chopping stump with an axe in it, a sawhorse, stacked logs. */
export function woodcutter(ps: PropSet, seed: number, name: string): void {
  const W = ps.wood;
  W.cyl(0.42, 0.48, 0.6, 9, [0, 0, 0], { color: 0x6b4e34, colorTop: 0x8a6a48, flat: true });
  W.cyl(0.4, 0.4, 0.02, 9, [0, 0.6, 0], { color: 0xd8b87e });
  W.box(0.05, 0.18, 0.28, [0.05, 0.68, 0, 0, 0, 0.3], { color: 0x9aa0a8 });
  W.limb(0.08, 0.68, 0, 0.7, 1.1, 0.1, 0.03, 0.03, 4, { color: C.timberLight });
  ps.cyl(0, 0.3, 0, 0.45, 0.3);
  ps.spot(`seat:${name}`, 0, 0.62, 0.0);
  ps.at(2.0, 0, 0.4, 0.5, 1, () => {
    for (const s of [-1, 1]) for (const t of [-1, 1]) W.limb(s * 0.5, 0, t * 0.25, s * 0.5, 0.8, -t * 0.05, 0.04, 0.04, 4, { color: C.timber });
    W.cyl(0.16, 0.16, 1.6, 7, [-0.8, 0.85, 0, 0, 0, -Math.PI / 2], { color: 0x7a5a3c, flat: true });
    ps.box(0, 0.5, 0, 0.8, 0.5, 0.3);
  });
  ps.at(-1.6, 0, -1.0, 0.2, 1, () => {
    let k = 0;
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) W.cyl(0.2, 0.2, 2.0, 7, [(i - (3 - row) / 2) * 0.42, 0.2 + row * 0.36, -1.0, Math.PI / 2, 0, 0], { color: k++ % 2 ? 0x7a5a3c : 0x8d6b47, flat: true });
    ps.box(0, 0.55, 0, 0.9, 0.55, 1.0);
  });
  void seed;
}

/** An owl box on a tall post. */
export function owlPost(ps: PropSet): void {
  const W = ps.wood;
  W.limb(0, -0.3, 0, 0, 3.2, 0, 0.09, 0.08, 5, { color: C.timber });
  W.box(0.5, 0.7, 0.5, [0, 3.4, 0], { color: C.plank, colorTop: C.plankLight });
  W.box(0.65, 0.06, 0.65, [0, 3.78, 0, 0.15, 0, 0], { color: C.timber });
  W.cyl(0.11, 0.11, 0.06, 8, [0, 3.5, 0.25, Math.PI / 2, 0, 0], { color: 0x1a1410 });
  W.ico(0.13, 1, [0, 3.95, 0, 0, 0, 0, 1, 1.3, 1], { color: 0x9a7a52, colorTop: 0xc9a46e });
  ps.glowG.ico(0.03, 0, [-0.05, 4.0, 0.12], { color: 0xffd23a });
  ps.glowG.ico(0.03, 0, [0.05, 4.0, 0.12], { color: 0xffd23a });
  ps.cyl(0, 1.6, 0, 0.12, 1.8);
}

/** A peat stack and a turf spade (the bog folk dry peat for their fires). */
export function peatStack(ps: PropSet, seed: number): void {
  const r = mulberry32(seed);
  for (let row = 0; row < 4; row++) for (let i = 0; i < 5 - row; i++) {
    ps.wood.box(0.5, 0.22, 0.3, [(i - (4 - row) / 2) * 0.5 + (r() - 0.5) * 0.05, 0.11 + row * 0.22, 0, 0, (r() - 0.5) * 0.2, 0], { color: 0x3a2a20, colorTop: 0x5a4030, lumpy: 0.02 });
  }
  ps.wood.limb(1.6, -0.2, 0.3, 1.5, 1.2, 0.2, 0.03, 0.03, 4, { color: C.timberLight });
  ps.wood.box(0.2, 0.3, 0.03, [1.6, -0.05, 0.3], { color: 0x9aa0a8 });
  ps.box(0, 0.45, 0, 1.3, 0.45, 0.25);
}

/** A flat-bottomed punt pulled up on the reeds, with a pole. */
export function punt(ps: PropSet, name: string): void {
  const W = ps.wood;
  W.box(1.1, 0.12, 3.4, [0, 0.06, 0], { color: 0x5b4028 });
  for (const s of [-1, 1]) W.box(0.08, 0.38, 3.4, [s * 0.55, 0.25, 0], { color: C.plank });
  for (const e of [-1, 1]) W.box(1.1, 0.3, 0.08, [0, 0.28, e * 1.7, e * 0.4, 0, 0], { color: C.plank });
  W.box(1.0, 0.06, 0.3, [0, 0.3, 0.4], { color: C.plankLight });
  W.limb(-0.3, 0.3, -1.6, 0.4, 0.5, 2.4, 0.03, 0.03, 4, { color: C.timberLight });
  ps.box(0, 0.25, 0, 0.6, 0.25, 1.7);
  ps.spot(`seat:${name}`, 0, 0.34, 0.4);
}

/** Eel traps: wicker cones on a rack. */
export function eelTraps(ps: PropSet): void {
  for (const s of [-1, 1]) ps.wood.limb(s * 1.0, -0.3, 0, s * 1.0, 1.3, 0, 0.05, 0.04, 4, { color: C.timber });
  ps.wood.limb(-1.0, 1.25, 0, 1.0, 1.25, 0, 0.04, 0.04, 4, { color: C.timber });
  for (let i = 0; i < 4; i++) ps.wood.cone(0.22, 0.9, 7, [-0.7 + i * 0.47, 0.25, 0, 0, 0, 0], { color: 0xb08a4e, colorTop: 0xd9b775, flat: true });
  ps.box(0, 0.6, 0, 1.05, 0.6, 0.15);
}

/** A half-sunk cart: tilted into the mire, one wheel showing. `sink` metres under. */
export function sunkCart(ps: PropSet, seed: number): void {
  const W = ps.wood;
  ps.at(0, 0, 0, 0, 1, () => {
    for (const g of [ps.wood, ps.stone, ps.leaf, ps.glowG]) g.push().rot(0.35, 0, 0.2);
    W.box(2.4, 0.12, 1.5, [0, 0, 0], { color: 0x5b4028 });
    for (const s of [-1, 1]) W.box(2.4, 0.5, 0.08, [0, 0.3, s * 0.72], { color: 0x6b4e34 });
    W.box(0.08, 0.5, 1.5, [-1.18, 0.3, 0], { color: 0x6b4e34 });
    W.cyl(0.55, 0.55, 0.1, 10, [0.5, -0.05, 0.82, Math.PI / 2, 0, 0], { color: 0x3f2e20, flat: true });
    W.limb(1.2, 0.1, 0.4, 2.6, 0.8, 0.45, 0.05, 0.04, 4, { color: 0x4f3826 });
    W.limb(1.2, 0.1, -0.4, 2.5, 0.6, -0.5, 0.05, 0.04, 4, { color: 0x4f3826 });
    for (const g of [ps.wood, ps.stone, ps.leaf, ps.glowG]) g.pop();
  });
  ps.leaf.ico(0.4, 0, [-0.3, 0.3, 0.1, 0, seed, 0, 1.5, 0.4, 1], { color: 0x4f7a3a, colorTop: 0x8db04a }); // weed grown over
  ps.box(0, 0.2, 0, 1.3, 0.5, 0.85, 0.2);
}

/** A beehive-shaped dry-stone sheepfold corner: a curved low wall. */
export function sheepfold(ps: PropSet, g: (x: number, z: number) => number, wx: number, wz: number, R: number, seed: number): void {
  const r = mulberry32(seed);
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    if (i === 0 || i === 1) continue; // the gate gap
    const x = wx + Math.cos(a) * R, z = wz + Math.sin(a) * R;
    const y = g(x, z);
    ps.stone.box(R * 0.56, 1.0, 0.7, [x, y + 0.35, z, 0, -a + Math.PI / 2 + (r() - 0.5) * 0.1, 0], { color: C.stoneDark, colorTop: C.stoneLight, lumpy: 0.08, seed: seed + i, speckle: 0.06 });
    ps.box(x, y + 0.45, z, R * 0.28, 0.6, 0.38, -a + Math.PI / 2);
  }
}

/** Cut stone blocks stacked by the quarry road. */
export function blockStack(ps: PropSet, seed: number): void {
  const r = mulberry32(seed);
  const col = { color: 0xa8a290, colorTop: 0xc8c2ae, lumpy: 0.02, flat: true };
  for (let i = 0; i < 3; i++) ps.stone.box(1.2, 0.8, 0.8, [(i - 1) * 1.25, 0.4, 0, 0, (r() - 0.5) * 0.1, 0], { ...col, seed: seed + i });
  for (let i = 0; i < 2; i++) ps.stone.box(1.2, 0.8, 0.8, [(i - 0.5) * 1.25, 1.2, 0, 0, (r() - 0.5) * 0.15, 0], { ...col, seed: seed + i + 5 });
  ps.stone.box(1.1, 0.7, 0.75, [0.1, 1.95, 0, 0, 0.3, 0], { ...col, seed: seed + 9 });
  ps.box(0, 1.1, 0, 1.9, 1.1, 0.45);
}

/** A timber derrick crane with a slung block hanging from it, and the next block waiting on its bearers. */
export function derrick(ps: PropSet): void {
  const W = ps.wood, S = ps.stone;
  const ash = { color: 0xa8a290, colorTop: 0xc8c2ae, flat: true, lumpy: 0.025, speckle: 0.06 };
  // crossed sleepers under the mast, and iron bands where it takes the strain
  W.box(3.6, 0.24, 0.34, [0, 0.04, 0, 0, 0.5, 0], { color: C.timber, colorTop: C.timberLight });
  W.box(3.6, 0.24, 0.34, [0, 0.12, 0, 0, -1.07, 0], { color: C.timber, colorTop: C.timberLight });
  W.limb(0, -0.3, 0, 0, 6.5, 0, 0.16, 0.13, 6, { color: C.timber, colorTop: C.timberLight });
  W.limb(0, 1.2, 0, 4.5, 5.8, 0, 0.12, 0.09, 6, { color: C.timberLight });
  for (const y of [1.05, 3.6, 6.2]) W.cyl(0.185, 0.2, 0.14, 6, [0, y, 0], { color: C.iron });
  W.limb(0, 3.7, 0, 1.9, 3.2, 0, 0.06, 0.05, 4, { color: C.timber }); // a strut under the jib
  for (const s of [-1, 1]) {
    W.limb(0, 6.4, 0, -2.6, -0.2, s * 2.2, 0.07, 0.06, 4, { color: C.rope });
    W.cone(0.09, 0.5, 5, [-2.6, -0.1, s * 2.2, 0, 0, 0.5], { color: C.timber }); // the stakes the guys are made off to
  }
  W.limb(0, 6.3, 0, 4.4, 5.8, 0, 0.03, 0.03, 3, { color: C.rope });
  // the sheave at the jib's tip, the fall, and an iron hook
  W.box(0.34, 0.4, 0.16, [4.4, 5.55, 0], { color: C.timber });
  W.cyl(0.14, 0.14, 0.2, 8, [4.4, 5.55, -0.1, Math.PI / 2, 0, 0], { color: C.iron });
  W.limb(4.4, 5.4, 0, 4.4, 3.5, 0, 0.03, 0.03, 3, { color: C.rope });
  W.limb(4.4, 3.55, 0, 4.4, 3.22, 0, 0.055, 0.04, 5, { color: C.iron });
  // the block rides in a rope sling: four legs to the hook and two turns round its girth
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) W.limb(4.4, 3.26, 0, 4.4 + sx * 0.3, 2.62, sz * 0.41, 0.022, 0.022, 3, { color: C.rope });
  for (const dx of [-0.3, 0.3]) W.box(0.07, 0.87, 0.87, [4.4 + dx, 2.2, 0], { color: C.rope });
  S.box(1.0, 0.8, 0.8, [4.4, 2.2, 0], { ...ash, seed: 77 });
  S.box(0.2, 0.2, 0.02, [4.62, 2.3, 0.405], { color: 0x6a6a60 }); // the banker's mark
  // the next block on its bearers, half dressed, with the chips swept off it
  for (const dz of [-0.28, 0.28]) W.box(1.3, 0.14, 0.16, [3.9, 0.07, 1.9 + dz, 0, 0.3, 0], { color: C.timber });
  S.box(1.05, 0.78, 0.8, [3.9, 0.53, 1.9, 0, 0.3, 0], { ...ash, lumpy: 0.05, seed: 78 });
  S.ico(0.3, 0, [4.25, 0.98, 1.72, 0.3, 0.8, 0, 1.2, 0.4, 1], { color: 0x9a9482, colorTop: 0xbdb7a2, lumpy: 0.2, flat: true, seed: 79 });
  for (let i = 0; i < 7; i++) { const a = i * 2.4, d = 0.9 + (i % 3) * 0.3; S.ico(0.07 + (i % 3) * 0.03, 0, [3.9 + Math.cos(a) * d, 0.04, 1.9 + Math.sin(a) * d, a, a, 0], { color: 0xb8b29e, flat: true, seed: 80 + i }); }
  W.limb(3.3, 0.92, 2.2, 3.62, 0.96, 2.06, 0.03, 0.03, 4, { color: C.iron }); // a chisel left on top
  W.cyl(0.09, 0.09, 0.16, 6, [3.45, 0.92, 1.8, 0, 0, 1.57], { color: C.timberLight }); // and the mallet's head
  // the windlass, with its crank
  W.cyl(0.4, 0.4, 0.8, 9, [0.6, 0.8, -0.6, Math.PI / 2, 0, 0], { color: C.plank, flat: true });
  for (const s of [-1, 1]) W.box(0.12, 1.0, 0.12, [0.6, 0.5, -0.6 + s * 0.45], { color: C.timber });
  W.limb(0.6, 0.8, -1.1, 0.6, 1.25, -1.2, 0.03, 0.03, 4, { color: C.iron });
  W.limb(0.6, 1.25, -1.2, 0.6, 1.25, -1.5, 0.04, 0.04, 4, { color: C.timberLight });
  ps.cyl(0, 3.0, 0, 0.2, 3.2);
  ps.box(3.9, 0.5, 1.9, 0.55, 0.5, 0.45, 0.3);
}

/** A wooden bell frame with a little bronze bell. */
export function bellFrame(ps: PropSet, h = 3.4): void {
  const W = ps.wood;
  for (const s of [-1, 1]) {
    W.limb(s * 1.1, -0.3, 0.5, s * 0.8, h, 0, 0.12, 0.1, 5, { color: C.timber });
    W.limb(s * 1.1, -0.3, -0.5, s * 0.8, h, 0, 0.12, 0.1, 5, { color: C.timber });
  }
  W.box(2.2, 0.22, 0.26, [0, h, 0], { color: C.timberLight });
  W.box(2.4, 0.08, 0.6, [0, h + 0.25, 0, 0, 0, 0], { color: 0x5b4028 });
  W.lathe([[0, 0.7], [0.18, 0.66], [0.26, 0.4], [0.34, 0.06], [0.4, 0], [0.36, -0.02], [0, 0.1]], 10, [0, h - 0.85, 0], { color: 0x8a6a2c, colorTop: C.brass, flat: true });
  W.limb(0, h - 0.6, 0, 0.3, h - 1.9, 0.1, 0.012, 0.012, 3, { color: C.rope });
  for (const s of [-1, 1]) ps.box(s * 0.95, h / 2, 0, 0.2, h / 2, 0.55);
}

/** A cairn garden: little stacks round a centre. */
export function cairnGarden(ps: PropSet, g: (x: number, z: number) => number, cx: number, cz: number, R: number, n: number, seed: number, avoid: (x: number, z: number) => boolean): void {
  const r = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.4, d = R * (0.5 + r() * 0.5);
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (avoid(x, z)) continue;
    cairn(ps, x, g(x, z), z, 0.6 + r() * 0.9, seed * 10 + i, false);
  }
}

/** A tiny stone footbridge-ish milestone with a lantern hook. */
export function milestone(ps: PropSet, seed: number): void {
  ps.stone.box(0.5, 1.0, 0.3, [0, 0.35, 0, 0, 0, 0], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.03, seed });
  ps.stone.cyl(0.25, 0.25, 0.3, 8, [0, 0.85, -0.15, Math.PI / 2, 0, 0], { color: C.stoneLight, lumpy: 0.02 });
  ps.box(0, 0.45, 0, 0.3, 0.5, 0.2);
}

/** A stone water trough with a pump. */
export function trough(ps: PropSet, name: string): void {
  ps.stone.box(2.0, 0.6, 0.8, [0, 0.25, 0], { color: C.stoneDark, colorTop: C.stoneLight, lumpy: 0.03 });
  ps.glowG.box(1.7, 0.02, 0.5, [0, 0.52, 0], { color: 0x4a7a9a, colorTop: 0x4a7a9a });
  ps.wood.limb(1.15, -0.1, 0, 1.15, 1.3, 0, 0.1, 0.08, 6, { color: C.iron });
  ps.wood.limb(1.15, 1.2, 0, 0.75, 1.0, 0, 0.04, 0.03, 4, { color: C.iron });
  ps.box(0, 0.35, 0, 1.1, 0.35, 0.45);
  ps.spot(`seat:${name}`, -0.6, 0.6, 0.35);
}

export { hangingLantern, hayBale, signPost };

// ---------------------------------------------------------------- the warm wind (the Updraft Hall's ride)

/**
 * A column of rising air drawn the way the ink draws wind: pale strokes climbing in a slow spiral, and thistledown
 * carried up among them. `h` metres tall, `r` wide at the foot, at the local origin.
 */
export function windColumn(ps: PropSet, h: number, r: number, seed: number): void {
  const q = mulberry32(seed), G = ps.leaf, n = Math.round(h * 2.2);
  for (let i = 0; i < n; i++) {
    const u = (i + q() * 0.8) / n, a = u * 9.5 + q() * 1.2, rr = r * (0.35 + q() * 0.65) * (1 + u * 0.5), len = 0.5 + q() * 1.3;
    G.box(0.035, len, 0.035, [Math.cos(a) * rr, u * h + len / 2, Math.sin(a) * rr, 0.18 * Math.sin(a), 0, -0.18 * Math.cos(a)], { color: i % 3 ? 0xfff1c8 : 0xffd9a0, glow: 0.75, sway: [0.5, 1.6] });
  }
  for (let i = 0; i < Math.round(h * 0.7); i++) {
    const a = q() * 6.28, rr = r * q() * 1.2, y = 0.6 + q() * (h - 0.8);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    G.ico(0.035, 0, [x, y, z], { color: 0x8a6a48 });
    for (let k = 0; k < 5; k++) { const b = (k / 5) * 6.28; G.limb(x, y, z, x + Math.cos(b) * 0.1, y + 0.16, z + Math.sin(b) * 0.1, 0.008, 0.004, 3, { color: 0xffffff, glow: 0.5, sway: [0.6, 1.2] }); }
  }
}

/** A pole whose ribbons stream straight up: the sign that the air here rises. */
export function windRibbons(ps: PropSet, seed: number, cols: number[] = [0xc9493a, 0xe9dfc2, 0x3f6fae, 0xe2b23c]): void {
  const q = mulberry32(seed), W = ps.wood, G = ps.leaf, top = 2.3;
  W.limb(0, -0.3, 0, 0.04, top, 0, 0.07, 0.05, 5, { color: C.timber, colorTop: C.timberLight });
  W.box(0.5, 0.06, 0.06, [0.04, top - 0.08, 0], { color: C.timber });
  cols.forEach((c, i) => {
    const x0 = -0.17 + i * 0.14, lean = (q() - 0.5) * 0.5, n = 5 + Math.floor(q() * 3);
    let x = x0, y = top - 0.05, z = 0;
    for (let k = 0; k < n; k++) {
      const wob = Math.sin(k * 1.3 + i * 2) * 0.16, dy = 0.3, nx = x + (lean * 0.12 + wob * 0.12), nz = z + Math.cos(k * 1.1 + i) * 0.05;
      G.box(0.11 - k * 0.008, dy + 0.03, 0.012, [(x + nx) / 2, y + dy / 2, (z + nz) / 2, 0, 0, -(nx - x) / dy], { color: c, colorTop: c, sway: [0.4 + k * 0.12, 1.4] });
      x = nx; y += dy; z = nz;
    }
  });
}

/**
 * A vent's kerb: `n` worn blocks in a ring of radius `r` round a dark mouth, each cut with a rising stroke. Laid in
 * the plain paint where `plain` is set (underground, where the stone paint's moss would be wrong).
 */
export function ventKerb(ps: PropSet, r: number, n: number, seed: number, mouth = 0x17141c): void {
  const q = mulberry32(seed), S = ps.stone, G = ps.leaf;
  G.cyl(r - 0.25, r - 0.25, 0.03, 14, [0, 0.02, 0], { color: mouth, flat: true });
  G.cyl(r * 0.55, r * 0.55, 0.035, 12, [0, 0.03, 0], { color: 0x3a2a22, glow: 0.25, flat: true });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832 + (q() - 0.5) * 0.08, h = 0.26 + q() * 0.2;
    S.box(0.5 + q() * 0.14, h, (6.2832 * r) / n - 0.08, [Math.cos(a) * r, h / 2 - 0.05, Math.sin(a) * r, 0, -a, (q() - 0.5) * 0.1], { color: 0x5a5868, colorTop: 0x9a98a8, lumpy: 0.05, seed: seed + i });
    if (i % 2 === 0) G.box(0.03, h * 0.6, 0.05, [Math.cos(a) * (r + 0.27), h * 0.45, Math.sin(a) * (r + 0.27), 0, -a, 0], { color: 0xffc66e, glow: 0.9 });
  }
}
