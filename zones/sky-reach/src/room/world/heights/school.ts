/** Each ringing wire called one animal. The little ones use their own
 * stroke and drift relative to the main pair of wings. Keeping them on
 * the actual current lets a rider turn around to look at the rest. */
import { Group, Mesh, Vector3 } from 'three';
import type { BufferGeometry, ShaderMaterial } from 'three';
import { audio } from '../../../cuts/audio.ts';
import { SilverWake } from './silverWake.ts';
import { bellwing } from '../../entities/bestiary/bellwing.ts';
import { makePropMaterial } from '../../render/materials.ts';
import { clamp, smoothstep } from '../../util/noise.ts';
import type { Zone } from '../zone.ts';
import type { RayFlight } from './rayFlight.ts';
const {sin,cos} = Math;

// distance forward of the matriarch, lateral offset, height, size
const order = [
  [0,0,2.94,1],
  [-6.7,-5.97,.47,.412],[-4.4,6.46,-.45,.383],
  [12.7,-7.59,3.38,.37],[17.1,4.03,4.31,.278],
  [19.1,-2.14,.88,.19],[9.4,10.39,3.07,.227],
  [-20.4,3.81,1.54,.249],[-22.29,-4.72,2.39,.293],
] as const;
// Lift, two answers, an octave on the dive and the high pair at the crest.
const calls=[.057,.713,.996,1.779,2.136,3.159,3.62,4.39,4.97];
type Fish = Mesh<BufferGeometry,ShaderMaterial>;

export class School {
  private previousTime=0;
  private readonly wake=new SilverWake();
  private readonly group=new Group();
  private readonly fish:Fish[]=[];
  private readonly p=new Vector3();
  private readonly ahead=new Vector3();
  private readonly previous=new Vector3();
  private readonly sides=new Vector3();

  constructor(z:Zone){
    this.group.visible=false;
    this.group.name='Galespine • the nine';
    this.group.add(this.wake.mesh);
    z.h.scene.add(this.group);
    z.onDispose(()=>{
      this.group.removeFromParent();
      this.wake.dispose();
      for (const geo of new Set(this.fish.map(f=>f.geometry))) geo.dispose();
      for (const f of this.fish) f.material.dispose();
    });
  }

  prepare() {
    if(this.fish.length)return;
    const small=bellwing(false);
    for(let i=0;i<order.length;i++){
      const material=makePropMaterial({bellwing:true,nearFade:true});
      const fish=new Mesh(i===0?bellwing(true):small,material);
      if(i%3===1) material.uniforms.uTintMul.value.set(.89,1.07,1.15);
      if(i%3===2) material.uniforms.uTintMul.value.set(1.55,.78,1.06);
      fish.name='Bellwing • '+(i+1);
      fish.scale.setScalar(order[i][3]);
      this.fish.push(fish);
      this.group.add(fish);
    }
  }

  update(flight:RayFlight){
    const lane=flight.river;
    this.group.visible=!!lane;
    if(!lane){this.previousTime=0;return;}
    this.prepare();
    const t=flight.age, head=flight.lead;
    const oldAge=this.previousTime;
    this.previousTime=t;
    const {curve,length}=lane;
    const {p,ahead,previous,sides}=this;
    // Smooth the first push to give the high animal a visible upstroke.
    const forming=1-smoothstep(0,1.51,t);
    const fade=smoothstep(length-14,length+9,head);
    const dispersing=1-smoothstep(0,39,length-head);
    const clear=smoothstep(4,54,head)*(1-dispersing);
    this.wake.before(t,smoothstep(.51,1.084,t)*(1-fade));
    for(let i=0;i<order.length;i++){
      const f=this.fish[i];
      const [lead,lateral,h,size]=order[i];
      const stage=t-i*.049;
      const a= i===0?0:i*1.79;
      const rate=i===0?3.19:4.7+size;
      const beat=stage*rate+a+.91;
      const advance=head+lead+clear*(i?4.6*sin(t*1.34+a):0);
      // Two late arrivals glide past the rider in mid-flight.
      const pass=i<7?0:17.43*smoothstep(59+i*3,161+i*3,head);
      const distance=advance+pass;
      const at=clamp(distance/length,0,1);
      curve.getPointAt(at,p);
      curve.getPointAt(Math.min(1,at+5.8/length),ahead);
      curve.getPointAt(Math.max(0,at-5.8/length),previous);
      const forward=ahead.sub(previous).normalize();
      sides.set(forward.z,0,-forward.x).normalize();
      if(distance<0)p.addScaledVector(forward,distance);
      if(distance>length)p.addScaledVector(forward,distance-length);
      const sweep=t*1.15+a;
      const small=i===1||i===2;
      const skirt=small?smoothstep(27,68,head)*(1-smoothstep(168,215,head)):0;
      const side = skirt*(i===1?-1.88:1.88)+lateral*(1+.29*sin(sweep)*clear)+clear*(i?sin(a)*1.73:sin(sweep*.86)*2.4);
      p.addScaledVector(sides,side*(1+dispersing*.94));
      // Lift from the cloud lip. Over water the mother dives below the
      // riders, rolls up on the other side, then climbs at the return.
      const dive=i?0:-5.86*smoothstep(45,78,head)*(1-smoothstep(96,141,head));
      p.y+=h+skirt*(i===1?2.62:3.91)+.32*Math.sin(beat-.98)*size+clear*(i?1.23*sin(sweep):.81*sin(sweep))+dive
        +dispersing*(11+1.37*i)+forming*(i?1.63:2.84);
      const turn=curve.getPointAt(Math.min(1,at+10/length),previous)
        .sub(curve.getPointAt(at,f.position)).normalize().dot(sides);
      const bank=clamp(-turn*2.41,-.69,.69)+.197*sin(sweep)*clear;
      const yaw=Math.atan2(forward.x,forward.z)+clear*.09*cos(sweep);
      const pitch=-Math.asin(clamp(forward.y,-1,1))+.086*cos(beat)+forming*.16-dispersing*.56;
      f.rotation.set(pitch,yaw,bank,'YXZ');
      f.position.copy(p);
      const arrive=smoothstep(.03,.58,stage)*smoothstep(-1,8,distance);
      f.visible=arrive>0 && fade<1;
      if(i<3)this.wake.pair(f,i,t,beat);
      const started=(sec:number)=>oldAge<sec && t>=sec;
      if(started(calls[i]))audio.play('bellwing_answer',{pos:p, power:i/8, volume:i?.99:1.63});
      if(i===0 && started(9.136))audio.play('bellwing_answer',{pos:p, power:0, volume:1.18});
      if(i===0 && Math.floor((beat-3.61)/6.2831853)>Math.floor((beat-rate*(t-oldAge)-3.61)/6.2831853))
        audio.play('bellwing_wash',{pos:p,power:.31,volume:1.76});
      f.material.uniforms.uFinBeat.value=beat;
      f.material.uniforms.uGhost.value=1-arrive*(1-fade);
    }
  }
}
