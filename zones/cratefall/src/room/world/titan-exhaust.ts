import * as THREE from 'three';
import { Geo } from '../gfx/geo.ts';
import { worldMatDouble } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import { ARENA, HALL_GLAZING } from './layout.ts';
import { Raw } from './props.ts';

const axisHeight=26.6, radius=4.22, segments=40;
const iron={color:0x70695d,layer:T.METAL}, black={color:0x46433b,layer:T.METAL};
const bolt={color:0xa89a7c,layer:T.METAL};

export function exhaustOpening(): Array<[number,number]> {
  return Array.from({length:segments},(_,i)=>{
    const a=i*2*Math.PI/segments;
    return [radius*Math.cos(a),axisHeight+radius*Math.sin(a)];
  });
}

/** A bellmouth with a rolled flange and fixed safety grille, in front of a recessed plenum. */
export function exhaustCase(g:Geo) {
  g.at(0,axisHeight,0,0,()=>{
    // Lathe profiles run along Y. The quarter turn puts the shaft down the wall's Z axis.
    g.lathe([[4.04,2.1],[4.04,.35],[4.09,-.16],[4.23,-.45],[4.50,-.55],[4.67,-.50],[4.70,-.32],[4.46,-.18],[4.28,.06]],segments,
      {rot:[Math.PI/2,0,0],...iron});
    g.cyl(radius,radius,.16,segments,{at:[0,0,3.0],rot:[Math.PI/2,0,0],...black});
    for(let i=-3;i<=3;i++){
      const y=i*.95,w=2*Math.sqrt(radius*radius-y*y)-.14;
      g.box(w,.14,.74,{at:[0,y,2.70],rot:[-.38,0,0],color:0x655e4d,layer:T.METAL});
    }
    for(const r of [1.32,2.44,3.56,4.09])g.torus(r,.045,5,40,{at:[0,0,-.73],...iron});
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4, cs=Math.cos(a),sn=Math.sin(a);
      g.beam([cs*.98,sn*.98,-.82],[cs*4.48,sn*4.48,-.60],.069,.088,iron);
      g.cyl(.112,.115,.085,6,{at:[cs*4.47,sn*4.47,-.58],rot:[Math.PI/2,0,0],...bolt});
    }
    g.cyl(.93,.81,.24,24,{at:[0,0,-.83],rot:[Math.PI/2,0,0],...black});
    g.cyl(.46,.46,.14,16,{at:[0,0,-.98],rot:[Math.PI/2,0,0],...iron});
    for(const side of [-1,1]){
      g.box(.56,.31,.76,{at:[side*3.1,-3.54,-.14],...black});
      g.beam([side*3.2,-3.39,-.22],[side*3.75,-4.46,0],.23,.24,iron);
    }
  });
}

function impeller(){
  const g=new Geo();
  g.cyl(1.12,1.26,.90,32,{rot:[Math.PI/2,0,0],...iron});
  const raw=new Raw(g);
  // Each cambered sheet twists from a narrow, pitched root into a broad swept tip.
  for(let k=0;k<7;k++){
    const root=k*2*Math.PI/7;
    const rows: number[][]=[];
    raw.mat(k%2?0x968b6f:0x8d836e,T.METAL);
    for(let j=0;j<=5;j++){
      const t=j/5, r=.96+3.00*t, ids:number[]=[];
      const chord=.58+.91*Math.sin(t*Math.PI*.76), pitch=.56-.29*t;
      for(let i=0;i<=5;i++){
        const v=i/5, a=root+.23*t*t+(v-.50)*chord/r;
        const z=(v-.50)*pitch+.16*Math.sin(v*Math.PI)-.12*t+.25;
        ids.push(raw.v(r*Math.cos(a),r*Math.sin(a),z,
          -Math.sin(a)*pitch/chord,Math.cos(a)*pitch/chord,-1,t*1.2,v*.6,.88+.12*v));
      }
      rows.push(ids);
      if(j)for(let i=0;i<5;i++)raw.quad(rows[j-1][i],rows[j-1][i+1],ids[i+1],ids[i]);
    }
    for(const side of [-1,1]){
      const a=root+side*.19;
      g.cyl(.075,.08,.12,6,{at:[1.05*Math.cos(a),1.05*Math.sin(a),-.43],rot:[Math.PI/2,0,0],...bolt});
    }
  }
  return g.build();
}

/** The hall's eight induced-draft fans share a single draw. Venting picks up their speed. */
export class HallExhaust {
  readonly mesh:THREE.InstancedMesh;
  private sockets:THREE.Matrix4[]=[];
  private spin=new THREE.Matrix4();
  private pose=new THREE.Matrix4();
  private speed=.46;
  private angle=0;
  constructor(){
    const {bays,wall}=HALL_GLAZING;
    for(let bay=2;bay<bays;bay+=4){
      const yaw=bay*2*Math.PI/bays;
      this.sockets.push(new THREE.Matrix4().makeRotationY(yaw).setPosition(
        ARENA.x+Math.sin(yaw)*wall,ARENA.y+axisHeight,ARENA.z+Math.cos(yaw)*wall));
    }
    this.mesh=new THREE.InstancedMesh(impeller(),worldMatDouble(),this.sockets.length);
    this.mesh.name='Furnace exhaust impellers';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.update(0,false);
  }
  update(dt:number, venting:boolean){
    this.speed+=((venting?1.85:.46)-this.speed)*(1-Math.exp(-dt*.8));
    this.angle=(this.angle+dt*this.speed)%(2*Math.PI);
    for(let i=0;i<this.sockets.length;i++){
      this.spin.makeRotationZ(this.angle+i*.61);
      this.mesh.setMatrixAt(i,this.pose.multiplyMatrices(this.sockets[i],this.spin));
    }
    this.mesh.instanceMatrix.needsUpdate=true;
  }
}
