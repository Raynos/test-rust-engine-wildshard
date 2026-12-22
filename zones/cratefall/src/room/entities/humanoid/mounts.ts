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
import { clamp, clamp01, damp, lerp, smooth } from '../../core/util.ts';
import { Geo } from '../../gfx/geo.ts';
import { instantiate } from '../../gfx/models.ts';
import { rigidSkin } from './rigid.ts';
import type { RigidPart } from './rigid.ts';
import { T } from '../../gfx/textures.ts';
import { horseCycleHz } from './anim.ts';
import { addHorseBody, addHorseHead, addHorseLowerLeg, addHorseMane, addHorseTail, addSaddlePad, bindHorseSkin, horseMaterial } from './horse-art.ts';
import { solve2 } from './ik.ts';
import { cbox } from './shapes.ts';
import type { HorsePose, HorseRig, HoverboardRig } from './types.ts';

const PI = Math.PI, TAU = PI * 2;
const LEATHER = 0x503b2d;
const frac = (v: number) => v - Math.floor(v);

const _a = new THREE.Vector3(), _t = new THREE.Vector3(), _pole = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _bq = new THREE.Quaternion(), _e = new THREE.Euler();

interface Leg { upper: THREE.Bone; lower: THREE.Bone; joint: THREE.Vector3; l1: number; l2: number; front: boolean; side: number; z0: number }

interface HorseBones {
  body: THREE.Bone; neck: THREE.Bone; mane: THREE.Bone; head: THREE.Bone;
  tail1: THREE.Bone; tail2: THREE.Bone;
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
  const joints = [body,neck,mane,head,tail1,tail2,...legs.flatMap(leg => [leg.upper,leg.lower])];
  if (horseShape) {
    const mesh = new THREE.SkinnedMesh(horseShape.geometry,mat);
    const skeleton = new THREE.Skeleton(horseShape.order.map(i => joints[i]), horseShape.inverses.map(m => m.clone()));
    mesh.bind(skeleton,new THREE.Matrix4());
    mesh.boundingSphere = horseBounds.clone();
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
  const parts: RigidPart[] = [];
  const add = (g: Geo, parent: THREE.Bone) => parts.push({geo:g.build(),node:parent});
  const G = () => new Geo().uvScale(1.6);
  const bg = G();
  const legSkin = addHorseBody(bg);
  // blanket, girth, saddle
  addSaddlePad(bg);
  bg.sphere(0.23, 8, 4, { at: [0, 0.345, -0.03], scale: [0.95, 0.36, 1.25], color: LEATHER, layer: T.FLAT });
  bg.sphere(0.075, 6, 4, { at: [0, 0.43, 0.22], scale: [1, 1.1, 0.8], color: 0x624735, layer: T.FLAT });
  bg.sphere(0.15, 6, 4, { at: [0, 0.41, -0.27], scale: [1.25, 0.6, 0.45], color: 0x624735, layer: T.FLAT });
  // Soft panniers and a rolled wool blanket secured behind the cantle.
  for (const k of [-1, 1]) {
    cbox(bg, 0.12, 0.27, 0.32, 0.03, { at: [k * 0.375, 0.07, -0.4], rot: [0, 0, k * -0.14], color: 0x75634c, layer: T.CANVAS, uvScale: .9 });
    cbox(bg, 0.13, 0.09, 0.33, 0.025, { at: [k * 0.37, 0.19, -0.4], rot: [0, 0, k * -0.14], color: LEATHER, layer: T.FLAT });
    bg.box(0.02, 0.05, 0.05, { at: [k * 0.44, 0.13, -0.4], color: 0xa08762, layer: T.METAL });
  }
  bg.cyl(0.085, 0.085, 0.56, 8, { at: [0, 0.41, -0.44], rot: [0, 0, PI / 2], color: 0x686c5e, layer: T.CANVAS });
  bg.cyl(0.089, 0.089, 0.03, 8, { at: [0.14, 0.41, -0.44], rot: [0, 0, PI / 2], color: LEATHER, layer: T.FLAT });
  bg.cyl(0.089, 0.089, 0.03, 8, { at: [-0.14, 0.41, -0.44], rot: [0, 0, PI / 2], color: LEATHER, layer: T.FLAT });
  for (const side of [-1,1]) {
    const x=side*.365;
    bg.tube([[x,-.060,.06],[x,-.073,.024],[x,-.15,-.008],[x,-.165,.009],
      [x,-.165,.112],[x,-.15,.127],[x,-.075,.095],[x,-.06,.06]],.008,6,{color:0x766e5e,layer:T.METAL});
  }
  add(bg, body);
  const mg = G(); addHorseMane(mg); add(mg,mane);
  const hg = G(); addHorseHead(hg); add(hg,head);
  const tg = G();
  const tailFirst = parts.reduce((n,p) => n+p.geo.getAttribute('position').count,0);
  const tailRows = addHorseTail(tg,tailFirst);
  add(tg,tail1);
  for (const leg of legs) {
    const lg = G();
    addHorseLowerLeg(lg,leg.front,leg.side);
    add(lg,leg.lower);
  }
  const mesh = rigidSkin(parts,mat,horseBounds.clone());
  bindHorseSkin(mesh,body,legs,neck,legSkin,tail1,tail2,tailRows);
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
  const tail1 = joint(body,0,.2,-.8), tail2 = joint(tail1,0,-.4,0);
  const saddle = new THREE.Object3D(); saddle.position.set(0,.425,-.03); body.add(saddle);

  // Gait order: LH, LF, RH, RF (left is +X). solve2 positions the upper joints in root space.
  const legs: Leg[] = [];
  for (const side of [1,-1]) for (const front of [false,true]) {
    const l1 = front ? .5 : .52, upper = joint(root,0,0,0), lower = joint(upper,0,-l1,0);
    legs.push({upper,lower,front,side,l1,l2:.52,z0:front?.47:-.58,
      joint:front ? new THREE.Vector3(side*.2,-.2,.47) : new THREE.Vector3(side*.215,-.16,-.5)});
  }
  const mesh = horseMesh({body,neck,mane,head,tail1,tail2},legs,mat);
  root.add(mesh);
  // gait footfall offsets [LH, LF, RH, RF]
  const WALK = [0, 0.25, 0.5, 0.75], TROT = [0, 0.5, 0.5, 1.0], GALLOP = [0, 0.42, 0.12, 0.56];
  let phase = Math.random(), time = 0;
  let neckLag = 0, neckVel = 0, tailA = 0.4, tailV = 0, tail2A = 0, tail2V = 0, maneA = 0, maneV = 0, maneS = 0, maneSV = 0;
  let lastBob = 0, lastBobV = 0, airK = 0, yaw = 0, started = false, moveK = 0;

  const rig: HorseRig & { stats: { meshes: number; tris: number } } = {
    root, saddle, materials: [mat], stats: { meshes: 1, tris: mesh.geometry.index!.count/3 },
    update(dt: number, pose: HorsePose) {
      time += dt;
      const v = Math.max(0, pose.speed);
      phase = frac(phase + horseCycleHz(v) * dt);
      saddle.userData.gaitPhase = phase;
      const wGal = smooth(7, 9.5, v), wWalk = 1 - smooth(2.2, 3.8, v), wTrot = Math.max(0, 1 - wGal - wWalk);
      moveK = damp(moveK, smooth(0.05, 0.8, v), 8, dt);
      airK = damp(airK, pose.grounded ? 0 : 1, pose.grounded ? 14 : 10, dt);
      const rear = clamp01(pose.rear);
      const up = clamp(pose.vy / 6, -1, 1);
      const duty = 0.62 * wWalk + 0.46 * wTrot + 0.27 * wGal;
      const cyc = lerp(lerp(1.7, 2.9, smooth(1.5, 4.5, v)), 5.6, smooth(6, 11, v));
      const stride = Math.min(duty * cyc, 1.05) * moveK;
      const lift = (0.12 * wWalk + 0.2 * wTrot + 0.3 * wGal) * moveK;
      const c1 = Math.cos(TAU * phase), s1 = Math.sin(TAU * phase);
      // body bob / pitch per gait
      const bobWalk = Math.cos(2 * TAU * phase) * 0.012;
      const bobTrot = -Math.cos(2 * TAU * (phase - 0.2)) * 0.04;
      const bobGal = Math.cos(TAU * (phase - 0.9)) * 0.09 - 0.03;
      const bob = (bobWalk * wWalk + bobTrot * wTrot + bobGal * wGal) * moveK;
      const pitchGait = (-Math.cos(TAU * (phase - 0.14)) * 0.1 * wGal + Math.sin(2 * TAU * phase) * 0.012 * wTrot) * moveK;
      const breathe = Math.sin(time * 1.4) * 0.006 * (1 - moveK);
      const pitch = pitchGait + airK * (-up * 0.3 - 0.04) - rear * 0.95;
      const roll = pose.turn * 0.13 * smooth(1, 8, v);
      yaw = damp(yaw, -pose.turn * 0.1, 6, dt);
      // rearing pivots about the hind hips
      _e.set(pitch, yaw, roll, 'YXZ'); _bq.setFromEuler(_e);
      const pv = _a.set(0, -0.16, -0.5);
      _t.copy(pv).applyQuaternion(_bq);
      body.quaternion.copy(_bq);
      saddle.userData.pitch = pitch; // riders lean against it
      body.position.set(pv.x - _t.x, BY + bob + breathe + pv.y - _t.y - rear * 0.06 - wGal * 0.04 * moveK, pv.z - _t.z);
      // secondary motion from vertical acceleration
      const bobV = dt > 1e-5 ? (bob - lastBob) / dt : 0, bobA = dt > 1e-5 ? clamp((bobV - lastBobV) / dt, -40, 40) : 0;
      if (!started) { started = true; } else {
        neckVel += (-neckLag * 60 - neckVel * 9 + bobA * 0.05) * dt; neckLag += neckVel * dt;
        const tailTarget = 0.3 + smooth(1, 10, v) * 0.8 + airK * 0.3 + rear * 0.5;
        tailV += ((tailTarget - tailA) * 40 - tailV * 6 - bobA * 0.06) * dt; tailA += tailV * dt;
        tail2V += ((-tail2A) * 30 - tail2V * 4 - tailV * 6 + bobA * 0.08) * dt; tail2A += tail2V * dt;
        maneV += ((-maneA) * 50 - maneV * 6 + bobA * 0.035 - pitchGait * 3) * dt; maneA += maneV * dt;
        maneSV += ((-pose.turn * 0.5 - maneS) * 40 - maneSV * 5) * dt; maneS += maneSV * dt;
      }
      lastBob = bob; lastBobV = bobV;
      const nod = (Math.sin(2 * TAU * phase + 0.6) * 0.05 * wWalk + Math.sin(2 * TAU * phase) * 0.02 * wTrot + Math.sin(TAU * (phase - 0.3)) * 0.1 * wGal) * moveK;
      const idleLook = (1 - moveK) * Math.sin(time * 0.43) * 0.12;
      neck.rotation.set(0.72 + wGal * moveK * 0.32 + nod - pitchGait * 0.7 + clamp(neckLag, -0.2, 0.2) - rear * 0.35 + airK * 0.15 + (1 - moveK) * Math.sin(time * 0.7) * 0.03, -pose.turn * 0.32 + idleLook, 0, 'YXZ');
      head.rotation.set(0.08 - nod * 0.8 - wGal * moveK * 0.18 + rear * 0.5 + (1 - moveK) * Math.sin(time * 0.9 + 1) * 0.04, -pose.turn * 0.2 + idleLook * 0.8, 0, 'YXZ');
      mane.rotation.set(clamp(maneA, -0.5, 0.5) - smooth(3, 11, v) * 0.22, 0, clamp(maneS, -0.5, 0.5) + Math.sin(time * 7 + 1) * 0.03 * smooth(2, 9, v));
      tail1.rotation.set(clamp(tailA, 0.1, 1.5), Math.sin(time * 1.3) * 0.12 * (1 - moveK) + Math.sin(TAU * phase) * 0.12 * moveK + pose.turn * 0.3, 0, 'YXZ');
      tail2.rotation.set(clamp(tail2A, -0.9, 0.9) - 0.22 - smooth(1, 10, v) * 0.25, Math.sin(time * 1.3 - 0.8) * 0.2 * (1 - moveK) + Math.sin(TAU * phase - 0.9) * 0.22 * moveK, 0, 'YXZ');

      // legs
      for (let i = 0; i < 4; i++) {
        const lg = legs[i];
        const off = WALK[i] * wWalk + TROT[i] * wTrot + GALLOP[i] * wGal;
        const p = frac(phase + off);
        let z: number, y: number;
        if (p < duty) { z = stride * (0.5 - p / duty); y = 0; }
        else { const u = (p - duty) / (1 - duty), eu = u * u * (3 - 2 * u); z = stride * (-0.5 + eu); y = lift * Math.sin(PI * u) * (lg.front ? 1.15 : 1); }
        const jz = lg.z0 + (lg.front ? 0.02 : 0.03) * wGal;
        _t.set(lg.side * (lg.front ? 0.19 : 0.2), y, jz + z + (lg.front ? 0.06 : -0.02) * moveK);
        _a.copy(lg.joint).applyQuaternion(body.quaternion).add(body.position);
        if (airK > 0.001) {
          // jump: forelegs tuck under the chest, hind legs stretch out behind then gather
          const tx = lg.side * 0.18, gather = clamp01(0.5 - up * 0.5);
          const ty = lg.front ? -0.5 + up * 0.12 : -0.72 + gather * 0.25, tz = lg.front ? 0.22 - gather * 0.1 : -0.42 + gather * 0.3;
          _pole.set(tx, ty, tz).applyQuaternion(body.quaternion).add(_a);
          _pole.x = _a.x + (tx - lg.joint.x);
          _t.lerp(_pole, airK);
        }
        if (rear > 0.001 && lg.front) {
          const paw = Math.sin(time * 9 + (lg.side > 0 ? 0 : 2.2));
          _pole.set(lg.joint.x * 0.9, -0.42 + paw * 0.14, 0.42 + paw * 0.1).applyQuaternion(body.quaternion).add(_a);
          _t.lerp(_pole, smooth(0.05, 0.5, rear));
        }
        // front knees fold forward, hocks backward
        _pole.set(0, lg.front ? 0.1 : 0.25, lg.front ? 1 : -1).applyQuaternion(body.quaternion);
        solve2(_a, _t, _pole, lg.l1, lg.l2, _q1, _q2);
        lg.upper.position.copy(_a);
        lg.upper.quaternion.copy(_q1);
        lg.lower.quaternion.copy(_q3.copy(_q1).invert()).multiply(_q2);
      }
      void c1; void s1;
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
