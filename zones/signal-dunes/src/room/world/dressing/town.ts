// Lastwater: the caravan town on the crossroads well.
//
// Layout notes (centre TOWN = (-8, 14), basin floor y ~ -13):
//  - buildings keep inside r < 33; caravans circle the town on a ring at r 35..43 between the
//    road ends (south-west, north-east and south-east quadrants), so that ring stays clear;
//  - the wall stands at r ~ 46.5 with a gate where each road comes through;
//  - the Well-Pool (-22, 20) fills the west side; the plaza with its shade sails is east of it.

import * as THREE from 'three';
import { Solid } from '../../render/occlusion.ts';
import { G } from '../../core/g.ts';
import { catmullRom2, noise2 } from '../../core/math.ts';
import { WELL_RADIUS } from '../waterLevel.ts';
import { LASTWATER_REST, MASSIFS, POOL, ROADS, TOWN } from '../zone.ts';
import { massifD } from '../height.ts';
import { Area, Batch, S, DUST, curve, latheGeo, sheetGeo, tubeGeo } from './kit.ts';
import { PAL, banner, bunting, campfire, cart, crate, fence, goods, house, ladder, lampPost, lanternBody, palm, pot, potCluster, rack, rug, stall, trough } from './furniture.ts';
import type { awning, barrel } from './furniture.ts';
import { gateKitchen, KITCHEN } from './gateKitchen.ts';
import { townSign } from './streetSigns.ts';
import { bountyBoard } from './notices.ts';
import { waterCourt } from './lastwaterCourt.ts';
import { wellSteps } from './wellSteps.ts';
import { sowBank } from './reedBed.ts';
import { makeWater } from './water.ts';
import { fennMarket } from './lastwaterMarket.ts';
import { dressChute } from './watchChute.ts';
import { approachBands, finishTownDetail, gateTextile, tradeCanopy } from './lastwaterArchitecture.ts';
import type { HouseStyle } from './lastwaterArchitecture.ts';
import { braskForge, wellHead } from './lastwaterTrades.ts';
import { nettleWorkshop, nettleBench } from './lastwaterNettle.ts';
import { dressWardenHall, wardenVessels } from './wardenHall.ts';
import { archiveInkStocks, dressArchive } from './onnowayArchive.ts';
import { loomPanel } from './shelter.ts';
import { courtLamp, oilLantern, shadeMast, streetLamp } from './lastwaterFixtures.ts';
import { perimeterButtress, perimeterGateTower, perimeterWall } from './lastwaterPerimeter.ts';

const WALL_R = 46.5;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();

export function buildTown(parent: THREE.Object3D): Area {
  const A = new Area('lastwater', 101, DUST.sand, 'tan');
  const b = A.props, r = A.rng;
  const masonry = new Batch(0x1a57c);
  const leatherwork = new Batch(0x37b8a1de);
  const smithy = new Batch(0x5a177e);
  const finish = (style: HouseStyle) => ({ style, details: masonry });
  const E = Math.PI / 2, W = -Math.PI / 2, SO = 0;

  // ---- the civic buildings ---------------------------------------------------------------------
  // Warden's hall and the public tally in its shelter
  const hy = house(A, -1, -4.5, 9, 7, 4.4, SO, {
    color: 0xdcc199, wallSurface: S.RAMMED, upper: 0.5, stairs: true, windows: 4, lantern: false, facade: finish('warden'),
  });
  dressWardenHall(A, masonry, parent, hy);

  // Onnoway’s fragments, working desk and public rubbings
  const ay = house(A, -17, -12.5, 7, 6, 3.6, SO, {
    color: 0xe3caa3, wallSurface: S.RAMMED, dome: true, lantern: false, windows: 2, facade: finish('archive'),
  });
  dressArchive(A, masonry, parent, ay);

  // Nettle's sheltered bench, dyed samples and stretched pelts
  const ny = house(A, -19.5, 1, 6, 4.5, 3.1, W, {
    color: 0xc9a67c, wallSurface: S.RAMMED, lantern: false, windows: 0, facade: finish('nettle'),
  });
  tradeCanopy(A, -19.5, ny, 1, W, 5.4, 2.25, 2.75, 3.3, 'nettle');
  nettleWorkshop(A, leatherwork, ny);
  nettleBench(A, leatherwork);

  // Brask's forge: house and an open smithy with furnace, anvil and racks
  const fy = house(A, 3.6, 22, 6, 4.2, 3.5, E, { color: 0xbf9566, windows: 0, facade: finish('forge') });
  tradeCanopy(A, 3.6, fy, 22, E, 5.2, 2.1, 2.9, 3.2, 'forge');
  rack(A, 7.6, 18.4, E, 'weapons');
  rack(A, 6.4, 25.9, E - 0.2, 'weapons');
  braskForge(A, smithy);
  // lean-to roof over the smithy on four posts
  {
    const y0 = A.h(4.6, 28);
    for (const [px, pz, ph] of [[2.6, 26.2, 3.3], [7.4, 26.2, 3.3], [2.6, 29.9, 2.8], [7.4, 29.9, 2.8]]) b.cyl(px, y0 - 0.2, pz, 0.06, 0.07, ph + 0.2, { color: PAL.woodDark, surf: S.WOOD, seg: 6, ground: y0 });
    b.add(loomPanel(8, 8, (u, v) => [
      2.3 + 5.4 * u,
      y0 + 3.35 - .55 * v - .137 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v),
      25.9 + 4.4 * v,
    ]), null, { color: 0x554438, dye: 0x9e7857, surf: S.FLY, double: true, ground: null });
    for (const [y, pz] of [[y0 + 3.3, 26.14], [y0 + 2.778, 29.96]]) {
      b.beam(2.418, y, pz, 7.62, y + .031, pz, .065,
        { color: PAL.woodDark, color2: PAL.woodPale, surf: S.WOOD, ground: null, round: true });
    }
  }

  // Inn / tea house, and the drover's hut by the pen
  const iy = house(A, 8.5, -9.5, 6, 5, 3.8, SO, { color: 0xd2ae84, awning: [PAL.saffron, PAL.cream], upper: 0.55, facade: finish('kettle') });
  A.interact('rest_lastwater', 'rest', LASTWATER_REST.x, LASTWATER_REST.z, LASTWATER_REST.prompt, { y: iy });
  rug(A, 6.2, -5.0, 1.6, 2.4, 0.2, [PAL.madder, PAL.indigo]);
  b.frame(10.4, iy, -5.3, 0, () => {
    b.cyl(0, 0, 0, 0.5, 0.12, 0.42, { color: PAL.woodPale, surf: S.WOOD, seg: 9 });
    pot(b, 0, 0.42, 0, 1, 0.42, PAL.brass, 0, r);
    for (let i = 0; i < 3; i++) b.box(Math.cos(i * 2.1) * 0.95, 0, Math.sin(i * 2.1) * 0.95, 0.55, 0.16, 0.55, { color: [PAL.madder, PAL.indigo, PAL.saffron][i], surf: S.CLOTH, ry: i });
  });
  house(A, 13, -3.5, 5, 4, 3.0, SO, { color: 0xc9a67c, awning: null, windows: 1 });

  // ---- homes -----------------------------------------------------------------------------------
  house(A, -3, -14.5, 5, 4.5, 3.3, W, { awning: [PAL.teal, PAL.cream] });
  house(A, -18, -21.5, 5, 4.5, 3.2, 0.2, { dome: true });
  house(A, -27, -26, 4.5, 4.5, 3.0, 0.5, {});
  house(A, -19, 36.5, 5, 5, 3.4, E, { awning: [PAL.plum, PAL.cream], stairs: true, facade: finish('shore') });
  house(A, -17, 42.2, 5, 4.5, 3.0, E, {});
  house(A, -27, 33.5, 5, 4.5, 3.5, 0.5, { dome: true, awning: [PAL.cream, PAL.madder], facade: finish('shore') });
  house(A, -34, 28.5, 4.5, 4.5, 3.2, 1.25, {});
  house(A, 8.5, 33.5, 5, 5, 3.6, W, { upper: 0.6, awning: [PAL.indigo, PAL.saffron], facade: finish('shore') });
  house(A, -8, -24, 4.5, 4, 3.0, E + 0.2, { windows: 1 });

  // ---- the market street (south) -----------------------------------------------------------------
  const market = fennMarket(A, parent);
  stall(A, -11.2, 35.6, E, [PAL.madder, PAL.saffron], 'cloth');
  stall(A, -11.2, 40.4, E, [PAL.saffron, PAL.cream], 'fruit');
  stall(A, 1.6, 36, W, [PAL.indigo, PAL.cream], 'tools');
  stall(A, 1.6, 41, W, [PAL.plum, PAL.saffron], 'pots');
  potCluster(A, 3.4, 43.3, 8, 1.1);
  goods(A, -13.4, 43.8, 5, 1.0);
  goods(A, 3.9, 38.4, 4, 0.8);
  rug(A, -8.6, 38, 1.5, 2.3, 0.1, [PAL.madder, PAL.cream]);
  rug(A, -1.2, 38.6, 1.4, 2.1, -0.15, [PAL.indigo, PAL.saffron]);
  potCluster(A, -8.9, 37.7, 5, 0.5);
  {
    const yb = A.h(-4, 38) + 4.3;
    bunting(b, -11.5, yb + 0.3, 33.2, 1.8, yb, 34.2, r);
    bunting(b, -11.5, yb, 38.2, 1.8, yb + 0.2, 38.6, r, true);
    bunting(b, -11.5, yb + 0.2, 42.6, 1.8, yb, 43.2, r);
    for (const [px, pz] of [[-11.5, 33.2], [1.8, 34.2], [-11.5, 38.2], [1.8, 38.6], [-11.5, 42.6], [1.8, 43.2]]) {
      const py = A.h(px, pz);
      b.cyl(px, py - 0.3, pz, 0.045, 0.07, 4.9, { color: PAL.woodDark, surf: S.WOOD, seg: 5, ground: py });
      A.post(px, py, pz, 4.5, 0.09);
    }
  }
  // the old wall behind the forge (a Signal Shard hides in its niche)
  {
    const pts: [number, number, number][] = [[3, 40.6, 2.4], [5, 40.3, 1.5], [7, 40.0, 2.9], [9, 39.8, 1.1], [11, 39.5, 2.0]];
    for (const [wx, wz, wh] of pts) {
      const y0 = A.h(wx, wz);
      b.box(wx, y0 - 0.4, wz, 2.05, wh + 0.4, 0.75, { color: PAL.stone, surf: S.STONE, ry: 0.13, taper: 0.1, ao: 0.3, tint: 0.1, ground: y0 });
      A.solid(wx, y0 + wh / 2, wz, 1.0, wh / 2, 0.38, 0.13);
    }
    b.box(7, A.h(7, 40) + 1.2, 39.75, 0.7, 0.9, 0.3, { color: 0x140f0c, surf: S.VOID, ry: 0.13 });
  }

  // ---- the plaza: shade sails, bounty board, well-head ---------------------------------------------
  {
    const masts: [number, number, number][] = [[3.6, 7.2, 7.6], [3.8, 19.4, 5.6], [-9.2, 21.8, 6.6], [-10.6, 5.4, 5.4]];
    const drop = [2.2,1.2,1.6,1.0];
    const P = masts.map(([x,z,h],i)=>shadeMast(A,x,z,h,drop[i],i%2 ? PAL.indigo : PAL.madder));
    sail(b, P[0], P[1], P[2], 1.07, PAL.indigo, 0xb69e6e);
    sail(b, P[2].clone().setY(P[2].y - .5), P[3], P[0].clone().setY(P[0].y - .7), .92, 0x9c4c38, PAL.saffron);
    // lantern lines under the sails
    for(const [i,j,knot] of [[0,2,18],[1,3,18]]){
      bunting(b,P[i].x,P[i].y-drop[i],P[i].z,P[j].x,P[j].y-drop[j],P[j].z,r,{ knot,hang:courtLamp });
    }
  }
  bountyBoard(A, parent);
  wellHead(A, masonry);
  waterCourt(A, b);
  townSign(A);

  // ---- Hask's pen --------------------------------------------------------------------------------
  fence(A, [[30.2, -2.6], [19.4, -2.6], [19.4, 2.4]], { h: 1.25 });
  fence(A, [[19.4, 5.6], [19.4, 10.2], [30.2, 10.2]], { h: 1.25 });
  // gate posts on the west side with a lantern arch
  {
    const y0 = A.h(19.4, 4);
    b.beam(19.4, y0 + 2.5, 2.4, 19.4, y0 + 2.5, 5.6, 0.05, { color: PAL.woodDark, surf: S.WOOD, round: true, ground: null });
    for (const pz of [2.4, 5.6]) b.cyl(19.4, y0 - 0.3, pz, 0.06, 0.08, 2.9, { color: PAL.woodDark, surf: S.WOOD, seg: 6, ground: y0 });
    lanternBody(b, 19.4, y0 + 2.1, 4, 1);
  }
  trough(A, 24.4, -1.2, E);
  trough(A, 23.2, 9.2, E, false);
  // hay and tack
  for (let i = 0; i < 4; i++) {
    const hx = 27 + (i % 2) * 1.3, hz = -1.4 + Math.floor(i / 2) * 0.2;
    b.box(hx, A.h(hx, hz) + (i > 1 ? 0.6 : 0), hz, 1.2, 0.6, 0.8, { color: PAL.straw, surf: S.CLOTH, ry: i * 0.3, ao: 0.2, tint: 0.1 });
  }
  goods(A, 17.4, 9.4, 4, 0.8);
  streetLamp(A, 18.2, 0.4, 3.2, 0.6);

  // ---- practice yard (the first-weapon tutorial) -----------------------------------------------
  fence(A, [[17.2, 28.2], [17.2, 34.2], [24.6, 34.4]], { h: 1.0, collide: true });
  rack(A, 17.9, 26.6, 0.3, 'weapons');
  // The practice actors own the targets. These poles remain as landmarks after the lesson.
  for (let i = 0; i < 2; i++) {
    const kx = 27.2 + i * 1.8, kz = 40.6 - i * 1.6, y0 = A.h(kx, kz);
    b.cyl(kx, y0 - 0.3, kz, 0.03, 0.05, 5.3, { color: PAL.woodPale, surf: S.WOOD, seg: 5, ground: y0, rz: 0.05 });
  }

  // ---- the Well-Pool -----------------------------------------------------------------------------
  const water = makeWater(POOL.x, POOL.z, WELL_RADIUS, POOL.waterY);
  parent.add(water);
  // palms: a grove on the far (west and south) banks, a few sentinels round the plaza side
  const palms: [number, number, number, number][] = [
    [-33.5, 16, 7.5, 2.0], [-34.5, 21.5, 9, 1.4], [-32, 27.5, 6.5, 0.8], [-27.5, 31, 8, 0.2], [-22, 33.2, 7, -0.3],
    [-16.5, 32.4, 8.5, -0.9], [-30, 10.4, 8, 2.6], [-36.5, 12.5, 6, 2.2], [-25, 7.6, 6.8, 3.0], [-37.5, 19.5, 7.2, 1.6],
    [-12.8, 24.6, 7.8, -1.4], [-30.6, 31.6, 5.6, 0.5], [-9.4, 9.2, 8.6, -2.2], [-23.5, 36.8, 6.4, 0.1],
  ];
  for (const [px, pz, ph, pyaw] of palms) palm(A, px, pz, ph, pyaw, 0.1 + r() * 0.12);
  sowBank(A);
  wellSteps(A);
  // the old well-house ruin on the south-west bank (Echo Tablet 1 inside)
  {
    const cx = -30.4, cz = 26.2, y0 = A.h(cx, cz);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const hgt = [2.6, 2.2, 0.9, 0.5, 1.6, 2.9, 3.1, 1.2, 0.4][i];
      const px = cx + Math.cos(a) * 2.6, pz = cz + Math.sin(a) * 2.6;
      if (i === 3) continue;
      b.box(px, A.h(px, pz) - 0.5, pz, 1.7, hgt + 0.5, 0.6, { color: PAL.stone, surf: S.STONE, ry: -a + Math.PI / 2, taper: 0.12, ao: 0.3, tint: 0.12, ground: y0 });
      A.solid(px, A.h(px, pz) + hgt / 2, pz, 0.85, hgt / 2, 0.3, -a + Math.PI / 2);
    }
    b.cyl(cx, y0 - 0.2, cz, 0.9, 1.0, 0.7, { color: PAL.stoneDark, surf: S.STONE, seg: 10, ground: y0 });
  }

  // ---- wall and gates -------------------------------------------------------------------------------
  const gates: { x: number; z: number; yaw: number }[] = [];
  for (const rd of ROADS) {
    const pts = catmullRom2(rd.pts, 14);
    for (let i = pts.length - 1; i > 0; i--) {
      const d0 = Math.hypot(pts[i][0] - TOWN.x, pts[i][1] - TOWN.z), d1 = Math.hypot(pts[i - 1][0] - TOWN.x, pts[i - 1][1] - TOWN.z);
      if (d0 <= WALL_R && d1 > WALL_R) {
        const t = (WALL_R - d0) / (d1 - d0);
        const gx = pts[i][0] + (pts[i - 1][0] - pts[i][0]) * t, gz = pts[i][1] + (pts[i - 1][1] - pts[i][1]) * t;
        gates.push({ x: gx, z: gz, yaw: Math.atan2(pts[i - 1][0] - pts[i][0], pts[i - 1][1] - pts[i][1]) });
        break;
      }
    }
  }
  const rock = MASSIFS.find((m) => m.id === 'lastwater_rock')!;
  const gateTrim = gates.map((_,i) => new Batch(0x6a7e + i));
  const segN = 64;
  const wallRadius = (angle: number) => WALL_R + noise2(Math.cos(angle)*2.2,Math.sin(angle)*2.2,5)*1.6;
  const segments = Array.from({length:segN}, (_,i) => {
    const a0 = (i / segN) * Math.PI * 2, a1 = ((i + 1) / segN) * Math.PI * 2, am = (a0 + a1) / 2;
    const rr = wallRadius(am);
    const mx = TOWN.x + Math.cos(am) * rr, mz = TOWN.z + Math.sin(am) * rr;
    if (gates.some((g) => Math.hypot(g.x - mx, g.z - mz) < 6.2) || massifD(rock, mx, mz) < 1.35) return null;
    const y0 = A.h(mx, mz);
    const len = (Math.PI * 2 * rr) / segN + 0.5;
    const weather = noise2(am * 3.1, 1.7, 9);
    const windward = Math.max(0, Math.cos(am - 2.75));
    const wh = weather < -0.42 && windward > 0.3 ? .9 : 3.5 + weather*.7 - windward*windward*2.2;
    return { am, mx, mz, y0, len, wh, worn:windward>.38 };
  });
  for (let i = 0; i < segN; i++) {
    const s = segments[i];
    if (!s) continue;
    const { am, mx, mz, y0, len, wh } = s;
    const cap = y0 + wh;
    const ends = [0,1].map(j => {
      const angle = (i + j) / segN * Math.PI * 2;
      const nx = Math.cos(angle), nz = Math.sin(angle), r = wallRadius(angle);
      const x = TOWN.x + nx*r, z = TOWN.z + nz*r;
      const neighbor = segments[(i + (j ? 1 : -1) + segN) % segN];
      const otherCap = neighbor ? neighbor.y0 + neighbor.wh : null;
      const joined = otherCap !== null && Math.abs(otherCap-cap) < .71;
      return { x,z,nx,nz, feet:A.h(x,z), crest:joined ? (otherCap+cap)/2 : cap,
        exposed: otherCap===null || (!joined && cap>otherCap), shoulder: !joined ? otherCap ?? undefined : undefined };
    });
    const [start,end] = ends;
    let localTrim = b;
    let closestGate = Infinity;
    for (let j=0; j<gates.length; j++) {
      const d = Math.hypot(gates[j].x-mx,gates[j].z-mz);
      if (d >= closestGate) continue;
      closestGate = d;
      localTrim = gateTrim[j];
    }
    perimeterWall(b,localTrim,{index:i,start,end,merlon:wh>2.6 && i%2===0,worn:s.worn});
    const yaw = -am;
    A.solid(mx, y0 + wh / 2, mz, 0.55, wh / 2 + 0.3, len / 2, yaw);
    if (i % 8 === 3 && wh > 2.6) {
      const tx = mx + Math.cos(am) * 0.5, tz = mz + Math.sin(am) * 0.5;
      b.frame(tx,y0,tz,yaw+Math.PI/2,()=>{
        perimeterButtress(b,wh,i);
        for (let k = 0; k < 3; k++) b.box(-.8 + k*.8,wh + .421,0,.132,.161,3.3,{
          color:0x674c35,color2:0x94704d,surf:S.WOOD,ground:null,taper:.04,ry:.011*(k-1),
        });
      });
      A.solid(tx, y0 + wh / 2 + 0.7, tz, 1.3, wh / 2 + 1.1, 1.3, yaw);
    }
  }
  gates.forEach((g, gi) => {
    const dye = [PAL.indigo, PAL.madder, PAL.saffron, PAL.teal][gi % 4];
    const trim = gateTrim[gi];
    townGate(A, trim, g.x, g.z, g.yaw, dye);
    if (gi === 0) approachBands(A, trim, g.x, g.z, g.yaw);
    finishTownDetail(A, trim, parent, `gate ${gi + 1}`, { x: g.x, y: A.h(g.x, g.z), z: g.z }, 36);
  });

  // ---- ring-road dressing: lamps, hitching rails and troughs where the caravans rest ---------------------
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.17;
    const lx = TOWN.x + Math.cos(a) * 44.2, lz = TOWN.z + Math.sin(a) * 44.2;
    if (gates.some((g) => Math.hypot(g.x - lx, g.z - lz) < 7) || massifD(rock, lx, lz) < 1.4 || A.h(lx, lz) > TOWN.y + 5) continue;
    if (i % 3 === 0) lampPost(A, lx, lz, 3.3, -a + Math.PI);
    else if (i % 3 === 1) goods(A, lx, lz, 3, 0.9);
    else potCluster(A, lx, lz, 4, 0.8);
  }
  for (const rd of ROADS) {
    const e = rd.pts[rd.pts.length - 1], p = rd.pts[rd.pts.length - 2];
    const dx = e[0] - p[0], dz = e[1] - p[1], dl = Math.hypot(dx, dz);
    const rx = -dz / dl, rz = dx / dl;
    const tx = e[0] - (dx / dl) * 6 + rx * 6.5, tz = e[1] - (dz / dl) * 6 + rz * 6.5;
    trough(A, tx, tz, Math.atan2(dx, dz));
    // hitching rail
    const hx = e[0] - (dx / dl) * 6 - rx * 6.5, hz = e[1] - (dz / dl) * 6 - rz * 6.5;
    fence(A, [[hx - (dx / dl) * 1.6, hz - (dz / dl) * 1.6], [hx + (dx / dl) * 1.6, hz + (dz / dl) * 1.6]], { h: 1.1, rails: 1 });
  }
  // a parked water-cart and a goods cart inside the south gate
  cart(A, 5.5, 52.5, 2.5, { load: 'goods' });
  cart(A, -14, 50, 0.7, { load: 'water' });

  // ---- Lastwater Rock: the watch-post on top (vista + shard) ----------------------------------------------
  {
    const tx = rock.x + 1, tz = rock.z, ty = rock.top;
    const prevG = b.ground;
    b.ground = ty;
    b.frame(tx, ty, tz, 0.5, () => {
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.cyl(sx * 1.2, -0.3, sz * 1.2, 0.07, 0.08, 3.3, { color: PAL.woodDark, surf: S.WOOD, seg: 6 });
      b.box(0, 2.2, 0, 3.0, 0.1, 3.0, { color: PAL.woodPale, surf: S.WOOD, ground: null });
      for (const s of [-1, 1]) {
        b.box(s * 1.4, 2.3, 0, 0.06, 0.7, 2.9, { color: PAL.wood, surf: S.WOOD, ground: null });
        b.box(0, 2.3, s * 1.4, 2.9, 0.7, 0.06, { color: PAL.wood, surf: S.WOOD, ground: null });
      }
      // The platform is 2.33 m above the mesa. The sagging low beam used to
      // cross a standing courier's hood. Leave headroom at the low corners too.
      _a.set(-1.6, 5.23, -1.6); _b.set(1.6, 5.23, -1.6); _c.set(1.7, 4.7, 1.7); _d.set(-1.7, 4.7, 1.7);
      b.add(sheetGeo(_a, _b, _c, _d, 5, 5, { sag: 0.2, stripes: [PAL.indigo, PAL.cream, 5] }), null, { surf: S.CLOTH, double: true, ground: null, sway: 0.12 });
      for (const [sx, sz, hh] of [[-1, -1, 5.23], [1, -1, 5.23], [-1, 1, 4.7], [1, 1, 4.7]]) b.cyl(sx * 1.45, 2.2, sz * 1.45, 0.035, 0.04, hh - 2.2, { color: PAL.woodPale, surf: S.WOOD, seg: 5, ground: null });
      ladder(b, 0, 0, 1.75, 2.3, Math.PI, 0.2);
      // signal brazier
      b.cyl(2.4, 0, -0.6, 0.45, 0.2, 0.7, { color: PAL.iron, surf: S.METAL, seg: 8 });
      b.cyl(2.4, 0.66, -0.6, 0.3, 0.4, 0.07, { color: PAL.ember, surf: S.STONE, glow: 4, seg: 8, ground: null });
    });
    b.ground = prevG;
    A.solid(tx, ty + 2.25, tz, 1.5, 0.08, 1.5, 0.5);
    banner(A, tx - 3.5, tz + 1.5, 6.5, PAL.indigo, { accent: PAL.saffron, y: ty, len: 3.2, width: 1.0 });
  }

  // lamps and small life at street corners
  streetLamp(A, -8.6, 26.4, 3.2, 1.2);
  streetLamp(A, -6.2, 0.6, 3.2, 2.4);
  streetLamp(A, -14.4, 6.0, 3.0, 0.3);
  streetLamp(A, 12.4, 14.2, 3.2, -1.2);
  streetLamp(A, -0.4, 47.2, 3.2, 0.2);
  wardenVessels(A);
  potCluster(A, 5.9, 18.6, 4, 0.5);
  goods(A, 11.5, -6.2, 4, 0.9);
  goods(A, -14.2, -8.6, 3, 0.7);
  archiveInkStocks(A);
  rug(A, -22.9, 2.0, 1.6, 2.2, W, [0x885541, 0xb69361]);
  campfire(A, KITCHEN.x, KITCHEN.z, true);
  gateKitchen(A);
  crate(b, -7.2, A.h(-7.2, 23.4), 23.4, 0.6, 0.3);

  dressChute(A.props);
  water.reflect(A.finish(parent), market);
  finishTownDetail(A, masonry, parent);
  finishTownDetail(A, leatherwork, parent, 'braiding bench', { x: -22.6, y: A.h(-22.6, .2), z: .2 }, 25);
  finishTownDetail(A, smithy, parent, 'smithy', { x: 4.4, y: A.h(4.4, 27.6), z: 27.6 }, 30);
  void curve; void tubeGeo; void latheGeo; void G;
  return A;
}

function sail(b: Batch, a: THREE.Vector3, c: THREE.Vector3, tip: THREE.Vector3, bow: number, ground: number, braid: number) {
  const at = (u: number, v: number): [number, number, number] => {
    const t = v * .997;
    const seam = Math.sin(Math.PI * u), fold = .064 * Math.sin(u * Math.PI * 9 + v * 2);
    const x = a.x + (c.x - a.x) * u, z = a.z + (c.z - a.z) * u;
    const y = a.y + (c.y - a.y) * u - .135 * seam;
    return [x + (tip.x - x) * t, y + (tip.y - y) * t - Math.sin(v * Math.PI) * (bow * seam - fold),
      z + (tip.z - z) * t];
  };
  const middle = at(.5, .42);
  b.add(loomPanel(12, 10, at), null, {
    color: ground, dye: braid, surf: S.FLY, double: true, ground: null,
    sway: (x, _y, z) => Math.max(0, 1 - Math.hypot(x - middle[0], z - middle[2]) / 7.0) * .27,
  });
  for (const [p, q] of [[a, c], [a, tip], [c, tip]]) {
    b.beam(p.x, p.y + .036, p.z, q.x, q.y + .039, q.z, .029,
      { surf: S.WOOD, color: 0xb08d61, round: true, ground: null });
  }
}

/** A gate in the town wall: two battered towers, a timber lintel hung with banners and lanterns. */
function townGate(A: Area, trim: Batch, x: number, z: number, yaw: number, color: number) {
  const b = A.props;
  const y = A.h(x, z);
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const half = 4.6;
  const prevG = b.ground;
  for (const s of [-1, 1]) {
    // local x is across the road
    const tx = x + s * half * cs, tz = z - s * half * sn;
    const ty = A.h(tx, tz);
    b.ground = ty;
    const seed = (Math.round(tx * 100) | 0) ^ Math.imul(Math.round(tz * 100), 619);
    b.frame(tx, ty, tz, yaw, () => {
      trim.frame(tx, ty, tz, yaw, () => perimeterGateTower(b,trim,color,seed));
      for (let k = 0; k < 3; k++) b.box(-.90 + k*.90,5.22,0,.148,.153,4.4,{
        color:0x715336,color2:0x90704f,surf:S.WOOD,ground:null,taper:.043,ry:.009*(k-1),
      });
      oilLantern(b, -s * 1.75, 3.0, 1.2, 1.3, false);
      b.box(-s * 1.6, 3.38, 1.2, 0.4, 0.05, 0.05, { color: PAL.iron, surf: S.METAL, ground: null });
    });
    // Inscribed behind the recessed slits, below the tapered rim.
    A.occluders.push(new Solid(tx,ty+2.61,tz,1.31,2.99,1.16,yaw));
    A.solid(tx, ty + 3, tz, 1.6, 3.4, 1.7, yaw);
  }
  b.ground = null;
  b.frame(x, y, z, yaw, () => gateTextile(b, color));
  b.ground = prevG;
}
