// Willem's teal wool and doubled hide keep the irons off the leather.
// On his trestle the near side faces local -Z. On the bay it faces ±X.
import * as THREE from 'three';
import type { HandAim } from '../../cuts/types.ts';
import { smoothstep } from '../core/noise.ts';
import type { AvatarPose } from '../../cuts/types.ts';
import { Kit, kitHold } from './kit.ts';

function wrap(k: Kit): void {
  // Paired tabs pass through a folded keeper. The two gold chevrons
  // make the same work recognizable when it leaves the yard.
  for (const x of [-0.03,0.03]) {
    k.box('hide',x,0.012,0,0.055,0.282,0.019);
    k.box('dyeT',x,0.004,-0.012,0.058,0.18,0.018);
    for (const y of [-0.064,0.064]) k.box('dyeY',x,y,-0.022,0.058,0.008,0.005);
  }
  k.box('dyeT',0,-0.002,-0.022,0.131,0.095,0.013);
  for (const side of [-1,1]) for (const y of [0.008,0.036])
    k.log('dyeY',0,y,-0.031,side*0.043,y-0.027,-0.031,0.006,{seg:5});
  for (const y of [-0.107,0.113]) k.log('bronze',0,y,-0.01,0,y,-0.018,0.012,{seg:8});
}

export function stirrupWraps(): THREE.Group {
  const set = new THREE.Group();
  set.name = 'Willem’s quiet tack';
  const k = new Kit(0,0,0);
  kitHold(() => wrap(k));
  const cover = k.finish(null,'Wool keeper');
  // The bay's irons are fixed to the spine (1.2m up, 5cm aft). Follow
  // that bone, including the lean and the full gallop animation.
  for (const side of [-1,1]) {
    const strap = side < 0 ? cover : cover.clone();
    strap.rotation.y = -side*Math.PI/2;
    strap.position.set(side*0.313,-0.24,0.18);
    set.add(strap);
  }
  return set;
}

export function saddleStand(): THREE.Group {
  const k = new Kit(0,0,0);
  kitHold(() => {
    // A low pine trestle, with the saddle's skirts and a padded strap over its rail.
    for (const x of [-0.36,0.36]) {
      for (const s of [-1,1]) k.log('old',x*1.08,-0.07,0.59+s*0.24,x,1.14,0.59-s*0.04,0.043,{seg:8});
      k.log('dark',x,0.47,0.44,x,0.47,0.74,0.033);
    }
    k.log('old',-0.48,1.07,0.59,0.48,1.07,0.59,0.095);
    k.log('old',-0.42,0.48,0.59,0.42,0.48,0.59,0.04);
    for (const s of [-1,1]) {
      k.box('hide',0,1.009,0.59+s*0.096,0.62,0.285,0.065,{pitch:-s*0.16});
      k.box('dyeT',0,0.862,0.59+s*0.119,0.63,0.045,0.064);
      k.box('dyeY',0,0.87,0.59+s*0.157,0.62,0.012,0.008);
    }
    k.log('hide',-0.31,1.128,0.59,0.31,1.128,0.59,0.095,{seg:10});
    for (const x of [-0.23,0.22]) k.log('dark',x,1.201,0.49,x,1.201,0.69,0.053);
    for (const x of [-0.182,0.182]) {
      k.box('dark',x,0.798,0.419,0.043,0.535,0.018);
      for (const s of [-1,1]) k.log('steel',x,0.552,0.419,x+s*0.045,0.45,0.419,0.008);
      k.log('steel',x-0.047,0.45,0.419,x+0.047,0.45,0.419,0.011);
    }
  });
  const rack = k.finish(null,'Saddler’s trestle');
  const strip = new Kit(0,0,0);
  kitHold(() => wrap(strip));
  const keeper = strip.finish(null,'Wool keeper');
  keeper.position.set(0,1.044,0.431);
  rack.add(keeper);
  return rack;
}

function wrist(x: number): HandAim {
  return {p:new THREE.Vector3(),q:new THREE.Quaternion(),pole:new THREE.Vector3(x,-0.6,0),k:0,curl:0.64};
}

/** Hold the keeper with the left hand and draw the tie through with the right.
 * The hands lower for conversation and meet the stand again after he turns back. */
export class FitTack {
  private readonly hands = [wrist(1),wrist(-1)];
  private readonly turn = new THREE.Euler();
  private k = 0;
  private time = 0;
  fit(dt: number, pose: AvatarPose, facing: number, talk: boolean): number {
    const reach = talk ? 0 : smoothstep(0.91,0.997,Math.cos(facing));
    this.k += (reach-this.k) * (1-Math.exp(-dt*9));
    this.time += dt*this.k;
    const t = this.time % 4.8, [left,right] = this.hands;
    const pull = smoothstep(0.42,1.43,t) * (1-smoothstep(2.25,3.85,t));
    const press = Math.sin(t*6.4) * smoothstep(1.34,1.62,t) * (1-smoothstep(2.54,3.14,t));
    left.p.set(0.086,1.158+0.012*press,0.348);
    right.p.set(-0.06-0.065*pull,1.101-0.112*pull+0.025*press,0.343-0.041*pull);
    left.q.setFromEuler(this.turn.set(-0.84,0,-0.34));
    right.q.setFromEuler(this.turn.set(-0.89+pull*0.22,0,0.48));
    left.k = right.k = this.k;
    pose.hands = this.hands;
    return -this.k*(0.85+0.095*pull);
  }
}
