// Mossgate Hollow itself: the walled yard round the pond, and everyone's place in it.
import { Vector3 } from 'three';
import { mulberry32 } from '../core/math.ts';
import { shrineOffering } from '../art/shrine-offering.ts';
import { lilyRaft, pondRevetment, wetBankRadius } from '../art/pond-garden.ts';
import { PropSet, C, barrel, basket, bench, brazier, cottage, crate, fence, hewnStone, hayBale, kiln, lanternPost, menhir, pedlarCart, signPost, stall, stoneWall, woodPile } from '../art/kit.ts';
import type { NpcId } from '../data/roster.ts';
import { reeds } from './dressing-kit.ts';
import { leafShelf } from './crown.ts';
import { lintelMoss } from '../art/shrine-garden.ts';
import { forkPost } from './dressing-props.ts';
import { postById } from './posts.ts';
import type { Heights } from './heights.ts';
import { P, POND_Y, ROADS } from './layout.ts';

export const YARD_R = 31.5;
/** The yard is laid out on a 43 m plan and drawn in closer, so the Hollow feels snug. */
const K = 0.735;

/** Where the Hollow's folk stand: [x, z, facing (radians, 0 = +z)]. */
const NPC_PLAN: Partial<Record<NpcId, [number, number, number]>> = {
  wren: [12.5, -9.5, -2.2],
  teasel: [-25.2, 15.6, 1.9],
  fennick: [36.5, 8.5, -1.9],
  ashby: [10.8, -27.2, 0.2],
  marigold: [16.6, 27.2, -2.7],
  maeve: [27.4, -18.6, -2.3],
  bryony: [26.2, 17.8, -2.0],
  osier: [-13.0, 27.6, 2.6],
  dunmow: [-13.2, -23.4, 0.6],
  tuft: [-27.6, -17.6, 1.0],
};
export const HOLLOW_NPCS: Partial<Record<NpcId, [number, number, number]>> = Object.fromEntries(
  Object.entries(NPC_PLAN).map(([k, v]) => [k, [v[0] * K, v[1] * K, v[2]]]),
);

class HollowProps extends PropSet {
  readonly offeringCenter = new Vector3();
  offeringYaw = 0;

  override build(...args: Parameters<PropSet['build']>) {
    const group = super.build(...args);
    const offering = shrineOffering();
    offering.position.copy(this.offeringCenter);
    offering.rotation.y = this.offeringYaw;
    group.add(offering);
    return group;
  }
}

export function buildHollow(H: Heights): PropSet {
  const ps = new HollowProps();
  const r = mulberry32(77);
  const gh = (x: number, z: number) => H.h(x, z);
  const face = (x: number, z: number, tx = P.pond[0], tz = P.pond[1]) => Math.atan2(tx - x * K, tz - z * K);
  const put = (x: number, z: number, ry: number, s: number, fn: () => void) => ps.at(x * K, gh(x * K, z * K), z * K, ry, s, fn);

  // ---- the yard wall: a ring of dry stone with four gaps where the roads leave. Each gap is centred where its road
  // crosses the ring and is 11 m wide, so a road 6.4 m wide passes through with room either side and no wall end
  // catches you walking the road's edge.
  const gaps: number[] = [];
  for (const rd of ROADS) {
    const p = rd.pts;
    if (Math.hypot(p[0][0], p[0][1]) >= YARD_R) continue;
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], [bx, bz] = p[i];
      if (Math.hypot(bx, bz) < YARD_R) continue;
      let lo = 0, hi = 1;
      for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (Math.hypot(ax + (bx - ax) * m, az + (bz - az) * m) < YARD_R) lo = m; else hi = m; }
      gaps.push(Math.atan2(az + (bz - az) * lo, ax + (bx - ax) * lo));
      break;
    }
  }
  const GAP = 0.175;
  // A stile, where the wall stood between a traveller and the folk just inside it: south-east by Marigold's cart,
  // the way in from the meadow lane and the bog (the phone run walked 20 m of wall to the south gate to buy cakes
  // 9 m away). A gap a body wide between two upright slabs, with a step either side.
  const STILES = [Math.atan2(26.8, 17.4)], STILE = 0.048;
  const segs = 60;
  const wrap = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
  for (let i = 0; i < segs; i++) {
    let a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    let open = false;
    for (const g of gaps) {
      const d0 = wrap(a0 - g), d1 = wrap(a1 - g);
      if (Math.abs(d0) < GAP && Math.abs(d1) < GAP) open = true;
      // a run that ends inside the gap is cut back to the gap's edge (by the gatepost), not left standing in the way
      else if (Math.abs(d1) < GAP) a1 -= d1 + GAP;
      else if (Math.abs(d0) < GAP) a0 += GAP - d0;
    }
    if (open || a1 - a0 < 0.02) continue;
    const wob = (k: number) => YARD_R + Math.sin(k * 3.0) * 0.8 + Math.sin(k * 7.0 + 1) * 0.4;
    // (a stile is narrower than a run of wall, so the run it falls in is built in two pieces either side of it)
    const g = STILES.find((q) => wrap(a0 - q) < STILE && wrap(a1 - q) > -STILE);
    const runs: [number, number][] = g === undefined ? [[a0, a1]] : [[a0, a0 - wrap(a0 - g) - STILE], [a1 - wrap(a1 - g) + STILE, a1]];
    for (const [b0, b1] of runs) if (b1 - b0 > 0.012) stoneWall(ps, Math.cos(b0) * wob(b0), Math.sin(b0) * wob(b0), Math.cos(b1) * wob(b1), Math.sin(b1) * wob(b1), gh, r, 1.25);
  }
  // Harebells and trailing stonecrop settle in the old joints near the shrine.
  // Follow the uneven coping, with several courses left bare between clumps.
  const wallGarden = mulberry32(7021);
  for (let i = 0; i < 82; i++) {
    const a = Math.PI + i * 0.014, rr = YARD_R + Math.sin(a*3)*0.8 + Math.sin(a*7+1)*0.4;
    if (gaps.some(gap => Math.abs(wrap(a-gap)) < GAP+0.035) || Math.sin(a*18)<-0.37) continue;
    const x = Math.cos(a)*rr, z = Math.sin(a)*rr, y = gh(x,z)+1.28;
    const reach = 0.41+wallGarden()*0.42;
    leafShelf(ps.leaf,x,y+0.08,z,reach,0.46,-a,i,0x3c6b3a,0xa2b94d,false,[0,0.18]);
    for (let j=0;j<3;j++) {
      const dx = x + (wallGarden()-0.5)*0.56, dz = z + (wallGarden()-0.5)*0.46;
      const tip = y+0.25+wallGarden()*0.52;
      ps.leaf.limb(dx,y,dz,dx+0.09,tip,dz+0.06,0.025,0.012,3,{color:0x68823a,sway:[0,0.52]});
      for (let k=0;k<3;k++) ps.leaf.ico(0.077,0,[dx+0.07*Math.cos(k*2.4),tip-k*0.10,dz+0.06*Math.sin(k*2.4),
        0,k,0,0.94,1.38,0.94],{color: j%2 ? 0xdf77a1 : 0x9167b3,colorTop:j%2 ? 0xffd2ce : 0xccb6ed,sway:[0.38,0.55]});
    }
  }
  for (const g of STILES) {
    const rr = YARD_R + Math.sin(g * 3.0) * 0.8 + Math.sin(g * 7.0 + 1) * 0.4;
    ps.at(Math.cos(g) * rr, gh(Math.cos(g) * rr, Math.sin(g) * rr), Math.sin(g) * rr, Math.PI / 2 - g, 1, () => {
      const S = ps.stone, slab = { color: C.stoneDark, colorTop: C.stoneLight, lumpy: 0.06 };
      for (const q of [-1, 1]) S.box(0.34, 1.7, 0.7, [q * (rr * STILE + 0.12), 0.75, 0, 0, 0, q * 0.05], { ...slab, seed: 900 + q });
      S.box(1.5, 0.2, 0.8, [0, 0.04, 0.55], { ...slab, seed: 903 });
      S.box(1.5, 0.2, 0.8, [0, 0.04, -0.55], { ...slab, seed: 904 });
      ps.leaf.box(0.5, 0.34, 0.05, [rr * STILE + 0.12, 1.25, 0.37], { color: 0xe8d6a8 });
      ps.leaf.box(0.3, 0.04, 0.06, [rr * STILE + 0.12, 1.25, 0.38], { color: 0x5e4630 });
    });
  }
  // gateposts with lanterns at each gap
  for (const g of gaps) for (const s of [-1, 1]) {
    const a = g + s * (GAP + 0.02);
    const x = Math.cos(a) * YARD_R, z = Math.sin(a) * YARD_R;
    ps.at(x, gh(x, z), z, 0, 1, () => {
      ps.stone.box(1.0, 2.5, 1.0, [0, 1.1, 0, 0, a, 0], { color: C.stoneDark, colorTop: C.stoneLight, lumpy: 0.09, seed: Math.round(a * 10) });
      ps.stone.box(1.25, 0.25, 1.25, [0, 2.45, 0, 0, a, 0], { color: C.stone, lumpy: 0.05 });
      ps.wood.box(0.56,0.10,0.56,[0,2.61,0,0,a,0],{color:C.iron,colorTop:C.brass});
      for (const side of [-1,1]) for (const edge of [-1,1])
        ps.wood.limb(side*0.19,2.62,edge*0.19,side*0.23,3.13,edge*0.23,0.04,0.04,4,{color:C.iron});
      ps.glowG.cyl(0.22, 0.18, 0.50, 4, [0, 2.63, 0,0,Math.PI/4,0], { color: C.glowHot, colorTop: C.glowWarm });
      ps.wood.cone(0.42, 0.31, 4, [0, 3.10, 0,0,Math.PI/4,0], { color: C.iron });
      ps.cyl(0, 1.2, 0, 0.6, 1.3);
      ps.spot(`lamp:gate${Math.round(a * 100)}`, 0, 2.7, 0);
    });
  }

  // The strip of earth under each back window is banked in two low steps.
  // Keep the beds close to the house so the lanes alongside stay open.
  const cottageGarden = (width: number, depth: number, seed: number, bloom: number) => {
    const rng = mulberry32(seed), bedZ = -depth / 2 - 0.57;
    for (let i = 0; i < Math.floor(width); i++) {
      const x = i - (Math.floor(width) - 1) / 2;
      const edge = bedZ - 0.48 + 0.12 * Math.sin(i * 1.4 + seed);
      hewnStone(ps.stone,x,0.16,edge,0.94+0.10*rng(),0.34+0.10*rng(),0.44,
        0x737358,0xb6aa80,(rng()-0.5)*0.16);
      ps.leaf.ico(1,0,[x,0.29,bedZ+0.10,0,rng()*0.2,0,0.81,0.36,0.63],{color:0x475733,colorTop:0x889540});
      if (Math.sin(i*1.35 + seed) < -0.60) continue;
      for (let stem = 0; stem < 4; stem++) {
        const px = x + (rng()-0.5)*0.80, pz = bedZ + (rng()-0.5)*0.47;
        const tip = 0.69 + rng()*0.45;
        ps.leaf.limb(px,0.36,pz,px+0.06,tip,pz,0.032,0.017,4,{color:0x567146,sway:[0,0.24]});
        for (let k = 0; k < 4; k++) {
          const a = stem + k*2.4;
          ps.leaf.ico(0.104-k*0.011,0,[px+0.06+0.075*Math.cos(a),tip+k*0.077,pz+0.075*Math.sin(a),0,a,0,1,1.27,1],
            {color:bloom,colorTop:0xf4dac3,sway:[0.20,0.30]});
        }
      }
    }
  };

  // ---- the Kettle and Wick
  put(-17, -31, face(-17, -31), 1.12, () => {
    cottage(ps, { w: 11, d: 6.4, h: 3.0, rise: 2.7, seed: 11, windows: 3, doorX: -1.0, wall: C.plasterWarm, shutter: C.cloth, name: 'inn', doorColor: 0x8a3b2c });
    cottageGarden(11,6.4,131,0xbb7493);
    // sign: a kettle over a candle
    ps.at(4.4, 0, 3.9, 0, 1, () => {
      signPost(ps, 0xe8d6a8, 3.0);
      ps.wood.lathe([[0, 0], [0.16, 0.02], [0.2, 0.14], [0.14, 0.26], [0, 0.28]], 7, [0.1, 2.48, 0.12], { color: C.brass });
    });
    // tables out front
    for (const tx of [-3.6, 2.2]) {
      ps.wood.cyl(0.62, 0.62, 0.08, 9, [tx, 0.82, 5.2], { color: C.plankLight, flat: true });
      ps.wood.cyl(0.12, 0.2, 0.82, 6, [tx, 0, 5.2], { color: C.timber });
      ps.cyl(tx, 0.45, 5.2, 0.6, 0.45);
      for (let k = 0; k < 3; k++) { const a = k * 2.1 + tx; ps.wood.cyl(0.2, 0.22, 0.45, 7, [tx + Math.cos(a) * 1.0, 0, 5.2 + Math.sin(a) * 1.0], { color: C.plank, flat: true }); }
    }
    barrel(ps, 5.9, 2.2); barrel(ps, 6.6, 2.7); barrel(ps, 6.2, 2.5, 0.9, 0.8);
    crate(ps, -6.3, 3.4, 0, 0.8, 0.3); crate(ps, -6.2, 3.5, 0.8, 0.6, 0.9);
    ps.spot('poi:inn', -1.0, 0, 4.6);
    ps.spot('trophywall', 0, 0, 3.4);
  });

  // ---- the moss shrine, with its brazier
  const shrineYaw = face(-31, -18);
  put(-31, -18, shrineYaw, 1, () => {
    const S = ps.stone, L = ps.leaf;
    hewnStone(S, 0, -0.14, -0.68, 3.76, 0.36, 1.95, 0x676c62, 0xb2aa91);
    // Stone piers, joints and a cap with bearing at both ends.
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const width = 0.70 + ((k + side + 2) % 3) * 0.05;
        const grey = [0x6c716a, 0x7c7777, 0x797e72, 0x6c706a];
        const lip = [0xaba68b, 0xbbafa0, 0xb3afa3, 0xb6ad94];
        const tone = (k + (side < 0 ? 0 : 2)) % 4;
        hewnStone(S, side * 1.46, 0.21 + k*0.51, -0.9, width, 0.525, 0.92, grey[tone], lip[tone], side*(k%2)*0.035);
      }
      hewnStone(S, side*1.46, 2.23, -0.9, 1.02, 0.20, 1.08, 0x7b8070, 0xc6bea0);
    }
    hewnStone(S, 0, 2.40, -1.01, 4.05, 0.49, 1.05, 0x697064, 0xa5a389);
    // The long bearer carries fitted facing stones. Narrow joints give the
    // front a readable scale even when the moss cap is seen in silhouette.
    const facing = [[-1.49,1.04,0x80776c,0xb5a995],[-0.49,0.91,0x797470,0xad9f8c],[0.53,1.10,0x898174,0xbcae96],[1.55,0.90,0x797668,0xaca58e]];
    for (const [x,width,col,top] of facing)
      hewnStone(S, x, 2.41, -0.41, width, 0.47, 0.29, col, top);
    lintelMoss(L);
    hewnStone(S, 0, 0.22, -0.84, 1.47, 0.54, 0.90, 0x73796d, 0xa6a991);
    ps.offeringCenter.copy(ps.world(0, 1.32, -0.84));
    ps.offeringYaw = shrineYaw;
    for (let i = 0; i < 5; i++) { const a = -0.6 + i * 0.3; S.ico(0.22, 0, [Math.sin(a) * 2.2, 0.38, Math.cos(a) * 2.2], { color: C.stoneLight, flat: true, lumpy: 0.05, seed: i }); }
    ps.box(0, 1.4, -0.9, 1.9, 1.6, 0.6);
    ps.spot('poi:shrine', 0, 0, 2.6);
  });
  put(-27.4, -22.6, 0, 1, () => brazier(ps, 'hollow_shrine'));

  // ---- Granny Teasel's, with the washing out
  // (set back a little from the west road, which its front wall used to stand in)
  put(-31, 15.6, face(-31, 15.6), 1.15, () => {
    cottage(ps, { w: 6.2, d: 4.8, seed: 21, name: 'teasel', shutter: C.clothBlue, doorColor: 0x3f6f8a });
    cottageGarden(6.2,4.8,109,0x846cab);
    ps.at(-2.6, 0, 3.4, 0.3, 1, () => bench(ps)); // (on the yard side of the door, out of the west road)
  });
  put(-25.6, 18.6, face(-25.6, 18.6) + 0.5, 1, () => {
    // washing line
    const W = ps.wood;
    W.limb(-2.4, 0, 0, -2.4, 2.1, 0, 0.06, 0.05, 4, { color: C.timber });
    W.limb(2.4, 0, 0, 2.4, 2.1, 0, 0.06, 0.05, 4, { color: C.timber });
    W.limb(-2.4, 2.05, 0, 2.4, 2.05, 0, 0.012, 0.012, 3, { color: C.rope });
    const cols = [0xf2ead8, C.cloth, 0xf2ead8, C.clothBlue, C.clothGold];
    cols.forEach((c, i) => ps.leaf.box(0.62, 0.8 - (i % 2) * 0.2, 0.03, [-1.7 + i * 0.85, 1.6 + (i % 2) * 0.1, 0], { color: c, sway: [0.5, 0.0], flat: true }));
  });

  // ---- Osier the basket weaver (a step west of the straight way from the shrine to the gate fire, and her counter is
  // round to the touch, so a hero who brushes it slides on past instead of stopping dead on a corner)
  put(-16, 31, face(-16, 31), 1, () => {
    stall(ps, 0xb08a4e, 0xf2ead8);
    const c = ps.colliders.pop()!;
    if (c.type === 'box') ps.colliders.push({ type: 'cyl', x: c.x, y: c.y, z: c.z, r: Math.hypot(c.hx, c.hz) * 0.92, hh: c.hy });
    for (let i = 0; i < 4; i++) basket(ps, -0.8 + i * 0.52, 0.1, 1.0, 0.8 + (i % 2) * 0.25);
    basket(ps, 1.7, 0.9, 0, 1.6); basket(ps, -1.8, 0.8, 0, 1.3); basket(ps, -1.9, 0.9, 0.42, 0.9);
    ps.wood.cone(0.5, 1.5, 7, [2.2, 0, -0.3], { color: 0xb99a66, colorTop: 0xd9c08a, flat: true }); // a sheaf of withies
  });

  // ---- Marigold's painted cart, and the south gate brazier
  put(15.5, 30.5, face(15.5, 30.5) + 0.25, 1, () => pedlarCart(ps));
  put(-6.2, 40.2, 0, 1, () => brazier(ps, 'hollow_gate'));

  // ---- Bryony's boar stable and sty
  put(33, 16, face(33, 16), 1.1, () => {
    cottage(ps, { w: 8, d: 5, h: 2.5, rise: 2.0, seed: 31, open: true, chimney: false, name: 'stable' });
    // the stack stands hard in the back corner: a pace out from both walls it left a pocket a hero could drop into
    hayBale(ps, -3.2, -1.7); hayBale(ps, -3.1, -1.75, 1.05, 1.2); hayBale(ps, 2.9, 3.6, 0, 0.4);
    ps.wood.box(1.6, 0.5, 0.6, [1.6, 0.25, 1.2], { color: C.plank }); // trough
    ps.spot('boar_stall', 0.6, 0, 0.0, 0);
    ps.spot('poi:stable', 0, 0, 4.0);
  });
  {
    // the sty: a fenced pen east of the stable
    const pts: [number, number][] = ([[36.5, 25.0], [41.0, 21.0], [40.2, 13.0], [38.0, 12.0]] as [number, number][]).map(([x, z]) => [x * K, z * K]);
    for (let i = 0; i < pts.length - 1; i++) fence(ps, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], gh);
  }

  // ---- Cinder Maeve's kiln
  put(31, -22, face(31, -22), 1, () => {
    kiln(ps);
    ps.at(-3.4, 0, 0.6, 0.4, 1, () => woodPile(ps));
    ps.at(3.2, 0, 1.2, -0.5, 1, () => woodPile(ps));
    // charcoal sacks: two tied, one open with its load showing
    for (let i = 0; i < 3; i++) {
      const x = -2.25 + i * 0.12, z = 2.5 + i * 0.72, ry = 0.5 * i;
      ps.wood.ico(1, 1, [x, 0.4, z, 0, ry, 0.06 * (i - 1), 0.38, 0.46, 0.31], { color: 0x76623f, colorTop: 0xa9926a, lumpy: 0.1, seed: 60 + i });
      if (i < 2) {
        ps.wood.cyl(0.05, 0.12, 0.2, 6, [x, 0.8, z], { color: 0x8f7a58, colorTop: 0xb39d76 });
        ps.wood.cyl(0.085, 0.085, 0.04, 6, [x, 0.86, z], { color: 0x4a3a28 });
      } else {
        ps.wood.cyl(0.24, 0.27, 0.07, 8, [x, 0.8, z], { color: 0x8f7a58, colorTop: 0xb39d76 });
        for (let k = 0; k < 5; k++) ps.stone.ico(0.085 + (k % 2) * 0.03, 0, [x + Math.cos(k * 1.3) * 0.11, 0.88 + (k % 3) * 0.02, z + Math.sin(k * 1.3) * 0.11, k, k * 2, 0], { color: 0x1d1a19, colorTop: 0x38322f });
      }
    }
    // a spilled heap of charcoal by the sacks, a few lumps still holding a glow
    for (let k = 0; k < 11; k++) {
      const a = k * 2.4, d = 0.12 + (k % 4) * 0.13, hot = k === 3 || k === 8;
      ps.stone.ico(0.09 + (k % 3) * 0.035, 0, [-1.25 + Math.cos(a) * d, 0.07 + (k < 4 ? 0.1 : 0), 3.5 + Math.sin(a) * d, k, a, 0], hot ? { color: 0xff7a2c, colorTop: 0xffb45a, glow: 0.9 } : { color: 0x1d1a19, colorTop: 0x38322f });
    }
    // the anvil on its stump
    ps.at(2.4, 0, 3.1, -0.4, 1, () => {
      ps.wood.cyl(0.36, 0.42, 0.52, 9, [0, 0, 0], { color: C.timber, colorTop: C.plank, lumpy: 0.04, seed: 71 });
      ps.wood.box(0.5, 0.1, 0.3, [0, 0.57, 0], { color: C.iron, colorTop: 0x5c6068 });
      ps.wood.box(0.24, 0.16, 0.2, [0, 0.7, 0], { color: C.iron, colorTop: 0x5c6068 });
      ps.wood.box(0.62, 0.15, 0.28, [0.02, 0.855, 0], { color: 0x4d5159, colorTop: 0x9096a0 });
      ps.wood.cone(0.12, 0.36, 6, [-0.29, 0.86, 0, 0, 0, Math.PI / 2], { color: 0x4d5159, colorTop: 0x80868f });
      ps.cyl(0, 0.45, 0, 0.42, 0.45);
    });
  });

  // ---- Old Ashby's, with a stone he is fond of
  put(15, -34, face(15, -34), 1.15, () => {
    cottage(ps, { w: 5.6, d: 4.4, seed: 41, name: 'ashby', deepTurf: true, shutter: 0x7a5aa6, doorColor: 0x5a4a7a, wall: 0xe4dccb });
    cottageGarden(5.6,4.4,117,0xc78076);
    ps.at(-4.6, 0, 2.6, 0, 1, () => menhir(ps, 2.6, 17, 0.12));
    ps.at(-5.6, 0, 1.2, 0, 1, () => menhir(ps, 1.5, 19, 0.2));
  });

  // ---- the pond: stones round the bank, a jetty, a bench, the first brazier
  pondRevetment(ps,gh);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + r() * 0.15;
    const offset = r() * .42;
    if (Math.abs(a - 1.57) < .25) continue;
    // Keep the original world-generator sequence for the jetty, reeds and beds.
    const size = .38 + r() * .42, rx = r(), ry = r() * 6, rz = r();
    const gap = i === 9 ? 2.22 : i === 18 ? 4.39 : i === 21 ? 5.16 : null;
    if (gap === null) continue;
    // Only three low foundation stones emerge, in actual missing coping bays.
    const rr = wetBankRadius(gh, gap) + .04 + offset * .24;
    const x = P.pond[0] + Math.cos(gap)*rr, z = P.pond[1] + Math.sin(gap)*rr/1.15;
    ps.stone.ico(size * .70, 1, [x, gh(x,z) - .055, z, rx*.12, ry, rz*.12, 1,.43,.83],
      {color:C.stoneDark, colorTop:C.stoneLight, lumpy:.08, flat:true, seed:i});
  }
  {
    const jx = P.pond[0], jz = P.pond[1] + 8.3;
    for (let i = 0; i < 7; i++) ps.wood.box(1.9, 0.1, 0.62, [jx, POND_Y + 0.42, jz + 2.2 - i * 0.68, 0, (r() - 0.5) * 0.06, 0], { color: i % 2 ? C.plank : C.plankLight });
    for (const s of [-1, 1]) for (const k of [0, 1, 2]) ps.wood.limb(jx + s * 0.9, POND_Y - 2.4, jz + 2.0 - k * 1.9, jx + s * 0.9, POND_Y + 0.75, jz + 2.0 - k * 1.9, 0.09, 0.08, 5, { color: C.timber });
    ps.box(jx, POND_Y + 0.2, jz - 0.0, 0.95, 0.28, 2.6);
  }
  put(10, -7.4, 0, 1.1, () => brazier(ps, 'hollow_pond'));
  put(-13.5, -4.5, face(-13.5, -4.5), 1, () => bench(ps));
  put(14.8, 14.6, face(14.8, 14.6), 1, () => bench(ps));
  // the yard's fingerpost: one arm for each road out of the Hollow
  { const p = postById('yard'); put(p.x, p.z, 0, 1, () => forkPost(ps, p.id)); }
  // reeds and bulrushes stand in the shallows along three stretches of the bank, a third of the way round in all,
  // with a wet stone or two among them
  for (const [a0, a1] of [[2.5, 3.5], [4.5, 5.2], [0.2, 0.75]] as const) {
    const n = Math.round((a1 - a0) * 9);
    for (let i = 0; i < n; i++) {
      const a = a0 + ((i + r() * 0.8) / n) * (a1 - a0), rr = (a0 < 1 ? 7.73 : 7.3) + r() * (a0 < 1 ? .50 : .9); // (the waterline is 8 m out)
      const x = P.pond[0] + Math.cos(a) * rr, z = P.pond[1] + (Math.sin(a) * rr) / 1.15;
      reeds(ps, x, POND_Y, z, (0.7 + r() * 0.5) * (a0 < 1 ? .74 : 1), 300 + i + Math.round(a0 * 10));
      if (i % 3 === 1) ps.stone.ico(0.22 + r() * 0.2, 1, [x + r() - 0.5, POND_Y + 0.02, z + r() - 0.5, r(), r() * 6, r(), 1, 0.5, 1], { color: 0x4f5a5e, colorTop: 0x8f9a98, lumpy: 0.1, flat: true, seed: 70 + i });
    }
  }
  // Pads share submerged rhizomes in sheltered pockets beside the masonry.
  for (let i = 0; i < 14; i++) lilyRaft(ps,i,r(),r(),r(),r()*6);

  // (three knots of mossed stones sit half under the water off the west and south bank, with open water between,
  // so the bank's pale shallows are a broken line; the jetty's reflected posts sit on open water;
  // and worn flat stones show through the earth along the edges of the yard's four roads, a few together and then none)
  {
    const q = mulberry32(4107);
    for (const [a0, n] of [[3.72, 4], [4.22, 3], [2.18, 4], [5.75, 3]] as const) {
      for (let i = 0; i < n; i++) {
        const a = a0 + (i - (n - 1) / 2) * 0.085 + (q() - 0.5) * 0.03;
        // (measured in from the waterline, wherever the bank puts it on this bearing)
        let shore = 11;
        while (shore > 4 && gh(P.pond[0] + Math.cos(a) * shore, P.pond[1] + (Math.sin(a) * shore) / 1.15) > POND_Y) shore -= 0.1;
        const rr = shore - 0.25 - q() * 0.7 - (i % 2) * 0.55;
        const x = P.pond[0] + Math.cos(a) * rr, z = P.pond[1] + (Math.sin(a) * rr) / 1.15, s = 0.3 + q() * 0.34;
        ps.stone.ico(s, 1, [x, POND_Y - 0.04 - q() * 0.05, z, q() * 0.3, q() * 6, q() * 0.3, 1, 0.5 + q() * 0.2, 0.8 + q() * 0.3], { color: 0x3f4a4c, colorTop: i % 2 ? 0x6f9a4a : 0x87948c, lumpy: 0.12, flat: true, seed: 4110 + i + Math.round(a0 * 10) });
        if (i % 2 === 0) ps.leaf.ico(s * 0.62, 0, [x + (q() - 0.5) * 0.1, POND_Y + s * 0.3, z + (q() - 0.5) * 0.1, 0, q() * 6, 0, 1, 0.3, 1], { color: 0x4f8a3e, colorTop: 0x8cc25a, flat: true });
      }
    }
    for (let ri = 0; ri < 4; ri++) {
      const R = ROADS[ri], A = R.pts[0], B = R.pts[1], L = Math.min(30, Math.hypot(B[0] - A[0], B[1] - A[1]));
      const ux = (B[0] - A[0]) / Math.hypot(B[0] - A[0], B[1] - A[1]), uz = (B[1] - A[1]) / Math.hypot(B[0] - A[0], B[1] - A[1]);
      let side = ri % 2 ? 1 : -1;
      for (let d = 1.5; d < L; d += 3.4 + q() * 4.2) {
        side = -side;
        const n = 3 + Math.floor(q() * 4);
        for (let i = 0; i < n; i++) {
          const along = d + i * (0.42 + q() * 0.3), off = side * (R.w - 0.55 + (q() - 0.3) * 0.9);
          const x = A[0] + ux * along - uz * off, z = A[1] + uz * along + ux * off, s = 0.2 + q() * 0.24;
          // (laid in the plain paint: the stone paint mosses whatever faces up, and a flat stone is all top)
          ps.leaf.ico(s, 1, [x, gh(x, z) - s * 0.06, z, 0, q() * 6, 0, 1.2, 0.2, 0.85 + q() * 0.4], { color: 0x7d7262, colorTop: i % 3 ? 0xb3a78e : 0x9a9a8c, lumpy: 0.08, flat: true, seed: 4200 + ri * 40 + i });
        }
      }
    }
  }

  // ---- the root lift: a great old root arched over its shaft (the deck and the haul are the game's; it wakes later)
  ps.at(-36.5, gh(-36.5, 5.5), 5.5, 0, 1, () => {
    const W = ps.wood, bark = { color: 0x4d3a2a, colorTop: 0x7a6144, lumpy: 0.06 };
    // five roots climb out of the turf, knee, and knot together over the deck; the gap at 0.52 rad is the way on
    for (let i = 0; i < 5; i++) {
      const a = 0.52 + ((i + 0.5) / 5) * 6.2832, c = Math.cos(a), n = Math.sin(a), tw = a + (i % 2 ? 0.34 : -0.3);
      const kx = Math.cos(tw) * 3.1, kz = Math.sin(tw) * 3.1, ky = 2.5 + (i % 3) * 0.35;
      W.limb(c * 4.3, -0.5, n * 4.3, kx, ky, kz, 0.62, 0.44, 7, { ...bark, seed: 300 + i });
      W.limb(kx, ky, kz, Math.cos(tw) * 0.5, 5.5, Math.sin(tw) * 0.5, 0.44, 0.3, 7, { ...bark, seed: 310 + i });
      W.ico(0.52, 1, [kx, ky, kz, 0, a, 0, 1, 0.9, 1], { ...bark, seed: 320 + i });
      // a toe of root running off into the grass, and moss in the crook of the knee
      W.limb(c * 4.2, -0.2, n * 4.2, Math.cos(a + 0.5) * 5.9, -0.35, Math.sin(a + 0.5) * 5.9, 0.3, 0.1, 5, { ...bark, seed: 330 + i });
      ps.leaf.ico(0.5, 1, [kx * 1.02, ky + 0.42, kz * 1.02, 0, a, 0, 1.25, 0.42, 1.25], { color: 0x3f7d33, colorTop: 0x9bcb55, lumpy: 0.22, seed: 340 + i });
      ps.cyl(c * 4.1, 0.6, n * 4.1, 0.6, 0.7);
    }
    // the knot they make, with a tuft of old leaf still growing out of it
    W.ico(0.95, 1, [0, 5.5, 0, 0, 0.4, 0, 1.15, 0.8, 1.15], { ...bark, seed: 350 });
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + 0.4;
      W.limb(Math.cos(a) * 0.5, 5.8, Math.sin(a) * 0.5, Math.cos(a) * 1.9, 7.1 + (i % 2) * 0.5, Math.sin(a) * 1.9, 0.2, 0.08, 5, { ...bark, seed: 360 + i });
      ps.leaf.ico(1, 1, [Math.cos(a) * 2.0, 7.5 + (i % 2) * 0.5, Math.sin(a) * 2.0, 0, a, 0, 1.25, 0.8, 1.25], { color: 0x3b7c36, colorTop: 0x92c651, lumpy: 0.24, seed: 370 + i, sway: [0.2, 0.5] });
    }
    ps.leaf.ico(1.2, 1, [0, 7.3, 0, 0, 0, 0, 1.2, 0.8, 1.2], { color: 0x3b7c36, colorTop: 0x92c651, lumpy: 0.24, seed: 380, sway: [0.2, 0.5] });
    // charms the Hollow has hung on it down the years
    for (let i = 0; i < 3; i++) {
      const a = 2.2 + i * 1.5, x = Math.cos(a) * 1.6, z = Math.sin(a) * 1.6, y = 4.25 - (i % 2) * 0.3;
      W.limb(x, y + 0.75, z, x, y + 0.1, z, 0.012, 0.012, 3, { color: 0x3a2c1e });
      ps.wood.ico(0.11, 0, [x, y, z, 0, a, 0], { color: [0xe6b84a, 0xd9694a, 0x7fb6d9][i]!, glow: 0.25 });
    }
    ps.spot('poi:rootlift_top', 0, 0.3, 0);
  });

  // ---- the bounty board, out by the south gate
  put(7.4, 47.6, Math.PI + 0.25, 1, () => {
    const W = ps.wood;
    for (const s of [-1, 1]) W.limb(s * 1.2, -0.2, 0, s * 1.2, 2.5, 0, 0.09, 0.08, 5, { color: C.timber });
    W.box(2.7, 1.5, 0.1, [0, 1.6, 0], { color: C.plank, colorTop: C.plankLight });
    W.box(3.0, 0.14, 0.5, [0, 2.5, 0.05, 0.25, 0, 0], { color: C.timber });
    const notes = [0xf2ead8, 0xe8d6a8, 0xf2ead8, 0xd9c79a, 0xf2ead8, 0xe8d6a8];
    notes.forEach((c, i) => W.box(0.5, 0.62, 0.02, [-0.9 + (i % 3) * 0.9, 1.9 - Math.floor(i / 3) * 0.7, 0.07, 0, 0, (r() - 0.5) * 0.2], { color: c }));
    ps.box(0, 1.2, 0, 1.4, 1.3, 0.15);
    ps.spot('poi:bounty_board', 0, 0, 1.6, Math.PI);
  });

  // ---- lantern posts along the ways, and small clutter
  const lamps: [number, number][] = [[4, -24], [-4, 30], [26, 3], [-22, -2], [20, -16], [-9, -14], [22, 26], [-20, 24]];
  lamps.forEach(([x, z], i) => put(x, z, face(x, z) + 1.57, 1, () => lanternPost(ps, 2.7, 100 + i)));
  // (Granny's fence stops short of the west road's edge)
  const fenceRuns = ([[-23.4, 11.4, -23.0, 17.4], [21.5, -38.0, 25.6, -31.2]] as [number, number, number, number][]).map((f) => f.map((v) => v * K));
  for (const f of fenceRuns) fence(ps, f[0], f[1], f[2], f[3], gh);
  // (the crates by the gate fire stand 4 m west of the straight way from the shrine fire to it, not across it)
  put(-12.6, 38.6, 0.4, 1, () => { crate(ps, 0, 0); crate(ps, 0.9, 0.2, 0, 0.55, 0.5); barrel(ps, -0.9, 0.3); });
  put(21.5, -13.2, 0.2, 1, () => { hayBale(ps, 0, 0, 0, 0.2); hayBale(ps, 1.3, 0.4, 0, 1.1); });
  put(37.6, 10.2, -0.4, 1, () => { hayBale(ps, 0, 0, 0, 0.6); crate(ps, 1.2, -0.6, 0, 0.6, 0.2); });

  return ps;
}
