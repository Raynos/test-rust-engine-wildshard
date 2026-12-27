import { stock } from '../../stock.ts';
import { travel } from '../../travel.ts';
import * as THREE from 'three';
import { STORIES } from './stories.ts';
import { Rng, fbm, smooth, vnoise } from '../core/util.ts';
import { T } from '../gfx/textures.ts';
import type { Geo } from '../gfx/geo.ts';
import type { Chunks } from './chunks.ts';
import { piece } from './pieces.ts';
import { BAND_GATES, BLAST_WALL, FLATS, HALF, LAKE, PADS, ROCK, bandAt, clearsRoad, inTown, rectMask, ridgeAt } from './layout.ts';
import type { Terrain } from './terrain.ts';
import { wildflower } from './wildflowers.ts';
import { bush, emberTree, poplar, slatePine } from './trees.ts';

const TAU = Math.PI * 2;

// ---- individual plants (built at origin of the current Geo transform) -----------------------

// trees and shrubs live in trees.ts; re-exported here, where their callers look for them
export { bush, emberTree, poplar, slatePine };

/** Boulder cluster. Returns approximate radius. */
export function boulders(g: Geo, r: Rng, s = 1, color: number = 0x8a9099, solid = true) {
  g.mat(color, T.ROCK).uvScale(0.3).sway(0);
  const n = r.int(1, 3);
  let maxR = 0;
  for (let i = 0; i < n; i++) {
    const a = r.range(0, TAU), d = i === 0 ? 0 : r.range(0.7, 1.4) * s;
    const br = (i === 0 ? r.range(0.8, 1.5) : r.range(0.35, 0.8)) * s;
    maxR = Math.max(maxR, d + br);
    const at: [number, number, number] = [Math.cos(a) * d, br * 0.3, Math.sin(a) * d], rot: [number, number, number] = [r.range(-0.4, 0.4), r.range(0, 6), r.range(-0.4, 0.4)];
    const sc: [number, number, number] = [1.2, 0.72 + r.range(0, 0.3), 0.9], seed = r.int(0, 7);
    // the lead rock of a group is the authored boulder (fractured faces, a baked shade in its clefts); its collider is the ball the lump had
    if (i === 0 && br >= 0.9 && piece(g, 'boulder', { at: [at[0], -0.22 * br, at[2]], rot: [rot[0] * 0.3, rot[1], rot[2] * 0.3], scale: [br * 0.95, br * sc[1] * 1.2, br * 0.95], colors: { rock: color }, uvScale: 1 })) {
      if (solid && br > 0.7) g.colBall(br * 0.9, { at, rot, scale: sc });
      continue;
    }
    g.ico(br, 1, { at, rot, scale: sc, lump: 0.3, seed, grad: 0.6, jit: 0.1, flat: true, col: solid && br > 0.7 ? true : 'none' });
  }
  return maxR;
}

/** Mixes two 0xRRGGBB colours. */
export function mixHex(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

// A bed breaks along two sets of joints. Its crown is a sloping weathered
// surface and its lower face runs below grade. Neighbouring blocks share a dip.
const jointBlocks: THREE.BufferGeometry[] = [];
/**
 * `weathered`: for a block metres across, seen from far. Its faces keep their planes but turn into one another:
 * a block that size with knife edges is a pebble enlarged, and from across a valley it reads as a mesh.
 */
export function jointBlock(variant: number, weathered = false) {
  const slot = variant + (weathered ? 64 : 0);
  if (jointBlocks[slot]) return jointBlocks[slot];
  const rng = new Rng(8913 + 31 * variant);
  const w = rng.range(.61,.90), nose = rng.range(.21,.48), dip = rng.range(-.25,.22);
  const ends = [[-1,-w+.22],[-.81,-w],[.40,-w-.06],[.86,-w+.10],[1,-.18],
    [.91,.40],[.57,w],[-.36,w+.07],[-.89,w-.12],[-1,.17]];
  const outline = ends.map(([x,z])=>[x+rng.range(-.075,.075),z+rng.range(-.085,.085)]);
  const positions: number[] = [], indices: number[] = [], count = outline.length;
  // (a weathered top is one bedding surface, dipping: left ragged, a top metres across is a fan of tilted triangles)
  const crown = outline.map(([x,z])=>.79 + .21*x + dip*z + rng.range(-.10,.10) * (weathered ? .25 : 1));
  for (const [level,width] of [[0,1.07],[.44,1.0],[.72,.97],[1,.82]]) {
    outline.forEach(([x,z],i)=>{
      const fractured = Math.max(0,x*.63+z-.25);
      const joint = level > .5 ? fractured * nose : 0;
      positions.push(x*width - joint + level*.12,level*crown[i],z*width-joint*.46);
    });
  }
  for(let row=0;row<3;row++)for(let i=0;i<count;i++){
    const a=row*count+i,b=row*count+(i+1)%count;
    indices.push(a,a+count,b,b,a+count,b+count);
  }
  const sides = indices.length;
  if (weathered) {
    // the top is laid in from its rim: a ring half way in on the same bedding plane, a touch proud, then the middle
    const first = positions.length / 3;
    let mx = 0, my = 0, mz = 0;
    for (let i = 0; i < count; i++) { const o = (3 * count + i) * 3; mx += positions[o] / count; my += positions[o + 1] / count; mz += positions[o + 2] / count; }
    for (let i = 0; i < count; i++) { const o = (3 * count + i) * 3; positions.push(mx + (positions[o] - mx) * .55, my + (positions[o + 1] - my) * .55 + .035, mz + (positions[o + 2] - mz) * .55); }
    positions.push(mx, my + .045, mz);
    for (let i = 0; i < count; i++) {
      const a = 3 * count + i, b = 3 * count + (i + 1) % count, c = first + i, d = first + (i + 1) % count;
      indices.push(a, c, b, b, c, d, first + count, d, c);
    }
  } else {
    const top=positions.length/3;
    positions.push(.17,.93,-.05);
    for(let i=0;i<count;i++) indices.push(top,3*count+(i+1)%count,3*count+i);
  }
  // The room leaves the bottom open. Tilted on a slope the lower side stands clear of the ground, and people got in under it.
  // It has points of its own, so that the sides keep their normals.
  const foot = positions.length / 3;
  let fx = 0, fz = 0;
  for (let i = 0; i < count; i++) { fx += positions[i * 3] / count; fz += positions[i * 3 + 2] / count; positions.push(positions[i * 3], 0, positions[i * 3 + 2]); }
  positions.push(fx, 0, fz);
  for (let i = 0; i < count; i++) indices.push(foot + count, foot + i, foot + (i + 1) % count);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setIndex(indices);
  if (weathered) geo.computeVertexNormals();
  const flat=geo.toNonIndexed();
  const round = weathered ? Float32Array.from(flat.getAttribute('normal').array) : null;
  flat.computeVertexNormals(); geo.dispose();
  if (round) {
    const n = flat.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < n.count; i++) {
      const k = i >= sides ? .1 : .4;                                      // the top turns over all but smoothly
      const x = n.getX(i) * k + round[i*3] * (1 - k), y = n.getY(i) * k + round[i*3+1] * (1 - k), z = n.getZ(i) * k + round[i*3+2] * (1 - k), l = Math.hypot(x, y, z) || 1;
      n.setXYZ(i, x / l, y / l, z / l);
    }
  }
  // The room's picture of the shade on its ground was painted without the bottoms. With them, those deep in the hill darken the land
  // above, and the cliff at the zone's line from top to foot (world/chunks.ts).
  flat.userData.bottom = 3 * count;
  return jointBlocks[slot]=flat;
}

export function crag(g: Geo, r: Rng, s = 1, color: number = 0x999689) {
  g.mat(color,T.ROCK).uvScale(.22).sway(0);
  const dip=r.range(-.15,.13), yaw=r.range(-.20,.20);
  if (s > 3.5) {
    // A crag this size is not one rock with chipped corners: that is a small stone enlarged. It is a bed
    // broken along its joints into blocks a few metres long, with part of a second course set back on top.
    const L = s * r.range(2.0, 2.6), tall = s * r.range(.85, 1.15), deep = s * r.range(.8, 1.05);
    // (each block's foot sits in the recess under the block above, where little sky reaches: it is darker than
    // its top. Under a flat night sky that is all that tells a ledge from the hollow beside it)
    const put = (u: number, y: number, w: number, h: number, d: number, back: number) =>
      g.add(jointBlock(r.int(0,15),true),{at:[u,y-s*.13,-back],rot:[dip+r.range(-.05,.05),yaw+r.range(-.16,.16),r.range(-.05,.05)],
        color:mixHex(color,r.next()<.5?0x82796d:0xabab99,r.range(.1,.32)),grad:.5,col:'none'},new THREE.Vector3(w,h,d));
    for (let u = -L / 2; u < L / 2 - 1.2;) {
      const w = Math.min(L / 2 - u, r.range(2.6, 5.2));
      if (r.next() > .1) {
        const h = tall * r.range(.7, 1.05), d = deep * r.range(.72, 1);
        put(u + w / 2, 0, w * 1.12, h, d, (deep - d) * .5);
        if (r.next() < .4) put(u + w / 2 + r.range(-.5, .5), h * .82, w * r.range(.7, .95), tall * r.range(.3, .5), d * .7, deep * .22);
      }
      u += w;
    }
    return;
  }
  const n=r.int(2,4);
  for(let i=0;i<n;i++){
    // The long block lies on strike. Its apron is a fan of shorter pieces
    // down the face. Their feet overlap beneath the bedding plane.
    const main=i===0, offset=main?0:(i%2?1:-1)*r.range(.65,1.32);
    const length=s*(main?r.range(1.07,1.38):r.range(.42,.82));
    const height=s*(main?r.range(1.05,1.48):r.range(.49,.82));
    const depth=s*(main?r.range(.81,1.10):r.range(.56,.89));
    const tone=mixHex(color,i%2?0x82796d:0xabab99,r.range(.13,.32));
    // (from a couple of metres up a rock's top is a bedding surface too, not a point)
    g.add(jointBlock(r.int(0,15),s>1.6),{at:[offset*s,-s*.13,main?0:s*r.range(.10,.75)],
      rot:[dip+r.range(-.1,.1),yaw+r.range(-.36,.36),r.range(-.11,.11)],
      color:tone,grad:.78,col:'none'},new THREE.Vector3(length,height,depth));
  }
}

/** Blue field scabious grows on wiry stems among the white meadow flowers. */
export function sparkbloom(g: Geo, r: Rng, terrain?: Terrain) {
  const n = r.int(2, 5);
  for (let i = 0; i < n; i++) {
    const x = r.range(-.6,.6), z = r.range(-.6,.6), h = r.range(.35,.65);
    wildflower(g, 'scabious', x, z, h, x*13+z*7, r.pick([0xa998bd,0xbbaccc,0xa99ac2]), terrain);
  }
}
export function daisies(g: Geo, r: Rng, color = 0xfff4e0, terrain?: Terrain) {
  const n = r.int(4, 8);
  for (let i = 0; i < n; i++) {
    const x = r.range(-.9,.9), z = r.range(-.9,.9), h = r.range(.25,.5);
    const yaw = r.range(0,TAU) + r.range(-.3,.3);
    wildflower(g, 'daisy', x, z, h, yaw, color, terrain);
  }
}
export function reeds(g: Geo, r: Rng, terrain?: Terrain) {
  const n = r.int(5, 9);
  for (let i = 0; i < n; i++) {
    const x = r.range(-.7,.7), z = r.range(-.7,.7), h = r.range(1,1.9);
    const yaw = r.range(0,TAU) + r.range(-.12,.12);
    wildflower(g, 'cattail', x, z, h, yaw, 0, terrain, r.chance(.6));
  }
}

// ---- scatter --------------------------------------------------------------------------------

/** Keep-out for anything decorative: buildings, courses, roads and gates own that ground. */
/** Circles [x, z, r] that trees and bushes stay out of: filled by set dressing before flora is scattered. */
export const FLORA_KEEPOUT: Array<[number, number, number]> = [];
function keptOut(x: number, z: number, margin: number) {
  for (const k of FLORA_KEEPOUT) { const dx = x - k[0], dz = z - k[1], r = k[2] + margin; if (dx * dx + dz * dz < r * r) return true; }
  return false;
}
const reservedLots = [...Object.values(PADS), ...FLATS];
export function freeGround(x: number, z: number, margin = 2): boolean {
  if (Math.abs(x) > HALF - 3 || Math.abs(z) > HALF - 3) return false;
  if (inTown(x, z, margin + 2)) return false;
  if (x > BLAST_WALL.x0 - margin - 2 && x < BLAST_WALL.x1 + margin + 2) return false;
  if (!clearsRoad(x, z, margin + 0.8)) return false;
  for (const p of reservedLots) {
    if (x > p.x0 - margin && x < p.x1 + margin && z > p.z0 - margin && z < p.z1 + margin) return false;
  }
  for (const gt of BAND_GATES) if (Math.hypot(x - gt.x, z - gt.z) < gt.half + 6 + margin) return false;
  return true;
}

export function scatterFlora(chunks: Chunks, terrain: Terrain) {
  const rng = new Rng(4242);
  const cell = 6.5;
  let row = 0;
  for (let z = -HALF + 4; z < HALF - 4; z += cell) for (let x = -HALF + 4; x < HALF - 4; x += cell) {
    // every plant is complete once placed, so pack as we go rather than hold the whole scatter loose
    if (x === -HALF + 4 && ++row % 8 === 0) chunks.flush();
    const px = x + rng.range(0, cell), pz = z + rng.range(0, cell);
    const roll = rng.next(), kind = rng.next(), yaw = rng.range(0, TAU), sc = rng.range(0.85, 1.25);
    const treeSeed = rng.int(1, 1e9);
    if (!freeGround(px, pz, 1.5) || keptOut(px, pz, 0.6)) continue;
    const h = terrain.h(px, pz), slope = terrain.slope(px, pz);
    const ld = Math.hypot(px - LAKE.x, pz - LAKE.z);
    const band = bandAt(px, pz);
    const edge = HALF - Math.max(Math.abs(px), Math.abs(pz));
    const onRidge = ridgeAt(px, pz) > 0.5;
    const r = new Rng(treeSeed);
    // water's edge
    if (h < LAKE.level + 0.25) {
      if (h > LAKE.level - 0.5 && roll < 0.5 && ld < LAKE.r + 16) { const g = chunks.leaf(px, pz); g.at(px, Math.max(h, LAKE.level - 0.3), pz, yaw, () => reeds(g, r, terrain)); }
      continue;
    }
    // rocks love slopes, ridges and the rim
    if (slope > 0.2 || onRidge || edge < 30) {
      if (roll < (edge < 30 ? 0.62 : onRidge ? 0.55 : 0.3)) {
        // (crags on the rim are outcrops of the wall they stand on: its own pale stone, not a darker one laid against it)
        const col = band?.id === 3 ? 0xb66a3c : band?.id === 4 ? 0x45444a : band?.id === 6 ? 0x7c90a2 : edge < 30 ? (roll < 0.2 ? 0xc6c2b4 : 0xb6b2a5) : roll < 0.2 ? 0x8a9099 : 0x7d858f;
        const large = edge < 30 || onRidge;
        const big = edge < 30 ? rng.range(4.5, 8.5) : onRidge ? rng.range(2.6, 4.6) : rng.range(0.8, 1.8);
        // A crag's outer blocks can start 1.52 scales from its centre.
        // Reserve their offset plus the rotated block, including its chipped edges.
        const footprint = (large ? 3.2 : 2.7) * big;
        if (!freeGround(px, pz, footprint) || keptOut(px, pz, footprint)) continue;
        // (a bed lies level: on ground steeper than 45 degrees one end is buried and the other stands out of the
        // face as a blade. That holds in the east half, where the mountains are themselves cut into ledges
        // (ledges.ts). The west's cliffs are one surface, and these blocks are the only middle scale they have:
        // without them a face is its painted joints, all one size)
        if (large && slope > 0.3 && px > 34) continue;
        const g = chunks.solid(px, pz);
        if (large) {
          const bedded = onRidge && px < 132 && Math.abs(pz) < 95;
          const strike = Math.abs(px - 120) < 10 ? Math.PI / 2 : 0;
          const angle = bedded ? strike + 0.22 * Math.sin(px * 0.13 + pz * 0.08) : yaw;
          g.at(px, h - big * (bedded ? 0.34 : 0.35), pz, angle, () => stock(g, r, big > 3.5 ? 0 : 1, 6, big, (q, s) => crag(g, q, s, bedded ? 0xa29d8e : col), big > 3.5 ? 5.5 : 2.8));
        } else {
          g.at(px, h - 0.2 * big, pz, yaw, () => stock(g, r, 2, 8, big, (q, s) => boulders(g, q, s, col, slope < 0.5)));
        }
      } else if (roll > 0.86 && slope < 0.35 && !band && Math.hypot(px - ROCK.x, pz - ROCK.z) < ROCK.r) {
        const g = chunks.leaf(px, pz);
        g.at(px, h - 0.1, pz, yaw, () => { const t = stock(g, r, 3, 5, sc * .8, (q, s) => slatePine(g, q, s)); g.colCyl(t.r, 3, { at: [0, 1.5, 0] }); });
      }
      continue;
    }
    const grove = fbm(px * 0.017, pz * 0.017, 3, 808);
    const groveT = smooth(0.5, 0.66, grove);
    let pTree: number, pBush: number, pRock: number, pFlower: number;
    if (!band) { pTree = 0.035 + groveT * 0.42; pBush = 0.07; pRock = 0.025; pFlower = 0.16; }
    else if (band.id === 1) { pTree = 0.02 + groveT * 0.22; pBush = 0.08; pRock = 0.05; pFlower = 0.1; }
    else if (band.id === 2) { pTree = 0.012; pBush = 0.04; pRock = 0.04; pFlower = 0.02; }
    else if (band.id === 3) { pTree = 0.03 * groveT; pBush = 0.06; pRock = 0.12; pFlower = 0.03; }
    else if (band.id === 4) { pTree = 0; pBush = 0; pRock = 0.14; pFlower = 0; }
    else if (band.id === 5) { pTree = 0.008; pBush = 0.03; pRock = 0.08; pFlower = 0.01; }
    else { pTree = 0; pBush = 0.01; pRock = 0.1; pFlower = 0.05; }
    if (roll < pTree) {
      const g = chunks.leaf(px, pz);
      const coolGrove = vnoise(px * 0.01, pz * 0.01, 99) > (band?.id === 1 ? 0.43 : 0.58);
      g.at(px, h - 0.12, pz, yaw, () => {
        let t;
        if (coolGrove && kind < 0.8) t = stock(g, r, 3, 5, sc, (q, s) => slatePine(g, q, s));
        else if (kind < 0.62) t = stock(g, r, 4, 6, sc, (q, s) => emberTree(g, q, s));
        else if (kind < 0.84) t = stock(g, r, 5, 5, sc, (q, s) => poplar(g, q, s));
        else t = stock(g, r, 6, 4, sc * .9, (q, s) => emberTree(g, q, s, [0x746141, 0xa29359, 0xbdae77]));
        g.colCyl(t.r, 4, { at: [0, 2, 0] });
      });
      // the crown's leaves lie under it, drifting downwind
      if (!(coolGrove && kind < 0.8)) STORIES.stamp(px + 0.8, pz + 0.5, 3.2 * sc, { litter: 0.85 }, treeSeed & 1023, 0.5);
    } else if (roll < pTree + pBush) {
      const g = chunks.leaf(px, pz);
      g.at(px, h - 0.05, pz, yaw, () => stock(g, r, 7, 6, sc, (q, s) => bush(g, q, s)));
      STORIES.stamp(px, pz, 1.7 * sc, { litter: 0.55 }, treeSeed & 1023, 0.5);
    } else if (roll < pTree + pBush + pRock) {
      const footprint = 2.7 * sc * 0.9;
      if (!freeGround(px, pz, footprint) || keptOut(px, pz, footprint)) continue;
      const g = chunks.solid(px, pz);
      const col = band?.id === 3 ? 0xb66a3c : band?.id === 4 ? 0x45444a : band?.id === 6 ? 0x7c90a2 : 0x8a9099;
      g.at(px, h - 0.15, pz, yaw, () => stock(g, r, 2, 8, sc * .9, (q, s) => boulders(g, q, s, col)));
    } else if (roll < pTree + pBush + pRock + pFlower) {
      const g = chunks.leaf(px, pz);
      g.at(px, h - 0.02, pz, yaw, () => (kind < 0.45 ? stock(g, r, 8, 5, 1, (q) => sparkbloom(g, q, travel.on ? undefined : terrain)) : stock(g, r, kind < .75 ? 9 : 10, 5, 1, (q) => daisies(g, q, kind < 0.75 ? 0xf3ead4 : 0xeac56c, travel.on ? undefined : terrain))));
    }
  }
  void rectMask;
  STORIES.flush();
  terrain.colorMap.needsUpdate = true;
}
