const tell = o => fetch('/result',{method:'POST',body:JSON.stringify(o)});
const stat = (name,size,t,total) => { t.sort((a,b)=>a-b); const q=p=>+t[Math.min(t.length-1,Math.floor(t.length*p))].toFixed(3); return {name,size,n:t.length,MBs:Math.round(size*t.length/total/1e3),median:q(.5),p99:q(.99),worst:q(1)}; };
const SIZES=[4096,16384,65536,262144,1048576];
const GB2=2048;
const main = async () => {
 await tell({ua:navigator.userAgent, isolated:self.crossOriginIsolated, estimate:await navigator.storage.estimate(), persisted: await navigator.storage.persisted?.(), cores:navigator.hardwareConcurrency, mem:navigator.deviceMemory});
 const root=await navigator.storage.getDirectory(); const file=await root.getFileHandle('pack',{create:true});
 let t0=performance.now(); let h=await file.createSyncAccessHandle(); await tell({name:'open handle',ms:performance.now()-t0});
 const chunk=new Uint8Array(1<<20); for(let i=0;i<chunk.length;i+=65536) crypto.getRandomValues(chunk.subarray(i,i+65536));
 t0=performance.now(); for(let i=0;i<GB2;i++) h.write(chunk,{at:i*(1<<20)}); let t1=performance.now(); h.flush(); await tell({name:'write 2 GB',writeMBs:Math.round(2147/((t1-t0)/1e3)),flushMs:performance.now()-t1});
 // Small appends, as pages come in from the network.
 for(const s of [16384,65536,262144]){ const b=chunk.subarray(0,s), t=[]; t0=performance.now(); for(let i=0;i<400;i++){const a=performance.now(); h.write(b,{at:((Math.random()*GB2*(1<<20)/s)|0)*s}); t.push(performance.now()-a);} await tell(stat('opfs write',s,t,performance.now()-t0)); }
 const mem=new WebAssembly.Memory({initial:64,maximum:64}); const shared=new WebAssembly.Memory({initial:64,maximum:64,shared:true});
 const read=async(name,into,cold)=>{ for(const s of SIZES){ if(cold){ await (await fetch('/evict')).text(); } const b=new Uint8Array(into,0,s), t=[]; const n=cold? (s<100000?600:200) : (s<100000?4000:800); t0=performance.now(); for(let i=0;i<n;i++){ const at=Math.floor(Math.random()*(GB2*(1<<20)/s))*s; const a=performance.now(); const got=h.read(b,{at}); t.push(performance.now()-a); if(got!==s) throw 'short '+got; } await tell(stat(name,s,t,performance.now()-t0)); } };
 try{ await read('opfs warm -> ArrayBuffer',new ArrayBuffer(1<<20)); await read('opfs warm -> wasm memory',mem.buffer);}catch(e){await tell({err:String(e)})}
 try{ await read('opfs warm -> shared wasm memory',shared.buffer);}catch(e){await tell({name:'shared wasm',err:String(e)})}
 await tell({name:'evict',out:await (await fetch('/evict')).text()});
 await read('opfs cold -> wasm memory',mem.buffer,true);
 h.close();
 // A second handle in another worker?
 try{ const a=await file.createSyncAccessHandle({mode:'read-only'}), b=await file.createSyncAccessHandle({mode:'read-only'}); await tell({name:'two read-only handles',ok:true}); a.close(); b.close(); }catch(e){await tell({name:'two read-only handles',err:String(e)})}
 // The plain way.
 for(const s of [16384,262144]){ const f=await file.getFile(), t=[]; t0=performance.now(); for(let i=0;i<300;i++){const at=Math.floor(Math.random()*(GB2*(1<<20)/s))*s; const a=performance.now(); await f.slice(at,at+s).arrayBuffer(); t.push(performance.now()-a);} await tell(stat('opfs getFile().slice()',s,t,performance.now()-t0)); }
 // Cache API: one entry a piece, and slices of one large entry.
 const c=await caches.open('p');
 for(const s of [16384,65536,262144,1048576]){ const N=200; let t=[]; t0=performance.now(); for(let i=0;i<N;i++){const a=performance.now(); await c.put(`/p/${s}/${i}`,new Response(chunk.slice(0,s))); t.push(performance.now()-a);} await tell(stat('cache put',s,t,performance.now()-t0));
  t=[]; t0=performance.now(); for(let i=0;i<N;i++){const a=performance.now(); await (await c.match(`/p/${s}/${(i*7919)%N}`)).arrayBuffer(); t.push(performance.now()-a);} await tell(stat('cache match',s,t,performance.now()-t0));
  t=[]; t0=performance.now(); await Promise.all(Array.from({length:N},async(_, i)=>{const a=performance.now(); await (await c.match(`/p/${s}/${i}`)).arrayBuffer(); t.push(performance.now()-a);})); await tell(stat('cache match, all at once',s,t,performance.now()-t0)); }
 await c.add('/big'); { const s=65536, t=[]; t0=performance.now(); for(let i=0;i<100;i++){const at=Math.floor(Math.random()*1000)*s; const a=performance.now(); const b=await (await c.match('/big')).blob(); await b.slice(at,at+s).arrayBuffer(); t.push(performance.now()-a);} await tell(stat('cache match, slice of 64 MB',s,t,performance.now()-t0)); }
 // IndexedDB.
 const db=await new Promise((ok,no)=>{const r=indexedDB.open('d',1); r.onupgradeneeded=()=>r.result.createObjectStore('s'); r.onsuccess=()=>ok(r.result); r.onerror=()=>no(r.error);});
 for(const s of [16384,65536,262144,1048576]){ const N=200; t0=performance.now(); await new Promise((ok,no)=>{const x=db.transaction('s','readwrite'); for(let i=0;i<N;i++) x.objectStore('s').put(chunk.slice(0,s),s+':'+i); x.oncomplete=ok; x.onerror=no;}); const w=performance.now()-t0; const t=[]; t0=performance.now(); for(let i=0;i<N;i++){const a=performance.now(); await new Promise((ok,no)=>{const r=db.transaction('s').objectStore('s').get(s+':'+(i*7919)%N); r.onsuccess=()=>ok(r.result.length); r.onerror=no;}); t.push(performance.now()-a);} await tell({...stat('indexeddb get',s,t,performance.now()-t0),putMBs:Math.round(s*N/w/1e3)}); }
 // HTTP ranges from this Mac's own server: the browser's own cost of a request.
 const range=async(s,keep,mode)=>{const at=Math.floor(Math.random()*((64<<20)/s))*s; const r=await fetch('/big'+(keep?'?keep':''),{headers:{Range:`bytes=${at}-${at+s-1}`},cache:mode}); return (await r.arrayBuffer()).byteLength;};
 for(const s of [16384,65536,262144,1048576]){ for(const par of [1,16]){ const N=par===1?200:480; const t=[]; t0=performance.now(); let left=N; await Promise.all(Array.from({length:par},async()=>{while(left-->0){const a=performance.now(); await range(s,false,'no-store'); t.push(performance.now()-a);}})); await tell(stat(`http range x${par}`,s,t,performance.now()-t0)); } }
 for(const s of [65536,262144]){ await (await fetch('/big?keep')).arrayBuffer(); const t=[]; t0=performance.now(); for(let i=0;i<200;i++){const a=performance.now(); await range(s,true,'force-cache'); t.push(performance.now()-a);} await tell(stat('http cache, range',s,t,performance.now()-t0)); }
 await tell({name:'estimate after',e:await navigator.storage.estimate(),done:"done"});
};
main().catch(e=>tell({err:String(e&&e.stack||e),done:"done"}));
