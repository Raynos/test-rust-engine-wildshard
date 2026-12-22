import { Rng } from '../../core/util.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Raw, gableRoof, pixelText } from '../props.ts';
import { BRASS, CHALK, IRON, OAK, SLATE } from '../west/millwork.ts';
import type { Ctx } from './kit.ts';

type Point = [number, number, number];
const wood = {color:OAK,layer:T.TIMBER,col:'none'} as const;
const iron = {color:IRON,layer:T.METAL,col:'none'} as const;
const brass = {color:BRASS,layer:T.BRASS,col:'none'} as const;
const chalk = {color:CHALK,col:'none'} as const;
const lots = ['E 14','SW 8','N 12'];

/** A stocktaker rests a sight bar here. Its two open sights align with the matching crib. */
export function tallyLookout(c:Ctx,x:number,z:number,yaw:number,index:number) {
  // Keep the standing point clear. The bar sits on the player's left, parallel to the line of sight.
  const px=x-.85*Math.cos(yaw),pz=z+.85*Math.sin(yaw);
  c.plinth(px,pz,yaw,.66,.72,g=>{
    g.box(.48,.15,.53,{at:[0,.075,0],color:0x9a896e,layer:T.FREESTONE,col:'none'});
    g.box(.195,1.12,.22,{at:[0,.71,0],...wood,col:true});
    g.box(.29,.13,.35,{at:[0,1.29,0],...iron});
    g.box(.15,.075,.86,{at:[0,1.39,0],...brass});
    for(const end of [-1,1]){
      g.box(.21,.045,.055,{at:[0,1.44,end*.37],...iron});
      for(const side of [-1,1])g.box(.035,.093,.052,{at:[side*.085,1.494,end*.37],...iron});
    }
    g.box(.54,.31,.07,{at:[0,1.10,-.13],color:0x536154,layer:T.PLANKS,col:'none'});
    g.at(0,1.10,-.173,Math.PI,()=>pixelText(g,lots[index],.031,{color:CHALK}));
  },{color:0x94836d,layer:T.FREESTONE,lift:.025});
}

/** The intake window occupies Brock's original desk. Both the yard and the clerk's side are open. */
export function tallyCounter(g:Geo) {
  for(const side of [-1,1]){
    g.box(.39,.16,.74,{at:[side*.80,.08,0],color:0xa18d73,layer:T.FREESTONE,col:'none'});
    g.box(.19,2.61,.19,{at:[side*.80,1.465,-.18],...wood});
    g.box(.15,.70,.16,{at:[side*.80,.51,.23],...wood});
    g.beam([side*.80,2.30,-.18],[side*.80,2.76,.48],.115,.12,wood);
    g.box(.35,.14,.72,{at:[side*.80,.84,0],...wood});
  }
  for(let j=0;j<4;j++)g.box(2.10,.09,.204,{at:[0,.955,-.313+j*.208],color:j%2?0xa48562:0xb1946d,layer:T.TIMBER,col:'none'});
  g.box(1.78,.45,.065,{at:[0,.65,.249],color:0x77674e,layer:T.PLANKS,col:'none'});
  g.colBox(1.90,1,.80,{at:[0,.50,0]});
  for(const x of [-.80,.80])g.colBox(.19,1.78,.19,{at:[x,1.89,-.18]});
  g.box(2.17,.18,.21,{at:[0,2.71,-.17],...wood});
  g.box(2.16,.17,.18,{at:[0,2.71,.48],...wood});
  g.at(0,2.795,.10,Math.PI/2,()=>gableRoof(g,1.19,2.25,.48,{color:SLATE,trim:OAK,ov:.17,ovG:.21,tiles:true}));
  g.box(2.06,.36,.084,{at:[0,2.49,.48],color:0x46574c,layer:T.PLANKS,col:'none'});
  g.at(0,2.49,.528,0,()=>pixelText(g,'STOCK OFFICE',.031,{color:CHALK}));
  // Number wheels sit in individual oak pockets below the sill.
  g.box(1.41,.30,.09,{at:[0,.67,.305],...wood});
  for(const [i,digit] of ['4','1','2'].entries()){
    const x=(i-1)*.33;
    g.box(.27,.22,.035,{at:[x,.67,.362],...iron});
    g.at(x,.67,.385,0,()=>pixelText(g,digit,.030,{color:CHALK}));
  }
  // The two leaves of the ledger meet at the spine. The book, stamp and inkpot stand on the top.
  g.at(-.27,1.0,.03,-.14,()=>{
    g.box(.64,.047,.40,{at:[0,.024,0],color:0x674c37,layer:T.PLANKS,col:'none'});
    for(const side of [-1,1]){
      g.box(.30,.026,.36,{at:[side*.155,.063,0],rot:[0,0,-side*.065],...chalk});
      for(let j=0;j<5;j++)g.box(.19,.005,.009,{at:[side*.16,.082,-.12+j*.052],rot:[0,0,-side*.065],...iron});
    }
  });
  g.cylUp(.065,.08,.10,10,{at:[.58,1,-.11],...iron});
  g.box(.13,.055,.10,{at:[.47,1.028,.12],...brass});
  g.cylUp(.040,.029,.11,8,{at:[.47,1.055,.12],...wood});
}

/** A mite family has opened the dunnage crib from both ends. The survey point lies inside its bore. */
export function countedNest(c:Ctx,x:number,z:number,yaw:number,index:number) {
  const cs=Math.cos(yaw),sn=Math.sin(yaw),base=c.h(x,z);
  const height=(lx:number,lz:number)=>c.h(x+lx*cs+lz*sn,z-lx*sn+lz*cs)-base;
  const r=new Rng(412+index*71);
  c.paint(x,z,2.90,{grass:.016,gravel:.65,dirt:.91,color:0x84725a,k:.67});
  c.putY(x,base,z,yaw,g=>{
    const raw=new Raw(g),vertices:number[]=[],indices:number[]=[];
    const bearing=(a:Point,b:Point,d:Point,e:Point)=>{
      const start=vertices.length/3;
      for(const p of [a,b,d,e])vertices.push(x+p[0]*cs+p[2]*sn,base+p[1],z-p[0]*sn+p[2]*cs);
      indices.push(start,start+1,start+2,start,start+2,start+3);
    };
    const span=1.18+index*.075, front=1.17,back=-1.32, crown=1.57+index*.10;
    const crest=(px:number,z:number)=>crown+.10*(px/span)-.16*(front-z)/(front-back);
    // Battered earth shoulders and timber shoring. The centre stays open to the camp's patrols.
    for(const side of [-1,1]){
      const edge:Point[]=[], high:Point[]=[], middle:Point[]=[];
      for(let i=0;i<7;i++){
        const t=i/6,lz=back-.28+t*(front-back+.56), inset=Math.sin(t*Math.PI),lx=side*(span+.03);
        const ox=side*(span+.41+inset*.72+r.range(-.08,.13));
        edge.push([ox,height(ox,lz)-.06,lz]);
        high.push([lx,crest(lx,lz)*(.30+.63*inset),lz]);
        middle.push([(ox+lx)*.5,height((ox+lx)*.5,lz)+.16+.41*inset,lz]);
      }
      for(let i=1;i<edge.length;i++){
        if(side===1 && (i===3 || i===4))continue;
        const face=(a:Point,b:Point,d:Point,e:Point)=>{
          const corners:[Point,Point,Point,Point]=side===1?[a,b,d,e]:[e,d,b,a];
          raw.flatQuad(...corners,.63);
          bearing(...corners);
        };
        raw.mat(i%2?0x826a4d:0x8d7556,T.DIRT);
        face(edge[i-1],middle[i-1],middle[i],edge[i]);
        raw.mat(i%3?0x887156:0x756248,T.GRAVEL);
        face(middle[i-1],high[i-1],high[i],middle[i]);
      }
      for(const lz of [back,0,front]){
        if(side===1 && lz===0)continue;
        const lx=side*span,ground=height(lx,lz),top=crest(lx,lz);
        g.box(.235,top-ground+.09,.235,{at:[lx,(ground+top-.09)/2,lz],color:0x786246,layer:T.TIMBER,col:true});
        g.box(.258,.10,.258,{at:[lx,top-.24,lz],...iron});
      }
      const slats=side<0?[[-.075,2.50]]:[[-.98,.68],[.92,.58]];
      for(const [centre,length] of slats){
        for(let j=0;j<4;j++){
          const y=.29+j*.255,lx=side*(span+.064);
          g.box(.105,.224,length,{at:[lx,y,centre],color:[0x73634d,0x907753,0x7a684e,0x9c805d][j],layer:T.TIMBER,col:'none'});
        }
        g.colBox(.18,1.08,length,{at:[side*(span+.045),.54,centre]});
      }
      // Grooved wheel tracks leave the opening. The grooves and broken dunnage are flush with the grade.
      for(let j=0;j<4;j++){
        const lz=front+.32+j*.34,lx=side*(.50+j*.065);
        g.beam([lx,height(lx,lz)+.018,lz],[lx-.10*side,height(lx-.10*side,lz+.21)+.018,lz+.21],.12,.025,{color:0x564b3b,layer:T.DIRT,col:'none'});
      }
    }
    for(const lz of [front,back]){
      const y=crest(0,lz);
      g.beam([-span,crest(-span,lz),lz],[span,crest(span,lz),lz],.21,.22,wood);
      for(const side of [-1,1]){
        g.beam([side*span,y-.58,lz],[side*(span-.43),crest(side*(span-.43),lz)-.06,lz],.11,.13,wood);
        g.cyl(.068,.068,.06,6,{at:[side*span,crest(side*span,lz),lz+(lz>0?.13:-.13)],rot:[Math.PI/2,0,0],...brass});
      }
    }
    // Slats run between the two headers. Split ends and a shed board admit daylight through the lid.
    const lidSlope=Math.atan2(.16,front-back);
    for(let j=0;j<9;j++){
      const lx=(j-4)*(2*span/8.6),end=front+(j===index+2?-.71:r.range(-.09,.13));
      const y=crest(lx,(end+back)/2)+.147;
      g.box(2*span/9.1,.094,(end-back)/Math.cos(lidSlope),{at:[lx,y,(end+back)/2],rot:[-lidSlope,0,0],color:[0x988064,0xa78b64,0x826d54][j%3],layer:T.TIMBER,col:true});
    }
    for(const lz of [-.83,.67])g.beam([-span-.12,crest(-span,lz)+.204,lz],[span+.12,crest(span,lz)+.204,lz],.088,.039,iron);
    for(const side of [-1,1])g.at(0,crest(0,side>0?front:back)+.021,side>0?front+.14:back-.14,side>0?0:Math.PI,()=>{
      g.box(.70,.23,.042,{color:0x555c4d,layer:T.PANEL,col:'none'});
      g.at(0,0,.026,0,()=>pixelText(g,lots[index],.026,{color:CHALK}));
    });
    // A riveted shell pierces the spoil on the road side. Its open mouth has depth even from the far bank.
    const rimX=span+1.06, throatX=span-.12, bed=height(rimX,0)-.07;
    const throatPoint=(x:number,angle:number,radius:number):Point=>[x,bed+radius*1.18*Math.sin(angle),radius*Math.cos(angle)];
    for(let k=0;k<12;k++){
      const a=k*Math.PI/12,b=(k+1)*Math.PI/12;
      const lipA=throatPoint(rimX,a,.69),lipB=throatPoint(rimX,b,.69);
      const inletA=throatPoint(throatX,a,.59),inletB=throatPoint(throatX,b,.59);
      raw.mat(k%3===0?0x654e39:0x4c473f,T.METAL);
      raw.flatQuad(lipA,lipB,inletB,inletA,.52);raw.flatQuad(inletA,inletB,lipB,lipA,.52);
      bearing(inletA,inletB,lipB,lipA);
      raw.mat(k%3===0?0xb09263:0x988260,T.METAL);
      raw.flatQuad(lipA,lipB,throatPoint(rimX+.025,b,.81),throatPoint(rimX+.025,a,.81),.64);
      raw.mat(0x3c3830,T.GRAVEL);
      raw.flatTri([throatX-.10,bed+.02,0],inletB,inletA,.45,.52);
      if(k%2===0){
        const p=throatPoint(rimX+.037,(a+b)*.5,.754);
        g.cyl(.038,.046,.035,6,{at:p,rot:[0,0,Math.PI/2],...iron});
      }
    }
    for(const off of [-.14,.11]){
      g.cyl(.053,.057,.030,9,{at:[throatX+.012,bed+.36,off],rot:[0,0,Math.PI/2],color:0xbd7041,emit:.58,col:'none'});
    }
    // A broken second lid, gnawed down to splinters, lies off the sightline.
    const dx=-span-1.02,lz=-.40;
    for(let i=0;i<4;i++){
      const px=dx-i*.17,pz=lz+i*.13,foot=height(px,pz);
      g.beam([px,foot+.06,pz-.36],[dx+.62,crest(-span,lz)*.59+i*.042,.46+i*.08],.14,.085,{color:0xad9070,layer:T.TIMBER,col:'none'});
    }
    c.game.physics.addTrimesh(new Float32Array(vertices),new Uint32Array(indices));
  },false,3.0);
}
