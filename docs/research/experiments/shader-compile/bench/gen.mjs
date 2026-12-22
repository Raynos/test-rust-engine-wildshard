// Structurally random typed shading functions (op weights follow the live-zone graph census). Each seed = a different program.
export const rng = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const PRE = `struct Frame{vp:mat4x4f,svp:array<mat4x4f,3>,cam:vec4f,time:vec4f}
struct Mat{p:array<vec4f,8>}
struct Env{sun:vec4f,sunCol:vec4f,skyA:vec4f,skyB:vec4f,fog:vec4f,air:vec4f,x:vec4f,y:vec4f}
struct Inst{m:mat3x4f,mat:u32,env:u32,morph:f32,pad:u32}
@group(0)@binding(0) var<uniform> F:Frame;
@group(0)@binding(1) var<storage,read> VB:array<u32>;
@group(0)@binding(2) var<storage,read> IB:array<Inst>;
@group(0)@binding(3) var<storage,read> M:array<Mat>;
@group(0)@binding(4) var<storage,read> EV:array<Env>;
@group(0)@binding(5) var T:texture_2d_array<f32>;
@group(0)@binding(6) var S:sampler;
@group(0)@binding(7) var SH:texture_depth_2d_array;
@group(0)@binding(8) var SC:sampler_comparison;
struct VO{@builtin(position)pos:vec4f,@location(0)w:vec3f,@location(1)n:vec3f,@location(2)uv:vec2f,@location(3)c:vec4f,@location(4)@interpolate(flat)id:vec2u,@location(5)fade:f32}
struct Sf{col:vec3f,rough:f32,n:vec3f,ao:f32,em:vec3f,a:f32}
fn h2(p:vec2f)->f32{var q=fract(vec3f(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
fn ns(p:vec2f)->f32{let i=floor(p);let f=fract(p);let u=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2f(1,0)),u.x),mix(h2(i+vec2f(0,1)),h2(i+vec2f(1,1)),u.x),u.y);}
fn n3(p:vec3f)->f32{return mix(ns(p.xz+p.y*.37),ns(p.xy*1.3+p.z*.21),.5);}
fn sdiv(a:f32,b:f32)->f32{return a/select(b,1e-4,abs(b)<1e-4);}
fn shd(w:vec3f,d:f32)->f32{var c=0;if(d>30.){c=1;}if(d>120.){c=2;}let q=F.svp[c]*vec4f(w,1);let uv=q.xy*vec2f(.5,-.5)+.5;var s=0.;for(var i=0;i<4;i++){let o=vec2f(f32(i&1),f32(i>>1))-.5;s+=textureSampleCompareLevel(SH,SC,uv+o/1024.,c,q.z-.002);}return s*.25;}
fn lit(s:Sf,v:VO)->vec4f{let e=EV[v.id.y];let V=normalize(F.cam.xyz-v.w);let d=distance(F.cam.xyz,v.w);let L=e.sun.xyz;let H=normalize(L+V);let nl=max(dot(s.n,L),0.);let nh=max(dot(s.n,H),0.);let a=s.rough*s.rough+.01;let k=nh*nh*(a*a-1.)+1.;let sp=a*a/(3.1416*k*k)*.25;let sh=shd(v.w+v.n*.05,d);let am=mix(e.skyB.rgb,e.skyA.rgb,s.n.y*.5+.5);var c=s.col*(e.sunCol.rgb*nl*sh+am*s.ao)+e.sunCol.rgb*sp*nl*sh*.04+s.em;let f=1.-exp(-d*e.fog.w);c=mix(c,e.fog.rgb,f);return vec4f(c,s.a);}
`;
function fn(r, ops, name, stage) {
  const pools = { f: [], v2: [], v3: [] }, used = new Set(), out = []; let n = 0, tex = 0, noi = 0;
  const lit = () => (r() * 4 + .05).toFixed(3);
  const seed = stage === 'v' ? [['f', 'w.x'], ['f', 'w.y'], ['f', 'w.z'], ['v2', 'w.xz'], ['v3', 'w'], ['v3', 'nn'], ['f', 't']] : [['f', 'v.w.y'], ['v2', 'v.uv'], ['v2', 'v.w.xz'], ['v3', 'v.w'], ['v3', 'v.n'], ['v3', 'v.c.rgb'], ['f', 'v.c.a'], ['f', 't'], ['v3', 'V'], ['f', 'm.p[' + (r() * 8 | 0) + '].x'], ['v3', 'm.p[' + (r() * 8 | 0) + '].yzw'], ['v2', 'm.p[' + (r() * 8 | 0) + '].zw']];
  for (const [t, e] of seed) { pools[t].push(e); used.add(e); }
  const pick = (t) => { const p = pools[t]; const un = p.filter((x) => !used.has(x)); const x = un.length && r() < .65 ? un[r() * un.length | 0] : p[Math.max(0, p.length - 1 - (r() * r() * p.length | 0))]; used.add(x); return x; };
  const put = (t, e) => { const id = 'x' + n++; out.push(`let ${id}=${e};`); pools[t].push(id); return id; };
  const T = { f: 'f32', v2: 'vec2f', v3: 'vec3f' };
  const any = () => { const x = r(); return x < .5 ? 'f' : x < .68 ? 'v2' : 'v3'; };
  while (n < ops) { const x = r(), t = any(), a = () => pick(t);
    if (x < .28) put(t, r() < .35 ? `${a()}*${lit()}` : `${a()}*${a()}`);
    else if (x < .42) put(t, r() < .4 ? `${a()}+${lit()}` : `${a()}+${a()}`);
    else if (x < .50) put(t, `${a()}-${a()}`);
    else if (x < .53) put('f', `sdiv(${pick('f')},${pick('f')}+${lit()})`);
    else if (x < .58) put(t, `fract(${a()}*${lit()})`);
    else if (x < .63) put(t, `mix(${a()},${a()},clamp(${pick('f')},0.,1.))`);
    else if (x < .67) put(t, `${r() < .6 ? 'max' : 'min'}(${a()},${a()})`);
    else if (x < .71) put('f', `dot(${r() < .6 ? pick('v3') + ',' + pick('v3') : pick('v2') + ',' + pick('v2')})`);
    else if (x < .74) put(t, `select(${a()},${a()},${pick('f')}${r() < .5 ? '<' : '>'}${lit()})`);
    else if (x < .775) put('f', `smoothstep(${(r() * .5).toFixed(3)},${(r() * .5 + .6).toFixed(3)},${pick('f')})`);
    else if (x < .81) put('f', `${pick(r() < .5 ? 'v3' : 'v2')}.${'xy'[r() * 2 | 0]}`);
    else if (x < .84) put(r() < .5 ? 'v3' : 'v2', '') && fixLast();
    else if (x < .87) put(t, `${r() < .6 ? 'sin' : 'cos'}(${a()}*${lit()})`);
    else if (x < .90) put(t, `${['floor', 'abs', 'step'][r() * 2 | 0]}(${a()}*${lit()})`);
    else if (x < .92) put('f', `pow(clamp(${pick('f')},0.,1.),${lit()})`);
    else if (x < .93) put('f', `exp(-abs(${pick('f')}))`);
    else if (x < .945) put('v3', `normalize(${pick('v3')}+vec3f(.01,.02,.03))`);
    else if (x < .955) put('f', `length(${pick(r() < .5 ? 'v3' : 'v2')})`);
    else if (x < .965 && stage !== 'v') { if (tex < 4) { tex++; const g = lit(); put('v3', `textureSampleGrad(T,S,${pick('v2')}*${g},u32(m.p[${r() * 8 | 0}].w),dx*${g},dy*${g}).rgb`); } }
    else if (x < .98) { if (noi < 1 + ops / 40) { noi++; put('f', r() < .7 ? `ns(${pick('v2')}*${lit()})` : `n3(${pick('v3')}*${lit()})`); } }
    else { // a real branch with private work
      const id = 'x' + n++; const y = pick('f'), p = pick('v2'), q = pick('v3'), z = pick('v3'); let c = `var ${id}=${z};if(${y}>${lit()}){`; let l = q; for (let i = 0, k = 2 + r() * 5 | 0; i < k; i++) { c += `let b${id}_${i}=${[`fract(${l}*${lit()})`, `${l}*ns(${p}*${lit()})`, `cross(${l},${z})+${lit()}`, `mix(${l},${z},${lit()}*.2)`, `abs(sin(${l}+${lit()}))`][r() * 5 | 0]};`; l = `b${id}_${i}`; } out.push(c + `${id}=${l};}`); pools.v3.push(id); }
    function fixLast() { const l = out.length - 1, id = 'x' + (n - 1), isV3 = pools.v3[pools.v3.length - 1] === id; const pool = isV3 ? pools.v3 : pools.v2; pool.pop(); out[l] = `let ${id}=${isV3 ? `vec3f(${pick('f')},${pick('f')},${pick('f')})` : `vec2f(${pick('f')},${pick('f')})`};`; pool.push(id); return true; }
  }
  const un = (t) => pools[t].filter((x) => !used.has(x)); const f = un('f'), v2 = un('v2'), v3 = un('v3');
  const S1 = f.concat(v2.map((x) => `dot(${x},vec2f(.3,.7))`)).map((x) => `fract(${x})`), S3 = v3.map((x) => `fract(${x})`);
  if (stage === 'v') return `fn ${name}(w:vec3f,nn:vec3f,t:f32)->vec3f{${out.join('')}let q=${S3.concat(['nn*.1']).join('+')};let k=${S1.concat(['.1']).join('+')};return clamp(q*k*.05,vec3f(-.5),vec3f(.5));}\n`;
  const third = (a, i) => a.filter((_, j) => j % 3 === i);
  return `fn ${name}(v:VO,m:Mat,V:vec3f,t:f32,dx:vec2f,dy:vec2f)->Sf{${out.join('')}var s:Sf;s.col=(${third(S3, 0).concat(['v.c.rgb']).join('+')})*.3;s.rough=clamp(${third(S1, 0).concat(['.2']).join('+')},.05,1.);s.n=normalize(v.n+(${third(S3, 1).concat(['vec3f(0)']).join('+')})*.2);s.ao=clamp(${third(S1, 1).concat(['.5']).join('+')},0.,1.);s.em=(${third(S3, 2).concat(['vec3f(0)']).join('+')})*.02;s.a=clamp(${third(S1, 2).concat(['.9']).join('+')},0.,1.);return s;}\n`;
}
export function group(seed, count, ops, mask = false) {
  if (ops < 0) { const r = rng(seed); return { sz: [1], code: `@vertex fn vs(@builtin(vertex_index)i:u32)->@builtin(position) vec4f{return vec4f(f32(i)*${r()},${r()},0,1);}\n@fragment fn fs(@builtin(position)p:vec4f)->@location(0) vec4f{return fract(p*${r()}+${r()});}` }; }
  const r = rng(seed); let c = PRE, vs = '', fs = ''; const sz = [];
  for (let i = 0; i < count; i++) { const o = Math.max(12, Math.round(ops * (.6 + r() * .8))); const s = fn(r, o, 'S' + i, 'f'); sz.push(s.length); c += s; fs += `case ${i}u:{s=S${i}(v,m,V,F.time.x,dx,dy);}`; if (r() < .38) { c += fn(r, Math.max(8, o * .25 | 0), 'D' + i, 'v'); vs += `case ${i}u:{o=D${i}(w,n,F.time.x);}`; } }
  c += `@vertex fn vs(@builtin(vertex_index)vi:u32,@builtin(instance_index)ii:u32)->VO{let I=IB[ii];let b=(vi%4096u)*5u;let a0=VB[b];let a1=VB[b+1];let a2=VB[b+2];let a3=VB[b+3];let a4=VB[b+4];var p=vec3f(unpack2x16unorm(a0),unpack2x16unorm(a1).x);let n=normalize(unpack4x8snorm(a3).xyz+vec3f(0,.01,0));var w=vec4f(p,1)*mat3x4f(I.m[0],I.m[1],I.m[2]);var o=vec3f(0);switch(I.mat&7u){${vs}default:{}}w+=o*I.morph;var v:VO;v.w=w;v.n=n;v.uv=unpack2x16float(a4);v.c=unpack4x8unorm(a2);v.id=vec2u(I.mat,I.env);v.fade=I.morph;v.pos=F.vp*vec4f(w,1);return v;}
@fragment fn fs(v:VO)->@location(0) vec4f{let m=M[v.id.x];let V=normalize(F.cam.xyz-v.w);let dx=dpdx(v.uv);let dy=dpdy(v.uv);var s:Sf;switch(v.id.x&7u){${fs}default:{}}${mask ? 'if(s.a<.5){discard;}' : ''}let c=lit(s,v);let base=v.c.rgb*(.4+.6*v.n.y);return vec4f(mix(base,c.rgb,v.fade),1);}`;
  return { code: c, sz };
}
if (process.argv[1]?.endsWith('gen.mjs')) { for (const o of [60, 150, 600]) for (const c of [1, 8]) { const g = group(7, c, o); console.log(o, c, 'KB', (g.code.length / 1024).toFixed(1), 'fn', Math.round(g.sz.reduce((a, b) => a + b) / c)); } const { writeFileSync } = await import('node:fs'); writeFileSync('/private/tmp/claude-501/s/418837297372/scratchpad/custom-shaders/out/t.wgsl', group(7, 8, 150).code); writeFileSync('/private/tmp/claude-501/s/418837297372/scratchpad/custom-shaders/out/t2.wgsl', group(9, 8, 600).code); }
