const tell = o => fetch('/result',{method:'POST',body:JSON.stringify(o)}); const q=(t,p)=>+t.sort((a,b)=>a-b)[Math.floor((t.length-1)*p)].toFixed(2);
const frame=()=>new Promise(r=>requestAnimationFrame(r));
const main=async()=>{
 const ad=await navigator.gpu.requestAdapter(); const dev=await ad.requestDevice(); const inf=ad.info; await tell({adapter:[inf.vendor,inf.architecture,inf.description]});
 const U=GPUBufferUsage; const pool=dev.createBuffer({size:128<<20,usage:U.STORAGE|U.COPY_DST}); const asks=dev.createBuffer({size:256<<10,usage:U.STORAGE|U.COPY_SRC});
 const mod=dev.createShaderModule({code:`@group(0)@binding(0) var<storage,read_write> o:array<u32>; @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g:vec3u){ var x=g.x; for(var i=0u;i<LOOPSu;i++){ x=x*1664525u+1013904223u; x^=x>>7u; } o[g.x%65536u]=x; }`.replace('LOOPS','3000')});
 const pipe=dev.createComputePipeline({layout:'auto',compute:{module:mod,entryPoint:'main'}}); const bg=dev.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:asks}}]});
 // Pieces from the store, as large as groups are.
 const f=await (await navigator.storage.getDirectory()).getFileHandle('pack',{create:true}); const h=await f.createSyncAccessHandle(); const c=new Uint8Array(1<<20).map((_, i)=>i*31); for(let i=0;i<1024;i++) h.write(c,{at:i<<20}); h.flush();
 const mem=new WebAssembly.Memory({initial:256,maximum:256}); const P=16384;
 const rings=Array.from({length:8},()=>({b:dev.createBuffer({size:256<<10,usage:U.MAP_READ|U.COPY_DST}),busy:false}));
 for(const [name,groups,load] of [['light frame',2000,0],['heavy frame',30000,0],['light frame, 8 MB loaded in each',2000,512],['heavy frame, 8 MB loaded in each',30000,512]]) {
  if(load) await (await fetch('/evict')).text();
  const lagF=[],lagMs=[],cpu=[],done=[],gap=[]; let n=0,last=0;
  for(;n<240;n++){ const t=await frame(); if(last) gap.push(t-last); last=t; const a=performance.now();
   for(let i=0;i<load;i++){ const b=new Uint8Array(mem.buffer,i*P,P); h.read(b,{at:Math.floor(Math.random()*65536)*P}); dev.queue.writeBuffer(pool,Math.floor(Math.random()*8192)*P,b); }
   if(load) cpu.push(performance.now()-a);
   const e=dev.createCommandEncoder(), p=e.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0,bg); p.dispatchWorkgroups(groups); p.end();
   const r=rings.find(r=>!r.busy); if(r) e.copyBufferToBuffer(asks,0,r.b,0,256<<10); dev.queue.submit([e.finish()]); const s=performance.now(), at=n;
   dev.queue.onSubmittedWorkDone().then(()=>done.push(performance.now()-s));
   if(r){ r.busy=true; r.b.mapAsync(1).then(()=>{ new Uint32Array(r.b.getMappedRange())[0]; r.b.unmap(); r.busy=false; lagF.push(n-at); lagMs.push(performance.now()-s); }); }
  }
  await dev.queue.onSubmittedWorkDone();
  await tell({name, frameMs:q(gap,.5), cardDoneMs:[q(done,.5),q(done,.95)], readBackMs:[q(lagMs,.5),q(lagMs,.95)], readBackFrames:[q(lagF,.5),q(lagF,.95),q(lagF,1)], readsAndWritesMs: load?[q(cpu,.5),q(cpu,.95)]:undefined});
 }
 // A sudden turn: 24 MB in one go.
 for(const mb of [8,24,64]) { await (await fetch('/evict')).text(); const n=mb*64, a=performance.now(); for(let i=0;i<n;i++){ const b=new Uint8Array(mem.buffer,(i&511)*P,P); h.read(b,{at:Math.floor(Math.random()*65536)*P}); dev.queue.writeBuffer(pool,(i&8191)*P,b); } const m=performance.now(); await dev.queue.onSubmittedWorkDone(); await tell({name:`${mb} MB cold from the store to the card, one worker`,cpuMs:+(m-a).toFixed(1),untilOnCardMs:+(performance.now()-a).toFixed(1)}); }
 await tell({done:'done'});
};
main().catch(e=>tell({err:String(e&&e.stack||e),done:'done'}));
