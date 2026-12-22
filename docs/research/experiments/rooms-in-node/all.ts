// every room, seeds 1, 1 again, and 2: numbers and hashes in one table
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const rows: any[] = [];
for (const r of ['sky-reach', 'driftwood', 'nalati', 'mossgate', 'brasscap', 'signal-dunes', 'cratefall', 'pine-hollow']) {
  const h: string[] = [], shas: string[] = [], wall: number[] = []; let o: any;
  for (const seed of ['1', '1', '2']) {
    const t0 = performance.now();
    const p = spawnSync('bun', [`${import.meta.dir}/${r}.ts`], { encoding: 'utf8', env: { ...process.env, EMIT: '1', SEED: seed }, maxBuffer: 1 << 28 });
    wall.push(+((performance.now() - t0) / 1000).toFixed(1));
    if (p.status) { console.log(r, seed, 'FAILED', p.stderr.slice(-600)); break; }
    o = JSON.parse(readFileSync(`${import.meta.dir}/out-${r}.json`, 'utf8')); h.push(o.hash); shas.push(o.emitted.sha);
  }
  if (!o) continue;
  const e = o.emitted;
  const row = { r, wall, peakMB: o.peakRssMB, meshes: o.meshes, shapes: o.uniqueGeos, unique: o.uniqueTris, placed: o.placedTris, shown: o.shownTris, inst: o.instances, cap: o.capacity, mats: o.materials, shaders: e.distinctShaders, patched: o.patched, tex: e.textures, texOk: e.texturesWithPixels, blank: e.blankTextures, skipped: e.skipped, lights: e.lights, col: e.colliderKinds, colTris: e.colliderTris, moving: e.movingColliders, MB: e.emittedMB, sameSeedSame: h[0] === h[1] && shas[0] === shas[1], seedMatters: h[0] !== h[2] || shas[0] !== shas[2], files: o.sourceFiles, lines: o.sourceLines, by: o.linesByFolder };
  rows.push(row); console.log(JSON.stringify(row));
}
writeFileSync(`${import.meta.dir}/all.json`, JSON.stringify(rows, null, 1));
