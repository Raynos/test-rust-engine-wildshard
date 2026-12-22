const file=async()=>(await navigator.storage.getDirectory()).getFileHandle('pack',{create:true}); let h, total;
onmessage=async({data:m})=>{ const f=await file();
 if(m.write){ const a=await f.createSyncAccessHandle(); const c=new Uint8Array(1<<20); for(let i=0;i<c.length;i+=65536) crypto.getRandomValues(c.subarray(i,i+65536)); const t=performance.now(); for(let i=0;i<m.write;i++) a.write(c,{at:i*(1<<20)}); a.flush(); a.close(); postMessage({wroteMBs:Math.round(m.write*1048.576/(performance.now()-t))}); return; }
 h ??= await f.createSyncAccessHandle({mode:'read-only'}); total ??= h.getSize(); const mem=new WebAssembly.Memory({initial:16,maximum:16}); const b=new Uint8Array(mem.buffer,0,m.read), t=[]; let x=m.seed*2654435761>>>0;
 for(let i=0;i<m.count;i++){ x^=x<<13; x>>>=0; x^=x>>>17; x^=x<<5; x>>>=0; const a=performance.now(); h.read(b,{at:Math.floor(x/4294967296*(total/m.read))*m.read}); t.push(performance.now()-a); }
 postMessage({t}); };
