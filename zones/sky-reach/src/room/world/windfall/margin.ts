import type { BufferGeometry, Vector4 } from 'three';
import { hexRgb, KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, TAU, V } from '../kitewick/craft.ts';

const flag = [0x77842c,0xb6ae39,0x95983b,0x55874a,0x40713d,0x638339];
const blue = [0x406575,0x42888e,0x6c8b8b,0x469f99,0x7c817a];
const chill = [0x388372,0x747d33,0x758449,0x448756];
const gold = [0xd27a43,0xe99645,0xf1bd77,0xe99085];
const pink = [0xfbb5a4,0xff8d92,0xf05673,0xfacba8];

/** A bending blade. The upper joints travel with the wind, the root
 * stays fixed below the surface. */
function blade(b: MeshBuilder, r: Rng, h: number, ink: number): void {
  const [red,g,blue] = hexRgb(ink);
  const old = b.vertexCount;
  const length = h*r.range(.34,1.25);
  const w = r.range(.021,.043)*h;
  const bend = h*r.range(.079,.422);
  const fold = r.range(.19,.59);
  const angle = r.next()*TAU;
  const sin = Math.sin(angle), cos = Math.cos(angle);
  const a = r.gauss()*.133, c = r.gauss()*.133;
  const p = b.m.elements;
  for (let j=0;j<4;j++) {
    const t=j/3;
    const width=w*(1.-.96*t*t);
    const z=bend*t*t;
    const y=length*(t-fold*t*t*t);
    const light=.68+.38*t;
    const n=V(-sin,.16+fold*t,-cos).normalize();
    for (let side=-1;side<2;side+=2) {
      const x=side*width;
      b.rawVertex(p[12]+a+x*cos+z*sin,p[13]+y,p[14]+c+z*cos-x*sin,n.x,n.y,n.z,
        red*light,g*light,blue*light,.67+.32*t,KIND.foliage,t*t*.34*h,0,.53);
    }
    if (j>0) {
      const i=old+2*j;
      b.rawTri(i-2,i,i-1);
      b.rawTri(i-1,i,i+1);
    }
  }
}

function rush(b: MeshBuilder, r: Rng, h: number): void {
  const tip = V(r.gauss()*.273,h,r.gauss()*.219), a = V(0,-.124,0);
  const neck = tip.clone().multiplyScalar(.83);
  b.pole(a,tip,.014,4,{color:[0x345430,0xc2b03d],kind:KIND.foliage,sss:.43},.007);
  b.pole(neck,tip,.031,6,{color:[0x603331,0xb06037]},.027);
  b.pole(tip,tip.clone().multiplyScalar(1.13),.009,4,{color:0xffcb80},.002);
}

function bloom(b: MeshBuilder, r: Rng, scale: number, light: boolean): void {
  b.push().rotateY(r.next()*TAU).scale(scale);
  const center = light ? 0xffdfa4 : P.gold;
  b.blob(.062,.049,.062,0,{color:center,kind:KIND.glow,emissive:light ? .42 : .09},0,.113,0);
  for(let i=0;i<13;i++) {
    b.push().rotateY(i*2.4);
    const high = i<5;
    const color = r.pick(light?gold:pink);
    const d = high ? .078 : .145;
    const w = high ? .051 : .069;
    const h = high ? .157 : .097;
    const paint: Paint = {color:[color,0xfff3ca],kind:KIND.foliage,sss:.683};
    const root=V(0,-.016,0), left=V(-w,h*.64,d*.51);
    const right=V(w,h*.64,d*.51), tip=V(.006,h,d);
    b.tri(root,tip,left,paint,true);
    b.tri(root,right,tip,paint,true);
    b.pop();
  }
  b.pop();
}

function pad(b: MeshBuilder, r: Rng, size: number, flower: boolean, low: boolean): void {
  b.push().rotateY(r.next()*TAU);
  const n = 11;
  const col = r.pick(low?blue:chill);
  const lit = r.pick(low ? [0x7fb4a5,0x64b4a5] : [0x80b24a,0x9cb754]);
  const center=V(0,.009,0);
  let prev=V(0,0,size);
  for(let i=1;i<n;i++) {
    const a=i*TAU/n;
    const tip=V(size*Math.sin(a),r.range(.0,.029),size*Math.cos(a));
    b.tri(center,prev,tip,{color:[col,lit],kind:KIND.foliage,sss:.21},true);
    prev=tip;
  }
  if (flower) bloom(b,r,r.range(.63,1.23),low);
  b.pop();
}

function pebbles(b: MeshBuilder, r: Rng, size: number, low: boolean): void {
  b.push().rotateY(r.next()*TAU).rotateZ(r.gauss()*.28);
  const p:Paint = {
    color: low ? [0x443b61,0x8488a3] : [0x604856,0xb78966],
    kind:KIND.rock, jitter:.043,ao:[.61,1],
  };
  const tilt=r.range(.26,.53);
  b.blob(size,tilt*size,size*.79,1,p,0,-.016,0);
  b.blob(.89*size,tilt*.77*size,size*.66,1,{...p,color:low?0x567e64:0x92944a},0,.084*size,.047*size);
  for (let i=0;i<4;i++) {
    const a=i*1.571+r.gauss()*.417;
    const s=r.range(.13,.46)*size;
    b.blob(s,s*.61,s*.83,0,p,size*Math.cos(a),0,size*Math.sin(a));
  }
  b.pop();
}

/** Seed at exact water/terrain intersections. One ascending edge per
 * triangle gives each shared shoreline vertex just one owner. */
export function margin(k: Kit, geometry: BufferGeometry, basin: Vector4, pier: Vector4): void {
  const low=basin.w<200;
  const r=new Rng(low ? 554 : 2911);
  const pos=geometry.getAttribute('position');
  const depth=geometry.getAttribute('depth');
  const idx=geometry.index!.array;
  const seen:{x:number;z:number}[]=[];
  const b=k.b.push().reset(), c=k.cloth.push().reset();
  const end=detail(b,'throughMid'), tips=detail(c,'near');
  for(let i=0;i<idx.length;i++) {
    const a=idx[i],d=idx[i%3===2?i-2:i+1];
    const u=depth.getX(a),v=depth.getX(d);
    if (u>0 || v<=0) continue;
    const t=-u/(v-u);
    const x=pos.getX(a)*(1-t)+pos.getX(d)*t;
    const z=pos.getZ(a)*(1-t)+pos.getZ(d)*t;
    if (!low && Math.abs((x-pier.x)*pier.w-(z-pier.y)*pier.z)<1.84
        && Math.hypot(x-pier.x,z-pier.y)<14) continue;
    if (seen.some(p=>(p.x-x)**2+(p.z-z)**2<1.07)) continue;
    seen.push({x,z});
    const a0=Math.atan2(basin.x-x,basin.y-z);
    const dx=Math.sin(a0), dz=Math.cos(a0);
    const patch=Math.cos(x*.876+z*.148)+Math.sin(z*.692);
    const large=patch>.33;
    if (patch<-.97 && r.chance(.806)) continue;
    const scale = (low ? .83 : 1)*r.range(.62,large?1.26:.82);
    if (r.chance(large ? .84 : .48)) {
      b.push().translate(x,basin.w-.031,z);
      pebbles(b,r,scale*r.range(.294,.748),low);
      b.pop();
    }
    const root=r.int(large?5:1,large?9:4);
    for (let j=0;j<root;j++) {
      const wx=x+r.gauss()*.892,wz=z+r.gauss()*.892;
      c.push().translate(wx,basin.w-.124,wz);
      for(let l=0;l<11;l++) blade(c,r,scale,r.pick(low?blue:flag));
      c.pop();
      if (large && r.chance(.47)) {
        b.push().translate(wx,basin.w,wz);
        rush(b,r,scale*r.range(.761,1.069));
        b.pop();
      }
    }
    if (r.chance(large ? .535 : .123)) {
      const close=detail(b,'near');
      for(let j=0;j<7;j++) {
        const dist=r.range(.51,2.52);
        const wx=x+dx*dist+r.gauss()*.672, wz=z+dz*dist+r.gauss()*.672;
        b.push().translate(wx,basin.w+r.range(.009,.023),wz);
        pad(b,r,r.range(.117,.287),j%4===0,low);
        b.pop();
      }
      close();
    }
  }
  tips();
  end();
  b.pop();
  c.pop();
}
