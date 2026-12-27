// What stands in the way at road height? Draws a map of the travel layout, 1 m a pixel, and a cost map to plan on.
//   node tools/road-map.ts <out.ppm>
// Grey = open air, green = land near road height, dark green = land too high or low, red = something built there.
import { writeFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { buildRoom } from '../src/build-room.ts';
import { ROADS, line, travel } from '../src/travel.ts';
travel.on = true;
const out = process.argv[2], S = 500, half = S / 2, ROAD = 250, LOW = 1, HIGH = 9;
const { scene, world } = buildRoom(0.01), land = new Float32Array(S * S).fill(NaN), block = new Uint16Array(S * S);
const cell = (x: number, z: number): number => { const i = Math.floor(x + half), j = Math.floor(z + half); return i < 0 || j < 0 || i >= S || j >= S ? -1 : j * S + i; };
for (const isl of world.islands) {
  const d = isl.def; if (d.y < 225 || d.y > 285) continue;
  for (let x = d.x - d.r * 1.5; x <= d.x + d.r * 1.5; x += .5) for (let z = d.z - d.r * 1.5; z <= d.z + d.r * 1.5; z += .5) { const y = isl.topY(x, z), c = cell(x, z); if (y !== null && c >= 0 && !(land[c] > y)) land[c] = y; }
}
const top = (o: any): any => { while (o.parent && o.parent !== scene) o = o.parent; return o; };
const p = new Vector3(), a = new Vector3(), b = new Vector3(), names = new Map<number, string>(), tree = new Uint8Array(S * S);
scene.updateMatrixWorld(true);
scene.traverse((o: any) => {
  if (!o.isMesh || !o.visible || o.isInstancedMesh) return;
  const u = o.material.uniforms ?? {}, g = o.geometry, pos = g.attributes.position;
  if (u.uWheelMarks || u.uSpeed || u.uFade || u.uThin || u.uCloud || !g.index || !pos) return;     // land, wind, grass, storm
  const box = g.boundingBox ?? (g.computeBoundingBox(), g.boundingBox); if (!box) return;
  const ix = g.index.array, m = o.matrixWorld, end = Math.min(ix.length, g.drawRange.start + g.drawRange.count);
  for (let t = g.drawRange.start; t < end; t += 3) {
    a.fromBufferAttribute(pos, ix[t]).applyMatrix4(m); if (a.y < ROAD - 14 || a.y > ROAD + 24) continue;
    for (let k = 0; k < 3; k++) {
      a.fromBufferAttribute(pos, ix[t + k]).applyMatrix4(m); b.fromBufferAttribute(pos, ix[t + ((k + 1) % 3)]).applyMatrix4(m);
      const n = Math.max(1, Math.ceil(a.distanceTo(b)));
      for (let s = 0; s < n; s++) { p.lerpVectors(a, b, s / n); const c = cell(p.x, p.z); if (c < 0) continue; const ground = Math.abs(land[c] - ROAD) < 6 ? Math.max(ROAD, land[c]) : ROAD; if (p.y > ground + LOW && p.y < ground + HIGH) { block[c]++; if (u.uShoot) tree[c] = 1; else tree[c] |= 2; if (!names.has(c)) { let l = ''; for (let q = o; q && q !== scene; q = q.parent) if (q.name) { l = q.name; break; } names.set(c, l || `scene ${scene.children.indexOf(top(o))} ${o.type}`); } } }
    }
  }
});
const px = Buffer.alloc(S * S * 3);
for (let i = 0; i < S * S; i++) { const h = land[i] - ROAD, c = tree[i] === 1 ? [235, 150, 60] : block[i] > 0 ? [200, 40, 40] : Number.isNaN(h) ? [205, 200, 215] : Math.abs(h) < 4 ? [120, 190, 90] : h > 0 ? [60, 110, 50] : [90, 130, 130]; px.set(c, i * 3); }
for (const r of ROADS) for (const q of line(r)) { const c = cell(q.x, q.z); if (c >= 0) px.set([255, 200, 0], c * 3); }
writeFileSync(out, Buffer.concat([Buffer.from(`P6\n${S} ${S}\n255\n`), px]));
writeFileSync(out.replace(/\.\w+$/, '.json'), JSON.stringify({ land: [...land].map((v) => (Number.isNaN(v) ? null : +v.toFixed(1))), block: [...block], names: Object.fromEntries(names) }));
console.log(world.islands.length, 'islands', world.layout.rocks.length, 'rocks; blocked cells', block.filter((v) => v > 0).length);
