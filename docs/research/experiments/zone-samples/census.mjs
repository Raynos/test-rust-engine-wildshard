// node census.mjs nd1|nd2 : own headless browser, own port, counts the live three.js scene
import http from 'node:http'; import {readFileSync,existsSync,writeFileSync} from 'node:fs'; import {join,extname} from 'node:path';
import {createRequire} from 'node:module'; const pw=createRequire('/Users/raynos/projects/games/wildshard/shard-format/package.json')('playwright');
const B='/private/tmp/claude-501/s/418837297372/scratchpad/zone-samples/', which=process.argv[2], D=B+which+'/dist';
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=join(D,p);if(!f.startsWith(D)||!existsSync(f)){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':T[extname(f)]||'application/octet-stream'});r.end(readFileSync(f));});
await new Promise(r=>srv.listen(0,'127.0.0.1',r)); const url=`http://127.0.0.1:${srv.address().port}/`;
const b=await pw.chromium.launch({executablePath:process.env.HOME+'/Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell',args:['--mute-audio','--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--enable-unsafe-webgpu']});
const p=await b.newPage({viewport:{width:1280,height:720}}); p.on('pageerror',e=>console.log('ERR',String(e).slice(0,200)));
await p.goto(url+(process.argv[3]||'')); 
const census=`(scene)=>{const g=new Map(),m=new Map(),t=new Map();let meshes=0,placed=0,inst=0,ik=0,sk=0,li=0;let lo=1e9,hi=-1e9;const by={};
scene.updateMatrixWorld(true);scene.traverse(o=>{if(o.isLight)li++;if(!o.isMesh&&!o.isPoints&&!o.isLine)return;meshes++;const G=o.geometry;const n=(G.index?G.index.count:(G.attributes.position?.count||0))/3;if(!g.has(G))g.set(G,n);const c=o.isInstancedMesh?o.count:(G.isInstancedBufferGeometry&&Number.isFinite(G.instanceCount)?G.instanceCount:1);if(c!==1||o.isInstancedMesh){ik++;inst+=c;}placed+=o.isMesh?n*c:0;if(o.isSkinnedMesh)sk++;for(const x of[].concat(o.material||[])){m.set(x,x.type);for(const v of Object.values(x))if(v&&v.isTexture)t.set(v,1);for(const u of Object.values(x.uniforms||{}))if(u.value&&u.value.isTexture)t.set(u.value,1);}
let r=o;while(r.parent&&r.parent!==scene)r=r.parent;const k=r.name||r.type;by[k]=(by[k]||0)+n*c;});
let by2=Object.entries(by).sort((a,b)=>b[1]-a[1]).slice(0,14).map(([k,v])=>k+':'+Math.round(v));const cl={};for(const x of m.values())cl[x]=(cl[x]||0)+1;let bytes=0;for(const G of g.keys()){for(const a of Object.values(G.attributes))bytes+=a.array?.byteLength||a.data?.array?.byteLength||0;bytes+=G.index?.array?.byteLength||0;}
const tx=[...t.keys()].map(x=>[x.image?.width||0,x.image?.height||0,x.image?.depth||1]);
return {meshes,geoms:g.size,uniqueTris:Math.round([...g.values()].reduce((a,b)=>a+b,0)),placed:Math.round(placed),instKinds:ik,inst,skinned:sk,lights:li,materials:m.size,classes:cl,textures:tx.length,tx:tx.slice(0,40),bufMB:Math.round(bytes/1e5)/10,by:by2};}`;
if(which==='nd1'){ await p.waitForFunction(()=>window.__dbg&&window.__dbg.frames>10,null,{timeout:180000});
 console.log('boot',JSON.stringify(await p.evaluate(`(${census})(__dbg.pipe.scene)`)));
 const lv=await p.evaluate(async()=>{const o=[];for(let L=1;L<=9;L++){const b=await __dbg.city.ensure(L);const s=b.stats||{};o.push([L,Object.keys(b)]);}return o;}); console.log('levels',JSON.stringify(lv).slice(0,500));
 console.log('all9',JSON.stringify(await p.evaluate(`(${census})(__dbg.pipe.scene)`)));
 console.log('perlevel',JSON.stringify(await p.evaluate(`[...__dbg.city.levels].map(([L,b])=>{const c=(${census})(b.group);return [L,c.meshes,c.uniqueTris,c.placed,c.inst,c.materials,b.boxes?.length,b.tris?.idx?.length/3]})`)));
 await p.screenshot({path:B+which+'.png'});
} else { await p.waitForTimeout(3000); await p.waitForFunction(()=>window.__city,null,{timeout:240000}).catch(e=>console.log('no city',String(e).slice(0,100))); await p.waitForTimeout(15000);
 console.log(await p.evaluate(()=>Object.keys(window.__city.view||{}).join()+' | '+Object.keys(window.__city.skyline||{}).join()+' | '+Object.keys(window.__city.look||{}).join()+' | '+Object.keys(window.__city.stream||{}).join()));
 console.log('boot',JSON.stringify(await p.evaluate(`(${census})(__city.view.scene||__city.view.root||__city.view)`).catch(e=>String(e).slice(0,300)))); await p.screenshot({path:B+which+'.png'}); }
await b.close(); srv.close();
