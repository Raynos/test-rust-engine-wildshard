// Finds lines for the sky roads through the map tools/road-map.ts made: short, wide clear of anything built, and
// never through land that stands too high. Trees don't count, because a road clears them.
//   node tools/road-find.ts <map.json> x,z x,z [x,z ...]     prints corner points and the tightest places
import { readFileSync } from 'node:fs';
const [file, ...stops] = process.argv.slice(2), S = 500, HALF = 8, map = JSON.parse(readFileSync(file, 'utf8')) as { land: (number | null)[]; block: number[]; names: Record<string, string> };
const wall = new Uint8Array(S * S);     // 1 = built, 2 = land too high
for (let i = 0; i < S * S; i++) {
  const h = map.land[i]; if (h !== null && h > 256) wall[i] = 2;
  else if (map.block[i] && !/canopy/.test(map.names[i] ?? '')) wall[i] = 1;
}
// Metres to the nearest wall of each kind, by growing outwards.
const reach = (kind: number): Float32Array => {
  const d = new Float32Array(S * S).fill(99); const near: number[] = []; for (let i = 0; i < S * S; i++) if (wall[i] === kind) near.push(i);
  for (const i of near) { const x = i % S, z = (i / S) | 0; for (let a = -14; a <= 14; a++) for (let b = -14; b <= 14; b++) { const X = x + a, Z = z + b; if (X < 0 || Z < 0 || X >= S || Z >= S) continue; const r = Math.hypot(a, b), k = Z * S + X; if (r < d[k]) d[k] = r; } }
  return d;
};
const built = reach(1), high = reach(2), cost = (i: number): number => 1 + Math.max(0, HALF + 2 - built[i]) * 1.5 + (built[i] < HALF ? 12 : 0) + (high[i] < HALF ? 60 : high[i] < 12 ? 2 : 0);
const at = (s: string): number => { const [x, z] = s.split(',').map(Number); return Math.min(S - 1, z + 250) * S + Math.min(S - 1, x + 250); };
const path: number[] = [];
for (let leg = 1; leg < stops.length; leg++) {
  const from = at(stops[leg - 1]), to = at(stops[leg]), best = new Float32Array(S * S).fill(Infinity), back = new Int32Array(S * S).fill(-1), queue = new Map<number, number[]>(); let now = 0;
  best[from] = 0; queue.set(0, [from]);
  for (let idle = 0; idle < 4000; now++) {
    const list = queue.get(now); if (!list) { idle++; continue; } idle = 0;
    for (const i of list) {
      if (Math.floor(best[i]) < now) continue;
      const x = i % S, z = (i / S) | 0;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [1, 2], [-2, 1], [-1, 2], [2, -1], [1, -2], [-2, -1], [-1, -2]]) {
        const X = x + a, Z = z + b; if (X < 0 || Z < 0 || X >= S || Z >= S) continue;
        const k = Z * S + X, c = best[i] + Math.hypot(a, b) * cost(k); if (c < best[k] - 1e-3) { best[k] = c; back[k] = i; const f = Math.floor(c); (queue.get(f) ?? queue.set(f, []).get(f)!).push(k); }
      }
    }
    queue.delete(now); if (best[to] < now) break;
  }
  const one: number[] = []; for (let i = to; i !== -1; i = back[i]) one.push(i); path.push(...one.reverse());
}
const P = path.map((i) => [i % S - 250, ((i / S) | 0) - 250]);
const keep = (a: number, b: number): number[] => { let worst = 3, k = -1; for (let i = a + 1; i < b; i++) { const [x, z] = P[a], dx = P[b][0] - x, dz = P[b][1] - z, l = Math.hypot(dx, dz) || 1, d = Math.abs((P[i][0] - x) * dz - (P[i][1] - z) * dx) / l; if (d > worst) { worst = d; k = i; } } return k < 0 ? [a] : [...keep(a, k), ...keep(k, b)]; };
console.log([...keep(0, P.length - 1), P.length - 1].map((i) => `${P[i][0]},${P[i][1]} (${map.land[path[i]] ?? 'air'})`).join('  '));
const tight = new Map<string, string>(); path.forEach((i, n) => { if (built[i] < HALF) { for (let a = -8; a <= 8; a++) for (let b = -8; b <= 8; b++) { const k = i + a * S + b; if (wall[k] === 1) { const name = map.names[k]; tight.set(name, `${tight.get(name) ? tight.get(name)!.split(' ')[0] : P[n].join()} to ${P[n].join()}`); } } } });
console.log('comes within 8 m of:', [...tight].map(([n, w]) => `${n} [${w}]`).join('; ') || 'nothing built');
