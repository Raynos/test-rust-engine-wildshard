// Terrain: two baked heightfields.
//  - upper: the floating islands and their shelves. Rock exists where h > CEIL.
//           Each island hangs a root below the water ceiling (root grid = underside y).
//  - lower: the Dry Deep floor, the full footprint.
// Pure math (no three.js, no DOM): shared by rendering, physics, AI and tests.

import { CEIL, CELL, CHART, DEEP_BOTTOM, EXTENT, GRID_N, ISLE_LIST, moveOf, MAELSTROM, PADS, THRONE, THRONE_RAMPS, TRAILS, TRENCH } from './layout.ts';
import type { ISLES, IsleId, TrailDef } from './layout.ts';
import { clamp, fbm, hash2, lerp, ridged, saturate, smax, smin, smoothstep, vnoise } from './noise.ts';

const NO_ROCK = CEIL - 40;

interface IsleSample { h: number; mm: number; rootK: number }
const OUT: IsleSample = { h: NO_ROCK, mm: -1, rootK: 0 };

/** Profile seaward of the shoreline. s = metres out from the shore (>= 0). */
function shore(s: number, shelfW: number, shelfD: number, cliff = 9, beach = 0.2): number {
  if (s < shelfW) {
    const t = s / shelfW;
    return -(beach * s * (1 - t) + shelfD * t * t);
  }
  return -shelfD - (s - shelfW) * cliff;
}

/** Metres inside the footprint edge at ceiling level, for root shaping. */
function footM(m: number, shelfW: number, shelfD: number, cliff = 9): number {
  return m + shelfW + (-CEIL - shelfD) / cliff;
}

function warped(x: number, z: number, cx: number, cz: number, r: number, amt: number, seed: number, freq = 1.5) {
  const dx = x - cx, dz = z - cz;
  const d = Math.hypot(dx, dz) || 1e-6;
  const ux = dx / d, uz = dz / d;
  const n = fbm(ux * freq + seed * 3.1, uz * freq - seed * 1.7, 3, seed);
  const n2 = vnoise(x / 13 + seed, z / 13 - seed, seed + 5);
  return { d, m: r * (1 + amt * n) + 2.5 * n2 - d, dx, dz };
}

function bump(x: number, z: number, cx: number, cz: number, rad: number, h: number): number {
  const t = saturate(1 - Math.hypot(x - cx, z - cz) / rad);
  return h * t * t * (3 - 2 * t);
}

/** Gentle land rise from a beach: m = metres inland. */
function beachLand(m: number, inland = 0.035): number {
  return 0.2 * Math.min(m, 10) + inland * Math.max(m - 10, 0);
}

function capsuleDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const px = x - ax, pz = z - az, vx = bx - ax, vz = bz - az;
  const t = saturate((px * vx + pz * vz) / (vx * vx + vz * vz));
  return Math.hypot(px - vx * t, pz - vz * t);
}

/**
 * Carve a spiral trail into a radially symmetric-ish hill.
 * hc = hill height at this point, slope = |dh/dd| there, th = angle.
 */
function spiral(hc: number, slope: number, th: number, h0: number, h1: number, pitch: number, th0: number, halfW: number): number {
  if (hc < h0 - 6 || hc > h1 + 6) return hc;
  const turn = (((th - th0) / (Math.PI * 2)) % 1 + 1) % 1;
  let best = 1e9, hs = hc;
  const laps = Math.ceil((h1 - h0) / pitch) + 1;
  for (let k = -1; k <= laps; k++) {
    const c = h0 + pitch * (turn + k);
    if (c < h0 - 0.5 || c > h1 + 0.5) continue;
    const dd = Math.abs(c - hc);
    if (dd < best) { best = dd; hs = c; }
  }
  if (best > 1e8) return hc;
  const horiz = best / Math.max(slope, 0.35);
  const w = 1 - smoothstep(halfW * 0.7, halfW * 1.5, horiz);
  return lerp(hc, hs, w);
}

// ---- Islands ----------------------------------------------------------------
// (each is written in chart coordinates: upperRaw hands it the point less the island's move, so a moved island is the same island)

/** Land added to an island: the higher of the two, the join eased over `k` metres. The old land keeps its shape inside. */
function join(a: IsleSample, h: number, mm: number, k: number): IsleSample {
  return { h: smax(a.h, h, k), mm: Math.max(a.mm, mm), rootK: a.rootK };
}

function driftwoodHome(x: number, z: number): IsleSample {
  const I = CHART.driftwood;
  const w = warped(x, z, I.x, I.z, I.r, 0.16, 11);
  // the camp cove, bitten out of the south-east
  const cove = Math.hypot(x - (I.x + 30), z - (I.z + 25)) - 19;
  const m = smin(w.m, cove, 6);
  if (m < -60) return OUT;
  let h: number;
  if (m <= 0) h = shore(-m, 24, 16);
  else {
    const mask = smoothstep(3, 14, m);
    const bluff = smoothstep(-108, -97, x + 0.35 * (z - 80) + 2.5 * vnoise(z / 7, x / 7, 4));
      const inland = smoothstep(5, 30, m);
      h = beachLand(m) + inland * bump(x, z, -90, 82, 46, 12) * (0.1 + 0.9 * bluff) + mask * (bump(x, z, -68, 74, 18, 4) * inland + 1.2 * fbm(x / 9, z / 9, 3, 3) + 0.8);
  }
  return { h, mm: footM(m, 24, 16), rootK: 1.25 };
}

/**
 * Driftwood: the island of the camp, and the land north of it. A saddle runs from the meadow up to Nest Head, a
 * brow with cliffs on its sea side and a stack off its point; a sand arm curls out from the east shoulder round a
 * lagoon that runs dry at low tide, so the head can be reached over the saddle, up the stair from the lagoon, or
 * across the lagoon's floor from the arm. East of the camp a green gives it room.
 */
function driftwood(x: number, z: number): IsleSample {
  let s = driftwoodHome(x, z);
  const rag = 2.2 * vnoise(x / 9 + 5, z / 9, 15) + 0.9 * vnoise(x / 4, z / 4 + 3, 16);
  // Nest Head
  const head = 12.5 + rag - capsuleDist(x, z, -77, 66, -71, 46);
  if (head > -26) {
    const up = smoothstep(72, 47, z), top = lerp(3.5, 12.6, up) + 0.5 * vnoise(x / 6, z / 6, 17);
    s = join(s, head <= 0 ? shore(-head, 6, 8, 16) : Math.min(beachLand(head) + top * smoothstep(0, lerp(9, 4.5, up), head), top), footM(head, 6, 8, 16), 2);
  }
  // the nest's stack, off the point
  const stack = 4.6 + 0.35 * rag - Math.hypot(x + 62, z - 21);
  if (stack > -22) s = join(s, stack <= 0 ? shore(-stack, 5, 8) : 12.4 * smoothstep(0, 1.8, stack), footM(stack, 5, 8), 0.8);
  // the arm, and the lagoon it holds
  const arm = 6.4 + 0.8 * rag - Math.min(capsuleDist(x, z, -52, 83, -38, 74), capsuleDist(x, z, -38, 74, -36, 58));
  if (arm > -34) s = join(s, arm <= 0 ? shore(-arm, 11, 11) : Math.min(0.32 * arm, 2.1) + 0.5 * smoothstep(2, 6, arm) * (1 + vnoise(x / 5, z / 5, 18)), footM(arm, 11, 11), 1.5);
  const pool = smoothstep(17, 11, Math.hypot((x + 51) * 1.05, z - 63));
  if (pool > 0) s = { ...s, h: Math.max(s.h, lerp(-9, -2.7 + 0.35 * vnoise(x / 4, z / 4, 19), pool)) };
  // the camp green
  const green = 8.5 + 0.5 * rag - capsuleDist(x, z, -62, 93, -49, 91.5);
  if (green > -24) s = join(s, green <= 0 ? shore(-green, 16, 12) : Math.min(0.42 * green, 2.0), footM(green, 16, 12), 1);
  return s;
}

function sands(x: number, z: number): IsleSample {
  // a low bank from Driftwood's west shore to the wreck, with sandbars that bare at low tide
  const pts = [[-116, 92], [-128, 80], [-139, 67], [-149, 58]];
  let dBank = 1e9;
  for (let i = 0; i < pts.length - 1; i++) dBank = Math.min(dBank, capsuleDist(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
  const m = 8 + 2 * vnoise(x / 9, z / 9, 8) - dBank;
  if (m < -40) return OUT;
  let h: number;
  if (m <= 0) h = -3.1 + shore(-m, 10, 9);
  else {
    h = -3.1 + Math.min(m * 0.1, 0.3);
    for (const p of pts) h = Math.max(h, -3.1 + bump(x, z, p[0], p[1], 9.5, 2.5));
  }
  return { h, mm: footM(m, 10, 12), rootK: 0.5 };
}

function wreck(x: number, z: number): IsleSample {
  const I = CHART.wreck;
  const w = warped(x, z, I.x, I.z, I.r, 0.14, 23);
  if (w.m < -50) return OUT;
  let h: number;
  if (w.m <= 0) h = -2.6 + shore(-w.m, 12, 12);
  else {
    // reef flat with a ring of jagged teeth
    const ring = smoothstep(13, 20, w.d) * smoothstep(0, 5, w.m);
    const teeth = Math.max(0, ridged(x / 11, z / 11, 3, 5) - 0.52) * 30;
    const gate = 1 - smoothstep(0.75, 0.95, w.dx / (w.d + 1e-6)); // open toward the east (the sands)
    h = -2.6 + ring * teeth * (0.25 + 0.75 * gate) + 0.3 * vnoise(x / 4, z / 4, 2);
  }
  return { h, mm: footM(w.m, 12, 14), rootK: 0.9 };
}

function stiltwick(x: number, z: number): IsleSample {
  const I = CHART.stiltwick;
  const w = warped(x, z, I.x, I.z, I.r, 0.2, 31);
  if (w.m < -45) return OUT;
  const h = w.m <= 0 ? shore(-w.m, 14, 13) : beachLand(w.m, 0.1) + smoothstep(3, 9, w.m) * (2 + 2.5 * ridged(x / 10, z / 10, 3, 9));
  return { h, mm: footM(w.m, 14, 13), rootK: 1.0 };
}

/**
 * Lighthouse Rock: the headland, and the low ground V3 laid round its west and north. The Strand is a broad beach
 * open to the west, where the ghost tide walks up out of the sea; from its north end the wrack ledge runs under the
 * cliffs to the spit where the first light stood.
 */
function lighthouse(x: number, z: number): IsleSample {
  let s = lighthouseHome(x, z);
  const rag = 2.0 * vnoise(x / 9 + 2, z / 9, 45) + 0.8 * vnoise(x / 4, z / 4 + 7, 46);
  const strand = 10 + rag - Math.min(capsuleDist(x, z, -146, -84, -155, -99), capsuleDist(x, z, -155, -99, -150, -114));
  if (strand > -34) {
    const back = smoothstep(-158, -146, x) * 0.9; // the sand is banked up under the cliff
    s = join(s, strand <= 0 ? shore(-strand, 12, 11) : Math.min(0.17 * strand, 1.7) + back * smoothstep(1, 5, strand) + 0.18 * vnoise(x / 6, z / 6, 47), footM(strand, 12, 11), 1.2);
  }
  const ledge = 4.4 + 0.5 * rag - Math.min(capsuleDist(x, z, -149, -114, -146, -134), capsuleDist(x, z, -146, -134, -138, -152), capsuleDist(x, z, -138, -152, -131, -160));
  if (ledge > -24) s = join(s, ledge <= 0 ? shore(-ledge, 6, 8, 14) : Math.min(0.9 * ledge, 2.3), footM(ledge, 6, 8, 14), 0.8);
  const spit = 7 + 0.6 * rag - capsuleDist(x, z, -129, -160, -131, -174);
  if (spit > -26) s = join(s, spit <= 0 ? shore(-spit, 8, 9, 14) : lerp(2.4, 5, smoothstep(-159, -168, z)) * smoothstep(0, 2.6, spit), footM(spit, 8, 9, 14), 1);
  return s;
}

function lighthouseHome(x: number, z: number): IsleSample {
  const I = CHART.lighthouse;
  // long north-south headland: beach at the south toe, cliff at the north brow
  const dx = (x - I.x) / 17, dz = (z - I.z) / 36;
  const dn = Math.hypot(dx, dz);
  const n = fbm(x / 14, z / 14, 3, 41);
  const m = (1 + 0.14 * n - dn) * 22;
  if (m < -45) return OUT;
  let h: number;
  if (m <= 0) h = shore(-m, 11, 12);
  else {
    const t = saturate((I.z + 30 - z) / 58); // 0 at the south toe -> 1 at the north brow
    const wedge = 33 * Math.pow(t, 1.25);
    h = beachLand(m) * (1 - t) + wedge * smoothstep(0, 5, m) + 0.9 * n;
  }
  return { h, mm: footM(m, 11, 12), rootK: 1.1 };
}

function shoals(x: number, z: number): IsleSample {
  const I = CHART.shoals;
  const w = warped(x, z, I.x, I.z, I.r, 0.2, 51);
  if (w.m < -45) return OUT;
  let h: number;
  if (w.m <= 0) h = -5 + shore(-w.m, 10, 9);
  else {
    // a plain of sand the tide covers and bares, cut by two runnels that keep some water at the lowest
    const plain = -2.35 + 0.55 * vnoise(x / 8, z / 8, 13) + 0.12 * vnoise(x / 2.5, z / 2.5, 14);
    const r1 = Math.abs(x + 84 + 0.42 * (z + 48) + 5 * Math.sin(z / 7)), r2 = Math.abs(z + 63 - 0.3 * (x + 68) + 4 * Math.sin(x / 6));
    const runnel = 2.1 * Math.max(1 - smoothstep(1.2, 4, r1), 1 - smoothstep(1.2, 4, r2));
    h = lerp(-5, plain - runnel, smoothstep(0.5, 6.5, w.m));
    // what stands out of it at high water: the Hand's islet and three banks [x, z, radius, height over the plain]
    for (const [bx, bz, br, bh] of [[-71, -50, 17, 5.6], [-56, -62.5, 10, 4.4], [-50, -41, 9, 3.6], [-86, -62, 9, 4.1]]) h = lerp(h, bh - 2.6, smoothstep(0, 0.62, 1 - Math.hypot(x - bx, z - bz) / br));
    // and the Gull Table, a flat-topped rock
    const table = 5.6 + 0.8 * vnoise(x / 3, z / 3, 18) - Math.hypot(x + 88, z + 38);
    if (table > 0) h = lerp(h, 4.6, smoothstep(0, 2.2, table));
  }
  return { h, mm: footM(w.m, 10, 14), rootK: 0.7 };
}

function port(x: number, z: number): IsleSample {
  const I = CHART.port;
  const w = warped(x, z, I.x, I.z, I.r, 0.1, 61);
  // harbour bay opening south
  const bay = Math.hypot((x - I.x) * 0.9, z - (I.z + 40)) - 22;
  const m = smin(w.m, bay, 5);
  if (m < -55) return OUT;
  let h: number;
  if (m <= 0) h = shore(-m, 16, 15);
  else {
    // terraces stepping up to the north gate
    const t = saturate((I.z + 22 - z) / 58);
    const raw = t * 15;
    const step = 5.5;
    const terr = (Math.floor(raw / step) + smoothstep(0.62, 1, (raw / step) % 1)) * step;
    const point = bump(x, z, 42, -204, 20, 15) * (0.7 + 0.5 * ridged(x / 9, z / 9, 2, 3));
    h = beachLand(m, 0.01) + smoothstep(2, 9, m) * (terr + point) + 0.25 * vnoise(x / 6, z / 6, 7);
  }
  // the Careenage: a small harbour dredged into the west beach, and its channel out to deep water
  const cut = Math.max(8.5 - Math.hypot(x + 31, z + 183.5), 5.5 - capsuleDist(x, z, -31, -183.5, -46, -177), 6.5 - capsuleDist(x, z, -46, -177, -62, -169));
  if (cut > 0) h = Math.min(h, lerp(h, -7, smoothstep(0, 3.6, cut)));
  return { h, mm: footM(m, 16, 15), rootK: 1.2 };
}

function skull(x: number, z: number): IsleSample {
  const I = CHART.skull;
  const w = warped(x, z, I.x, I.z, I.r, 0.16, 71);
  const cove = Math.hypot(x - (I.x - 17), z - (I.z + 6)) - 10;
  const m = smin(w.m, cove, 4);
  if (m < -45) return OUT;
  const h = m <= 0 ? shore(-m, 12, 14) : beachLand(m) + smoothstep(3, 10, m) * (bump(x, z, I.x + 6, I.z - 4, 16, 17) + 2.5 * ridged(x / 8, z / 8, 3, 4));
  return { h, mm: footM(m, 12, 14), rootK: 1.1 };
}

const EMBER_PTS: [number, number][] = [[0, 218], [9, 224], [14, 239], [18, 214], [25, 132], [40, 62], [60, 14], [80, 0]];
/** Emberpeak cone profile: height by distance from the vent. */
function emberCone(d: number): number {
  const P = EMBER_PTS;
  if (d >= 80) return 0;
  for (let i = 0; i < P.length - 1; i++) {
    if (d <= P[i + 1][0]) {
      const t = (d - P[i][0]) / (P[i + 1][0] - P[i][0]);
      const s = t * t * (3 - 2 * t);
      return lerp(P[i][1], P[i + 1][1], lerp(t, s, 0.5));
    }
  }
  return 0;
}

function ember(x: number, z: number): IsleSample {
  const I = CHART.ember;
  const w = warped(x, z, I.x, I.z, I.r, 0.1, 81);
  if (w.m < -55) return OUT;
  let h: number;
  if (w.m <= 0) h = shore(-w.m, 16, 16);
  else {
    const dn = (w.d / (w.d + w.m)) * 80; // normalised to the 80 m profile
    const cone = emberCone(dn);
    const slope = Math.abs(emberCone(dn + 0.5) - emberCone(dn - 0.5));
    const th = Math.atan2(w.dz, w.dx);
    let hc = cone * (1 + 0.06 * fbm(x / 16, z / 16, 3, 9) * smoothstep(8, 40, cone));
    // a peak spike on the north rim
    hc += bump(x, z, I.x + 2, I.z - 14, 6, 9);
    hc = spiral(hc, slope, th, 14, 132, 59, Math.PI * 0.95, 3.2);
    h = Math.max(beachLand(w.m) * smoothstep(30, 4, hc), hc + beachLand(Math.min(w.m, 10)) * 0.5);
    // the caldera's lip stands all the way round Cindermaw's floor (the pad in layout.ts): nobody is thrown off the mountain
    const lip = Math.abs(Math.hypot(x - I.x - 1, z - I.z) - 15.6);
    if (lip < 3) h = Math.max(h, 226 - lip * lip * 2.2);
  }
  return { h, mm: footM(w.m, 16, 16), rootK: 1.5 };
}

function atoll(x: number, z: number): IsleSample {
  const I = CHART.atoll;
  const dx = x - I.x, dz = z - I.z;
  const d = Math.hypot(dx, dz);
  if (d > 110) return OUT;
  const th = Math.atan2(dz, dx);
  const n = fbm(x / 12, z / 12, 3, 91);
  // boat pass on the west side
  const gap = Math.exp(-Math.pow(((th - Math.PI + Math.PI * 3) % (Math.PI * 2)) - Math.PI, 2) / 0.05);
  const ringM = 6.5 * (1 + 0.35 * n) - Math.abs(d - 26) - gap * 13;
  let h: number;
  if (d < 26) {
    // lagoon side
    h = ringM > 0 ? beachLand(ringM, 0.02) : Math.max(shore(-ringM, 8, 4.6, 0.01), -4.6 + 0.4 * n);
    h = Math.max(h, bump(x, z, I.x, I.z, 9, 6.4) - 4.6); // bell islet
  } else {
    h = ringM > 0 ? beachLand(ringM, 0.02) : shore(-ringM, 34, 24);
    if (ringM <= 0 && -ringM < 34) h += 1.6 * Math.max(0, ridged(x / 7, z / 7, 2, 21) - 0.45) * smoothstep(3, 10, -ringM); // coral heads
  }
  if (ringM > 0) h += 0.5 * smoothstep(1, 4, ringM) * (1 + n);
  const mOuter = 32.5 - d;
  return { h, mm: footM(mOuter, 34, 24), rootK: 1.0 };
}

function mossback(x: number, z: number): IsleSample {
  const I = CHART.mossback;
  const w = warped(x, z, I.x, I.z, I.r, 0.13, 101);
  if (w.m < -60) return OUT;
  let h: number;
  if (w.m <= 0) h = shore(-w.m, 22, 18);
  else {
    const mask = smoothstep(4, 16, w.m);
    // mid plateau, then two karst peaks
    const plateau = 13 * smoothstep(14, 26, w.m) + 2.2 * fbm(x / 10, z / 10, 3, 6);
    const p1d = Math.hypot(x + 24, z - 216), p2d = Math.hypot(x - 20, z - 224);
    let peak1 = 66 * Math.pow(saturate(1 - p1d / 24), 1.5);
    const peak2 = 46 * Math.pow(saturate(1 - p2d / 18), 1.35);
    // lookout trail up the west peak
    if (peak1 > 0.5) {
      const sl = Math.abs(66 * Math.pow(saturate(1 - (p1d + 0.5) / 24), 1.5) - 66 * Math.pow(saturate(1 - (p1d - 0.5) / 24), 1.5));
      peak1 = spiral(peak1, sl, Math.atan2(z - 216, x + 24), 3, 44, 22, -Math.PI * 0.5, 2.8);
    }
    // river valley between the peaks running north to the falls
    const valley = Math.exp(-Math.pow((x + 2) / 5.5, 2)) * smoothstep(232, 200, z) * 5.5;
    h = beachLand(w.m) + mask * (plateau + peak1 + peak2 - valley);
  }
  return { h, mm: footM(w.m, 22, 18), rootK: 1.35 };
}

function islet(id: IsleId, seed: number, peak: number, rough: number, shelfW = 11, shelfD = 13) {
  const I = CHART[id];
  return (x: number, z: number): IsleSample => {
    const w = warped(x, z, I.x, I.z, I.r, 0.2, seed);
    if (w.m < -40) return OUT;
    const h = w.m <= 0 ? shore(-w.m, shelfW, shelfD) : beachLand(w.m) + smoothstep(2, I.r * 0.8, w.m) * peak * (1 - rough + rough * 1.6 * ridged(x / 7, z / 7, 3, seed));
    return { h, mm: footM(w.m, shelfW, shelfD), rootK: 1.0 };
  };
}

/** Last Light, with a way up from its south beach to the bell (its sides stand at 55 degrees all round). */
const lastlightRock = islet('lastlight', 131, 6, 0.3);
function lastlight(x: number, z: number): IsleSample {
  const s = lastlightRock(x, z), a = z - CHART.lastlight.z, k = 1 - smoothstep(1.6, 4, Math.abs(x - CHART.lastlight.x + 2));
  if (k > 0 && a > 0 && a < 14) s.h = lerp(s.h, 6.9 - 0.69 * Math.max(0, a - 2), k * smoothstep(0, 2, a) * (1 - smoothstep(11, 14, a)));
  return s;
}

const ISLE_FNS: ((x: number, z: number) => IsleSample)[] = [
  driftwood, sands, wreck, stiltwick, lighthouse, shoals, port, skull, ember, atoll, mossback,
  islet('stormwatch', 111, 9, 0.5),
  islet('teeth', 121, 15, 0.85),
  lastlight,
  islet('hermit', 141, 4.5, 0.25, 16, 10),
  islet('turtle', 151, 4.5, 0.2),
  islet('twinpalms', 161, 1.4, 0.1, 14, 8),
];

const NO_MOVE = [0, 0] as const;
const ISLE_MOVES = ISLE_LIST.map((i) => moveOf(i.id as IsleId));

export interface UpperSample { h: number; root: number; isle: number }

/** Raw (unbaked) upper-world sample. */
export function upperRaw(x: number, z: number, out: UpperSample): UpperSample {
  let h = NO_ROCK, isle = -1, rootDepth = 0;
  for (let i = 0; i < ISLE_FNS.length; i++) {
    const I = ISLE_LIST[i];
    const reach = I.r + 75;
    const dx = x - I.x, dz = z - I.z;
    if (dx * dx + dz * dz > reach * reach) continue;
    const [mx, mz] = ISLE_MOVES[i], cx = x - mx, cz = z - mz;
    const s = ISLE_FNS[i](cx, cz);
    if (s.h > h) { h = s.h; isle = i; }
    if (s.mm > 0) {
      const spikes = 0.55 + 0.45 * fbm(cx / 9, cz / 9, 3, 200 + i) + 0.5 * Math.max(0, ridged(cx / 6, cz / 6, 2, 300 + i) - 0.55);
      const cap = I.r * 1.4;
      const dep = s.rootK * 50 * Math.pow(Math.min(s.mm / cap, 1), 0.8) * Math.min(spikes, 1.2);
      if (dep > rootDepth) rootDepth = dep;
    }
  }
  out.h = Math.max(h, NO_ROCK);
  out.isle = isle;
  out.root = CEIL - rootDepth;
  return out;
}

// ---- The Dry Deep -----------------------------------------------------------

function mesa(d: number, rTop: number, yTop: number, slope: number): number {
  return yTop - Math.max(0, d - rTop) * slope;
}

/** True where the sea runs all the way down to the lower terrain (the trench massif). */
export function inTrenchMassif(x: number, z: number): boolean {
  const dx = (x - TRENCH.x) / (TRENCH.rx - 2), dz = (z - TRENCH.z) / (TRENCH.rz - 2);
  return dx * dx + dz * dz < 1;
}

/** Scattered rock spires: one jittered cone per 34 m cell. */
function spires(x: number, z: number): number {
  const S = 34;
  const cx = Math.floor(x / S), cz = Math.floor(z / S);
  let h = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const gx = cx + i, gz = cz + j;
    if (hash2(gx, gz, 501) < 0.45) continue;
    const px = (gx + 0.2 + 0.6 * hash2(gx, gz, 502)) * S, pz = (gz + 0.2 + 0.6 * hash2(gx, gz, 503)) * S;
    const rad = 5 + 9 * hash2(gx, gz, 504), top = 18 + 70 * Math.pow(hash2(gx, gz, 505), 1.6);
    const t = saturate(1 - Math.hypot(x - px, z - pz) / rad);
    h = Math.max(h, top * Math.pow(t, 0.75));
  }
  return h;
}

export function lowerRaw(x: number, z: number): number {
  let h = -200 + 30 * fbm(x / 130, z / 130, 4, 400) + 8 * fbm(x / 36, z / 36, 3, 410) + 1.2 * vnoise(x / 7, z / 7, 420);
  // long fault canyons winding between places
  const wx = x + 40 * fbm(x / 90, z / 90, 2, 431), wz = z + 40 * fbm(x / 90 + 9, z / 90 - 4, 2, 432);
  const fault = Math.abs(fbm(wx / 150 + 3.3, wz / 150 - 1.2, 2, 430));
  h -= 18 * (1 - smoothstep(0.0, 0.07, fault));
  // spire fields toward the corners and edges
  h += spires(x, z) * smoothstep(110, 200, Math.max(Math.abs(x), Math.abs(z)) + 50 * vnoise(x / 70, z / 70, 445));

  // Lanternroot hill
  h = smax(h, mesa(Math.hypot(x + 80, z - 95), 26, -168, 0.9), 6);
  // Maelstrom Keep mesa
  h = smax(h, mesa(Math.hypot(x - MAELSTROM.x, z - MAELSTROM.z), 31, MAELSTROM.floorY, 3.2), 4);
  // Throne amphitheatre: bowl with terraces
  {
    const d = Math.hypot(x - THRONE.x, z - THRONE.z);
    if (d < 95) {
      const out = Math.max(0, d - THRONE.rArena) / 6;
      // (a ring's step is 3.5 m and a jump is 2.8: four ramps, 6 m wide, go up through them, or the bowl is a pit)
      let cut = 0;
      for (const a of THRONE_RAMPS) if (x * Math.sin(a) + z * Math.cos(a) > 0) cut = Math.max(cut, 1 - smoothstep(3, 6, Math.abs(x * Math.cos(a) - z * Math.sin(a))));
      const bowl = THRONE.floorY + Math.min(lerp(Math.floor(out), out, cut) * 3.5, 21);
      h = lerp(bowl, h, smoothstep(72, 95, d));
    }
  }
  // Anglers' Hollow basin
  h -= bump(x, z, -195, 195, 60, 36);
  // Stormglass Quarry terraces
  {
    const d = Math.hypot(x - 200, z + 205);
    if (d < 60) {
      // (5 m a terrace is more than a jump: on the south side the carters' ramp, 6 m wide, cuts up through them to the land outside)
      const cut = z > -205 ? 1 - smoothstep(3, 6, Math.abs(x - 200)) : 0;
      h = lerp(lerp(-226 + Math.floor(d / 9) * 5, -226 + Math.max(0, d - 4.5) * (5 / 9), cut), h, smoothstep(40, 60, d));
    }
  }
  // Glasswater pools
  h -= bump(x, z, -150, -20, 22, 7) + bump(x, z, -168, -44, 14, 5) + bump(x, z, -128, -2, 12, 4);
  // Shell dunes
  {
    const k = smoothstep(75, 45, Math.hypot(x + 15, z - 170));
    h += k * 5 * Math.sin((x + z * 0.6) / 9 + 2 * vnoise(x / 30, z / 30, 450));
  }
  // The Bonefields' near bank (gap list r3: "a near ridge hides the rib feet"): on the side toward the lens
  // over the bowl (north-east, toward (122, 6)) the land is cut down to broad treads that step up from the bowl's
  // floor, 2.2 m a step over a riser 5.6 m deep, at most some 30 degrees, so the floor runs open from the lens to the ribs
  {
    const dx = x - 75, dz = z - 60, r = Math.hypot(dx, dz);
    if (r > 24 && r < 96) {
      const w = smoothstep(0.3, 0.7, (dx * 0.65 - dz * 0.76) / r) * (1 - smoothstep(80, 96, r));
      if (w > 0) {
        const s = (r - 30 + 1.5 * vnoise(x / 11, z / 11, 455)) / 7.5, k = Math.floor(s), f = s - k;
        const ty = -214 + 2.2 * (Math.max(0, k) + (s > 0 ? smoothstep(0.25, 1, f) : 0));
        h = lerp(h, Math.min(h, ty), w);
      }
    }
  }
  // The trench massif: a mountain through the ceiling with a slot canyon full of sea
  {
    const ex = (x - TRENCH.x) / TRENCH.rx, ez = (z - TRENCH.z) / TRENCH.rz;
    const e = Math.hypot(ex, ez);
    if (e < 2.2) {
      const dOut = (e - 1) * Math.min(TRENCH.rx, TRENCH.rz);
      let top = TRENCH.topY + 6 * fbm(x / 22, z / 22, 3, 460) - 3;
      top = mesa(dOut, 0, top, 5.5);
      h = smax(h, top, 5);
      // slot canyon along x, widening into the palace chamber
      const along = saturate((x - (TRENCH.x - 58)) / 116);
      const halfW = 9 + 5 * vnoise(x / 17, 0, 470) + bump(x, z, 165, 165, 34, 16);
      const off = Math.abs(z - TRENCH.z - 6 * Math.sin((x - TRENCH.x) / 21));
      const ends = smoothstep(0, 0.1, along) * smoothstep(1, 0.9, along);
      const k = Math.pow(saturate(off / Math.max(halfW, 1)), 3.2);
      const slot = lerp(TRENCH.floorY + 3 * vnoise(x / 8, z / 8, 475), TRENCH.topY + 8, k);
      if (ends > 0 && off < halfW * 1.25) h = Math.min(h, lerp(h, slot, ends));
    }
  }
  return clamp(h, DEEP_BOTTOM, CEIL + 60);
}

// ---- Baked grids --------------------------------------------------------------

/** Nearest point of a trail's line to (x, z): its distance across the ground, the line's height there and how far along. */
export function trailAt(line: readonly (readonly [number, number, number])[], x: number, z: number): { d: number; y: number; s: number } {
  let bd = Infinity, by = 0, bs = 0, acc = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az, ay] = line[i], [bx, bz, byy] = line[i + 1];
    const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz, l = Math.sqrt(l2);
    const t = l2 > 0 ? saturate(((x - ax) * vx + (z - az) * vz) / l2) : 0;
    const d = Math.hypot(x - ax - vx * t, z - az - vz * t);
    if (d < bd) { bd = d; by = ay + (byy - ay) * t; bs = acc + t * l; }
    acc += l;
  }
  return { d: bd, y: by, s: bs };
}

/**
 * Height of the faceted roughness at a vertex whose land rises `g` (|dh/dx| + |dh/dz| over 1 m):
 * `flat` on level ground, fading on a walkable hill so a facet never tips past the 50 degrees the
 * feet climb, and growing by `cliff` per unit of rise where the land is a cliff anyway.
 */
export function roughAmp(g: number, flat: number, cliff: number): number {
  const walk = 1 - smoothstep(1.15, 1.6, g);
  return lerp(flat + Math.min(g, 2.2) * cliff, flat * (1 - 0.6 * smoothstep(0.3, 1.1, g)), walk);
}

export class Terrain {
  readonly n = GRID_N;
  readonly cell = CELL;
  readonly origin = -EXTENT;
  /** upper heights; rock exists where > CEIL */
  readonly upper = new Float32Array(GRID_N * GRID_N);
  /** underside (root) y of the upper rock; == CEIL where none */
  readonly root = new Float32Array(GRID_N * GRID_N);
  readonly isle = new Int8Array(GRID_N * GRID_N);
  readonly lower = new Float32Array(GRID_N * GRID_N);

  constructor() {
    const s: UpperSample = { h: 0, root: 0, isle: -1 }, s2: UpperSample = { h: 0, root: 0, isle: -1 };
    const n = this.n;
    for (let j = 0; j < n; j++) {
      const z = this.origin + j * CELL;
      for (let i = 0; i < n; i++) {
        const x = this.origin + i * CELL;
        upperRaw(x, z, s);
        let hu = s.h, hl = lowerRaw(x, z);
        // faceted roughness: more on cliffs, a little on land, and on a hill a player walks up (to 45
        // degrees) only so little that no facet tips past what the feet climb (snagwalk.ts audits it)
        if (hu > 2.6) {
          const g = Math.abs(upperRaw(x + 1, z, s2).h - hu) + Math.abs(upperRaw(x, z + 1, s2).h - hu);
          const [mx, mz] = s.isle >= 0 ? ISLE_MOVES[s.isle] : NO_MOVE; // (the same facets wherever the island stands)
          hu += (hash2(i - mx / CELL, j - mz / CELL, 601) - 0.5) * roughAmp(g, 0.3, 0.9);
        }
        {
          const g = Math.abs(lowerRaw(x + 1, z) - hl) + Math.abs(lowerRaw(x, z + 1) - hl);
          hl += (hash2(i, j, 602) - 0.5) * roughAmp(g, 0.5, 0.5);
        }
        for (const p of PADS) {
          const d = Math.hypot(x - p.x, z - p.z);
          if (d > p.r + p.blend) continue;
          const k = 1 - smoothstep(p.r, p.r + p.blend, d);
          if (p.layer === 'upper') hu = lerp(hu, p.y, k); else hl = lerp(hl, p.y, k);
        }
        const k = j * n + i;
        this.upper[k] = hu;
        this.root[k] = hu > CEIL ? Math.max(Math.min(s.root, CEIL), hl + 12) : CEIL;
        this.isle[k] = s.isle;
        this.lower[k] = hl;
      }
    }
    for (const t of TRAILS) this.cutTrail(t);
  }

  /** The line of a trail with every y filled in (a missing y is the land's own height there). */
  trailLine(t: TrailDef): [number, number, number][] {
    return t.pts.map(([x, z, y]) => [x, z, y ?? this.sample(this.upper, x, z)]);
  }

  /** Grade the upper land along a trail (after the pads: a trail may climb out of one). */
  private cutTrail(t: TrailDef): void {
    const line = this.trailLine(t), n = this.n, reach = t.w + t.blend;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of line) { x0 = Math.min(x0, x - reach); x1 = Math.max(x1, x + reach); z0 = Math.min(z0, z - reach); z1 = Math.max(z1, z + reach); }
    const i0 = Math.max(0, Math.floor((x0 - this.origin) / CELL)), i1 = Math.min(n - 1, Math.ceil((x1 - this.origin) / CELL));
    const j0 = Math.max(0, Math.floor((z0 - this.origin) / CELL)), j1 = Math.min(n - 1, Math.ceil((z1 - this.origin) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = this.origin + i * CELL, z = this.origin + j * CELL;
      const at = trailAt(line, x, z);
      if (at.d > reach) continue;
      const k = j * n + i, w = 1 - smoothstep(t.w, reach, at.d);
      this.upper[k] = lerp(this.upper[k], at.y, w);
    }
  }

  private sample(grid: Float32Array, x: number, z: number): number {
    const n = this.n;
    const fx = clamp((x - this.origin) / CELL, 0, n - 1.001);
    const fz = clamp((z - this.origin) / CELL, 0, n - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const tx = fx - ix, tz = fz - iz;
    const k = iz * n + ix;
    let h00 = grid[k], h10 = grid[k + 1], h01 = grid[k + n], h11 = grid[k + n + 1];
    if (grid === this.upper) { h00 = Math.max(h00, CEIL); h10 = Math.max(h10, CEIL); h01 = Math.max(h01, CEIL); h11 = Math.max(h11, CEIL); }
    // triangle-exact: each cell is split along its flatter diagonal, matching the render mesh
    if (Math.abs(h00 - h11) <= Math.abs(h10 - h01)) {
      if (tx > tz) return h00 + (h10 - h00) * tx + (h11 - h10) * tz;
      return h00 + (h11 - h01) * tx + (h01 - h00) * tz;
    }
    if (tx + tz < 1) return h00 + (h10 - h00) * tx + (h01 - h00) * tz;
    return h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
  }

  /** Upper-world rock height, or -Infinity where there is only sea. */
  upperAt(x: number, z: number): number {
    const h = this.sample(this.upper, x, z);
    return h > CEIL ? h : -Infinity;
  }
  /** Upper height without the no-rock cutoff (for shaders / depth maps). */
  upperRawAt(x: number, z: number): number { return this.sample(this.upper, x, z); }
  rootAt(x: number, z: number): number { return this.sample(this.root, x, z); }
  lowerAt(x: number, z: number): number { return this.sample(this.lower, x, z); }

  isleAt(x: number, z: number): number {
    const n = this.n;
    const ix = clamp(Math.round((x - this.origin) / CELL), 0, n - 1);
    const iz = clamp(Math.round((z - this.origin) / CELL), 0, n - 1);
    return this.isle[iz * n + ix];
  }

  /** Highest ground at or below y (+1.5 m step tolerance). */
  groundAt(x: number, z: number, y: number): number {
    const u = this.upperAt(x, z);
    if (u > -Infinity && y > u - 1.5) return u;
    return this.lowerAt(x, z);
  }

  /** Surface normal of the layer under y (unnormalised y-up gradient form). */
  slopeAt(x: number, z: number, y: number): number {
    const e = 1.0;
    const hx = this.groundAt(x + e, z, y) - this.groundAt(x - e, z, y);
    const hz = this.groundAt(x, z + e, y) - this.groundAt(x, z - e, y);
    return Math.hypot(hx, hz) / (2 * e);
  }
}

let shared: Terrain | null = null;
export function getTerrain(): Terrain {
  return (shared ??= new Terrain());
}
