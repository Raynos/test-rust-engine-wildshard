// Something to walk toward on every road: where a road runs more than a
// bowshot with nothing beside it, a waymark stands on its verge, a stone
// painted in its country's colour with that country's own things about it
// (stooks and hives on the meadow, a cairn and prayer rags on the ridge, peat
// and a rag pole in the bog). BORROW-R1 borrow 4: "a dressed group every
// 40-60 m". Built last, so it can see what the rest of the dressing has
// already stood by the road and leave those stretches alone.
import { mulberry32 } from '../core/math.ts';
import { C, menhir } from '../art/kit.ts';
import type { PropSet } from '../art/kit.ts';
import type { ZoneId } from '../data/roster.ts';
import { CHESTS, COLLECTIBLE_SPOTS, ELITE_SPOTS, FIELD_NPCS } from '../game/data/population.ts';
import { waterAt } from '../render/water.ts';
import { SINKHOLE } from './dressing-bog.ts';
import { DRESSING_CLEARINGS } from './dressing-clearings.ts';
import { BARROW_TRENCH } from './dressing-downs.ts';
import { cairn, flowers, leafBall, ragPost, reeds, rock, toadstool } from './dressing-kit.ts';
import { beehives, blockStack, bootPost, owlPost, peatStack } from './dressing-props.ts';
import { OAK_HOLE } from './dressing-thicket.ts';
import { FIRE_XZ } from './fires.ts';
import type { Heights } from './heights.ts';
import { ROADS, roadDist, zoneAt } from './layout.ts';
import { COUNTRY_PAINT, POSTS } from './posts.ts';

/** A waymark stands where a road has run this far with nothing beside it. */
export const WAY_EVERY = 38;
/** The longest a road may run bare (the audit's bar; the borrow asks for a group every 40 to 60 m). */
export const WAY_MOST = 60;
const GIANT = { x: 170, z: -165, r: 79 };

export interface Waymark { x: number; z: number; rx: number; rz: number; tx: number; tz: number; nx: number; nz: number; zone: ZoneId; n: number; road: number }

/** Is there already something to look at by the road here: a fire, a fingerpost, the yard, or a set piece of the dressing? */
export function roadDressed(x: number, z: number, cols: readonly { x?: number; z?: number; ax?: number; az?: number; bx?: number; bz?: number }[]): boolean {
  if (Math.hypot(x, z) < 44) return true;
  for (const k in FIRE_XZ) { const f = (FIRE_XZ as Record<string, [number, number] | undefined>)[k]; if (f && Math.hypot(f[0] - x, f[1] - z) < 10) return true; }
  for (const p of POSTS) if (Math.hypot(p.x - x, p.z - z) < 10) return true;
  let n = 0;
  for (const c of cols) {
    const cx = c.x ?? ((c.ax ?? 0) + (c.bx ?? 0)) / 2, cz = c.z ?? ((c.az ?? 0) + (c.bz ?? 0)) / 2;
    if (Math.abs(cx - x) < 10 && Math.abs(cz - z) < 10 && Math.hypot(cx - x, cz - z) < 10 && ++n >= 4) return true;
  }
  return false;
}

/** Why a waymark's stone may not stand at (x,z), a step off the road at (rx,rz); null if it may. */
export function vergeTaken(H: Heights, x: number, z: number, rx: number, rz: number, cols: PropSet['colliders']): string | null {
  if (roadDist(x, z) < 1.4) return 'road';
  // (a road in a cutting has banks for verges: each thing in a group sits on its own ground, so a bank a hero
  // can walk is ground enough)
  if (Math.abs(H.h(x, z) - H.h(rx, rz)) > 2.6 || H.slope(x, z) > 0.8) return 'bank';
  if (waterAt(H, x, z) > -1e8) return 'water';
  if (Math.hypot(x - GIANT.x, z - GIANT.z) < GIANT.r) return 'giant';
  if (Math.hypot(x - SINKHOLE.x, z - SINKHOLE.z) < SINKHOLE.keep + 4 || Math.hypot(x - OAK_HOLE.x, z - OAK_HOLE.z) < OAK_HOLE.keep + 4) return 'hole';
  const T = BARROW_TRENCH, s = (x - T.x) * T.dx + (z - T.z) * T.dz, t = (x - T.x) * T.dz - (z - T.z) * T.dx;
  if (s > -4 && s < T.len + 4 && Math.abs(t) < T.w / 2 + 4) return 'trench';
  for (const [cx, cz, r] of DRESSING_CLEARINGS) if (Math.hypot(x - cx, z - cz) < r + 2.5) return 'set piece';
  for (const k in FIRE_XZ) { const f = (FIRE_XZ as Record<string, [number, number] | undefined>)[k]; if (f && Math.hypot(f[0] - x, f[1] - z) < 6) return 'fire'; }
  for (const c of CHESTS) if (Math.hypot(c.x - x, c.z - z) < 5) return 'chest';
  for (const k in FIELD_NPCS) { const p = (FIELD_NPCS as Record<string, [number, number] | undefined>)[k]; if (p && Math.hypot(p[0] - x, p[1] - z) < 5) return 'folk'; }
  for (const e of ELITE_SPOTS) if (Math.hypot(e.x - x, e.z - z) < 6) return 'elite';
  for (const c of COLLECTIBLE_SPOTS) if (Math.hypot(c.x - x, c.z - z) < 4) return 'collectible';
  for (const c of cols) {
    const cx = c.type === 'ramp' ? (c.ax + c.bx) / 2 : c.x, cz = c.type === 'ramp' ? (c.az + c.bz) / 2 : c.z;
    if (Math.hypot(cx - x, cz - z) < 4.2) return 'prop';
  }
  return null;
}

/** Where the waymarks stand: walked out along every road, from what already stands beside it. */
export function waymarkStations(H: Heights, cols: PropSet['colliders']): Waymark[] {
  const out: Waymark[] = [];
  ROADS.forEach((R, road) => {
    // (a bench cut in a wall has no verge: the quarry ramp and the Tor path are roped along their length instead)
    if (R.ys) return;
    // `since`: how far the road has run bare. A waymark goes in at WAY_EVERY if a verge is free there; if none is
    // (a bank, a pool, a camp), the last free verge passed is taken before the bare run reaches WAY_MOST.
    let since = 0, cand: { m: Waymark; at: number } | null = null;
    for (let q = 0; q < R.pts.length - 1; q++) {
      const a = R.pts[q], b = R.pts[q + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
      for (let d = 0; d < len; d += 2) {
        const rx = a[0] + tx * d, rz = a[1] + tz * d;
        if (roadDressed(rx, rz, cols) || out.some((w) => Math.hypot(w.rx - rx, w.rz - rz) < 20)) { since = 0; cand = null; continue; }
        since += 2;
        let m: Waymark | null = null;
        // on the verge, first the side the last one did not take
        for (const side of out.length % 2 ? [1, -1] : [-1, 1]) {
          const nx = -tz * side, nz = tx * side, off = R.w + 1.9; // (a road's `w` is half its width)
          const x = rx + nx * off, z = rz + nz * off;
          if (vergeTaken(H, x, z, rx, rz, cols)) continue;
          m = { x, z, rx, rz, tx, tz, nx, nz, zone: zoneAt(x, z), n: 0, road };
          break;
        }
        if (m && since >= 14) cand = { m, at: since };
        const take = since >= WAY_EVERY && m ? { m, at: since } : since >= WAY_MOST - 6 ? cand : null;
        if (!take) continue;
        take.m.n = out.length;
        out.push(take.m);
        since -= take.at; cand = null;
      }
    }
  });
  return out;
}

/** The stone itself: knee high, capped in the paint its country has on the map. */
function wayStone(ps: PropSet, paint: number, seed: number): void {
  ps.stone.cyl(0.19, 0.27, 0.78, 6, [0, 0.28, 0, 0, seed, 0], { color: C.stoneDark, colorTop: C.stoneLight, lumpy: 0.03, flat: true, seed });
  ps.stone.cyl(0.215, 0.215, 0.13, 6, [0, 0.6, 0, 0, seed, 0], { color: paint, colorTop: paint, flat: true });
  ps.stone.cyl(0.1, 0.2, 0.1, 6, [0, 0.72, 0, 0, seed, 0], { color: C.stone, colorTop: C.stoneLight, flat: true });
  ps.cyl(0, 0.4, 0, 0.26, 0.45);
}

export function buildWaymarks(ps: PropSet, H: Heights): void {
  const g = (x: number, z: number) => H.h(x, z);
  for (const w of waymarkStations(H, ps.colliders)) {
    const seed = 4100 + w.n * 7, r = mulberry32(seed), v = w.n % 2;
    // local frame: `along` the road, `out` away from it; things face the road
    const face = Math.atan2(-w.nx, -w.nz);
    const at = (along: number, outw: number, ry: number, s: number, fn: () => void, sink = 0) => {
      const x = w.x + w.tx * along + w.nx * outw, z = w.z + w.tz * along + w.nz * outw;
      ps.at(x, g(x, z) - sink, z, face + ry, s, fn);
    };
    const wx = (along: number, outw: number): [number, number, number] => {
      const x = w.x + w.tx * along + w.nx * outw, z = w.z + w.tz * along + w.nz * outw;
      return [x, g(x, z), z];
    };
    const zone = w.zone === 'hollow' ? 'meadow' : w.zone;
    at(0, 0, 0, 1, () => wayStone(ps, COUNTRY_PAINT[zone] ?? COUNTRY_PAINT.meadow, seed));
    if (zone === 'meadow') {
      if (v) {
        // a sheaf stood to dry and a stub of old fence
        at(1.15, 0.9, r() * 6, 1, () => {
          ps.wood.cone(0.42, 1.25, 7, [0, 0.5, 0], { color: 0xb8913e, colorTop: 0xe6c768, lumpy: 0.04, seed });
          ps.wood.cyl(0.2, 0.22, 0.08, 7, [0, 0.72, 0], { color: 0x8a6a3a });
          ps.cyl(0, 0.5, 0, 0.32, 0.55);
        });
        at(-1.3, 0.7, 0.12, 1, () => {
          for (const s of [-0.75, 0.75]) ps.wood.limb(s, -0.3, 0, s + 0.03, 0.95, 0, 0.07, 0.06, 5, { color: C.timber, colorTop: C.timberLight });
          ps.wood.limb(-0.85, 0.72, 0, 0.85, 0.66, 0, 0.04, 0.04, 4, { color: C.plank });
          ps.wood.limb(-0.85, 0.36, 0, 0.3, 0.14, 0, 0.04, 0.04, 4, { color: C.plankLight });
          ps.box(0, 0.45, 0, 0.85, 0.5, 0.1);
        });
      } else {
        at(0.3, 1.5, 0, 1, () => beehives(ps, 2, seed));
      }
      { const [x, y, z] = wx(-0.7, -0.5); flowers(ps, x, y, z, seed + 1, 6); }
      { const [x, y, z] = wx(0.9, -0.3); flowers(ps, x, y, z, seed + 2, 4); }
    } else if (zone === 'thicket') {
      if (v) {
        // a fallen bough gone to moss, toadstools in its lee
        at(0.4, 1.25, 0.3 + r() * 0.4, 1, () => {
          ps.wood.cyl(0.24, 0.3, 2.1, 7, [0, 0.22, 0, 0, 0, Math.PI / 2], { color: 0x5b4532, colorTop: 0x7a5e44, flat: true, lumpy: 0.03, seed });
          ps.leaf.ico(0.34, 1, [0.3, 0.42, 0, 0, 0, 0, 1.5, 0.3, 0.9], { color: 0x3f7a3a, colorTop: 0x7fb24e, lumpy: 0.05, seed });
          ps.wood.limb(-0.6, 0.3, 0, -0.85, 0.85, 0.2, 0.06, 0.03, 4, { color: 0x5b4532 });
          ps.box(0, 0.25, 0, 1.05, 0.28, 0.3);
        });
      } else {
        at(-0.2, 1.5, 0, 1, () => owlPost(ps));
      }
      for (let i = 0; i < 4; i++) { const [x, y, z] = wx(-1.2 + i * 0.75 + r() * 0.3, 0.35 + r() * 0.7); toadstool(ps, x, y, z, 0.6 + r() * 0.7, i === 1 ? 0x9fe8d0 : null, seed + i); }
      { const [x, y, z] = wx(1.5, 0.2); leafBall(ps, x, y + 0.2, z, 0.5, [0x2f6b3a, 0x5c9a48], seed + 9, 0.6); }
    } else if (zone === 'bog') {
      { const [x, y, z] = wx(-1.0, 0.5); ragPost(ps, x, y, z, 2.3, 0xb5402f, seed); }
      if (v) at(0.7, 1.4, 0.2, 0.8, () => peatStack(ps, seed));
      else {
        at(1.1, 0.6, 0, 1, () => bootPost(ps));
        // two planks laid over the soft ground
        at(0.2, 1.3, 0.25, 1, () => {
          ps.wood.box(1.9, 0.06, 0.3, [0, 0.05, 0, 0, 0.04, 0.02], { color: C.plank, colorTop: C.plankLight });
          ps.wood.box(1.7, 0.06, 0.28, [0.15, 0.06, 0.36, 0, -0.07, 0], { color: C.plankLight, colorTop: C.plank });
        });
      }
      for (let i = 0; i < 2; i++) { const [x, y, z] = wx(-1.7 + i * 3.2, 1.3 + r() * 0.5); reeds(ps, x, y, z, 0.7 + r() * 0.3, seed + 20 + i); }
    } else if (zone === 'ridge') {
      // a cairn the walkers add to, and rags tied for the wind
      { const [x, y, z] = wx(0.4, 1.3); cairn(ps, x, y, z, v ? 1.6 : 1.1, seed); }
      if (!v) { const [x, y, z] = wx(1.4, 1.0); cairn(ps, x, y, z, 0.6, seed + 3, false); }
      { const [x, y, z] = wx(-1.1, 0.6); ragPost(ps, x, y, z, 1.9, v ? 0x4f7fb5 : 0xe8e2d0, seed + 1); }
      { const [x, y, z] = wx(-1.6, 1.5); ragPost(ps, x, y, z, 1.5, v ? 0xe8e2d0 : 0xd9a23a, seed + 2); }
      { const [x, y, z] = wx(1.6, 0.1); rock(ps, x, y, z, 0.3, seed + 4, false, 0.5); }
    } else if (zone === 'downs') {
      // an old stone with small chalk stones set round it, and heather
      at(0.3, 1.4, 0, 1, () => menhir(ps, v ? 1.9 : 1.4, seed, 0.16));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.283 + r(), [x, y, z] = wx(0.3 + Math.cos(a) * 1.15, 1.4 + Math.sin(a) * 1.15);
        ps.stone.ico(0.13 + r() * 0.08, 0, [x, y + 0.03, z, r(), r() * 6, r(), 1, 0.6, 1], { color: 0xcfcab8, colorTop: 0xefeadb, flat: true, seed: seed + i });
      }
      for (let i = 0; i < 3; i++) {
        const [x, y, z] = wx(-1.5 + i * 0.55 + r() * 0.2, 0.3 + r() * 0.8);
        ps.leaf.ico(0.3 + r() * 0.12, 1, [x, y + 0.08, z, 0, r() * 6, 0, 1, 0.55, 1], { color: 0x6a4a78, colorTop: 0xb48ac8, lumpy: 0.06, seed: seed + 30 + i, sway: [0.1, 0.2] });
      }
    } else {
      // quarry: blocks left where the cart dropped them, and a handbarrow
      at(0.5, 1.7, 0.15, 0.8, () => blockStack(ps, seed));
      if (v) at(-1.4, 0.9, 0.5, 1, () => {
        ps.wood.box(1.0, 0.1, 0.6, [0, 0.42, 0], { color: C.plank, colorTop: C.plankLight });
        for (const s of [-1, 1]) ps.wood.limb(-0.4, 0.42, s * 0.28, 1.05, 0.62, s * 0.3, 0.035, 0.03, 4, { color: C.timber });
        ps.wood.cyl(0.24, 0.24, 0.07, 9, [-0.5, 0.24, 0, Math.PI / 2, 0, 0], { color: C.timber, flat: true });
        ps.stone.box(0.45, 0.3, 0.4, [0.05, 0.62, 0, 0, 0.3, 0], { color: 0xa8a290, colorTop: 0xc8c2ae, flat: true, lumpy: 0.02 });
        ps.box(0, 0.4, 0, 0.6, 0.4, 0.35);
      });
      { const [x, y, z] = wx(-0.9, -0.2); rock(ps, x, y, z, 0.24, seed + 4, false, 0.6); }
    }
  }
}
