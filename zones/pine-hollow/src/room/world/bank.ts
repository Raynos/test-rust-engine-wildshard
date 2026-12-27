// The Stillwater wash. All heights follow the triangles the hunter walks on.
// The bends, split stake, wrapped fibres and gravel share a single draw.
import * as THREE from 'three';
import { patchMaterial, texPair } from '../../cuts/gfx.ts';
import { mulberry32, smoothstep } from '../core/noise.ts';
import { SHORE_TORCH, wolfMark, RUN_TIME } from '../game/stillwater.ts';
import { BREEZE } from './breeze.ts';
import { Geo, tube } from './treegen.ts';
import { Terrain } from './terrain.ts';

const {x:X,z:Z} = SHORE_TORCH;
const floor = Terrain.heightAt;
const tau = Math.PI * 2;
const V = THREE.Vector3;

// The water surface is at y=0 along this section. The shelf width varies by
// over a metre, so a line at a fixed offset from the prints misses the water.
export function washLine(x: number): number {
  let lo = 127, hi = 155;
  for (let i=0; i<12; i++) {
    const z = (lo+hi)*0.5;
    if (floor(x,z)>0) lo=z;
    else hi=z;
  }
  return (lo+hi)*0.5;
}

function torchWood(g: Geo) {
  const rand = mulberry32(8134);
  const y = floor(X,Z) - 0.265;
  const v = (dx:number,h:number,dz:number) => new V(X+dx+0.028*(h-0.8),y+h,Z+dz);
  const stem = (points: THREE.Vector3[], r: number[], col: number, n: number, fibre = false) => {
    const c = new THREE.Color(col);
    tube(g,points,r,{segs:n,uRep:1,vScale:fibre?6:1,windBase:-1,windTip:-1,cap:true,
      shape:(a,i) => 1+0.061*Math.sin(a*3+i*0.3)+0.05*Math.cos(a*5),
      color:(i,_y,a)=>{const k=(0.68+0.35*rand())*(i===0?0.46:1);a[0]=c.r*k;a[1]=c.g*k;a[2]=c.b*k;}});
  };
  stem([v(0,-.1,0),v(-.008,.29,.005),v(.01,.56,0),v(0,.79,0)], [.049,.051,.046,.056],0x805439,14);
  for (let i=0;i<19;i++) {
    const a=i*2.4, r=.024+.033*rand(), h=.795+rand()*.103;
    const p=(s:number,t:number)=>v(Math.sin(a)*s,t,Math.cos(a)*s);
    stem([p(r*.62,.53),p(r*.99,.708),p(r*1.36,h-.034),p(r*1.52,h)], [.016,.02,.017,.005+rand()*.011], i%4 ? 0x35211b : 0x6f3a22, 6);
    if (i%3===0) stem([p(r*1.24,h-.06),p(r*1.63,h-.024),p(r*1.74,h+.038)], [.009,.008,.0009],0xac5b30,4);
  }
  // A continuous diagonal twist. The knot crosses the last two turns.
  const cord: THREE.Vector3[]=[], radii:number[]=[];
  for(let i=0;i<=216;i++) {
    const u=i/216, a=8.6*tau*u;
    const h=.54+u*.216+.009*Math.sin(a+.3)+.006*Math.sin(a*1.67);
    const r=.059+.021*u+.002*Math.cos(a*2.5);
    cord.push(v(.004+Math.sin(a)*r,h,Math.cos(a)*r));radii.push(.012*(1+.15*Math.sin(a*2.6)));
  }
  stem(cord,radii,0x845439,6,true);
  stem([v(-.06,.74,.01),v(-.065,.67,.062),v(-.038,.56,.066),v(-.07,.52,.063),v(-.106,.505,.08),v(-.126,.45,.079)],
    [.012,.011,.012,.013,.009,.005],0x926348,6,true);
  for(let i=0;i<6;i++) stem([v(-.121,.46,.079),v(-.12-rand()*.015,.433+rand()*.012,.083),v(-.143+rand()*.034,.39+rand()*.036,.066+rand()*.026)],[.003,.002,.0005],0xae7e4d,3);
}

// Flattened river stones. The skew, chips, wet waist and partly buried skirt
// are continuous across the shared ring vertices.
function gravel(g: Geo, rand:()=>number,x:number,z:number,size:number) {
  const y=floor(x,z), n=size>.105?11:size>.046?7:5;
  const a=rand()*tau, s=Math.sin(a), c=Math.cos(a);
  const thick=.31+rand()*.42, wide=.47+rand()*.45;
  const rgb = new THREE.Color([0x68625b,0x5a554b,0x9b8265,0x464344,0x888a7c,0x77655d][Math.floor(rand()*6)]);
  rgb.multiplyScalar(.6+rand()*.49);
  const b=g.count;
  const rings = size>.055 ? [[-.96,.68],[.07,1],[.67,.86],[.96,.43]] : [[-.8,.81],[.5,.98],[.95,.4]];
  for(let j=0;j<rings.length;j++)for(let i=0;i<n;i++) {
    const [h,w]=rings[j], t=tau*i/n;
    const r=w*(.978+.105*Math.sin(3*t+a)+.087*Math.sin(t*2-a));
    const dx=Math.cos(t)*r, dz=Math.sin(t)*r;
    const px=x+size*(c*(dx+.2*h)+s*dz*wide), pz=z+size*(s*(dx+.2*h)-c*dz*wide);
    const py=y+size*((h+.14*dx-.13*dz)*thick+.057*(rand()-.5))-.055*size;
    const v=new V(c*dx+s*dz/wide, h/thick, s*dx-c*dz/wide).normalize();
    const d=(.24+.88*smoothstep(-.42,.64,h))*(.87+.22*rand());
    g.v(new V(px,py,pz),v,0,0,rgb.r*d,rgb.g*d,rgb.b*d,0);
    const k=b+j*n+i,l=b+j*n+(i+1)%n;
    if(j)g.idx.push(k-n,l-n,k,l-n,l,k);
    if(j===rings.length-1 && i>0 && i<n-1)g.idx.push(k-i,k,l);
  }
}

function tracks(g: Geo,rand:()=>number) {
  // A compressed bed, damp cut wall and pushed-up outer lip to each pad.
  let planted = 0;
  const stamp=(x:number,z:number,rx:number,rz:number) => {
    const b=g.count,n=8;
    for(let j=0;j<3;j++)for(let i=0;i<n;i++){
      const t=tau*i/n,r=[.68,1,1.32][j]*(.9+rand()*.17);
      const u=rx*Math.cos(t)*r,v=rz*Math.sin(t)*r,px=x+u+.53*v,pz=z-.53*u+v;
      const p=new V(px,floor(px,pz)+[.003,.008,.001][j],pz);
      const d=[.3,.78,.61][j]*(.83+rand()*.33);
      g.v(p,new V(-Math.cos(t),j===0?5:1,-Math.sin(t)).normalize(),planted,j/2,.115*d,.068*d,.036*d,-2);
      const k=b+j*n+i,l=b+j*n+(i+1)%n;
      if(j)g.idx.push(k-n,l-n,k,l-n,l,k);
      else if(i>0 && i<n-1)g.idx.push(k-i,l,k);
    }
  };
  for(let i=0;i<19;i++) {
    // Solve the time the forepaw crosses each impression once, at bake.
    // All five pads share it. Move the trail with the bend past the fire.
    const x=X+4.8-i*.51+rand()*.06;
    while(planted < RUN_TIME && wolfMark(planted,'tracks').x - .31 > x) planted+=1/120;
    const z=(planted===0 ? 136.43-(x+103)*.53 : wolfMark(planted,'tracks').z+.164)+(i%2?.083:-.083);
    stamp(x,z,.041,.038);
    for (const k of [-1.5,-.5,.5,1.5]) {
      const dx=-.074+.014*k*k, dz=.027*k;
      stamp(x+dx+dz*.53,z+dz-dx*.53,.017,.012);
    }
  }
}

// Blades grow from the mud in ochre sheaths. The flex attribute also
// distinguishes leaves from rock (zero) and pitch wood (negative).
function sedge(g:Geo,rand:()=>number,x:number,z:number,h:number,dry:boolean) {
  const y=floor(x,z)-.028;
  const count=9+Math.floor(rand()*6);
  for (let i=0;i<count;i++) {
    const a=rand()*tau,s=Math.sin(a),c=Math.cos(a), L=h*(.53+rand()*.67);
    const straw=dry||rand()<.22;
    const rgb = new THREE.Color(straw?0xc29956:rand()<.52?0x849043:0x597037).multiplyScalar(.55+.64*rand());
    const w=.006+rand()*.011;
    const lean=.15+rand()*.7, b=g.count, base=rand()*.09;
    for(let k=0;k<=3;k++){
      const t=k/3,r=base+L*lean*t*(.3+.7*t);
      const py=y+L*(t-.68*lean*t*t*t);
      const bright=.21+1.02*t;
      for(const f of [-1,1]){
        const edge=f*w*(1-t*.97),p=new V(x+r*c+s*edge,py,z+r*s-c*edge);
        const n=new V(c*.68-s*f*.42,.48+t,s*.68+c*f*.42).normalize();
        const v=bright*(1+.24*f);
        g.v(p,n,0,0,rgb.r*v,rgb.g*v,rgb.b*v,t*t*L);
      }
      const j=b+k*2;
      if(k)g.idx.push(j-2,j-1,j,j,j-1,j+1);
    }
  }
  if (h>.42 && rand()>.58) {
    const a=rand()*tau, c=Math.cos(a), s=Math.sin(a);
    const point=(t:number)=>new V(x+.16*c*t*t, y+t*h, z+.16*s*t*t);
    tube(g,[point(0),point(.75),point(1.15),point(1.2),point(1.37),point(1.42)],[.007,.006,.004,.019,.017,.001],{
      segs:4,uRep:1,vScale:1,windTip:h,windBase:.001,color:(i,_y,col)=>{col[0]=i<3?.16:.26;col[1]=i<3?.145:.112;col[2]=.038;}});
  }
}

export function washGeometry() {
  const g = new Geo(),rand=mulberry32(844);
  torchWood(g);
  tracks(g,rand);
  // Coarse stone at the foot, little streaks of shingle where water recedes.
  for(let i=0;i<10;i++){
    const a=i*2.4, r=.086+rand()*.099;
    gravel(g,rand,X+r*Math.sin(a),Z+r*Math.cos(a),.083+rand()*.088);
  }
  for(let i=0;i<23;i++){
    const x0=-113+rand()*23, z0=washLine(x0)-rand()*.61;
    for(let j=0;j<12;j++){
      const x=x0+(rand()-.5)*1.6, z=z0-(x-x0)*.53+(rand()-.5)*.48;
      gravel(g,rand,x,z,.011+rand()**4*(j<3?.17:.055));
    }
  }
  for(let i=0;i<48;i++){
    const x=-112+rand()*19,z=136.43-(x+103)*.53-.74-rand()*1.25;
    gravel(g,rand,x,z,.034+rand()**3*.32);
  }
  // Keep the moving paws and the camera sweep clear. A few blades fringe
  // each open pool and the taller colonies stand past the fork.
  for(const [cx,depth,h,span,n] of [
    [-114,.12,.64,3,14],[-110,.21,.42,1.1,12],[-106.1,.07,.21,.73,6],
    [-101.8,.12,.22,.65,6],[-99.4,.04,.39,1.2,11],[-96.1,.19,.68,2.4,20],
    [-91.1,.11,.91,4,29],[-85,.3,.58,1.2,12],[-81,.16,.8,2.5,13],
  ])for(let i=0;i<n;i++){
    const x=cx+(rand()-.5)*span,z=washLine(x)+depth+(rand()-.5)*.58;
    sedge(g,rand,x,z,h*(.63+.65*rand()),rand()<.23);
  }
  for(let i=0;i<96;i++){
    const x=-111+rand()*17,z=136.43-(x+103)*.53-.71-rand()*2.35;
    sedge(g,rand,x,z,.07+rand()*.22,rand()<.13);
  }
  for(let i=0;i<68;i++){
    const a=rand()*tau, r=1.13+rand()*.91;
    const x=-90.6+r*Math.cos(a),z=131.6+r*Math.sin(a);
    if(x<-91 && z>131.6) continue;
    if(i%3===1) gravel(g,rand,x,z,.051+rand()*.163);
    else sedge(g,rand,x,z,.076+rand()*.216,i%3===2);
  }
  return g.build();
}

export function bank(impressions: THREE.IUniform<THREE.Vector2>) {
  const stone=texPair('rock_mossy'),wood=texPair('wood_rough');
  const m=patchMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.76,side:THREE.DoubleSide}),{
    key:'wash2',canopy:true,nearFade:.82,
    uniforms:{uTracks:impressions,tShingle:{value:stone.map}, tFibre:{value:wood.map}},
    vertexPars:`attribute float aWind; varying float vBlade; uniform vec2 uTracks; varying vec2 vPrint; ${BREEZE}`,
    vertexMain:`vBlade=aWind;
      vPrint=vec2(0.);
      if (aWind < -1.5) {
        // The healthy wolf never walks through the firelight.
        float age = uTracks.x < 0. ? 10. : uTracks.x-uv.x;
        if (age<0. || (uTracks.y>.5 && uv.x>2.3)) transformed.y-=.09;
        float fresh = smoothstep(0.,.14,age)*(1.-smoothstep(.34,2.47,age));
        vPrint=vec2(fresh*(1.-uTracks.y)*step(3.41,uv.x),uv.y);
      }
      transformed.xz += uWind.xy*uWind.z*max(0.0,aWind)*(.26*phBreeze(position.xz)+.05*sin(4.2*uTime+position.x*8.0));`,
    fragmentPars:`varying vec2 vPrint; varying float vBlade; uniform sampler2D tShingle; uniform sampler2D tFibre;`,
    fragmentColor:`{
      vec3 p=vPhWorld;
      vec3 fleck=texture2D(tShingle,p.xz*1.55+p.y*.61).rgb;
      vec3 grain=texture2D(tFibre,vec2(p.x*.9+p.z*1.64,p.y*.34)).rgb;
      if(vBlade< -1.5) diffuseColor.rgb *= .46+fleck*2.3;
      else if(vBlade<0.) diffuseColor.rgb *= .47+grain*2.85;
      else if(vBlade<=.00001) diffuseColor.rgb *= (.48+fleck*3.3)*mix(.49,1.,smoothstep(.045,.185,p.y));
      else diffuseColor.rgb *= .78 + min(1.,vBlade*4.)*.21;
    }`,
    fragmentEnd:`if(vBlade< -1.5){
      float edge = 1.-smoothstep(.07,.42,abs(vPrint.y-.52));
      outgoingLight += vec3(1.,.31,.037)*vPrint.x*(.063+.72*edge);
    }`,
    fragmentNormal:`roughnessFactor=mix(.25,.84,smoothstep(.03,.24,vPhWorld.y))*(1.-uWet*.34);
      if(vBlade>0.) normal=normalize(mat3(viewMatrix)*vec3(0.,1.,0.)+normal*(gl_FrontFacing?.62:-.62));`
  });
  const mesh=new THREE.Mesh(washGeometry(),m);
  mesh.name='Stillwater wash';
  mesh.receiveShadow=true;
  return mesh;
}
