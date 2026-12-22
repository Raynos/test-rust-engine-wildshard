// Is the port still the room? Matches every mesh by shape and place. Usage: node tools/compare-room.ts room.json
import { readFileSync } from 'node:fs';
import { Scene } from 'three';
import { Flows } from '../src/room/world/flow.ts';
import { Sites } from '../src/room/world/sites.ts';
import { ZONE } from '../src/room/world/layout.ts';
import { buildWorld } from '../src/room/game/buildWorld.ts';
import { Physics } from '../src/cuts/solids.ts';
import { manifest, type Row } from './manifest.ts';
const room = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { rows: Row[] };
const scene = new Scene(); buildWorld({ scene, physics: new Physics(ZONE.cloudY) as any, sites: new Sites(), flows: new Flows(), grassDensity: 1 });
const mine = manifest(scene), key = (r: Row) => `${r.geo} ${r.at} ${r.inst}`, bag = new Map<string, number>();
for (const r of mine) bag.set(key(r), (bag.get(key(r)) ?? 0) + 1);
const lost = room.rows.filter((r) => { const n = bag.get(key(r)) ?? 0; if (n) bag.set(key(r), n - 1); return !n; });
const extra = mine.filter((r) => { const n = bag.get(key(r)) ?? 0; if (n > 0) { bag.set(key(r), n - 1); return true; } return false; });
const sum = (rs: Row[]) => `${rs.length} meshes, ${Math.round(rs.reduce((a, r) => a + r.tris, 0))} triangles, ${rs.reduce((a, r) => a + (r.inst > 1 ? r.inst : 0), 0)} copies`;
console.log('room  ', sum(room.rows)); console.log('zone  ', sum(mine)); console.log('only in room', sum(lost)); console.log('only in zone', sum(extra));
const show = (t: string, rs: Row[]) => { const by = new Map<string, number>(); for (const r of rs) by.set(`${r.name} (${Math.round(r.tris)} tris)`, (by.get(`${r.name} (${Math.round(r.tris)} tris)`) ?? 0) + 1); for (const [k, n] of [...by].slice(0, 40)) console.log(`  ${t} ${n} x ${k}`); };
show('-', lost); show('+', extra);
