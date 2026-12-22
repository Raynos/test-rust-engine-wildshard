import { Mesh } from 'three';
import type { Vector3 } from 'three';
import { bus } from '../../../cuts/events.ts';
import { COL } from '../../../cuts/fx.ts';
import type { Enemy } from '../../../cuts/types.ts';
import { propMaterialDouble } from '../../render/materials.ts';
import { smoothstep } from '../../util/noise.ts';
import { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Zone } from '../zone.ts';
import { V, TAU, SIDES } from '../kitewick/craft.ts';
import { black, clear, gilt, sky, sun } from './palette.ts';

function pinwheel(){
  const b=new MeshBuilder();
  for(let j=0;j<8;j++){
    b.push().rotateY(j*TAU/8);
    // A dark inset keeps the tabs visible on both slate and sunlit brass.
    b.quad(V(-.57,0,1.54),V(-.39,0,1.11),V(.38,0,1.11),V(.57,0,1.54),black);
    for(let i=0;i<6;i++){
      const a=(i-3)*.115,c=a+.115;
      const p=(r:number,t:number)=>V(r*Math.sin(t),.018,r*Math.cos(t));
      b.quad(p(1.478,a),p(1.478,c),p(1.363,c),p(1.363,a),i===0?sun:clear);
      b.quad(p(1.534,a),p(1.534,c),p(1.51,c),p(1.51,a),gilt);
    }
    for(const s of SIDES) {
      b.quad(V(0,.031,.964),V(.388*s,.031,1.322),V(.172*s,.031,1.29),V(0,.031,1.177),sky);
    }
    b.tri(V(-.113,.035,1.153),V(.113,.035,1.153),V(0,.035,.897),sun);
    b.pop();
  }
  return b.build();
}

function spiral(){
  const b=new MeshBuilder();
  for(let j=0;j<4;j++){
    b.push().rotateY(TAU*j/4);
    const point=(t:number,v:number)=>{
      const a=t*2.94;
      const w=Math.sin(Math.PI*t);
      const r=1.33+.613*t+.219*w+.043*v*w;
      return V(r*Math.sin(a),1.86*t+.24*w*v+.09*(j%2),r*Math.cos(a));
    };
    for(let i=0;i<22;i++){
      const a=i/22,c=(i+1)/22;
      b.quad(point(a,0),point(a,.41),point(c,.41),point(c,0),j%2?sky:clear);
      b.quad(point(a,.78),point(a,.91),point(c,.91),point(c,.78),sun);
    }
    b.pop();
  }
  return b.build();
}

/** The rotor comes apart in the gust. One inlaid tooth goes dark per
 * second of Harrow's real vulnerability, including during hit-stop. */
export function turnAnswer(z:Zone){
  const gust=new Mesh(spiral(),propMaterialDouble());
  const dial=new Mesh(pinwheel(),propMaterialDouble());
  gust.name='Crown • loose wind';
  dial.name='Crown • opening';
  gust.visible=dial.visible=false;
  const indices=dial.geometry.index!.count/8;
  z.h.scene.add(gust,dial);
  let target:Enemy|undefined;
  const p=V(0,0,0),v=V(0,0,0);
  const away=(at:Vector3)=>p.copy(at).addScaledVector(v,.16);
  z.onDispose(bus.on('crownGaleCounter',({enemy,phase,vane,landing,from})=>{
    if(!z.ctx || !z.ctx.combat.enemies.includes(enemy))return;
    target=enemy;
    const {fx}=z.ctx;
    if(phase==='release'){
      v.set(0,1,0);
      fx.ring(away(vane),.1,3.41,.37,COL.cyan,.326);
      v.subVectors(from,vane).normalize();
      fx.gust(away(vane),v,Math.min(16,from.distanceTo(vane)+1));
      fx.flutter(from,26,COL.cyanSoft,4,.6);
    }else{
      v.set(0,1,0);
      fx.ring(away(landing),.42,3.08,.39,COL.warm,.22);
      fx.burst(p,19,COL.gold,5,.086,.48,-3);
      fx.dust(p,11,.84);
    }
  }));
  z.onDispose(bus.on('enemyRemoved',({enemy})=>{if(target===enemy)target=undefined;}));
  z.ticks.push(()=>{
    const e=target;
    const live=e?.alive && e.attackId==='crown_gale_vane';
    gust.visible=!!live && e.state==='airborne';
    dial.visible=!!live && e.state==='stagger';
    if(!e)return;
    const t=e.stateTime/Math.max(.004,e.stateDur);
    if(gust.visible){
      gust.position.copy(e.pos);
      gust.position.y+=.16-.746*t;
      gust.rotation.y=-10.3*t;
      const k=.411+.68*Math.sin(t*Math.PI);
      gust.scale.set(k,1.38-.76*t,k);
    }else if(dial.visible){
      dial.position.copy(e.pos);
      dial.position.y+=.098;
      dial.rotation.y=e.yaw-.492*(1-smoothstep(0,.066,t));
      const k=1+.316*(1-smoothstep(0,.058,t));
      dial.scale.setScalar(k);
      dial.geometry.setDrawRange(0,Math.ceil((1-t)*8)*indices);
    }else target=undefined;
  });
}
