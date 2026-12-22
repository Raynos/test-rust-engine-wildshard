// Fossil Singer. Wind exposes a pale ridge of enamel through the
// varnish. The broken ends have an inner wall and a darker marrow bed.
// All detail lives in the existing bone surface and local prop tiles.
import * as THREE from 'three';
import { smoothstep } from '../../core/math.ts';
import { M, S, curve, panelGrid, tubeGeo } from './kit.ts';
import type { Area } from './kit.ts';

const tau=2*Math.PI;
const ivory=new THREE.Color(0xe8d2ad),ochre=new THREE.Color(0xae764f);
const varnish=new THREE.Color(0x573432),bone=new THREE.Color(0xc29c74);
const sequence=(end:number,stride=1)=>Array.from({length:end/stride+1},(_,i)=>i*stride);

class Shell {
  readonly p:number[]=[];
  readonly uv:number[]=[];
  readonly color:number[]=[];
  add(x:number,y:number,z:number,u:number,v:number,c:THREE.Color){
    this.p.push(x,y,z);this.uv.push(2048+u,v);this.color.push(c.r,c.g,c.b);
  }
  finish(cols:number,rows:number,mid:number[],far:number[],reverse=false) {
    const g=new THREE.BufferGeometry(),stride=cols+1;
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.color,3));
    g.setIndex(panelGrid(stride,sequence(cols),sequence(rows),reverse));
    g.userData.panelLevels=[panelGrid(stride,sequence(cols,2),mid,reverse),
      panelGrid(stride,sequence(cols,4),far,reverse)];
    g.computeVertexNormals();
    const n=g.getAttribute('normal') as THREE.BufferAttribute;
    const a=new THREE.Vector3(),b=new THREE.Vector3();
    for(let j=0;j<=rows;j++){
      const first=stride*j,last=first+cols;
      a.fromBufferAttribute(n,first).add(b.fromBufferAttribute(n,last)).normalize();
      for(const k of [first,last])n.setXYZ(k,a.x,a.y,a.z);
    }
    return g;
  }
}

// The foot follows the same vertical post. The blade then bows out,
// flattens and twists inward. A pair of channels follows the long grain.
export function blade(seed:number,height:number,reach:number,width:number,broken:number,jaw=false){
  const shell=new Shell(),c=new THREE.Color();
  const phase=seed*2.39996, arch=Math.sin(phase), roll=Math.cos(phase);
  const base=-Math.min(1.65,height*.25);
  const points=curve([[0,base,0],[-.045*reach,height*.21,.15*roll],
    [.01*reach,height*.54,.35*roll],[.29*reach,height*.83,.56*arch],
    [.65*reach,height*.98,.76*arch],[reach,height*(1+.026*arch),roll*.46],
    [reach*1.096,height*.927,roll*.65]],24);
  const n=20, last=broken||24;
  const tangent=new THREE.Vector3(),u=new THREE.Vector3(),v=new THREE.Vector3();
  let distance=0;
  for(let j=0;j<=last+4;j++){
    const k=Math.min(j,last),t=k/24,cap=j-k;
    const tip=points[k];
    if(j&&j<=last)distance+=tip.distanceTo(points[j-1]);
    tangent.subVectors(points[Math.min(24,k+1)],points[Math.max(0,k-1)]).normalize();
    u.set(tangent.y,-tangent.x,0).normalize().applyAxisAngle(tangent,.13*arch+t*.39*roll);
    v.crossVectors(u,tangent);
    const curl=.83+.16*Math.cos(6.1*t+phase);
    const swell=Math.exp(-((t-.155)**2)/.007);
    const r=width*(.94+.18*swell+.13*curl-.74*t*t-.20*t);
    for(let i=0;i<=n;i++){
      const a=tau*i/n,A=a+t*.21*roll;
      const chip=.45*Math.sin(a*3+phase)+.37*Math.cos(7*a+phase)+.18*Math.cos(9*a);
      const ridge=Math.cos(4*A+.91*t);
      const groove=Math.max(0,Math.cos(3*A))**8;
      const grain=.063*Math.cos(6*A+phase)+.024*Math.sin(11*A-j*.45)+.037*Math.sin(27*t+phase);
      const crown=cap===0?1:cap===1?.92:cap===2?.63:cap===3?.54:.001;
      const d=r*(1+grain+ridge*.076-.113*groove)*crown;
      const dx=d*Math.cos(a)*(jaw?1.07:1),dz=d*Math.sin(a)*(.78-.28*t+.12*swell);
      const cut=(broken?.65:.18)*width*chip*smoothstep(last-2,last,k);
      const slide=cut+r*[0,.085,.11,-.14,-.51][cap];
      const sun=.41+.28*Math.cos(A+1.3)+.12*ridge+grain;
      c.copy(bone).lerp(ivory,sun).lerp(ochre,.26*(1-t)+.12*chip);
      c.lerp(varnish,.42*groove+.17*(1-swell)+.36*(1-smoothstep(.035,.235,t)));
      if(cap)c.copy(cap<=2?ivory:varnish).multiplyScalar(.87+chip*.21-(cap===4?.41:0));
      c.multiplyScalar(1+.085*Math.cos(8*phase+t*45)+.06*Math.sin(11*A+t*3));
      shell.add(tip.x+u.x*dx+v.x*dz+tangent.x*slide,
        tip.y+u.y*dx+v.y*dz+tangent.y*slide,
        tip.z+u.z*dx+v.z*dz+tangent.z*slide,i/n*Math.round(5+2*width),distance+slide,c);
    }
  }
  const mid=sequence(last,2),far=mid.filter((_,i)=>i%2===0);
  if(far.at(-1)!==last)far.push(last);
  return shell.finish(n,last+4,[...mid,last+2,last+4],[...far,last+4]);
}

export function fossilRib(A:Area,x:number,z:number,yaw:number,height:number,reach:number,width:number,seed:number,broken=0,jaw=false){
  const y=A.h(x,z);
  const g=blade(seed,height,reach,width,broken,jaw);
  A.props.add(g,M(x,y,z,yaw),{surf:S.BONE,ground:y,ao:.24,shadowLevel:0});
  g.dispose();
  A.post(x,y-1,z,Math.min(height,4),width*.8);
}

// Cross-section through the axial canal, starting inside the socket at
// the near face. The rear lip is wider where it took the next joint.
const bearing=[
  [.42,-.68,.39],[.52,-.79,.54],[.64,-.86,.91],[.78,-.91,1.23],
  [.91,-.86,1.07],[.99,-.73,1.03],[.96,-.55,.91],[.83,-.4,.61],
  [.74,-.16,.72],[.71,.18,.78],[.79,.44,.67],[1,.59,1.01],
  [1.06,.78,1.14],[.97,.91,1.18],[.77,.93,.92],[.56,.83,.62],
  [.42,.74,.35],[.36,.3,.28],[.31,-.26,.31],[.42,-.68,.39],
];
export function vertebra(seed:number) {
  const shell=new Shell(),c=new THREE.Color();
  const phase=2.4*seed,n=24;
  for(let j=0;j<bearing.length;j++){
    const [r,z,value]=bearing[j];
    const joint=.5+.5*Math.cos(z*3.86);
    for(let i=0;i<=n;i++) {
      const a=tau*i/n;
      const saw=Math.sin(5*a+phase)+.47*Math.cos(9*a+phase*.67);
      const grain=.04*saw+.029*Math.sin(z*8+phase+a*3)+.023*Math.sin(z*12+a*5);
      const thorn=Math.max(0,Math.cos(a*2-.19))**6;
      const edge=Math.max(0,Math.cos(a*4+phase*.6))**7;
      const lateral=.26*thorn+.47*joint*thorn;
      const d=r*(1+grain+.065*Math.cos(a*3+phase));
      const x=Math.cos(a)*d*(1.06+lateral);
      const y=Math.sin(a)*d*(.81+.24*thorn)+.14*Math.sin(2*a+phase)*joint;
      c.copy(ivory).lerp(ochre,.17+.24*joint+.16*edge);
      c.lerp(varnish,.22*(1-Math.sin(a))+.26*edge*joint+.064*saw);
      c.multiplyScalar(value);
      shell.add(x,y,z+.041*saw+.1*thorn,i/n*6,z*1.72+.05*saw,c);
    }
  }
  return shell.finish(n,bearing.length-1,[0,2,3,5,7,9,11,12,13,15,16,18,19],[0,3,5,8,11,13,16,19],true);
}

/** Set the broken column into the sand along the axis of the living Singer.
 * The central walk remains at foot height, even on the exposed incline. */
export function spineJoint(A:Area,x:number,z:number,yaw:number,i:number,size:number) {
  const g=vertebra(i);
  const dx=Math.sin(yaw),dz=Math.cos(yaw), y=A.h(x,z);
  const slope=Math.atan2(A.h(x-dx,z-dz)-A.h(x+dx,z+dz),2);
  const split=.5+.5*Math.cos(i*3.09+.78);
  const mat=M(x,y+.145-.17*split,z,yaw+.157*Math.sin(2.3*i),slope+.064*Math.sin(i),.11*Math.sin(i*1.85),
    [size,.72+.25*split,1.46*size]);
  A.props.add(g,mat,{surf:S.BONE,ground:y,ao:.44,shadowLevel:0});
  g.dispose();
}

// Nettle's cut sites. Tether wet gut between a pair of split stays.
// The centre bundle is low enough for a courier to reach by hand.
export function dryingRack(A:Area,x:number,z:number,seed:number) {
  const b=A.props, yaw=.45+Math.sin(2.47*seed)*.72;
  const dx=Math.cos(yaw),dz=-Math.sin(yaw);
  const sides=[-1,1].map((side,i)=>{
    const X=x+side*1.25*dx,Z=z+side*1.25*dz,y=A.h(X,Z);
    const top=y+1.72+.14*Math.sin(seed+i*2.3);
    const pins=curve([[X-side*dx*.18,y-.37,Z-side*dz*.18],[X,y+.45,Z],
      [X+side*dx*.036,y+1.12,Z+side*dz*.036],[X,top,Z],
      [X-side*dx*.13,top+.275,Z-side*dz*.13]],8);
    const post=tubeGeo(pins,t=>.11-.059*t,7,{caps:true,flat:.78});
    b.add(post,null,{color:0x6a4f37,color2:0xd3b488,surf:S.BONE,cutaway:true,ground:y});post.dispose();
    for(let k=0;k<4;k++)b.cyl(X,top-.21+.064*k,Z,.088,.09,.056,{
      color:k===2?0xb14e28:0x745338,surf:S.CLOTH,ground:null,seg:8});
    for(let j=0;j<2;j++){
      const dy=top-.256-.24*j;
      b.beam(X,dy,Z,X+side*dx*.09,dy-.24,Z+side*dz*.09,.042,{color:0x964121,surf:S.CLOTH,ground:null});
    }
    return top;
  });
  for(let j=0;j<5;j++){
    const strand:THREE.Vector3[]=[];
    for(let k=0;k<=16;k++) {
      const t=k/16,a=t*17+j*2.5,weight=Math.sin(Math.PI*t);
      const span=(t-.5)*2.5, offset=weight*(Math.cos(a)*.021+.016*j+.026);
      const y=sides[0]+(sides[1]-sides[0])*t-.05*j-weight*(.157+.098*j+.026*Math.sin(a));
      strand.push(new THREE.Vector3(x+span*dx-offset*dz,y,z+span*dz+offset*dx));
    }
    const g=tubeGeo(strand,t=>.013+.018*Math.sin(Math.PI*t),5,{flat:.75});
    b.add(g,null,{color:j%2?0xb35e3b:0xedba70,surf:S.CLOTH,ground:null,glow:.105,
      sway:(X,_Y,Z)=>.076*Math.max(0,1-Math.hypot(X-x,Z-z)/1.24)});
    g.dispose();
  }
}

// The socket is also a climbing hold. Follow the exact centre of the
// original solid at every ring, with a shallow brow above the inner lip.
export function socketBrow(points:THREE.Vector3[]) {
  const shell=new Shell(),c=new THREE.Color(),n=24;
  const tangent=new THREE.Vector3(),u=new THREE.Vector3();
  const rows=points.length-1;
  let length=0;
  for(let j=0;j<=rows;j++){
    const p=points[j],t=1-Math.abs(2*j/rows-1),side=Math.tanh(j-rows/2);
    if(j)length+=p.distanceTo(points[j-1]);
    tangent.subVectors(points[Math.min(j+1,rows)],points[Math.max(j-1,0)]).normalize();
    u.set(tangent.y,-tangent.x,0).normalize();
    const r=1.36-.75*t;
    for(let i=0;i<=n;i++){
      const a=tau*i/n;
      const lip=(.5+.5*Math.sin(a+.25+side*.22*t))**8;
      const furrow=(.5+.5*Math.cos(4*a+.84*Math.sin(6*t)))**6;
      const scar=.5+.5*Math.sin(6*a+4*t+side);
      const enamel=.5+.5*Math.cos(a-.6*side);
      const flare=Math.exp(-(((t-.71)/.17)**2));
      const d=r*(1+.12*Math.exp(-(((t-.97)/.08)**2))+.045*Math.sin(3*a+5*t)+.046*Math.sin(9*a+.44*j)-.14*furrow+.18*lip*flare);
      const dx=d*Math.cos(a)*(1+.22*flare);
      const dz=d*Math.sin(a);
      const joint=.69*Math.max(0,1-Math.abs(t-.49)*6);
      c.copy(ivory).lerp(ochre,.23+.21*scar-.19*enamel);
      c.lerp(varnish,.35*furrow+.19*(1-lip)+.41*joint+.12*(1-scar));
      c.multiplyScalar(.92+.19*flare+.055*Math.cos(3.6*j+side));
      shell.add(p.x+u.x*dx,p.y+u.y*dx,p.z+dz,i/n*6,length+.13*lip,c);
    }
  }
  return shell.finish(n,rows,sequence(rows,2),[...sequence(rows-2,4),rows]);
}

// A fan of split roots, a flared gum, a band of exposed enamel and
// a cutting edge. Every fourth crown has snapped off above the gum.
export function fang(seed:number,h:number) {
  const shell=new Shell(),c=new THREE.Color(),n=12,phase=seed*2.39;
  const snapped=seed%4===1, bend=.55+.16*Math.cos(phase);
  const rings=[[0,.24],[.12,.53],[.21,.49],[.26,.52],[.31,.42],[.39,.4],
    [.5,.36],[.64,.31],[.74,.24],[.85,.16],[.93,.086],[1,.009]];
  for(let j=0;j<rings.length;j++){
    let [t,r]=rings[j];
    if(snapped&&j>7){
      t=[.693,.714,.694,.62][j-8];r=[.27,.21,.15,.009][j-8];
    }
    const f=bend*t*t*t*h;
    for(let i=0;i<=n;i++){
      const a=tau*i/n,lobe=Math.cos(a*3+phase+.86*t);
      const d=r*(1+.12*lobe+.045*Math.sin(6*a-4*t+phase));
      const facet=Math.cos(a)*d;
      const scar=.4*Math.cos(2*a+phase)+.38*Math.sin(a*5)+.22*Math.cos(a*3);
      const y=t*h-.55-.61*facet*t*t+.085*scar*(snapped&&j>7?1.6:1-t);
      c.copy(j<=3?ochre:ivory).lerp(varnish,
        (j<=3?.54:.11)+.063*lobe+.096*Math.cos(a+phase)+.21*(j===4?1:0));
      if(snapped&&j>=9)c.lerp(varnish,(j-9)*.39);
      shell.add(f+facet,y,.59*d*Math.sin(a)+.19*t*t*Math.cos(phase),i/n*2,t*h,c);
    }
  }
  return shell.finish(n,11,[0,2,3,5,7,9,11],[0,3,6,8,11]);
}

export function palate(){
  const shell=new Shell(),c=new THREE.Color(),n=48;
  const rim=[[4.57,-.93],[4.21,.12],[3.82,.25],[3.68,.39],[3.14,.56],
    [2.73,.46],[2.4,.28],[2.22,.31],[2.0,.18],[1.52,-.18],[1.18,-.94]];
  for(let j=0;j<rim.length;j++){
    const [r,h]=rim[j];
    for(let i=0;i<=n;i++){
      const a=tau*i/n,cut=Math.cos(8*a+.4*r),hollow=Math.max(0,cut)**3;
      const chip=.5*Math.sin(5*a)+.32*Math.sin(11*a+2*r)+.18*Math.cos(19*a);
      const d=r*(1+.08*chip-.08*hollow);
      c.copy(ochre).lerp(ivory,.52+.18*chip);
      c.lerp(varnish,.2+.23*hollow+.32*(1-h));
      shell.add(d*Math.cos(a),h+h*.48*chip+.13*Math.sin(2*a)-.21*hollow,d*Math.sin(a),i/n*14,4.4-r,c);
    }
  }
  return shell.finish(n,10,[0,1,3,4,6,8,10],[0,2,4,7,10]);
}
