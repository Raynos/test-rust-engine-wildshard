// One opaque draw for a grove. Keep the bend, seed and contact in world
// space. Stereo, colour and the moving sun may choose different indices.
import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Rng } from '../../core/math.ts';
import { SunReach, VisibleTiles } from '../../render/visibility.ts';
import type { Table } from '../../render/visibility.ts';
import { growBank } from './reedBed.ts';
import { canopyLight, canopyShade } from './groveLight.ts';
import { frondCharts } from './pinnae.ts';
import { G } from '../../core/g.ts';
import { CloseFronds } from './closeFronds.ts';
import type { Frond } from './closeFronds.ts';
import type { Area } from './kit.ts';
import { bunch, trunkPieces } from './palmPieces.ts';
import type { Piece } from './palmPieces.ts';

const pi=Math.PI,tau=2*pi;
const v=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const axis=(a:number)=>v(Math.sin(a),0,Math.cos(a));
const up=v(0,1,0);
type Palm={x:number;y:number;z:number;h:number;yaw:number;lean:number;seed:number};
type Cut=[number[],number[],number[]];
export const fresh=():Cut=>[[],[],[]];

const groups=new WeakMap<Area,Palm[]>();

/** Do not disturb the seeded reeds, posts and route props that follow the
 * original 11–14 branches, including their separate batch tint sequence. */
export function palm(A:Area,x:number,z:number,h:number,yaw=0,lean=.12,collide=true) {
  const r=A.rng;
  const nF=11+Math.floor(r()*4);
  for(let i=0;i<nF;i++){
    r();
    const dead=i%3===2 && r()<.45;
    r(); r(); r(); r();
    if(!dead)r();
    A.props.rng();
  }
  for(let i=0;i<3;i++){r();A.props.rng();}
  const y=A.h(x,z);
  let plants=groups.get(A);
  if(!plants)groups.set(A,plants=[]);
  plants.push({x,y,z,h,yaw,lean,seed:Math.floor(1933*x+3171*z+137*h)});
  if(collide)A.post(x,y,z,h*.8,.24);
}

const color=new THREE.Color();
export class Grove {
  /** Only the shape, for a piece that is drawn as copies. */
  shape(index:number[]) {
    const g=new THREE.BufferGeometry();
    for(const [name,data,size] of [['position',this.pos,3],['normal',this.norm,3],['color',this.pigment,3],['uv',this.chart,2],['aPalm',this.wind,4]] as const)
      g.setAttribute(name,new THREE.Float32BufferAttribute(data,size));
    g.setIndex(index);
    return g;
  }
  private pos:number[]=[];
  private norm:number[]=[];
  private pigment:number[]=[];
  private chart:number[]=[];
  private wind:number[]=[];
  private detail:number[]=[];
  private light:number[]=[];
  private visible:Table['tiles']=[];
  private casters:Table['tiles']=[];
  private bounds=new THREE.Box3();
  readonly sprays:Frond[]=[];
  /** Pieces that stand many times: which shape, and where. */
  readonly pieces:Piece[]=[];

  vertex(p:THREE.Vector3,n:THREE.Vector3,col:number,value:number,u:number,w:number,kind:number,flex:number,delay=0,ripple=0) {
    const i=this.pos.length/3;
    this.pos.push(p.x,p.y,p.z);
    this.bounds.expandByPoint(p);
    this.norm.push(n.x,n.y,n.z);
    color.setHex(col);
    this.pigment.push(color.r*value,color.g*value,color.b*value);
    this.chart.push(u,w);
    this.wind.push(kind,flex,delay,ripple);
    return i;
  }

  part(cuts:Cut,shadow=1,near=cuts[0]) {
    const [full,mid,far]=cuts;
    const bounds=this.bounds.clone().expandByScalar(.42);
    this.bounds.makeEmpty();
    this.visible.push({bounds,start:this.detail.length,end:this.detail.length+near.length,
      cuts:[new Uint32Array(full),new Uint32Array(mid),new Uint32Array(far)]});
    this.casters.push({bounds,start:this.light.length,end:this.light.length+cuts[shadow].length});
    this.detail.push(...near);
    this.light.push(...cuts[shadow]);
    return this.visible[this.visible.length-1];
  }

  build(name:string) {
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(this.norm,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(this.pigment,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(this.chart,2));
    geometry.setAttribute('aPalm',new THREE.Float32BufferAttribute(this.wind,4));
    const original=new THREE.Uint32BufferAttribute(this.detail,1);
    geometry.setIndex(original);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.boundingSphere!.radius+=1.;
    const mesh=new THREE.Mesh(geometry,canopyLight());
    mesh.name=name+' · date grove';
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.customDepthMaterial=canopyShade();
    mesh.matrixAutoUpdate=false;

    const view:Table={source:original.array as Uint32Array,tiles:this.visible,errors:[.0048,.011,.038],protect:[3.75,3]};
    const sun=new VisibleTiles({source:new Uint32Array(this.light),tiles:this.casters});
    const lenses=new WeakMap<THREE.Camera,VisibleTiles>();
    const sunReach=new SunReach(),eye=v(),size=new THREE.Vector2();
    const use=(batch:VisibleTiles)=>{
      geometry.setIndex(batch.attribute);
      geometry.setDrawRange(0,batch.count);
    };
    mesh.onBeforeShadow=(_r,_s,camera,shadow)=>{
      sun.select(shadow,mesh.matrixWorld,undefined,0,sunReach.set(camera,shadow,mesh.matrixWorld));
      use(sun);
    };
    mesh.onBeforeRender=(r,_s,camera)=>{
      let batch=lenses.get(camera);
      if(!batch)lenses.set(camera,batch=new VisibleTiles(view));
      eye.setFromMatrixPosition(camera.matrixWorld);
      const h=r.getRenderTarget()?.height??r.getDrawingBufferSize(size).y;
      batch.select(camera,mesh.matrixWorld,eye,2/(h*camera.projectionMatrix.elements[5]));
      use(batch);
    };
    mesh.onAfterShadow=mesh.onAfterRender=()=>{
      geometry.setIndex(original);
      geometry.setDrawRange(0,Infinity);
    };
    const near=new CloseFronds(mesh,this.sprays,G.quality?.isMobile?24:42);
    mesh.userData.pieces=this.pieces;
    return Object.assign(mesh,{closeFronds:near, palmTiles:this.visible});
  }
}


export function band(list:number[],a:number,b:number,c:number,d:number){
  list.push(a,c,b,b,c,d);
}

export interface Trunk { stem:(t:number)=>THREE.Vector3; base:(t:number)=>number; direction:THREE.Vector3; h:number; steps:number; spin:number }
/** The cut ends of old leaves, row by row; `rows` picks some of the rows. */
export function leafBases(g:Grove,close:number[],trunk:Cut,{stem,base,h,steps,spin}:Trunk,r:Rng,cut:Rng,rows:(j:number)=>boolean=()=>true) {
  // Stagger old cut ends. The top lip faces the light, the bottom
  // disappears into a much darker layer of dried fibres.
  const cutColors=[0xbf8754,0x875b3b,0x99613c,0xc79861,0xb28d5d];
  for(let j=0;j<steps;j++){
    if(!rows(j))continue;
    const t=(j+.42)/steps;
    const top=Math.min(1,Math.max(0,(t-.78)*5));
    const collar=.042+.13*top;
    const radius=base(t);
    const nCuts=7;
    for(let i=0;i<nCuts;i++){
      if(r()<(t<.3?.24:.086))continue;
      const a=spin+tau*(i+(j%2)*.5+r()*.17)/nCuts;
      const tangent=axis(a+pi*.5);
      const length=collar*(.67+.81*r());
      const span=(.105+r()*.036)*(1.+.36*top);
      const col=cutColors[Math.floor(r()*cutColors.length)];
      const point=(d:number,height:number,out:number,sun:number,lift:number,fold=0)=>{
        // Sit on the sloping trunk. A plane tangent at its centre would
        // float clear of the tree by several centimetres on each side.
        const y=t+height/h;
        const side=Math.abs(d);
        const radial=axis(a+d*span/radius);
        const lip=out-.042*side*side;
        const vertex=stem(y).addScaledVector(radial,base(y)+lip);
        const normal=radial.addScaledVector(tangent,.32*d).addScaledVector(up,lift).normalize();
        return g.vertex(vertex,normal,col,sun,i+.5+d*.56,(y+fold/h)*steps,1,.083*t*t);
      };
      const low=point(.02,-.171,-.011,.34,-.49);
      const left=point(-1,.046,.011,.68,.13);
      const peak=-.31+r()*.62,high=.082+.22*top+r()*.057;
      const tip=point(peak,high,length,1.16,.23);
      const right=point(1,.019,.002,.69,.04);
      const inset=point(.11,.088+.12*top,-.05,.72,1.42);
      trunk[0].push(low,right,tip,low,tip,left,tip,right,inset,tip,inset,left);
      if(top>.34)trunk[1].push(low,right,tip,low,tip,left);

      // At the base of a leaf torn away from the trunk, the outside
      // fibres continue past a paler, sanded cut. Bow the rim in both
      // axes. The middle of each base begins inside the old trunk.
      const tilt=(cut()-.5)*.069;
      const width=.87+cut()*.35;
      const notch=cut()<.54?Math.floor(cut()*4):5;
      let prev:number[]=[];
      for(let k=0;k<5;k++){
        const e=k*.5-1,slide=k>0&&k<4?(cut()-.5)*.19:0;
        const s=e+slide,bow=1.-s*s;
        const lip=high*(.44+.56*bow)+tilt*s+.034*(cut()-.48)-(notch===k?.047:0);
        const thick=length*(.46+.54*bow);
        const far=width*s+peak*.7*bow;
        const trail=.039*cut();
        const row=[
          point(.61*s,-.09-bow*.107+trail,-.044,.19,-.74),
          point(s*.93,-.037-.058*bow+trail,thick*.38-.016,.4+cut()*.19,-.46),
          point(far*1.035,lip-.026,thick*.98,.74+cut()*.34,.04),
          point(far,lip,thick+.005,1.21+cut()*.37,.76),
          point(s*.81,lip+.019,-.034,.51,2.4,thick+.032),
        ];
        if(k)for(let j=0;j<4;j++)band(close,prev[j],prev[j+1],row[j],row[j+1]);
        prev=row;
        if(k<1||k>3||cut()<.35)continue;
        const fibers=1+Math.floor(cut()*4);
        for(let f=0;f<fibers;f++){
          const s=far+(cut()-.5)*.265;
          const reach=.014+cut()**2*.099;
          const l=point(s-.023,lip-.038,thick*.97,.59,-.19);
          const m=point(s+.019,lip-.038,thick*.97,.96,-.03);
          const b=point(s+(cut()-.5)*.17,lip+reach,thick+.019+reach*cut(),1.31,.68);
          close.push(l,m,b);
        }
      }
    }
  }
}

function bark(g:Grove,tree:Palm,r:Rng) {
  const {x,y,z,h,yaw,lean}=tree;
  const direction=axis(yaw).multiplyScalar(h*Math.sin(lean));
  const stem=(t:number)=>v(x,y+h*t,z).addScaledVector(direction,Math.max(t,0)**1.85);
  const width=.209+.039*r();
  const base=(t:number)=>width*(1.+.27*Math.exp(-Math.max(t,0)*13)+.04*Math.cos(27*t)-.075*t+
    .38*Math.exp(-((t-.948)**2)*170));
  const rows=16, sides=12, steps=Math.round(h*4.17);
  const trunk=fresh();
  const spin=r()*tau;
  let origin=0;
  for(let j=0;j<=rows;j++){
    const t=j/rows*1.05-.05;
    const p=stem(t);
    const radius=base(t);
    for(let i=0;i<=sides;i++){
      const a=i*tau/sides+spin;
      const n=axis(a);
      const point=p.clone().addScaledVector(n,radius*(1.+.054*Math.sin(5*a+2*j)));
      n.y=.075-.13*Math.cos(29*t)-.32*n.dot(direction)/h;
      const index=g.vertex(point,n.normalize(),0x926a46,.79+.27*r(),i*7/sides,t*steps,0,.083*t*t);
      if(!i&&!j)origin=index;
    }
  }
  for(let k=0;k<3;k++){
    const stride=sides+1;
    for(let j=0;j<rows;j+=1<<k){
      const jump=stride*(1<<k);
      const inc=k===2?2:1;
      for(let i=0;i<sides;i+=inc){
        const a=origin+j*stride+i;
        band(trunk[k],a,a+jump,a+inc,a+inc+jump);
      }
    }
  }
  const close=trunk[0].slice();
  // The cut ends are a third of the grove's triangles. They still run, so that every number drawn after them stays the same, but into a
  // builder that is thrown away: what stands there are copies of a few pieces of trunk (palmPieces.ts).
  leafBases(new Grove(),[],fresh(),{stem,base,direction,h,steps,spin},r,mulberry32(tree.seed^0x7e5c));
  g.pieces.push(...trunkPieces(stem,base,h,steps,tree.seed));
  g.part(trunk,1,close);
  return stem(1);
}


// Integrate the tangent along a bow so standing spears, mature leaves
// and old pendant leaves have different silhouettes from above as well.
function crown(g:Grove,base:THREE.Vector3,r:Rng,size:number) {
  const n=39+Math.floor(9*r()),rotation=tau*r();
  const live=[0x727335,0x636632,0x465429,0x506234,0x576b41,0x535d26,0x647144];
  const dry=[0x76512b,0x8f693a,0x613e21];
  for(let i=0;i<n;i++){
    const a=rotation+2.399963*i+(r()-.5)*.174;
    const rank=i/(n-1);
    const age=rank+.057*(r()-.5);
    const dead=age>.846 && r()<.81;
    const chart=Math.floor(frondCharts*r());
    const start=base.clone().addScaledVector(up,.21-.91*rank).addScaledVector(axis(a),.148);
    const reach=size*(.65+.33*Math.sin(pi*age)+.16*r());
    const theta=1.526-1.43*age+(r()-.5)*.31;
    const sweep=.38+1.17*Math.sin(1.94*age)+.37*r();
    const spread=(.55+.19*r())*(dead?.86:1);
    const bow=(r()-.5)*.29;
    const tilt=(r()-.5)*.96;
    const twist=(r()-.5)*.87;
    const palette=dead?dry:live;
    const col=palette[Math.floor(r()*palette.length)];
    const strength=(.78+r()*.41)*(1.27-.52*rank);
    const center=(t:number)=>{
      const end=theta-sweep*t;
      const along=(Math.sin(theta)-Math.sin(end))*reach/sweep;
      return start.clone().addScaledVector(axis(a+bow*t),along)
        .addScaledVector(up,(Math.cos(end)-Math.cos(theta))*reach/sweep);
    };
    const group=fresh(),rows=8;
    let root=0;
    for(let j=0;j<=rows;j++) {
      const t=j/rows;
      const p=center(t);
      const right=axis(a+bow*t+pi*.5);
      const spine=center(t+.001).sub(center(t-.001)).normalize();
      const normal=spine.clone().cross(right).normalize();
      const angle=tilt+t*twist;
      const direction=right.clone().applyAxisAngle(spine,angle);
      normal.applyAxisAngle(spine,angle);
      for(const s of [-1,0,1]){
        const vertex=p.clone().addScaledVector(direction,s*spread)
          .addScaledVector(normal,Math.abs(s)*(-.177-.16*t));
        const N=normal.clone().addScaledVector(direction,s*.47).addScaledVector(up,.23).normalize();
        const value=strength*(.37+.72*Math.pow(t,.68))*(s?1:.77);
        const k=g.vertex(vertex,N,col,value,(chart+(s+1)*.5)/frondCharts,t,2,.083+t*t*.61,a,t);
        if(!j&&s===-1)root=k;
      }
    }
    for(let layer=0;layer<3;layer++){
      const step=layer===0?1:layer===1?2:4;
      for(let j=0;j<rows;j+=step){
        const a=root+j*3,b=a+step*3;
        if(layer===0){
          band(group[0],a,a+1,b,b+1);
          band(group[0],a+1,a+2,b+1,b+2);
        }else band(group[layer],a,a+2,b,b+2);
      }
    }
    const tile=g.part(group);
    g.sprays.push({root,chart,tile,distance:Infinity});
  }
}


// At the same distance as the old leaf bases the dense hanging shapes
// resolve into fruit on separate, staggered strands. The changing bend at
// the stalk follows the crown. Keep the older hull in the shadow map.
export function strands(g:Grove,out:number[],hook:THREE.Vector3,a:number,h:number,extent:number,tint:number,seed=Math.floor(18373*a)) {
  const r=mulberry32(seed),d=axis(a);
  const col=[0xd68923,0xc46121,tint,0xb34610,0x912e12,0xb65415,0xda8d24];
  const n=13+Math.floor(4*r());
  for(let j=0;j<n;j++){
    const phi=j*2.3999632;
    const spread=Math.sqrt((j+.4)/n);
    const outward=axis(phi),width=extent*spread*(.85+.48*r());
    const length=h*(1.18-.32*spread+.23*(r()-.5));
    const num=Math.ceil(length/.065);
    const side=axis(phi+pi/2);
    let prevL=0,prevR=0;
    for(let i=0;i<=num;i++){
      const t=i/num;
      const pt=hook.clone().addScaledVector(outward,width*Math.pow(Math.sin(2.8*t),.63))
        .addScaledVector(d,.154*(1.-(1.-t)**3)).addScaledVector(up,-length*t);
      const flex=.083+.089*t;
      const l=g.vertex(pt.clone().addScaledVector(side,-.005),outward,0xcc8934,.9,0,0,5,flex,a,t);
      const q=g.vertex(pt.clone().addScaledVector(side,.005),outward,0xcb8332,1,0,0,5,flex,a,t);
      if(i)band(out,prevL,prevR,l,q);
      prevL=l;prevR=q;
      if(!i||r()<.089)continue;
      const radius=.019+r()*.012;
      const height=(.038+.016*r())*(1.-.18*t);
      const colour=r()<.61?tint:col[Math.floor(r()*col.length)];
      const gain=(.56+.54*r())*(.52+.53*spread+.18*t);
      const lean=(r()-.5)*radius*1.7;
      const top=g.vertex(pt,up,colour,gain*.59,0,0,6,flex,a,t);
      const toe=g.vertex(pt.clone().addScaledVector(up,-height*1.61).addScaledVector(outward,radius*.77)
        .addScaledVector(side,lean),v(0,-1,0),colour,gain*.47,0,1,6,flex,a,t);
      for(let k=0;k<2;k++)for(let j=0;j<5;j++){
        const dir=axis(phi+tau*j/5);
        const p=pt.clone().addScaledVector(up,-height*(k?.995:.436)).addScaledVector(outward,radius*.58)
          .addScaledVector(side,k?lean:0).addScaledVector(dir,(k?1.:.82)*radius);
        dir.y=k?-.32:.54;
        g.vertex(p,dir.normalize(),colour,gain*(k?1:1.12),j/5,k?.72:.26,6,flex,a,t);
      }
      for(let j=0;j<5;j++){
        const A=top+2+j,B=top+2+(j+1)%5;
        out.push(top,A,B,toe,B+5,A+5,A,A+5,B,B,A+5,B+5);
      }
    }
  }
}

function fruit(g:Grove,base:THREE.Vector3,r:Rng) {
  const count=3+Math.floor(5*r());
  const seed=tau*r();
  const bunches=fresh(),close:number[]=[];
  for(let i=0;i<count;i++){
    const a=seed+tau*(i+r()*.61)/count;
    const d=axis(a),w=axis(a+pi*.5);
    const h=.49+r()*.39;
    const stem=base.clone().addScaledVector(up,-.47).addScaledVector(d,.218);
    const hook=stem.clone().addScaledVector(d,.37).addScaledVector(up,.047);
    const centre=hook.clone().addScaledVector(d,.167).addScaledVector(up,-h*.54);
    const tint=r()<.41?0xa25514:0x95451c;
    const point=(p:THREE.Vector3,sign:number)=>g.vertex(p.clone().addScaledVector(w,sign*.022),up,0x916023,1,0,0,5,.083,a);
    const L=point(stem,-1),R=point(stem,1),m=point(hook,-1),n=point(hook,1);
    const l=point(centre,-1),b=point(centre,1);
    for(const list of [bunches[0],bunches[1]]){
      band(list,L,m,R,n);
      band(list,m,l,n,b);
    }
    const extent=.113+r()*.068;
    g.pieces.push(bunch(hook,a,h,extent,tint));
    for(let k=0;k<3;k++) {
      const at=centre.clone().addScaledVector(w,k===0?0:(k===1?-1:1)*extent*.69);
      const scale=k===0?1:.61;
      const fall=k===0?0:h*r()*.24;
      let root=0;
      for(let j=0;j<=4;j++)for(let q=0;q<=6;q++){
        const t=j/4;
        const radius=(.16+.84*Math.sin(t*pi))*extent*scale*(.83+.32*r());
        const outer=axis(q*tau/6);
        const pos=at.clone().addScaledVector(up,h*(.5-t)*.86-fall)
          .addScaledVector(d,-.12*(1-t)).addScaledVector(outer,radius);
        outer.y=(.46-t)*1.47;
        const index=g.vertex(pos,outer.normalize(),tint,(.46+.55*r())*(.68+.36*t),q*2,t*10.,3,.083+t*.089,a,t);
        if(!j&&!q)root=index;
      }
      for(let j=0;j<4;j++)for(let q=0;q<6;q++){
        const a=root+j*7+q;
        band(bunches[0],a,a+1,a+7,a+8);
        if(!k&&j%2===0)band(bunches[1],a,a+1,a+14,a+15);
      }
    }
  }
  g.part(bunches,1,close);
}

export function buildGrove(trees:readonly Palm[],name:string,area?:Area) {
  const g=new Grove();
  for(const tree of trees) {
    const r=mulberry32(tree.seed);
    const top=bark(g,tree,r);
    crown(g,top,r,Math.min(4.45,2.37+tree.h*.222)*(.91+.16*r()));
    fruit(g,top,r);
  }
  if(area)growBank(g,area);
  return g.build(name);
}

export function finishGrove(A:Area,group:THREE.Object3D) {
  const trees=groups.get(A);
  if(!trees?.length)return;
  const grove=buildGrove(trees,A.name,A);
  group.add(grove);
  G.stage?.late.push(()=>grove.closeFronds.select(G.camera.position));
  groups.delete(A);
}
