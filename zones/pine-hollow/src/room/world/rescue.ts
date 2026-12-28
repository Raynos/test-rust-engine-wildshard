// The man in the blind and the tanner at camp share one body. The quest owns
// the outcome. No scene time, pose or navigation state belongs in a save.
import * as THREE from 'three';
import type { Avatar, AvatarPose, GroundProbe } from '../../cuts/types.ts';
import type { QuestLog } from '../../cuts/types.ts';
import type { P2, WalkGrid } from '../../cuts/types.ts';
import { QUESTS } from '../game/data/quests.ts';
import { speech } from '../../cuts/audio.ts';
import { smoothstep } from '../core/noise.ts';
import { groundHeight } from './layout.ts';

export const HUNTERS_BLIND = {x:124, z:152, yaw:-.67};
const {x:bx,z:bz,yaw}=HUNTERS_BLIND, sn=Math.sin(yaw), cs=Math.cos(yaw);
// Site, shoe probes and root motion share the grade at the bottom landing.
export function blindLanding():number {
  return groundHeight(bx+sn*4.4,bz+cs*4.4)-groundHeight(bx,bz);
}
const id='mq2_tanner', steps=QUESTS[id].steps;
const stair=(x:number,z:number)=>(x-bx)*sn+(z-bz)*cs;
const rail=(x:number)=>({p:new THREE.Vector3(),q:new THREE.Quaternion(),pole:new THREE.Vector3(x,-.8,0),k:0,curl:.77});
const pulse=(a:number,b:number,c:number,d:number,t:number)=>smoothstep(a,b,t)*(1-smoothstep(c,d,t));

export class Rescue {
  private previous='';
  private time=0;
  private paused=false;
  private leg=0;
  private search=0;
  private route?:P2[];
  private nav: WalkGrid|null=null;
  private landing=0;
  private speed=0;
  private turn=yaw;
  private readonly hand=[rail(1),rail(-1)];
  private readonly wrist=new THREE.Euler();
  readonly pos=new THREE.Vector3();
  active=false;

  // The shoes plant on treads. The pelvis follows a continuous slope.
  readonly ground: GroundProbe=(x,z,y,n)=>{
    n?.set(0,1,0);
    if(!this.active)return y;
    const s=stair(x,z), floor=groundHeight(bx,bz);
    if(s<1.5)return floor+3.45;
    if(s>=4.4)return groundHeight(x,z);
    const rise=3.4-this.landing,count=Math.round(rise/.2);
    return floor+this.landing+rise*Math.ceil((4.4-s)*count/2.9)/count;
  };

  update(dt:number,q:Pick<QuestLog,'stepIndex'>,player:{x:number;z:number},nav: WalkGrid|null=null):void{
    this.nav=nav;
    this.paused=dt<=0;
    const phase=steps[q.stepIndex(id)]?.id ?? '';
    if(phase!==this.previous){
      const onSite=Math.hypot(player.x-bx,player.z-bz)<35;
      // A distant kill or Continue on the return objective always leaves
      // a reachable speaker at camp. The hunt and lure share this transition.
      this.active=['camp','boars','trail','stag'].includes(phase)
        || phase==='willem' && this.previous==='stag' && onSite;
      this.time=this.leg=this.search=this.speed=0;
      this.route=undefined;
      this.turn=yaw;
      this.previous=phase;
      if(this.active)this.landing=blindLanding();
      if(phase==='trail'||phase==='stag') {
        nav?.want(113,163,12); nav?.want(95,179,13); nav?.want(80,194,10);
      }
    }
    if(!this.active)return;
    if(phase==='willem') this.time+=dt;
    const t=this.time;
    if(t<11.4) {
      const s=1.26+3.46*smoothstep(5.4,11.4,t);
      this.pos.set(bx+sn*s,0,bz+cs*s);
      this.pos.y=s<1.5 || s>=4.4 ? this.ground(this.pos.x,this.pos.z,0) :
        groundHeight(bx,bz)+this.landing+(3.4-this.landing)*(4.4-s)/2.9;
      this.speed=t<5.4?0:.865*(1-((t-8.4)/3)**2);
    }
    if(phase==='willem') {
      const away=Math.hypot(this.pos.x-player.x,this.pos.z-player.z);
      if(away>26 || Math.hypot(player.x-74,player.z-198)<12) this.active=false;
    }
  }

  // Use the town's existing collision-aware walk grid. Allow the player to
  // pass Willem and arrive early without a forced walk or a second actor.
  towardCamp(dt:number,camp:{x:number;z:number},player:{x:number;z:number}):void{
    if(this.paused || !this.active || this.time<11.4)return;
    const p=this.pos;
    if(!this.route && this.time>=this.search) {
      this.route=this.nav?.path(p.x,p.z,camp.x,camp.z,.32,2.1) ?? undefined;
      this.search=this.time+1;
    }
    if(!this.route) {
      this.speed=0;
      if(this.time>15)this.active=false;
      return;
    }
    const to=this.route[this.leg];
    if(!to){this.active=false;return;}
    let dx=to[0]-p.x,dz=to[1]-p.z,d=Math.hypot(dx,dz);
    if(d<.12){this.leg++;return;}
    // Step around a ranger waiting on the trail. Both halves of a detour
    // must still clear the trees, racks and fire on the walk grid.
    const px=player.x-p.x,pz=player.z-p.z,along=(px*dx+pz*dz)/d,side=(px*dz-pz*dx)/d;
    if(this.nav && along>.1 && along<Math.min(d,2.4) && Math.abs(side)<.71) {
      const offset=side>0 ? -.94 : .94;
      for(const sign of [offset,-offset]) {
        const x=player.x+sign*dz/d,z=player.z-sign*dx/d;
        if(this.nav.line(p.x,p.z,x,z,.32) && this.nav.line(x,z,to[0],to[1],.32)) {
          this.route.splice(this.leg,0,[x,z]);
          dx=x-p.x;dz=z-p.z;d=Math.hypot(dx,dz);break;
        }
      }
    }
    this.turn=Math.atan2(dx,dz);
    this.speed=1.48+.2*Math.sin(this.time*6.8);
    const f=Math.min(1,dt*this.speed/d);
    p.x+=f*dx;p.z+=f*dz;p.y=groundHeight(p.x,p.z);
  }

  perform(a:Avatar,dt:number,player:{x:number;y:number;z:number}):void{
    const t=this.time,s=stair(this.pos.x,this.pos.z);
    const rise=smoothstep(1.5,3.3,t),buckle=pulse(3,3.36,3.42,4.15,t);
    const refuse=pulse(3.8,4.23,4.97,5.65,t);
    const look=pulse(.8,1.6,4.75,6.15,t),brace=1-smoothstep(9.6,10.35,t);
    const [left,right]=this.hand;
    left.p.set(.355,1.02-.1*smoothstep(1.36,1.64,s),Math.max(.01,1.46-s));
    left.q.setFromEuler(this.wrist.set(-1.32,0,.8));
    left.k=brace;
    right.p.set(-.22,1.34+.05*refuse,.36);
    right.q.setFromEuler(this.wrist.set(-2.78,.18,-.13));
    right.k=refuse;right.curl=.11;
    const pose:AvatarPose={speed:this.speed,moveYaw:this.turn+Math.PI,face:this.turn+Math.PI,
      grounded:true,crouch:t<2.4||buckle>.5,vy:0,swimming:false,stride:0,hands:this.hand,
      post:b=>{
        b.chest.rotation.x+=.14*brace-.12*refuse+.1*buckle;
        b.chest.rotation.z-=.13*brace+.1*buckle;
        b.head.rotation.z+=.12*refuse;
        b.head.rotation.x+=.23*buckle;
        b.upperR.rotation.z-=.14*brace*(1-refuse);
      }};
    const gaze=look>.5?Math.atan2(player.x-this.pos.x,player.z-this.pos.z):this.turn+.32*(1-rise);
    a.pitch=brace*(-.19-.23*look);
    a.person.u.uSpeech.value=speech.mouth('Willem');
    a.person.u.uFace.value.set(.63*(1-rise)-buckle,.65*refuse,.75*refuse,0);
    a.update(dt,this.pos,gaze+Math.PI,pose,false);
  }
}
