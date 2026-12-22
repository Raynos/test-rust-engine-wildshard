import type { Vector3 } from 'three';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import { turnAnswer } from './counter.ts';
import { caption } from '../kitewick/lettering.ts';
import { turbine } from '../rootvault/controls.ts';
import { band } from '../rootvault/mosaic.ts';
import type { Zone } from '../zone.ts';
import { black, brass, clear, edge, gilt, iron, ivory, patina, sky } from './palette.ts';

function seat(b:MeshBuilder):void {
  b.cyl(1.037,1.221,0.082,32,black,0,-0.039,0);
  b.ring(1.038,0.053,6,32,brass,0,0.048,0);
  b.ring(0.866,0.022,4,32,gilt,0,0.052,0);
  b.cyl(0.772,0.842,0.019,32,iron,0,0.042,0);
  band(b,0.722,0.064,0.063,32,patina);
  for(let i=0;i<28;i++) {
    b.push().rotateY(i*TAU/28);
    b.tri(V(-0.065,0.052,0.927),V(0.114,0.052,0.988),V(0.047,0.052,0.89),i%4===0 ? sky : brass);
    b.pop();
  }
  const near=detail(b,'near');
  for (const s of SIDES) {
    b.push().rotateY(s>0?0:PI).translate(0,0.048,1.251).rotateX(-PI/2);
    b.box(1.549,0.451,0.05,edge,0,0,-0.025);
    b.box(1.442,0.389,0.02,patina,0,0,0.003);
    caption(b.translate(0,0,0.021),'GALE',0.261,1.116,ivory);
    b.pop();
  }
  near();
}

/** A low vane embedded in the stone. The rotor and both text plates
 * sit below the rider's ankles, leaving the original route walkable. */
export function crownVane(z:Zone,k:Kit,center:Vector3):void {
  const x = center.x-13, y = center.y+0.172, p = center.z+9;
  k.at(x,y,p,0);
  seat(k.b);
  turnAnswer(z);
  const wheel = z.piece(({b})=>{
    b.rotateX(-PI/2).scale(1.533,1.533,0.201);
    turbine(b,5);
  },false);
  wheel.position.set(x,y+0.094,p);
  wheel.name='Crown • vane';
  const cue = z.piece(({b})=>{
    b.ring(1.009,0.037,5,28,clear);
    for (let i=0;i<5;i++) {
      b.push().rotateY(i*TAU/5);
      b.tri(V(-0.113,0,0.983),V(0,0.013,1.203),V(0.113,0,0.983),clear);
      b.pop();
    }
  },false);
  cue.position.set(x,y+0.083,p);
  cue.visible=false;
  cue.name='Crown • gust';
  let speed=0;
  z.ticks.push((dt,{combat,rpg,player})=>{
    if (player.pos.distanceToSquared(center)>151**2) return;
    const ready=combat.canUseArenaAction('crown_gale_vane',wheel.position);
    const harrow=combat.enemies.find((e: any)=>e.kind==='vane' && e.alive);
    const turned=harrow ? !!harrow.fx.galeTurned : rpg.crownCheckpoint.galeTurned;
    const goal=turned ? -5.219 : ready ? 8.391 : 0.324;
    speed+=(goal-speed)*Math.min(1,dt*7.311);
    wheel.rotation.y=(wheel.rotation.y+dt*speed)%TAU;
    cue.visible=ready||turned;
    cue.scale.setScalar(1+(ready ? 0.141+0.139*Math.sin(z.time*13) : 0));
  });
}
