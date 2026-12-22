import fs from 'node:fs'; import {performance} from 'node:perf_hooks';
const {instance:{exports:x}}=await WebAssembly.instantiate(fs.readFileSync(process.argv[2]),{});
for(const f of process.argv.slice(3)){
  const b=fs.readFileSync(f); const p=x.room(b.length)>>>0; new Uint8Array(x.memory.buffer).set(b,p);
  for(const tiles of [0,1]){
    x.run(p,b.length,tiles);
    const c=process.cpuUsage(), t=performance.now(); const n=x.run(p,b.length,tiles); const u=process.cpuUsage(c);
    console.log(f.split('/').pop(), tiles?'tiles':'pages', (n/1e6).toFixed(0)+' MB raw,', (n/(u.user+u.system)).toFixed(0)+' MB/s by processor time,', (n/1e3/(performance.now()-t)).toFixed(0)+' MB/s by the clock');
  }
}
