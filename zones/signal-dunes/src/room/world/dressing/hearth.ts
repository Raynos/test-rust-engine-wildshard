import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import { M, panelGrid, S } from './kit.ts';
import type { Area } from './kit.ts';

const tau=2*Math.PI;

// A broken piece of river stone. Ground level is near the waist of
// the first ring. Keep a shallow, fractured table across the crown.
function cobble(seed:number,small=false) {
  const r=mulberry32(seed), points:number[]=[], index:number[]=[];
  const n=small?5:9, rings=small?[[-.61,1],[.68,.67]]:[[-.78,.61],[-.14,1],[.44,.93],[.75,.69],[.82,.31]];
  const steps=Array.from({length:n},(_,i)=>({
    theta:(i+.33*r())*tau/n, radius:.83+.36*r(), lift:.15*r(), cut:.13*r(),
  }));
  for(let j=0;j<rings.length;j++){
    const [y,d]=rings[j];
    for(let i=0;i<n;i++){
      const {theta,radius,lift,cut}=steps[i];
      const dx=Math.cos(theta)*d*(radius+.074*r());
      const dz=Math.sin(theta)*d*(radius+.074*r());
      points.push(dx+.21*y,y+lift+.22*dx-.16*dz-cut*(j===3?1:0),dz+.075*y);
      if(!j)continue;
      const a=(j-1)*n+i,b=(j-1)*n+(i+1)%n;
      index.push(a,a+n,b,b,a+n,b+n);
    }
  }
  const last=points.length/3;
  points.push(.17,.905,.058);
  for(let i=0;i<n;i++)index.push(last-n+i,last,last-n+(i+1)%n);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// The direction of growth is local Y. Trunks split lengthwise and the
// cut ends carry the last rings. The far ends are rougher than the bark.
function billet(seed:number) {
  const r=mulberry32(seed), points:number[]=[],uv:number[]=[];
  const n=8;
  const ends=Array.from({length:n},()=>[.11*r(),.15*r(),.77+.36*r()]);
  for(let j=0;j<=6;j++)for(let k=0;k<=n;k++) {
    const t=j/6,a=k*tau/n, end=ends[k%n];
    const dy=2*t-1+(j===0?-end[0]:j===6?end[1]:0);
    const radius=end[2]*(.87+.19*r())*(1-.21*t);
    points.push(Math.cos(a)*radius+.24*Math.sin(3*t),dy,Math.sin(a)*radius-.16*Math.cos(4*t));
    uv.push(k/n,t);
  }
  const index=panelGrid(n+1,[0,1,2,3,4,5,6,7,8],[0,1,2,3,4,5,6]);
  for(const side of [0,1]) {
    const tip=points.length/3, edge=side*6*(n+1);
    points.push(0,side?1.03:-1.03,0);
    uv.push(.5,side);
    for(let k=0;k<n;k++)index.push(tip,edge+k+side,edge+k+1-side);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const ring=Array.from({length:7},(_,i)=>cobble(4351+i));
const flakes=Array.from({length:7},(_,i)=>cobble(513+i,true));
const billets=Array.from({length:4},(_,i)=>billet(834+i));

export function hearth(A:Area,x:number,z:number,lit=true){
  const b=A.props, r=A.rng, y=A.h(x,z);
  // Keep exactly four site rolls and one tint per stone. A separate
  // stream gives each bed its own scattering of ash and broken chips.
  const jitter=mulberry32(Math.round(91.36*x+132.5*z));
  for(let i=0;i<9;i++) {
    const a=i*tau/9+r()*.144, d=.642+.072*(jitter()-.5);
    const px=x+Math.cos(a)*d, pz=z+Math.sin(a)*d;
    const size=.177+r()*.067;
    const m=M(px,A.h(px,pz)-.009,pz,r()*tau,r()*.31-.14,.13*(jitter()-.5),[size*1.146,size*(.66+.47*jitter()),size]);
    b.add(ring[i%7],m,{surf:S.CHERT,color:0x3b302a,color2:0x997964,ground:null,tint:.2});
    for(let k=0;k<2;k++) {
      const angle=a+.19+jitter()*.21, d=.49+jitter()*.43;
      const xx=x+Math.cos(angle)*d,zz=z+Math.sin(angle)*d, s=.013+.067*jitter();
      b.add(flakes[k+i%5],M(xx,A.h(xx,zz),zz,i+.7*k,.1,.2,[s*1.36,s*.68,s]),
        {surf:S.CHERT,color:0x796053,ground:null,close:true});
    }
  }
  const azimuth=jitter()*tau;
  // Two low pieces sit on the char. Two more cross them and support
  // each other around a single, visible throat at the centre.
  for(let i=0;i<4;i++){
    const a=azimuth+(i>=2?Math.PI/2:0)+jitter()*.26;
    const offset=(i%2?1:-1)*(.122+jitter()*.073);
    const px=x+Math.cos(a)*offset,pz=z-Math.sin(a)*offset;
    const radius=.052+.027*jitter();
    const py=A.h(px,pz)+radius+(i>=2 ? .109 : 0);
    b.add(billets[i],M(px,py,pz,a,Math.PI/2+(jitter()-.5)*.225,0,[radius,.326+jitter()*.123,radius]),
      {surf:lit?S.CARBON:S.WOOD,color:lit?0x4f3825:0x241914,ground:null});
  }
  for(let i=0;i<23;i++){
    const a=tau*jitter(), d=.43*Math.sqrt(jitter()),size=.064+jitter()*.079;
    const px=x+Math.cos(a)*d,pz=z+Math.sin(a)*d;
    const cinder=lit&&jitter()>.61;
    b.add(flakes[i%7],M(px,A.h(px,pz)+.019,pz,a,.053,.019,[size*1.14,size*.5,size*.73]),
      {surf:cinder?S.STONE:S.CHERT,color:cinder?0xea3e05:0x312421,color2:cinder?0xd22505:0x746355,
        glow:cinder ? .96+jitter()*.91 : 0,ground:null,close:true});
  }
  if(!lit)return;
  A.hearths.push(new THREE.Vector3(x,y,z));
  for(let i=0;i<8;i++) {
    const a=r()*tau,d=.066+r()*.32;
    const px=x+Math.cos(a)*d,pz=z+Math.sin(a)*d;
    b.add(flakes[i%7],M(px,A.h(px,pz)+.052,pz,a,.24,.19,[.097,.036,.062]),
      {surf:S.STONE,color:0xff751e,color2:0xda3305,glow:i%3?1.24:2.41,ground:null,close:true});
  }
}
