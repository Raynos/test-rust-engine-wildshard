// node --test people/bend.test.ts: a string goes round what stands on its road, and nobody comes sooner or later for it.
import { strict as assert } from 'node:assert';
import test from 'node:test';
import { goRound, type Solids } from './bend.ts';

const LONG = 400, R = LONG / (2 * Math.PI), PACE = 1.5, RATE = 30, flat = (): number => 0;
const road = { len: LONG, at: (s: number) => { const a = s / R; return { x: Math.cos(a) * R, z: Math.sin(a) * R, tx: -Math.sin(a), tz: Math.cos(a) }; } };
const rock = (x: number, z: number): boolean => Math.hypot(x - R, z) < 2, solids = { meets: rock } as unknown as Solids;
interface Walk { s: number[]; frames: { x: number; y: number; z: number; yaw: number; pose: { speed: number } }[] }
const walk = (behind: number, aside: number): Walk => {
  const s = Array.from({ length: Math.floor(LONG / PACE * RATE) }, (_, i) => 200 + i / RATE * PACE - behind);
  return { s, frames: s.map((v) => { const p = road.at(v); return { x: p.x - p.tz * aside, y: 0, z: p.z + p.tx * aside, yaw: 0, pose: { speed: PACE } }; }) };
};

test('they go round a rock on the road, stay together, and are where they were wherever the road is free', () => {
  const folk = [...[0, 3.6, 7.2].map((b, i) => ({ id: `c-${i}`, camel: true, aside: 0, ...walk(b, 0) })), { id: 'd', camel: false, aside: -2.4, ...walk(5, -2.4) }], was = folk.map((f) => f.frames.map((p) => ({ ...p })));
  assert.ok(was[0]!.some((p) => rock(p.x, p.z)));
  goRound(road, solids, flat, folk);
  folk.forEach((f, k) => {
    assert.equal(f.frames.length, was[k]!.length);
    assert.ok(!f.frames.some((p) => rock(p.x, p.z)), `${f.id} still goes through it`);
    f.frames.forEach((p, i) => {
      const q = was[k]![i]!, far = Math.hypot(p.x - q.x, p.z - q.z);
      assert.ok(far < 4.6, `${f.id} moved ${far} m`);
      if (Math.hypot(q.x - R, q.z) > 30) assert.ok(far < 0.03, `${f.id} moved ${far} m on a free road`);
    });
  });
  for (let i = 0; i < folk[0]!.frames.length; i++) { const [a, b] = [folk[0]!.frames[i]!, folk[1]!.frames[i]!]; assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2.8); }
});
