// The big sights and the small clutter between them: the Wormgrave's skull and rib walk, the
// Hull, the Fulgur Wood, Kestrel Hold, the Listeners, the Red Gate lines, the Dry Sister, the
// Hidden Pool, vista markers, and biome scatter (thorn, grass, bones, glass, stones).
import * as THREE from 'three';
import { G } from '../../core/g.ts';
import { POI } from '../zone.ts';
import { MIRROR_RADIUS, mirrorLevel } from '../waterLevel.ts';
import { biomeWeights, massifTopY, roadDistance, surveyHeightAt } from '../height.ts';
import { CLIMBS, climbFoot } from '../climbs.ts';
import { raycastWorld } from '../../core/physics.ts';
import { Area, M, S, DUST, curve, sheetGeo, tubeGeo } from './kit.ts';
import { PAL, banner, cairn, campfire, fence, goods, lanternBody, palm, rack, reeds, signpost, tent } from './furniture.ts';
import { buildRoostDescent } from './roostDescent.ts';
import { listenerSeat } from '../listenerSeats.ts';
import { listenerMask } from './listenerMasks.ts';
import { underGate } from './redStandard.ts';
import { buildPulpitHoist } from './pulpitHoist.ts';
import { buildErgHaulway } from './ergHaulway.ts';
import { makeWater } from './water.ts';
import { crown, outcrop } from './fulgurite.ts';
import { fang, fossilRib, palate, spineJoint } from './fossil.ts';
import { firstSightPennant } from './wreckShelters.ts';

const BONE = 0xe2d8c0, BONE_D = 0xa89c84;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function wormgrave(A: Area) {
  const b = A.props;
  // The Skull: four jaw blades of a Singer, half sunk, big enough to shelter in
  const sk = POI.the_skull;
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2) + 0.5, r = 10.5;
    fossilRib(A, sk.x + Math.cos(a) * r, sk.z - Math.sin(a) * r, a + Math.PI, 15 + (i % 2) * 3, 8.5, 2.4, 80+i, i===0?16:0, true);
    for (let k = 0; k < 5; k++) {
      const ta = a + (k - 2) * 0.22, tr = r - 2.2, tx = sk.x + Math.cos(ta) * tr, tz = sk.z - Math.sin(ta) * tr, ty = A.h(tx, tz);
      const tooth=fang(i*5+k,2.44+.88*(k%2)+.19*Math.sin(i+3*k));
      b.add(tooth,M(tx,ty,tz,ta+Math.PI,0,.08*Math.cos(ta)),{surf:S.BONE,ground:ty,ao:.42,shadowLevel:0});
      tooth.dispose();
    }
  }
  const roof=palate(),floor=A.h(sk.x,sk.z);
  b.add(roof,M(sk.x,floor,sk.z),{surf:S.BONE,ground:floor,ao:.45,shadowLevel:0});
  roof.dispose();
  // The Rib Walk: an avenue of ribs with the spine's knuckles down the middle
  const rw = POI.rib_walk, dir = Math.atan2(POI.spire_wormgrave.x - rw.x, POI.spire_wormgrave.z - rw.z);
  const fx = Math.sin(dir), fz = Math.cos(dir), sx = Math.cos(dir), sz = -Math.sin(dir);
  for (let i = -6; i <= 6; i++) {
    const cx = rw.x + fx * i * 5.2, cz = rw.z + fz * i * 5.2, k = 1 - Math.abs(i) / 9;
    const h = 7 + k * 6, w = 5 + k * 3.2;
    const drift=.18*Math.sin(i*1.67),size=.75+k*.5;
    if (i % 5 !== 3) fossilRib(A,cx+sx*w,cz+sz*w,dir+Math.PI+.1+drift,h*(1+.08*Math.cos(2*i)),
      w*.94,size,2*i+30,i===-4?10:i===2?16:0);
    if (i % 4 !== 2) fossilRib(A,cx-sx*w,cz-sz*w,dir-.06+drift,h*(.93+.071*Math.cos(i*1.87+.92)),
      w*.88,size,2*i+31,i===-1?14:i===5?8:0);
    spineJoint(A,cx,cz,dir,i,.79+.3*k);
  }
  // The Hull: a ribcage shored up into a shelter
  const hu = POI.the_hull;
  for (let i = -3; i <= 3; i++) {
    const cx = hu.x + i * 3.1, k = 1 - Math.abs(i) / 5;
    fossilRib(A,cx,hu.z+6.5*k+1.5, Math.PI/2,6.5*k+2,6*k+1.2,.6,50+2*i);
    fossilRib(A,cx,hu.z-6.5*k-1.5,-Math.PI/2,6.5*k+2,6*k+1.2,.6,51+2*i);
  }
  const hy = A.h(hu.x, hu.z);
  for (let i = -2; i < 2; i++) {
    const x0 = hu.x + i * 3.1, x1 = x0 + 3.1;
    b.add(sheetGeo(V(x0, hy + 6.6, hu.z - 2.5), V(x1, hy + 6.6, hu.z - 2.5), V(x1, hy + 3.2, hu.z - 7), V(x0, hy + 3.2, hu.z - 7), 3, 5, { sag: 0.5, stripes: [0x8a7a62, 0x6a5a48, 3] }), null, { surf: S.CLOTH, double: true, sway: 0.15, ground: null });
  }
  campfire(A, hu.x + 3, hu.z + 1, false);
  goods(A, hu.x - 4, hu.z + 2, 4);
}

function fulgurWood(A: Area, r: () => number) {
  const b = A.props, c = POI.fulgur_forest;
  const tree = (x: number, z: number, h: number) => {
    const y = A.h(x, z), lean = (r() - 0.5) * 0.3, yaw = r() * 6.28;
    const top = V(Math.sin(yaw) * lean * h, h, Math.cos(yaw) * lean * h);
    const pts = curve([[0, -0.8, 0], [top.x * 0.3 + (r() - 0.5) * 0.5, h * 0.4, top.z * 0.3 + (r() - 0.5) * 0.5], [top.x * 0.7, h * 0.75, top.z * 0.7], [top.x, top.y, top.z]], 7);
    const limbs = [];
    const nb = 2 + Math.floor(r() * 3);
    for (let i = 0; i < nb; i++) {
      const t = 0.35 + r() * 0.5, p = pts[Math.floor(t * 7)], a = r() * 6.28, l = h * (0.2 + r() * 0.3);
      const e = V(p.x + Math.sin(a) * l * 0.8, p.y + l * 0.75, p.z + Math.cos(a) * l * 0.8), mid = p.clone().lerp(e, 0.5).add(V((r() - 0.5) * l * 0.3, l * 0.12, (r() - 0.5) * l * 0.3));
      limbs.push({at: Math.floor(t * 7), mid, end: e});
    }
    // Separate stream for secondary forks so growing a new one can
    // never re-roll a post, stone or climbing route.
    b.add(crown(Math.round(x*1738+z*2971),pts,limbs),M(x,y,z),{
      surf:S.FULGURITE, ground:y, ao:.37,
    });
    if (h > 5) A.post(x, y, z, h * 0.6, 0.3);
  };
  for (let i = 0; i < 58; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * 26;
    tree(c.x + Math.sin(a) * d, c.z + Math.cos(a) * d, 2.5 + r() * r() * 11);
  }
  // The Mirror: a ring of low shards round the still heart of the pan
  const m = POI.mirror_heart;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.28 + r() * 0.2, d = 12 + r() * 2, x = m.x + Math.sin(a) * d, z = m.z + Math.cos(a) * d, y = A.h(x, z);
    const growth=outcrop(6101+i,0.3+r()*.25,.9+r()*2.2);
    const rz=(r()-.5)*.4, rx=(r()-.5)*.4;
    b.add(growth,M(x,y-.3,z,0,rx,rz),{surf:S.FULGURITE, ground:y, ao:.43});
  }
}

function kestrelHold(A: Area) {
  const b = A.props, c = POI.kestrel_hold, R = 13;
  const y0 = A.h(c.x, c.z);
  // palisade of sharpened logs with a gap on the west side
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    if (Math.abs(a - Math.PI * 1.5) < 0.24) continue;
    const x = c.x + Math.sin(a) * R, z = c.z + Math.cos(a) * R, y = A.h(x, z), h = 3.4 + ((i * 7) % 5) * 0.22;
    b.cyl(x, y - 0.6, z, 0.06, 0.24, h + 0.6, { seg: 6, color: PAL.woodDark, color2: PAL.wood, surf: S.WOOD, ground: y, rz: Math.sin(a) * -0.07, rx: Math.cos(a) * -0.07, tint: 0.12 });
    if (i % 4 === 0) A.solid(x, y + 1.5, z, 1.0, 2, 0.3, a);
  }
  for (const [dx, dz] of [[-9, -9], [9, 8]] as [number, number][]) {
    const x = c.x + dx, z = c.z + dz, y = A.h(x, z);
    b.frame(x, y, z, 0.4, () => {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.beam(sx * 1.3, -0.4, sz * 1.3, sx * 0.9, 8, sz * 0.9, 0.2, { color: PAL.woodDark, surf: S.WOOD, round: true, ground: y });
      b.box(0, 7.8, 0, 2.8, 0.2, 2.8, { color: PAL.wood, surf: S.WOOD, ground: null });
      b.box(0, 8, 1.3, 2.8, 0.9, 0.08, { color: PAL.woodDark, surf: S.WOOD, ground: null }); b.box(0, 8, -1.3, 2.8, 0.9, 0.08, { color: PAL.woodDark, surf: S.WOOD, ground: null });
      b.box(0, 10.2, 0, 3.4, 0.14, 3.4, { color: 0x4a1a16, surf: S.CLOTH, ground: null });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.beam(sx * 1.2, 8, sz * 1.2, sx * 1.3, 10.2, sz * 1.3, 0.09, { color: PAL.woodDark, surf: S.WOOD, ground: null });
      b.beam(-1.3, 2.6, -1.3, 1.3, 5.2, -1.3, 0.1, { color: PAL.wood, surf: S.WOOD, ground: null }); b.beam(1.3, 2.6, 1.3, -1.3, 5.2, 1.3, 0.1, { color: PAL.wood, surf: S.WOOD, ground: null });
      lanternBody(b, 1.5, 8.6, 1.5, 1.4);
    });
    A.solid(x, y + 4, z, 1.4, 4, 1.4, 0.4);
  }
  const dark: [number, number] = [0x3a2c26, 0x8f1f1a];
  tent(A, c.x - 4, c.z + 5, 2.4, 3.6, 4.2, 2.4, dark); tent(A, c.x + 5, c.z - 4, -0.8, 3.2, 3.6, 2.1, dark); tent(A, c.x + 6, c.z + 3, -2.0, 4.4, 5, 2.9, [0x8f1f1a, 0x1c1512]);
  campfire(A, c.x, c.z, true);
  rack(A, c.x - 6, c.z - 3, 0.6, 'weapons'); rack(A, c.x + 1, c.z + 8, 3.0, 'hides');
  goods(A, c.x + 2, c.z - 7, 5, 1.6);
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.3; banner(A, c.x + Math.sin(a) * (R + 0.6), c.z + Math.cos(a) * (R + 0.6), 7.5, 0x8f1f1a, { accent: 0x1c1512, yaw: a, len: 3, width: 1.3 }); }
  void y0;
}

/** Seven great seated figures, heads turned to the mountain, each with a bronze ear-horn. */
function listeners(A: Area) {
  const b = A.props, c = POI.listeners;
  for (let i = 0; i < 7; i++) {
    const {x,z,yaw,fallen,h}=listenerSeat(i),y=A.h(x,z);
    b.frame(x, y, z, yaw, () => {
      if (fallen) {
        b.box(0, -0.6, 0, 3.4, 3.2, 3.0, { color: 0x8a7a66, color2: 0xa8957a, surf: S.STONE, taper: 0.2, ground: y });
        b.box(2.5, -0.3, 3.5, 2.2, 2.2, 2.4, { color: 0xa8957a, surf: S.STONE, rz: 1.2, ry: 0.5, ground: y });
        return;
      }
      b.box(0, -1.5, 0, 4.2, 4.0, 3.6, { color: 0x7c6c58, color2: 0xa8957a, surf: S.STONE, taper: 0.12, ground: y, ao: 0.3 }); // lap
      b.box(0, 2.5, -0.5, 3.2, h * 0.55, 2.3, { color: 0x8a7a66, color2: 0xb0a084, surf: S.STONE, taper: 0.3, ground: null });
      b.box(0, 2.5 + h * 0.55, -0.4, 1.9, 2.3, 1.9, { color: 0xb0a084, surf: S.STONE, taper: 0.15, rx: 0.14, rz: 0.18, ground: null }); // head, tilted to listen
      b.box(0, 2.9 + h * 0.55, 0.55, 1.5, 0.22, 0.2, { color: 0x1a1410, surf: S.VOID, rx: 0.14, rz: 0.18, ground: null }); // eye slit
      for (const s of [-1, 1]) b.box(s * 1.7, 2.3, 1.1, 1.0, 1.1, 2.6, { color: 0xa8957a, surf: S.STONE, ground: null }); // hands on knees
      listenerMask(b,i,h);

    });
    A.solid(x, y + (fallen ? 1 : 4), z, 2, fallen ? 1.6 : 5, 1.8, yaw);
  }
  cairn(A, c.x, c.z, 1.6, PAL.cream);
}

function redGate(A: Area) {
  underGate(A);
  const b = A.props, n = { x: 190, z: -14 }, s = { x: 191, z: 10 };
  for (const p of [n, s]) { const y = A.h(p.x, p.z); b.cyl(p.x, y - 1, p.z, 0.18, 0.34, 15, { seg: 6, color: PAL.woodDark, surf: S.WOOD, ground: y }); A.post(p.x, y, p.z, 6, 0.4); }
  const y0 = A.h(n.x, n.z) + 13.6, y1 = A.h(s.x, s.z) + 13.6;
  for (let k = 0; k < 2; k++) {
    const a = V(n.x, y0 - k * 3.2, n.z), c = V(s.x, y1 - k * 3.2, s.z);
    const pts = curve([[a.x, a.y, a.z], [(a.x + c.x) / 2, (a.y + c.y) / 2 - 2.2, (a.z + c.z) / 2], [c.x, c.y, c.z]], 14);
    b.add(tubeGeo(pts, 0.035, 4), null, { color: 0x2a1e16, surf: S.CLOTH, ground: null });
    for (let i = 1; i < 14; i++) {
      const p = pts[i], q = pts[i].clone().lerp(pts[i + 1] ?? pts[i], 0.6), len = 1.6 + ((i * 5 + k) % 3) * 0.6;
      b.add(sheetGeo(p, q, q.clone().setY(q.y - len), p.clone().setY(p.y - len), 1, 4, { sag: 0 }), null, { color: (i + k) % 3 ? 0x8f1f1a : 0x1c1512, surf: S.CLOTH, double: true, sway: (_x, ly) => Math.max(0, p.y - ly) * 0.5, ground: null });
    }
  }
}

function oases(A: Area, parent: THREE.Object3D, r: () => number) {
  const b = A.props;
  // The Dry Sister: a dead well and palms that did not get the news
  const d = POI.dry_sister, dy = A.h(d.x, d.z);
  b.cyl(d.x, dy - 0.4, d.z, 1.7, 1.9, 1.2, { seg: 10, color: PAL.stoneDark, color2: PAL.stone, surf: S.STONE, ground: dy });
  b.cyl(d.x, dy + 0.5, d.z, 1.35, 1.35, 0.05, { seg: 10, color: 0x1a1410, surf: S.VOID, ground: null });
  for (const s of [-1, 1]) b.beam(d.x + s * 1.6, dy, d.z, d.x + s * 1.5, dy + 2.6, d.z, 0.11, { color: PAL.woodPale, surf: S.WOOD, ground: dy });
  b.beam(d.x - 1.6, dy + 2.5, d.z, d.x + 1.6, dy + 2.5, d.z, 0.09, { color: PAL.woodPale, surf: S.WOOD, ground: null });
  A.post(d.x, dy - 0.4, d.z, 1.2, 1.8);
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.4, rr = 5 + r() * 5; palm(A, d.x + Math.sin(a) * rr, d.z + Math.cos(a) * rr, 5 + r() * 3, r() * 6, 0.2 + r() * 0.25); }
  reeds(A, d.x + 3, d.z - 2, 8, 2.4, 1.1, 0x9a8a52);
  // The Hidden Pool
  const h = POI.mirror_pool;
  const water = makeWater(h.x, h.z, MIRROR_RADIUS, mirrorLevel(G.terrain));
  parent.add(water);
  for (let i = 0; i < 5; i++) { const a = i * 1.3, rr = 7.5 + r() * 2; palm(A, h.x + Math.sin(a) * rr, h.z + Math.cos(a) * rr, 5.5 + r() * 3, r() * 6, 0.12 + r() * 0.2); }
  reeds(A, h.x + 5, h.z + 3, 12, 2.6, 1.6); reeds(A, h.x - 5, h.z - 3, 9, 2.2, 1.4);
  // vista markers
  for (const id of ['first_sight', 'farseer', 'pulpit']) {
    const p = POI[id];
    if (!p) continue;
    cairn(A, p.x + 1.5, p.z, 1.7, PAL.indigo);
    if (id === 'first_sight') firstSightPennant(A, p.x - 1.2, p.z + .8);
    else signpost(A, p.x - 1.2, p.z + 0.8, [0.6, 2.4], 2.4);
  }
  return water;
}

function scatter(A: Area, r: () => number) {
  const b = A.props, w = { ash: 0, salt: 0, red: 0, soil: 0, scree: 0, rock: 0 };
  const T = G.terrain;
  for (let i = 0; i < 1500; i++) {
    const x = (r() - 0.5) * 470, z = (r() - 0.5) * 470;
    if (Math.hypot(x + 8, z - 14) < 50) continue; // town
    const rd = roadDistance(x, z);
    if (rd < 4) continue;
    const y = T.heightAt(x, z);
    const bed = surveyHeightAt(x,z);
    const slope = Math.abs(surveyHeightAt(x + 1,z) - bed) + Math.abs(surveyHeightAt(x,z + 1) - bed);
    if (slope > 0.9) continue;
    biomeWeights(x, z, w);
    const k = r();
    if (w.salt > 0.5) {
      if (k < 0.5) {
        const g = outcrop(7618+i,.1+r()*.2,.4+r()*1.3);
        const rz=(r()-.5)*.7, rx=(r()-.5)*.7;
        b.add(g,M(x,y-.2,z,0,rx,rz),{surf:S.FULGURITE, ground:y, ao:.23});
      }
      else A.rocks.rock(x, z, 0.3 + r() * 0.5, i, { sink: 0.3 });
    } else if (w.ash > 0.5) {
      if (k < 0.3) { // a spray of small ribs
        const yaw = r() * 6.28;
        for (let j = 0; j < 4; j++) { const px = x + Math.sin(yaw) * j * 0.6, pz = z + Math.cos(yaw) * j * 0.6, py = T.heightAt(px, pz); b.add(tubeGeo(curve([[0, -0.2, 0], [0.5, 0.9, 0], [1.1, 1.2 - j * 0.1, 0]], 5), (t) => 0.07 * (1 - t * 0.7), 4, { caps: true }), M(px, py, pz, yaw + Math.PI / 2), { color: BONE_D, color2: BONE, surf: S.BONE, ground: py }); }
      } else if (k < 0.6) b.cyl(x, y - 0.3, z, 0.05, 0.16 + r() * 0.12, 0.8 + r() * 1.6, { seg: 5, color: BONE_D, color2: BONE, surf: S.BONE, ground: y, rz: (r() - 0.5) * 0.8, rx: (r() - 0.5) * 0.8 });
      else A.rocks.rock(x, z, 0.4 + r() * 0.8, i, { sink: 0.35 });
    } else if (w.scree > 0.5 || w.red > 0.5) {
      A.rocks.rock(x, z, 0.4 + r() * (w.scree > 0.5 ? 1.6 : 1.0), i, { sink: 0.3, blocky: 4 });
      if (k < 0.3) for (let j = 0; j < 3; j++) A.rocks.rock(x + (r() - 0.5) * 3, z + (r() - 0.5) * 3, 0.2 + r() * 0.4, i * 7 + j, { sink: 0.3 });
    } else if (k < 0.45) {
      // thorn bush: a knot of dry twigs
      const n = 7 + Math.floor(r() * 5), s = 0.5 + r() * 0.7, col = r() < 0.5 ? 0x6a5a3a : 0x7a6a42;
      for (let j = 0; j < n; j++) { const a = r() * 6.28, e = 0.3 + r() * 0.9; b.beam(x, y - 0.05, z, x + Math.sin(a) * Math.cos(e) * s, y + Math.sin(e) * s, z + Math.cos(a) * Math.cos(e) * s, 0.035 * s, { color: 0x4a3a28, color2: col, surf: S.WOOD, t2: 0.01, sway: 0.25, ground: null }); }
    } else if (k < 0.85) {
      // dune grass
      const n = 5 + Math.floor(r() * 5), s = 0.35 + r() * 0.45;
      for (let j = 0; j < n; j++) { const a = r() * 6.28, l = 0.25 * s; b.beam(x + Math.sin(a) * l * 0.4, y - 0.03, z + Math.cos(a) * l * 0.4, x + Math.sin(a) * l * 2.2, y + s, z + Math.cos(a) * l * 2.2, 0.022, { color: 0x8a7a42, color2: 0xc8b46a, surf: S.LEAF, t2: 0.004, sway: 0.7, ground: null }); }
    } else A.rocks.rock(x, z, 0.25 + r() * 0.6, i, { sink: 0.35 });
  }
}

/**
 * Climbing stages up a cliff: timber decks let into the face, each a whip hop above the last and
 * set to alternate sides so the next one is never straight overhead. Every deck carries a grapple
 * point on its outer lip; the rim's own points finish the climb.
 */
function climbStages(A: Area, id: string) {
  const b = A.props, c = CLIMBS.find((v) => v.id === id)!, f = climbFoot(id);
  const gy = A.h(f.x, f.z);
  const top = massifTopY(f.m, f.m.x + f.dx * f.r * 0.96, f.m.z + f.dz * f.r * 0.96);
  const n = Math.max(2, Math.ceil((top - gy) / 16.5));
  const tx = -f.dz, tz = f.dx; // along the wall
  const ry = Math.atan2(-f.dx, -f.dz); // local +z runs into the rock
  const rope = 0xb89c6a;
  for (let k = 1; k < n; k++) {
    const h = gy + ((top - gy) * k) / n, off = (k % 2 ? 1 : -1) * 2.8;
    const ox = f.x + tx * off, oz = f.z + tz * off;
    const hit = raycastWorld(ox, h + 0.5, oz, -f.dx, 0, -f.dz, 40);
    const t = hit.hit ? hit.t : 9.5;
    const fx = ox - f.dx * t, fz = oz - f.dz * t; // the face at this height
    const cx = fx + f.dx * 1.8, cz = fz + f.dz * 1.8; // deck: 4.2 m deep, its back let into the rock
    b.frame(cx, h, cz, ry, () => {
      for (let i = 0; i < 7; i++) b.box(-1.65 + i * 0.55, -0.12, 0, 0.5, 0.12, 4.2 - (i % 3) * 0.12, { color: i % 2 ? PAL.wood : PAL.woodDark, surf: S.WOOD, ground: null, tint: 0.14 });
      for (const jz of [-1.5, 0.2, 1.7]) b.box(0, -0.32, jz, 3.9, 0.2, 0.24, { color: PAL.woodDark, surf: S.WOOD, ground: null });
      for (const sx of [-1.55, 1.55]) {
        b.beam(sx, -0.3, -1.9, sx, -3.6, 2.2, 0.2, { color: PAL.woodDark, surf: S.WOOD, round: true, ground: null });
        b.beam(sx, -0.3, 0.2, sx, -2.0, 2.2, 0.15, { color: PAL.woodDark, surf: S.WOOD, round: true, ground: null });
        b.beam(sx * 1.13, -0.3, -2.0, sx * 1.13, 1.25, -2.0, 0.1, { color: PAL.wood, surf: S.WOOD, round: true, ground: null });
        b.beam(sx * 1.13, -0.3, 1.9, sx * 1.13, 1.25, 1.9, 0.1, { color: PAL.wood, surf: S.WOOD, round: true, ground: null });
        b.beam(sx * 1.13, 1.05, -2.0, sx * 1.13, 0.95, 1.9, 0.035, { color: rope, surf: S.CLOTH, round: true, ground: null });
      }
      // pennant under the lip, a lantern to climb toward, and the old knotted rope the Banner used
      b.box(0, -2.3, -2.14, 1.2, 2.1, 0.04, { color: c.color, color2: 0x1c1512, surf: S.CLOTH, ground: null, tint: 0.1 });
      lanternBody(b, 1.75, 1.35, -2.0, 1.3);
      const side = k % 2 ? -1 : 1;
      b.beam(side * 1.5, -0.2, -2.12, side * 1.5 + 0.2, -(top - gy) / n + 1.4, -2.3, 0.05, { color: rope, surf: S.CLOTH, round: true, ground: null });
      for (let q = 1; q < 6; q++) b.box(side * 1.5 + 0.2 * (q / 6) - 0.07, -q * 2.2, -2.2, 0.14, 0.14, 0.14, { color: rope, surf: S.CLOTH, ground: null });
    });
    A.solid(cx, h - 0.16, cz, 1.95, 0.16, 2.1, ry);
    G.grapplePoints?.add(fx + f.dx * 3.55, h + 0.35, fz + f.dz * 3.55, 'stage', `${id}_${k}`);
  }
  // at the foot: two marker posts and a pennant line so the way up reads from the road
  for (const s of [-1, 1]) {
    const px = f.x + tx * s * 2.6 - f.dx * 5, pz = f.z + tz * s * 2.6 - f.dz * 5, py = A.h(px, pz);
    b.cyl(px, py - 0.5, pz, 0.09, 0.14, 4.3, { seg: 6, color: PAL.woodDark, color2: PAL.wood, surf: S.WOOD, ground: py });
    b.box(px, py + 2.6, pz, 0.05, 1.2, 0.7, { color: c.color, surf: S.CLOTH, ground: null, ry });
  }
}

export function buildSetPieces(parent: THREE.Object3D): void {
  buildErgHaulway(parent);
  const r = rng(909);
  const grave = new Area('wormgrave', 303, DUST.ash, 'tan');
  wormgrave(grave);
  grave.finish(parent);
  const glass = new Area('glassflats', 304, DUST.salt, 'tan');
  fulgurWood(glass, r);
  glass.finish(parent);
  const red = new Area('redwall', 305, DUST.red, 'tan');
  kestrelHold(red);
  redGate(red);
  climbStages(red, 'pulpit');
  climbStages(red, 'kestrel');
  climbStages(red, 'pool');
  red.finish(parent);
  buildPulpitHoist(parent);
  const wild = new Area('wilds', 306, DUST.sand, 'tan');
  listeners(wild);
  climbStages(wild, 'farseer');
  climbStages(wild, 'roost');
  buildRoostDescent(parent);
  const water = oases(wild, parent, r);
  scatter(wild, r);
  water.reflect(wild.finish(parent));
  void fence;
}
