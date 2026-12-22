// The first Voice lies under windblown sand. Cut into the flat course
// downwind of the socket, just where the courier can get the pry under
// it. All coordinates are in the spire frame. The sand overlaps the cut
// on the uphill side. Raising a horizontal lid to the dune stranded it
// above the walkable surface on the downhill edge.
import * as THREE from 'three';
import { Builder, MAT_ID as M } from './undercroftStone.ts';
import { Relief } from './embossing.ts';
import type { XY } from './embossing.ts';
import { voiceMark } from './chimeRail.ts';
import { ERG_ACCESS } from '../world/spireAccess.ts';
import { ERG_KEYWAY } from '../world/zone.ts';

const face=ERG_ACCESS.face, dx=ERG_KEYWAY.pry.x-ERG_ACCESS.centre.x, dz=ERG_KEYWAY.pry.z-ERG_ACCESS.centre.z;
const px=Math.cos(face)*dx-Math.sin(face)*dz;
const pz=Math.sin(face)*dx+Math.cos(face)*dz;
const X=px-.19, Y=.5, Z=pz-.187;
const B=M.bronze,G=M.gilt,N=M.cavity,D=M.lapis;
const tau=2*Math.PI;

export function inlaidTrack(g:Builder) {
  const start=g.mat.length;
  const plate=new Relief(g,0,0,0,Math.PI);
  const rim:XY[]=[[-.424,-.44],[-.26,-.682],[-.12,-.731],[.12,-.731],[.26,-.682],[.424,-.44],
    [.424,.396],[.262,.54],[0,.753],[-.262,.54],[-.424,.396]];
  plate.panel(rim,N,.003,.64,.015,B);
  plate.rib(rim.map(([x,y])=>[x*.95,y*.96]),.006,.009,G,true);
  for(const side of [-1,1]) {
    const u=side*.344;
    plate.rib([[u,-.413],[u,.363],[side*.097,.55]],.025,.009,B);
    plate.rib([[u,-.402],[u,.359],[side*.097,.536]],.006,.018,G);
    for(const y of [-.416,-.22,0,.211,.356]) plate.gem(u,y,.024,.023,B,.016,8,.008);
    plate.rib([[side*.241,.416],[0,.608],[side*.248,.501]],.01,.01,B);
    plate.rib([[side*.344,-.441],[side*.216,-.575],[0,-.634]],.009,.009,G);
  }
  // A black well with an enamelled collar, and the impression of the
  // same key up at shoulder height. Its teeth take light with the seal.
  plate.gem(0,0,.298,.298,B,.006,32,.012);
  plate.gem(0,0,.246,.246,D,.009,32,.01);
  plate.eye(0,0,.203,.203,.007,.012,B,32);
  voiceMark(plate,'erg',0,0,.183,.016,M.signal_glass);
  for(let i=0;i<16;i++){
    const a=i*tau/16,x=Math.sin(a),y=Math.cos(a);
    plate.rib([[.251*x,.251*y],[.284*x,.284*y]],i%4?.006:.011,.013,i%4?G:M.signal_glass);
  }
  for(const sign of [-1,1]) {
    for(let j=0;j<3;j++){
      const d=.34+j*.063;
      plate.rib([[-.137,sign*(d-.018)],[0,sign*(d+.036)],[.137,sign*(d-.018)]],
        .013,.012,j===0?M.signal_glass:G);
    }
  }
  const v=new THREE.Vector3();
  for(let i=start*3;i<g.pos.length;i+=3) {
    v.fromArray(g.pos,i);
    v.set(X+v.x,Y+v.z,Z-v.y).toArray(g.pos,i);
    v.fromArray(g.nor,i);
    v.set(v.x,v.z,-v.y).toArray(g.nor,i);
  }
}

// A thin lip of packed sand around the folded bronze pull. The skirt
// sinks into the landing to hide the shell from low views.
export function packedKeyway() {
  const g=new Builder();
  const rings=8,steps=40;
  for(let j=0;j<=rings;j++){
    for(let i=0;i<steps;i++){
      const a=i*tau/steps;
      const r=j/rings*(1+.067*Math.sin(5*a)+.031*Math.sin(11*a));
      const x=.434*r*Math.sin(a), z=.574*r*Math.cos(a);
      const h=.037+.006*Math.sin(x*35+z*13)+.004*Math.cos(x*24-z*21);
      g.pos.push(X+x,Y+(j===rings?-.018:h*(1-r**5)),Z+z);
      g.mat.push(M.sand_floor);
      g.shade.push(.904+.077*Math.sin(a*21+j*17)*r);
      g.nor.push(x*.65,1,z*.46);
      if(!j)continue;
      const q=(j-1)*steps+i,p=(j-1)*steps+(i+1)%steps;
      g.idx.push(q,q+steps,p+steps);
      if(j>1)g.idx.push(q,p+steps,p);
    }
  }
  const loop=new Relief(g,px,.535,pz,Math.PI);
  loop.eye(0,.049,.122,.107,.025,0,B,20);
  loop.rib([[-.093,.117],[-.067,.139],[-.026,.154],[.021,.155],[.065,.141],[.097,.115]],.031,.003,G);
  g.box(px,.544,pz,.066,.034,.042,0,0,B);
  g.cyl(px,.581,pz,.025,.008,G,8);
  return g.build();
}
