import { Vector3 } from 'three';
import { Builder, MAT_ID as M } from './undercroftStone.ts';
import { Relief } from './embossing.ts';
import type { BoxShape, CylShape, LightDef } from '../dungeon/layout.ts';

const B=M.bronze,G=M.gilt,J=M.jade,W=M.wood,T=Math.PI*2;

/** A wet blanket rolls forward over the edge of the keeper's stone.
 * Sample the weft along the folds so the front takes light as it drops. */
function cloth(g:Builder,mat:number,nx:number,ny:number,at:(u:number,v:number)=>Vector3){
  const base=g.mat.length,step=1/(nx*8),front=new Vector3(),along=new Vector3();
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
    const u=i/nx,v=j/ny,p=at(u,v);
    along.subVectors(at(Math.min(1,u+step),v),at(Math.max(0,u-step),v));
    front.subVectors(at(u,Math.min(1,v+step)),at(u,Math.max(0,v-step))).cross(along).normalize();
    g.pos.push(p.x,p.y,p.z);
    g.nor.push(front.x,front.y,front.z);
    g.shade[g.mat.length]=.8+.2*Math.max(0,front.y);
    g.mat.push(mat);
    if(i&&j){
      const b=base+j*(nx+1)+i,a=b-nx-2;
      g.idx.push(a,b-1,a+1,a+1,b-1,b);
    }
  }
}

function bedding(g:Builder,bed:BoxShape,bowl:CylShape){
  const {cx,cy,cz,hx,hz,hy}=bed,y=cy+hy;
  const width=hx-.052;
  const fold=(u:number,v:number)=>{
    const w=2*u-1,q=w*21.31+v*1.24;
    const twists=Math.sin(q)+.71*Math.sin(q*2.36-1)+.08*Math.sin(q*4.52);
    const t=v*1.52;
    const d=Math.max(0,t-1.116),lip=Math.min(1,d/.081);
    const hem=lip*(1-.72*lip);
    const x=cx+w*width+.014*Math.sin(v*12+w)*v;
    const h=y+.031+.011*twists+.082*hem-d*(.95+.16*Math.cos(4*q+u))+.041*w*w;
    const z=cz-hz+.025+Math.min(t,1.116)+.128*lip+.027*lip*twists;
    return new Vector3(x,h,z);
  };
  cloth(g,M.cover,64,20,fold);
  for(let j=0;j<42;j++){
    const p=fold((j+.5)/42,1);
    const len=.066+.028*Math.cos(j*5.31);
    g.cyl(p.x,p.y-.5*len,p.z,.009,len*.5,j%4===0?M.ochre:M.hemp,4,.017);
  }

  // The lifted front seam of the linen exposes one side of the dust.
  // The cool patch under it is visible from the approach with the lamp.
  const x=bowl.cx,z=bowl.cz;
  cloth(g,M.pillow,24,24,(u,v)=>{
    const a=v*T,r=1-(2*u-1)**6,crinkle=.013*Math.cos(8.7*a+u*17.2);
    const p=Math.sin(a),q=Math.cos(a);
    const swell=.18*Math.max(0,1-((u-.5)*2.77)**2)*Math.max(0,.65+.41*p);
    return new Vector3(x+(u-.5)*1.19+.05*p,y+.126+swell+q*(.02+.116*r+crinkle),
      z-.18+p*(.125+.155*r+crinkle)+.052*(u-.5));
  });
  const r=bowl.r;
  g.lathe(x,y,z,[[.029,.14,B],[.068,.19,G],[.187,r,B],[.197,r+.008,G],
    [.211,r,B],[.214,r-.026,G],[.175,r-.042,M.dust],[.184,.107,M.dust],[.19,0,M.dust]],24);
  for(let j=0;j<15;j++){
    const a=j*2.4;
    g.cyl(x+Math.sin(a)*.192,y+.182+.006*Math.sin(j*5),z+Math.cos(a)*.192,
      .008+.003*(j%4),.006,M.dust,5,.006);
  }
  g.box(cx,y-.055,cz,width+.026,.073,hz-.032,0,0,W);
  // Two bights of the old rope on the other end of the bed.
  for(let j=0;j<3;j++){
    const q=.24+.051*j,h=.104+.017*j;
    g.lathe(cx+1.257,y,cz+.03,[[h-.034,q-.01,W],[h,q+.035,M.hemp],[h+.034,q,M.hemp],
      [h,q-.035,M.hemp],[h-.034,q-.01,W]],20,3);
  }
  for(const s of [-1,1])g.box(cx+1.257+s*.29,y+.152,cz+.03,.103,.029,.051,.142,0,M.ochre);
}

/** The old floor stand went straight through the pillow. The keeper
 * hangs the brazier on an arm above it, at the same flame position. */
function lamp(g:Builder,{x,y,z}:LightDef){
  const h=y-.137;
  const r=new Relief(g,x,h,167.056,Math.PI);
  r.gem(0,0,.485,.834,B,.024,8,.043);
  r.gem(0,0,.39,.678,J,.061,8,.021);
  for(const s of [-1,1]){
    r.gem(0,.486*s,.058,.082,G,.096,4);
    r.rib([[0,.592],[s*.302,0],[0,-.592]],.028,.107,G);
  }
  g.box(x,h-.419,z-.617,.067,.054,.624,0,0,B);
  g.box(x,h-.6,z-.751,.042,.041,.431,0,-.51,G);
  g.lathe(x,h,z,[[-.53,.058,B],[-.419,.141,G],[-.372,.146,B],[-.329,.096,J],
    [-.288,.222,G],[-.23,.254,B],[-.079,.533,J],[-.061,.557,G],[-.016,.581,B],
    [.015,.579,G],[.044,.629,B],[.062,.578,B],[-.062,.487,M.cavity],[-.079,0,M.cavity]],24,6);
  for(let i=0;i<12;i++){
    const a=T*i/12,x0=x+Math.sin(a)*.567,z0=z+Math.cos(a)*.567;
    g.cyl(x0,h+.049,z0,.039,.108,B,6,.013);
    g.cyl(x0,h+.113,z0,.026,.017,G,6);
  }
}

export function keepersRest(bed:BoxShape,bowl:CylShape,light:LightDef){
  const g=new Builder();
  bedding(g,bed,bowl);
  lamp(g,light);
  return g.build();
}
