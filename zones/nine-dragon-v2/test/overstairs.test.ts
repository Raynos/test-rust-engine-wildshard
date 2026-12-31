import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Matrix4, Vector3 } from 'three';
import ways from '../assets/ways.json' with { type: 'json' };
import { MIDDLE } from '../shaders/common.ts';
import { Around, broad, clearOf, NEEDS, railed, type Line } from '../src/bodies.ts';
import { plainer } from '../src/dressed.ts';
import { besides } from '../src/plain.ts';
import { hasFronts, plainCity, room } from '../src/room.ts';
import { sideRails } from '../src/side-rails.ts';

const lines = Object.values(ways as unknown as Record<string, [number, number, number][]>).map((w) => w.map(([x, y, z]) => [x, y + MIDDLE, z] as const)) as Line[];
const PLACES = [[11.6, -32.3, 90.1], [200.6, -144.3, 182.3], [197.6, -144.3, 182.5], [-201.1, -150.7, 186.3], [-201.1, -147.5, 186.3], [-198.6, -150.7, 186.5], [-198.6, -147.5, 186.5], [-198.6, -144.3, 186.5]] as const;

test('a balcony with bars has a railing round it, open to the house', () => {
  const all = railed({ x: 1, y: 5, z: 2, hx: 1.3, hy: .08, hz: .5, yaw: Math.PI / 2 }); assert.equal(all.length, 3); // (its front looks along +x)
  assert.ok(Math.abs(all[0]!.x - 1.455) < .001 && Math.abs(all[0]!.z - 2) < .001); assert.ok(all.every((b) => Math.abs(b.y - b.hy - 5.08) < .001)); assert.ok(all.every((b) => b.x > .9));
});
test('the balconies over the stairs of the main ways stay, and beside each a walker has room', { timeout: 170_000 }, async () => {
  const city: any = await plainCity(), built = new Set(city.solids.flatMap((b: any) => (b.paint && hasFronts(city, b) ? [room.nameOf(b)] : []))), all = [...city.solids, ...city.under, ...besides(city), ...sideRails()].filter((b: any) => !b.edge && !b.hollow), passes = clearOf(lines, NEEDS / 2); plainer();
  const list = new room.CityFronts(room.packFronts(city.solids, undefined, new Set(), room.feetOf(city.solids, (b: any): boolean => city.kind(b) === 'wall'))); let found = 0, least = Infinity;
  for (const cell of list.cells) for (const f of list.in(cell)) if (built.has(room.keyOf(f))) for (const b of f.bays) {
    if (b.fill.is !== 'balcony') continue; const [x, y] = room.jointOf(b), m = new Matrix4().makeRotationY(f.turn * Math.PI / 180).setPosition(f.at[0], f.at[1], f.at[2]).multiply(new Matrix4().makeTranslation(x, y, 0)), at = new Vector3().setFromMatrixPosition(m);
    if (!PLACES.some((p) => Math.hypot(p[0] - at.x, p[1] + MIDDLE - at.y, p[2] - at.z) < .3)) continue; found++;
    const block = new room.Block(); room.fillerOf('balcony')(block, b.fill, b, { level: 0, deep: .3, out: f.reach, up: b.y, street: !!b.walk, phone: false, wall: { scan: 'plain', tint: [0, 0, 0] } }); const own = broad(block, 'balcony', m); if (own.length === 1) own.push(...railed(own[0]!));
    assert.ok(own.every(passes), `a main way leads through the balcony at ${at.toArray().map((v) => v.toFixed(1))}`);
    const solid = new Around([...all.filter((s: any) => Math.hypot(s.x - at.x, s.z - at.z) - Math.hypot(s.hx, s.hz) < 9 && Math.abs(s.y - at.y) - s.hy - Math.max(s.hx, s.hz) * .8 < 6), ...own]);
    for (const w of lines) for (let i = 1; i < w.length; i++) { const a = new Vector3(...w[i - 1]!), e = new Vector3(...w[i]!), k = Math.ceil(a.distanceTo(e) / .25), side = new Vector3(a.z - e.z, 0, e.x - a.x).normalize();
      for (let q = 0; q <= k; q++) { const p = a.clone().lerp(e, q / k); if (Math.hypot(p.x - at.x, p.z - at.z) > 2 || Math.abs(p.y + .8 - at.y) > 1.6) continue; let wide = 0;
        for (const s of [-1, 1]) for (let d = s < 0 ? 0 : .05; d < 3; d += .05) { const c = p.clone().addScaledVector(side, s * d); let foot = NaN; for (let h = .8; h > -.8; h -= .05) { const v = c.clone(); v.y += h; if (solid.off(v) < .02) { foot = v.y; break; } } if (!(foot < p.y + .75)) break; /* (between its points a line lies up to .5 m under a landing) */ let free = true; for (let h = .35; h < 1.7; h += .15) { const v = c.clone(); v.y = foot + h; if (solid.off(v) < .01) free = false; } if (!free) break; wide += .05; }
        least = Math.min(least, wide); } }
  }
  if (process.env.NINE_TELL) console.log('least free', least.toFixed(2)); assert.equal(found, PLACES.length); assert.ok(least >= NEEDS, `only ${least.toFixed(2)} m of the way stay free`);
});
