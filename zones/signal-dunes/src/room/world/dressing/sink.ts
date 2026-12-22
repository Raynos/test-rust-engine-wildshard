// The three keepers' lights remain. Every second and third capital between
// them has lost its cup. Wind has eaten into the soft stone below the bronze.
import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import { S, latheGeo } from './kit.ts';
import type { Area, Batch } from './kit.ts';

const bronze={surf:S.METAL,color:0x654028,color2:0xb2763e,ground:null};
const oxide={surf:S.METAL,color:0x253333,color2:0x407069,ground:null};
const trim={surf:S.METAL,color:0xdfa253,ground:null,close:true};
const tau=2*Math.PI;

export function sinkColumn(id:number,h:number) {
  const r=mulberry32(34197+id*343);
  const lamp=id%3===0;
  // radius, bed, brightness, depth of cut between the flutes
  const profile=[
    [.88,-1.53,.31,0],[.921,.49,.8,0],[.856,.58,.74,0],[.775,.63,.38,0],
    [.782,.75,.745,0],[.826,.81,.89,.034],[.839,.884,1,.055],
    [.809,1.04,.93,.105],[.785,h-.83,.89,.142],[.79,h-.71,.81,.043],
    [.758,h-.61,.54,0],[.72,h-.493,.53,0],[.827,h-.426,.89,0],
    [.899,h-.342,.96,.03],[.894,h-.106,.97,.033],[.792,h-.028,.94,0],
  ];
  const n=16,points:number[]=[],color:number[]=[],t:number[]=[],coarse:number[]=[];
  const shear=r()*tau;
  const split=lamp?0:.34+.36*r();
  // Scatter the cut horizontally. Keep each piece of the fractured
  // rim above its own socket, including the entire bronze band below it.
  const damage=Array.from({length:n},(_,k)=>split*(.39+.31*Math.cos(tau*k/n+shear)+.27*r()));
  for(const [j,[rad,y,c,d]] of profile.entries())for(let k=0;k<n;k++){
    const a=tau*k/n;
    const chip=r()**3*(j===14||j===15?.117:.053);
    const cut=damage[k];
    const v=(k%2?.55:1)*(.88+.22*r())*c;
    const rho=rad-(k%2)*d-chip;
    const rise=j===8||j===7?.061:.023;
    const z=y-rise*r()-cut*([0,.05,.127,.39,.447][j-11]??0);
    points.push(rho*Math.sin(a),z,rho*Math.cos(a));
    color.push(v,v*(.84+.14*v),v*(.73+.24*v));
  }
  const hub=points.length/3;
  points.push(.04,h-.031-split*.55,.11); color.push(.95,.918,.87);
  const stitch=(lines:number[],stride:number,ids:number[])=>{
    for(let i=0;i<n;i+=stride){
      const j=(i+stride)%n;
      for(let k=1;k<lines.length;k++){
        const a=lines[k-1]*n,b=lines[k]*n;
        ids.push(a+i,a+j,b+i,a+j,b+j,b+i);
      }
      const l=lines[lines.length-1]*n;
      ids.push(l+i,l+j,hub);
    }
  };
  stitch(profile.map((_,k)=>k),1,t);
  stitch([0,6,10,14],2,coarse);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  g.setIndex(t);
  g.userData.panelLevels=[coarse];
  g.computeVertexNormals();
  return g;
}

function cup(b:Batch) {
  // A bowl angled in under the cage. Three bronze shoulders carry a lens
  // that can be seen from downhill, through the open side of the basket.
  const g=latheGeo([[.45,-.19],[.61,.052],[.89,.16],[.92,.266],
    [.76,.248],[.44,.163],[.218,.17]],10);
  b.add(g,null,bronze);
  g.dispose();
  b.cyl(0,.1,0,.53,.31,.45,{...oxide,seg:8});
  b.cyl(0,.515,0,.441,.53,.092,{...bronze,seg:8});
  b.cyl(0,.55,0,.211,.371,.492,{color:0xffbb55,surf:S.GLASS,ground:null,glow:4.2,seg:6});
  b.cyl(0,1.004,0,.046,.283,.21,{...bronze,seg:6});
  b.cyl(0,.955,0,.281,.29,.073,{...trim,seg:6});
  for(let i=0;i<3;i++)b.frame(0,0,0,i*tau/3,()=>{
    b.beam(0,.229,.795,0,.577,.666,.13,{...oxide,t2:.108});
    b.beam(0,.541,.678,0,1.257,.393,.104,{...bronze,t2:.084});
    b.beam(0,1.203,.417,0,1.434,.092,.113,trim);
    b.beam(0,.271,.891,0,.599,.744,.035,trim);
    b.beam(0,.574,.755,0,1.231,.464,.026,trim);
    // The remains of the vertical brass straps, alternating with the flutes.
    b.beam(0,-.65,.767,0,-.272,.893,.091,trim);
    b.beam(0,-.796,.73,0,-.641,.775,.041,trim);
  });
}

export function sinkRim(A:Area,x:number,z:number) {
  const b=A.props;
  for(let i=0;i<9;i++){
    const a=i/9*tau,h=2.5+((i*7)%4)*1.3;
    const px=x+Math.sin(a)*10.5,pz=z+Math.cos(a)*10.5,py=A.h(px,pz);
    b.frame(px,py,pz,a,()=>{
      const g=sinkColumn(i,h);
      b.add(g,null,{color:0x7d4539,color2:0xc29770,surf:S.CHERT,ground:py,tint:.1,shadowLevel:0});
      g.dispose();
      b.cyl(0,h-.704,0,.796,.803,.215,{...oxide,seg:8,open:true});
      b.cyl(0,h-.582,0,.834,.816,.068,{...trim,seg:8,open:true});
      b.cyl(0,.58,0,.874,.882,.088,{...bronze,seg:8,open:true,close:true});
      if(i%3===0)b.frame(0,h,0,0,()=>cup(b));
    });
    A.post(px,py-1,pz,h+1,.8);
  }
}
