// The two objects Maren handles in the Stillwater debrief, and what remains at the lodge.
import * as THREE from 'three';
import { revolverGeometry } from '../../cuts/people.ts';
import type { HandAim } from '../../cuts/types.ts';
import { smoothstep } from '../core/noise.ts';
import type { Avatar, AvatarPose } from '../../cuts/types.ts';
import { Kit, kitHold, bakeLampLight } from './kit.ts';
import { SITE_YAW } from './plan.ts';

/** A hand-sized cutting from the split crown of the root (actors.ts).
 *  The palm runs down -y at rest, with the thumb on the +z side. */
function cutting(): THREE.Group {
  const k = new Kit(0, 0, 0, 0);
  kitHold(() => {
    k.limb('bark', [[-0.01,-0.06,-0.09,0.028], [0.03,-0.085,0,0.037], [0.05,-0.08,0.09,0.046], [0.02,-0.1,0.18,0.032], [0.055,-0.1,0.25,0.022]], { seg: 10, gnarl: 0.2 });
    k.limb('bark', [[0.045,-0.08,0.085,0.027], [0.11,-0.11,0.12,0.013], [0.155,-0.12,0.18,0.004]], { seg: 6 });
    k.limb('molten', [[0.014,-0.094,-0.057,0.006], [0.055,-0.111,0.025,0.011], [0.045,-0.124,0.092,0.016], [0.006,-0.125,0.17,0.011], [0.048,-0.12,0.248,0.005]], { seg: 6 });
    k.limb('ember', [[0.055,-0.12,0.095,0.012], [0.096,-0.123,0.115,0.005], [0.136,-0.12,0.15,0.001]], { seg: 4 });
    k.log('molten', 0.054,-0.1,0.249, 0.055,-0.1,0.252, 0.015, { seg: 8 });
  });
  const sample = k.finish(null, 'Heartpine cutting');
  bakeLampLight(sample, [{ x: 0.025, y: -0.158, z: 0.098, color: 0xffa04f, intensity: 2.6, dist: 0.17 }], { wrap: 0.55 });
  sample.scale.set(0.68, 0.68, 0.91);
  sample.position.y = -0.006;
  return sample;
}

function revolver(avatar: Avatar): THREE.Mesh {
  const gun = new THREE.Mesh(revolverGeometry(), avatar.person.mat);
  gun.name = 'Lodge revolver';
  // With the fingers forward, carry it crosswise by the barrel, grip towards the hunter.
  gun.rotation.set(Math.PI / 2, 1.68, Math.PI / 2, 'XZY');
  gun.rotateX(-0.20);
  gun.position.set(-0.026, -0.076, 0.01).sub(new THREE.Vector3(0, 0.052, 0.116).applyQuaternion(gun.quaternion));
  return gun;
}

const wrist = (side: number): HandAim => ({
  p: new THREE.Vector3(), q: new THREE.Quaternion(), pole: new THREE.Vector3(0.75 * side, -0.8, 0),
  k: 0, curl: 1.08,
});

export class WardenHandoff {
  private root?: THREE.Group;
  private gun?: THREE.Mesh;
  private readonly hands = [wrist(1), wrist(-1)];
  private readonly angle = new THREE.Euler();
  private readonly light = new THREE.Vector3();
  private inspect = 0;
  private offer = 0;
  private readonly receiving = wrist(1);
  private readonly grip = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly angleQ = new THREE.Quaternion();
  private readonly world = new THREE.Vector3();
  private readonly contact = new THREE.Vector3();
  private readonly contactQ = new THREE.Quaternion();
  private readonly ready = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  private readonly tuck = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.52, -0.42, -0.12));
  private readonly rest = new THREE.Vector3(0.26, 0.99, 0.13);
  private readonly offset = new THREE.Vector3();
  private readonly centre = new THREE.Vector3();
  private passed = false;
  private step = 0;
  private meet = false;
  private readonly take = [this.receiving, null];
  /** Leave the ranger's right hand free. */
  get hunterHands() { return this.receiving.k > 0 ? this.take : undefined; }
  get framingExchange() { return this.inspect > 0 || this.offer > 0; }
  get detailFocus() { return this.meet ? this.centre : null; }

  /** Take a short step on the lodge floor. A rider, a hunter on the
   * stairs or someone looking down the sights gets the standing offer. */
  approach(feet: THREE.Vector3, hunter: Avatar | undefined, pose: AvatarPose, dt: number): void {
    const t = this.offer;
    if (!t && !this.step) return;
    const pos = hunter?.person.root.position;
    if (!pos || !t) this.meet = false;
    else if (t < 1.1) {
      const d = Math.hypot(pos.x - feet.x, pos.z - feet.z);
      this.meet = d > 0.98 && d < 2.18 && Math.abs(pos.y - feet.y) < 0.14;
      if (this.meet) this.offset.subVectors(pos, feet).setY(0).multiplyScalar(Math.max(0, d - 1.11) / d);
    }
    const was = this.step;
    this.step = this.meet ? smoothstep(1.2, 2.06, t) - smoothstep(3.38, 4.36, t) : Math.max(0, was - dt * 2);
    feet.addScaledVector(this.offset, this.step);
    if (pos && this.meet) this.centre.copy(feet).lerp(pos, 0.25 * this.step);
    if (dt && was !== this.step) {
      pose.speed = Math.abs(was - this.step) * this.offset.length() / dt;
      if (this.step < was) pose.moveYaw += Math.PI;
    }
  }

  /** After Maren's IK, solve the receiving wrist from the actual grip.
   * Transfer the very same mesh only if the fingers really got there. */
  receive(hunter?: Avatar): void {
    const gun = this.gun, t = this.offer, hand = this.receiving;
    if (!hunter || !this.meet || !gun || !gun.visible || t < 1.92 || t >= 4.72) {
      hand.k = 0;
      if (this.passed && gun) gun.visible = false;
      return;
    }
    const root = hunter.person.root;
    const palm = hunter.person.bone.handL;
    if (!this.passed) {
      this.turn.copy(root.quaternion).invert();
      hand.q.copy(this.turn).multiply(gun.getWorldQuaternion(this.angleQ)).multiply(this.ready);
      hand.p.copy(gun.getWorldPosition(this.grip)).sub(root.position).applyQuaternion(this.turn);
      hand.p.sub(this.grip.set(-0.022, -0.13, 0.034).applyQuaternion(hand.q));
      if (t >= 2.82) {
        const delta = this.grip.copy(hand.p).applyQuaternion(root.quaternion).add(root.position)
          .distanceTo(palm.getWorldPosition(this.world));
        if (delta < 0.045 && t < 3.12) {
          palm.attach(gun);
          this.passed = true;
        }
      }
    }
    hand.k = smoothstep(1.92, 2.64, t) * (1 - smoothstep(4.16, 4.72, t));
    hand.curl = 0.14 + 0.91 * smoothstep(2.57, 2.88, t);
    if (this.passed) {
      // Ease toward the belt after both hands have shared the weight.
      const lower = smoothstep(3.02, 4.13, t);
      hand.p.copy(this.contact).lerp(this.rest, lower);
      hand.q.copy(this.contactQ).slerp(this.tuck, lower);
      if (t >= 4.14) gun.visible = false;
    } else {
      this.contact.copy(hand.p);
      this.contactQ.copy(hand.q);
    }
  }
  private readonly glance = (b: Record<string, THREE.Bone>): void => {
    const study = this.hands[1].k * (1 - smoothstep(1.9, 3.2, this.inspect));
    b.head.rotation.x += 0.32 * study;
    const look = smoothstep(1.63, 2.28, this.offer) - smoothstep(3.05, 3.65, this.offer);
    b.head.rotation.x += 0.14 * look;
    b.head.rotation.y -= 0.12 * study;
    b.head.rotation.z -= 0.07 * study;
    for (const side of ['L','R']) {
      b['eye' + side].rotation.x += 0.14 * study + 0.11 * look;
      b['eye' + side].rotation.y -= 0.09 * study;
      b['lid' + side].rotation.x += 0.07 * study;
    }
  };

  /** After the arm solve, carry the reflected light with the split in the bark. */
  lightFace(avatar: Avatar): void {
    const u = avatar.person.u.uHeldLight.value;
    if (!this.root?.visible) { u.w = 0; return; }
    const p = this.light.set(0.035,-0.124,0.12).applyMatrix4(this.root.matrixWorld);
    u.set(p.x,p.y,p.z,0.82 * this.hands[1].k);
  }

  pose(avatar: Avatar, pose: AvatarPose, dt: number, talk: boolean, cue?: string, elapsed?: number): void {
    // The player can pause over an optional question between Amber and Heartpine.
    // Keep the specimen in her hand throughout that exchange, even with sound off.
    const offer = talk && cue === 'revolver';
    const inspect = talk && !offer && (cue === 'amber' || cue === 'heartpine' || this.inspect > 0 && !this.offer);
    const [left, right] = this.hands;
    if (!inspect && !offer && !right.k && !left.k && !this.passed) return;
    // Let one hand lower the cutting while the other retrieves the sidearm.
    if (inspect) this.inspect = cue==='amber' && elapsed!==undefined ? elapsed : this.inspect + dt;
    if (offer) this.offer = elapsed ?? this.offer + dt;
    right.k = inspect ? Math.min(1, right.k + dt * 1.9) : Math.max(0, right.k - dt * 2.6);
    left.k = offer ? Math.min(1, left.k + dt * 1.55) : Math.max(0, left.k - dt * 2.9);
    if (inspect) this.root ??= cutting();
    if (offer) this.gun ??= revolver(avatar);
    const bones = avatar.person.bone;
    if (this.root) {
      if (this.root.parent !== bones.handR) bones.handR.add(this.root);
      this.root.visible = right.k > 0.04;
    }
    if (this.passed && !offer && this.gun) {
      this.gun.visible = false;
      this.gun.removeFromParent();
      this.gun.geometry.dispose();
      this.gun = undefined;
      this.passed = false;
      this.meet = false;
    }
    if (this.gun && !this.passed) {
      if (this.gun.parent !== bones.handL) bones.handL.add(this.gun);
      this.gun.visible = left.k > 0.04;
    }
    const turn = smoothstep(0.68, 2.05, this.inspect) - 0.52 * smoothstep(2.4, 3.3, this.inspect);
    const reach = smoothstep(0.48, 1.12, this.offer);
    right.p.set(-0.14 + 0.08 * turn, 1.26 + 0.065 * turn, 0.315 + 0.025 * turn);
    // Stand the cutting upright, roll its seam into view, then tilt toward her.
    right.q.setFromEuler(this.angle.set(-Math.PI / 2, -0.43 + 0.77 * turn, -0.13 + 0.16 * turn, 'ZYX'));
    const present = this.meet ? smoothstep(1.12, 2.02, this.offer) : 0;
    left.p.set(0.16 - 0.07 * reach + 0.095 * present, 1.34 + 0.055 * reach + 0.04 * present, 0.26 + 0.23 * reach);
    // Turn the whole wrist so the little finger stays on this side of the barrel.
    left.q.setFromEuler(this.angle.set(-Math.PI / 2, 0.02 + 0.2 * reach, -Math.PI / 2 + 0.42 - 0.51 * reach, 'YZX'));
    if (this.passed) left.k *= 1 - smoothstep(3.04, 3.9, this.offer);
    left.curl = this.passed ? 1.32 - 1.17 * smoothstep(2.82, 3.1, this.offer) : 1.32;
    if (!right.k) this.inspect = 0;
    if (!offer) this.offer = 0;
    pose.hands = this.hands;
    pose.post = this.glance;
  }
}

/** Willem's field drawing, pinned to the tool board below the lodge lantern. */
export function trackSketch(pin: { x: number; y: number; z: number }): THREE.Mesh {
  const page = document.createElement('canvas');
  page.width = 512; page.height = 320;
  const c = page.getContext('2d')!;
  const paper = c.createRadialGradient(245, 150, 50, 230, 150, 320);
  paper.addColorStop(0, '#ffe8b2'); paper.addColorStop(0.84, '#ebca89'); paper.addColorStop(1, '#b38b53');
  c.fillStyle = paper;
  c.fillRect(0, 0, page.width, page.height);
  c.fillStyle = '#764b2024';
  for (let i = 0; i < 12000; i++) c.fillRect(256 + Math.sin(i * 9) * 256, 160 + Math.sin(i * 5.3) * 160, 1 + i % 4, 1);
  c.strokeStyle = '#472e20'; c.fillStyle = '#41271c86'; c.lineWidth = 2.5;
  const shade = (): void => {
    c.stroke(); c.fill(); c.save(); c.clip();
    c.beginPath();
    for (let i = -70; i < 120; i += 4) {
      c.moveTo(i + Math.sin(i), -46); c.lineTo(i - 46, 84 + 5 * Math.cos(i));
    }
    c.globalAlpha = 0.75; c.stroke(); c.restore();
  };
  const track = (x: number, y: number, size: number, angle: number): void => {
    c.save(); c.translate(x, y); c.scale(size, size); c.rotate(angle);
    c.beginPath(); c.moveTo(-50, 36);
    c.bezierCurveTo(-36, 8, -6, -10, 18, 2);
    c.bezierCurveTo(41, 15, 75, 60, 50, 69);
    c.bezierCurveTo(25, 80, 20, 62, -16, 70);
    c.bezierCurveTo(-53, 87, -69, 63, -50, 36);
    shade();
    for (const [tx, ty, a] of [[-68,-14,-0.48],[-25,-59,-0.22],[26,-62,0.25],[66,-18,0.5]]) {
      c.save(); c.translate(tx, ty); c.rotate(a);
      c.beginPath(); c.ellipse(0, 0, 19, 33, 0, 0, Math.PI * 2); shade();
      c.beginPath(); c.moveTo(-5, -39); c.lineTo(0, -60); c.lineTo(5, -38); c.fill();
      c.restore();
    }
    c.restore();
  };
  track(126, 173, 1.03, -0.15);
  track(306, 204, 0.41, 0.45);
  track(417, 131, 0.41, 0.62);
  c.fillStyle = '#39221a';
  c.font = 'italic 36px serif'; c.fillText('Stillwater', 262, 62);
  c.font = 'italic 34px serif'; c.fillText('Willem', 350, 282);
  for (const x of [18, 494]) {
    c.beginPath(); c.arc(x, 16, 8, 0, Math.PI * 2); c.fill(); c.stroke();
  }
  const map = new THREE.CanvasTexture(page);
  map.colorSpace = THREE.SRGBColorSpace;
  const sketch = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.28), new THREE.MeshStandardMaterial({ map }));
  sketch.name = 'Willem’s tracks';
  sketch.position.set(pin.x, pin.y, pin.z);
  sketch.rotation.set(0, SITE_YAW.lodge + Math.PI / 2, -0.032, 'YXZ');
  sketch.receiveShadow = true;
  return sketch;
}
