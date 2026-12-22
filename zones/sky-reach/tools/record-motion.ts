// Runs the room's own loop with nobody home and writes src/motion.json: every loop, everything that settled
// somewhere else, and what is shown or hidden once the room is awake.
//   node tools/record-motion.ts [seconds]          about a minute
//   node tools/record-motion.ts [check] travel      the same for the travel version (motion.travel.json)
//   node tools/record-motion.ts check              compares motion.json with a fresh run at 400 times
import { readFileSync, writeFileSync } from 'node:fs';
import { Box3, Vector3, type Object3D } from 'three';
import { buildRoom } from '../src/build-room.ts';
import { address, findLoop, poseOf, still, type Loop, type Motions, type Track } from '../src/motion.ts';
import { run } from '../src/still-life.ts';
import { travel } from '../src/travel.ts';

travel.on = process.argv.includes('travel');
const check = process.argv.includes('check'), FILE = new URL(travel.on ? '../src/motion.travel.json' : '../src/motion.json', import.meta.url);
const RATE = 20, SETTLE = 12, SECONDS = check ? 330 : Number(process.argv.slice(2).find((a) => Number(a) > 0) ?? 372);
const { scene, zone } = buildRoom(0.01), stopped: string[] = [];
const all: Object3D[] = []; scene.traverse((o) => { all.push(o); });
const paths = all.map((o) => address(o, scene)), seen0 = all.map((o) => o.visible), size0 = all.map((o) => o.scale.clone());
/** The fishers' rope stretches as the hook goes down. A mover can't, so rope and hook stay where they are. */
const FROZEN = all.map((o) => o.parent?.name === 'Fishers • dipping tackle' && !(o as any).isMesh);
const sizes = new Map<number, number>(), sizeNow = all.map((o) => o.scale.clone()), sizeAt = new Map<number, number>(), first = new Float64Array(all.length * 7), last = new Float64Array(all.length * 7), logs = new Map<number, Float64Array>();
const step = run(zone, (name, why) => { stopped.push(`${name}: ${why}`); });
const count = Math.round(SECONDS * RATE) + 1;
all.forEach((o, i) => { o.position.toArray(first, i * 7); o.quaternion.toArray(first, i * 7 + 3); }); last.set(first);
for (let s = 0; s < count; s++) {
  if (s) step(1 / RATE);
  all.forEach((o, i) => {
    const a = i * 7, p = o.position, q = o.quaternion;
    let log = logs.get(i);
    if (!log && (p.x !== last[a] || p.y !== last[a + 1] || p.z !== last[a + 2] || q.x !== last[a + 3] || q.y !== last[a + 4] || q.z !== last[a + 5] || q.w !== last[a + 6])) {
      logs.set(i, (log = new Float64Array(count * 7))); for (let k = 0; k < s; k++) log.set(last.subarray(a, a + 7), k * 7);
    }
    if (log) { p.toArray(log, s * 7); q.toArray(log, s * 7 + 3); }
    if (o.scale.distanceTo(sizeNow[i]) > 1e-4) { sizeNow[i].copy(o.scale); sizeAt.set(i, s / RATE); }
    if (o.scale.distanceTo(size0[i]) > 1e-3) sizes.set(i, Math.max(sizes.get(i) ?? 0, o.scale.distanceTo(size0[i])));
  });
}
for (const s of stopped) console.log('STOPPED', s);
scene.updateMatrixWorld(true);
const box = new Box3(), size = new Vector3(), radiusOf = (o: Object3D): number => { box.setFromObject(o); return box.isEmpty() ? 0 : box.getSize(size).length() / 2 / (o.getWorldScale(new Vector3()).x || 1); };

if (check) {
  const saved = JSON.parse(readFileSync(FILE, 'utf8')) as Motions, pose = new Float64Array(7), by = new Map(paths.map((p, i) => [p, i])); let bad = 0;
  for (const loop of saved.loops) {
    const log = logs.get(by.get(loop.path)!); let far = 0, turn = 0, when = 0;
    if (!log) { console.log('GONE', loop.path, loop.name); bad++; continue; }
    const end = Math.min(SECONDS, Math.max(loop.seconds, SETTLE + 1));     // its first round: after that a joined loop drifts by design
    for (let k = 0; k < 400; k++) {
      const i = Math.round((SETTLE + (k / 400) * (end - SETTLE)) * RATE); poseOf(loop, i / RATE, pose);
      const d = Math.hypot(pose[0] - log[i * 7], pose[1] - log[i * 7 + 1], pose[2] - log[i * 7 + 2]), a = 2 * Math.acos(Math.min(1, Math.abs(pose[3] * log[i * 7 + 3] + pose[4] * log[i * 7 + 4] + pose[5] * log[i * 7 + 5] + pose[6] * log[i * 7 + 6])));
      if (d > far) { far = d; when = i / RATE; } turn = Math.max(turn, a);
    }
    const ok = far <= .1 && turn * 57.3 <= 2;     // fixed limits: 10 cm and 2 degrees, giants included if (!ok) bad++;
    console.log(`${ok ? 'ok ' : 'BAD'} ${far.toFixed(3).padStart(8)} m at ${when.toFixed(0).padStart(3)} s ${(turn * 57.3).toFixed(2).padStart(6)} deg  ${loop.name}`);
  }
  console.log(bad ? `${bad} loops are off` : `${saved.loops.length} loops match the room`); process.exit(bad ? 1 : 0);
}

const loops: Loop[] = [], settled: Motions['settled'] = {}, losses: string[] = [], round = (v: number): number => +v.toFixed(5);
for (const [i, log] of logs) {
  const o = all[i], radius = Math.max(.1, radiusOf(o)), track: Track = { poses: log, count, rate: RATE, from: 0, radius };
  if (o.type === 'Bone' || (o as any).isBone) continue;
  if (FROZEN[i] || still(track, SETTLE)) { settled[paths[i]] = [...log.subarray((count - 1) * 7), ...o.scale.toArray()].map(round); continue; }
  if (!o.getObjectByProperty('isMesh', true as never)) continue;
  const fine = radius > 25 ? .03 : .01;
  let found = findLoop(track, SETTLE, radius > 6 ? 310 : 90, fine);
  if (found.error > .05 && radius <= 6) { const longer = findLoop(track, SETTLE, 310, fine); if (longer.error < found.error) found = longer; }
  const loop: Loop = { path: paths[i], name: o.name || `mover ${paths[i]}`, ...found };
  loops.push(loop);
  console.log(`${loop.seconds.toFixed(2).padStart(7)} s ${String(loop.keys.length).padStart(5)} keys ${loop.spin ? `spin ${loop.spin.turns}` : '      '}  off by ${loop.error.toFixed(3)} m  size ${radius.toFixed(1)}  ${loop.name}`);
}
for (const [i, by] of sizes) {
  const o = all[i]; if ((o as any).isBone) continue;
  if (!logs.has(i)) settled[paths[i]] = [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()].map(round);
  if (sizeAt.get(i)! > SETTLE + 5) losses.push(`${all[i].name || all[i].parent?.name || paths[i]}: it changes size by ${by.toFixed(2)}, and movers only move and turn`);
}
const hidden = all.flatMap((o, i) => (seen0[i] && !o.visible ? [paths[i]] : [])), shown = all.flatMap((o, i) => (!seen0[i] && o.visible ? [paths[i]] : []));
const winds = [...(zone as any).winds.entries()].filter(([, v]: any) => v.target > 0).map(([k]: any) => k);
writeFileSync(FILE, JSON.stringify({ loops, settled, hidden, shown, winds, losses } satisfies Motions).replaceAll('{"path"', '\n{"path"') + '\n');
console.log(`${loops.length} loops, ${Object.keys(settled).length} settled, ${hidden.length} hidden, ${shown.length} shown, winds on: ${winds.length} of ${(zone as any).winds.size}: ${winds.join(' ')}`);
console.log('winds off:', [...(zone as any).winds.entries()].filter(([, v]: any) => !(v.target > 0)).map(([k]: any) => k).join(' '));
for (const l of losses) console.log('LOSS', l);
