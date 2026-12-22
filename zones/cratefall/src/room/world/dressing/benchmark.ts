import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Rng, TAU } from '../../core/util.ts';
import { Raw, gableRoof, pixelText } from '../props.ts';
import { BRASS, CHALK, IRON, OAK, SLATE, VERDIGRIS } from '../west/millwork.ts';
import type { Ctx } from './kit.ts';

type Point = [number, number, number];
const timber = { color: OAK, layer: T.TIMBER, col: 'none' } as const;
const brass = { color: BRASS, layer: T.BRASS, col: 'none' } as const;
const iron = { color: IRON, layer: T.METAL, col: 'none' } as const;
const rock = { color: 0xb09a7e, layer: T.FREESTONE, uvScale: .72, col: 'none' } as const;

/** Timber signal gallery above the camp. Its sight board faces the approach from the high road. */
export function benchmarkGallery(g:Geo,foot:number,head:number) {
  const middle=foot+(head-foot)*.49;
  const oak={color:0xac7951,layer:T.TIMBER,col:'none'} as const;
  g.cylUp(1.16,.87,.25,8,{at:[0,foot-.17,0],...rock});
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const toe:Point=[sx*.65,foot+.08,sz*.65],knee:Point=[sx*.52,middle,sz*.52],top:Point=[sx*.34,head+.05,sz*.34];
    g.box(.34,.15,.34,{at:[toe[0],foot+.155,toe[2]],...iron});
    g.beam(toe,knee,.24,.24,oak);
    g.beam(knee,top,.22,.22,oak);
    g.beam([sx*.62,foot+.87,sz*.62],[-sx*.54,middle-.48,sz*.54],.095,.11,timber);
    g.beam([sx*.50,middle+.56,sz*.50],[sx*.36,head-.40,-sz*.36],.085,.11,timber);
    g.beam([sx*.54,middle-.82,sz*.54],[sx*.96,middle-.10,sz*.84],.13,.12,oak);
  }
  for(const y of [foot+.41,middle-.17,head-.23]){
    const w=y<middle-.2?1.65:y<head-1?2.13:1.04;
    g.box(w,.14,w,{at:[0,y,0],...timber});
    g.box(w+.035,.047,w+.035,{at:[0,y+.044,0],...brass});
  }
  for(let i=0;i<9;i++)g.box(2.16,.12,.228,{at:[0,middle-.043,-.94+i*.235],...oak});
  for(const side of [-1,1]){
    for(const z of [-.91,0,.91])g.box(.072,.70,.072,{at:[side*.99,middle+.36,z],...iron});
    g.box(.083,.082,1.98,{at:[side*.99,middle+.70,0],...brass});
  }
  g.at(0,0,0,-2.4,()=>{
    // A diagonal timber brace carries the board's cantilever back to the bottom hoop.
    g.beam([.33,foot+.58,0],[2.72,foot+2.16,0],.16,.15,oak);
    g.box(3.53,.18,.22,{at:[1.66,foot+2.21,0],...timber});
    for(const x of [1.08,3.18])g.cylUp(.033,.033,.32,6,{at:[x,foot+1.83,0],...iron});
    g.box(2.56,.51,.11,{at:[2.13,foot+1.59,0],color:0x43504a,layer:T.PLANKS,col:'none'});
    for(const y of [foot+1.34,foot+1.84])g.box(2.67,.07,.15,{at:[2.13,y,0],...brass});
    g.at(2.13,foot+1.59,.069,0,()=>pixelText(g,'BENCHMARK',.046,{color:CHALK}));
  });
}

/** A surveyor's permanent mark. The horizontal cut and the arrow below it identify the datum. */
export function datumStone(c:Ctx,x:number,z:number,yaw:number,tall:boolean) {
  c.plinth(x,z,yaw,tall?1.34:.88,tall?1.13:.76,g=>{
    const h=tall?1.35:.72, w=tall?1.10:.68,d=tall?.92:.60;
    g.box(w,.19,d,{at:[0,.095,0],bevel:.04,...rock,col:true});
    g.box(w*.85,h,d*.84,{at:[0,.19+h/2,0],bevel:.052,color:0x967e67,layer:T.FREESTONE,uvScale:.56,col:true});
    g.box(w*.98,.13,d*.95,{at:[0,h+.255,0],bevel:.028,...rock,col:true});
    const face=d*.423,y=h*.55+.15;
    for(const side of [-1,1])g.at(0,0,0,side<0?Math.PI:0,()=>{
      g.box(w*.57,.031,.023,{at:[0,y+.22,face],...brass});
      g.box(.033,.21,.026,{at:[0,y+.105,face],...brass});
      for(const k of [-1,1])g.beam([k*.15,y-.02,face],[0,y+.16,face],.032,.030,brass);
    });
    g.cylUp(.128,.15,.042,14,{at:[0,h+.32,0],...brass});
    if(tall){
      g.box(.07,.44,.08,{at:[0,h+.58,0],...iron});
      g.cyl(.205,.205,.075,16,{at:[0,h+.88,0],rot:[Math.PI/2,0,0],...brass});
      for(const side of [-1,1])g.box(.047,.34,.009,{at:[0,h+.88,side*.042],...iron});
    }
  },{color:0x93836d,layer:T.FREESTONE,lift:.035});
}

/** The baseline passes through the centre of the instrument house. Each pier bears on its own rock. */
export function benchmarkGate(c: Ctx, x: number, z: number, yaw: number) {
  const dx=Math.cos(yaw), dz=-Math.sin(yaw);
  const posts=[-2.13,2.13].map(along => {
    const px=x+along*dx,pz=z+along*dz;
    return {along,px,pz,y:c.span(px,pz,.55,.65,yaw)[1]+.035};
  });
  const sill=Math.max(...posts.map(p=>p.y))+2.82;
  for(const p of posts){
    c.plinth(p.px,p.pz,yaw,1.12,1.26,(g,deck)=>{
      const h=sill-deck;
      g.box(.96,.26,1.13,{at:[0,.13,0],...rock,col:true});
      const n=Math.ceil((h-.58)/.40),course=(h-.58)/n;
      for(let j=0;j<n;j++){
        const w=.83-.16*j/n,d=.97-.18*j/n;
        g.box(w,course-.008,d,{at:[0,.26+(j+.5)*course,0],color:[0xb39b7a,0xa58a70,0xc0a48a][j%3],layer:T.FREESTONE,uvScale:.58,col:'none'});
      }
      g.colBox(.77,h-.58,.88,{at:[0,.26+(h-.58)/2,0]});
      g.box(.95,.17,1.08,{at:[0,h-.235,0],...rock,col:true});
      g.box(1.06,.15,1.16,{at:[0,h-.075,0],...rock,col:true});
      for(const side of [-1,1]){
        g.box(.19,1.40,.04,{at:[0,h-1.28,side*.49],...iron});
        for(let j=0;j<10;j++)g.box(j%5===0?.17:.10,.033,.026,{at:[-.008,h-1.90+j*.137,side*.516],...brass});
      }
    },{color:0x918575,layer:T.FREESTONE,lift:.035});
  }
  c.putY(x,sill,z,yaw,g=>{
    for(const side of [-1,1]){
      g.box(5.2,.24,.22,{at:[0,.12,.42*side],...timber,col:true});
      for(const end of [-1,1]){
        g.beam([2.13*end,-.55,.39*side],[1.39*end,.10,.39*side],.17,.18,timber);
        g.cyl(.076,.076,.045,8,{at:[end*2.13,.12,side*.55],rot:[Math.PI/2,0,0],...brass});
      }
    }
    g.at(0,.24,0,Math.PI/2,()=>gableRoof(g,1.47,5.2,.84,{color:SLATE,trim:OAK,ov:.22,ovG:.23,tiles:true}));
    // A sight vane and circular alidade stand over the axis. The vane is visible against the ridge.
    g.box(.65,.19,.39,{at:[0,1.15,0],...iron});
    g.torus(.49,.058,6,32,{at:[0,1.70,0],...brass});
    g.box(.055,.96,.05,{at:[0,1.70,0],...iron});
    g.box(.93,.055,.05,{at:[0,1.70,0],...iron});
    for(const side of [-1,1])g.at(0,0,0,side<0?Math.PI:0,()=>{
      g.box(3.50,.48,.11,{at:[0,-.155,.47],color:0x475549,layer:T.PLANKS,col:'none'});
      g.at(0,-.155,.53,0,()=>pixelText(g,'BASE LINE',.054,{color:CHALK}));
    });
  },false,0);
}

/** Optical transit. The sequence lamp in the quest runner fits in the cage at local height 1.92. */
export function fieldTransit(g:Geo, foot:(x:number,z:number)=>number) {
  for(let i=0;i<3;i++){
    const a=TAU*i/3+.2,dx=Math.cos(a),dz=Math.sin(a),x=.65*dx,z=.65*dz,y=foot(x,z);
    g.cylUp(.105,.13,.098,8,{at:[x,y-.03,z],...iron});
    for(const fork of [-1,1]){
      const tx=.18*dx-.065*dz*fork,tz=.18*dz+.065*dx*fork;
      g.beam([x,y+.055,z],[tx,1.16,tz],.068,.083,timber);
    }
    g.beam([x*.70,y+(1.16-y)*.32,z*.70],[dx*.18,1.14,dz*.18],.049,.055,brass);
  }
  for(const [y,r,h] of [[1.13,.26,.13],[1.26,.32,.075],[1.335,.25,.105]])g.cylUp(r,r,h,20,{at:[0,y,0],...brass});
  for(const x of [-.20,.20])g.box(.075,.34,.11,{at:[x,1.58,0],color:VERDIGRIS,layer:T.METAL,col:'none'});
  g.cyl(.108,.136,.87,16,{at:[0,1.66,0],rot:[Math.PI/2,0,0],...brass});
  g.cyl(.112,.112,.035,16,{at:[0,1.66,.442],rot:[Math.PI/2,0,0],color:0x465d66,layer:T.FLAT,col:'none'});
  g.cylUp(.19,.155,.08,12,{at:[0,1.69,0],...iron});
  for(const y of [1.765,2.08])g.torus(.18,.022,5,12,{at:[0,y,0],rot:[Math.PI/2,0,0],...brass});
  for(const side of [-1,1])g.cylUp(.016,.016,.32,5,{at:[side*.18,1.765,0],...brass});
  g.colCyl(.35,1.65,{at:[0,.825,0]});
}

/** The levelling staffs sit in cast datum sockets. Their painted faces keep the quest colours. */
export function levellingStaff(g:Geo,color:number) {
  g.cylUp(.33,.41,.16,8,{at:[0,-.08,0],...rock});
  g.cylUp(.21,.28,.16,8,{at:[0,.08,0],...iron});
  g.box(.205,2.42,.13,{at:[0,1.45,0],...timber});
  for(const side of [-1,1]){
    for(let i=0;i<12;i++){
      const y=.27+i*.19;
      g.box(.198,.184,.016,{at:[0,y+.092,side*.073],color:i%2?CHALK:color,layer:T.PLANKS,col:'none'});
      g.box(.094,.034,.020,{at:[side*.045,y+.09,side*.083],color:IRON,col:'none'});
    }
  }
  g.box(.29,.19,.18,{at:[0,2.63,0],color,layer:T.PANEL,col:'none'});
  g.colBox(.205,2.65,.13,{at:[0,1.325,0]});
}

/** Worn sandstone bedding on the downhill footpath. The exposed pieces follow the terrain at every corner. */
export function benchmarkWalk(c: Ctx) {
  const path=[[157.8,147.4],[161.3,142.6],[164,138.6],[166.65,133],[169.4,131.8]];
  const r=new Rng(33021);
  const vertices:number[]=[], indices:number[]=[];
  // The pair brackets the approach from the three stakes. The tall mark sights the lamp.
  datumStone(c,158.9,141.3,Math.atan2(178-158.9,141-141.3),true);
  datumStone(c,165.6,144.1,Math.atan2(178-165.6,141-144.1),false);
  for(let j=1;j<path.length;j++){
    const [x0,z0]=path[j-1],[x1,z1]=path[j],dx=x1-x0,dz=z1-z0,len=Math.hypot(dx,dz);
    const nx=-dz/len,nz=dx/len;
    c.putY(x0,0,z0,0,g=>{
      const raw=new Raw(g);
      for(let s=.2;s<len;s+=.93){
        c.paint(x0+dx*s/len,z0+dz*s/len,1.40,{dirt:.84,gravel:.68,grass:.07,k:.35,color:0x95816c});
        for(const side of [-1,1]){
          if(r.chance(.22))continue;
          const off=side*r.range(.44,1.17),w=r.range(.33,.72),l=r.range(.32,.60);
          const pts:Point[]=[];
          for(let k=0;k<6;k++){
            const angle=TAU*k/6,along=s+Math.cos(angle)*l*r.range(.88,1.08),across=off+Math.sin(angle)*w*r.range(.83,1.08);
            const x=dx*along/len+nx*across,z=dz*along/len+nz*across;
            pts.push([x,c.h(x0+x,z0+z)+.023,z]);
          }
          raw.mat(r.pick([0xa9947c,0xbca58a,0xa18b73,0xb69c7e]),T.FREESTONE);
          const start=vertices.length/3;
          for(const p of pts)vertices.push(x0+p[0],p[1],z0+p[2]);
          for(let k=1;k<5;k++){
            raw.flatTri(pts[0],pts[k+1],pts[k],.76);
            indices.push(start,start+k+1,start+k);
          }
          for(let k=0;k<6;k++){
            const a=pts[k],b=pts[(k+1)%6];
            raw.flatQuad(b,a,[a[0],a[1]-.10,a[2]],[b[0],b[1]-.10,b[2]],.76,.85);
          }
        }
      }
    },false,0);
  }
  c.game.physics.addTrimesh(new Float32Array(vertices),new Uint32Array(indices));
}
