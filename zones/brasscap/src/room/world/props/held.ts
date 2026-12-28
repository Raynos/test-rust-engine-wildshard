// The winch Sam works in the Mother Lode and the rope of the mission's bell: things a scene puts hands on, so they
// move and have grips (grip_r, grip_l: Motion's anim.grip). Where they stand and where the hands go: hands-on.ts.
import * as THREE from 'three';
import { MeshBuilder } from '../../chars/build.ts';
import type { Dresser } from '../dress.ts';
import { MISSION } from '../mission.ts';
import { BELL_ROPE, SAM_WINCH, WINCH, winchPlace } from './hands-on.ts';
import { Part, grip, partMaterial } from './part.ts';
import { lanternBody, made } from './town.ts';

const IRON = 0x2f2c2a;
const HEMP = 0x9a8a70;
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();

export abstract class Held extends THREE.Group {
  readonly gripR: THREE.Object3D;
  readonly gripL: THREE.Object3D;

  constructor(name: string, r: THREE.Object3D, l: THREE.Object3D) {
    super();
    this.name = name;
    this.gripR = r;
    this.gripL = l;
  }

  /** Everything at the level its distance from the lens asks for (`reach`: how far a level goes, against the phone's). */
  abstract see(lens: THREE.Vector3, reach: number): void;
}

// ------------------------------------------------------------------ the winch

/** Its stand, which does not move, and what stops a body. */
export function winchStand(d: Dresser, at = SAM_WINCH): void {
  const p = winchPlace(at);
  d.place(
    p.x,
    p.z,
    p.yaw,
    (m) => {
      // a lamp to work by, on an iron crook at the far end: nothing else lights this corner of the cavern
      const [lx, ly, lz] = [0.98, 1.5, -0.3];
      m.rod([0.7, 0.5, lz], [0.7, 1.78, lz], 0.016, 0.014, 5, IRON, 0.4);
      m.rod([0.7, 1.78, lz], [0.84, 1.9, lz], 0.014, 0.013, 5, IRON, 0.4);
      m.rod([0.84, 1.9, lz], [lx, 1.86, lz], 0.013, 0.011, 5, IRON, 0.4);
      lanternBody(m, lx, ly, lz, true, 0.02, 1, [3.2, 1.7, 0.6]);
      d.lamps.push({ pos: m.xf(lx, ly, lz), color: 0xffa050, radius: 7, flicker: 0.08, haloScale: 1 / 3 });
      if (made(m, 'winch', 0, 0, 0, 0)) return;
      m.box(0.05, 0.28, 0, 1.6, 0.56, 1.06, 0x6e5a54, 0.05);
      for (const sx of [-1, 1]) m.box(sx * 0.52, 0.88, 0, 0.11, 0.64, 0.5, IRON, 0.3);
    },
    p.y,
  );
  d.solid(p.x, p.z, p.yaw, p.y, 0.05, 0.75, 0, 0.8, 0.75, 0.5);
}

/** What turns on it: the drum, and the bar in both hands. `turn` is how far it has been wound, radians (WINCH.rest: at rest). */
export class WinchDrum extends Held {
  private readonly part = new Part('winch_drum', [8, 26, 90], (m) => {
    m.rod([-0.33, 0, 0], [0.33, 0, 0], 0.27, 0.27, 12, 0x7e766c, 0.3);
    m.rod([-0.76, 0, 0], [0.76, 0, 0], 0.05, 0.05, 6, IRON, 0.4);
    m.rod([-0.74, WINCH.bar.y, WINCH.bar.z], [-1.32, WINCH.bar.y, WINCH.bar.z], 0.02, 0.02, 6, 0x9a7648, 0.2);
  });

  constructor(at = SAM_WINCH) {
    const { y, z } = WINCH.bar;
    super('winch', grip('r', -WINCH.hold - WINCH.hand, y, z), grip('l', -WINCH.hold + WINCH.hand, y, z));
    for (const g of [this.gripR, this.gripL]) {
      g.rotation.z = Math.PI / 2;
      this.part.add(g);
    }
    const p = winchPlace(at);
    this.position.set(p.x, p.y + WINCH.shaft, p.z);
    this.rotation.y = p.yaw;
    this.add(this.part);
    this.turn = WINCH.rest;
  }

  get turn(): number {
    return this.part.rotation.x;
  }
  set turn(a: number) {
    this.part.rotation.x = a;
  }

  see(lens: THREE.Vector3, reach: number): void {
    this.part.see(lens.distanceTo(this.position) / reach);
  }
}

// ------------------------------------------------------------------ the bell rope

/** Where it hangs, north of the altar and a hand clear of its gilt beam's end, and where it goes through the wall to the tower. */
const HANGS = new THREE.Vector3(101.5, MISSION.top + 0.36 + BELL_ROPE.rest, 216.18);
const THROUGH = new THREE.Vector3(101.7, MISSION.top + 8.6, 216.18);

/** Its origin is the middle of the hold: put it where the hands are and the rest of it follows, up to the wall. */
export class BellRope extends Held {
  private readonly part = new Part('bell_rope', [6, 18, 60], (m) => {
    m.rod([0, BELL_ROPE.end, 0], [0, BELL_ROPE.top, 0], 0.02, 0.02, 5, HEMP, 0);
  });
  private readonly line: THREE.Mesh;

  constructor() {
    super('bell_rope', grip('r', 0, -BELL_ROPE.hand, 0), grip('l', 0, BELL_ROPE.hand, 0));
    const m = new MeshBuilder();
    m.rod([0, 0, 0], [0, 1, 0], 0.02, 0.02, 5, HEMP, 0);
    this.line = new THREE.Mesh(m.geometry(), partMaterial());
    this.line.position.y = BELL_ROPE.top - 0.02;
    this.add(this.part, this.line, this.gripR, this.gripL);
    this.position.copy(HANGS);
    this.see(HANGS, 1);
  }

  /** Back to where it hangs by itself. */
  hang(): void {
    this.position.copy(HANGS);
  }

  see(lens: THREE.Vector3, reach: number): void {
    const d = lens.distanceTo(this.position) / reach;
    this.part.see(d);
    this.line.visible = d < 60;
    if (!this.line.visible) return;
    // straight from the hold to the hole in the wall
    _v.subVectors(THROUGH, this.position);
    const far = _v.length();
    this.quaternion.setFromUnitVectors(UP, _v.divideScalar(far));
    this.line.scale.y = Math.max(0.01, far - BELL_ROPE.top + 0.02);
  }
}
