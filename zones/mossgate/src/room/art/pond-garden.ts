import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';
import { P, POND_Y } from '../world/layout.ts';
import type { PropSet } from './kit.ts';

const TAU = Math.PI * 2;
type Ground = (x: number, z: number) => number;
type Point = [number, number, number];

function bankPoint(angle: number, radius: number): [number,number] {
  return [P.pond[0]+Math.cos(angle)*radius, P.pond[1]+Math.sin(angle)*radius/1.15];
}

export function wetBankRadius(ground: Ground, angle: number): number {
  let low = 6, high = 10;
  for (let i=0; i<10; i++) {
    const middle=(low+high)/2;
    if (ground(...bankPoint(angle,middle)) < POND_Y) low=middle; else high=middle;
  }
  return (low+high)/2;
}

/** Fieldstone bank with a dressed cap. Each stone follows its own stretch
 * of the waterline, including the slight turn across its top face. */
export function pondRevetment(ps: PropSet, ground: Ground): void {
  const r = mulberry32(38403);
  const stones = 61, limits = [0];
  for (let i=1; i<stones; i++) limits.push((i+(r()-.5)*.43)*TAU/stones);
  limits.push(TAU);
  const pos: number[]=[], colors: number[]=[];
  const pigment = new THREE.Color();
  const face = (a: Point,b: Point,c: Point,d: Point,low: number,high=low) => {
    for (const [v,col] of [[a,low],[b,low],[c,high],[a,low],[c,high],[d,high]] as const) {
      pos.push(...v);pigment.setHex(col);colors.push(pigment.r,pigment.g,pigment.b);
    }
  };
  for(let i=0;i<stones;i++){
    const a=limits[i]+.0028,b=limits[i+1]-.0028,m=(a+b)/2;
    // A worn gap leads onto the jetty. Two slumped intervals admit reeds.
    if (Math.abs(m-Math.PI/2)<.155 || (m>2.17&&m<2.29) || (m>5.08&&m<5.22)) continue;
    const ra=wetBankRadius(ground,a), rb=wetBankRadius(ground,b);
    const sunk=.14*Math.max(0,Math.sin(m*3.2+1.0))**5;
    // The last few stones taper down into the muddy jetty landing.
    const landing = Math.max(0, 1 - Math.abs(m - Math.PI / 2) / .70);
    const top=POND_Y+.39+r()*.13-sunk-.21*landing, toe=POND_Y-.075-r()*.07;
    const outer=.31+r()*.16,inner=-.24-r()*.14+.21*landing;
    const row = (angle:number,radius:number,offset:number,y:number):Point => {
      const [x,z]=bankPoint(angle,radius+offset);return [x,y,z];
    };
    const l=row(a,ra,inner,top-.075),p=row(b,rb,inner,top-.075);
    const ll=row(a,ra,inner+.065+.07*landing,top),pp=row(b,rb,inner+.065,top-.018+r()*.045-.055*landing);
    const o=row(a,ra,outer,top+.014),q=row(b,rb,outer,top+.003);
    const footA=row(a,ra,inner+.055,toe),footB=row(b,rb,inner+.055,toe);
    const backA=row(a,ra,outer,toe),backB=row(b,rb,outer,toe);
    const crown=[0xb3a787,0xc7b99b,0xb2ab91,0xaa9b86,0x9e9e85][i%5];
    const heel=[0x5d665c,0x726e65,0x6a625d][i%3];
    // Keep the original pigment and planting sequence even across a washed-out bay.
    // Judge clearance from the ends, including a resting plank's slight yaw.
    const besideDeck = Math.sin(m) > 0 && Math.min(Math.abs(l[0]),Math.abs(p[0])) < 1.35;
    const missing = [2.22, 4.39, 5.16].some(angle => a < angle + .065 && b > angle - .065);
    if (!besideDeck && !missing) {
      face(footA,footB,p,l,0x3f514e,heel);
      face(l,p,pp,ll,heel,crown); face(ll,pp,q,o,crown);
      face(o,q,backB,backA,heel); face(footB,backB,q,p,heel); face(backA,footA,l,o,heel);
    }
    // A seam of damp leaf mould beds the stones into the higher ground.
    const end=(angle:number,rr:number,width:number):Point=>{
      const [x,z]=bankPoint(angle,rr+width);return [x,ground(x,z)+.018,z];
    };
    const earth=0x716145;
    face(end(a,ra,outer-.08),end(b,rb,outer-.08),end(b,rb,outer+.39+r()*.21),
      end(a,ra,outer+.45+r()*.19),earth,0x8b7950);
  }
  // Broad sedge fans grow in pockets where wet silt collects behind the coping.
  // Each blade bends toward the water and carries a ridge through both faces.
  for (const pocket of [.23, .52, 1.03, 2.22, 2.48, 3.17, 3.89, 4.68, 5.13, 5.95]) {
    for (let clump = 0; clump < 5; clump++) {
      const angle = pocket + (r() - .5) * .24;
      const [x, z] = bankPoint(angle, wetBankRadius(ground, angle) + .47 + r() * .49);
      const y = ground(x, z) - .035;
      for (let blade = 0; blade < 8; blade++) {
        const yaw = angle + Math.PI + (r() - .5) * 4.2;
        const dx = Math.cos(yaw), dz = Math.sin(yaw);
        const reach = .25 + r() * .47, rise = .31 + r() * .48, width = .04 + r() * .052;
        const point = (forward: number, across: number, up: number): Point =>
          [x + dx * forward - dz * across, y + up, z + dz * forward + dx * across];
        const root = point(0, 0, 0), left = point(reach * .36, -width, rise * .68);
        const rib = point(reach * .29, 0, rise * .74), right = point(reach * .36, width, rise * .68);
        const tip = point(reach, 0, rise);
        face(root, left, tip, rib, 0x365738, 0x779047);
        face(root, rib, tip, right, 0x45663c, 0x9ba451);
      }
    }
  }
  const blocks=new THREE.BufferGeometry();
  blocks.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  blocks.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));blocks.computeVertexNormals();
  ps.wood.add(blocks,{color:0xffffff,painted:true,plain:true});
}

function lily(ps:PropSet,x:number,z:number,size:number,bearing:number,seed:number):void {
  const r=mulberry32(seed), n=15, pos:number[]=[],colors:number[]=[],idx:number[]=[];
  const c=new THREE.Color(), light = [0x83a458,0x6b984a,0x92b45d,0x78a357][seed%4];
  const dark=[0x486640,0x416d47,0x57784a][seed%3];
  for(let j=0;j<=n;j++){
    const a=bearing+.21+(TAU-.42)*j/n,w=size*(.95+.09*Math.sin(3*a+seed)+r()*.045);
    const curl=.035+.095*Math.max(0,Math.cos(a-bearing+1.0))**4;
    for(const [radius,height,tint] of [[.035,.033,dark],[.42,.039,light],[.82,.044+.22*curl,light],[1,.038+curl,light],[1,.008+curl,0x556948]]){
      pos.push(x+Math.cos(a)*w*radius,POND_Y+height,z+Math.sin(a)*w*radius*.9);
      c.setHex(tint);c.multiplyScalar(j%3===0&&radius>.1&&radius<1?.81:.96+r()*.06);colors.push(c.r,c.g,c.b);
    }
    if(j)for(let k=0;k<4;k++){const a0=(j-1)*5+k;idx.push(a0,a0+5,a0+1,a0+5,a0+6,a0+1);}
  }
  const leaf=new THREE.BufferGeometry();leaf.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  leaf.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));leaf.setIndex(idx);leaf.computeVertexNormals();
  ps.leaf.add(leaf,{color:0xffffff,painted:true,plain:true});
}

function waterLily(ps:PropSet,x:number,z:number,size:number,seed:number):void{
  const pos:number[]=[],colors:number[]=[],idx:number[]=[],c=new THREE.Color();
  for(let row=0;row<2;row++)for(let j=0;j<(row?7:9);j++){
    const a=seed+j*TAU/(row?7:9)+row*.35,co=Math.cos(a),si=Math.sin(a),start=pos.length/3;
    for(const [along,width,hue,hh] of [[.015,.024,0xc38982,.048],[row?.095:.145,.057,0xf4cfcc,row?.17:.115],[row?.15:.27,.012,0xfff1dd,row?.255:.18]]){
      for(const side of [-1,0,1]){
        pos.push(x+(co*along-si*width*side)*size,POND_Y+(hh+(1-Math.abs(side))*.019)*size,z+(si*along+co*width*side)*size);
        c.setHex(hue);colors.push(c.r,c.g,c.b);
      }
    }
    for(let i=0;i<2;i++)for(let k=0;k<2;k++){const s=start+3*i+k;idx.push(s,s+1,s+3,s+1,s+4,s+3);}
  }
  const petals=new THREE.BufferGeometry();petals.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  petals.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));petals.setIndex(idx);petals.computeVertexNormals();
  ps.leaf.add(petals,{color:0xffffff,painted:true,plain:true});
  ps.leaf.ico(.064*size,1,[x,POND_Y+.13*size,z,0,seed,0,1,.72,1],{color:0xc2812d,colorTop:0xffdc76});
}

const beds=[.15,.8,2.12,2.86,3.63,4.27,5.48];
export function lilyRaft(ps:PropSet,index:number,offset:number,radial:number,scale:number,bearing:number):void{
  const r=mulberry32(2723+index),a=beds[Math.floor(index/2)]+(index%2?.10:-.10)+(offset-.5)*.10;
  const rr=5.75+radial*.72+(index%2?.57:-.62);
  const [cx,cz]=bankPoint(a,rr),count=3+(index%3);
  const tx=-Math.sin(a),tz=Math.cos(a)/1.15;
  for(let j=0;j<count;j++){
    const along=(j-(count-1)/2)*.55+(r()-.5)*.22,inward=(r()-.5)*.84;
    const x=cx+tx*along+Math.cos(a)*inward,z=cz+tz*along+Math.sin(a)*inward;
    const size=(.45+.27*scale)*(j===1?1.17:.55+r()*.48);
    lily(ps,x,z,size,bearing+r()*TAU,1980+index*13+j);
    if(j===1&&index%3!==1)waterLily(ps,x+.10,z-.07,.86+r()*.41,411+index);
  }
}
