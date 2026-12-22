import * as THREE from 'three';
import { G_WORLD, RAPIER } from '../core/physics.ts';
import type { Game } from '../../cuts/types.ts';
import { Geo } from '../gfx/geo.ts';
import { worldMat } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import { WAGON_HALL } from './layout.ts';
import { castingLoad, craneCarriage, landingPoint, WAGON_CRANE, windingDrum } from './wagon-crane.ts';

type Berth = 'aloft' | 'wagon' | 'bed';
interface Pose { angle: number; height: number; seconds: number }

/** The signalman can land the incoming tyres, swing them to the setting bed,
 * and send them back to the high line. Both ends lie inside the open well. */
export function startWagonHoist(game: Game) {
  const c=WAGON_CRANE, pad=WAGON_HALL, cx=(pad.x0+pad.x1)/2, cz=(pad.z0+pad.z1)/2;
  const rig=new THREE.Group(), swing=new THREE.Group(), material=worldMat();
  rig.name='North Road wheel crane';
  rig.position.set(cx+c.x,pad.y,cz+c.z);
  rig.add(swing); game.scene.add(rig);
  function part(name: string, draw: (g: Geo)=>void) {
    const g=new Geo(); draw(g);
    const mesh=g.mesh(material); mesh.name=name; swing.add(mesh); return mesh;
  }
  const upper=new Geo(); craneCarriage(upper);
  const carriage=upper.mesh(material); carriage.name='Slewing jib';
  carriage.position.y=c.turn; swing.add(carriage);
  const bearing=game.physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(rig.position.x,pad.y+c.turn,rig.position.z));
  // The deck, stays, kentledge and both jib chords use their actual rectangular
  // sections. Their local poses follow the same slewing pin as the artwork.
  for(const {size,pos,quat} of upper.colliders){
    const piece=RAPIER.ColliderDesc.cuboid(size.x,size.y,size.z)
      .setTranslation(pos.x,pos.y,pos.z).setRotation(quat).setCollisionGroups(G_WORLD);
    game.physics.world.createCollider(piece,bearing);
  }
  const drum=part('Winding drum',windingDrum);
  drum.position.set(-1.73,c.turn+1.70,0);
  const load=part('Wheel tyres and lifting skid',castingLoad);
  const block=2.82, span=c.sheave-c.parked-block;
  const falls=part('Four hoist falls',g=>{
    for(const z of [-.27,.27])for(const sign of [-1,1])
      g.beam([sign*.50,0,z],[sign*.175,-span,z],.068,.068,
        {color:0x6c6759,layer:T.CANVAS,uvScale:.72,col:false});
  });
  falls.position.set(c.reach,c.sheave,0);

  const [wx,wz]=landingPoint(c.wagonAngle);
  const pallet=game.physics.addKinematicBox(cx+wx,pad.y+c.parked+.175,cz+wz,1.215,.175,1.04);
  // Leave the bore of the three tyres open. Probes through their middle land
  // on the timber pallet, whilst the annulus bears the player's weight.
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    const segment=RAPIER.ColliderDesc.cuboid(.177,.372,.10)
      .setTranslation(.849*Math.sin(a),.547,.849*Math.cos(a))
      .setRotation({x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)}).setCollisionGroups(G_WORLD);
    game.physics.world.createCollider(segment,pallet.body);
  }
  let height=c.parked,angle=c.wagonAngle,port:Berth='aloft',destination:Berth='aloft';
  const poses:Pose[]=[];
  let fromHeight=height,fromAngle=angle,elapsed=0;
  function applyPose() {
    swing.rotation.y=angle;
    load.position.set(c.reach,height,0);
    falls.scale.y=(c.sheave-height-block)/span;
    drum.rotation.z=(height-c.parked)*2/.365;
    const [x,z]=landingPoint(angle);
    pallet.body.setNextKinematicTranslation({x:cx+x,y:pad.y+height+.175,z:cz+z});
    pallet.body.setNextKinematicRotation(swing.quaternion);
    bearing.setNextKinematicRotation(swing.quaternion);
  }
  applyPose();
  pallet.body.setRotation(swing.quaternion,true);
  bearing.setRotation(swing.quaternion,true);
  function send() {
    if(poses.length)return;
    fromHeight=height; fromAngle=angle; elapsed=0;
    if(port==='aloft'){
      destination='wagon';
      poses.push({angle:c.wagonAngle,height:c.wagonTop,seconds:11.25});
    }else if(port==='wagon'){
      destination='bed';
      poses.push({angle,height:5.8,seconds:3.2},{angle:c.bedAngle,height:5.8,seconds:4.4},
        {angle:c.bedAngle,height:c.bedTop,seconds:3.7});
    }else{
      destination='aloft';
      poses.push({angle,height:5.8,seconds:3.7},{angle:c.wagonAngle,height:5.8,seconds:4.4},
        {angle:c.wagonAngle,height:c.parked,seconds:9.8});
    }
  }
  game.interact.add({
    id:'wagon_works_hoist',pos:new THREE.Vector3(cx+c.panelX,pad.y+1,cz+c.panelZ),radius:2.15,icon:'interact',
    enabled:()=>!game.interior&&!poses.length,
    label:()=>port==='aloft'?'Land tyres on wagon':port==='wagon'?'Transfer tyres to setting bed':'Hoist tyres to the high line',
    onUse:send,
  });
  game.addSystem({update(dt){
    rig.visible=!game.interior;
    if(!poses.length||!rig.visible)return;
    const next=poses[0],p=game.player.pos;
    // Stop the descent when a player enters the receiving footprint. Let them
    // clear it on foot and continue the same lift from the same elevation.
    if(next.height<height && p.y+2.0>pad.y+height-.65 && p.y<pad.y+height+.3){
      const [x,z]=landingPoint(angle);
      if(Math.hypot(p.x-cx-x,p.z-cz-z)<2.02)return;
    }
    elapsed=Math.min(next.seconds,elapsed+dt);
    const t=elapsed/next.seconds, blend=t*t*(3-2*t);
    angle=fromAngle+(next.angle-fromAngle)*blend;
    height=fromHeight+(next.height-fromHeight)*blend;
    applyPose();
    if(elapsed===next.seconds){
      poses.shift(); fromHeight=height; fromAngle=angle; elapsed=0;
      if(!poses.length)port=destination;
    }
  }});
}
