import { Uint8BufferAttribute } from 'three';
import { Geo, R, hash, lerp } from './beastKit.ts';
import type { RigDef, Ring, TubeOpts, Skin, V3 } from './beastKit.ts';
import { QB } from './quad.ts';

const SURFACES = { coat:0, leather:1, weave:2, brass:3, glass:4, rug:5, carpet:6 };
type Surface=keyof typeof SURFACES;

/** One binding and one pose. Seams remain separate all the way down
 * to the last visible index so a strap doesn't melt into the coat. */
export class MountSkin extends Geo {
  private finishes:number[]=[];
  private weave:number[]=[];

  /** Two short coordinates follow the loom rather than the world axes.
   * Only the patterned panels need a chart. A turned edge keeps its binding. */
  textile(rows:number,cols:number,at:Parameters<Geo['sheet']>[2]) {
    const start=this.weave.length;
    this.sheet(rows,cols,at);
    for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
      const v=start+2*(i*cols+j);
      this.weave[v]=Math.round(i*255/(rows-1));
      this.weave[v+1]=Math.round(j*255/(cols-1));
    }
  }
  private ranges:[number,number,number[]][]=[];

  /** Hide a whole sewn piece once its width is subpixel. This runs once
   * when building the geometry. Colour and shadow share the cut lengths. */
  fine(draw:()=>void) {
    const start=this.idx.length;
    draw();
    this.ranges.push([start,this.idx.length,[]]);
  }

  /** Keep authored arcs and the same bind points in the lower index.
   * First and last rows never move, even where two pieces meet. */
  override sheet(rows:number,cols:number,at:Parameters<Geo['sheet']>[2]) {
    const start=this.idx.length,base=this.pos.length/3;
    super.sheet(rows,cols,at);
    if(cols<8)return;
    const out:number[]=[];
    // The large unbroken flank can follow the back with seven ribs.
    // Let the shader keep the woven edge even on the long profile.
    const along=this.material==='rug'?4:rows>10?2:1;
    const across=this.material==='rug'?4:2;
    for(let i=0;i<rows-1;i+=along){
      const next=Math.min(rows-1,i+along);
      for(let j=0;j<cols-1;j+=across){
        const a=base+i*cols+j,c=base+next*cols+j;
        const d=Math.min(across,cols-j-1);
        out.push(a,c,a+d,a+d,c,c+d);
      }
    }
    this.ranges.push([start,this.idx.length,out]);
  }

  override tube(rings:Ring[],o:TubeOpts={}){
    const start=this.idx.length,base=this.pos.length/3;
    super.tube(rings,o);
    const n=o.radial??10;
    if(o.flat || n<6)return;
    const out:number[]=[];
    const flip=this.idx[start+1]===base+1;
    const triangle=(a:number,b:number,c:number)=>flip?out.push(a,c,b):out.push(a,b,c);
    const rows=rings.length;
    const roll=this.material==='carpet' && n>=18;
    const strap=this.material==='leather' && n>=6 && rings.every(r=>r.ry<.012);
    const step=roll?3:n>9||strap?2:1;
    const along=roll?5:rows>5?2:1;
    const end=base+(rows-1)*n;
    for(let j=0;j<n;j+=step){
      const k=j+step>=n?0:j+step;
      for(let i=0;i<rows-1;i+=along){
        const a=base+i*n,b=base+n*Math.min(rows-1,i+along);
        triangle(a+j,b+j,a+k);
        triangle(a+k,b+j,b+k);
      }
      let cap=end+n;
      if((o.cap0??.5)>=0)triangle(cap++,base+j,base+k);
      if((o.cap1??.5)>=0)triangle(cap,end+k,end+j);
    }
    if(out.length<this.idx.length-start)this.ranges.push([start,this.idx.length,out]);
  }
  private material:Surface='coat';

  use(material:Surface) {
    this.material=material;
    return this;
  }

  override vert(x:number,y:number,z:number,col:number,skin:Skin,shade=1,glow=0){
    this.finishes.push(SURFACES[this.material]);
    this.weave.push(0,0);
    return super.vert(x,y,z,col,skin,shade,glow);
  }

  protected override copyVertex(v:number){
    this.finishes.push(this.finishes[v]);
    this.weave.push(this.weave[v*2],this.weave[v*2+1]);
    super.copyVertex(v);
  }

  override build(){
    const result=super.build();
    if(result.attributes.position.count!==this.finishes.length)
      throw Error('MountSkin needs a finish for every vertex, including faceted pieces');
    result.setAttribute('finish',new Uint8BufferAttribute(this.finishes,1));
    result.setAttribute('weft',new Uint8BufferAttribute(this.weave,2,true));
    result.userData.tailored=true;
    const low:number[]=[];
    let cursor=0;
    // A tiny whole part can contain several profile cuts.
    for(const [a,b,ids] of this.ranges.sort((x,y)=>x[0]-y[0]||y[1]-x[1]||x[2].length-y[2].length)){
      if(a<cursor)continue;
      while(cursor<a)low.push(this.idx[cursor++]);
      low.push(...ids);
      cursor=b;
    }
    while(cursor<this.idx.length)low.push(this.idx[cursor++]);
    result.userData.silhouette=this.finishes.length<65536?new Uint16Array(low):new Uint32Array(low);
    result.name='Camel';
    return result;
  }
}

const ox=.117, oy=3.32, oz=.665, span=1.09;
const GOLD=0xe4ad5b, BRONZE=0x89502c, BLOOD=0x922627, OXIDE=0x482126, JADE=0x16424a;
export const folds=6;

/** The hole in the cloth really is empty. Each column joins a point on
 * the perimeter to the diamond along a ray from its centre. */
export function hollowBanner(g:MountSkin,rig:RigDef){
  const post=(t:number):V3=>[ox,2.01+t*1.76,.51+t*.189];
  const grip=post(0),top=post(1);
  g.use('leather').limb([grip,post(.55),top],.027,.017,0x663326,QB.body,{radial:9,col1:0x2e1617});
  for(const t of [.061,.076,.1,.478,.55,.575,.913,.948,.963]){
    const w=t<.4?.034:.026;
    g.use('brass').limb([post(t),post(t+.014)],w,w,t===.55?BRONZE:GOLD,QB.body,{radial:8,cap0:0,cap1:0});
  }
  g.limb([[ox,1.94,.42],post(.12),[ox,1.97,.71]],.021,.019,BRONZE,QB.body,{radial:6});
  g.blob(top,.04,.058,.04,GOLD,QB.body,8,5);
  g.shard(top,[ox,3.91,.711],.032,GOLD,QB.body,{sides:7,col1:0xffdc83});

  let parent:number=QB.body;
  const start=rig.names.length;
  for(let j=0;j<folds;j++)
    parent=rig.bone('Red Gate · cloth '+(j+1),parent,[ox,oy,oz+span*j/folds]);
  function bind(u:number):Skin {
    const f=Math.max(0,Math.min(folds-1,u*folds)),i=Math.floor(f);
    return [start+i,start+Math.min(i+1,folds-1),f-i];
  }
  function at(u:number,v:number):V3 {
    const fold=Math.sin(u*9.+v*2.3)*.037+Math.sin(u*18-v*3.1)*.012;
    const split=Math.max(0,1-Math.abs(v-.52)*2.07);
    const tail=u**5*split*.255;
    return [ox+(fold+.049*u)*Math.min(1,u*4),
      oy+(.5-v)*(.643+.073*u)-.089*u+.046*Math.sin(u*5+v)*u,
      oz+.071*(.5-v)+span*(u-tail)];
  }
  // Dark inner binding, narrow gold saw-tooth, field, double welt.
  const stops=[0,.047,.057,.106,.12,.163,.177,.22,.32,.45,.56,.68,.78,.842,.89,.913,.938,.954,.987,1];
  const colors=[OXIDE,OXIDE,GOLD,GOLD,OXIDE,OXIDE,BLOOD,BLOOD,BLOOD,BLOOD,BLOOD,BLOOD,BLOOD,BLOOD,OXIDE,GOLD,GOLD,OXIDE,OXIDE,0xb44929];
  const n=14;
  const centre=.402,cy=.496;
  g.use('weave').sheet(stops.length,n*4+1,(i,j)=>{
    const f=j/n;
    const x=f<=1?f:f<=2?1:f<=3?3-f:0;
    const y=f<=1?0:f<=2?f-1:f<=3?1:4-f;
    const a=x-centre,b=y-cy, r=1/(Math.abs(a)/.137+Math.abs(b)/.224);
    let t=stops[i],col=colors[i];
    if(i===6 && j%2===0){ t+=.093; col=GOLD; }
    if(i===13 && j%2===0){t-=.046;col=0xcd6340;}
    const d=lerp(r,1,t);
    const u=centre+d*a,v=cy+d*b;
    const p=at(u,v);
    if(i===stops.length-1&&j>n&&j<2*n)p[2]+=(hash(j*11.5)-.74)*.068;
    return {p,col,skin:bind(u),shade:.82+.18*hash(i*91+j)+.15*Math.sin(u*12.5+v*3.1)};
  });
  for(const i of [0,.17,.74,.89]){
    const y=1.31-i*.643;
    g.use('leather').limb([post((y-.032)/1.76),post((y+.031)/1.76)],.031,.031,OXIDE,QB.body,{radial:7});
    g.use('brass').blob(at(.014,i),.013,.02,.019,GOLD,start,6,4);
  }
  for(const v of [.018,.04,.94,.985]){
    const l=.135+hash(v*196)*.2;
    const [x,y,z]=at(.985,v);
    g.use('weave').limb([[x,y,z],[x+.061,y-.035,z+l*.49],[x+.045,y-.09-l*.12,z+l]],.018,.002,v>.9?BLOOD:GOLD,parent,
      {side:[1,0,0],radial:4,squash:.32});
  }
}

type MantleRow=[number,number,number,number,number];
// Height, depth, width, thickness, fractional joint along the S of the neck.
// The lower rim of one plate remains over the next through a turn.
const stations:MantleRow[]=[
  [1.42,-.764,.18,.252,3.35],[1.43,-.877,.158,.217,3.79],
  [1.46,-1,.126,.171,4.5],[1.535,-1.096,.115,.152,4.81],
  [1.646,-1.166,.103,.129,5.12],[1.778,-1.216,.094,.114,5.44],
  [1.907,-1.244,.09,.102,5.75],[2.022,-1.245,.086,.096,6],
  [2.125,-1.23,.082,.091,6.35],[2.184,-1.228,.078,.086,6.57],
];
function mantleRow(t:number):MantleRow {
  const n=Math.floor(t),a=stations[n],b=stations[n+1];
  return a.map((x,j)=>lerp(x,b[j],t-n)) as MantleRow;
}
function joint(t:number):Skin {
  return [Math.floor(t),Math.ceil(t),t%1];
}

const IRON=0x526577, BLUE=0x1c2b3d, INK=0x271815;
const TAU=Math.PI*2;
function scalePoint(t:number,a:number,out:number):V3 {
  const [y,z,w,h]=mantleRow(t);
  const b=mantleRow(t+.093),c=mantleRow(t-.093);
  const dy=b[0]-c[0],dz=b[1]-c[1],d=Math.hypot(dy,dz);
  const sa=Math.sin(a)*(h+out)/d;
  return [Math.cos(a)*(w+out),y-dz*sa,z+dy*sa];
}

export function barding(g:MountSkin,captain:boolean){
  const trim=captain?GOLD:0xd89134;
  const field=captain?IRON:0x8f6337;
  const bind=captain?BLOOD:JADE;
  g.use('weave').sheet(19,21,(i,j)=>{
    const t=.18+i*8.24/18;
    return {p:scalePoint(t,j*TAU/20,.014),skin:joint(mantleRow(t)[4]),col:i===18||i===0?trim:bind};
  });
  for(let k=0;k<7;k++){
    const base=.51+1.097*k;
    const bands=[.012,.052,.146,.19,.249,.32,.88,1.02,1.17,1.232];
    const widths=[.022,.036,.039,.033,.032,.03,.025,.019,.018,.014];
    const color=[BRONZE,trim,trim,INK,BLUE,field,field,BLUE,BLUE,INK];
    g.use('brass').sheet(bands.length,25,(i,j)=>{
      const a=j*TAU/24;
      const t=base+bands[i]-.216*Math.max(0,1-bands[i])*(j%4===0?1:.31);
      const ridge=j%4===0?.007:0;
      const pos=scalePoint(t,a,widths[i]+ridge);
      return {p:pos,col:color[i],skin:joint(mantleRow(t)[4]),shade:.83+hash(12.5*j+34.87*k)*.29};
    });
    g.fine(()=>{
      for(const j of [0,4,8,12,16,20]) {
        const a=j*TAU/24;
        const t=base+.41;
        const p=scalePoint(t,a,.036);
        g.blob(p,.012,.013,.012,trim,joint(mantleRow(t)[4]),5,3);
      }
    });
  }
  // Embossed front of the collar and two overlapping saddle wings.
  const chest=QB.chest;
  for(const s of [-1,1]){
    const point=(u:number,v:number,d:number):V3=>{
      const lower=Math.sin(u*Math.PI);
      const a=lerp(.54,2.09,u);
      const radius=.313+.028*lower+.036*Math.sin(Math.PI*v)+d;
      return [s*Math.sin(a)*radius,1.698-v*(.344+.32*lower)-.059*u,-.594-Math.cos(a)*(.37+.129*lower+d)+.035*v];
    };
    const bands=[0,.032,.063,.082,.148,.226,.36,.412,.43,.49,.697,.79,.814,.856,.908,.946,.984,1];
    const shades=[INK,trim,BRONZE,BLUE,field,field,field,BLUE,INK,bind,bind,trim,BRONZE,BLUE,field,trim,trim,BRONZE];
    g.use('brass').sheet(bands.length,23,(i,j)=>{
      const u=j/22,v=bands[i];
      const rib=j%2===0?.009:-.001;
      return {p:point(u,v,rib+(v<.43?.011:0)),skin:chest,col:j===0||j===22?trim:shades[i],
        shade:.79+.205*Math.sin(u*2.4)+.136*hash(j*8.24)};
    });
    for(let j=1;j<10;j++)g.blob(point(j*.1,.622,.008),.014,.018,.016,trim,chest,5,3);
    // Star-shaped bosses on the shoulder.
    const path=(radius:number,d:number,a:number)=>{
      const r=radius*(.85+.15*Math.cos(8*a));
      return point(.68+Math.cos(a)*r,.226+Math.sin(a)*r,d);
    };
    g.sheet(7,33,(i,j)=>({
      p:path([.154,.145,.12,.109,.087,.064,.002][i],[.015,.032,.041,.036,.04,.062,.071][i],TAU*j/32),
      skin:chest,col:[INK,BRONZE,trim,OXIDE,JADE,trim,0xf5d17b][i],
    }));
  }
  chamfron(g,field,trim,bind);
}

function chamfron(g:MountSkin,field:number,trim:number,bind:number){
  const head=QB.head;
  // Leave the eyes and their lower rim clear as the animal turns.
  const arch=[
    [2.344,-1.168,.052,.035],[2.376,-1.205,.072,.071],[2.385,-1.235,.09,.098],
    [2.394,-1.267,.106,.079],[2.376,-1.309,.107,.055],[2.351,-1.351,.091,.07],
    [2.329,-1.378,.079,.089],[2.31,-1.44,.07,.084],[2.283,-1.481,.064,.069],[2.276,-1.495,.046,.032],
  ];
  const plate=(i:number,u:number,t:number):V3=>{
    const [y,z,w,h]=arch[i];
    return [u*(w+t),y-Math.pow(Math.abs(u),1.8)*h+t+.01*(1-Math.abs(u)),z];
  };
  for(const s of [-1,1]){
    g.use('brass').sheet(arch.length,11,(i,j)=>({
      p:plate(i,s*j/10,j===0||j===10?.008:0),
      skin:head,col:j<1||j===10||i===8?trim:j===1||j===9||i===0||i===9?BLUE:field,
    }));
    g.limb(arch.map((_,i)=>plate(i,s,.004)),.007,.004,trim,head,{radial:5});
    for(const i of [2,4,6,7])g.blob(plate(i,s*.67,.004),.006,.008,.008,trim,head,5,3);
    // Stepped curtains behind each eye.
    g.sheet(10,8,(i,j)=>{
      const v=i/9,u=j/7;
      const z=-1.172-u*.079-.018*v;
      return {p:[s*(.084+.021*Math.sin(u*2.1)+.009*(i%3===1?1:0)-.019*v*v),2.312-v*(.164-.056*u),z],
        skin:head,col:i%3===2?trim:i%3===0?BLUE:field};
    });
  }
  g.limb(arch.map((_,i)=>plate(i,0,.008)),.008,.004,trim,head,{radial:6});
  g.blob([0,2.415,-1.25],.031,.026,.032,trim,head,9,4);
  // Dyed camel hair, tied back above the ears.
  for(let i=0;i<9;i++){
    const x=(i-4)*.006,f=hash(i*12.1);
    const h=.14+f*.081,l=.176+f*.116;
    g.use('weave').limb([[x*.48,2.421,-1.25],[x,2.481,-1.252],
      [x*1.4,2.445+h,-1.203],[x*1.8,2.461+h,-1.122],
      [x*1.82,2.425+h,-1.224+l*.93],[x*1.4,2.398+h-f*.091,-1.227+l]],
      .013,.002,i%3===0?0x5d1723:bind,head,{radial:5,squash:.61,col1:i%5===0?0xf4a454:0xcd4738});
  }
  g.use('brass').limb([[0,2.424,-1.25],[0,2.47,-1.25]],.031,.021,trim,head,{radial:9});
}

export interface TackPalette {field:number;stripe:number;border:number;cushion:number;tassel:number}

/** Three gathered bundles per cheek, each fixed to a separate brass fitting.
 * The upper bridle loops behind the ears and passes under the eye socket. */
export function ridingHalter(g:MountSkin,T:TackPalette,leather:number,war:boolean){
  const head=QB.head;
  const dyes=war?[0xa82a2a,0x923e32,0x872120]:[T.border,T.cushion,T.stripe];
  const rope=war?0x673130:T.field;
  const welt=war?GOLD:T.stripe;
  // Nose pad and rolled piping. Follow the fuller upper jaw and allow the
  // lower half of the loop to open with the bite.
  const loops=[-.026,-.023,-.019,-.016,-.009,.009,.016,.019,.023,.026];
  const out=[-.002,0,.003,.001,.003,.003,.001,.003,0,-.002];
  const colors=[leather,rope,welt,leather,rope,rope,leather,welt,rope,leather];
  g.use('weave').sheet(loops.length,29,(i,j)=>{
    const a=j*TAU/28, lift=Math.sin(a), y=2.201+.119*lift-.017*Math.max(0,lift);
    const w=.094+out[i]-.011*Math.max(0,-lift);
    const p:V3=[w*Math.cos(a),y+lift*out[i],-1.437+loops[i]-.041*lift];
    const skin:Skin=[head,QB.jaw,Math.max(0,-lift)];
    return {p,skin,col:colors[i],shade:.91+.13*hash(j*8.81+i)};
  });
  for(const s of [-1,1]){
    const strap:V3[]=[
      [s*.091,2.176,-1.436],[s*.107,2.181,-1.384],[s*.113,2.195,-1.335],
      [s*.12,2.209,-1.283],[s*.121,2.226,-1.234],[s*.11,2.236,-1.192],
      [s*.088,2.25,-1.146],[s*.043,2.251,-1.101],[0,2.254,-1.096]];
    g.use('leather').limb(strap,.016,.016,leather,head,{radial:7});
    g.fine(()=>{
      for(const dir of [-1,1]) {
        const cord=strap.map(([x,y,z],i)=>[x+s*(i<7?.01:0),y+dir*.01,z+(i<7?0:.01)] as V3);
        g.use('weave').limb(cord,.0065,.0065,dir<0?rope:welt,head,{radial:5});
      }
    });
    // Cheek ring and a double thickness under the head of the buckle.
    const ring=(x:number,y:number,z:number,r:number,bone:Skin)=>{
      g.use('brass').limb(Array.from({length:13},(_,j)=>[s*x,y+r*Math.sin(j*TAU/12),z+r*Math.cos(j*TAU/12)] as V3),
        .0039,.0039,GOLD,bone,{radial:5,side:[1,0,0]});
    };
    g.fine(()=>ring(.099,2.166,-1.438,.023,head));
    for(let k=0;k<3;k++){
      const [x,y,z]=strap[k+2];
      const c=dyes[k];
      const h=(war?.076:.1)+.019*Math.sin(3.65*k+1.2);
      const r=war?.012:.017;
      g.fine(()=>{
        g.use('brass').blob([x+s*.018,y,z],.01,.014,.013,welt,head,7,4);
        g.use('glass').blob([x+s*.027,y,z],.005,.008,.008,war?0x732428:0x227d89,head,6,4);
      });
      g.use('weave').limb([[x+s*.019,y-.009,z],[x+s*.022,y-.043,z],[x+s*.019,y-h,z]],.005,.008,rope,head,{radial:5});
      const start=y-h*.78;
      const edge=y-h-.058;
      g.fine(()=>g.use('brass').limb([[x+s*.02,start+.008,z],[x+s*.02,start-.009,z]],r*.87,r*.63,welt,head,{radial:7}));
      const tuft=[R([x+s*.02,start,z],r*.59,r*.63,c,head),
        R([x+s*.021,start-.026,z],r,r*.95,c,head),
        R([x+s*.016,edge+.016,z+.007],r*1.27,r*1.23,c,head),
        R([x+s*.012,edge,z+.011],r*.96,r*.97,c,head)];
      g.use('weave').tube(tuft,{radial:10,cap1:.23,shade:(i,a)=>.67+.24*hash(a*16.54+k)+i*.11,
        disp:(i,a)=>i===3?[.003*Math.sin(a),.013*(hash(a*4.66)-.5),.003*Math.cos(a)]:[0,0,0]});
    }
    // A little slack, falling to the player's separate hand grips.
    const P:V3[] = [[s*.098,2.148,-1.45],[s*.125,2.073,-1.351],[s*.159,2.002,-1.25],
      [s*.191,1.918,-1.085],[s*.2,1.892,-.95],[s*.184,1.909,-.822],
      [s*.143,1.957,-.68],[s*.091,2.031,-.553],[s*.028,2.14,-.47]];
    const sk:Skin[]=[head,[head,QB.neck3,.21],[head,QB.neck3,.6],
      [QB.neck2,QB.body,.22],[QB.neck2,QB.body,.5],[QB.neck2,QB.body,.68],
      [QB.neck1,QB.body,.8],[QB.neck1,QB.body,.91],QB.body];
    g.use('leather').limb(P,.008,.007,leather,i=>sk[i],{radial:6,squash:.66});
    g.use('weave').limb([P[0],[s*.105,2.132,-1.43],[s*.113,2.107,-1.4]],.011,.008,rope,head,{radial:6,col1:welt});
  }
}
