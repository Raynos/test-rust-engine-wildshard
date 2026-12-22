// bun run.ts <room>...   runs each room script in its own process and prints a short result
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
for (const r of process.argv.slice(2)) {
  const t0 = performance.now();
  const p = spawnSync('bun', [`${import.meta.dir}/${r}.ts`], { encoding: 'utf8', timeout: 400_000, maxBuffer: 1 << 28 });
  const s = ((performance.now() - t0) / 1000).toFixed(1);
  writeFileSync(`${import.meta.dir}/log-${r}.txt`, p.stdout + '\n--- stderr\n' + p.stderr);
  console.log(`######## ${r} exit ${p.status} wall ${s}s\n${p.stdout.slice(0, 5500)}\n${p.status ? p.stderr.slice(-1800) : p.stderr.slice(0, 400)}`);
}
