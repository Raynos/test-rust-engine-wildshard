// What moves in the room, how far and how often? Runs the room's own loop and watches every object.
import { buildRoom } from '../src/build-room.ts';
import { run } from '../src/still-life.ts';
const seconds = Number(process.argv[2] ?? 60), dt = 1 / 30;
const { scene, zone } = buildRoom(0.01);
const step = run(zone, (n, w) => console.log('STOPPED', n, w));
const all: any[] = []; scene.traverse((o) => { all.push(o); });
const first = all.map((o) => { o.updateMatrix(); return o.matrix.toArray(); }), stat = all.map(() => ({ moved: 0, turn: 0, scale: 0, seen: 0 }));
const p0 = all.map((o) => o.position.clone()), q0 = all.map((o) => o.quaternion.clone()), s0 = all.map((o) => o.scale.clone()), v0 = all.map((o) => o.visible), flips = all.map(() => 0);
for (let t = 0; t < seconds; t += dt) {
  step(dt);
  all.forEach((o, i) => { const s = stat[i]; s.moved = Math.max(s.moved, o.position.distanceTo(p0[i])); s.turn = Math.max(s.turn, o.quaternion.angleTo(q0[i])); s.scale = Math.max(s.scale, o.scale.distanceTo(s0[i])); if (o.visible !== v0[i]) flips[i]++; });
}
const label = (o: any): string => { const l: string[] = []; for (let a = o; a && a !== scene; a = a.parent) l.unshift(a.name || a.type + (a.parent ? a.parent.children.indexOf(a) : '')); return l.join('/'); };
const drawn = (o: any): number => { let n = 0; o.traverse((c: any) => { if (c.isMesh) n += (c.geometry.index?.count ?? 0) / 3; }); return Math.round(n); };
all.forEach((o, i) => { const s = stat[i]; if (s.moved > 1e-4 || s.turn > 1e-3 || s.scale > 1e-4 || flips[i]) { const w = o.getWorldPosition(p0[i].clone()); console.log(`${s.moved.toFixed(3).padStart(8)} m ${(s.turn * 57.3).toFixed(1).padStart(6)} deg scale ${s.scale.toFixed(2)} flip ${flips[i] > 0 ? 'y' : '-'} ${String(drawn(o)).padStart(6)} tris at ${w.toArray().map(Math.round)}  ${label(o)}`); } });
void first;
