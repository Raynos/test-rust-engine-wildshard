// Sedgemere Bog: the Stepping Stones, the Sinkhole's rim, and the bog's small stories.
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { mulberry32 } from '../core/math.ts';
import { C, cottage, lanternPost } from '../art/kit.ts';
import type { PropSet } from '../art/kit.ts';
import { COURSES_AT } from '../game/data/population.ts';
import { FLAG_COLS, flowers, hangingLantern, leafBall, GREENS, ragPost, reedBed, reeds, rock, seat, toadstool, walkway } from './dressing-kit.ts';
import type { Ground, V3 } from './dressing-kit.ts';
import { bootPost, eelTraps, forkPost, peatStack, punt, sunkCart, wayShrine } from './dressing-props.ts';
import { postById } from './posts.ts';
import { ropeFence } from './giantKit.ts';
import type { Heights } from './heights.ts';
import { BOG_WATER_Y } from './layout.ts';
import { streamRibbon } from '../render/water.ts';

export const SINKHOLE = { x: 146, z: 186, r: 6.5, keep: 7 } as const;
/** Stone tops stand this far above the bog water. */
export const STONE_TOP = BOG_WATER_Y + 0.35;

/** Every stepping stone [x, z] (dry land between them is left as it is), in course order. */
export function steppingStones(H: Heights): { x: number; z: number; wet: boolean }[] {
  const c = COURSES_AT.stones!;
  const r = mulberry32(8080);
  const pts: [number, number][] = [[c.start[0], c.start[1]], ...c.gates.map((q) => [q.x, q.z] as [number, number])];
  const out: { x: number; z: number; wet: boolean }[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const l = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(l / 3.5);
    const nx = -(bz - az) / l, nz = (bx - ax) / l;
    for (let k = 1; k <= n; k++) {
      const t = k / n, wig = k < n ? (r() - 0.5) * 0.6 : 0;
      const x = ax + (bx - ax) * t + nx * wig, z = az + (bz - az) * t + nz * wig;
      out.push({ x, z, wet: H.h(x, z) < STONE_TOP - 0.15 });
    }
  }
  return out;
}

// Broad fractured slate treads. Their crowns stay level with the course colliders.
function bogTread(ps: PropSet, x: number, z: number, bed: number, rad: number, angle: number, seed: number, moss: number | undefined): void {
  const rand = mulberry32(seed);
  const positions: number[] = [], colors: number[] = [];
  const roots: V3[] = [], ledges: V3[] = [], crowns: V3[] = [];
  const center: V3 = [x + rad * 0.09, STONE_TOP, z];
  const top = new Color(0x97998a).lerp(new Color(0xb9af94), rand());
  const facets = 8;
  for (let k = 0; k < facets; k++) {
    const a = angle + (k + (rand() - 0.5) * 0.52) * 2 * Math.PI / facets;
    const dx = rad * Math.cos(a), dz = rad * Math.sin(a);
    const shoulder = 0.95 + rand() * 0.12, cap = shoulder - 0.04 - rand() * 0.16;
    roots.push([x + dx * 1.18, bed, z + dz * 1.18]);
    ledges.push([x + dx * shoulder, STONE_TOP - 0.10 - rand() * 0.15, z + dz * shoulder]);
    crowns.push([x + dx * cap, STONE_TOP, z + dz * cap]);
  }
  function face(a: V3, b: V3, c: V3, tint: Color) {
    positions.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) colors.push(tint.r, tint.g, tint.b);
  }
  const wet = new Color(0x535f61), rim = new Color(0x85897c), mossTint = new Color(0x829253);
  for (let k = 0; k < facets; k++) {
    const n = (k + 1) % facets;
    face(roots[k], ledges[k], roots[n], wet);
    face(ledges[k], ledges[n], roots[n], wet);
    const edge = rim.clone().multiplyScalar(0.88 + rand() * 0.24);
    face(ledges[k], crowns[k], ledges[n], edge);
    face(crowns[k], crowns[n], ledges[n], edge);
    face(center, crowns[n], crowns[k], top);
    if (moss !== undefined && (k + Math.floor(moss)) % facets < 3) {
      const margin = (v: V3, t: number): V3 => [v[0] + (center[0] - v[0]) * t, STONE_TOP + 0.007, v[2] + (center[2] - v[2]) * t];
      face(margin(crowns[k], 0.04), margin(crowns[k], 0.16 + rand() * 0.32), margin(crowns[n], 0.06), mossTint);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  ps.stone.add(geo, { painted: true, plain: true });
  geo.dispose();
}

export function buildSteppingStones(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const r = mulberry32(8181);
  const stones = steppingStones(H);
  stones.forEach((s, i) => {
    if (!s.wet) return;
    const bed = g(s.x, s.z) - 0.4;
    const h = STONE_TOP - bed;
    const rad = 0.82 + r() * 0.12;
    // Keep the original three orientation draws so the rest of the course keeps its layout.
    const angle = r() * 0.04 + r() * 6 + r() * 0.04;
    bogTread(ps, s.x, s.z, bed, rad, angle, 8200 + i, i % 3 === 0 ? r() * 6 : undefined);
    ps.cyl(s.x, (STONE_TOP + bed) / 2, s.z, rad, h / 2);
    // marker posts with rag flags beside every third stone, and reeds about
    if (i % 3 === 1) {
      const n = stones[Math.min(stones.length - 1, i + 1)], p = stones[Math.max(0, i - 1)];
      const l = Math.hypot(n.x - p.x, n.z - p.z) || 1;
      const side = i % 2 ? 1 : -1;
      const px = s.x - ((n.z - p.z) / l) * side * 1.9, pz = s.z + ((n.x - p.x) / l) * side * 1.9;
      ragPost(ps, px, Math.min(g(px, pz), BOG_WATER_Y), pz, 1.9, FLAG_COLS[i % FLAG_COLS.length], 8300 + i);
    }
    if (i % 2 === 0) {
      const a = r() * Math.PI * 2, d = 2.6 + r() * 1.2;
      const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
      reeds(ps, x, Math.min(g(x, z), BOG_WATER_Y), z, 0.9, 8400 + i);
    }
  });
  // tall reed beds in the shallows a few strides off the stones, clear of the course: stands to see against the sky
  // from the water, by day and by night (their own dice, so nothing else on the bog moves)
  {
    const q = mulberry32(8470);
    const beds: [number, number][] = [];
    for (let i = 2; i < stones.length && beds.length < 7; i += 3) {
      const s = stones[i];
      for (let tries = 0; tries < 10; tries++) {
        const a = q() * Math.PI * 2, d = 5 + q() * 5, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
        const depth = BOG_WATER_Y - g(x, z);
        if (depth < 0.05 || depth > 0.7) continue;
        if (stones.some((o) => Math.hypot(o.x - x, o.z - z) < 4.2)) continue;
        if (beds.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 13)) continue;
        beds.push([x, z]);
        reedBed(ps, x, BOG_WATER_Y, z, 1.5 + q() * 1.1, 8480 + i, g);
        break;
      }
    }
  }
  // the start: a little landing on Sedge's island with a post and lantern
  const [sx0, sz0] = [COURSES_AT.stones!.start[0], COURSES_AT.stones!.start[1]];
  ps.at(sx0 - 1.5, g(sx0 - 1.5, sz0 - 1.6), sz0 - 1.6, 0, 1, () => lanternPost(ps, 2.5, 8501));
  ragPost(ps, sx0 - 1.2, g(sx0 - 1.2, sz0 + 1.8), sz0 + 1.8, 2.4, C.clothGold, 8502);
  // two half-sunk carts out in the pools
  for (const [x, z, ry] of [[164, 126, 0.6], [193, 98, -0.9]] as [number, number, number][]) ps.at(x, BOG_WATER_Y - 0.55, z, ry, 1, () => sunkCart(ps, 8600 + x));
}

export function buildSinkhole(ps: PropSet, H: Heights): void {
  const g: Ground = (x, z) => H.h(x, z);
  const r = mulberry32(9090);
  const S = ps.stone, W = ps.wood;
  const { x: cx, z: cz } = SINKHOLE;
  const avoid: [number, number][] = [[141, 181], [154, 190], [140, 194], [156, 178]];
  // a ring of leaning stones, tipping in toward the hole
  const ring: [number, number, number, number][] = [];
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2 + 0.12;
    const d = 9.3 + r() * 1.2;
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (Math.abs(a - Math.PI * 1.48) < 0.25) continue; // the boardwalk comes in from the north
    if (avoid.some(([ax, az]) => Math.hypot(ax - x, az - z) < 2.6)) continue;
    const y = Math.min(g(x, z), g(x - Math.cos(a), z - Math.sin(a)));
    const h = 2.0 + r() * 1.6;
    const lean = 0.22 + r() * 0.15;
    ps.at(x, y, z, Math.atan2(-Math.cos(a), -Math.sin(a)), 1, () => {
      // local +z points at the hole: lean that way
      S.cyl(0.32, 0.55, h, 6, [0, -0.5, 0, lean, 0, (r() - 0.5) * 0.1, 1, 1, 0.65], { color: 0x5d6058, colorTop: 0x8f8d80, lumpy: 0.08, flat: true, speckle: 0.06, seed: 9100 + i });
      ps.leaf.cyl(0.5, 0.6, 0.25, 6, [0, -0.1, 0], { color: 0x3f6a2e, colorTop: 0x6f9a3e, lumpy: 0.05 });
    });
    ps.cyl(x, y + h / 2 - 0.3, z, 0.55, h / 2);
    ring.push([x, z, i, a]);
  }
  // A rope with red rags runs stone to stone round the lip, so nobody rides into the hole by mistake on the way to
  // Sedge Tor (docs/PLAYTHROUGH-R1.md, problem 21). It is left open where the boardwalk comes in: the drop is still
  // there for whoever walks out to its end and means it.
  const walk = Math.PI * 1.48;
  for (let k = 0; k < ring.length; k++) {
    const [ax, az, ai, aa] = ring[k], [bx, bz, bi, ba0] = ring[(k + 1) % ring.length];
    const ba = ba0 < aa ? ba0 + Math.PI * 2 : ba0, wk = walk < aa ? walk + Math.PI * 2 : walk;
    // (only between stones that stand side by side: where one was left out, a chest, an elite's ground or a path is)
    if ((bi - ai + 13) % 13 !== 1 || (wk > aa && wk < ba)) continue;
    ropeFence(ps, ax, az, bx, bz, g);
    for (const t of [0.3, 0.7]) {
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      W.box(0.2, 0.34, 0.02, [x, g(x, z) + 0.7, z, 0, -Math.atan2(bz - az, bx - ax), 0.12 * (k % 2 ? 1 : -1)], { color: C.cloth });
    }
  }
  // reeds and toadstools round the lip (no colliders inside the keep line)
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + r() * 0.2, d = 6.9 + r() * 2.2;
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (Math.abs(a - Math.PI * 1.48) < 0.15) continue;
    if (i % 3 === 0) toadstool(ps, x, g(x, z), z, 0.8 + r(), r() < 0.5 ? 0x9fe8d0 : null, 9200 + i);
    else reeds(ps, x, Math.min(g(x, z), BOG_WATER_Y + 0.1), z, 0.9, 9300 + i);
  }
  // the broken boardwalk, out to the lip from the end of the causeway
  const deck = BOG_WATER_Y + 0.45;
  const p0: V3 = [149.0, g(149.0, 154.6) + 0.02, 154.6], p1: V3 = [148.4, deck, 157.4], p2: V3 = [145.4, deck, 167.5], p3: V3 = [146.55, deck, 178.1];
  walkway(ps, p0, p1, 0.75, { seed: 9401 });
  walkway(ps, p1, p2, 0.75, { legs: g, seed: 9402, rails: 'wood' });
  walkway(ps, p2, p3, 0.75, { legs: g, seed: 9403, gaps: 0.12 });
  // its end: planks gone, a few hanging off toward the dark (visual only)
  walkway(ps, [146.55, deck, 178.1], [146.75, deck - 0.5, 180.2], 0.7, { ghost: true, gaps: 0.45, seed: 9404 });
  for (let i = 0; i < 3; i++) W.box(0.3, 0.06, 1.4, [146.2 + i * 0.4, deck - 0.8 - i * 0.3, 180.4 + i * 0.15, 0.4, 0.3 * i, 1.1], { color: C.plank });
  // the warning post with its lantern and a skull-and-crossed-reeds board
  {
    const x = 148.5, z = 178.2, y = g(x, z);
    const bark = { color: 0x594838, colorTop: 0x8d7551, flat: true };
    W.sweep([[x,y-0.5,z,0.14],[x+0.07,y+0.9,z,0.13],[x+0.22,y+2.16,z+0.02,0.11],
      [x+0.27,y+2.78,z+0.04,0.10],[x+0.38,y+3.16,z+0.07,0.055]], 6, bark);
    W.limb(x + 0.27, y + 2.77, z + 0.04, x - 0.8, y + 3.0, z + 0.1, 0.085, 0.055, 5, bark);
    hangingLantern(ps, x - 0.75, y + 2.95, z + 0.1, 0.4, true);
    // Face the planked warning toward the boardwalk. Two turns of cord run
    // through the planks and behind the pole, below the lantern bracket.
    ps.at(x + 0.22, y + 2.18, z + 0.02, -2.64, 1, () => {
      const paint = { color: 0x653c2f, plain: true }, timber = { color: 0xb39b73, colorTop: 0xd5bd91, flat: true };
      for (const [offset, level, width] of [[0.02,-0.26,1.31],[-0.02,0,1.42],[0.025,0.26,1.37]]) {
        W.box(width, 0.25, 0.105, [offset, level, 0.13], timber);
      }
      for (const level of [-0.24,0.24]) {
        for (const side of [-1,1]) {
          W.sweep([[side*0.44,level+0.035,0.195,0.026],[side*0.41,level-0.035,0.195,0.026],
            [side*0.39,level-0.035,0.071,0.026],[side*0.09,level-0.06,-0.11,0.026],
            [0,level-0.05,-0.135,0.024]], 4, { color: 0x766345, plain: true });
        }
      }
      for (const side of [-1,1]) W.limb(-side*0.28,-0.28,0.195,side*0.28,-0.08,0.195,0.028,0.024,4,paint);
      W.cyl(0.21,0.22,0.02,8,[0,0.12,0.19,Math.PI/2,0,0,1,1,0.82],paint);
      W.box(0.20,0.12,0.02,[0,-0.042,0.202],paint);
      for (const side of [-1,1]) W.cyl(0.053,0.058,0.012,6,[side*0.087,0.135,0.212,Math.PI/2,0,0],{color:0xd7be90,plain:true});
    });
    ps.cyl(x, y + 1.2, z, 0.14, 1.4);
    ps.spot('lamp:sinkhole', x - 0.75, y + 2.4, z + 0.1);
  }
  // the old mill stones the coffer hides behind
  for (const [x, z, a] of [[138.0, 197.0, 0.4], [136.8, 195.4, 1.1]] as [number, number, number][]) {
    const y = g(x, z);
    S.cyl(1.0, 1.0, 0.32, 12, [x, y + 0.85, z, Math.PI / 2 - 0.25, a, 0], { color: 0xa8a290, colorTop: 0xc8c2ae, lumpy: 0.03 });
    S.cyl(0.22, 0.22, 0.34, 8, [x, y + 0.85, z, Math.PI / 2 - 0.25, a, 0], { color: 0x4a4840 });
    ps.cyl(x, y + 0.8, z, 0.9, 0.85);
  }
  // a dead willow leaning over the rim, hung with moss
  {
    const x = 156.5, z = 194.0, y = g(x, z);
    W.limb(x, y - 0.3, z, x - 3.2, y + 4.6, z - 2.0, 0.42, 0.18, 7, { color: 0x4d4634, colorTop: 0x6e6549, lumpy: 0.05 });
    W.limb(x - 2.4, y + 3.4, z - 1.5, x - 4.2, y + 5.2, z + 0.4, 0.14, 0.06, 5, { color: 0x6e6549 });
    for (let i = 0; i < 5; i++) ps.leaf.cone(0.2, 1.4 + r(), 4, [x - 1.6 - i * 0.55, y + 2.7 + i * 0.4, z - 1.0 - i * 0.25, Math.PI, 0, 0], { color: 0x9aae6a, colorTop: 0x5f7440, sway: [0.8, 0.1] });
    ps.cyl(x, y + 1.0, z, 0.45, 1.2);
  }
}

export function buildBogDressing(ps: PropSet, H: Heights): void {
  // Where the mill stream comes down into the bog it falls seven metres in a few paces: a bare tilted sheet of
  // water with a saw edge. Boulders stand down both sides of the fall, white water curls on each step of it, and
  // a raft of foam lies on the bog at its foot.
  {
    const rib = streamRibbon(H), fr = mulberry32(8811);
    const steep = rib.filter((q, i) => i > 0 && q.t > 0.5 && rib[i - 1].y - q.y > 0.3);
    for (let i = 1; i < rib.length; i++) {
      const a = rib[i - 1], q = rib[i];
      if (q.t < 0.5 || a.y - q.y < 0.3) continue;
      for (const side of [-1, 1]) {
        const w = (side < 0 ? a.wl : a.wr) - 0.1 + fr() * 0.5, x = a.x - a.dz * w * side, z = a.z + a.dx * w * side, sz = 0.55 + fr() * 0.5;
        rock(ps, x, Math.min(H.h(x, z), a.y) - 0.15, z, sz, 8820 + i * 2 + side, false, 0.85);
      }
      const n = 2 + Math.floor(fr() * 2);
      for (let k = 0; k < n; k++) {
        const o = (fr() - 0.5) * Math.min(a.wl, a.wr) * 1.2, rad = 0.2 + fr() * 0.26;
        ps.glowG.cyl(rad, rad * 0.8, 0.03, 5 + Math.floor(fr() * 3), [a.x - a.dz * o, a.y + 0.04, a.z + a.dx * o, 0, fr() * 6, 0], { color: 0xb9d9e6, colorTop: 0xe6f4fa });
      }
    }
    const foot = steep[steep.length - 1];
    if (foot) for (let k = 0; k < 11; k++) {
      const d = 0.4 + fr() * 3.0, al = (fr() - 0.5) * 2.4, rad = 0.22 + fr() * 0.4 * (1 - d / 4);
      const x = foot.x + (foot.dx * Math.cos(al) - foot.dz * Math.sin(al)) * d, z = foot.z + (foot.dz * Math.cos(al) + foot.dx * Math.sin(al)) * d;
      if (H.h(x, z) > BOG_WATER_Y - 0.05) continue;
      ps.glowG.cyl(rad, rad * 0.8, 0.02, 5 + Math.floor(fr() * 3), [x, BOG_WATER_Y + 0.04, z, 0, fr() * 6, 0], { color: 0xb9d9e6, colorTop: 0xe6f4fa });
    }
  }
  const g: Ground = (x, z) => H.h(x, z);
  const put = (x: number, z: number, ry: number, fn: () => void, sink = 0, rad = 0) => ps.at(x, (rad ? seat(g, x, z, rad) : g(x, z)) - sink, z, ry, 1, fn);
  const yaw = (dx: number, dz: number) => Math.atan2(dx, dz);
  const r = mulberry32(9595);
  for (const id of ['causeway', 'tor']) { const p = postById(id); put(p.x, p.z, 0, () => forkPost(ps, id)); }
  // lanterns along the causeway
  for (const [x, z] of [[121, 147], [134, 147.6], [146, 148.2]] as [number, number][]) put(x, z, Math.PI, () => lanternPost(ps, 2.4, 950 + x));
  // the bog-warden's stilt hut
  {
    const hx = 116, hz = 162;
    const gy = g(hx, hz), deckY = Math.max(gy, BOG_WATER_Y) + 1.4;
    ps.at(hx, deckY, hz, 0.35, 1, () => {
      for (let i = 0; i < 9; i++) ps.wood.box(0.5, 0.1, 5.4, [-2.2 + i * 0.55, -0.05, 0.2], { color: i % 2 ? C.plank : C.plankLight });
      ps.ramp(-2.5, 0, 0.2, 2.5, 0, 0.2, 2.7, 0.3);
      for (const sx of [-2.3, 0, 2.3]) for (const sz of [-2.2, 0.2, 2.6]) ps.wood.limb(sx, -2.6, sz, sx, 0, sz, 0.12, 0.11, 5, { color: C.timber });
      cottage(ps, { w: 4.2, d: 3.4, h: 2.2, rise: 1.5, seed: 952, name: 'bogwarden', shutter: 0x5a7a4a, doorColor: 0x4a5a3a, windows: 2 });
      // steps down to the boardwalk in front
      walkway(ps, [0.2, 0, 2.9], [0.2, -1.4, 5.6], 0.6, { rails: 'wood', seed: 953 });
      hangingLantern(ps, 1.9, 2.4, 1.9, 0.4, true);
      ps.spot('seat:bogwarden_porch', -1.6, 0.05, 2.4, 0);
      ps.at(-1.7, 0, 1.9, 0, 1, () => eelTraps(ps));
    });
  }
  put(97, 151, 0.5, () => peatStack(ps, 954), 0.05, 1.3);
  put(219.5, 123, -0.8, () => eelTraps(ps), 0.05);
  put(213, 131.5, 0.9, () => punt(ps, 'ferry_punt'), 0.1, 1.6);
  put(160, 147, 0.2, () => bootPost(ps));
  put(97, 160, yaw(1, -0.3), () => wayShrine(ps, 955, 0x6a7a4a), 0.05, 0.7);
  // herons fishing in the shallows
  for (const [x, z, a] of [[126, 172, 0.5], [178, 157, 2.4], [203, 113, -1.2]] as [number, number, number][]) {
    ps.at(x, BOG_WATER_Y - 0.25, z, a, 1, () => {
      const W = ps.wood;
      for (const s of [-1, 1]) W.limb(s * 0.08, 0, 0, s * 0.06, 0.75, 0, 0.02, 0.02, 3, { color: 0xd8b860 });
      W.ico(0.28, 1, [0, 0.95, 0, 0, 0, 0, 0.75, 0.8, 1.3], { color: 0x8a96a8, colorTop: 0xc8d0dc });
      W.limb(0, 1.1, 0.25, 0, 1.6, 0.35, 0.07, 0.05, 4, { color: 0xe8ecf0 });
      W.ico(0.11, 0, [0, 1.65, 0.38], { color: 0xf2f4f6 });
      W.cone(0.04, 0.35, 4, [0, 1.63, 0.45, Math.PI / 2, 0, 0], { color: 0xe0a83a });
      W.cone(0.15, 0.5, 4, [0, 0.95, -0.25, -Math.PI / 2 - 0.4, 0, 0], { color: 0x4a5668 });
    });
  }
  // a dead stump glowing with fungus, and toadstools on a hummock
  put(170, 170, 0, () => {
    ps.wood.cyl(0.55, 0.75, 1.6, 8, [0, -0.2, 0], { color: 0x4d4634, colorTop: 0x6e6549, lumpy: 0.06, flat: true });
    for (let i = 0; i < 5; i++) ps.glowG.cyl(0.25, 0.2, 0.06, 6, [Math.cos(i * 1.3) * 0.62, 0.3 + i * 0.22, Math.sin(i * 1.3) * 0.62], { color: 0x9fe8d0 });
    ps.cyl(0, 0.6, 0, 0.6, 0.8);
  }, 0.05);
  for (let i = 0; i < 4; i++) toadstool(ps, 171.5 + r() * 1.5, g(171.5, 171.5), 171.5 + r(), 0.8 + r() * 0.6, i % 2 ? 0x9fe8d0 : null, 960 + i);
  // duckboards over the south pools toward the tor
  walkway(ps, [118, BOG_WATER_Y + 0.35, 176], [126, BOG_WATER_Y + 0.35, 184], 0.55, { legs: g, seed: 961, gaps: 0.06 });
  walkway(ps, [126, BOG_WATER_Y + 0.35, 184], [131, BOG_WATER_Y + 0.35, 196], 0.55, { legs: g, seed: 962, gaps: 0.06 });
  // tussocks with cotton grass
  for (const [x, z] of [[188, 160], [206, 150], [124, 206], [168, 214], [102, 176]] as [number, number][]) {
    leafBall(ps, x, Math.max(g(x, z), BOG_WATER_Y) - 0.1, z, 0.9, GREENS[4], Math.round(x * z), 0.5, 0.1);
    for (let i = 0; i < 4; i++) ps.leaf.ico(0.08, 0, [x + (r() - 0.5) * 1.2, Math.max(g(x, z), BOG_WATER_Y) + 0.5 + r() * 0.2, z + (r() - 0.5) * 1.2], { color: 0xfafafa, sway: [0.5, 0.5] });
    flowers(ps, x + 1, Math.max(g(x, z), BOG_WATER_Y), z + 0.6, Math.round(x + z), 3);
  }
  // a fallen rock with a heron's feather and a bog-oak log seat by the punt
  put(209, 135, 0.4, () => { rock(ps, 0, 0.1, 0, 0.9, 970); ps.spot('seat:bog_rock', 0, 0.75, 0); });
}
