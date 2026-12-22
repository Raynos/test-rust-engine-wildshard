import * as THREE from 'three';
import type { CreaturePose } from '../../../cuts/types.ts';
import { R, clamp, mixc } from './beastKit.ts';
import type { Limb, RigDef, V3 } from './beastKit.ts';
import type { MountSkin } from './bridle.ts';

type Step = NonNullable<CreaturePose['steps']>['pads'][number];
const HEIGHT=.069;
const down=new THREE.Vector3(), pole=new THREE.Vector3(), raw=new THREE.Vector3();
const line=new THREE.Vector3(), ankle=new THREE.Vector3(), bend=new THREE.Vector3();
const local=new THREE.Quaternion(), foot=new THREE.Quaternion(), chain=new THREE.Quaternion();
const euler=new THREE.Euler();

/** A broad cushion bearing the weight and two distinct toes that spread
 * over the front. Pivots belong to the end of the cannon, so the sole can
 * stay level as the ankle travels over it. */
export function softPad(g:MountSkin, rig:RigDef, toe:V3, bone:number, name:string, hair:number, sole:number) {
  const [x,y,z]=toe;
  const pad=rig.bone(name,bone,[x,y+HEIGHT,z]);
  const skin=mixc(hair,sole,.51);
  g.use('coat').tube([
    R([x,y+.141,z+.016],.040,.041,hair,bone),
    R([x,y+.107,z+.01],.057,.059,hair,[bone,pad,.43]),
    R([x,y+.078,z],.078,.083,hair,pad),
    R([x,y+.053,z-.008],.092,.101,skin,pad),
    R([x,y+.025,z-.009],.091,.106,sole,pad),
    R([x,y+.006,z-.009],.076,.097,sole,pad),
  ],{side:[1,0,0],radial:12,cap0:.26,cap1:.063});
  g.fine(()=>{
    const horn=mixc(sole,0xcbae86,.37);
    for(const s of [-1,1]){
      g.use('coat').tube([
        R([x+s*.037,y+.047,z-.039],.042,.045,skin,pad),
        R([x+s*.041,y+.048,z-.083],.048,.046,skin,pad),
        R([x+s*.045,y+.041,z-.107],.041,.037,sole,pad),
        R([x+s*.047,y+.034,z-.136],.026,.025,sole,pad),
      ],{side:[1,0,0],radial:10,cap0:.47,cap1:.21});
      g.use('leather').tube([
        R([x+s*.048,y+.051,z-.105],.033,.022,horn,pad),
        R([x+s*.05,y+.045,z-.132],.028,.019,horn,pad),
        R([x+s*.052,y+.036,z-.151],.018,.01,sole,pad),
      ],{side:[1,0,0],radial:8,cap0:.36,cap1:.31});
    }
  });
}

/** Map from the motor's yaw space through the banking body and the moving
 * chest or hip to the upper leg. Limit the angle of the lower segment by
 * the reach of the thigh and shin. The ankle flexes before a toe can skid. */
export function setPad(leg:Limb, step:Step, body:THREE.Quaternion, scale:number,
  parent:THREE.Matrix4, front:boolean, side:number) {
  const pad=leg.foot!.children[0];
  const curl=step.lift;
  const length=pad.position.length();
  foot.setFromEuler(euler.set(step.pitch-.54*curl,step.yaw,step.roll,'YXZ'));
  local.copy(body).invert();
  raw.set(step.x,step.y,step.z).multiplyScalar(1/scale);
  raw.add(down.set(0,HEIGHT,0).applyQuaternion(foot));
  raw.applyQuaternion(local).applyMatrix4(parent);
  local.premultiply(chain.setFromRotationMatrix(parent));
  foot.premultiply(local);

  // The scapula glides under the coat. Keep the hard limit for cliffs.
  const hip=leg.up.position;
  const reach=leg.l1+leg.l2-.002;
  line.subVectors(raw,hip);
  hip.z+=clamp(line.z*.22,-.096,.096);
  line.subVectors(raw,hip);
  const d=Math.max(.001,line.length());
  line.multiplyScalar(1/d);
  const extra=clamp(d-length-reach,0,.22);
  hip.addScaledVector(line,extra);
  const span=d-extra;

  // Start with the relaxed ankle. On a long step bring it just inside
  // the cone of directions the two upper links can reach.
  down.copy(leg.d3);
  down.y+=.29*curl;
  down.z+=(front?.82:.64)*curl;
  down.normalize().applyQuaternion(local);
  const limit=clamp((span*span+length*length-reach*reach)/(2*span*length),-1,1);
  const dot=down.dot(line);
  if(dot<limit){
    bend.copy(down).addScaledVector(line,-dot).normalize();
    down.copy(line).multiplyScalar(limit).addScaledVector(bend,Math.sqrt(1-limit*limit)).normalize();
  }
  // The last pivot differs slightly from the old direction to the sand.
  // Use the actual bind offset in the solve, including the hind-leg rake.
  const align=chain.setFromUnitVectors(leg.d3,bend.copy(pad.position).normalize());
  ankle.copy(raw).addScaledVector(down,-length);
  pole.set(side*.12,0,front?1:-1).applyQuaternion(local);
  leg.solve(ankle,pole,down);
  leg.foot!.quaternion.multiply(align.invert());
  chain.copy(leg.up.quaternion).multiply(leg.lo.quaternion).multiply(leg.foot!.quaternion);
  pad.quaternion.copy(chain.invert()).multiply(foot);
}
