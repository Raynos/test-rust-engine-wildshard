import * as THREE from 'three';
import { Geo } from '../gfx/geo.ts';
import { worldMat, worldMatDouble } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import type { Game } from '../../cuts/types.ts';

/**
 * Court III's shift bell. A bronze bell bolted under an oak headstock swings on two iron trunnions
 * carried in bearing blocks hung from the top beam; a lever on the east trunnion takes the rope.
 * The clapper hangs from a staple inside the crown and is its own pendulum: it strikes when the
 * swinging bell catches it.
 *
 * Coordinates are local to the court's north wall (x along the wall, z toward the court).
 */
const PIVOT_Y = 11.8, BEAR_X = 2.32, LEVER_X = 3.0, LEVER_L = 1.7, CLEAT_Y = 6.72;
const CROWN = -0.32, HEIGHT = 2.45, MOUTH = CROWN - HEIGHT;          // the bell below the trunnion axis
const CLAPPER_Y = CROWN - 0.2, CLAPPER_L = 2.05, BALL = 0.33, STRIKE = 0.5;    // the ball meets the sound bow at STRIKE
const OAK = { color: 0x6c5841, layer: T.TIMBER } as const, OAK_D = { color: 0x594b3c, layer: T.TIMBER } as const;
const IRON = { color: 0x45473e, layer: T.METAL, col: 'none' } as const, BRONZE = { color: 0x8a7a50, layer: T.METAL, col: 'none' } as const;
const ALONG_X: [number, number, number] = [0, 0, Math.PI / 2];

/** The fixed carpentry and ironwork: bents, beam, bearing hangers and the bell rope. */
export function shiftBellFrame(g: Geo) {
  for (const x of [-4.05, 4.05]) {
    g.box(0.54, 6.8, 0.77, { at: [x, 9.45, 0], ...OAK });
    g.box(0.31, 2.4, 0.37, { at: [x - Math.sign(x) * 0.67, 11.52, 0.12], rot: [0, 0, -Math.sign(x) * Math.PI / 4], color: 0x645141, layer: T.TIMBER });
    // iron shoe where each bent stands on the wall head
    g.box(0.7, 0.34, 0.93, { at: [x, 6.3, 0], ...IRON, bevel: 0.02 });
  }
  g.box(8.9, 0.64, 0.88, { at: [0, 12.74, 0], ...OAK_D });
  for (const s of [-1, 1]) {
    const x = s * BEAR_X;
    // hanger: a saddle over the beam, two flat straps down each face, and the split bearing block they carry
    g.box(0.5, 0.07, 1.0, { at: [x, 13.09, 0], ...IRON });
    for (const z of [-0.47, 0.47]) g.box(0.4, 1.42, 0.06, { at: [x, 12.4, z], ...IRON });
    for (const z of [-0.47, 0.47]) for (const y of [12.92, 12.56]) g.cyl(0.05, 0.05, 0.05, 6, { at: [x, y, z + Math.sign(z) * 0.045], rot: [Math.PI / 2, 0, 0], color: 0x2f302b, layer: T.METAL, col: 'none' });
    g.box(0.44, 0.3, 0.98, { at: [x, PIVOT_Y - 0.17, 0], ...IRON, bevel: 0.03 });
    g.box(0.44, 0.24, 0.62, { at: [x, PIVOT_Y + 0.15, 0], ...IRON, bevel: 0.03 });
    for (const z of [-0.23, 0.23]) g.cyl(0.045, 0.045, 0.1, 6, { at: [x, PIVOT_Y + 0.3, z], color: 0x2f302b, layer: T.METAL, col: 'none' });
    // a brace from the hanger back to the beam keeps the block from racking along the wall
    g.box(0.09, 0.95, 0.09, { at: [x + s * 0.42, 12.2, 0], rot: [0, 0, s * 0.72], ...IRON });
  }
  // the cleat on the wall head that the pull rope runs down to
  g.box(0.16, 0.3, 0.34, { at: [LEVER_X, CLEAT_Y, LEVER_L - 0.1], ...IRON });
}

function swingGeometry() {
  const g = new Geo();
  // headstock: an oak baulk, the bell's cannons let into it and held by two iron straps and a crown bolt
  g.box(3.5, 0.62, 0.66, { at: [0, 0.0, 0], ...OAK_D, col: 'none', bevel: 0.03 });
  g.box(0.62, 0.3, 0.62, { at: [0, CROWN + 0.12, 0], ...BRONZE, bevel: 0.05 });
  for (const s of [-1, 1]) {
    g.box(0.09, 0.78, 0.74, { at: [s * 0.52, -0.06, 0], ...IRON });
    g.box(0.09, 0.07, 0.74, { at: [s * 0.52, 0.345, 0], ...IRON });
    for (const z of [-0.39, 0.39]) g.cyl(0.04, 0.04, 0.05, 6, { at: [s * 0.52, 0.1, z], rot: [Math.PI / 2, 0, 0], color: 0x2f302b, layer: T.METAL, col: 'none' });
    // trunnion: an iron gudgeon strapped under the headstock end, running out through the bearing
    g.cyl(0.1, 0.1, 1.8, 10, { at: [s * 2.25, 0, 0], rot: ALONG_X, color: 0x5d5a50, layer: T.METAL, col: 'none' });
    g.box(0.5, 0.1, 0.7, { at: [s * 1.5, -0.33, 0], ...IRON });
    g.cyl(0.16, 0.16, 0.06, 10, { at: [s * (BEAR_X - 0.27), 0, 0], rot: ALONG_X, ...IRON });
  }
  g.cyl(0.07, 0.07, 0.12, 6, { at: [0, 0.36, 0], color: 0x2f302b, layer: T.METAL, col: 'none' });
  // the ringing lever keyed on the east trunnion: an oak arm toward the court, iron-bound, with an eye for the rope
  g.box(0.12, 0.2, LEVER_L + 0.3, { at: [LEVER_X, 0, LEVER_L / 2 - 0.05], ...OAK, col: 'none', bevel: 0.02 });
  g.cyl(0.21, 0.21, 0.2, 10, { at: [LEVER_X, 0, 0], rot: ALONG_X, ...IRON });
  for (const z of [0.3, LEVER_L - 0.12]) g.box(0.15, 0.23, 0.07, { at: [LEVER_X, 0, z], ...IRON });
  g.torus(0.07, 0.022, 5, 10, { at: [LEVER_X, -0.15, LEVER_L], rot: [0, Math.PI / 2, 0], ...IRON });
  // the staple the clapper hangs from, through the crown
  g.torus(0.09, 0.03, 5, 10, { at: [0, CLAPPER_Y + 0.03, 0], rot: [0, Math.PI / 2, 0], ...IRON });
  return g;
}

function bellGeometry() {
  const g = new Geo();
  const o: Array<[number, number]> = [[1.7, 0], [1.83, 0.15], [1.78, 0.32], [1.47, 0.48], [1.18, 0.96], [0.94, 1.82], [0.74, 2.18], [0.34, 2.43], [0.01, 2.45]];
  const i: Array<[number, number]> = [[0.01, 2.3], [0.3, 2.29], [0.66, 2.06], [0.84, 1.78], [1.07, 0.95], [1.36, 0.47], [1.6, 0.3], [1.62, 0.04], [1.7, 0]];
  g.lathe([...o, ...i], 28, { at: [0, MOUTH, 0], ...BRONZE, uvScale: 0.5 });
  // mouldings: the sound bow, two wires on the waist, the shoulder
  for (const [r, y, t] of [[1.8, 0.36, 0.045], [1.24, 0.9, 0.028], [1.21, 1.0, 0.028], [0.93, 1.9, 0.035]] as const)
    g.torus(r, t, 5, 28, { at: [0, MOUTH + y, 0], rot: [Math.PI / 2, 0, 0], color: 0x9a8858, layer: T.METAL, col: 'none' });
  return g;
}

function clapperGeometry() {
  const g = new Geo();
  g.torus(0.07, 0.025, 5, 10, { at: [0, -0.07, 0], ...IRON });
  g.cyl(0.035, 0.06, CLAPPER_L - 0.3, 7, { at: [0, -0.12 - (CLAPPER_L - 0.3) / 2, 0], ...IRON });
  g.sphere(BALL, 12, 9, { at: [0, -CLAPPER_L, 0], color: 0x3c3d37, layer: T.METAL, col: 'none' });
  g.cyl(0.07, 0.04, 0.32, 7, { at: [0, -CLAPPER_L - BALL - 0.1, 0], ...IRON });      // the flight below the ball
  return g;
}

const _a = new THREE.Vector3(), _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0);

export class ShiftBell {
  /** Bell angle about the trunnion axis (radians), and the clapper's angle in the bell's frame. */
  angle = 0; clapper = 0;
  /** Clapper strikes since the bell was built: a test hook, and the count a sound is cued from. */
  strikes = 0;
  private vel = 0; private cAbs = 0; private cVel = 0; private drive = 0; private target = 0; private still = true;
  private swing = new THREE.Group(); private tongue = new THREE.Group();
  private pos = new THREE.Vector3(); private rope: THREE.Mesh;

  private game: Game;
  constructor(game: Game, x: number, y: number, z: number) { this.game = game;
    const root = new THREE.Group();
    root.name = 'Court III shift bell';
    root.position.set(x, y + PIVOT_Y, z);
    this.pos.copy(root.position);
    this.swing.add(swingGeometry().mesh(worldMat()), bellGeometry().mesh(worldMatDouble()));
    this.tongue.position.y = CLAPPER_Y;
    this.tongue.add(clapperGeometry().mesh(worldMat()));
    this.swing.add(this.tongue);
    root.add(this.swing);
    // the rope runs from the lever's eye to the cleat and is re-aimed as the lever rises and falls
    const rope = new Geo();
    rope.cylUp(0.032, 0.032, 1, 5, { color: 0xb7a67f, col: 'none' });
    this.rope = rope.mesh(worldMat());
    this.rope.position.set(LEVER_X, CLEAT_Y - PIVOT_Y + 0.1, LEVER_L - 0.1);
    root.add(this.rope);
    this.pose();
    game.scene.add(root);
  }

  /** Pull the rope for `seconds`, working the bell up to `swing` radians either side. */
  ring(seconds = 6, swing = 0.85) {
    this.drive = Math.max(this.drive, seconds); this.target = swing; this.still = false;
    if (Math.abs(this.vel) < 0.05) this.vel += 0.5;      // the first heave
  }

  /** The ringer lets go of the rope: the bell swings itself down. */
  hush() { this.drive = 0; }

  update(dt: number) {
    if (this.still) return;
    const W2 = 3.9, CW2 = 5.1;                            // bell and clapper as pendulums (period about 3.2 s and 2.8 s)
    let left = Math.min(dt, 0.1);
    while (left > 1e-5) {
      const h = Math.min(left, 1 / 120); left -= h;
      // the ringer pulls with the swing until the bell reaches its height, then only keeps it there
      const energy = 0.5 * this.vel * this.vel + W2 * (1 - Math.cos(this.angle)), want = W2 * (1 - Math.cos(this.target));
      const pull = this.drive > 0 && energy < want ? 1.5 * Math.sign(this.vel || 1) : 0;
      this.vel += (-W2 * Math.sin(this.angle) - (this.drive > 0 ? 0.05 : 0.3) * this.vel + pull) * h;
      this.angle += this.vel * h;
      this.cVel += (-CW2 * Math.sin(this.cAbs) - 0.12 * this.cVel) * h;
      this.cAbs += this.cVel * h;
      const rel = this.cAbs - this.angle;
      if (Math.abs(rel) > STRIKE) {
        const side = Math.sign(rel), closing = (this.cVel - this.vel) * side;
        this.cAbs = this.angle + side * STRIKE;
        if (closing > 0) {
          this.cVel = this.vel - side * closing * 0.35;   // it rebounds off the sound bow
          if (closing > 0.25) this.strike(Math.min(1, closing / 1.6));
        }
      }
      this.drive = Math.max(0, this.drive - h);
    }
    if (this.drive <= 0 && Math.abs(this.angle) < 0.004 && Math.abs(this.vel) < 0.004 && Math.abs(this.cAbs) < 0.01 && Math.abs(this.cVel) < 0.01) {
      this.angle = this.vel = this.cAbs = this.cVel = 0; this.still = true;
    }
    this.clapper = this.cAbs - this.angle;
    this.pose();
  }

  private pose() {
    this.swing.rotation.x = this.angle;
    this.tongue.rotation.x = this.clapper;
    // the lever's eye, in the frame of the trunnion axis
    _a.set(0, -0.15, LEVER_L).applyAxisAngle(_x, this.angle).setX(LEVER_X).sub(this.rope.position);
    this.rope.scale.y = _a.length();
    this.rope.quaternion.setFromUnitVectors(_y, _a.normalize());
  }

  private strike(force: number) {
    this.strikes++;
    // one toll per blow of the clapper, heard from where the bell hangs
    this.game.sfx('clock_strike', { vol: 0.45 + 0.55 * force, pitch: 1.12, pos: this.pos });
  }
}
