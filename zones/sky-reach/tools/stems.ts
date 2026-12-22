const by = new Map<string, number[]>(), size = [0.01, 0.02, 0.03, 0.05, 0.1, 0.2, 9], bySize = size.map(() => [0, 0]);
(globalThis as any).__stem = (points: any[], s: any) => {
  const tris = s.sides * 2 * (points.length - 1) + (s.sides - 2) * 2;
  const who = new Error().stack!.split('\n').slice(3).find((l) => !/growth\.ts:\d+:\d+\)$/.test(l) || /crownGrowth/.test(l)) ?? '?';
  const m = who.match(/at (\S+).*room\/([^:]+):(\d+)/), k = m ? `${m[2]}:${m[3]} ${m[1]}` : who;
  const r = by.get(k) ?? [0, 0, 0, 0, 0]; r[0] += tris; r[1]++; r[2] += s.sides; r[3] += points.length - 1; r[4] += Math.max(s.r, s.end); by.set(k, r);
  const i = size.findIndex((x) => Math.max(s.r, s.end) < x); bySize[i][0] += tris; bySize[i][1]++;
};
const { buildRoom } = await import('../src/build-room.ts');
buildRoom(0.01);
for (const [k, r] of [...by].sort((a, b) => b[1][0] - a[1][0]).slice(0, 40)) console.log(String(r[0]).padStart(8), 'tris', String(r[1]).padStart(6), 'stems', (r[2] / r[1]).toFixed(1), 'sides', (r[3] / r[1]).toFixed(1), 'segs', (r[4] / r[1]).toFixed(3), 'm', k);
console.log(size.map((x, i) => `<${x}: ${bySize[i]}`).join('  '));
