import http from 'node:http'; import fs from 'node:fs'; import {execFileSync} from 'node:child_process'; import path from 'node:path';
const dir = path.dirname(new URL(import.meta.url).pathname), profile = process.argv[2], port = +process.argv[3];
const big = Buffer.allocUnsafe(64<<20); let x = 123456789; for (let i=0;i<big.length;i+=4){ x^=x<<13; x^=x>>>17; x^=x<<5; big.writeInt32LE(x|0,i);} 
const walk = d => fs.readdirSync(d,{withFileTypes:true}).flatMap(e=> e.isDirectory()? walk(path.join(d,e.name)) : [path.join(d,e.name)]);
http.createServer((q,r)=>{ const u=new URL(q.url,'http://x'); const h={'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Access-Control-Allow-Origin':'*'};
 if(u.pathname==='/result'){ let b=''; q.on('data',d=>b+=d); q.on('end',()=>{ fs.appendFileSync(process.argv[4], b+'\n'); r.writeHead(200,h); r.end(); if(b.includes('"done"')) setTimeout(()=>process.exit(0),200); }); return; }
 if(u.pathname==='/evict'){ const files=walk(profile).filter(f=>{try{return fs.statSync(f).size>=(1<<20)*+(u.searchParams.get('min')||8)}catch{return false}}); let o=''; try{o=execFileSync(dir+'/evict',files).toString()}catch(e){o=String(e)} r.writeHead(200,h); r.end(o); return; }
 if(u.pathname==='/big'){ const m=/bytes=(\d+)-(\d+)/.exec(q.headers.range||''); const c={...h,'Content-Type':'application/octet-stream','Accept-Ranges':'bytes','ETag':'"v1"','Cache-Control': u.searchParams.has('keep')?'public, max-age=31536000, immutable':'no-store'};
  if(m){const a=+m[1],b=+m[2]; r.writeHead(206,{...c,'Content-Range':`bytes ${a}-${b}/${big.length}`,'Content-Length':b-a+1}); r.end(big.subarray(a,b+1));}
  else { const n=+(u.searchParams.get('n')||big.length), at=+(u.searchParams.get('at')||0); r.writeHead(200,{...c,'Content-Length':n}); r.end(big.subarray(at,at+n)); } return; }
 const f=u.pathname==='/'?'/index.html':u.pathname; try{ const b=fs.readFileSync(dir+f); r.writeHead(200,{...h,'Content-Type':f.endsWith('.html')?'text/html':f.endsWith('.wasm')?'application/wasm':'text/javascript'}); r.end(b);}catch{ r.writeHead(404,h); r.end(); }
}).listen(port,'127.0.0.1');
