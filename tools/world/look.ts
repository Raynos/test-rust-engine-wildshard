// What stands at a zone's 250 m line, for finding the place behind a line of the height test. Places are metres along the side:
// x on the north and south, z on the west and east.
//
//   node tools/world/look.ts sides <pack without roads> <north|south|west|east> <from> <to>
//     How the ring sees it, every 2.5 m: the height of the verge, the land's edge, where a cliff ends and how far in it stands,
//     the ground 0.05, 0.5, 1, 2 and 4 m in, and the zone's own walls at a fifth, half and four fifths of the height between
//     (metres in; o: seen from outside, i: from inside).
//   node tools/world/look.ts edge <pack without roads> <side> <from> <to>
//     The land's own points on the line, and whether it runs straight from one to the next.
//   node tools/world/look.ts line <pack with roads> <side> <from> <to> [names]
//     Every point on the line, by shape. What meets there must have the same points. `names` is a pattern, normally all.
import { readPack, type OpenPack } from '../../packages/sdk/src/read.ts';
import { cliffsOf, landOf, vergeOf } from './src/ring.ts';
import { SIDES, type Side } from './src/solid.ts';

const [what, file, name, from, to, names = ''] = process.argv.slice(2), side = name as Side, SIDE = 250;
const f = (y: number | null | undefined): string => (y == null ? '-' : y.toFixed(2)), wide = side === 'west' || side === 'east', sign = side === 'west' || side === 'north' ? -1 : 1;

function sides(open: OpenPack): void {
  const land = landOf(open), verge = vergeOf(land);
  cliffsOf(land, side).forEach((c, k) => {
    const s = k * 2.5 - SIDE; if (s < +from || s > +to) return;
    const ring = verge(side, s), top = c?.top ?? land.rim.height(side, s, ring) ?? ring, ground = [0.05, 0.5, 1, 2, 4].map((d) => f(wide ? land.ground(sign * (SIDE - d), s) : land.ground(s, sign * (SIDE - d))));
    const walls = [0.2, 0.5, 0.8].map((t) => land.curtain.meets(side, s, ring + (top - ring) * t).map((m) => `${f(m.inwards)}${m.out ? 'o' : ''}${m.in ? 'i' : ''} ${m.mesh}`).join(', ') || '-');
    console.log(`${s}: verge ${f(ring)}, land's edge ${f(land.rim.height(side, s, ring))}, cliff ${c ? `to ${f(c.top)}, ${f(c.back)} in` : '-'}, ground ${ground.join(' ')}, walls ${walls.join(' | ')}`);
  });
}

function edge(open: OpenPack): void {
  const land = landOf(open), verge = vergeOf(land); let last: [number, number] | null = null;
  for (const s of land.rim.places(side).filter((a) => a >= +from && a <= +to)) {
    const ring = verge(side, s), y = land.rim.height(side, s, ring);
    console.log(`${s.toFixed(3)}: verge ${f(ring)}, land's edge ${f(y)}${last && y !== null ? (land.rim.between(side, last, [s, y]) ? '' : ', NOT JOINED to the one before') : ''}`);
    last = y === null ? null : [s, y];
  }
}

function line(open: OpenPack): void {
  const a = wide ? 0 : 2, b = 2 - a, all = new Map<string, Map<string, Set<string>>>();
  for (const g of open.pack.instances) {
    const m = open.pack.meshes[g.mesh]; if (!new RegExp(names).test(m.name)) continue;
    const xf = open.f32(g.xf, 12), p = open.f32(m.pos, 3);
    for (let i = 0; i < xf.length; i += 12) for (let v = 0; v < p.length; v += 3) {
      const at = [0, 1, 2].map((r) => xf[i + r * 4] * p[v] + xf[i + r * 4 + 1] * p[v + 1] + xf[i + r * 4 + 2] * p[v + 2] + xf[i + r * 4 + 3]);
      if (Math.abs(at[a] - sign * SIDE) > 2e-3 || at[b] < +from || at[b] > +to) continue;
      const points = all.get(m.name) ?? new Map<string, Set<string>>(), key = at[b].toFixed(3); all.set(m.name, points);
      points.set(key, (points.get(key) ?? new Set()).add(at[1].toFixed(3)));
    }
  }
  for (const [mesh, points] of all) console.log(`${mesh}: ${[...points].sort((p, q) => +p[0] - +q[0]).map(([s, ys]) => `${s}: ${[...ys].join('/')}`).join('   ')}`);
}

const does = { sides, edge, line }[what];
if (!does || !SIDES.includes(side) || to === undefined) { console.error('usage: look.ts sides|edge|line <pack> <north|south|west|east> <from> <to> [names]'); process.exitCode = 1; } else does(readPack(file));
