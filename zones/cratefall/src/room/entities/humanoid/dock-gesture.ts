import { Euler, Quaternion, Vector3 } from 'three';
import { smooth } from '../../core/util.ts';
import { DRIVE, SAVE_HOB } from '../../data/rescue.ts';
import type { Pose } from './anim.ts';
import type { HumanPose } from './types.ts';

const L=0, R=1, e=new Euler(), q=new Quaternion(), v=new Vector3();
const pulse = (t: number, a: number, peak: number, b: number) =>
  smooth(a, peak, t) * (1 - smooth(peak, b, t));
function turn(joint: Quaternion, pitch: number, yaw = 0, roll = 0) {
  joint.multiply(q.setFromEuler(e.set(pitch,yaw,roll,'YXZ')));
}
function reach(p: Pose, side: number, k: number, x: number, y: number, z: number) {
  const sign = side === L ? 1 : -1;
  p.handPos[side].lerp(v.set(x,y,z),k);
  p.handQ[side].slerp(q.setFromEuler(e.set(.06,sign*.3,.22*sign)),k);
  p.elbow[side].lerp(v.set(.94*sign,-.76,-.36),k);
}

/** Rook squares the lead boot before the line leaves the throwing hand.
 * Keep the back heel grounded while the tension goes into the hips. */
function plant(p: Pose, k: number, lift: number) {
  p.footPos[L].lerp(v.set(.167,.10 + lift,.237),k);
  p.footPos[R].lerp(v.set(-.194,.1,-.186),k);
  p.knee[L].set(.35,0,1); p.knee[R].set(-.58,0,1);
  turn(p.footQ[R],0,-.27*k);
}

export function dockGesture(p: Pose, hp: HumanPose) {
  if (hp.action === 'driveWedge') {
    const t = hp.actionT * DRIVE.rest, k = smooth(0,.21,t)*(1-smooth(.96,DRIVE.rest,t));
    const thrust = pulse(t,.13,DRIVE.first,.52)+pulse(t,.58,DRIVE.second,1.02);
    plant(p,k,.045*pulse(t,0,.09,.21));
    p.hipsPos.y -= .22*k + .073*thrust;
    p.hipsPos.z += .094*thrust - .04*k;
    turn(p.hipsQ,.22*k,.15*k);
    turn(p.spineQ,.28*k+.26*thrust,-.24*k+.21*thrust);
    turn(p.headQ,-.19*k);
    reach(p,L,k,.07,-.105,.22+.19*thrust);
    reach(p,R,k,-.11,-.17,.15+.25*thrust);
    return;
  }
  const t = hp.actionT * SAVE_HOB.release;
  if (hp.action === 'castLine') {
    const k = smooth(0,.17,t)*(1-smooth(1.74,SAVE_HOB.release,t));
    const wind = pulse(t,0,.20,SAVE_HOB.cast);
    const cast = pulse(t,.19,SAVE_HOB.cast,.65);
    const haul = pulse(t,.67,1.18,1.78);
    plant(p,k,.069*pulse(t,0,.14,.29));
    p.hipsPos.y -= .094*k + .064*haul;
    p.hipsPos.z += .09*cast - .10*haul;
    turn(p.hipsQ,.11*cast-.1*haul,.28*wind-.16*cast);
    turn(p.spineQ,.19*cast-.16*haul,-.48*wind+.47*cast+.18*haul);
    turn(p.headQ,-.09*k-.19*cast+.17*haul);
    reach(p,L,k,.105,-.04+.12*cast,.36-.185*haul);
    reach(p,R,k,-.115-.23*wind,.095+.31*wind+.13*cast,.424-.65*wind+.071*cast-.124*haul);
    return;
  }

  // Hob keeps one arm out for balance. He squats before pushing off the
  // sloping deck. The base air and landing poses still supply the leg cycle.
  const k = 1-smooth(1.69,SAVE_HOB.release,t);
  const crouch = pulse(t,.67,.91,1.08), drop = pulse(t,1.56,1.74,1.98);
  const reachOut = smooth(.42,SAVE_HOB.catch,t);
  const slope = 1-smooth(.91,SAVE_HOB.leave,t);
  p.hipsPos.y -= .067*k + .125*crouch + .10*drop;
  p.footPos[L].y += .041*slope;
  p.footPos[R].y -= .042*slope;
  turn(p.hipsQ,.09*k+.19*crouch+.22*drop);
  turn(p.spineQ,.11*k+.1*drop,.14*k);
  turn(p.headQ,-.09*k-.12*drop);
  reach(p,R,k,-.21+.11*reachOut,.25-.33*reachOut,.31+.13*reachOut);
  reach(p,L,k,.5,.13+.07*Math.sin(hp.time*3.5),-.045);
}
