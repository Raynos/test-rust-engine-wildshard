import * as THREE from 'three';
import { Avatar } from '../../cuts/people.ts';
import type { AvatarPose } from '../../cuts/types.ts';
import { NPC_LOOKS, varyLook } from '../../cuts/people.ts';
import { smoothstep } from '../core/noise.ts';
import type { Audio3D } from '../../cuts/types.ts';
import type { HandAim } from '../../cuts/types.ts';
import type { Lamp } from './kit.ts';
import type { WorkPose } from '../../cuts/types.ts';
import type { TownState } from '../../cuts/types.ts';
import { Kit, kitHold } from './kit.ts';
import { groundHeight, poi } from './layout.ts';
import { SITE_YAW } from './plan.ts';
import type { World } from './world.ts';

// Three diagonal cuts are Agnes's tally. Follow them from the trestle to
// the end grain on the Gate wagon and the fresh boards of the crossing.
function trestle(k: Kit): void {
  for (const z of [-.52,.52]) {
    for (const s of [-1,1]) k.beam('old', .29*s,-.16,z, .16*s,.79,z,.075,.08);
    k.box('old',0,.69,z,.48,.08,.115);
  }
  k.box('old',0,.34,0,.06,.08,1.18);
  k.box('planks',0,.785,0,.57,.085,1.54);
  for (let j=0;j<2;j++) {
    k.box('pale',-.05,.87+j*.08,0,.31,.079,1.38-j*.12,{yaw:j*.029});
    for (let i=0;i<3;i++) k.box('dark',-.087+.046*i,.87+j*.08,.693-j*.06,.011,.057,.006,{roll:.24});
  }
  for (let i=0;i<3;i++) k.box('old',-.03,.991,.43+i*.04,.2,.005,.016,{yaw:.21});
  // Fixed cheeks of the branding press. Its hinged lever follows the miller's palm.
  for (const z of [-.13,-.26]) k.box('bronze',-.153,1.037,z,.059,.119,.024);
  k.box('steel',.18,.845,.19,.07,.025,.28,{yaw:.08});
  k.box('old',.18,.853,.37,.082,.06,.19,{yaw:.08});
  k.box('old',0,.96,-.53,.34,.23,.115);
  k.box('bronze',0,.965,-.465,.08,.08,.02,{roll:.78});
}

// Stack the marked ends proud of their neighbours to clear a knuckle-width
// around the striking surface. The lowest of the three brands sits at the bed.
const markedEnds = [.041,.013,.089,.002,.059,-.029];
const boardOffset = (i:number,j:number) => j === 1 ? markedEnds[i] : Math.sin(i*7.23+j*12.3)*.089;
const course = (i:number) => .924+i*.13;
function timberWagon(k: Kit): void {
  for (const z of [-1.05,1.05]) {
    k.log('old',-1.07,.527,z,1.07,.527,z,.071,{seg:8});
    k.box('old',0,.67,z,1.57,.18,.2);
    for (const s of [-1,1]) {
      const x = .91*s;
      k.log('rust',x-.13,.527,z,x+.13,.527,z,.136,{seg:10});
      for (let i=0;i<16;i++) {
        const a = Math.PI*i/8, b = a+Math.PI/8;
        const y = .527+.495*Math.cos(a), v = z+.495*Math.sin(a);
        k.beam('old',x,y,v,x,.527+.495*Math.cos(b),z+.495*Math.sin(b),.11,.093);
        if (i%2===0) k.beam('planks',x,.527,z,x,y,v,.047,.053);
      }
      k.box('old',x,.07,z+.48,.22,.17,.18,{pitch:.18});
    }
  }
  k.box('old',0,.8,0,1.55,.12,3.21);
  for (const s of [-1,1]) {
    k.beam('old',s*.52,.67,-1.35,s*.43,.14,-3,.11,.14);
    for (const z of [-1.31,1.31]) k.box('old',s*.739,1.24,z,.095,.89,.11);
  }
  // Fresh cut planks on the wagon, two cross battens and tight hitches.
  for (let i=0;i<6;i++) for (let j=0;j<4;j++) {
    const z = boardOffset(i,j);
    const x = (j-1.5)*.332;
    k.box(i%2 ? 'planks' : 'pale',x,course(i),z,.325,.122,3.42);
    if (j===1 && i%2===0) for(let a=0;a<3;a++) k.box('old',x+.055*a-.055,course(i),z+1.711,.017,.087,.009,{roll:.24});
  }
  for (const z of [-.87,.87]) {
    k.box('old',0,1.688,z,1.405,.085,.18);
    for(const q of [-.035,.035]) {
      k.log('rope',-.71,1.748,z+q,.71,1.748,z+q,.027,{seg:6});
      for (const s of [-1,1]) k.log('rope',s*.71,1.748,z+q,s*.786,.746,z+q,.027,{seg:6});
    }
  }
}

// At the end of the wagon, a receiver lifts the light to Agnes's tally, then
// sounds two marked boards. The high course is recessed by three centimetres.
const taps = [2.45, 3.06, 5.27];
const duration = 11;
const stationX = -.34, stationZ = 2.32;
const wrist = (side:number): HandAim => ({
  p:new THREE.Vector3(), q:new THREE.Quaternion(), pole:new THREE.Vector3(side,-.84,-.2), k:1, curl:1.31,
});

/** Use the saved journey clock. Crossing a cue matters, resting on one or
 * rebuilding a receiver on Continue must never ring the boards twice. */
function inspection(time:number, last:number) {
  const t = time % duration;
  const raise = smoothstep(.29,1.61,t)*(1-smoothstep(6.08,7.66,t));
  const low = smoothstep(3.46,4.96,t)*(1-smoothstep(5.83,7.23,t));
  const reach = smoothstep(1.14,2.21,t)*(1-smoothstep(5.64,7.27,t));
  let swing=0, hit=-1;
  for (let i=0; i<taps.length; i++) {
    const delta=t-taps[i];
    // A measured lift, fast stroke, short rebound, then settle before moving on.
    const windup = i === 1 ? .14 : .19;
    swing += (smoothstep(-windup,0,delta)*(1-smoothstep(0,.2,delta))
      + .12*smoothstep(.19,.25,delta)*(1-smoothstep(.25,.35,delta)));
    if (delta >= 0 && time-last <= .2 && time-last > delta) hit=i;
  }
  const height = course(4)+(course(2)-course(4))*low;
  const depth = 1.71+boardOffset(4,1)+(boardOffset(2,1)-boardOffset(4,1))*low;
  return { raise, low, reach, swing, hit, height, depth };
}

class Receiver {
  readonly avatar: Avatar;
  private readonly hands = [wrist(1),wrist(-1)];
  private readonly pose: AvatarPose = {speed:0,moveYaw:0,grounded:true,crouch:false,swimming:false,vy:0,stride:0,hands:this.hands};
  private readonly lamp: Lamp = {x:0,y:0,z:0,color:0xffb652,intensity:0,dist:16,flicker:.035,bare:true,only:true};
  private readonly lantern: THREE.Group;
  private readonly point = new THREE.Vector3();
  private readonly axis = new THREE.Vector3(1,0,0);
  private last = -1;

  private wagon: Kit;
  private at: THREE.Vector3;
  constructor(world:World, wagon:Kit, at:THREE.Vector3) { this.wagon = wagon; this.at = at;
    const look = varyLook({...NPC_LOOKS.sawyer.look,tunic:0xa44d2a,jerkin:0x334144,trousers:0x2d3230,garb:'apron',hairStyle:'tied',beard:.2},64,true);
    const a = this.avatar = new Avatar({phone:world.gfx.quality.phone, look, cloak:false});
    a.group.name = 'alder:receiver';
    const l = new Kit(0,0,0), m = new Kit(0,0,0);
    kitHold(() => {
      l.log('bronze',-.057,0,0,.057,0,0,.012,{seg:6});
      for(const s of [-1,1]){
        l.log('bronze',.057*s,0,0,.072*s,-.134,0,.006,{seg:6});
        for(const z of [-.047,.047]) l.log('bronze',s*.054,-.129,z,s*.054,-.298,z,.008,{seg:5});
      }
      l.log('bronze',0,-.143,0,0,-.095,0,.091,{r2:.041,seg:8});
      l.log('glow',0,-.282,0,0,-.143,0,.061,{r2:.066,seg:8});
      l.log('bronze',0,-.318,0,0,-.282,0,.078,{r2:.085,seg:8});
      m.log('old',0,-.137,0,0,.172,0,.018,{r2:.022,seg:7});
      m.log('old',0,.112,-.071,0,.112,.079,.05,{seg:8});
      for (const z of [-.067,.049]) m.log('bronze',0,.112,z,0,.112,z+.019,.054,{seg:8});
    });
    this.lantern = l.finish(null,'alder:lantern');
    const mallet = m.finish(null,'alder:mallet');
    for (const [tool,bone,s] of [[this.lantern,'handL',-1],[mallet,'handR',1]] as const) {
      tool.position.set(s*.027,-.078,s<0 ? .003 : -.013);
      tool.rotation.x = Math.PI/2;
      a.person.bone[bone].add(tool);
    }
    world.lamps.add([this.lamp]);
  }

  hide():void {
    this.avatar.group.visible = false;
    this.lamp.only = true;
    this.lamp.intensity = 0;
    this.last = -1;
  }

  update(time:number, dt:number, audio:Audio3D):void {
    const a = this.avatar;
    a.group.visible = true;
    const {raise, low, reach, swing, hit, height, depth} = inspection(time,this.last);
    this.last = time;
    const [left,right] = this.hands;
    const yaw = this.wagon.yaw, tilt = .16*Math.sin(time*2*Math.PI/duration);
    left.p.set(.255-.037*raise,1.02+.548*raise-.17*low,.15+.135*raise);
    left.q.setFromAxisAngle(this.axis,-Math.PI/2);
    this.lantern.rotation.x = Math.PI/2 + tilt*.33;
    // The striking face lies 78 + 79 mm in front of the wrist. With the
    // handle offset down 13 mm, the centre of the head sits 99 mm above it.
    const z = stationZ-depth-.157;
    right.p.set(-.282+.081*reach,1.02+(height+this.wagon.y-this.at.y-.099-1.02)*reach+.072*(reach-swing),
      .135+(z-.135)*reach-.145*(reach-swing));
    right.q.setFromAxisAngle(this.axis,-Math.PI/2 + .56*(1-reach) - .51*(reach-swing));
    this.pose.face = yaw;
    a.pitch = -.26 - .49*low - .08*raise;
    a.update(dt,this.at,yaw+.32*raise-.68*reach+tilt*(1-reach),this.pose,false);
    this.lantern.localToWorld(this.point.set(0,-.21,0));
    a.person.u.uHeldLight.value.set(this.point.x,this.point.y,this.point.z,1.04);
    this.lamp.x=this.point.x; this.lamp.y=this.point.y; this.lamp.z=this.point.z;
    this.lamp.only=false; this.lamp.intensity=.53;
    if (hit >= 0) audio.play('arrow_hit_wood',{pos:this.wagon.world(-.166,height,depth),volume:.32,pitch:[.82,.89,.65][hit]});
  }
}

export class AlderTrade {
  private readonly group = new THREE.Group();
  private readonly handles: number[] = [];
  private readonly station: THREE.Vector3;
  private readonly wagon: Kit;
  private receiver?: Receiver;
  private roundsReady = false;
  private readonly home: THREE.Vector3;
  private readonly press = new THREE.Group();
  private readonly pose: WorkPose = {yaw:SITE_YAW.mill-Math.PI/2,speed:0,phase:0,activity:'bench',pose:'work'};

  private world: World;
  constructor(world: World, parent: THREE.Group) { this.world = world;
    const p = poi('mill'), mill = new Kit(p.x,groundHeight(p.x,p.z),p.z,SITE_YAW.mill);
    this.home = mill.world(-.4,0,6.6);
    const spot = mill.world(-1.04,0,6.6);
    const bench = new Kit(spot.x,groundHeight(this.home.x,this.home.z),spot.z,mill.yaw);
    // To the right of the rails, clear of the lock, door and approach.
    const wagon = this.wagon = new Kit(120.1,groundHeight(120.1,-100.9)-.02,-100.9,-.47);
    this.station = wagon.world(stationX,wagon.ground(stationX,stationZ),stationZ);
    kitHold(() => {
      trestle(bench);
      timberWagon(wagon);
      const arm = new Kit(0,0,0);
      arm.box('old',.17,0,0,.39,.041,.066);
      arm.box('bronze',.14,-.05,0,.094,.064,.09);
      arm.log('steel',0,0,-.1,0,0,.1,.021,{seg:7});
      this.press.add(arm.finish(null,'alder:press'));
    });
    this.press.position.copy(bench.world(-.153,1.074,-.195));
    this.press.rotation.order = 'YXZ';
    this.press.rotation.y = mill.yaw;
    this.group.add(this.press);
    this.group.add(bench.finish(null,'alder:tally'), wagon.finish(null,'alder:wagon'));
    parent.add(this.group);
    for (const [k,w,h,d] of [[bench,.263,.92,.727],[wagon,.923,1.65,1.65]] as const) {
      const half = k.yaw/2;
      const id = world.physics.addBox(k.x,k.y+h*.5,k.z,w,h*.5,d,{x:0,y:Math.sin(half),z:0,w:Math.cos(half)},'wood');
      world.physics.moving.add(id);
      this.handles.push(id);
    }
    this.open(false);
  }

  open(value: boolean): void {
    if (this.group.visible === value) return;
    this.group.visible = value;
    if (!value) this.receiver?.hide();
    this.world.physics.setEnabled(this.handles[0],value && this.roundsReady);
    this.world.physics.setEnabled(this.handles[1],value);
  }

  inspect(time:number, dt:number, feet:THREE.Vector3Like, audio:Audio3D):void {
    if (!this.group.visible || this.station.distanceToSquared(feet)>60**2) {
      if (this.receiver?.avatar.group.visible) this.receiver.hide();
      return;
    }
    if (!this.receiver) {
      this.receiver=new Receiver(this.world,this.wagon,this.station);
      this.group.add(this.receiver.avatar.group);
    }
    this.receiver.update(time,dt,audio);
  }

  /** Leave her ordinary rounds, shelter, conversations and hand-ins intact. */
  work(state: TownState | undefined, time: number): WorkPose | null {
    // The walk grid chooses each person's standing spot at boot. Let it seat
    // Agnes before enabling the trestle, including on a restored save.
    if (state && !this.roundsReady) {
      this.roundsReady = true;
      this.world.physics.setEnabled(this.handles[0],this.group.visible);
    }
    this.press.rotation.z *= .8;
    if (!this.group.visible || !state || state.post !== 0 || state.speed > .1 ||
        !(state.pose === 'stand' || state.pose === 'work' || state.pose === 'look') ||
        Math.hypot(state.x-this.home.x,state.z-this.home.z) > .22) return null;
    this.pose.phase = time;
    this.press.rotation.z = .265*(1-Math.sin(time*2.5));
    return this.pose;
  }
}
