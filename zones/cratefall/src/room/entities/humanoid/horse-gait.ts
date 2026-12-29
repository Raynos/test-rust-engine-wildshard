import { clamp, clamp01, damp, smooth } from '../../core/util.ts';
import { horseCycleHz } from './anim.ts';

const TAU = 2*Math.PI;
const frac = (v: number) => v-Math.floor(v);
// Touchdown order in the rig is left hind, left fore, right hind, right fore.
const WALK = [0,.25,.5,.75], TROT = [0,.5,.5,1], GALLOP = [0,.42,.12,.56];

class Foot {
  phase = 0;
  z = 0;
  y = 0;
  curl = 0;
  arc = 0;
  release = 0;
  settle = 1;
  stopZ = 0;
  stopY = 0;

  /** Finish the airborne step first, then square up in diagonal pairs. */
  halt(dt: number, entering: boolean, diagonal: boolean) {
    if (entering) {
      this.settle = this.y > .01 ? 0 : diagonal ? -.78 : -.08;
      this.stopZ = this.z;
      this.stopY = this.y;
      this.release = 0;
    }
    this.settle = Math.min(1,this.settle+dt/.21);
    const remaining = 1-smooth(0,1,this.settle);
    this.z = this.stopZ*remaining;
    this.arc = Math.sin(Math.PI*clamp01(this.settle))*smooth(.01,.08,Math.abs(this.stopZ));
    this.y = this.stopY*remaining+.072*this.arc;
    this.curl *= remaining;
  }
}

/** Track each print separately from the rider's continuous posting phase.
 * The controller reports horizontal speed and tilts the whole root onto the
 * local ground plane. Travel along that plane is longer. */
export class HorseGait {
  phase = Math.random();
  walk = 1;
  trot = 0;
  gallop = 0;
  motion = 0;
  feet = [new Foot(),new Foot(),new Foot(),new Foot()];
  private lastDuty = 0;
  private lastCycle = 0;
  private stopped = true;

  update(dt: number, speed: number, slope: number) {
    const hz = horseCycleHz(speed);
    const advance = hz*dt/Math.max(.85,Math.cos(slope));
    const stopped = speed < .05;
    // Start with one diagonal supporting, the other ready to step through.
    if (this.stopped && !stopped && this.motion < .02) this.phase = .085;
    this.phase = frac(this.phase+advance);
    this.gallop = smooth(6.5,9.8,speed);
    this.walk = 1-smooth(2.2,3.8,speed);
    this.trot = 1-this.gallop-this.walk;
    this.motion = damp(this.motion,smooth(.04,.85,speed),13,dt);

    // Limit contact time as stride length grows, keeping the planted hoof
    // travelling backwards at ground speed even at full gallop.
    const cycle = hz > 0 ? speed/hz : 1.7;
    const span = Math.min(cycle*(.61*this.walk+.44*this.trot+.25*this.gallop),.91+.12*this.gallop);
    const duty = span/cycle;
    const lift = (.105*this.walk+.175*this.trot+.275*this.gallop)*this.motion;

    for (let i=0;i<4;i++) {
      const foot = this.feet[i];
      if (stopped) {
        foot.halt(dt,!this.stopped,i===0 || i===3);
        continue;
      }
      const off = WALK[i]*this.walk+TROT[i]*this.trot+GALLOP[i]*this.gallop;
      const beat = frac(this.phase-off);
      let p = beat;
      if (!this.stopped && dt < .1) {
        if (foot.phase < this.lastDuty) {
          // Change gait around the planted foot. Shorten the first stance
          // when starting from rest so the leg cannot overextend behind.
          const oldZ = (this.lastDuty*.5-foot.phase)*this.lastCycle;
          p = frac(duty*.5-Math.min(oldZ,foot.z)/cycle+advance);
        } else {
          // Recover the new beat in flight without reversing a swinging leg.
          const u = (foot.phase-this.lastDuty)/(1-this.lastDuty);
          const next = duty+u*(1-duty)+advance;
          const error = frac(beat-next+.5)-.5;
          p = frac(next+clamp(error,-advance*.42,advance*.48));
        }
      }
      if (p < duty) {
        const ideal = span*.5-p*cycle;
        if (this.stopped || foot.phase < this.lastDuty) foot.z -= advance*cycle;
        else foot.z = ideal;
        foot.release = foot.z-ideal;
        foot.arc = foot.y = foot.curl = 0;
      } else {
        // Break over the toe, fold the knee, reach past the next print
        // and draw back into touchdown. Carry any short first step through.
        const u = (p-duty)/(1-duty);
        foot.arc = Math.sin(Math.PI*u);
        const sweep = span*(smooth(.12,.88,u)-.5)-(.08+.105*this.gallop)*Math.sin(TAU*u);
        foot.z = sweep*this.motion+foot.release*(1-smooth(0,.62,u));
        foot.y = lift*foot.arc*(i%2 ? 1.13 : .87)*(1+.19*Math.sin(TAU*u));
        foot.curl = foot.arc*(.34+.53*this.gallop)*this.motion*(1+.82*Math.sin(TAU*u+.35));
      }
      foot.phase = p;
    }
    this.stopped = stopped;
    this.lastDuty = duty;
    this.lastCycle = cycle;
  }
}
