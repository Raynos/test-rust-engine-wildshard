// A tall ship built from kit pieces: the roaming pirate ship, the Marigold wreck and the
// hulks of the Drowned Fleet all come from here.
// Ship frame: +Z bow, +X port, +Y up, origin at the waterline amidships.

import * as THREE from 'three';
import { T, mixc } from '../geo.ts';
import { glowc } from './flora.ts';
import { WOOD } from './kit.ts';
import type { Site } from './kit.ts';
import { TILE } from '../tiles.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface ShipOpts {
  len?: number; beam?: number;
  hull?: number; strake?: number; trim?: number;
  /** sail colour, or null for bare poles */
  sail?: number | null; emblem?: number | null;
  /** broken back, snapped masts, holes */
  wrecked?: boolean;
  /** a wreck's broken back, in hull stations open from the keel up (2 by default; the Marigold's hold is a boss's floor) */
  breach?: number;
  /** pale glow trim (the Drowned Fleet) */
  ghost?: boolean;
  cannons?: boolean;
  /** false: leave out her planking, rail cap and transom (a kit hull brings them); her walls and decks stay */
  skin?: boolean;
  seed?: number;
}

export interface ShipInfo { deckY: number; quarterY: number; foreY: number; len: number; beam: number; helm: THREE.Vector3; mastTop: THREE.Vector3; nest: THREE.Vector3 }

const DECK_Y = 2.1, QUARTER_Y = 3.7, FORE_Y = 3.1;
export type HullStation = [z: number, halfBeam: number, keel: number, gunwale: number];
/** a hull's eleven stations from the stern forward (tools/blender/sets/port.py mg_stations lofts the kit's hull through the same ones) */
export function hullStations(L: number, B: number): HullStation[] {
  const h2 = L / 2, hb = B / 2, N = 10, deckY = DECK_Y, quarterY = QUARTER_Y, foreY = FORE_Y, st: HullStation[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, z = -h2 + t * L;
    const wide = Math.pow(Math.sin(Math.min(1, t * 1.25 + 0.2) * Math.PI * 0.5), 0.8) * (t > 0.72 ? Math.pow(Math.max(0, (1 - t) / 0.28), 0.62) : 1);
    const gun = t < 0.32 ? quarterY + 0.9 : t > 0.76 ? foreY + 0.9 + (t - 0.76) * 3.2 : deckY + 0.95;
    st.push([z + (t === 1 ? 0.9 : 0), Math.max(0.05, hb * wide * (t < 0.1 ? 0.78 + t * 2.2 : 1)), -2.0 * Math.sin(Math.min(1, t * 1.6 + 0.25) * Math.PI * 0.5) * (t > 0.8 ? (1 - t) / 0.2 * 0.7 + 0.3 : 1) + (t === 1 ? 1.6 : 0), gun]);
  }
  return st;
}

/** A wreck's bare ribs, both sides, as lines from the gunwale down to the keel, at the stations of its broken back (ship frame). */
export function breachRibs(L: number, B: number, breach: number): THREE.Vector3[][] {
  const st = hullStations(L, B), b0 = Math.round((10 - breach) / 2), out: THREE.Vector3[][] = [];
  for (let i = b0; i <= b0 + breach; i++) for (const sx of [1, -1]) { const q = st[i]; out.push([V(sx * q[1], q[3] + 0.4, q[0]), V(sx * q[1] * 0.98, 0.6, q[0]), V(sx * q[1] * 0.6, q[2] * 0.6, q[0]), V(0, q[2], q[0])]); }
  return out;
}

/** Adds a ship to a site at matrix M. Returns key heights/points in ship space. */
export function ship(s: Site, M: THREE.Matrix4, o: ShipOpts = {}): ShipInfo {
  const L = o.len ?? 24, B = o.beam ?? 7, hb = B / 2, h2 = L / 2;
  const HULL = o.hull ?? 0x6a4630, STRAKE = o.strake ?? 0x8a5c3c, TRIM = o.trim ?? 0xd9483a;
  const W = o.wrecked ?? false, G = o.ghost ?? false, SKIN = o.skin ?? true;
  let seed = o.seed ?? 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const A = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(M);
  const m = (t: THREE.Matrix4) => M.clone().multiply(t);
  const deckY = DECK_Y, quarterY = QUARTER_Y, foreY = FORE_Y;
  const br = W ? Math.max(1, Math.min(6, o.breach ?? 2)) : 0, b0 = Math.round((10 - br) / 2); // stations b0 .. b0+br-1 are open
  const zB0 = -h2 + (b0 / 10) * L, zB1 = -h2 + ((b0 + br) / 10) * L, inBreach = (z: number) => W && z > zB0 - 0.2 && z < zB1 + 0.2;
  const zQ = -h2 * 0.36, zF = h2 * 0.5; // quarterdeck ends / forecastle starts

  // ---- hull: stations of [z, half-beam, keel, gunwale]
  const N = 10, st = hullStations(L, B);
  const sec = (q: [number, number, number, number]) => { const [z, b, k, gy] = q; return [A(b, gy, z), A(b * 1.02, 1.0, z), A(b * 0.86, -0.3, z), A(b * 0.4, k * 0.85, z), A(0, k, z), A(-b * 0.4, k * 0.85, z), A(-b * 0.86, -0.3, z), A(-b * 1.02, 1.0, z), A(-b, gy, z)]; };
  for (let i = 0; i < N; i++) {
    const a = sec(st[i]), c = sec(st[i + 1]);
    const gap = W && i >= b0 && i < b0 + br; // the broken back
    for (let k = 0; k < 8; k++) {
      if (gap && k !== 3 && k !== 4) continue;
      if (W && k > 0 && k < 7 && rnd() < 0.13) continue; // holes
      const top = k === 0 || k === 7, mid = k === 1 || k === 6;
      const col = top ? mixc(STRAKE, 0x000000, (i % 2) * 0.08) : mid ? mixc(TRIM, 0x000000, (i % 2) * 0.1) : mixc(HULL, 0x000000, ((i + k) % 2) * 0.1 + (k === 3 || k === 4 ? 0.12 : 0));
      if (!SKIN) continue;
      const skin = (): void => { s.b.quad(a[k], c[k], c[k + 1], a[k + 1], G ? mixc(col, 0x3fd0c9, 0.28) : col, true); };
      if (G) s.wear(TILE.planks, skin); else skin(); // (the rule read a ghost's sea-green sides as a tiled roof)
    }
    // ribs show through the wounds
    if (W) for (const sx of [1, -1]) { const q = st[i]; s.b.tube([A(sx * q[1], q[3] + 0.4, q[0]), A(sx * q[1] * 0.98, 0.6, q[0]), A(sx * q[1] * 0.6, q[2] * 0.6, q[0]), A(0, q[2], q[0])], 0.13, 0.1, 4, WOOD.dark); }
    // walls you cannot walk through (waterline to gunwale)
    if (!gap) {
      const z0 = st[i][0], z1 = st[i + 1][0], b0 = st[i][1], b1 = st[i + 1][1], gy = Math.max(st[i][3], st[i + 1][3]);
      for (const sx of [1, -1]) {
        const mx = (sx * (b0 + b1)) / 2, mz = (z0 + z1) / 2, yaw = Math.atan2(sx * (b1 - b0), z1 - z0), len = Math.hypot(b1 - b0, z1 - z0);
        s.solid(0.3, gy + 2.2, len + 0.2, m(T(mx, (gy - 2.2) / 2, mz, 0, yaw, 0)));
        // rail cap
        if (SKIN) s.b.box(0.22, 0.12, len + 0.1, G ? glowc(0x7ffff0, 0.25) : TRIM, m(T(mx, gy + 0.02, mz, 0, yaw, 0)), { jitter: 0.06 });
      }
    }
  }
  // transom with lit windows
  const t0 = sec(st[0]);
  if (SKIN) s.b.quad(t0[0], t0[1], t0[7], t0[8], STRAKE, true).quad(t0[1], t0[2], t0[6], t0[7], TRIM, true).quad(t0[2], t0[3], t0[5], t0[6], HULL, true).quad(t0[3], t0[4], t0[4], t0[5], HULL, true);
  s.solid(st[0][1] * 2, quarterY + 3, 0.3, m(T(0, (quarterY - 1) / 2, st[0][0])));
  if (SKIN) for (const x of [-1.5, 0, 1.5]) s.b.box(0.9, 0.8, 0.1, glowc(G ? 0x7ffff0 : 0xffd88a, W ? 0.1 : 0.7), m(T(x * (st[0][1] / 2.6), 2.6, st[0][0] - 0.06)));

  // ---- decks
  const deckW = (z: number) => { const t = (z + h2) / L; const i = Math.min(N - 1, Math.max(0, Math.floor(t * N))), f = t * N - i; return (st[i][1] + (st[i + 1][1] - st[i][1]) * f) * 2 - 0.3; };
  const slab = (z0: number, z1: number, y: number, col: number) => {
    const n = Math.max(1, Math.round((z1 - z0) / 2.4));
    for (let i = 0; i < n; i++) {
      const a = z0 + ((z1 - z0) * i) / n, c = z0 + ((z1 - z0) * (i + 1)) / n, w = Math.min(deckW(a), deckW(c));
      if (W && a > zB0 - 0.2 && c < zB1 + 0.2) continue;
      s.deck(w, c - a + 0.02, m(T(0, y, (a + c) / 2)), col, 0.22);
    }
  };
  slab(-h2 + 0.3, zQ, quarterY, WOOD.a);
  slab(zQ, zF, deckY, WOOD.b);
  slab(zF, h2 - 1.2, foreY, WOOD.a);
  // cabin face under the quarterdeck, with a door
  s.box(deckW(zQ), quarterY - deckY, 0.3, STRAKE, m(T(0, deckY + (quarterY - deckY) / 2, zQ - 0.15)), 0.06);
  s.b.box(1.0, 1.45, 0.1, 0x3a2a24, m(T(0, deckY + 0.72, zQ + 0.02))).ico(0.06, 0, 0xffd24a, m(T(0.3, deckY + 0.75, zQ + 0.09)));
  for (const sx of [1, -1]) s.b.box(0.6, 0.6, 0.1, glowc(G ? 0x7ffff0 : 0xffd88a, W ? 0.1 : 0.6), m(T(sx * 2.0, deckY + 0.95, zQ + 0.02)));
  s.box(deckW(zF), foreY - deckY, 0.3, STRAKE, m(T(0, deckY + (foreY - deckY) / 2, zF + 0.15)), 0.06);
  // stairs up to both
  for (const sx of [1, -1]) {
    s.stairs(1.2, quarterY - deckY, 2.0, m(T(sx * (deckW(zQ) / 2 - 0.8), deckY, zQ + 2.0, 0, Math.PI, 0)), WOOD.pale);
    s.stairs(1.1, foreY - deckY, 1.4, m(T(sx * (deckW(zF) / 2 - 0.75), deckY, zF - 1.4)), WOOD.pale);
  }
  // quarterdeck rail and helm
  s.fence(A(-deckW(zQ) / 2 + 2.2, quarterY, zQ + 0.1).applyMatrix4(new THREE.Matrix4()), A(deckW(zQ) / 2 - 2.2, quarterY, zQ + 0.1), 0.9, false);
  const helm = V(0, quarterY, zQ - 2.4);
  s.b.box(0.3, 0.9, 0.3, WOOD.dark, m(T(0, quarterY + 0.45, helm.z + 0.8))).lathe([[0.5, -0.06], [0.58, 0], [0.5, 0.06]], 8, WOOD.pale, m(T(0, quarterY + 1.05, helm.z + 0.62, Math.PI / 2, 0, 0)));
  for (let i = 0; i < 8; i++) s.b.box(0.05, 1.4, 0.05, WOOD.pale, m(T(0, quarterY + 1.05, helm.z + 0.62, 0, 0, (i / 8) * Math.PI)));
  // stern lanterns
  for (const sx of [1, -1]) {
    s.b.cyl(0.04, 0.04, 1.3, 4, 0x3a3a48, m(T(sx * (st[0][1] - 0.2), quarterY + 0.9, -h2 + 0.3))).box(0.3, 0.4, 0.3, glowc(G ? 0x7ffff0 : 0xffd88a, W && !G ? 0.1 : 1.4), m(T(sx * (st[0][1] - 0.2), quarterY + 2.3, -h2 + 0.3)));
    if (!W || G) { const p = A(sx * (st[0][1] - 0.2), quarterY + 2.3, -h2 + 0.3); s.light(p.x, p.y, p.z, G ? 0x7ffff0 : 0xffc878, 9); }
  }
  // hatch, barrels, crates
  if (!W) { s.b.box(2.2, 0.16, 2.6, WOOD.dark, m(T(0, deckY + 0.08, 0.6)), { jitter: 0.07 }); for (let i = -2; i <= 2; i++) s.b.box(0.08, 0.2, 2.5, WOOD.pale, m(T(i * 0.45, deckY + 0.1, 0.6))); }
  // (nothing stands on a deck that is not there: no cargo floats over a wreck's broken back)
  if (!inBreach(-1.2)) s.barrel(m(T(2.2, deckY, -1.2)));
  if (!inBreach(-2.1)) s.barrel(m(T(2.3, deckY, -2.1)), WOOD.a);
  if (!inBreach(-1.6)) s.crate(0.8, m(T(-2.3, deckY, -1.6, 0, 0.4, 0)));
  s.crate(0.7, m(T(-1.6, foreY, zF + 1.6, 0, 0.2, 0))).barrel(m(T(1.2, quarterY, -h2 + 1.6)));

  // ---- cannons along the main deck
  if (o.cannons !== false && !W) for (const z of [-1.8, 1.6, 4.4]) for (const sx of [1, -1]) {
    const x = sx * (deckW(z) / 2 - 0.55);
    s.b.box(0.7, 0.3, 0.9, WOOD.dark, m(T(x, deckY + 0.2, z))).cyl(0.16, 0.2, 1.3, 6, 0x3a3a48, m(T(x + sx * 0.1, deckY + 0.52, z, 0, 0, -sx * Math.PI / 2 * 0.98)).multiply(T(0, -0.4, 0)), { jitter: 0.05 });
    s.anchors[`cannon${sx > 0 ? 'L' : 'R'}${z}`] = V(x + sx * 1.2, deckY + 0.55, z);
  }

  // ---- masts, yards, sails
  const masts: [number, number, number][] = [[-0.6, 17, deckY], [h2 * 0.42, 13.5, deckY], [-h2 * 0.62, 10.5, quarterY]];
  let mastTop = V(0, 0, 0), nest = V(0, 0, 0);
  masts.forEach(([z, hgt, base], k) => {
    const snapped = W && k !== 2;
    // a mast stepped where the back broke went with it: no post standing in the air, nor in the hold's floor
    if (snapped && inBreach(z)) return;
    const H = snapped ? 3.5 + k * 2.2 : hgt;
    s.b.cyl(0.2, 0.3, H, 7, WOOD.dark, m(T(0, base, z, snapped ? 0.06 : 0, 0, snapped ? 0.1 : 0)), { jitter: 0.06 });
    s.solidCyl(0.34, Math.min(H, 4), m(T(0, base, z)), 6);
    if (snapped) { s.b.cone(0.22, 0.7, 5, WOOD.pale, m(T(0.3, base + H, z + 0.2, 0.3, 0, 0.4))); return; }
    if (k === 0) { mastTop = V(0, base + H, z); nest = V(0, base + H * 0.72, z); s.b.cyl(0.9, 0.7, 0.7, 7, WOOD.a, m(T(0, base + H * 0.72 - 0.1, z)), { jitter: 0.06 }); s.solidCyl(0.85, 0.15, m(T(0, base + H * 0.72 - 0.15, z)), 7); }
    // a sailing ship carries her lower courses high: head room on deck, and nothing hanging in the chase camera
    const yards = k === 2 ? [W ? 0.62 : 0.7] : W ? [0.38, 0.72] : [0.47, 0.72];
    yards.forEach((f, j) => {
      const y = base + H * f, hw = (k === 0 ? 5.6 : 4.4) * (j ? 0.72 : 1) * (B / 7);
      s.b.cyl(0.09, 0.09, hw * 2, 5, WOOD.dark, m(T(-hw, y, z, 0, 0, -Math.PI / 2)));
      if (o.sail === null || o.sail === undefined && W) return;
      const sc = o.sail ?? 0xf2e6cc, drop = H * (j ? 0.24 : W ? 0.3 : 0.21), n = 5;
      for (let i = 0; i < n; i++) {
        if (W && rnd() < 0.5) continue;
        const x0 = -hw * 0.94 + (hw * 1.88 * i) / n, x1 = -hw * 0.94 + (hw * 1.88 * (i + 1)) / n;
        const bel = (x: number) => 0.9 * (1 - (x / hw) * (x / hw));
        const tat = W || G ? rnd() * drop * 0.5 : 0;
        const col = mixc(sc, 0x000000, i % 2 ? 0.07 : 0);
        s.b.quad(A(x0, y - 0.1, z + 0.12), A(x1, y - 0.1, z + 0.12), A(x1, y - drop * 0.5, z + 0.12 + bel(x1)), A(x0, y - drop * 0.5, z + 0.12 + bel(x0)), G ? mixc(col, 0x7ffff0, 0.35) : col, true);
        s.b.quad(A(x0, y - drop * 0.5, z + 0.12 + bel(x0)), A(x1, y - drop * 0.5, z + 0.12 + bel(x1)), A(x1, y - drop + tat, z + 0.12 + bel(x1) * 0.7), A(x0, y - drop + tat * 0.6, z + 0.12 + bel(x0) * 0.7), G ? mixc(col, 0x7ffff0, 0.35) : mixc(col, 0x000000, 0.05), true);
      }
      if (o.emblem != null && k === 0 && j === 0) s.b.cyl(1.1, 1.1, 0.05, 8, o.emblem, m(T(0, y - drop * 0.5, z + 1.06, Math.PI / 2, 0, 0)));
    });
    // shrouds
    for (const sx of [1, -1]) s.b.tube([A(0, base + H * 0.9, z), A(sx * (deckW(z) / 2), base + 1, z - 1.2)], 0.025, 0.025, 3, WOOD.rope);
    // pennant
    s.b.quad(A(0, base + H + 0.9, z), A(0, base + H + 0.2, z), A(0, base + H + 0.45, z - 1.7), A(0, base + H + 0.65, z - 1.7), TRIM, true);
  });
  // bowsprit and figurehead
  s.b.cyl(0.11, 0.17, 6.5, 5, WOOD.dark, m(T(0, foreY + 0.6, h2 - 1.6, 1.25, 0, 0)));
  s.b.octa(0.5, G ? glowc(0x7ffff0, 0.5) : 0xffc83a, m(T(0, foreY + 1.2, h2 + 1.4, 0.4, 0, 0, 0.7, 1.5, 0.9)), { jitter: 0.06 });
  if (!W) s.b.tube([A(0, deckY + 16.5, -0.6), A(0, foreY + 2.5, h2 + 4.2)], 0.025, 0.025, 3, WOOD.rope);
  // boarding net over both sides amidships
  // (a kit hull has gun ports with lids: the net stops short of the one at z 1.6)
  const netN = SKIN ? 5 : 4;
  if (!W) for (const sx of [1, -1]) for (let i = 0; i < netN; i++) { const z = -0.8 + i * 0.6, x = sx * (deckW(z) / 2 + 0.34); s.b.box(0.04, 3.0, 0.04, WOOD.rope, m(T(x, 1.5, z))); if (i < netN - 1) for (let y = 0.3; y < 3; y += 0.6) s.b.box(0.04, 0.04, 0.6, WOOD.rope, m(T(x, y, z + 0.3))); }
  return { deckY, quarterY, foreY, len: L, beam: B, helm, mastTop, nest };
}
