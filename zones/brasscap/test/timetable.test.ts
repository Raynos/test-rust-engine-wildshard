import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/node-world.ts';
import { Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { compileMotion, moverMatrix, type RunningMover } from '../../../packages/sdk/src/movers.ts';
import { movers } from '../src/movers.ts';
import { CRUISE, EASY } from '../src/timetable.ts';

/** The zone's movers as the pack has them. */
const list: RunningMover[] = [], own: Group[] = [];
movers({ add() {}, winds: new Proxy({}, { get: () => () => {} }), scene: new Group(), spawn() {}, mover(name: string, o: Group, motion: never) {
  o.name = name; own.push(o); list.push({ ...compileMotion(o, motion, new Matrix4(), name), parent: -1 } as RunningMover); return o;
} } as never, new Mesh().material as never, () => 0);
own.forEach((o, i) => { let up = o.parent; while (up && !own.includes(up as Group)) up = up.parent; if (up) list[i]!.parent = own.indexOf(up as Group); });
const cars = list.map((m, i) => [m, i] as const).filter(([m]) => /^train \d/.test(m.name)), place = (i: number, t: number): Vector3 => new Vector3().setFromMatrixPosition(moverMatrix(list, i, t));
const seconds = cars[0]![0].period, speed = (i: number, t: number): number => place(i, t + .05).distanceTo(place(i, t - .05)) / .1;

test('the train eases through the Halt and keeps its cars together', () => {
  assert.equal(cars.length, 8);
  let least = 99, when = 0; for (let t = 1; t < seconds - 1; t += .25) { const v = speed(cars[0]![1], t); if (v < least) { least = v; when = t; } }
  const near = (t: number): number[] => cars.slice(1).map(([, i], n) => place(i, t).distanceTo(place(cars[n]![1], t)));
  const slow = near(when), widest = [0, 0, 0, 0, 0, 0, 0], closest = [99, 99, 99, 99, 99, 99, 99];
  for (let t = 0; t < seconds; t += .1) near(t).forEach((d, n) => { widest[n] = Math.max(widest[n]!, d); closest[n] = Math.min(closest[n]!, d); });
  console.log(`round ${seconds.toFixed(1)} s, slowest ${least.toFixed(2)} m/s at ${when} s; from car to car there ${slow.map((d) => d.toFixed(2)).join(' ')} m; over the round at most ${widest.map((d, n) => (d - closest[n]!).toFixed(2)).join(' ')} m apart from itself`);
  assert.ok(Math.abs(least - EASY) < .1, `${least}`); assert.ok(Math.abs(speed(cars[0]![1], 2) - CRUISE) < .2);
  slow.forEach((d, n) => assert.ok(d <= widest[n]! + 1e-6 && d >= widest[n]! - .3, `cars ${n + 1} and ${n + 2}: ${d} m of ${widest[n]}`));
});

test('the wheels of the cars roll as far as the car goes', () => {
  const wheels = list.map((m, i) => [m, i] as const).filter(([m]) => /^axle/.test(m.name)); assert.ok(wheels.length > 10);
  let keys = 0, worst = 0; for (const [m] of wheels) keys += m.keys.length / 8;
  const turn = (m: RunningMover, t: number): Quaternion => new Quaternion().setFromRotationMatrix(moverMatrix([{ ...m, parent: -1 }], 0, t));
  for (const [m, i] of [wheels[0]!, wheels.at(-1)!]) for (let t = 1; t < seconds - 1; t += .37) {
    const by = .02, a = turn(m, t).angleTo(turn(m, t + by)) / by, r = list[i]!.keys[2]!, v = speed(m.parent, t + by / 2); worst = Math.max(worst, Math.abs(a * r - v) / v);
  }
  console.log(`${wheels.length} axles, ${keys} keys, ${(keys * 32 / 1024).toFixed(0)} KB; at most ${(worst * 100).toFixed(1)} % faster or slower than the rail`); assert.ok(worst < .12, `${worst}`);
});
