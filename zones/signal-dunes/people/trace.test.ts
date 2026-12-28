// node --test people/trace.test.ts: whoever walks together takes just as long for a round, or they drift apart with the hours.
import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { Ground, Leg } from '@engine2/sdk/life';
import { RATE, secondsOf, strayed, together, turned, wayOf, type Frame } from './trace.ts';

const flat = { under: () => 0 } as unknown as Ground, STAND = 20, ROUND = 200;
/** A string on a round road that rests twice: each one behind the other, and each a little later at its place, as the ones behind close up. */
function one(back: number, rounds = 3): Frame[] {
  const out: Frame[] = [], long = 1.5 * (ROUND - 2 * STAND), r = long / (2 * Math.PI);
  for (let i = 0; i < rounds * ROUND * RATE; i++) {
    const t = i / RATE - back * 0.4, u = ((t % ROUND) + ROUND) % ROUND, half = ROUND / 2, rests = u % half < STAND, gone = Math.floor(t / half) * (long / 2) + Math.max(0, (u % half) - STAND) * 1.5, a = (gone - back * 3.7) / r;
    out.push({ x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r, yaw: 0, pose: { action: 'idle', task: '', gesture: '', speed: rests ? 0 : 1.5, aimYaw: 0, aimPitch: 0, progress: 0, taskTime: 0, actionT: 1 } });
  }
  return out;
}
const plan = (back: number): { legs: Leg[]; ahead: number } => {
  const { bits, late } = together(one(back), 60 * RATE, ROUND * RATE);
  const legs = bits.map((b, i): Leg => { const f = b.frames.at(-1)!; return b.goes ? { way: wayOf(flat, b.frames, bits[(i + 1) % bits.length]!.frames.at(-1)!)!, does: 0 } : { at: { x: f.x, y: 0, z: f.z, yaw: turned(f.yaw) }, seconds: b.frames.length / RATE, does: 0 }; });
  return { legs, ahead: -late / RATE };
};

test('all of a string need the same time for a round', () => {
  const all = [0, 1, 2, 3].map(plan); for (const p of all) assert.ok(Math.abs(secondsOf(p.legs) - ROUND) < 0.01, `${secondsOf(p.legs)} s and not ${ROUND}`);
  assert.deepEqual(strayed(all.map((p, i) => ({ id: `s-${i}`, plan: p.legs }))), []);
});
test('after ten hours they are still as far from one another as at first', () => {
  const at = ({ legs, ahead }: ReturnType<typeof plan>, t: number): [number, number] => { let u = (((t + ahead) % secondsOf(legs)) + secondsOf(legs)) % secondsOf(legs); for (const l of legs) { const s = secondsOf([l]); if (u > s) { u -= s; continue; } if ('at' in l) return [l.at.x, l.at.z]; for (let i = 0; i + 1 < l.way.length; i++) { const p = l.way[i]!, q = l.way[i + 1]!; if (u > p.seconds) { u -= p.seconds; continue; } const w = u / p.seconds; return [p.x + (q.x - p.x) * w, p.z + (q.z - p.z) * w]; } } throw new Error('nowhere'); };
  const [a, b] = [plan(0), plan(1)]; for (const t of [70, 100, 130]) { const far = (s: number): number => { const [p, q] = [at(a, s), at(b, s)]; return Math.hypot(p[0] - q[0], p[1] - q[1]); }; assert.ok(Math.abs(far(t) - far(t + 180 * ROUND)) < 0.05); }
});
test('one who needs longer is told by name', () => {
  const [a, b] = [plan(0).legs, plan(1).legs]; assert.match(strayed([{ id: 'a', plan: a }, { id: 'b', plan: [...b, { at: { x: 0, y: 0, z: 0, yaw: 0 }, seconds: 1.2, does: 0 }] }])[0]!, /^b .* 1\.20 s/);
});
