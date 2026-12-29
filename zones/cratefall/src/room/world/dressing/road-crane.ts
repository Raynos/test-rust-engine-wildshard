import { Group, Vector3 } from 'three';
import { EGAN } from '../../data/egan.ts';
import type { HumanoidRig } from '../../entities/humanoid/types.ts';
import type { Game } from '../../../cuts/types.ts';
import { Geo } from '../../gfx/geo.ts';
import { worldMat } from '../../gfx/material.ts';
import { T } from '../../gfx/textures.ts';
import { BRAKE, CART_PARTS, craneStop, JAW, receivingMark, SALVAGE, sendLoad } from '../../../cuts/game.ts';
import type { CraneRun } from '../../../cuts/types.ts';
import { enclosed, screenBusy } from '../../../cuts/game.ts';
import { playing } from '../../systems/playclock.ts';
import { Rope } from '../west/kitB.ts';
import { movingTrolley, parkedTrolley } from './berth-crane.ts';

// Shorten the falls on the road crane. The cargo, rule, arrow and
// receiver move up together, leaving the lane open for mounted jumps
// and a clear view of a fight under the hook.
const ROAD_LIFT = 1.24;
type Point = [number, number, number];
const black = 0x263239, brass = 0xc38a42, ivory = 0xfff6de, red = 0xa93522;
function iron(g: Geo, at: Point, w: number, h: number, d: number, color: number, emit = 0) {
  g.box(w, h, d, { at, color, emit, layer: T.METAL, grad: .85, col: 'none' });
}

/** Bolted to the faces of the existing posts. The rule and the receiver
 * sit ahead of the passing load. Nothing new crosses the road at head height. */
export function roadBrake(g: Geo) {
  g.push().translate(0,ROAD_LIFT,0);
  iron(g, [0,3.42,-3.55], 9.98,.29,.22,black);
  iron(g, [0,3.57,-3.55], 10,.05,.24,brass);
  for (let k=-12;k<=12;k++) {
    const major = k%4===0;
    iron(g,[k*.32,3.458,-3.673],major?.052:.028,major?.18:.09,.03,ivory,.32);
  }
  g.pop();
  for (const side of [-1,1]) {
    const x = side*5.025;
    iron(g,[x,1.35,-4.064],.82,.95,.26,black);
    iron(g,[x,1.38,-4.20],.74,.72,.06,side>0?red:brass);
    iron(g,[x,1.86,-4.07],.92,.13,.46,brass);
    iron(g,[x,2.02,-4.04],.36,.18,.27,ivory,1.45);
    for (const dy of [1.06,1.68]) for (const dx of [-.3,.3]) iron(g,[x+dx,dy,-4.25],.052,.052,.05,brass);
  }
  g.torus(.26,.045,6,20,{at:[5.025,1.4,-4.34],color:brass,layer:T.METAL,col:'none'});
  iron(g,[5.025,1.4,-4.34],.52,.048,.045,brass);
  iron(g,[5.025,1.4,-4.34],.055,.52,.048,brass);
  iron(g,[5.025,1.4,-4.36],.12,.12,.19,black);
  for (const dx of [-.21,0,.21]) {
    g.beam([-5.025+dx-.13,1.22,-4.24],[-5.025+dx+.13,1.54,-4.24],.10,.032,{color:black,col:'none'});
  }
  // A lead sheave beside the lamp. The wrap bears on the wheel rather
  // than appearing to vanish into the glass at the top of the housing.
  iron(g,[-4.59,1.98,-4.17],.16,.45,.21,black);
  for (const [z,r,tint] of [[-4.28,.174,brass],[-4.32,.11,black],[-4.37,.052,brass]]) {
    g.cyl(r,r,.056,14,{at:[-4.55,2.04,z],rot:[Math.PI/2,0,0],color:tint,layer:T.METAL,col:'none'});
  }
  g.tube([[-4.48,2.17,-4.34],[-4.52,2.31,-4.29],[-4.85,3.33,-4.08]],.027,5,{color:0x795d38,col:'none'});
  iron(g,[-4.98,.924,-4.31],1.16,.09,.54,black);
}

function arrow(g: Geo) {
  iron(g,[0,5.04,-3.032],1.26,1.76,.17,black);
  for (const side of [-1,1]) {
    iron(g,[side*.585,5.04,-3.13],.036,1.68,.034,brass,.32);
    for (const y of [4.29,5.79]) iron(g,[side*.509,y,-3.13],.059,.059,.035,brass);
    g.beam([side*.424,5.00,-3.15],[0,4.52,-3.15],.163,.085,{color:ivory,emit:1.2,col:'none'});
  }
  iron(g,[0,5.13,-3.166],.19,1.08,.085,ivory,1.2);
}

function receiver() {
  const g = new Geo();
  iron(g,[0,3.38,-3.75],2*JAW+.4,.38,.18,black);
  iron(g,[0,3.51,-3.86],2*JAW,.095,.08,0xffb246,.94);
  for (const side of [-1,1]) {
    const x=side*(JAW+.09);
    iron(g,[x,3.77,-3.81],.26,.96,.255,black);
    iron(g,[x,3.82,-3.96],.18,.84,.08,0xffb246,1.18);
    iron(g,[x,4.213,-3.86],.278,.09,.26,0xffd38a,.9);
    iron(g,[x,3.396,-3.97],.22,.11,.055,brass);
  }
  const mesh = g.mesh(worldMat());
  const lamps = new Geo();
  for (const side of [-1,1]) {
    lamps.beam([side*.38,3.93,-3.96],[0,4.13,-3.96],.13,.08,{color:0x69ffcd,emit:1.4,col:'none'});
  }
  const lit = lamps.mesh(worldMat(),false);
  mesh.add(lit);
  return {mesh,lit};
}

function offcuts() {
  const g = new Geo();
  for (let i=0;i<4;i++) {
    g.box(1.07-i*.07,.104,.23,{at:[.07*i,.079+i*.091,0],rot:[0,0,i*.02],color:0xd09151,layer:T.TIMBER,col:'none'});
  }
  for (const dx of [-.23,.24]) iron(g,[dx,.208,0],.074,.395,.26,black);
  iron(g,[0,.214,-.144],.27,.252,.06,ivory,.51);
  iron(g,[0,.21,-.183],.142,.133,.025,red);
  return g.mesh(worldMat());
}

/** Egan returns the favour after Dead Freight. His right hand takes up
 * slack on a real line running to the sheave above the west brake. */
function brakeman(game: Game, root: Group) {
  const rig = game.human.makeHumanoid(EGAN) as HumanoidRig;
  rig.root.name = 'Egan at the brake';
  root.add(rig.root);
  const x=-3.98, z=-4.58, p=root.position;
  rig.root.position.set(x,game.terrain.h(x+p.x,z+p.z)-p.y,z);
  rig.root.rotation.y=-.59;
  const line = new Rope(root,0xb27c40,.027,.73);
  const handle = new Geo();
  handle.cyl(.049,.049,.42,10,{rot:[0,0,Math.PI/2],color:brass,col:'none'});
  rig.sockets.handR.add(handle.mesh(worldMat()));
  const wheel = new Vector3(-4.40,2.05,-4.34), hand = new Vector3();
  let time=0;
  return (dt:number,k:number,visible=true) => {
    rig.root.visible=visible;
    if (!visible) { line.hide(); return; }
    time+=dt;
    rig.update(dt,{
      time, locomotion:'ground', speed:0, moveX:0, moveZ:0, vy:0, landT:9, weapon:'none', drawn:false,
      action:'castLine', actionT:(.72+k*.46)/1.99, aimPitch:0, lean:0, rollT:0, lookYaw:.41, lookPitch:.31, climbPhase:0,
    });
    rig.sockets.handR.getWorldPosition(hand).sub(p);
    line.set(hand,wheel);
  };
}

export function startRoadCrane(game:Game,x:number,y:number,z:number,h:number,color:number) {
  const {state:s}=game, root=new Group(), idle=new Geo();
  // The trolley moves only while the paused crane panel owns the camera.
  // In play the suspended load is parked above the road. Keep the follow
  // lens underneath or beside it without blocking riders, shots or the winch.
  const bottom=parkedTrolley(idle,h,color,ROAD_LIFT);
  // Include the door hardware and the arrow projecting off the front.
  game.chunks.camOcc.addBox(x,y+bottom+1.3,z-.075,1.2,1.3,3.155);
  idle.push().translate(0,ROAD_LIFT,0); arrow(idle); idle.pop();
  const parked=idle.mesh(worldMat()), jaw=receiver(), scraps=offcuts();
  parked.name='Parked freight';
  root.name='Pallet Docks road crane';
  root.position.set(x,y,z);
  jaw.mesh.position.y=ROAD_LIFT;
  root.add(parked,jaw.mesh,scraps);
  game.scene.add(root);
  scraps.position.set(-5.02,.95,-4.39);
  let trolley: ReturnType<typeof movingTrolley> | undefined;
  let helper: ReturnType<typeof brakeman> | undefined;
  let working=false;
  const idlePose = () => {
    working=false;
    parked.visible=true;
    if (trolley) trolley.root.visible=false;
    jaw.mesh.position.x=receivingMark(s.flag('haul_sent'));
    jaw.lit.visible=false;
    scraps.visible=!!s.flag('haul_fault');
  };
  idlePose();

  const rig: RoadCrane = {
    origin: root.position, ruleRise: ROAD_LIFT,
    pose(run: CraneRun, dt: number) {
      if (!trolley) {
        trolley=movingTrolley(h,color,arrow,ROAD_LIFT);
        root.add(trolley.root);
      }
      working=true;
      parked.visible=false;
      trolley.root.visible=true;
      const pose=run.pose;
      trolley.move(pose.cart,pose.lift,pose.swing);
      jaw.mesh.position.x=pose.jaw;
      jaw.lit.visible=run.aligned;
      scraps.visible=run.phase==='split' && run.resting;
      helper?.(dt,pose.hold);
    },
    close:idlePose,
  };
  const world=game as Game & { field?: { runner: { busy(): string|null } } };
  const available = () => !game.activeCourse && !game.combat.inCombat && !enclosed(game) && playing(game)
    && !screenBusy(game) && !world.field?.runner.busy();
  for (const stop of [BRAKE,SALVAGE]) {
    const brake=stop===BRAKE;
    const enabled=()=>craneStop(s)===stop && available();
    game.interact.add({
      id:stop.id, pos:new Vector3(stop.x,y+.7,stop.z), radius:brake?3.1:2.9,
      priority:-.25, icon:brake?'gear':'hammer',
      label:brake?'Work the crane':'Salvage the offcuts', enabled,
      onUse() {
        if (!enabled()) return;
        if (brake) { game.panels.open('berth',rig); return; }
        const order=s.flag('haul_sent'), receipt=sendLoad(s,order,false);
        if (!receipt) return;
        idlePose();
        game.sfx('hit_wood');
        game.hud.toast('Patched for Dobbin','good',CART_PARTS[order%3]+' · +'+receipt.scrip+' scrip'+(receipt.xp?' · +'+receipt.xp+' XP':''),'hammer');
      },
    });
  }
  game.addSystem({update(dt){
    const p=game.player.pos, d=(p.x-x)**2+(p.z-z)**2;
    root.visible=!game.interior && d<153**2;
    if (!root.visible || working) return;
    if (d>38**2 || scraps.visible) { helper?.(0,0,false); return; }
    if (!helper && s.d.quests.b2_freight?.state==='done' && game.human?.makeHumanoid) {
      helper=brakeman(game,root);
    }
    helper?.(dt,0);
  }});
  game.plateFns.push(()=>{
    const stop=craneStop(s);
    if (!stop || Math.hypot(game.player.pos.x-stop.x,game.player.pos.z-stop.z)>17 || !available()) return;
    game.hud.plate('brake', {x:stop.x,y:y+2.58,z:stop.z}, {
      name:stop===BRAKE?'Dobbin’s order':'Salvage the offcuts', cls:'npc', scale:.91,
    });
  });
}
export type RoadCrane = {
  readonly ruleRise: number;
  origin: Vector3;
  pose(run: CraneRun, dt:number): void;
  close(): void;
};
