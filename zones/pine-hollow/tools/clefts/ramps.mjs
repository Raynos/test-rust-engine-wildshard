// node ramps.mjs BASE.solid spots.json OUT.json [RADIUS] [SLOPE] [REACH_OUT] [TUNE.json], CAP=0.4: the feet at most so high over the rock one sees.
// Where somebody fits today the floor rises only as far as they still fit, so no way is shut (KEEP=0: it may be, and TUNE's `shut` names spots where it may).
// TUNE's `open` lists ways, x, y, z to x, y, z, along which people's floor isn't raised at all: whatever `ways.py` finds shut goes there,
// and into `bare` what is still shut then: no stone at all within 0.9 m of it, or within the seventh number: smooth unseen stone in the clefts by the listed places.
// Columns of 0.1 m; each column's air is cut into stretches where a body has room, with the lowest height of its feet. A wide body (RADIUS) goes over the
// window from its edge inwards: each stretch gets the lowest floor from which it walks out over ground no steeper than SLOPE. Real people (0.3 m) stay
// allowed wherever they come today, but within REACH_OUT metres of a held place their floor rises, 0.8 m a metre, up to CAP. Stone fills what neither touches.
// OUT: { "spot 0": [[x0, z0, x1, z1, y00, y10, y01, y11], ...] }: flat pieces, y by corner (x, z). Pieces don't join exactly: gaps under 4 cm.
// OUT with .full.json: the columns that are stone up to the roof, x, z, from, to; only their sides are laid.
import { readFileSync, writeFileSync } from 'node:fs'; import { open } from './solids.mjs';
const [, , base, spotsFile, to, rad = '0.5', slope = '0.8', far = '1.6', tune] = process.argv, G = 0.1, S = +slope, D = +far, UP = 0.8, CAP = +(process.env.CAP ?? 0.4), KEEP = process.env.KEEP !== '0', TALL = 1.8, OFF = 0.04, HOP = 1.1;
const { only, from, radius = {}, away = {}, cap = {}, shut: shutAt = [], open: ways = [], bare = [] } = tune ? JSON.parse(readFileSync(tune, 'utf8')) : {}, solid = open(base), spots = JSON.parse(readFileSync(spotsFile, 'utf8')), out = from ? JSON.parse(readFileSync(from, 'utf8')) : {};
const reach = (R) => { const w = Math.ceil(R / G), o = []; for (let v = -w; v <= w; v++) for (let u = -w; u <= w; u++) { const d = Math.hypot(u, v) * G; if (d <= R + 1e-6) o.push([u, v, R - Math.sqrt(Math.max(0, R * R - d * d))]); } return o; };
/** Within half a metre of a way that has to stay open: from x, y, z to x, y, z. */
const along = ([a, b, c, d, e, f], x, y, z, wide = 0.5) => { const u = d - a, v = f - c, t = Math.max(0, Math.min(1, ((x - a) * u + (z - c) * v) / (u * u + v * v || 1))); return Math.hypot(a + u * t - x, c + v * t - z) < wide && Math.abs(b + (e - b) * t - y) < 0.8; };
const cut = (poly, axis, at, side) => { const o = []; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], a = (p[axis] - at) * side, b = (q[axis] - at) * side; if (a >= 0) o.push(p); if (a > 0 && b < 0 || a < 0 && b > 0) { const t = a / (a - b); o.push(p.map((x, k) => x + (q[k] - x) * t)); } } return o; };
let all = 0, m2all = 0; const FULL = (f) => f.replace(/json$/, 'full.json'), fulls = from ? JSON.parse(readFileSync(FULL(from), 'utf8')) : {};
spots.forEach((places, num) => {
  if (only && !only.includes(num)) return; delete out[`spot ${num}`];
  const lo = [0, 1, 2].map((k) => Math.min(...places.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...places.map((p) => p[k]))), cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2, half = Math.ceil((Math.max(hi[0] - lo[0], hi[2] - lo[2]) / 2 + 7) * 10) / 10, N = Math.round(2 * half / G);
  const x0 = cx - half, z0 = cz - half, spans = Array.from({ length: N * N }, () => []);
  for (const { t } of solid.near(cx, (lo[1] + hi[1]) / 2, cz, Math.max(half + 1, 60))) {
    const poly = t.map((v) => [(v[0] - x0) / G, v[1], (v[2] - z0) / G]), j0 = Math.max(0, Math.floor(Math.min(...poly.map((v) => v[2])))), j1 = Math.min(N - 1, Math.floor(Math.max(...poly.map((v) => v[2]))));
    for (let j = j0; j <= j1; j++) { const row = cut(cut(poly, 2, j, 1), 2, j + 1, -1); if (row.length < 2) continue; const i0 = Math.max(0, Math.floor(Math.min(...row.map((v) => v[0])))), i1 = Math.min(N - 1, Math.floor(Math.max(...row.map((v) => v[0]))));
      for (let i = i0; i <= i1; i++) { const one = cut(cut(row, 0, i, 1), 0, i + 1, -1); if (one.length) spans[j * N + i].push([Math.min(...one.map((v) => v[1])), Math.max(...one.map((v) => v[1]))]); } }
  }
  // The bare air of each column, between its surfaces.
  const air = spans.map((s) => { s.sort((a, b) => a[0] - b[0]); const o = []; let top = null; for (const [a, b] of s) { if (top !== null && a > top + 0.02) o.push([top, a]); top = Math.max(top ?? -Infinity, b); } if (top !== null) o.push([top, Infinity]); return o; });
  const AR = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const body = (R) => { const REACH = reach(R);
  const first = new Int32Array(N * N + 1), floor = [], top = [], col = [];
  for (let k = 0; k < N * N; k++) { first[k] = floor.length; const i = k % N, j = (k - i) / N, no = []; for (const [u, v, e] of REACH) { const a = i + u, b = j + v; if (a < 0 || b < 0 || a >= N || b >= N) continue; for (const [p, q] of spans[b * N + a]) no.push([p - TALL + e, q - e]); }
    no.sort((a, b) => a[0] - b[0]); let up = null; for (const [a, b] of no) { if (up !== null && a > up + 0.02) { floor.push(up); top.push(a); col.push(k); } up = Math.max(up ?? -Infinity, b); } if (up !== null) { floor.push(up); top.push(Infinity); col.push(k); } }
  first[N * N] = floor.length; const M = floor.length;
  const beside = (n, take) => { const i = col[n] % N, j = (col[n] - i) / N; for (const [u, v] of AR) { const a = i + u, b = j + v; if (a < 0 || b < 0 || a >= N || b >= N) continue; const k = b * N + a; for (let m = first[k]; m < first[k + 1]; m++) take(m, Math.hypot(u, v) * G); } }, edge = (n) => { const i = col[n] % N, j = (col[n] - i) / N; return !i || !j || i === N - 1 || j === N - 1; };
  // Who gets in at all, by a jump or a fall.
  const came = new Uint8Array(M), todo = []; for (let n = 0; n < M; n++) if (edge(n) && top[n] === Infinity) { came[n] = 1; todo.push(n); }
  while (todo.length) { const n = todo.pop(); beside(n, (m) => { if (!came[m] && Math.max(floor[n], floor[m]) <= Math.min(top[n], top[m]) && floor[m] - floor[n] <= HOP) { came[m] = 1; todo.push(m); } }); }
  return { REACH, first, floor, top, col, came, beside, edge, M }; };
  const { REACH: WIDE, first, floor, top, col, came, beside, edge, M } = body(radius[num] ?? +rad), real = body(0.3), dist = new Float64Array(N * N).fill(Infinity), out1 = away[num] ?? D;
  for (let k = 0; k < N * N; k++) for (const [a, , c] of places) dist[k] = Math.min(dist[k], Math.hypot(x0 + (k % N + 0.5) * G - a, z0 + (Math.floor(k / N) + 0.5) * G - c));
  if (process.env.STARTS) { // Only starts for walks: STARTS of them for each spot, on open ground that people come to, 2.2 to 4.5 m from its nearest held place.
    const good = []; for (let n = 0; n < real.M; n++) { const d = dist[real.col[n]]; if (!real.came[n] || d < 2.2 || d > 4.5 || real.top[n] < real.floor[n] + 0.5) continue; const y = real.floor[n], p = places.reduce((q, r) => Math.abs(r[1] - y) < Math.abs(q[1] - y) ? r : q); if (y - p[1] > 6 || p[1] - y > 3) continue;
      let even = 0; real.beside(n, (m) => { if (Math.abs(real.floor[m] - y) < 0.09) even++; }); if (even >= 8) good.push(n); }
    let r = 7; const many = Math.min(+process.env.STARTS, good.length); for (let q = 0; q < many; q++) { r = (r * 48271) % 2147483647; const n = good.splice(r % good.length, 1)[0], k = real.col[n]; (out.starts ??= []).push([+(x0 + (k % N + 0.5) * G).toFixed(2), +(real.floor[n] + 0.02).toFixed(2), +(z0 + (Math.floor(k / N) + 0.5) * G).toFixed(2), num]); } console.log(`spot ${num}: ${many} starts of ${good.length} good places`); return; }
  // The new floor.
  const L = new Float64Array(M).fill(Infinity), queue = []; for (let n = 0; n < M; n++) if (edge(n) && came[n]) { L[n] = floor[n]; queue.push(n); }
  for (let q = 0; q < queue.length; q++) { const m = queue[q], h = L[m]; beside(m, (n, d) => { if (!came[n]) return; const y = Math.max(floor[n], h - S * d); if (y < L[n] - 0.002 && Math.max(y, h) <= Math.min(top[n], top[m])) { L[n] = y; queue.push(n); } }); if (q > 3e7) throw new Error('no end'); }
  // Who stands where, feet and roof, on the new floor: the wide body, and real people with their floor raised near a held place.
  const people = Array.from({ length: N * N }, () => []), people2 = Array.from({ length: N * N }, () => []), today = Array.from({ length: N * N }, () => []);
  for (let n = 0; n < M; n++) if (came[n] && L[n] < Infinity) people[col[n]].push(L[n]);
  for (let n = 0; n < real.M; n++) if (real.came[n]) { today[real.col[n]].push([real.floor[n], real.top[n]]); const k9 = real.col[n], X9 = x0 + (k9 % N + 0.5) * G, Z9 = z0 + (Math.floor(k9 / N) + 0.5) * G, up = ways.some((w) => along(w, X9, real.floor[n], Z9)) ? 0 : Math.min(cap[num] ?? CAP, Math.max(0, out1 - dist[real.col[n]]) * UP), f = KEEP && !(shutAt.includes(num)) ? Math.min(real.floor[n] + up, Math.max(real.floor[n], real.top[n] - 0.06)) : real.floor[n] + up; if (f <= real.top[n]) people2[real.col[n]].push(f); }
  // Stone: in each column near a held place, in the air at its height, up to what the lowest of them touches; up into the roof where nobody comes.
  const H = new Map(); let doubles = 0, m2 = 0;
  for (let k = 0; k < N * N; k++) { if (dist[k] > out1 + 0.5) continue; const i = k % N, j = (k - i) / N, x = x0 + (i + 0.5) * G, z = z0 + (j + 0.5) * G, list = [];
    for (const g of air[k]) { if (!places.some(([a, b, c]) => Math.hypot(a - x, c - z) < out1 + 0.5 && g[1] > b - 1 && g[0] < b + 1.6)) continue;
      // Not in hollows inside the rocks or under the ground, where nobody comes today.
      if (!real.REACH.some(([u, v, e]) => { const a = i + u, b = j + v; return a >= 0 && b >= 0 && a < N && b < N && today[b * N + a].some(([f, t]) => Math.min(g[1], t + TALL - e) - Math.max(g[0], f + e) > 0.05); })) continue;
      let y = Infinity;
      for (const [who, set] of [[people, WIDE], [people2, real.REACH]]) for (const [u, v, e] of set) { const a = i + u, b = j + v; if (a < 0 || b < 0 || a >= N || b >= N) continue; for (const f of who[b * N + a]) if (f + e < g[1] && f + TALL - e > g[0]) y = Math.min(y, f + e); }
      const full = y >= g[1], yy = full ? Math.min(g[1] + 0.15, g[0] + 4) : Math.max(y, g[0] - 0.05), stone = yy > g[0] + 0.04; if (bare.some((w) => along(w, x, Math.max(g[0], w[1] - 0.7), z, w[6] ?? 0.9))) { list.push({ y: g[0] - 0.05, full: false, stone: false, g }); continue; } list.push({ y: yy, full, stone, g }); if (stone) m2 += G * G; }
    if (list.length) { doubles += list.length - 1; H.set(k, list); } }
  // How high the feet come over the rock that one sees: over where a body rests on it today.
  let high = 0, over = 0, shut = 0, highAt = null; for (let n = 0; n < real.M; n++) { if (!real.came[n] || dist[real.col[n]] > out1 + 0.8) continue; const k = real.col[n], i = k % N, j = (k - i) / N; let y = real.floor[n], no = false;
    for (const [u, v, e] of real.REACH) for (const h of H.get((j + v) * N + i + u) ?? []) { if (!h.stone || h.g[0] > real.floor[n] + TALL - e || h.y < real.floor[n] + e || h.g[0] > real.floor[n] + 1) continue; if (h.full) no = true; else y = Math.max(y, h.y - e); }
    if (no || y > real.top[n]) { shut += G * G; continue; } const up = y - real.floor[n]; if (up > 0.4) over += G * G; if (up > high) { high = up; highAt = [x0 + (i + 0.5) * G, y, z0 + (j + 0.5) * G].map((v) => v.toFixed(2)); } }
  // Into flat pieces, the largest first, each as large as 4 cm allow. Where rock lies over rock a column has several floors: a piece takes from each column the one
  // nearest in height to where it passes, and none that is off by more than 0.8 m a column, or it would tie one storey to the next.
  const quads = [], covered = new Set(), X = (n) => +(x0 + (n + 0.5) * G).toFixed(2), Z = (n) => +(z0 + (n + 0.5) * G).toFixed(2);
  const nearest = (i, j, y, far) => { let best = null; if (i < N && j < N) for (const o of H.get(j * N + i) ?? []) { const d = Math.abs(o.y - y); if (d <= far && (!best || d < Math.abs(best.y - y))) best = o; } return best; };
  const lay = (i, j, size, ref) => {
    const far = 0.8 * Math.min(size, 2), c = [ref, nearest(i + size, j, ref.y, far), nearest(i, j + size, ref.y, far), nearest(i + size, j + size, ref.y, far)]; if (c.some((o) => !o)) return;
    let any = false; const mine = [];
    for (let v = 0; v <= size; v++) for (let u = 0; u <= size; u++) {
      const a = u / size, b = v / size, p = a >= b ? c[0].y + (c[1].y - c[0].y) * a + (c[3].y - c[1].y) * b : c[0].y + (c[2].y - c[0].y) * b + (c[3].y - c[2].y) * a, o = nearest(i + u, j + v, p, OFF);
      if (!o) return; if (o.stone) any = true; if (u < size && v < size) mine.push(o);
    }
    for (const o of mine) covered.add(o); if (any && !c.every((o) => o.full)) quads.push([X(i), Z(j), X(i + size), Z(j + size), ...c.map((o) => +o.y.toFixed(2))]);
  };
  for (const size of [8, 4, 2, 1]) for (let j = 0; j < N; j += size) for (let i = 0; i < N; i += size) for (const ref of H.get(j * N + i) ?? []) if (!covered.has(ref)) lay(i, j, size, ref);
  fulls[`spot ${num}`] = [...H].flatMap(([k, l]) => l.filter((o) => o.full).map((o) => [+(x0 + (k % N + 0.5) * G).toFixed(2), +(z0 + (Math.floor(k / N) + 0.5) * G).toFixed(2), +o.g[0].toFixed(2), +o.y.toFixed(2)]));
  all += quads.length; m2all += m2; if (quads.length) out[`spot ${num}`] = quads; console.log(`spot ${num}: ${m2.toFixed(1)} m2 of stone, ${quads.length * 2} triangles, feet up to ${high.toFixed(2)} m over the rock${highAt ? ` at ${highAt.join(' ')}` : ''}, over 0.4 m on ${over.toFixed(1)} m2, shut ${shut.toFixed(1)} m2`);
});
writeFileSync(to, JSON.stringify(out)); writeFileSync(FULL(to), JSON.stringify(fulls)); console.log(`${all * 2} triangles, ${m2all.toFixed(0)} m2, ${(JSON.stringify(out).length / 1000).toFixed(0)} kB`);
