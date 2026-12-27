// A cliff as beds of stone (V3 plan 5.1 item 5, tried at Port Barnacle). The kit's runs were laid piece by piece on
// a face, so a cliff was a heap of chiselled lumps with no line through it. Here the rock is one skin, drawn from
// the land alone: the land's contours are traced every bed's height, and each contour is stood up as a wall of
// broad flat planes, leaned back, with a worn lip and a ledge behind it. So a cliff has long level lines, clear
// upright planes and a lit top edge, whatever shape the island has.
//
// Pure: positions, normals and colours from the ground function. No way up is changed: a wall
// stands proud only where the land behind it rises over 50 degrees (nobody walks or climbs there but by the marked
// ways, which it keeps clear of), and there it is solid; on a slope a body can walk it lies back along the land.

export interface BedIsle {
  /** middle of the island and how far out faces are looked for */
  x: number; z: number; reach: number;
  rock: number[];
  /** true where rock may stand */
  open: (x: number, z: number) => boolean;
}
type G = (x: number, z: number) => number;
type P3 = [number, number, number];
export interface BedMesh {
  pos: number[]; nor: number[]; col: number[];
  /** each plane of wall: its foot and top mid points and the way it looks (tests; plants on the ledges) */
  faces: { x: number; z: number; y0: number; y1: number; nx: number; nz: number; w: number; /** how deep the ledge behind it is */ ledge: number;
    /** a wall no body walks up is solid: its foot, its top edge, and the back of its ledge above and below (three numbers each, in pairs along it) */ solid: P3[] | null }[];
}

/** 0x7cc24c, linear */
const TURF: P3 = [0.202, 0.539, 0.072];
const hash = (a: number, b: number, c: number): number => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
/** the way the painted light comes from, round the compass (cliffRocks.ts PAINT) */
const LIGHT = [-0.8, 0.6];
/** the least a face rises to be dressed, the slope it needs (tan 39 degrees), and the slope no body walks (tan 50) */
const MIN_RISE = 2.4, MIN_TOP = 1.5, STEEP = 0.8, WALK = 1.19;
/** bed heights, foot to top, over and over: no two neighbours alike */
export const BEDS = [3.6, 4.6, 3.1, 5.0];
export const LOW = -1.6;

/** contours of `H` (w by w, one metre apart) at `lv` as chains of points in grid units, high ground on the left */
export function contours(H: Float32Array, w: number, lv: number): [number, number][][] {
  const next = new Map<number, { to: number; p: [number, number] }>(), into = new Set<number>();
  // an edge of the grid is named by its lower corner and its way (0 along x, 1 along z)
  const edge = (i: number, j: number, d: number): number => (j * w + i) * 2 + d;
  const at = (i: number, j: number): number => H[j * w + i];
  const cut = (i: number, j: number, d: number): [number, number] => { const a = at(i, j), b = d ? at(i, j + 1) : at(i + 1, j), t = (lv - a) / (b - a); return d ? [i, j + t] : [i + t, j]; };
  for (let j = 0; j < w - 1; j++) for (let i = 0; i < w - 1; i++) {
    // corners in turn round the cell: (0,0) (1,0) (1,1) (0,1); its edges in the same turn
    const c = [at(i, j) > lv, at(i + 1, j) > lv, at(i + 1, j + 1) > lv, at(i, j + 1) > lv];
    const E: [number, number, number][] = [[i, j, 0], [i + 1, j, 1], [i, j + 1, 0], [i, j, 1]];
    const ins: number[] = [], outs: number[] = [];
    for (let e = 0; e < 4; e++) { const a = c[e], b = c[(e + 1) % 4]; if (a && !b) outs.push(e); else if (!a && b) ins.push(e); }
    for (let k = 0; k < ins.length; k++) {
      const a = E[ins[k]], b = E[outs[k]], ka = edge(...a), kb = edge(...b);
      next.set(ka, { to: kb, p: cut(...a) }); into.add(kb);
    }
  }
  const out: [number, number][][] = [], seen = new Set<number>();
  const walk = (k0: number): void => {
    const line: [number, number][] = [];
    let k = k0;
    while (!seen.has(k) && next.has(k)) { seen.add(k); const n = next.get(k)!; line.push(n.p); k = n.to; }
    if (k === k0 && line.length > 3) line.push(line[0]);
    if (line.length > 3) out.push(line);
  };
  for (const k of next.keys()) if (!into.has(k)) walk(k);
  for (const k of next.keys()) if (!seen.has(k)) walk(k);
  return out;
}

/** a corner of a contour: where it is, the way down the hill, how far back the land takes to climb the bed, how high it gets, whether rock may stand there */
export interface Corner { x: number; z: number; ux: number; uz: number; run: number; top: number; ok: boolean }
/** one contour of one bed as the walls are laid on it: its corners, and how far each wall's corner stands out from the land */
export interface BedRun { y0: number; bed: number; seed: number; C: Corner[]; P: number[]; /** a corner a body can walk up: its wall lies back along the land */ lie: (c: Corner) => boolean }

/** The solid walls of an island's cliffs (what a body, a boat and the lens meet), and with `onRun` the lines they stand on, for the skin drawn inside them (cliffSkin.ts). */
export function bedPlan(g: G, isle: BedIsle, onRun?: (r: BedRun) => void): BedMesh {
  const n = Math.ceil(isle.reach) + 2, w = 2 * n + 1, H = new Float32Array(w * w);
  let peak = 0;
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { H[j * w + i] = g(isle.x + i - n, isle.z + j - n); peak = Math.max(peak, H[j * w + i]); }
  const m: BedMesh = { pos: [], nor: [], col: [], faces: [] };
  const tint = isle.rock.map((h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))));
  const quad = (a: P3, b: P3, c: P3, d: P3, na: P3, nb: P3, nc: P3, nd: P3, ca: P3, cb: P3, cc: P3, cd: P3): void => {
    for (const [p, q, k] of [[a, na, ca], [b, nb, cb], [c, nc, cc], [a, na, ca], [c, nc, cc], [d, nd, cd]] as [P3, P3, P3][]) { m.pos.push(...p); m.nor.push(...q); m.col.push(...k); }
  };
  const norm = (x: number, y: number, z: number): P3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  let y0 = LOW;
  for (let bed = 0; y0 < peak - MIN_TOP; bed++) {
    const y1 = y0 + BEDS[bed % BEDS.length];
    for (const raw of contours(H, w, y0)) {
      // the contour, smoothed (the land's grid is 2 m) and walked in even steps
      let L = raw.map(([i, j]): [number, number] => [isle.x + i - n, isle.z + j - n]);
      for (let k = 0; k < 3; k++) L = L.map((p, i) => (i === 0 || i === L.length - 1 ? p : [(L[i - 1][0] + 2 * p[0] + L[i + 1][0]) / 4, (L[i - 1][1] + 2 * p[1] + L[i + 1][1]) / 4]));
      const S = [0];
      for (let i = 1; i < L.length; i++) S.push(S[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
      const len = S[S.length - 1];
      if (len < 3) continue;
      const on = (s: number): [number, number] => { let i = 1; while (i < S.length - 1 && S[i] < s) i++; const t = (s - S[i - 1]) / Math.max(1e-6, S[i] - S[i - 1]); return [L[i - 1][0] + (L[i][0] - L[i - 1][0]) * t, L[i - 1][1] + (L[i][1] - L[i - 1][1]) * t]; };
      // corners: where one plane of the wall ends and the next begins, 2.6 to 6.4 m apart
      // (chances are drawn from where a thing is on its island, so an island that moves takes its cliffs along)
      const seed = Math.round((L[0][0] - isle.x) * 7 + (L[0][1] - isle.z) * 13) + bed * 101, C: Corner[] = [];
      for (let s = 0, k = 0; ; k++) {
        const e = Math.min(s, len), [x, z] = on(e), [ax, az] = on(Math.max(0, e - 1.6)), [bx, bz] = on(Math.min(len, e + 1.6));
        // (high ground lies to the left of the walk: down the hill is to its right)
        const tl = Math.hypot(bx - ax, bz - az) || 1, ux = -(bz - az) / tl, uz = (bx - ax) / tl;
        const down = g(x + ux, z + uz) < g(x - ux, z - uz) ? 1 : -1, dx = ux * down, dz = uz * down;
        // how far back the land takes to climb this bed, and how high it gets if it stops short of it
        let run = 0, top = y0, best = y0, bestAt = 0;
        for (let t = 0.25; t <= 6.5; t += 0.25) { const h = g(x - dx * t, z - dz * t); if (h > best + 0.02) { best = h; bestAt = t; } if (h >= y1) break;
          // (over the brow: the ground goes on rising a little, and is no face)
          if (t >= 1.5 && h - y0 > MIN_TOP && h - g(x - dx * (t - 0.75), z - dz * (t - 0.75)) < 0.45) break; }
        top = Math.min(best, y1); run = bestAt;
        const ok = top - y0 >= (y0 > 1 ? MIN_TOP : MIN_RISE) && (top - y0) / Math.max(run, 0.5) >= STEEP && isle.open(x, z) && isle.open(x - dx * run, z - dz * run) && top > 1.6;
        C.push({ x, z, ux: dx, uz: dz, run, top, ok });
        if (e >= len) break;
        s = e + 2.6 + 3.8 * hash(seed, k, 1);
        if (len - s < 1.8) s = len;
      }
      // each corner stands a little proud of the land, the same for the two planes that meet there: by chance, and as
      // far as the land between two corners bellies out past the plane from one to the other
      // (where a body can walk, up to 50 degrees, the wall lies back almost along the land: bold planes, and feet
      // that sink to the shin at most)
      const lie = (c: Corner): boolean => (c.top - y0) / Math.max(c.run, 0.5) < WALK;
      const P = C.map((c) => (0.12 + 0.4 * hash(Math.round((c.x - isle.x) * 4), Math.round((c.z - isle.z) * 4), 2)) * (lie(c) ? 0.25 : 1));
      const backOf = (a: Corner, b: Corner, rise: number): number => (lie(a) || lie(b) ? 0.9 * Math.min(a.run, b.run) : Math.min(0.62 * Math.min(a.run, b.run), rise * 0.5) + 0.05);
      const need = C.map(() => 0);
      for (let k = 0; k < C.length - 1; k++) {
        const a = C[k], b = C[k + 1];
        if (!a.ok || !b.ok) continue;
        const rise = Math.min(a.top, b.top) - y0, back = backOf(a, b, rise), ux = (a.ux + b.ux) / 2, uz = (a.uz + b.uz) / 2;
        let out = 0;
        for (const u of [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95]) for (const v of [0, 0.22, 0.45, 0.8]) {
          const x = a.x + (b.x - a.x) * u - ux * back * v, z = a.z + (b.z - a.z) * u - uz * back * v, y = y0 + rise * v;
          while (out < 1.9 && g(x + ux * out, z + uz * out) > y - 0.18) out += 0.1;
        }
        const cap = lie(a) || lie(b) ? 0.4 : 1.9;
        for (const c of [k, k + 1]) need[c] = Math.max(need[c], Math.min(out, cap));
      }
      for (let k = 0; k < C.length; k++) P[k] += need[k];
      onRun?.({ y0, bed, seed, C, P, lie });
      for (let k = 0; k < C.length - 1; k++) {
        const a = C[k], b = C[k + 1];
        if (!a.ok || !b.ok) continue;
        const wide = Math.hypot(b.x - a.x, b.z - a.z);
        if (wide < 0.8) continue;
        const nx0 = a.ux + b.ux, nz0 = a.uz + b.uz, nl = Math.hypot(nx0, nz0);
        if (nl < 0.8) continue;
        // the plane looks square to its own chord, down the hill
        let nx = -(b.z - a.z) / wide, nz = (b.x - a.x) / wide;
        if (nx * nx0 + nz * nz0 < 0) { nx = -nx; nz = -nz; }
        const pa = P[k], pb = P[k + 1], top = Math.min(a.top, b.top) - 0.05 - 0.25 * hash(seed, k, 3);
        const rise = top - y0, back = backOf(a, b, rise), soft = lie(a) || lie(b);
        // the end of a run turns back into the land instead of stopping in the air
        const endA = k === 0 || !C[k - 1].ok ? 1 : 0, endB = k === C.length - 2 || !C[k + 2].ok ? 1 : 0;
        const foot = (c: Corner, p: number): P3 => { const x = c.x + c.ux * p, z = c.z + c.uz * p; return [x, Math.min(y0 - 0.7, g(x, z) - 0.35), z]; };
        const at = (c: Corner, p: number, y: number, inn: number): P3 => [c.x + c.ux * (p - inn), y, c.z + c.uz * (p - inn)];
        const mix = (p: P3, q: P3, t: number): P3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
        const lip = Math.min(0.42, rise * 0.14);
        const f0 = foot(a, pa), f1 = foot(b, pb), t0 = at(a, pa, top - lip, back), t1 = at(b, pb, top - lip, back);
        const l0 = at(a, pa, top, back + lip * 0.9), l1 = at(b, pb, top, back + lip * 0.9);
        const deep = Math.max(a.run, b.run) + 0.9, i0 = at(a, 0, top - 0.05, deep), i1 = at(b, 0, top - 0.05, deep);
        const nf = norm(nx, back / Math.max(rise, 0.5), nz), nt = norm(nx * 0.7, 0.9, nz * 0.7), nu = norm(nx * 0.12, 1, nz * 0.12);
        // painted planes: three tones by the way a plane looks round the compass, a tone off its neighbour besides
        const side = nx * LIGHT[0] + nz * LIGHT[1], tone = (side < -0.25 ? 0.72 : side < 0.35 ? 0.88 : 1.0) * (0.95 + 0.08 * hash(seed, k, 4));
        const tc = tint[(bed + Math.floor(hash(seed, k, 5) * 2)) % tint.length];
        const shade = (q: number): P3 => [Math.min(1, tc[0] * q), Math.min(1, tc[1] * q * (q < 0.8 ? 0.97 : 1)), Math.min(1, tc[2] * q * (q < 0.8 ? 1.05 : 0.98))];
        const cFoot = shade(tone * 0.8), cMid = shade(tone), cLip = shade(Math.min(1.12, tone * 1.16)), cTop = y0 > 3 && hash(seed, k, 6) < 0.55 ? TURF : shade(1.02); // (turf has taken some of the higher ledges)
        // worn corners: the last hand's breadth of each plane turns toward its neighbour
        const bev = Math.min(0.16, 0.42 / wide), turn = (c: Corner): P3 => norm(c.ux, nf[1], c.uz);
        const cuts = [0, bev, 1 - bev, 1], N = [endA ? nf : turn(a), nf, nf, endB ? nf : turn(b)];
        for (let q = 0; q < 3; q++) {
          const u = cuts[q], v = cuts[q + 1], half = 0.45;
          const A = mix(f0, f1, u), B = mix(f0, f1, v), D = mix(t0, t1, u), Cc = mix(t0, t1, v), Am = mix(A, D, half), Bm = mix(B, Cc, half);
          quad(A, B, Bm, Am, N[q], N[q + 1], N[q + 1], N[q], cFoot, cFoot, cMid, cMid);
          quad(Am, Bm, Cc, D, N[q], N[q + 1], N[q + 1], N[q], cMid, cMid, cMid, cMid);
        }
        quad(t0, t1, l1, l0, nt, nt, nt, nt, cLip, cLip, cLip, cLip);
        quad(l0, l1, i1, i0, nu, nu, nu, nu, cTop, cTop, cTop, cTop);
        // the step beside a plane whose neighbour stands lower or ends: its cheek
        const cheek = (f: P3, t: P3, l: P3, i: P3, c: Corner, o: Corner): void => {
          const s = Math.hypot(c.x - o.x, c.z - o.z) || 1, cn = norm((c.x - o.x) / s, 0.1, (c.z - o.z) / s), dk = shade(tone * 0.74), low: P3 = [i[0], f[1], i[2]];
          for (const tri of [[f, t, low], [t, l, i], [t, i, low]] as P3[][]) for (const p of tri) { m.pos.push(...p); m.nor.push(...cn); m.col.push(...dk); }
        };
        cheek(f0, t0, l0, i0, a, b); cheek(f1, t1, l1, i1, b, a);
        m.faces.push({ x: (f0[0] + f1[0]) / 2, z: (f0[2] + f1[2]) / 2, y0: Math.max(y0, f0[1]), y1: top, nx, nz, w: wide, ledge: deep - back - 0.9,
          solid: soft ? null : [f0, f1, t0, t1, i0, i1, [i0[0], f0[1], i0[2]], [i1[0], f1[1], i1[2]]] });
      }
    }
    y0 = y1;
  }
  // wind every triangle the way its normal looks
  for (let k = 0; k < m.pos.length; k += 9) {
    const P = m.pos, ex = P[k + 3] - P[k], ey = P[k + 4] - P[k + 1], ez = P[k + 5] - P[k + 2], fx = P[k + 6] - P[k], fy = P[k + 7] - P[k + 1], fz = P[k + 8] - P[k + 2];
    if ((ey * fz - ez * fy) * m.nor[k] + (ez * fx - ex * fz) * m.nor[k + 1] + (ex * fy - ey * fx) * m.nor[k + 2] >= 0) continue;
    for (const A of [m.pos, m.nor, m.col]) for (let c = 0; c < 3; c++) { const t = A[k + 3 + c]; A[k + 3 + c] = A[k + 6 + c]; A[k + 6 + c] = t; }
  }
  return m;
}
