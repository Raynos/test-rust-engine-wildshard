import { cullSentry } from '../../gfx/sentry-cull.ts';
/**
 * Mounts: the yard horse and the hoverboard.
 *
 * Horse: faces +Z, hooves at y = 0. `saddle` is the seat point: parent a humanoid root to it
 * (locomotion 'ride') and the rider's posting locks to the gait via saddle.userData.gaitPhase.
 * `pose.turn` > 0 bends/leans the horse to its right.
 *
 * Hoverboard: nose toward +Z, origin at the centre of the deck's TOP surface (the rider's root
 * goes exactly there); the pads hang below, so hover the root ~0.35 m above ground.
 */
import * as THREE from 'three';
import { angleDiff, clamp, clamp01, damp, lerp, Rng, smooth } from '../../core/util.ts';
import { Geo } from '../../gfx/geo.ts';
import { instantiate } from '../../gfx/models.ts';
import { rigidSkin } from './rigid.ts';
import type { RigidPart } from './rigid.ts';
import { HorseGait } from './horse-gait.ts';
import { addHorseBody, addHorseHead, addHorseLowerLeg, addHorseMane, addHorseTail, addHorseTack, addReins, FETLOCK, bindHorseSkin, horseMaterial } from './horse-art.ts';
import type { HorseBones } from './horse-art.ts';
import { solve2 } from './ik.ts';
import type { HorsePose, HorseRig, HoverboardRig } from './types.ts';

const PI = Math.PI, TAU = PI * 2;
// Just aft of vertical through the tilted poll. The tip drops as the cup turns out.
const earAxis = new THREE.Vector3(0,Math.cos(.98),-Math.sin(.98));

const _a = new THREE.Vector3(), _t = new THREE.Vector3(), _pole = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _bq = new THREE.Quaternion(), _e = new THREE.Euler();

interface Leg {
  upper: THREE.Bone; lower: THREE.Bone; hoof: THREE.Bone; joint: THREE.Vector3;
  l1: number; l2: number; front: boolean; side: number; z0: number;
}

interface HorseShape {
  geometry: THREE.BufferGeometry;
  order: number[];
  inverses: THREE.Matrix4[];
}
let horseShape: HorseShape | null = null;
const horseBounds = new THREE.Sphere(new THREE.Vector3(0,1.1,0),2.6);

/** The loaner and NPCs share one immutable skin. Each rider gets independent joint
 * matrices and material uniforms; equipping a second horse needn't rebuild its surfaces. */
function horseMesh(bones: HorseBones, legs: Leg[], mat: THREE.Material) {
  const {body,neck,mane,head,tail1,tail2} = bones;
  const joints = [body,neck,mane,head,tail1,tail2,bones.ribs,...bones.ears,
    ...legs.flatMap(leg => [leg.upper,leg.lower,leg.hoof])];
  if (horseShape) {
    const mesh = new THREE.SkinnedMesh(horseShape.geometry,mat);
    const skeleton = new THREE.Skeleton(horseShape.order.map(i => joints[i]), horseShape.inverses.map(m => m.clone()));
    mesh.bind(skeleton,new THREE.Matrix4());
    mesh.boundingSphere = horseBounds.clone();
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
  const parts: RigidPart[] = [];
  let offset = 0;
  const add = (g: Geo, parent: THREE.Bone) => {
    parts.push({geo:g.build(),node:parent});
    offset += g.vertexCount;
  };
  const G = () => new Geo().uvScale(1.6);
  const bg = G();
  const legSkin = addHorseBody(bg);
  addHorseTack(bg);
  const reins = addReins(bg);
  add(bg, body);
  const mg = G(), maneRows = addHorseMane(mg,offset);
  add(mg,neck);
  const hg = G(), ears = addHorseHead(hg,offset);
  add(hg,head);
  const tg = G();
  const tailRows = addHorseTail(tg,offset);
  add(tg,tail1);
  const feet: any[] = [];
  for (const leg of legs) {
    const lg = G();
    feet.push(addHorseLowerLeg(lg,leg.front,leg.side,offset));
    add(lg,leg.lower);
  }
  const mesh = rigidSkin(parts,mat,horseBounds.clone());
  bindHorseSkin(mesh,bones,legs,{...legSkin,tailRows,maneRows,feet,reins,ears});
  horseShape = {geometry:mesh.geometry, order:mesh.skeleton.bones.map(b => joints.indexOf(b)),
    inverses:mesh.skeleton.boneInverses};
  return mesh;
}

export function makeHorse(): HorseRig & { stats: { meshes: number; tris: number } } {
  const mat = horseMaterial(), root = new THREE.Group(), BY = 1.2;
  const joint = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const bone = new THREE.Bone();
    bone.position.set(x,y,z); parent.add(bone);
    return bone;
  };
  const body = joint(root,0,BY,0), neck = joint(body,0,.17,.56);
  const mane = joint(neck,0,.36,-.2), head = joint(neck,0,.74,.03);
  const ears = [-1,1].map(side => joint(head,side*.074,.11,-.031));
  const ribs = joint(body,0,0,0);
  const tail1 = joint(body,0,.2,-.8), tail2 = joint(tail1,0,-.4,0);
  const saddle = new THREE.Object3D(); saddle.position.set(0,.425,-.03); body.add(saddle);

  // Gait order: LH, LF, RH, RF (left is +X). solve2 positions the upper joints in root space.
  const legs: Leg[] = [];
  for (const side of [1,-1]) for (const front of [false,true]) {
    const l1 = front ? .5 : .52, upper = joint(root,0,0,0), lower = joint(upper,0,-l1,0);
    const hoof = joint(lower,0,-FETLOCK,0);
    legs.push({upper,lower,hoof,front,side,l1,l2:FETLOCK,z0:front?.445:-.565,
      joint:front ? new THREE.Vector3(side*.2,-.2,.47) : new THREE.Vector3(side*.215,-.16,-.5)});
  }
  const mesh = horseMesh({body,neck,mane,head,tail1,tail2,ears,ribs},legs,mat);
  cullSentry(mesh);
  root.add(mesh);
  const gait = new HorseGait();
  const rest = new Rng(gait.phase*0xffffffff);
  let lastParent: THREE.Object3D | null = null;
  let lastYaw = 0, glance = 0, hold = 0, look = 0, shift = 0;
  let left = .12, right = .82, effort = 0, breath = gait.phase*TAU;
  let carriage = 0, wGal = 0, wWalk = 1;
  let time = 0;
  let prevSpeed = 0, impulse = 0, landing = 0, descent = 0, gather = 0, rear = 0;
  let neckLag = 0, neckVel = 0, tailA = 0.4, tailV = 0, tail2A = 0, tail2V = 0, maneA = 0, maneV = 0, maneS = 0, maneSV = 0;
  let lastBob = 0, lastBobV = 0, airK = 0, yaw = 0, started = false;

  const rig: HorseRig & { stats: { meshes: number; tris: number } } = {
    root, saddle, materials: [mat], stats: { meshes: 1, tris: mesh.geometry.index!.count/3 },
    update(dt: number, pose: HorsePose) {
      time += dt;
      const v = Math.max(0, pose.speed);
      gait.update(dt,v,root.rotation.x);
      const { phase, motion:moveK } = gait;
      // A fence can cut travel to zero in one frame. Finish the current
      // weight transfer as motion fades instead of snapping to a walking pose.
      wGal = clamp(gait.gallop,wGal-8*dt,wGal+8*dt);
      wWalk = clamp(gait.walk,wWalk-8*dt,wWalk+8*dt);
      const wTrot = 1-wGal-wWalk;
      saddle.userData.gaitPhase = phase;
      // The controller drops grounded for the gather while vy is still zero.
      const loading = !pose.grounded && pose.vy === 0 && airK < .1;
      gather = damp(gather, loading ? 1 : 0, 22, dt);
      if (!pose.grounded) descent = Math.max(descent,-pose.vy);
      else if (descent > 0) {
        landing = smooth(2,10,descent);
        descent = 0;
      }
      landing = damp(landing,0,8,dt);
      airK = damp(airK, pose.grounded || loading ? 0 : 1, pose.grounded ? 28 : 14, dt);
      rear = damp(rear,clamp01(pose.rear),16,dt);
      const up = clamp(pose.vy / 7, -1, 1);
      impulse = damp(impulse,clamp((v-prevSpeed)/Math.max(dt,.001),-12,7),7,dt);

      const step = TAU*phase, ground = (1-airK)*(1-rear)*moveK;
      // Hind pair loads first. The chest drops as the lead fore takes weight,
      // then both ends rise into suspension and the rider posts on the rebound.
      const bob = ground * (-.017*wWalk*Math.cos(2*step-.7)
        - .033*wTrot*Math.cos(2*step-1.96) + .069*wGal*Math.cos(step+.77));
      const pitchGait = ground * (.016*wWalk*Math.sin(2*step) + .012*wTrot*Math.sin(2*step)
        - .105*wGal*Math.cos(step-1.08));

      // In the paddock the controller turns the horse toward an approaching
      // visitor. Ignore the jump in local yaw when changing parents.
      const rate = dt > 0 && root.parent === lastParent ? angleDiff(lastYaw,root.rotation.y)/dt : 0;
      lastParent = root.parent;
      lastYaw = root.rotation.y;
      if (v > .1 || !pose.grounded || rear > .05) {
        glance = 0; hold = 0;
      } else if (Math.abs(rate) > .04 && Math.abs(rate) < 2) {
        glance = clamp(rate*3,-1,1); hold = .6;
      } else if (!hold) {
        hold = rest.range(2,5);
      } else if ((hold -= dt) <= 0) {
        glance = glance ? 0 : rest.sign()*rest.range(.68,1);
        hold = glance ? rest.range(1,2.4) : rest.range(3,7);
      }
      // Lead with the near ear, then the poll, then settle over that side.
      // Keep the other ear on the road. On pulling up, listen back to the rider.
      effort = damp(effort,smooth(2,11,v),v > 6 ? 1.6 : .48,dt);
      const quiet = (1-moveK)*(1-rear)*(1-airK);
      const alert = clamp01(Math.max(loading ? 1 : gather+airK,landing,smooth(0,.32,rear)));
      const aim = clamp(glance-pose.turn,-1,1);
      const ease = quiet*(1-Math.abs(aim));
      left = damp(left,lerp(.12*ease+1.24*Math.max(0,aim),-.12,alert),15,dt);
      right = damp(right,lerp((.82+1.12*effort)*ease+1.24*Math.max(0,-aim),-.06,alert),11,dt);
      ears[0].quaternion.setFromAxisAngle(earAxis,-right);
      ears[1].quaternion.setFromAxisAngle(earAxis,left);
      look = damp(look,glance,4,dt);
      shift = damp(shift,look*.029,2.6,dt);
      breath += dt*(1.4+1.9*effort);
      const breathe = Math.sin(breath)*(.005+.005*effort)*quiet;
      ribs.scale.set(1+4*breathe,1+7*breathe,1);

      const pitch = pitchGait - impulse*.004 + airK*(-up*.27-.04) - rear*.95 + landing*.105;
      const roll = pose.turn*.125*smooth(1,8,v) + .027*wWalk*ground*Math.sin(step);
      yaw = damp(yaw, -pose.turn * .08, 6, dt);
      _e.set(pitch, yaw, roll, 'YXZ'); _bq.setFromEuler(_e);
      // Centre normal motion between the shoulders and hips. Move the pivot
      // back to the hips for a rear to keep both hind feet bearing weight.
      const pv = _a.set(0, -.16, -.5*rear);
      _t.copy(pv).applyQuaternion(_bq);
      body.quaternion.copy(_bq);
      saddle.userData.pitch = pitch;
      const compression = ground*(.044+.034*wGal)+rear*.075+gather*.105+landing*.11;
      body.position.set(pv.x-_t.x+shift*quiet, BY+bob+breathe+pv.y-_t.y-compression, pv.z-_t.z);
      // secondary motion from vertical acceleration
      const bobV = dt > 1e-5 ? (bob - lastBob) / dt : 0, bobA = dt > 1e-5 ? clamp((bobV - lastBobV) / dt, -40, 40) : 0;
      // Bound spring integration even after a long frame or a distant NPC tick.
      if (!started) { started = true; } else {
        const steps = Math.ceil(Math.min(dt,.15)*60);
        for (let i=0;i<steps;i++) {
          const h = Math.min(dt,.15)/steps;
          neckVel += (-neckLag * 60 - neckVel * 9 + bobA * 0.05) * h; neckLag += neckVel * h;
          const tailTarget = 0.3 + smooth(1, 10, v) * 0.8 + airK * 0.3 + rear * 0.5;
          tailV += ((tailTarget - tailA) * 40 - tailV * 6 - bobA * 0.06) * h; tailA += tailV * h;
          tail2V += ((-tail2A) * 30 - tail2V * 4 - tailV * 6 + bobA * 0.08) * h; tail2A += tail2V * h;
          maneV += ((-maneA) * 50 - maneV * 6 + bobA * 0.035 - pitchGait * 3) * h; maneA += maneV * h;
          maneSV += ((-pose.turn * 0.26 - maneS) * 40 - maneSV * 5) * h; maneS += maneSV * h;
        }
      }
      lastBob = bob; lastBobV = bobV;
      const nod = (Math.sin(2*step+.6)*.05*wWalk + Math.sin(2*step)*.02*wTrot
        + Math.sin(step-TAU*.3)*.1*wGal)*ground;
      // Carry the neck through sudden changes of speed and chest pitch.
      // Keep the walking nod and gallop beats in phase with the planted feet.
      const load = (pitch-pitchGait)*.95+gather*.07;
      carriage = damp(carriage,.32*wGal*moveK-.35*rear+.15*airK+load,13,dt);
      const relax = quiet*(.06+.08*effort-.09*Math.abs(look))-breathe*3;
      neck.rotation.set(.72+carriage-load+nod-.7*pitchGait+clamp(neckLag,-.2,.2)+relax,
        -.32*pose.turn+.16*look,0,'YXZ');
      head.rotation.set(.08-.8*nod-.18*wGal*moveK+.5*rear+quiet*Math.sin(time*.9+1)*.04,
        -.2*pose.turn+.13*look,0,'YXZ');
      const wind = smooth(2,12,v);
      mane.rotation.set(clamp(maneA,-.15,.15)-wind*.14,0,
        clamp(maneS,-.19,.19)+Math.sin(time*9+1)*.058*wind);
      const swish = Math.sin(time*2.9)*Math.pow(Math.max(0,Math.cos(time*1.1)),6)*(1-moveK);
      tail1.rotation.set(clamp(tailA,.16,1.4),Math.sin(step)*.13*moveK+pose.turn*.31,
        .09*Math.sin(time*1.4)+.24*swish,'YXZ');
      tail2.rotation.set(clamp(tail2A,-.65,.65)-.18-wind*.25+.08*Math.sin(step-.8)*moveK,
        Math.sin(step-.9)*.31*moveK,.18*Math.sin(time*1.4-.8)+.36*swish+.13*Math.sin(step-1.7)*wind,'YXZ');

      for (let i=0;i<4;i++) {
        const lg = legs[i];
        const {z,y,arc} = gait.feet[i];
        const twist = pose.turn*1.5*z/Math.max(v,2);
        const x0 = lg.side*(lg.front ? .18 : .211+.024*arc);
        _t.set(x0-twist*(lg.z0+z*.5),y+.52-FETLOCK,lg.z0+z+twist*x0);
        _a.copy(lg.joint).applyQuaternion(body.quaternion).add(body.position);
        // Let the scapula glide over the ribs on extension. The opening
        // in the barrel stays fixed while the weighted muscle rows follow.
        _a.z += z*ground*(lg.front ? .26 : .16);
        let curl = gait.feet[i].curl;
        if (airK > .001) {
          // Extend the forefeet before impact. Keep the hind pair trailing on
          // takeoff and bring them under the pelvis as the back rounds.
          const reach = smooth(-.4,1,-up);
          const ty = lg.front ? -.34-.45*reach : -.65+.23*reach;
          const tz = lg.front ? .09+.17*reach : -.48+.56*reach;
          _pole.set(0,ty,tz).applyQuaternion(body.quaternion).add(_a);
          _t.lerp(_pole,airK);
          curl = lerp(curl,lg.front ? 1.15*(1-reach) : .78,airK);
        }
        if (rear > .001 && lg.front) {
          const paw = Math.sin(time*9+(lg.side>0 ? 0 : 2.2));
          const raised = smooth(.015,.46,rear);
          _pole.set(0,-.39+paw*.115,.32+paw*.1).applyQuaternion(body.quaternion).add(_a);
          _t.lerp(_pole,raised);
          curl = lerp(curl,.9+paw*.24,raised);
        }
        _pole.set(0,lg.front ? .1 : .25,lg.front ? 1 : -1).applyQuaternion(body.quaternion);
        solve2(_a,_t,_pole,lg.l1,lg.l2,_q1,_q2);
        lg.upper.position.copy(_a);
        lg.upper.quaternion.copy(_q1);
        lg.lower.quaternion.copy(_q3.copy(_q1).invert()).multiply(_q2);
        // solve2 softens extension. Recover the last bit of reach through
        // the whole limb without changing the shape or angle of the shoe.
        _pole.set(0,-lg.l1,0).applyQuaternion(_q1);
        _a.sub(_t);
        _t.set(0,-lg.l2,0).applyQuaternion(_q2).add(_pole);
        const length = Math.min(1.18,_a.length()/_t.length());
        lg.upper.scale.setScalar(length);
        lg.hoof.scale.setScalar(1/length);
        _e.set(lg.front ? curl : -curl,(lg.front ? 0 : PI)-twist,0,'YXZ');
        lg.hoof.quaternion.copy(_q2).invert().multiply(_q3.setFromEuler(_e));
      }
      prevSpeed = v;
    },
  };
  rig.update(0, { time: 0, speed: 0, vy: 0, grounded: true, turn: 0, rear: 0 });
  return rig;
}

export function makeHoverboard(): HoverboardRig & { stats: { meshes: number; tris: number } } {
  // art/mounts/board.py: one mesh. The lift pods are slot `glow`, the tail light `glow2`.
  const inst = instantiate('board', { steel: 0xb4bcc5, dark: 0x2a2e35, rubber: 0x1e2024, glow: 0x88a8a4, glow2: 0xb67b58 }, undefined, 1.6);
  const root = new THREE.Group();
  root.add(inst.root);
  const mat = inst.material;
  let time = 0, k = 0;
  return {
    root, materials: [mat], stats: { meshes: 1, tris: inst.tris },
    update(dt: number, thrust: number) {
      time += dt;
      k = damp(k, clamp01(thrust), 10, dt);
      mat.emitMul.value = 0.35 + k * 0.75 + Math.sin(time * (7 + k * 16)) * (0.05 + k * 0.12);
    },
  };
}
