import * as THREE from 'three';
import type { Game } from '../../cuts/types.ts';
import type { FX } from '../gfx/fx.ts';
import { Geo } from '../gfx/geo.ts';
import { worldMat } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import type { Relief } from '../../cuts/types.ts';
import type { HumanPose, HumanoidRig } from '../entities/humanoid/types.ts';
import { smooth } from '../core/util.ts';
import { CONTACT, carriageTravel, hallSignals, jackTravel } from './hall-signals.ts';
import { ARENA, HALL_GLAZING } from './layout.ts';

const { x: X, y: Y, z: Z } = ARENA;
const iron = 0x383d3e, timber = 0x825636, copper = 0xb66d39, brass = 0xd69c48;
const rod = 0xa5b4af, head = 16.6, depth = -4.8, foot = 8.3;
export const BELL = new THREE.Vector3(X + 12.4, Y + 1, Z + 33);
export const VENT = new THREE.Vector3(X + 3.9, Y + 0.7, Z + 6.5);

/** From the galleries' crown down to the existing rails and the two new floor jacks. */
export function galleryBraces(g: Geo) {
  const top = HALL_GLAZING.roof;
  for (const z of [depth - 1.1, depth + 1.1]) {
    for (const y of [head + .37, head + 3.2, top - 3.5]) {
      g.box(23,.74,.76,{at:[0,y,z],color:iron,layer:T.METAL});
      g.box(23,.15,1,{at:[0,y-.36,z],color:copper,layer:T.METAL});
    }
    for (let x=-10; x<10; x+=2.5) {
      g.beam([x,head+.3,z],[x+1.25,head+3.2,z],.29,.38,{color:brass,layer:T.METAL});
      g.beam([x+1.25,head+3.2,z],[x+2.5,head+.3,z],.29,.38,{color:brass,layer:T.METAL});
    }
    for (const s of [-1,1]) {
      const x = s * 6;
      g.box(1.25,top-head-3,1,{at:[x,(top+head+3)/2,z],color:timber,layer:T.TIMBER});
      g.beam([x,head+7,z],[s*10,head+3,z],.69,.68,{color:timber,layer:T.TIMBER});
      for(let y=head+4;y<top;y+=4.3) g.box(1.45,.41,1.14,{at:[x,y,z],color:iron,layer:T.METAL});
    }
  }
  for (const s of [-1,1]) {
    g.at(s*foot,0,depth,0,()=>{
      g.box(3.8,.44,3.7,{at:[0,.22,0],color:iron,layer:T.METAL});
      g.box(2.5,8,2.5,{at:[0,4,0],color:timber,layer:T.TIMBER,col:true});
      for (const x of [-1,1]) for (const z of [-1,1]) {
        g.box(.34,10,.34,{at:[x*1.12,5,z*1.12],color:iron,layer:T.METAL});
        g.cyl(.18,.18,.42,8,{at:[x*1.58,.55,z*1.51],color:rod,layer:T.METAL});
      }
      for (let j=0;j<6;j++) g.box(2.74,.34,2.72,{at:[0,.82+j*1.55,0],color:j%2?copper:iron,layer:T.METAL});
      g.cyl(1.21,1.21,3.2,16,{at:[0,9.3,0],color:copper,layer:T.METAL});
      g.cyl(1.45,1.45,.48,16,{at:[0,10.98,0],color:iron,layer:T.METAL});
      // A pressure gauge behind a pair of brass lips. Its recessed ceramic
      // markers remain visible from the bell at the far end of the hall.
      g.box(1.18,10.08,.221,{at:[0,5.86,1.39],color:iron,layer:T.METAL});
      for (const side of [-1,1]) {
        g.box(.11,10.27,.216,{at:[side*.538,5.86,1.46],color:brass,layer:T.METAL});
        for (let j=0;j<5;j++) g.cyl(.107,.107,.13,6,{at:[side*.538,1.08+j*2.38,1.592],rot:[Math.PI/2,0,0],color:rod,layer:T.METAL});
      }
      g.box(4,1.12,3.4,{at:[0,head+.56,0],color:iron,layer:T.METAL});
      g.box(3.6,.24,3.5,{at:[0,head+1.15,0],color:brass,layer:T.METAL});
    });
    // Hand harness from the old load carriage down to the Titan's shoulders.
    const x = s * 4.4;
    g.beam([x,head,depth],[x,14.43,depth+1.87],1.12,.93,{color:iron,layer:T.METAL});
    for (let i=0;i<3;i++) {
      const t=.255 + .07*i;
      g.box(1.36,.18,1.09,{at:[x,head-5.1*t,depth+4.4*t],rot:[-.712,0,0],color:brass,layer:T.METAL});
    }
    g.beam([x,head,depth-.7],[x,13.9,depth+1],1.1,1.1,{color:copper,layer:T.STRIPE});
  }
  // A cast bell, with a rope and clapper. It is visible from the fight.
  g.at(BELL.x-X,0,BELL.z-Z,0,()=>{
    for (const s of [-1,1]) {
      g.box(.26,3.85,.26,{at:[s*.96,1.925,0],color:timber,layer:T.TIMBER});
      g.box(.48,.62,.49,{at:[s*.96,.31,0],color:iron,layer:T.METAL});
    }
    g.box(2.55,.25,.5,{at:[0,3.72,0],color:timber,layer:T.TIMBER});
    g.cyl(.16,.39,.48,12,{at:[0,3.38,0],color:iron,layer:T.METAL});
    g.cyl(.38,.56,.68,18,{at:[0,2.91,0],color:brass,layer:T.METAL});
    g.cyl(.56,.76,.24,18,{at:[0,2.46,0],color:brass,layer:T.METAL});
    g.cyl(.75,.78,.09,18,{at:[0,2.31,0],color:copper,layer:T.METAL});
  });
  g.at(VENT.x-X,0,VENT.z-Z,0,()=>{
    g.cyl(.53,.75,.43,12,{at:[0,.215,0],color:iron,layer:T.METAL});
    g.cyl(.14,.14,.65,12,{at:[0,.65,0],color:copper,layer:T.METAL});
  });
}

/** These parts rise to the roof beam. Each gauge changes with the load it actually holds. */
export class HallSupport {
  private jacks: THREE.Mesh[] = [];
  private ages = [0,0];
  private carriages: THREE.Mesh[] = [];
  private guides = hallSignals(foot, depth, VENT.x-X, VENT.z-Z);
  private clapper: THREE.Mesh;
  private handwheel: THREE.Mesh;
  private turned = 0;
  private signal: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>[] = [];
  private crew: Array<{ rig: HumanoidRig; pose: HumanPose; side: number }> = [];
  private parent: THREE.Group;
  constructor(parent: THREE.Group) { this.parent = parent;
    const wheel = new Geo(), bell = new Geo(), jack = new Geo();
    bell.cyl(.095,.18,.38,10,{at:[0,-.19,0],color:iron,layer:T.METAL});
    bell.cyl(.04,.045,1,6,{at:[0,-.86,0],color:timber,layer:T.TIMBER});
    bell.torus(.14,.054,5,12,{at:[0,-1.40,0],color:brass,layer:T.METAL});
    this.clapper = bell.mesh(worldMat());
    this.clapper.position.set(BELL.x,Y+2.35,BELL.z);
    for (let i=0;i<12;i++) {
      const a=i*Math.PI/6, b=(i+1)*Math.PI/6;
      wheel.beam([.71*Math.sin(a),0,.71*Math.cos(a)],[.71*Math.sin(b),0,.71*Math.cos(b)],.108,.108,{color:brass,layer:T.METAL});
      if (i%3===0) wheel.beam([0,0,0],[.72*Math.sin(a),0,.72*Math.cos(a)],.09,.09,{color:brass,layer:T.METAL});
    }
    wheel.cyl(.085,.096,.31,7,{at:[.71,.12,0],color:0xaf352a,layer:T.METAL});
    this.handwheel = wheel.mesh(worldMat());
    this.handwheel.position.set(VENT.x,Y+1,VENT.z);
    this.parent.add(this.clapper,this.handwheel,this.guides.mesh);
    jack.cyl(.88,.88,7.8,16,{at:[0,-4.47,0],color:rod,layer:T.METAL});
    jack.cyl(1.16,1.16,.38,16,{at:[0,-.74,0],color:brass,layer:T.METAL});
    jack.box(3.32,.58,3.18,{at:[0,-.29,0],color:iron,layer:T.METAL,bevel:.09});
    for (const sign of [-1,1]) {
      // Each shoulder has its own sliding piston, nested in the dark sleeve.
      const load = new Geo();
      load.beam([0,-.98,.85],[0,-5.1,4.4],.74,.64,{color:rod,layer:T.METAL});
      for (let j=0;j<=4;j++) {
        const t=.81+j*.046;
        load.box(1.14,.209,.98,{at:[0,-5.1*t,4.4*t],rot:[-.712,0,0],color:j===4 ? iron : copper,layer:T.METAL});
      }
      const carriage = load.mesh(worldMat());
      carriage.name = 'Relief • shoulder ' + sign;
      this.parent.add(carriage); this.carriages.push(carriage);
      const mesh = jack.mesh(worldMat());
      mesh.position.set(X+sign*foot,Y+head-3,Z+depth);
      this.parent.add(mesh); this.jacks.push(mesh);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.21,1.21,.26,16),new THREE.MeshBasicMaterial());
      this.parent.add(band); this.signal.push(band);
    }
    this.resetHardware();
  }
  private resetHardware() {
    this.turned = this.handwheel.rotation.y = this.clapper.rotation.z = 0;
    this.guides.update(0,0,0);
    for (let i=0;i<2;i++) {
      this.ages[i] = 0;
      const jack = this.jacks[i], band = this.signal[i];
      jack.position.y = Y+head-3;
      band.position.copy(jack.position); band.position.y -= .71;
      band.material.color.setHex(0xff8a28);
      this.carriages[i].position.set(X+(i ? 4.4 : -4.4),Y+head,Z+depth);
    }
  }
  reset(g: Game) {
    this.resetHardware();
    if (!this.crew.length && g.human?.makeHumanoid) for (const side of [-1,1]) {
      const rig: HumanoidRig = g.human.makeHumanoid(g.human.TOWN_LOOKS[side === 1 ? 'quest2' : 'quest3']);
      const pose: HumanPose = { time: 0, locomotion: 'ground', speed: 0, moveX: 0, moveZ: 0, vy: 0, landT: 9, weapon: 'none', drawn: false, action: null, actionT: 0, aimPitch: 0, lean: 0, rollT: 0, lookYaw: 0, lookPitch: 0, climbPhase: 0 };
      this.crew.push({rig,pose,side});
      this.parent.add(rig.root);
    }
  }
  shoe(side: 'left' | 'right') { return this.jacks[side === 'left' ? 0 : 1].position; }
  update(dt: number, t: number, relief: Relief, fx?: FX) {
    let engaged = 0;
    for (let i=0;i<2;i++) {
      const jack = this.jacks[i], band = this.signal[i];
      const set = i === 0 ? relief.left : relief.right, old = this.ages[i];
      const age = this.ages[i] = set ? Math.min(1, old + dt) : 0;
      jack.position.y = Y + head - 3 + jackTravel(age);
      const seated = age >= CONTACT;
      if (seated) {
        engaged |= 1 << i;
        if (old < CONTACT) fx?.play('jack.seat', jack.position);
      }
      // The receiver compresses against the girder before the old piston
      // can withdraw. Both positions remain at rest for the release film.
      const compression = smooth(CONTACT,CONTACT+.16,age);
      band.position.copy(jack.position); band.position.y -= .71 - .14*compression;
      band.material.color.setHex(seated ? 0x70f1bd : 0xff8a28).multiplyScalar(seated ? 1.8 : 1.2 + .5*Math.sin(t*4)*(fx?.strobe ?? 1));
      const back = carriageTravel(age), carriage = this.carriages[i];
      carriage.position.y = Y+head+back*.757;
      carriage.position.z = Z+depth-back*.653;
    }
    const u = relief.crewProgress;
    this.guides.update(engaged,u,fx?.strobe ?? 1);
    this.clapper.rotation.z = u === 1 ? 0 : .64*Math.sin(u*53)*Math.exp(-u*5);
    this.turned = relief.vented ? Math.min(1,this.turned+dt*2.3) : 0;
    this.handwheel.rotation.y = smooth(0,1,this.turned)*Math.PI*1.27;
    for (const {rig,pose,side} of this.crew) {
      rig.root.position.set(X + side*(10.55-7*u),Y,Z-1.7+u*56);
      rig.root.rotation.y = u > 0 ? -side*.125 : -side*2.6;
      pose.time += dt; pose.moveZ = u > 0 ? 1 : 0; pose.speed = u > 0 ? 9 : 0;
      pose.lookPitch = u > 0 ? 0 : -.35;
      rig.root.visible = u < 1;
      if (rig.root.visible) rig.update(dt,pose);
    }
  }
  clear() {
    for (const {rig} of this.crew) { this.parent.remove(rig.root); rig.dispose(); }
    this.crew.length = 0;
  }
}
