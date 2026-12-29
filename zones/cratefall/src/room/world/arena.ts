import { HallExhaust, exhaustCase } from './titan-exhaust.ts';
import { Relief } from '../../cuts/game.ts';
import { claimTitanBox, deliver, TITAN_BOX } from '../../cuts/game.ts';
import { BELL, VENT, HallSupport, galleryBraces } from './titan-relief.ts';
import { hallGlazing, windowWall } from './titan-windows.ts';
import { BOSS_TAKEN } from '../data/bosses.ts';
import * as THREE from 'three';
import type { RAPIER } from '../core/physics.ts';
import { TAU, angleDiff, clamp, clamp01, lerp, rand, smooth } from '../core/util.ts';
import type { RobotAction } from '../../cuts/types.ts';
import type { Game, System } from '../../cuts/types.ts';
import { overloadSwitch, switchSignal, SWITCH_LIVE, SWITCH_REST } from './titan-switch.ts';
import { CASE_PICKUP, receivingPassage, riggedDrop, roofPrincipal, suspendedStock, testGate } from './titan-hall.ts';
import { ductStart, ductEnd, furnaceFloor, furnaceSlot } from './titan-floor.ts';
import { stoneArch } from './west/millwork.ts';
import { TransferLift } from './transferlift.ts';
import { landingStores } from './titan-landing.ts';
import { OUTPOST_BY_ID } from '../data/outposts.ts';
import { SP } from '../gfx/fx.ts';
import { openHalo } from '../gfx/vfx/tells.ts';
import type { Telegraph } from '../gfx/fx.ts';
import { Geo } from '../gfx/geo.ts';
import { GU, worldMat } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import type { HitInfo, Hittable } from '../../cuts/types.ts';
import type { Mob } from '../../cuts/types.ts';
import { TITAN_YARD } from './east.ts';
import type { InteriorLook } from './environment.ts';
import { ARENA, HALL_GLAZING, PAL } from './layout.ts';
import { cloth, crate, pixelText } from './props.ts';
import { addEmitter } from '../../cuts/game.ts';

/**
 * The Titan's Arena: a buried 58 m test hall under the Arc Field, and the three-phase raid fight
 * that ends the game.
 *   The Titan stands on the central bearing throughout. Each action transfers load.
 *   Stacked: strike the slipping ram to engage the left jack.
 *   Unpacked: divert power from the live pylon to lock the right jack.
 *   Core Exposed: call the crew out, dodge steam, vent the core.
 */
const X = ARENA.x, Y = ARENA.y, Z = ARENA.z;
const {bays:N, wall:WR, roof:H} = HALL_GLAZING;
/** player arrival / checkpoint, inside the alcove */
const SPAWN_Z = Z + WR + 8.5, DOOR_Z = Z + WR + 0.4;
/** doubled with the phase 4 retune: the player now has heavies, breaks, counters and an ultimate */
const HP_MUL = 1.6, LEVEL = 20;
const EXIT_Z = Z + 42;
const PYLON_A = [0, 1, 2, 3].map((k) => Math.PI / 8 + k * Math.PI / 2), PYLON_R = 45;
const CRATE_Y = 27;
const DROPS = [0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * TAU + 0.45, r = 20 + (i % 2) * 13; return { x: X + Math.sin(a) * r, z: Z + Math.cos(a) * r }; });

interface Look extends InteriorLook { lamp: number }
const LOOKS: Record<number, Look> = {
  1: { fog: 0x1c2a36, fogD: 0.0019, hemiSky: 0xcfe6f5, hemiGround: 0xa89c8c, hemiI: 2.7, exposure: 1.05, light: 0xfff0d8, lightI: 3.0, lightDir: [1.21, 1, .81], lamp: 0xfff1d0 },
  // phase 2 keeps the hall steel-cool in the shade and puts the amber in the key, so the Titan's crates have a lit side and a dark one
  2: { fog: 0x2a2424, fogD: 0.0021, hemiSky: 0xb4c8e0, hemiGround: 0xa07a52, hemiI: 1.6, exposure: 1.05, light: 0xffc890, lightI: 3.7, lightDir: [1.21, 1, .81], lamp: 0xffa53a },
  3: { fog: 0x2a1820, fogD: 0.0026, hemiSky: 0xc8dcec, hemiGround: 0xb06048, hemiI: 2.5, exposure: 1.06, light: 0xff9c80, lightI: 3.0, lightDir: [1.21, 1, .81], lamp: 0xff4a2a },
};

// ------------------------------------------------------------------------------------------------
// Static shell
// ------------------------------------------------------------------------------------------------
/** Arched furnace-hall glazing. Recess, pale ribbed glass, and projecting sill have separate depths. */
function clerestory(g: Geo) {
  const {halfWidth:r, spring:head, sill:foot}=HALL_GLAZING;
  for(const frac of [-0.5,0,0.5]){
    const x=r*frac, top=head+Math.sqrt(r*r-x*x);
    g.box(0.16,top-foot,0.22,{at:[x,(top+foot)/2,-0.73],color:0x47453e,layer:T.METAL});
  }
  for(const y of [foot+2.2,head,head+2.2]){
    const w=y>head?2*Math.sqrt(r*r-(y-head)**2):r*2;
    g.box(w,0.14,0.22,{at:[0,y,-0.73],color:0x47453e,layer:T.METAL});
  }
  for(let i=0;i<9;i++){
    const a=(i+0.05)*Math.PI/9,b=(i+0.95)*Math.PI/9;
    const p=(angle:number,rad:number):[number,number]=>[rad*Math.cos(angle),head+rad*Math.sin(angle)];
    g.extrude([p(a,r+0.1),p(a,r+0.95),p(b,r+0.95),p(b,r+0.1)],0.77,
      {at:[0,0,-0.37],color:i%3===0?0xbdb19b:0xa59c8b,layer:T.CONCRETE,uvScale:0.48});
  }
  g.box(9.8,0.40,1.05,{at:[0,foot-0.35,-0.48],color:0xae9f85,layer:T.BRICK});
}

export function build(game: Game) {
  const g = game.chunks.named('arena'), roof = game.chunks.named('arena_roof');
  const ringLine = (b: Geo, R: number, w: number, y: number, h: number, o: { color: number; layer?: number; emit?: number; uv?: 'world' | 'fit'; uvScale?: number }, n = 64) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * TAU;
      b.box((TAU * R / n) * 1.03, h, w, { at: [Math.sin(a) * R, y, Math.cos(a) * R], rot: [0, a, 0], ...o });
    }
  };
  g.at(X, Y, Z, 0, () => {
    furnaceFloor(g);
    galleryBraces(g);
    // ---------------- overload pylons (bases) ----------------
    for (const a of PYLON_A) {
      g.at(Math.sin(a)*PYLON_R,0,Math.cos(a)*PYLON_R,a,()=>overloadSwitch(g));
    }
    // ---------------- wall ring ----------------
    const W = (TAU * WR) / N + 0.55;
    let bay = 1;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU, k = i % 4;
      g.at(Math.sin(a) * WR, 0, Math.cos(a) * WR, a, () => {
        // local frame: +z points out of the arena, the inner face is z = 0
        if (i === 0) {
          receivingPassage(g,W,H);
          roof.box(14.4,1,18,{at:[X,Y+9.1,Z+WR+8.6],color:0x6e675a,layer:T.BRICK});
          g.cyl(3.4, 3.8, 0.3, 20, { at: [0, 0.15, 14], color: PAL.concrete, layer: T.CONCRETE, col: true });
          for (const [cx, cz, n] of [[-4.4, 3, 2], [4.3, 6, 3], [-4.3, 11.5, 1], [4.4, 12.5, 2]] as const) for (let j = 0; j < n; j++)
            crate(g, 1.4, { x: cx, y: j * 1.4, z: cz, ry: cx + j * 0.5, color: j % 2 ? 0xb98548 : PAL.crate, alt: j % 2 === 1, col: j === 0 });
          landingStores(g);
          return;
        }
        windowWall(g,W,k === 2);
        clerestory(g);
        // seam rib + light strip
        g.box(1.4, H - 2, 1.7, { at: [W / 2 - 0.25, (H - 2) / 2, -0.6], color: PAL.slateLight, layer: T.METAL, grad: 0.5 });
        g.cyl(0.22,0.22,28,8,{at:[W/2-0.25,29,-1.52],color:0x82735c,layer:T.METAL});
        for(const y of [13.6,24,34,42]) g.box(0.68,0.24,0.65,{at:[W/2-0.25,y,-1.42],color:0x49493f,layer:T.METAL});
        // gantry ring at 16 m
        g.box(W, 0.35, 3.4, { at: [0, 16, -1.7], color: PAL.slateDark, layer: T.GRATE, uv: 'world', uvScale: 0.4 });
        g.box(W, 0.55, 0.4, { at: [0, 15.65, -3.3], color: 0x766652, layer: T.METAL });
        g.box(W, 0.12, 0.12, { at: [0, 17.25, -3.3], color: PAL.steel, layer: T.METAL });
        g.box(W, 0.1, 0.1, { at: [0, 16.75, -3.3], color: PAL.steel, layer: T.METAL });
        for (const px of [-4, 0, 4]) g.box(0.12, 1.3, 0.12, { at: [px, 16.6, -3.3], color: PAL.slateDeep, layer: T.METAL });
        for (const px of [-5.2, 5.2]) g.box(0.3, 4.6, 0.3, { at: [px, 14.0, -1.6], rot: [0.75, 0, 0], color: PAL.slateDeep, layer: T.METAL });
        // upper bands
        g.box(W, 0.76, 0.65, { at: [0, 31.8, -0.28], color: 0x998f7a, layer: T.BRICK, uvScale: 0.30 });
        g.box(W, 0.6, 0.6, { at: [0, 45, -0.3], color: PAL.slateDeep, layer: T.METAL });
        if (k === 0) {
          for(const x of [-5.04,-2.86]){
            g.box(.22,.61,.16,{at:[x,24,-.06],color:0x525047,layer:T.METAL});
            g.beam([x,24,0],[x,24,-1.61],.14,.15,{color:0x625e52,layer:T.METAL});
            g.beam([x,23.46,0],[x,24,-1.34],.085,.085,{color:0x625e52,layer:T.METAL});
          }
          g.cyl(.11,.11,2.69,8,{at:[-3.95,24,-1.59],rot:[0,0,Math.PI/2],color:0x927e5c,layer:T.METAL});
          g.at(-3.95,24,-1.59,0,()=>cloth(g,6.0,2.05,0x6d4337,'banner',0,0xbda170));
          // cargo bay door
          g.box(10.2, 14, 1.0, { at: [0, 7, -0.5], color: PAL.slateDeep, layer: T.METAL, col: true });
          g.box(8.6, 12.6, 0.5, { at: [0, 6.4, -1.05], color: PAL.slate, layer: T.PANEL, uvScale: 0.3, grad: 0.6 });
          for (let r = 0; r < 6; r++) g.box(8.6, 0.24, 0.22, { at: [0, 2.6 + r * 1.9, -1.36], color: PAL.slateDark, layer: T.METAL });
          g.box(8.6, 1.3, 0.58, { at: [0, 0.75, -1.08], color: PAL.orange, layer: T.STRIPE, uv: 'world', uvScale: 0.5 });
          g.at(0,0,-1.12,Math.PI,()=>stoneArch(g,4.32,1.82,11.15,.62,.63));
          for(const side of [-1,1])for(let j=0;j<7;j++)g.box(.68,1.55,.65,
            {at:[side*4.64,.81+1.59*j,-1.12],color:0xa59c88,layer:T.FREESTONE,uvScale:.32});
          g.box(4.88,1.13,.30,{at:[0,13.98,-.58],color:0x71644d,layer:T.TIMBER});
          g.at(0,14,-.75,Math.PI,()=>pixelText(g,`BAY 0${bay++}`,.14,{color:0xddd0b2}));
        } else {
          g.box(W, 5, 1.8, { at: [0, 2.5, -0.9], color: PAL.concrete, layer: T.CONCRETE, grad: 0.6, uv: 'world', uvScale: 0.2, col: true });
          g.box(W, 0.8, 1.9, { at: [0, 5.3, -0.9], color: PAL.orange, layer: T.STRIPE, uv: 'world', uvScale: 0.35 });
        }
        if (k === 2) {
          exhaustCase(g);
        } else if (k === 1 || k === 3) {
          // floodlight bank housing (the lenses are a dynamic mesh so they can change colour)
          g.box(5.2, 0.5, 1.9, { at: [0, 25.1, -0.95], color: PAL.slateDeep, layer: T.METAL });
          g.box(5.4, 1.9, 1.0, { at: [0, 23.9, -1.75], rot: [-0.55, 0, 0], color: PAL.slateDark, layer: T.METAL });
          for (const sx of [-1, 1]) g.box(0.4, 26, 0.4, { at: [sx * 4.4, 30, -0.25], color: k === 1 ? PAL.steel : PAL.orangeDeep, layer: T.METAL });
          g.box(3.2, 3.2, 0.3, { at: [0, 31.5, -0.18], color: PAL.slateDark, layer: T.GRATE, uv: 'world', uvScale: 0.5 });
        }
      });
    }
  });
  // ---------------- roof, trusses, oculus, crane, hanging stock ----------------
  roof.push().translate(X, Y, Z);
  roof.cyl(66, 66, 2, 48, { at: [0, H + 1, 0], color: 0x4a525c, layer: T.PANEL, uv: 'world', uvScale: 0.06 });
  for (let i = 0; i < 16; i++) roofPrincipal(roof,i*TAU/16,H);
  ringLine(roof,9.12,.84,H-1.05,1.32,{color:0x655b4d,layer:T.METAL},32);
  ringLine(roof,29,.61,H-3.68,.68,{color:0x796447,layer:T.TIMBER},48);
  roof.cyl(8.76,8.76,.20,32,{at:[0,H-.45,0],color:0xb4c3c8,emit:.66});
  for(let i=0;i<8;i++)roof.box(.21,.25,17.48,{at:[0,H-.71,0],rot:[0,i*Math.PI/8,0],color:0x56594e,layer:T.METAL});
  ringLine(roof,4.4,.18,H-.70,.22,{color:0x56594e,layer:T.METAL},32);
  // gantry crane across the hall
  for (const sx of [-1, 1]) roof.box(1.6, 2.2, 112, { at: [sx * 14, 43, 0], color: PAL.orange, layer: T.METAL });
  roof.box(31, 1.8, 3.2, { at: [0, 43.4, -22], color: PAL.orangeDeep, layer: T.STRIPE, uv: 'world', uvScale: 0.3 });
  roof.box(4.5, 2.4, 4.5, { at: [5, 41.6, -22], color: PAL.slateDark, layer: T.METAL });
  roof.box(0.2, 8, 0.2, { at: [5, 36.5, -22], color: PAL.slateDeep, layer: T.METAL });
  roof.box(1.2, 1.2, 1.2, { at: [5, 32.2, -22], color: PAL.yellow, layer: T.METAL });
  // static hanging stock near the rim
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 1.1, r = 49, hx = Math.sin(a) * r, hz = Math.cos(a) * r, top = 30 + (i % 3) * 3;
    roof.at(hx,0,hz,a,()=>suspendedStock(roof,top-3,H));

  }
  roof.pop();
}

// ------------------------------------------------------------------------------------------------
// Encounter
// ------------------------------------------------------------------------------------------------
type Stage = 'idle' | 'wait' | 'intro' | 'fight' | 'dying' | 'done';
interface Timer { t: number; fn: () => void }
interface Pylon extends Hittable { i: number; glass: THREE.Mesh; signal: THREE.Mesh; lit: boolean; cool: number; flash: number; top: THREE.Vector3 }
interface Drop { mesh: THREE.Mesh; pin: THREE.Mesh; x: number; z: number; state: 0 | 1 | 2 | 3; t: number; tele: Telegraph | null }
interface Vent { k: number; t: number; tele: Telegraph | null; fire: Telegraph | null; tick: number }

/**
 * Light cone for an open cylinder. Same look as shaftMat, but the falloff is clamped: an interpolated v
 * slightly past 1 at a grazing silhouette otherwise feeds pow() a negative and bloom smears the NaN.
 * `flip` puts the bright end at the top of the cylinder.
 */
function beamMat(color: number, strength: number, flip = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: GU.uTime, uK: { value: strength }, uNoise: GU.uNoise, uFlip: { value: flip ? 1 : 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uK, uFlip; uniform sampler2D uNoise;
      varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        float f = pow(max(abs(dot(normalize(vN), V)), 1e-4), 1.6);
        float y = clamp(mix(vUv.y, 1.0 - vUv.y, uFlip), 0.0, 1.0);
        float n = texture2D(uNoise, vec2(vUv.x * 2.0, y * 0.5 - uTime * 0.12)).r;
        float a = f * (0.4 + 0.6 * n) * pow(max(1.0 - y, 1e-4), 1.3) * uK;
        gl_FragColor = vec4(uColor * min(a, 4.0), 1.0);
      }`,
  });
}
/** The pylon throws a sheath around the chassis. Flow follows the curved
 * shoulders and brightens at grazing angles. Leave the centre nearly clear
 * for attacks, and let players standing inside the field see straight out. */
function titanShield() {
  return new THREE.ShaderMaterial({
    uniforms: {uColor: {value: new THREE.Color(0x79c6c0)}, uTime: GU.uTime, uOpen: {value: 1}, uNoise: GU.uNoise},
    transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      void main() {
        vUv = uv;
        float arch = smoothstep(.56, 1., uv.y);
        vec3 p = position;
        p.xz *= 1.0 - arch * arch * .59;
        vec4 w = modelMatrix * vec4(p, 1.);
        vW = w.xyz;
        vN = mat3(modelMatrix) * (normal + vec3(0., arch*arch*1.5, 0.));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uOpen; uniform sampler2D uNoise;
      varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      void main() {
        vec3 toEye = cameraPosition - vW;
        float facing = clamp(abs(dot(normalize(vN),normalize(toEye))),0.,1.);
        float rim = (1.-facing)*(1.-facing);
        float y = vUv.y, a = vUv.x*6.283185;
        float n = texture2D(uNoise, vec2(vUv.x*4.,y*.92-uTime*.076)).g;
        float swirl = texture2D(uNoise, vec2(vUv.x*2.+uTime*.048,y*1.9+n*.18)).r;
        float path = y*2.82 + .24*sin(a*3.-uTime*.54) + swirl*.22 - uTime*.32;
        float wave = abs(fract(path)-.5);
        float line = 1.-smoothstep(.002,.01+fwidth(path)*.9,wave);
        float stream = (1.-smoothstep(0.,.128,wave)) * (.4+.6*swirl);
        float lip = 1.-smoothstep(.002,.036,min(y,1.-y));
        float d = y*.74+n*.18+swirl*.08-uOpen*1.14;
        float flare = (1.-smoothstep(0.,.085,abs(d))) * smoothstep(.001,.15,uOpen);
        float skin = (.034+.64*rim)*(.48+n)+(.52*line+.22*stream)*(.28+rim+swirl*swirl);
        float energy = (skin+lip*.65)*smoothstep(-.035,.035,d) + flare*1.65;
        energy *= smoothstep(.5,3.5,length(toEye));
        gl_FragColor = vec4(uColor*energy + vec3(.48,.65,.69)*energy*energy*.27,1.);
      }`,
  });
}

/** Energy bolt for a unit cylinder: bright along the axis, soft at the silhouette, from any angle. */
function boltMat(color: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: GU.uTime, uK: { value: 1 }, uNoise: GU.uNoise },
    transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uK; uniform sampler2D uNoise;
      varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        float f = clamp(abs(dot(normalize(vN), V)), 0.0, 1.0);
        float n = texture2D(uNoise, vec2(vUv.x * 0.5 + uTime * 0.7, vUv.y * 3.0 - uTime * 2.5)).r;
        float core = f*f*f*f;
        float braid = 1.-smoothstep(.02,.23,abs(fract(vUv.x*2.+vUv.y*4.+uTime*1.6+n*.36)-.5));
        float a = f*f*(.22*n + .76*braid + core*core*core*.93)*uK;
        gl_FragColor = vec4((uColor + vec3(.27)*core)*min(a, 3.0), 1.0);
      }`,
  });
}
const shaftGeo = (rTop: number, rBot: number, h: number, seg: number) => new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, true);

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _c2 = new THREE.Color();
const UPV = new THREE.Vector3(0, 1, 0);

export class Arena implements System {
  stage: Stage = 'idle';
  rescues = 0;
  titan: Mob | null = null;
  private group = new THREE.Group();
  readonly support = new HallSupport(this.group);
  relief = new Relief();
  private glazing?: THREE.InstancedMesh;
  private exhaust = new HallExhaust();
  private timers: Timer[] = [];
  private t = 0;
  // doors / portals
  private door!: { mesh: THREE.Mesh; col: RAPIER.Collider | null; open: number; want: boolean };
  private exitGate = new THREE.Group(); private exitLift: TransferLift; private entryLift: TransferLift; private exitRise = 0;
  // look
  private look: Look = { ...LOOKS[1], mirrorHeight: () => this.game.renderer.quality.name === 'low' ? null : Y+.026, reflectionAt: () => 'titan-hall', floorFinish: () => .16, lightDir: [...LOOKS[1].lightDir] as [number, number, number] };
  private lookPhase = 1;
  private lookC = { fog: new THREE.Color(LOOKS[1].fog), hemiSky: new THREE.Color(LOOKS[1].hemiSky), hemiGround: new THREE.Color(LOOKS[1].hemiGround), light: new THREE.Color(LOOKS[1].light) };
  private lamps!: THREE.MeshBasicMaterial; private shaftM!: THREE.ShaderMaterial; private lampCol = new THREE.Color(LOOKS[1].lamp); private lampFlick = 0;
  // titan scripting
  private poseOv: { action: RobotAction; t?: number } | null = null;
  private holdSpawn = false; private holdDead = false;
  private restoringRelease = false;
  private introT = 0; private retry = false; private introBeat = 0;
  private stepAcc = 0; private foot = 0;
  private transT = 0;                       // > 0 while a phase transition roar is running
  // phase 2: shield + pylons
  private pylons: Pylon[] = []; private shield!: THREE.Mesh; private shieldMat!: THREE.ShaderMaterial; private shieldOn = false; private shieldK = 0;
  private shieldT = 0; private lit = -1; private lastPylon = -1; private openT = 0;
  private tether!: THREE.Mesh; private tetherMat!: THREE.ShaderMaterial; private bolt!: THREE.Mesh; private boltM!: THREE.ShaderMaterial; private boltT = 0; private boltFrom = new THREE.Vector3();
  // phase 3: vents + core
  private frontFx = 0;
  /** phase 1: the fist left planted after a slam (seconds left, 0 when none), its cooldown, and the hittable */
  private plantT = 0; private plantCd = 0; private wasBroken = false; private fist!: Hittable;
  private ductBeds: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private vents: Vent[] = []; private ventT = 0; private ventK = 0; private p3T = 0; private coreOpen = false; private coreSeen = false;
  // hanging crates
  private drops: Drop[] = [];
  // victory
  private deathPos = new THREE.Vector3(X, Y, Z); private chestUse = new THREE.Vector3(X, Y + 1, Z);
  private deathT = 0; private chest = new THREE.Group(); private chestLid!: THREE.Mesh; private chestOpen = 0; private looted = false; private firstKill = false;

  private game: Game;
  constructor(game: Game) { this.game = game;
    const g = game;
    this.group.add(this.exhaust.mesh);
    g.scene.add(this.group); this.group.visible = false;
    for (const n of ['arena', 'arena_roof']) { const m = g.chunks.namedMeshes.get(n); if (m) m.castShadow = false; }
    g.floors.push(() => (g.interior === 'arena' ? Y : null));

    // The hot duct lining is visible through the slots between iron louvres.
    const lining = new THREE.PlaneGeometry(2.03, ductEnd - ductStart).rotateX(-Math.PI / 2);
    for (let k = 0; k < 8; k++) {
      const yaw = k * Math.PI / 4, mid = (ductStart + ductEnd) / 2;
      const bed = new THREE.Mesh(lining, new THREE.MeshBasicMaterial());
      bed.position.set(X + mid*Math.sin(yaw), Y - .19, Z + mid*Math.cos(yaw));
      bed.rotation.y = yaw; bed.visible = false;
      this.ductBeds.push(bed); this.group.add(bed);
    }

    // ---- entry door + return portal ----
    {
      const mesh = testGate();
      mesh.position.set(X,Y+8.70,DOOR_Z);
      this.group.add(mesh);
      this.door = { mesh, col: null, open: 1, want: true };
      this.entryLift = new TransferLift(g, this.group, X, Y + .30, Z + WR + 13.7, Math.PI, 1.20, 'Titan Works', 'SURFACE LANDING  ·  UP SERVICE', true, 1);
      // The mounted locker draws from Last Light. Empty-handed arrivals
      // can shop immediately. With supplies, walk up to the bench to trade.
      const bench = new THREE.Vector3(X-4.2,Y+1.2,SPAWN_Z+.2);
      const canRestock = () => {
        const p = g.player;
        if (g.interior!=='arena' || this.stage!=='wait' || this.restoringRelease || g.travelling ||
            p.dead || !p.controllable || Math.abs(p.pos.y-Y)>2) return false;
        const distance = Math.hypot(p.pos.x-bench.x,p.pos.z-bench.z);
        return distance <= (g.state.count('kit') < 3 ? 4.85 : 2.85);
      };
      g.interact.add({ id:'arena_supplies', pos:bench, radius:4.85, icon:'kit', priority:-1,
        label:()=>g.state.count('kit') ? 'Restock kits & bolts' : 'Out of kits · Restock',
        enabled:canRestock,
        onUse:()=>{ if (canRestock()) g.panels.open('shop',{tab:'supplies',from:OUTPOST_BY_ID.b6.vendor}); },
      });
      g.interact.add({ id: 'arena_leave', pos: new THREE.Vector3(X, Y + 1, Z + WR + 14), radius: 3.2, icon: 'star', label: 'Leave the arena',
        enabled: () => g.interior === 'arena' && (this.stage === 'wait' || this.stage === 'done'), onUse: () => this.leave() });
    }
    // ---- floodlight lenses + beams ----
    {
      const lg = new Geo();
      this.shaftM = beamMat(LOOKS[1].lamp, 0.17);
      for (let i = 1; i < N; i++) {
        if (i % 4 !== 1 && i % 4 !== 3) continue;
        const a = (i / N) * TAU, sx = Math.sin(a), cz = Math.cos(a);
        lg.at(X + sx * WR, Y, Z + cz * WR, a, () => { for (const px of [-1.7, 0, 1.7]) lg.box(1.4, 1.3, 0.2, { at: [px, 23.6, -2.28], rot: [-0.55, 0, 0] }); });
        if (i % 4 === 1) {
          const from = new THREE.Vector3(X + sx * (WR - 2.4), Y + 23.4, Z + cz * (WR - 2.4)), to = new THREE.Vector3(X + sx * 24, Y, Z + cz * 24);
          const len = from.distanceTo(to);
          const s = new THREE.Mesh(shaftGeo(8, 1.0, len, 14), this.shaftM);
          s.position.copy(from).lerp(to, 0.5); s.quaternion.setFromUnitVectors(UPV, to.clone().sub(from).normalize()); s.renderOrder = 3;
          this.group.add(s);
        }
      }
      this.lamps = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const lm = new THREE.Mesh(lg.build(), this.lamps); lm.frustumCulled = false; this.group.add(lm); g.mirror.show(lm);
      // one soft column under the oculus
      const oc = new THREE.Mesh(shaftGeo(8.4, 15, H, 20), beamMat(0xbfe9ff, 0.3, true));
      oc.position.set(X, Y + H / 2, Z); this.group.add(oc);
    }
    // ---- pylons ----
    PYLON_A.forEach((a, i) => {
      const px = X + Math.sin(a) * PYLON_R, pz = Z + Math.cos(a) * PYLON_R;
      const { signal, glass } = switchSignal(this.group, px, Y, pz, a);
      const pos = new THREE.Vector3(px, Y, pz);
      const p: Pylon = {
        i, glass, signal, lit: false, cool: 0, flash: 0, top: new THREE.Vector3(px, Y + 9.4, pz),
        pos, radius: 2.4, height: 8, alive: true, targetable: false, name: 'Overload Pylon', level: LEVEL, hpFrac: 1, cls: 'elite',
        center: (out) => out.set(px, Y + 3.2, pz),
        takeHit: (h: HitInfo) => { if (!p.lit) return 0; this.overload(p); return Math.round(h.dmg); },
      };
      this.pylons.push(p); g.combat.extras.push(p);
      g.interact.add({ id: 'arena_pylon#' + i, pos: new THREE.Vector3(px, Y + 1, pz), radius: 5.5, icon: 'bolt', priority: 3, label: 'Power the right jack',
        enabled: () => g.interior === 'arena' && p.lit, onUse: () => this.overload(p) });
    });
    // ---- shield shell ----
    this.shieldMat = titanShield();
    this.shield = new THREE.Mesh(new THREE.CylinderGeometry(8.3, 8.3, 17, 36, 12, true), this.shieldMat);
    this.shield.visible = false; this.shield.renderOrder = 6; this.group.add(this.shield);
    // pylon -> core tether (while shielded) and the overload bolt
    const unit = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
    this.tetherMat = boltMat(0x92bbb3); this.tether = new THREE.Mesh(unit, this.tetherMat); this.tether.visible = false; this.tether.frustumCulled = false; this.tether.renderOrder = 7; this.group.add(this.tether);
    this.boltM = boltMat(0xd8ddbc); this.bolt = new THREE.Mesh(unit, this.boltM); this.bolt.visible = false; this.bolt.frustumCulled = false; this.bolt.renderOrder = 7; this.group.add(this.bolt);
    // ---- hanging crates that come down in phase 2 ----
    for (const d of DROPS) {
      const mesh = riggedDrop(), pick = CRATE_Y+CASE_PICKUP;
      mesh.position.set(d.x,Y+pick,d.z); mesh.rotation.y=d.x; this.group.add(mesh);
      const ch=new Geo();
      ch.at(d.x,Y,d.z,d.x,()=>{
        ch.box(.86,.30,.68,{at:[0,H-.15,0],color:0x655e52,layer:T.METAL});
        ch.cyl(.078,.078,H-pick-.76,8,{at:[0,(H+pick+.76)/2,0],color:0x555751,layer:T.METAL});
        ch.cyl(.22,.14,.43,8,{at:[0,pick+.62,0],color:0x837657,layer:T.METAL});
        for(const side of [-1,1])ch.beam([0,pick+.48,side*.12],[0,pick+.059,side*.12],.09,.09,{color:0x655e52,layer:T.METAL});
        ch.box(.23,.21,.50,{at:[0,pick+.059,.41],color:0x615b4c,layer:T.METAL});
      });
      this.group.add(ch.mesh(worldMat(),false));
      const bolt=new Geo();
      bolt.cyl(.065,.065,.37,8,{rot:[Math.PI/2,0,0],color:0x967c54,layer:T.METAL});
      const carriage=new THREE.Group();carriage.position.set(d.x,Y+pick+.059,d.z);carriage.rotation.y=d.x;
      const pin=bolt.mesh(worldMat());carriage.add(pin);this.group.add(carriage);
      this.drops.push({ mesh, pin, x: d.x, z: d.z, state: 0, t: 0, tele: null });
    }
    // ---- victory chest + exit gate ----
    {
      const cg = new Geo(), lg = new Geo();
      const iron = 0x383b37, brass = 0x997a48, oak = 0x785f43, lining = 0x47453a;
      // An open riveted salvage bin. The rim, recessed floor and inside face of the lid
      // remain visible when its contents have scattered or have been picked up.
      cg.box(2.74,.16,1.83,{at:[0,.14,0],color:iron,layer:T.METAL,bevel:.045});
      for (let i=0;i<7;i++) {
        cg.box(.34,.14,1.49,{at:[(i-3)*.348,.31,0],color:lining,layer:T.PLANKS,uvScale:.6});
      }
      for (const side of [-1,1]) {
        const z = side*.81;
        for (let row=0;row<3;row++) {
          const y = .39 + row*.286;
          cg.box(2.54,.277,.13,{at:[0,y,z],color:oak,layer:T.PLANKS,uvScale:.58,bevel:.016});
          cg.box(.14,.277,1.50,{at:[side*1.23,y,0],color:oak,layer:T.PLANKS,uvScale:.52,bevel:.013});
        }
        cg.box(2.7,.12,.16,{at:[0,1.13,z],color:iron,layer:T.METAL,bevel:.026});
        cg.box(.16,.12,1.68,{at:[side*1.27,1.13,0],color:iron,layer:T.METAL,bevel:.026});
        for (const x of [-1.18,-.79,.79,1.18]) {
          cg.box(.10,.97,.052,{at:[x,.65,z+side*.087],color:iron,layer:T.METAL,bevel:.014});
          for (const y of [.25,.66,1.04]) cg.cyl(.033,.033,.036,8,{at:[x,y,z+side*.123],rot:[Math.PI/2,0,0],color:brass,layer:T.METAL});
        }
        cg.tube([[side*1.32,.83,-.24],[side*1.42,.78,-.22],[side*1.42,.62,-.18],
          [side*1.42,.62,.18],[side*1.42,.78,.22],[side*1.32,.83,.24]],.042,8,{color:iron,layer:T.METAL});
      }
      // A valve-wheel hasp and two hinge barrels belong to the chest frame.
      cg.box(.41,.52,.055,{at:[0,.89,.90],color:iron,layer:T.METAL,bevel:.04});
      cg.torus(.134,.030,8,20,{at:[0,.88,.955],color:brass,layer:T.METAL});
      for (let i=0;i<3;i++) cg.box(.23,.032,.034,{at:[0,.88,.956],rot:[0,0,i*Math.PI/3],color:brass,layer:T.METAL});
      for (const x of [-.84,.84]) cg.cyl(.102,.102,.36,10,{at:[x,1.20,-.85],rot:[0,0,Math.PI/2],color:brass,layer:T.METAL});
      this.chest.add(cg.mesh(worldMat()));

      lg.box(2.62,.14,1.71,{at:[0,.08,.85],color:iron,layer:T.METAL,bevel:.04});
      for (let i=0;i<5;i++) {
        const z=.17+i*.34, y=.18+.10*Math.sin((i+.5)*Math.PI/5);
        lg.box(2.48,.13,.345,{at:[0,y,z],color:oak,layer:T.PLANKS,uvScale:.55,bevel:.02});
      }
      for (const x of [-.84,.84]) {
        lg.tube([[x,.12,0],[x,.27,.17],[x,.36,.72],[x,.36,1.0],[x,.27,1.54],[x,.12,1.7]],.045,8,{color:brass,layer:T.METAL});
        lg.box(.083,.046,1.52,{at:[x,-.004,.85],color:brass,layer:T.METAL});
      }
      for (let i=0;i<5;i++) {
        lg.box(.295,.027,1.47,{at:[(i-2)*.30,-.009,.85],color:lining,layer:T.PLANKS,uvScale:.50});
      }
      lg.box(1.34,.055,.48,{at:[0,-.038,.82],color:brass,layer:T.METAL,bevel:.024});
      lg.box(1.27,.020,.41,{at:[0,-.069,.82],color:0x363d39,layer:T.FLAT,bevel:.010});
      lg.push().translate(0,-.087,.82).rotateX(Math.PI/2);
      pixelText(lg,'TITAN',.039,{color:0xe0c987,depth:.009});
      lg.pop();
      this.chestLid = lg.mesh(worldMat()); this.chestLid.position.set(0,1.2,-.85); this.chest.add(this.chestLid);
      this.chest.position.set(X, Y, Z + 5); this.chest.visible = false; this.group.add(this.chest);
      g.interact.add({ id: 'arena_chest', pos: this.chestUse, radius: 3.6, icon: 'bag', priority: 2, label: "Open the Titan's strongbox",
        enabled: () => g.interior === 'arena' && this.stage === 'done' && !this.looted && this.chest.visible, onUse: () => this.loot() });
      const eg = new Geo();
      eg.cyl(4.2, 4.6, 0.5, 20, { at: [0, 0.25, 0], color: PAL.concrete, layer: T.CONCRETE });
      this.exitGate.add(eg.mesh(worldMat()));
      this.exitLift = new TransferLift(g, this.exitGate, 0, .50, -.95, Math.PI, 1.38, 'Victory Landing', 'SURFACE  ·  FREIGHT LIFT', true, 0, false);
      this.exitGate.position.set(X, Y - 9, EXIT_Z); this.exitGate.visible = false; this.group.add(this.exitGate);
      g.interact.add({ id: 'arena_exit', pos: new THREE.Vector3(X, Y + 1, EXIT_Z), radius: 4.5, icon: 'star', priority: 1, label: 'Return to the surface',
        enabled: () => g.interior === 'arena' && this.stage === 'done' && this.exitRise >= 1, onUse: () => this.leave() });
    }
    g.hooks.enterArena = () => this.enter();
    g.hooks.resumeArenaRelease = () => {
      if (!g.travelling && !g.interior && g.state.flag('titan_dead') && g.state.flag('film_release') === 2) this.enter(true);
    };
    g.hooks.skipArenaScene = () => {
      if (this.stage === 'intro') {
        g.cameraRig.endCine(); g.cameraRig.snap(0, -0.05);
        this.beginFight(); return true;
      }
      if (this.stage === 'dying') { this.updateDying(0, 0, true); return true; }
      return false;
    };
    // An interact option and a weapon strike both work at the moving fist.
    this.fist = this.makeFist();
    g.interact.add({ id: 'arena_grip', pos: this.fist.pos, radius: 4.6, icon: 'target', priority: 4, label: 'Break the grip',
      enabled: () => this.stage === 'fight' && this.plantT > 0 && !this.relief.left,
      onUse: () => this.transfer('fist') });
    g.interact.add({ id: 'arena_bell', pos: BELL, radius: 5, icon: 'bell', priority: 4, label: 'Ring the crew bell',
      enabled: () => this.stage === 'fight' && this.titan?.phase === 3 && this.transT <= 0 && !this.relief.recalled,
      onUse: () => this.transfer('bell') });
    g.interact.add({ id: 'arena_vent', pos: VENT, radius: 5.5, icon: 'bolt', priority: 4, label: 'Vent the core',
      enabled: () => this.stage === 'fight' && this.relief.crewClear && !this.relief.vented,
      onUse: () => this.transfer('vent') });
    g.hooks.leftJackSet = () => this.relief.left;
    g.hooks.reliefRead = () => {
      const m = this.titan, r = this.relief;
      if (this.stage !== 'fight' || !m || !m.alive || this.transT > 0) return null;
      const at = !r.left && this.plantT > 0 ? this.fist.pos : this.lit >= 0 ? this.pylons[this.lit].top :
        m.phase === 3 ? !r.recalled ? BELL : !r.vented ? VENT : undefined : undefined;
      if (r.recalled && !r.crewClear) return {
        at, answer:r.instruction(m.phase), kind:'timer', ic:'target', word:'Crew',
        secs: Math.ceil((1-r.crewProgress)*6), frac: r.crewProgress,
      };
      if (r.vented && this.coreOpen) return {
        at, answer:r.instruction(m.phase), kind:'weak', ic:'target', word:'Overheated',
      };
      return { at, answer: r.instruction(m.phase), kind: at ? 'weak' : 'note', ic: 'target',
        word: m.phase === 1 ? (r.left ? 'Left locked' : 'Grip')
          : m.phase === 2 ? (r.right ? 'Right locked' : 'Jack')
          : !r.crewClear ? 'Crew' : !r.vented ? 'Vent' : 'Vented' };
    };
    g.plateFns.push(() => {
      if (this.stage !== 'fight' || this.transT > 0 || !this.titan || !this.titan.alive) return;
      const target = g.hooks.reliefRead?.();
      if (!target?.at || target.at === this.fist.pos) return;
      const p = target.at;
      g.hud.plate('arena-relief', {x:p.x,y:p.y+2.1,z:p.z}, {name: p === BELL ? 'Crew bell' : p === VENT ? 'Core vent' : 'Right jack', cls:'npc', mark:'y', markText:'!', scale:1.1});
    });
    g.hooks.arenaBusy = () => this.stage !== 'idle' && this.stage !== 'wait' && this.stage !== 'done';
    // ---- ambience: the way-out portals, lit pylons, burning floor vents, and the Titan's core (louder each phase)
    addEmitter(g, { loop: 'portal', x: X, y: Y + 3.5, z: Z + WR + 16.3, r: 18, vol: 0.7, interior: 'arena' });
    addEmitter(g, { loop: 'portal', x: X, y: Y + 4.3, z: EXIT_Z, r: 22, vol: 0.7, interior: 'arena', on: () => this.stage === 'done' && this.exitRise >= 0.7 });
    for (const p of this.pylons) addEmitter(g, { loop: 'arc', x: p.top.x, y: Y + 4, z: p.top.z, r: 34, vol: 0.8, interior: 'arena', on: () => p.lit });
    addEmitter(g, { loop: 'fire', x: X, y: Y, z: Z, r: 400, vol: 0.8, interior: 'arena', on: () => this.vents.some((v) => v.fire) });
    addEmitter(g, { loop: 'titan_core', x: X, y: Y + 8, z: Z, r: 130, interior: 'arena', at: () => this.titan?.pos ?? null,
      on: () => { const m = this.titan; return m?.alive && (this.stage === 'fight') ? [0.45, 0.7, 1][m.phase - 1] ?? 0.45 : 0; } });
    g.addSystem(this);
  }

  // ------------------------------------------------------------------ helpers
  private after(t: number, fn: () => void) { this.timers.push({ t, fn }); }
  private setDoor(open: boolean, snap = false) {
    const d = this.door, g = this.game;
    if (d.want !== open && !snap) g.sfx(open ? 'gate_open' : 'gate_close', { pos: d.mesh.position });
    d.want = open;
    if (snap) d.open = open ? 1 : 0;
    this.placeDoor();
  }
  private placeDoor() {
    const d=this.door, physics=this.game.physics, rise=8.70*d.open;
    d.mesh.position.y=Y+rise;
    d.mesh.visible=d.open<1;
    if(d.open<1){
      if(!d.col)d.col=physics.toggle(physics.addBox(X,Y+rise+4.28,DOOR_Z,5.37,4.28,.18));
      else d.col.setTranslation({x:X,y:Y+rise+4.28,z:DOOR_Z});
    }else if(d.col){physics.remove(d.col);d.col=null;}
  }
  private setLook(p: number) { this.lookPhase = p; }
  private clampBounds(pos: THREE.Vector3, r: number) {
    const dx = pos.x - X, dz = pos.z - Z, d = Math.hypot(dx, dz), max = 55 - r;
    if (d > max) { pos.x = X + (dx / d) * max; pos.z = Z + (dz / d) * max; }
  }
  private span(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) {
    _v3.subVectors(b, a); const len = _v3.length() || 1;
    mesh.position.copy(a).addScaledVector(_v3, 0.5); mesh.quaternion.setFromUnitVectors(UPV, _v3.multiplyScalar(1 / len)); mesh.scale.set(r, len, r);
  }
  private core(out: THREE.Vector3) { const m = this.titan!; const s = m.rig.sockets.core; if (s) s.getWorldPosition(out); else m.center(out); return out; }
  // ------------------------------------------------------------------ travel
  enter(restoreRelease = false) {
    const g = this.game;
    void g.travel({ x: X, y: Y, z: SPAWN_Z, yaw: Math.PI, interior: 'arena', look: this.look, onArrive: () => {
      if (!this.glazing) { this.glazing = hallGlazing(); this.group.add(this.glazing); }
      this.group.visible = true;
      this.retry = false;
      this.reset();
      this.restoringRelease = restoreRelease;
      g.zoneName = "Titan's Arena"; g.zoneDanger = true;
      g.camDist = 1.5; g.fovExtra = 5;
      g.cameraRig.snap(0, -0.02);
      if (!restoreRelease) g.hud.banner('TITAN WORKS', g.state.flag('titan_dead') ? 'Relief drill · Test rig' : 'The whole yard rests on its shoulders', 'danger');
    } });
  }
  leave() {
    const g = this.game, Yd = TITAN_YARD, sy = Math.sin(Yd.yaw), cy = Math.cos(Yd.yaw);
    const ox = Yd.x + sy * (Yd.side / 2 + 7), oz = Yd.z + cy * (Yd.side / 2 + 7);
    void g.travel({ x: ox, y: g.terrain.h(ox, oz), z: oz, yaw: Yd.yaw, interior: null, onArrive: () => this.shutdown() });
  }
  private shutdown() {
    const g = this.game;
    if (this.stage === 'intro' || this.stage === 'dying') { if (g.cameraRig.cine) g.cameraRig.endCine(); g.player.controllable = true; }
    this.exitLift.land(false);
    this.support.clear();
    this.group.visible = false; this.stage = 'idle'; this.titan = null; this.timers.length = 0;
    this.clearHazards();
    g.combat.checkpoint = null; g.mobs.bounds = null; g.musicOverride = null; g.bossSub = null;
    g.camDist = 1; g.fovExtra = 0;
    this.setDoor(true, true);
  }

  /** Fresh attempt: dormant heap in the middle, door open, everything re-armed. */
  private reset() {
    const g = this.game;
    this.timers.length = 0;
    this.clearHazards();
    g.mobs.clear(); g.combat.clearShots();
    this.relief = new Relief(); this.support.reset(g);
    this.stage = 'wait'; this.t = 0; this.transT = 0; this.p3T = 0; this.coreOpen = false; this.shieldT = 0; this.deathT = 0;
    this.looted = false; this.chest.visible = false; this.chestOpen = 0; this.chestLid.rotation.x = 0;
    this.exitGate.visible = false; this.exitRise = 0; this.exitGate.position.y = Y - 9; this.exitLift.land(false); this.exitLift.setOpen(0); this.entryLift.setOpen(1);
    this.setLook(1);
    this.setDoor(true, true);
    this.spawnTitan();
    g.musicOverride = 'dungeon'; g.bossSub = null;
    g.combat.checkpoint = { x: X, y: Y, z: SPAWN_Z, yaw: Math.PI, onRespawn: () => { this.retry = true; this.reset(); g.cameraRig.snap(0, -0.02); } };
    g.mobs.bounds = (pos, r) => this.clampBounds(pos, r);
    g.player.controllable = true;
    if (g.cameraRig.cine) g.cameraRig.endCine();
  }
  private clearHazards() {
    const fx = this.game.fx;
    for (const d of this.drops) { if (d.tele) fx.endTelegraph(d.tele); d.tele = null; d.state = 0; d.t = 0; d.mesh.visible = true; d.mesh.position.y = Y + CRATE_Y + CASE_PICKUP; d.mesh.rotation.x = d.mesh.rotation.z = d.pin.position.z = 0; }
    for (const v of this.vents) { fx.endTelegraph(v.tele); fx.endTelegraph(v.fire); }
    this.vents.length = 0;
    for (const bed of this.ductBeds) bed.visible = false;
    for (const p of this.pylons) { p.lit = false; p.targetable = false; p.cool = 0; p.flash = 0; p.signal.rotation.z = SWITCH_REST; (p.glass.material as THREE.MeshBasicMaterial).color.setHex(0x40524d); }
    this.tether.visible = false; this.bolt.visible = false; this.boltT = 0;
    this.lit = -1; this.shieldOn = false; this.shieldK = 0; this.shield.visible = false; this.shieldMat.uniforms.uOpen.value = 1;
    this.openT = 0; this.poseOv = null; this.holdDead = false;
    this.plantT = 0; this.plantCd = 0; this.wasBroken = false; if (this.fist) this.fist.targetable = false;
  }
  private spawnTitan() {
    const g = this.game;
    const m = g.mobs.spawn('titan', { level: LEVEL, x: X, z: Z, floor: Y, aggro: false, leash: 500, hpMul: HP_MUL });
    m.damageFloor = () => this.relief.minHp(m.phase, m.maxHp);
    if (g.state.flag('titan_dead')) m.name = 'Titan · Relief drill';
    m.yaw = 0; m.targetable = false;
    this.titan = m; this.holdSpawn = true; this.poseOv = { action: 'idle', t: 0 };
    // let the encounter override the pose the AI wrote this frame (assembly, roars, the long death)
    const rig = m.rig, orig = rig.update.bind(rig);
    rig.update = (dt, pose) => {
      const active = this.titan === m;
      const override = active ? this.poseOv : null;
      if (override) {
        pose.action = override.action;
        if (override.t !== undefined) pose.t = override.t;
      }
      pose.plantedFist = active && this.plantT > 0;
      pose.jacks = !active ? 0 : this.relief.right ? 2 : this.relief.left ? 1 : 0;
      // The hands are carrying the roof. Once a jack takes the load the
      // released arm cannot become a sweeping melee weapon again.
      if (active && (m.phase > 1 || this.relief.left) &&
          (pose.action === 'attack' || pose.action === 'attack2' || pose.action === 'attack3')) pose.action = 'recover';
      orig(dt, pose);
    };
    m.onPhase = (p) => this.transition(p);
    m.onDeath = () => this.onTitanDeath();
    // phase 3: the open furnace is a weak point. Hits landed from the Titan's front arc do 30% more.
    const hit = m.takeHit.bind(m);
    m.takeHit = (h: HitInfo) => {
      // boss-side weapon balance by the class in hand (data/bosses.ts)
      h = { ...h, dmg: h.dmg * BOSS_TAKEN.titan[g.combat.kind] };
      if (m.phase >= 3 && this.stage === 'fight' && m.alive && !m.invuln && this.transT <= 0) {
        const pl = g.player, a = Math.atan2(pl.pos.x - m.pos.x, pl.pos.z - m.pos.z);
        if (Math.abs(angleDiff(m.yaw, a)) < 0.95) {
          h = { ...h, dmg: h.dmg * 1.3 };
          if (this.t - this.frontFx > 0.12) {
            this.frontFx = this.t; this.core(_v);
            g.fx.emit(_v, { count: 6, speed: [4, 12], life: [0.2, 0.5], size: [0.12, 0.3], color: 0xffd27a, color2: 0xffffff, glow: 4, sprite: SP.EMBER, gravity: 10, radius: 1.2 });
          }
        }
      }
      return hit(h);
    };
    rig.root.rotation.y = 0;
  }

  /**
   * Phase 1, "Stacked": after a fist slam the Titan leaves the fist planted for 2.6 s, glowing amber.
   * The fist is a target of its own: hits on it do 30% more and three times the stagger, so a phase
   * that was only "dodge the fist, poke the shins" becomes "dodge the fist, punish the fist", and a
   * full punish topples it (a break) before the crates start to fall. Bow and rifle can hit it too.
   */
  /** seconds the planted fist has left, 0 when none is down: the boss bar's chip (ui/mechRead.ts) */
  get fistLeft() { return this.plantT; }
  private transfer(action: 'fist' | 'pylon' | 'bell' | 'vent') {
    const g = this.game, m = this.titan;
    if (!m?.alive || this.stage !== 'fight' || this.transT > 0 || g.player.dead) return;
    if (action === 'fist' && this.plantT <= 0) return;
    if (!this.relief.release(m.phase,action)) return;
    if (action === 'fist') this.endPlant();
    g.bossSub = this.relief.phaseLabel(m.phase);
    const title = { fist:'Left jack locked', pylon:'Right jack locked', bell:'Crew recalled', vent:'Props holding' }[action];
    // A level headline waits for calm and could tell the player to attack
    // an empty hall. The boss bar already shows the next job this frame.
    g.hud.log(title);
    g.sfx(action === 'bell' ? 'quest_done' : 'gate_open', {pos: action === 'bell' ? BELL : m.pos});
    g.haptic(55); g.cameraRig.shake(.28);
    const spot = action === 'bell' ? BELL : action === 'vent' ? VENT : m.pos;
    g.fx.ring(spot, 9, 0x79e3bb, .85, 2);
    if (action === 'fist' || action === 'pylon') {
      if (action === 'fist' && this.fist) this.fist.center(_v);
      else this.core(_v);
      const to = this.support.shoe(action === 'fist' ? 'left' : 'right');
      g.fx.beam(_v, to, 0x9ae8d4, .29, .38, .38, 2.7);
      g.fx.flash(to, 0x9ae8d4, 21, 5.4, .35);
    }
    if (action === 'vent') { m.dmgTakenMul = 1.75; this.openT = 9; }
  }
  private makeFist(): Hittable {
    const g = this.game;
    const f: Hittable = {
      pos: new THREE.Vector3(), radius: 2.2, height: 3, alive: true, targetable: false,
      name: 'Planted Fist', level: LEVEL, hpFrac: 1, cls: 'boss',
      center: (out) => out.set(f.pos.x, f.pos.y + 1.2, f.pos.z),
      takeHit: (h: HitInfo) => {
        const m = this.titan;
        if (!m || !m.alive || this.plantT <= 0) return 0;
        this.transfer('fist');
        f.center(_v);
        g.fx.emit(_v, { count: 6, speed: [3, 9], up: 3, life: [0.2, 0.45], size: [0.1, 0.25], color: 0xffc46a, color2: 0xffffff, glow: 4, sprite: SP.EMBER, gravity: 10, radius: 1 });
        return m.takeHit({ ...h, dmg: h.dmg * 1.3, poise: (h.poise ?? 1) * 3 });
      },
    };
    g.combat.extras.push(f);
    return f;
  }
  private updatePlant(dt: number) {
    const g = this.game, m = this.titan;
    if (!this.fist) this.fist = this.makeFist();
    const f = this.fist;
    this.plantCd -= dt * (m?.run.trick ?? 1);
    if (!m || !m.alive || m.phase > 1 || this.transT > 0 || this.relief.left) { if (this.plantT > 0) this.endPlant(); this.wasBroken = false; return; }
    const s = m.rig.sockets.handR ?? m.rig.sockets.handL;
    if (s && m.atk?.id === 'fist' && m.state === 'windup' && m.pose.t > .36) {
      s.getWorldPosition(_v);
      const k = (m.pose.t - .36) / .64;
      g.fx.spot(_v,{size: 3 + k * 2.6, color: 0xff9d3b, alpha: k*.74, glow: 1.35, sprite: SP.HALO});
      if (Math.random() < dt * 17 * k) g.fx.emit(_v,{count: 2, ringR: 1.2, speed: [.3,2.1], up: 1.8,
        life: [.26,.49], size: [.12,.26], color: 0xffb14d, glow: 3, sprite: SP.EMBER, gravity: 9});
    }
    const planted = this.plantT <= 0 && this.plantCd <= 0 && m.atk?.id === 'fist' && m.state === 'active';
    if (planted) {
      this.plantT = 2.6; this.plantCd = 8;
      this.freeze(2.6);
      this.poseOv = { action: 'attack', t: 0.82 };
      f.targetable = true;
      g.audio?.cue?.('tell_slam', { pos: m.pos, len: 0.5, vol: 0.7 });
    }
    if (this.plantT > 0) {
      this.plantT -= dt;
      if (s) s.getWorldPosition(f.pos); else f.pos.copy(m.pos);
      f.pos.y = Y;
      if (planted) g.fx.play('enemy.stamp', f.pos, undefined, 0xffad51, 1.63, 3.6);
      // Keep the punish clock just in front of the hammer from every approach.
      _v.subVectors(g.fx.cam, f.pos); _v.y = 0; _v.normalize().multiplyScalar(1.83).add(f.pos); _v.y = Y + 2.5;
      openHalo(g.fx, _v, f.radius, this.plantT / 2.6);
      // the fist burns: a column of embers and a pulse on the floor, readable from across the arena
      if (Math.random() < dt * 30) g.fx.emit(_v.set(f.pos.x, Y + 0.8, f.pos.z), { count: 2, speed: [0.8, 2.6], up: 4, life: [0.5, 0.9], size: [0.2, 0.45], color: 0xffc46a, color2: 0xff7a2a, glow: 6, sprite: SP.EMBER, radius: 1.4 });
      if (Math.random() < dt * 4) g.fx.ring(_v.set(f.pos.x, Y + 0.12, f.pos.z), 3.6, 0xffb04a, 0.45, 3);
      if (this.plantT <= 0 || m.state === 'broken') this.endPlant();
    }
    // a break in phase 1: it topples
    const broken = m.state === 'broken';
    if (broken && !this.wasBroken) {
      m.center(_v);
      g.state.events.emit('mechCue', { id: 'fist_topple', mob: m });
      g.hud.damage({ x: _v.x, y: _v.y + 3, z: _v.z }, 'TOPPLED', 'crit');
      g.cameraRig.shake(0.8); g.sfx('titan_step', { pos: m.pos, vol: 1.2 });
      g.fx.dust(_v.set(m.pos.x, Y + 0.3, m.pos.z), 30, 7);
    }
    this.wasBroken = broken;
  }
  private endPlant() {
    const m = this.titan;
    this.plantT = 0; this.fist.targetable = false;
    if (m && m.alive && this.poseOv?.action === 'attack') this.poseOv = null;
  }

  // ------------------------------------------------------------------ intro
  private startIntro() {
    const g = this.game, pl = g.player, st = g.state;
    this.setDoor(false);
    pl.controllable = false; g.combat.cancel(); pl.invuln = Math.max(pl.invuln, 20);
    const seen = !!st.flag('titan_seen');
    if (this.retry || seen) { this.beginFight(); return; }
    this.stage = 'intro'; this.introT = 0; this.introBeat = 0;
    pl.teleport(X, Y, Z + 49, Math.PI);
    g.musicOverride = 'none';
    const P = new THREE.Vector3(), L = new THREE.Vector3();
    const e = (a: number, b: number, t: number) => smooth(a, b, t);
    g.cameraRig.startCine({
      pos: () => {
        const t = this.introT;
        if (t < 3.0) { const u = e(0, 3, t); return P.set(X + 3 - u * 1.5, Y + 0.7 + u * 0.25, Z + 46 - u * 17); }
        if (t < 5.2) { const u = (t - 3) / 2.2; return P.set(X - 10 + u * 2, Y + 1.1 + u * 0.5, Z + 11 + u * 2); }
        if (t < 7.4) { const u = (t - 5.2) / 2.2; return P.set(X + 19 - u * 2, Y + 3 + u * 8, Z + 17 - u * 2); }
        if (t < 9.0) { const u = (t - 7.4) / 1.6; return P.set(X - 7 + u * 2, Y + 12.5 + u * 1.2, Z + 27 - u * 2); }
        if (t < 10.4) { const u = (t - 9.0) / 1.4; return P.set(X + 0.5, Y + 7 + u * 0.4, Z + 22 - u * 3.5); }
        const u = e(10.4, 13.8, t); return P.set(X + 2.6 - u * 0.6, Y + 1.25, Z + 55.5 + u * 1.5);
      },
      look: () => {
        const t = this.introT;
        if (t < 3.0) return L.set(X, Y + 6.5, Z);
        if (t < 5.2) return L.set(X, Y + 2 + (t - 3) * 1.6, Z);
        if (t < 7.4) return L.set(X, Y + 5 + (t - 5.2) * 2.6, Z);
        if (t < 9.0) return L.set(X, Y + 13.4, Z + 1);
        if (t < 10.4) return L.set(X, Y + 8.2, Z);
        return L.set(X, Y + 8.5, Z);
      },
      fov: 44,
    });
  }
  private updateIntro(dt: number) {
    const g = this.game, m = this.titan!, fx = g.fx;
    this.introT += dt;
    const t = this.introT;
    const beat = (n: number, at: number, fn: () => void) => { if (this.introBeat < n && t >= at) { this.introBeat = n; fn(); } };
    this.poseOv = { action: t >= 10.6 ? 'roar' : 'idle' };
    beat(1, 1.1, () => { g.sfx('crate_bump', { pos: m.pos }); g.cameraRig.shake(0.15); fx.dust(_v.set(X, Y + 0.3, Z), 8, 5); });
    beat(2, 2.0, () => { g.sfx('crate_bump', { pos: m.pos, pitch: 0.8 }); g.cameraRig.shake(0.2); fx.dust(_v.set(X + 2, Y + 0.3, Z + 2), 8, 5); });
    beat(3, 3.0, () => { g.sfx('titan_assemble', { pos: m.pos }); g.cameraRig.shake(0.35); g.musicOverride = 'boss'; });
    beat(4, 4.1, () => { g.sfx('titan_step', { pos: m.pos }); g.cameraRig.shake(0.5); fx.dust(_v.set(X - 3, Y + 0.3, Z + 1), 14, 5); });
    beat(5, 5.2, () => { g.sfx('titan_step', { pos: m.pos, pitch: 0.9 }); g.cameraRig.shake(0.5); fx.dust(_v.set(X + 3, Y + 0.3, Z + 1), 14, 5); });
    beat(6, 6.6, () => { g.sfx('crate_break', { pos: m.pos }); g.cameraRig.shake(0.3); });
    beat(7, 8.7, () => { g.sfx('warden_bash', { pos: m.pos }); g.cameraRig.shake(0.55); g.cameraRig.punch(3); });
    beat(8, 9.75, () => {
      this.core(_v); fx.flash(_v, 0xffa53a, 260, 60, 0.7); fx.ring(_v, 12, 0xffa53a, 0.7, 4); g.sfx('sentry_charge', { pos: m.pos });
      fx.emit(_v, { count: 40, speed: [4, 14], life: [0.4, 0.9], size: [0.2, 0.6], color: 0xffa53a, color2: 0xfff0c0, glow: 4, sprite: SP.EMBER, radius: 1.5 });
      g.cameraRig.punch(-5); g.renderer.post.flash.set(1, 0.7, 0.4, 0.35);
    });
    beat(9, 10.6, () => {
      g.sfx('titan_roar', { pos: m.pos }); g.cameraRig.shake(1.0); g.cameraRig.punch(9); g.haptic(120);
      fx.ring(_v.set(X, Y + 0.3, Z), 40, 0xffa53a, 1.0, 2.5);
      g.hud.banner('CRATE TITAN', "Hold until relieved", 'danger');
    });
    if (t > 10.6 && t < 13.2) {
      g.cameraRig.shake(0.55);
      if (Math.random() < dt * 30) { const a = rand(0, TAU), r = rand(8, 40); fx.dust(_v.set(X + Math.sin(a) * r, Y + 0.2, Z + Math.cos(a) * r), 2, 3); }
      if (Math.random() < dt * 18) fx.emit({ x: X + rand(-30, 30), y: Y + rand(22, 40), z: Z + rand(-10, 45) }, { count: 1, speed: [0, 1], life: [1.2, 2], size: [0.25, 0.6], color: 0xcbb68e, alpha: 0.5, gravity: 6, sprite: SP.SMOKE });
    }
    if (t >= 12) g.hooks.skipArenaScene();
  }
  private beginFight() {
    const g = this.game, m = this.titan!;
    this.stage = 'fight'; this.holdSpawn = false; this.poseOv = null;
    m.targetable = true; m.state = 'chase'; m.stT = 0; m.aggro = true; (m as any).gcd = 1.8;
    g.player.controllable = true; g.player.invuln = 1.2;
    g.musicOverride = 'boss'; g.bossSub = this.relief.phaseLabel(1);
    g.state.setFlag('titan_seen');
    this.shieldT = 0;
  }

  // ------------------------------------------------------------------ phases
  /** Stop whatever the Titan is doing and hold it in place for `dur` seconds. */
  private freeze(dur: number) {
    const m = this.titan!, mm = m as any;
    mm.endTele?.(); mm.locked = false;
    if (m.atk) { this.game.mobs.release(m); m.atk = null; }
    m.lift = 0; m.state = 'stun'; m.stT = -(dur - 0.6);
  }
  private transition(p: number) {
    const g = this.game, m = this.titan!, fx = g.fx, pl = g.player;
    if (this.stage !== 'fight') return;
    const dur = p >= 3 ? 5.2 : 4.6;
    this.transT = dur; m.invuln = true; m.dmgTakenMul = 1;
    this.dropShield(false);
    this.freeze(dur);
    this.poseOv = { action: 'roar' };
    this.after(dur - 1.2, () => { if (this.titan === m) this.poseOv = null; });
    this.after(dur, () => { if (this.titan === m && m.alive) { m.invuln = false; m.state = 'chase'; m.stT = 0; (m as any).gcd = 0.8; } });
    g.sfx('titan_phase', { pos: m.pos }); g.sfx('titan_roar', { pos: m.pos, delay: 0.25 });
    g.cameraRig.shake(1.0); g.cameraRig.punch(8); g.haptic(150); g.slowMo(0.45, 0.9);
    fx.ring(_v.set(m.pos.x, Y + 0.3, m.pos.z), 46, p >= 3 ? 0x7ff0ff : 0xffa53a, 1.1, 3);
    g.renderer.post.flash.set(1, p >= 3 ? 0.5 : 0.75, p >= 3 ? 0.4 : 0.35, 0.3);
    // shove the player clear of the falling armour
    const dx = pl.pos.x - m.pos.x, dz = pl.pos.z - m.pos.z, d = Math.hypot(dx, dz) || 1;
    if (d < 20) pl.knockback(dx / d, dz / d, 16, 5);
    g.bossSub = this.relief.phaseLabel(p);
    this.setLook(Math.min(3, p));
    g.combat.clearShots();
    if (p === 2) {
      g.hud.banner('LEFT JACK HOLDING', 'Divert the lit pylon to the right jack', 'danger');
      this.drops.forEach((d, i) => this.after(0.9 + i * 0.55, () => this.startDrop(d)));
      this.shieldT = 2;
    } else {
      g.hud.banner('RIGHT JACK HOLDING', 'Ring the crew bell by the entrance', 'danger');
      g.musicOverride = 'boss3';
      for (const d of this.drops) if (d.state === 0) this.after(rand(0.6, 3.5), () => this.startDrop(d));
      this.p3T = 0; this.ventT = 2.2; this.ventK = Math.floor(rand(0, 8));
    }
  }

  // ---- phase 2: hanging crates ----
  private startDrop(d: Drop) {
    if (d.state !== 0 || this.stage !== 'fight') return;
    d.state = 1; d.t = 0;
    d.tele = this.game.fx.telegraph({ shape: 0, x: d.x, y: Y, z: d.z, radius: 6.5, dur: 1.5, color: 0xffa53a });
    this.game.sfx('rope_creak', { pos: { x: d.x, y: Y + 10, z: d.z } });
  }
  private updateDrops(dt: number) {
    const g = this.game, fx = g.fx;
    for (const d of this.drops) {
      if (d.state === 0 || d.state === 3) { if (d.state === 0) d.mesh.rotation.z = Math.sin(this.t * 0.7 + d.x) * 0.03; continue; }
      d.t += dt;
      if (d.state === 1) {
        d.mesh.rotation.z = Math.sin(d.t * 26) * 0.05 * (d.t / 0.9);
        d.pin.position.z=.40*clamp01((d.t-.76)/.14);
        if (d.t >= 0.9) d.state = 2;
      } else {
        const u = clamp01((d.t - 0.9) / 0.6);
        d.mesh.position.y = Y + CASE_PICKUP + CRATE_Y * (1 - u * u);
        d.mesh.rotation.x = .18*Math.sin(Math.PI*u);
        d.mesh.rotation.z *= 1-u;
        if (u >= 1) {
          d.state = 3; d.mesh.visible = false; d.tele = null;
          _v.set(d.x, Y + 1.2, d.z);
          // sized to the crate, not the room: six of these land in ten seconds, and at the old size
          // (blast 2.4, sixteen 4 m puffs) their dust and glow hid the Titan for half the phase
          fx.explosion(_v, 1.2, 0xffa53a); fx.chunks(_v, 16, [0xb89060, 0x94703f, 0x6e4c2c], 9, 0.36, T.CRATE); fx.dust(_v, 8, 2.8);
          fx.ring(_v.set(d.x, Y + 0.3, d.z), 8, 0xffa53a, 0.5, 3);
          g.sfx('crate_break', { pos: _v }); g.sfx('explosion', { pos: _v });
          const pd = Math.hypot(g.player.pos.x - d.x, g.player.pos.z - d.z);
          g.cameraRig.shake(clamp(0.9 - pd * 0.012, 0.25, 0.9));
          if (pd < 6.8 && this.titan) g.combat.hurtPlayer(this.titan.dmg * 1.15, _v, 9, this.titan, false, 'Falling cargo', 'Leave the red circle');
        }
      }
    }
  }

  // ---- phase 2: shield + pylons ----
  private raiseShield() {
    const g = this.game, m = this.titan!;
    this.shieldOn = true; m.dmgTakenMul = 0.1; this.shield.visible = true;
    // the pylon furthest from being a chore: nearest to the player that was not used last
    let best = -1, bd = 1e9;
    for (const p of this.pylons) { if (p.i === this.lastPylon) continue; const d = Math.hypot(p.pos.x - g.player.pos.x, p.pos.z - g.player.pos.z); if (d < bd) { bd = d; best = p.i; } }
    const p = this.pylons[best]; p.lit = true; p.targetable = true; this.lit = best; this.lastPylon = best;
    g.sfx('sentry_charge', { pos: m.pos }); g.sfx('shockwave', { pos: m.pos }); g.cameraRig.shake(0.4);
    g.fx.ring(_v.set(m.pos.x, Y + 0.3, m.pos.z), 14, 0xa2bdb2, 0.6, 1.6);
  }
  private dropShield(burst: boolean) {
    if (!this.shieldOn) return;
    const m = this.titan!;
    this.shieldOn = false; m.dmgTakenMul = 1;
    if (this.lit >= 0) { const p = this.pylons[this.lit]; p.lit = false; p.targetable = false; p.cool = 1; }
    this.lit = -1;
    if (burst) {
      this.core(_v);
      this.game.fx.dust(_v,10,1.9);
      this.game.fx.emit(_v, { count: 18, speed: [5, 15], life: [0.2, 0.55], size: [0.08, 0.22], color: 0xcbd5ba, color2: 0xcd9254, glow: 1.5, sprite: SP.SHARD, gravity: 12, radius: 6 });
    }
  }
  private overload(p: Pylon) {
    const g = this.game, m = this.titan, fx = g.fx;
    if (!p.lit || !m || !m.alive || this.stage !== 'fight') return;
    this.transfer('pylon');
    this.core(_v2);
    this.boltT = 1; this.boltFrom.copy(p.top);
    fx.flash(p.top,0xcbd0ad,65,15,.20);
    fx.emit(p.top,{count:17,speed:[3,11],up:2,life:[.15,.45],size:[.04,.12],color:0xe1c098,color2:0x996837,glow:1.3,sprite:SP.EMBER,gravity:15});
    p.flash = 1;
    this.dropShield(true);
    g.sfx('explosion_big', { pos: m.pos }); g.sfx('sentry_zap', { pos: p.pos }); g.sfx('block');
    g.cameraRig.shake(0.9); g.cameraRig.punch(6); g.haptic(90); g.hitStop(0.12); g.slowMo(0.4, 0.6);
    g.renderer.post.flash.set(.72,.78,.64,.10);
    // damage window
    const open = 6.5;
    this.freeze(open); m.dmgTakenMul = 1.5; this.openT = open;
    this.shieldT = open + 24;
  }
  private updateShield(dt: number) {
    const g = this.game, m = this.titan!, fx = g.fx;
    if (m.phase === 2 && !this.relief.right && this.transT <= 0 && !this.shieldOn && this.openT <= 0) {
      this.shieldT -= dt;
      if (this.shieldT <= 0 && (m.state === 'chase' || m.state === 'recover')) this.raiseShield();
    }
    if (this.openT > 0) {
      this.openT -= dt;
      if (Math.random() < dt * 14) { this.core(_v); fx.emit(_v, { count: 2, speed: [2, 8], life: [0.2, 0.5], size: [0.1, 0.25], color: 0xc2d5c6, glow: 1.8, sprite: SP.STREAK, stretch: 0.1, radius: 4 }); }
      if (this.openT <= 0 && m.alive) m.dmgTakenMul = 1;
    }
    this.tether.visible = this.shieldOn && this.lit >= 0;
    this.boltT = Math.max(0, this.boltT - dt / 0.75);
    this.bolt.visible = this.boltT > 0;
    if (this.bolt.visible) {
      this.core(_v2); const e = this.boltT * this.boltT;
      this.span(this.bolt, this.boltFrom, _v2, .18 + .67 * e);
      this.boltM.uniforms.uK.value = .8 + .72 * e;
    }
    // shell follows the Titan; dim it when the camera is close so it never floods the screen
    { const cam = g.camera.position; (this.shieldMat.uniforms.uColor.value as THREE.Color).setHex(0x7bd9d1).multiplyScalar(.42 + .61 * smooth(9, 34, Math.hypot(cam.x - m.pos.x, cam.z - m.pos.z))); }
    this.shieldK = lerp(this.shieldK, this.shieldOn ? 1 : 0, 1 - Math.exp(-dt * (this.shieldOn ? 5 : 9)));
    this.shieldMat.uniforms.uOpen.value = 1 - this.shieldK;
    this.shield.visible = this.shieldK > 0.02;
    this.shield.position.set(m.pos.x, Y + 8.5, m.pos.z); this.shield.rotation.y += dt * 0.25;
    // The mechanic chip tracks this live cable and clears the instant power changes hands.
    if (this.shieldOn && this.lit >= 0) {
      const p = this.pylons[this.lit];
      this.core(_v2); this.span(this.tether, p.top, _v2, .105 + Math.sin(this.t * 7) * .018);
      this.tetherMat.uniforms.uK.value = .66 + Math.sin(this.t * 5) * .10;
    }
    for (const p of this.pylons) {
      p.cool = Math.max(0, p.cool - dt / 20); p.flash = Math.max(0, p.flash - dt * 1.5);
      const c = (p.glass.material as THREE.MeshBasicMaterial).color;
      if (p.lit) { const k = 1.08 + Math.sin(this.t * 4) * .12; c.setRGB(.57*k,.89*k,.74*k); }
      else if (p.flash > 0) c.setRGB(.06+1.7*p.flash,.08+1.2*p.flash,.07+.68*p.flash);
      else c.setRGB(.051+p.cool*.42,.084+p.cool*.09,.075);
      const target=p.lit?SWITCH_LIVE:SWITCH_REST;
      p.signal.rotation.z += (target-p.signal.rotation.z)*(1-Math.exp(-dt*7));

    }
  }

  // ---- phase 3: vents + exposed core ----
  private updateVents(dt: number) {
    const g = this.game, m = this.titan!, fx = g.fx, pl = g.player;
    if (m.phase >= 3 && this.transT <= 0.01 && m.alive) {
      this.p3T += dt;
      // soft enrage: its attack clock runs up to 40% faster the longer phase 3 lasts
      (m as any).gcd -= dt * 0.4 * clamp01((this.p3T - 40) / 60);
      this.ventT -= dt;
      if (this.ventT <= 0) {
        // soft enrage: more wedges, faster cycle
        const n = this.p3T > 85 ? 4 : this.p3T > 40 ? 3 : 2;
        this.ventT = lerp(7.6, 5.2, clamp01(this.p3T / 100));
        const sets: Record<number, number[]> = { 2: [0, 4], 3: [0, 3, 5], 4: [0, 2, 4, 6] };
        for (const o of sets[n]) {
          const k = (this.ventK + o) % 8;
          this.vents.push({ k, t: 0, tick: 0, fire: null, tele: fx.telegraph({ shape: 1, x: X, y: Y, z: Z, radius: 57, inner: 11, angle: Math.PI / 8, yaw: k * Math.PI / 4, dur: 1.7, color: 0xff7a2a }) });
        }
        this.ventK = (this.ventK + 1) % 8;
        g.sfx('lift_start', { vol: 0.7 });
      }
    }
    const pa = Math.atan2(pl.pos.x - X, pl.pos.z - Z), pr = Math.hypot(pl.pos.x - X, pl.pos.z - Z);
    for (let i = this.vents.length - 1; i >= 0; i--) {
      const v = this.vents[i], a = v.k * Math.PI / 4;
      const sin = Math.sin(a), cos = Math.cos(a);
      const slot = () => {
        const r = furnaceSlot(), offset = rand(.24, .83) * (Math.random() < .5 ? -1 : 1);
        return _v.set(X + sin*r + cos*offset, Y + .07, Z + cos*r - sin*offset);
      };
      v.t += dt;
      const bed = this.ductBeds[v.k];
      bed.visible = true;
      const heat = smooth(.15, 1.83, v.t) * (1 - smooth(3.64, 4, v.t));
      bed.material.color.setRGB(.11 + .93*heat, .041 + .26*heat, .016 + .038*heat);
      if (v.t < 1.7) {
        if (Math.random() < dt * 7) fx.emit(slot(), { count: 1, speed: [.3, 1.1], up: 2,
          life: [.18, .38], size: [.045, .12], color: 0xeeb470, glow: 1.6, sprite: SP.EMBER });
        continue;
      }
      if (!v.fire) {
        v.tele = null;
        v.fire = fx.telegraph({ shape: 1, x: X, y: Y, z: Z, radius: 57, inner: 11, angle: Math.PI / 8, yaw: a, dur: 0.12, color: 0xff4a14, hold: true });
        g.sfx('welder_flame', { pos: { x: X + Math.sin(a) * 30, y: Y, z: Z + Math.cos(a) * 30 } }); g.sfx('explosion', { vol: 0.6 });
        g.cameraRig.shake(0.3);
      }
      const ft = v.t - 1.7;
      // The floor marking spans the burn sector; pressure escapes through the two louvre banks.
      const bursts = Math.floor(dt * 32 + Math.random());
      for (let j = 0; j < bursts; j++) {
        const source = slot();
        fx.emit(source, { count: 1, speed: [.15, .65], up: rand(3.4, 6.7), life: [.28, .49],
          size: [.29, .53], grow: 1.3, color: 0xf9c686, color2: 0xb5532c, glow: 1.7, sprite: SP.SMOKE, alpha: .79 });
        fx.emit(source, { count: 1, speed: [.35, 1.8], up: 3.9, gravity: 6, life: [.26, .64],
          size: [.04, .12], color: 0xe9ab64, color2: 0xa05e35, glow: 1.65, sprite: SP.EMBER });
        if (Math.random() < .07) fx.flash(source, 0xf89b55, 17, 9, .23);
      }
      // burn
      v.tick -= dt;
      if (v.tick <= 0 && pr > 11.5 && Math.abs(angleDiff(pa, a)) < Math.PI / 8 && Math.abs(pl.pos.y - Y) < 2.2) {
        v.tick = 0.45;
        g.combat.hurtPlayer(m.dmg * 0.42, _v.set(pl.pos.x, Y, pl.pos.z), 0, m, true, 'Pressure vent', 'Stand between the vents');
      }
      if (ft > 2.3 || !m.alive) { bed.visible = false; fx.endTelegraph(v.fire); this.vents.splice(i, 1); }
    }
    // Pressure falls as the steam clears. This is the opening to strike.
    const exposed = m.phase >= 3 && m.alive && m.state === 'recover' && m.atk?.id === 'blowoff';
    if (exposed && !this.coreOpen) {
      this.coreOpen = true; m.stT = -2.6; m.dmgTakenMul = 1.75;
      this.core(_v); fx.flash(_v, 0xffaf62, 32, 10, .5); g.sfx('sparks', { pos: m.pos });
      if (!this.coreSeen) { this.coreSeen = true; g.hud.log('Core overheated · +75% damage while the steam clears'); }
    } else if (!exposed && this.coreOpen) { this.coreOpen = false; if (m.alive && this.openT <= 0) m.dmgTakenMul = 1; }
    if (this.coreOpen && Math.random() < dt * 12) {
      this.core(_v);
      fx.emit(_v, { count: 2, speed: [1.2, 4], up: 1.8, gravity: 6, life: [.25, .62],
        size: [.06, .15], color: 0xffc77d, color2: 0xb36136, glow: 1.9, sprite: SP.EMBER, radius: .47 });
    }
  }

  // ------------------------------------------------------------------ victory
  /** An interrupted first release reopens the original hall, with both props
   * seated. No combat, kill event, XP or physical reward is repeated. */
  private replayRelease() {
    const m = this.titan!;
    this.restoringRelease = this.holdSpawn = false;
    this.setDoor(false, true); this.setLook(3);
    this.relief.left = this.relief.right = this.relief.recalled = this.relief.vented = true;
    this.relief.advance(6); this.support.update(1, this.t, this.relief);
    this.game.player.teleport(X, Y, Z + 14, Math.PI);
    m.name = 'Crate Titan'; m.state = 'dead'; m.stT = 0;
    m.hp = 0; m.alive = m.targetable = false; m.phase = m.pose.phase = 3;
    this.onTitanDeath(true);
    // Pre-roll the released arms. The replay opens at the end of phase three.
    for (let i = 0; i < 20; i++) m.rig.update(.1, m.pose);
  }
  private onTitanDeath(replay = false) {
    const g = this.game, m = this.titan!, st = g.state, pl = g.player;
    this.stage = 'dying'; this.deathT = 0; this.holdDead = true; this.poseOv = { action: 'death', t: 0 };
    { const dx = m.pos.x - X, dz = m.pos.z - Z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, 40 / d); this.deathPos.set(X + dx * k, Y, Z + dz * k); }
    this.timers.length = 0;
    this.firstKill = replay || !st.flag('titan_dead');
    if (!replay) st.commitReward(() => {
      st.setFlag('titan_dead');
      if (this.firstKill) {
        if (!st.flag('titan_chest')) st.setFlag('titan_manifest');
        g.hooks.queueArenaRelease?.();
        st.addXp(12000);
      }
      // The six beats and the handover belong to the same durable save.
      deliver(st, 6 * (this.firstKill ? 260 : 90), { core: 3, cell: 6 });
    });
    for (const v of this.vents) { g.fx.endTelegraph(v.tele); g.fx.endTelegraph(v.fire); }
    this.vents.length = 0;
    for (const bed of this.ductBeds) bed.visible = false;
    this.dropShield(false); this.shieldK = 0; this.shield.visible = false; this.openT = 0; this.coreOpen = false;
    this.tether.visible = false; this.bolt.visible = false; this.boltT = 0;
    for (const d of this.drops) if (d.tele) { g.fx.endTelegraph(d.tele); d.tele = null; if (d.state === 1 || d.state === 2) { d.state = 0; d.mesh.position.y = Y + CRATE_Y + CASE_PICKUP; d.mesh.rotation.x = d.mesh.rotation.z = d.pin.position.z = 0; } }
    g.mobs.clear((x) => x !== m); g.combat.clearShots();
    pl.invuln = Math.max(pl.invuln, 14); pl.controllable = false; g.combat.cancel();
    g.bossSub = null; g.musicOverride = 'none';
    g.slowMo(0.18, 2.4); g.hitStop(0.18); g.cameraRig.shake(1.0); g.haptic(200);
    g.renderer.post.flash.set(.75,.55,.38,.13);
    g.sfx('titan_death', { pos: m.pos });
    const P = new THREE.Vector3(), L = new THREE.Vector3(), cx = m.pos.x, cz = m.pos.z;
    const a0 = Math.atan2(pl.pos.x - cx, pl.pos.z - cz);
    g.cameraRig.startCine({
      pos: (t) => { const a = a0 + 0.5 + t * 0.16, r = 36 - Math.min(8, t * 0.9); return P.set(cx + Math.sin(a) * r, Y + 6 + t * 0.7, cz + Math.cos(a) * r); },
      look: (t) => L.set(cx, Y + Math.max(2.5, 9 - t * 0.8), cz), fov: 50,
    });
  }
  private updateDying(_dt: number, rdt: number, skip = false) {
    const g = this.game, m = this.titan, fx = g.fx;
    const before = this.deathT;
    this.deathT = skip ? 10.8 : before + rdt * (this.firstKill ? 10.8 / 20 : 2.7);
    const t = this.deathT;
    const beat = (at: number, fn: () => void) => { if (before < at && t >= at) fn(); };
    // Keep the payouts, chest and lift on their ordinary crossings. Fast-forward
    // the rig without throwing every missed plate through the player's view.
    if (skip) {
      g.slowMo(1, 0);
      this.holdDead = false;
      this.setLook(1);
      // Retire it now. Mob.finishDeath would otherwise schedule a second
      // explosion and camera kick after control has returned.
      if (m && g.mobs.list.includes(m)) g.mobs.remove(m);
    }
    if (m && this.holdDead) {
      this.poseOv = { action: 'death', t: clamp01(t / 7.2) };
      const shakeLoose = (socket: string, size: number) => {
        const joint = m.rig.sockets[socket];
        if (joint) joint.getWorldPosition(_v); else m.center(_v);
        fx.chunks(_v, 4, [0x565950,0x816b4e,0x393b36], 2.9, size*.12, T.METAL, 'plate');
        fx.smoke(_v, 2, size*.48, 0x81786c, .34);
        if (socket === 'core') {
          m.rig.sockets.muzzle?.getWorldPosition(_v);
          fx.emit(_v,{count:9,additive:false,speed:[.35,1.2],up:-1.3,gravity:15,life:[.4,.85],
            size:[.035,.09],color:0x625345,color2:0x342e28,glow:0,sprite:SP.EMBER});
          fx.emit(_v, {count:8, speed:[1,3.2], up:.6, gravity:12, life:[.24,.55],
            size:[.04,.09], color:0xda8649, color2:0x95512f, glow:1, sprite:SP.EMBER});
          fx.flash(_v,0xd78b4e,22,9,.20);
        }
        g.sfx('crate_bump', {pos:_v,pitch:1.10-size*.14,vol:.8});
        g.cameraRig.shake(.7); g.haptic(60);
      };
      beat(.9, () => shakeLoose('handL',2.4)); beat(1.7, () => shakeLoose('handR',2.4));
      beat(2.6, () => shakeLoose('head',3)); beat(3.5, () => shakeLoose('core',3.4));
      beat(4.4, () => shakeLoose('footL',2.2)); beat(5.0, () => shakeLoose('footR',2.2)); beat(5.8, () => shakeLoose('core',3.8));
      if (Math.random() < rdt*4) {
        this.core(_v); _v.x += rand(-1.7,1.7); _v.y += rand(-.8,.8);
        fx.smoke(_v,1,1.35,0x655f55,.27);
      }
      if (t >= 7.2) {
        // The chassis bottoms out. Its last fittings hit the same deck as the loot.
        this.holdDead = false; m.stT = 1;
        m.center(_v); _v.y = Y + 4;
        fx.chunks(_v,12,[0x454941,0x755f49,0x9b8060],5,.38,T.METAL,'plate');
        for (let i=0;i<6;i++) {
          const a = i*TAU/6;
          _v.set(m.pos.x+Math.cos(a)*4,Y+.18,m.pos.z+Math.sin(a)*4);
          fx.dust(_v,5,1.9,0x837967);
        }
        g.sfx('boss_slam', { pos: _v, pitch: .78 }); g.sfx('kill_big', { pos: _v }); g.cameraRig.shake(1.0); g.cameraRig.punch(7); g.haptic(200);
        g.renderer.post.flash.set(.71,.52,.35,.12);
        this.setLook(1);
      }
    }
    beat(7.9, () => {
      g.musicOverride = this.firstKill ? 'none' : 'victory';
      g.hud.banner('CRATEFALL', this.firstKill ? 'The props hold. The shift is over.' : 'Relief drill complete', 'level');
      const D = this.deathPos;
      this.chest.position.set(D.x, Y, D.z); if (Math.hypot(D.x - X, D.z - EXIT_Z) < 10) this.chest.position.z -= 12;
      this.chest.rotation.y = Math.atan2(g.player.pos.x - this.chest.position.x, g.player.pos.z - this.chest.position.z);
      this.chestUse.copy(this.chest.position).setY(Y + 1);
      this.chest.visible = true; fx.dust(this.chest.position,5,.65,0x887762);
    });
    // Loose salvage still rolls onto the floor on the original six beats.
    for (let i = 0; i < 6; i++) beat(8.3 + i * 0.35, () => {
      _v.set(this.deathPos.x + rand(-3, 3), Y + 2.5, this.deathPos.z + rand(-3, 3));
      g.loot.showDelivery(_v, [i % 2 === 0 ? 'core' : 'cell'], 2.2);
      if (i === 0) g.sfx('coin', {vol:.55,pitch:.82});
    });
    beat(10.8, () => {
      const dx = g.player.pos.x - this.chest.position.x, dz = g.player.pos.z - this.chest.position.z;
      g.cameraRig.endCine();
      g.cameraRig.snap(Math.hypot(dx,dz) > 1 ? Math.atan2(dx,dz) : g.cameraRig.yaw, .12);
      g.player.controllable = true; g.player.invuln = 2;
      this.stage = 'done'; this.titan = null; this.poseOv = null;
      this.exitGate.visible = true;
      this.setDoor(true);
      g.combat.checkpoint = { x: X, y: Y, z: SPAWN_Z, yaw: Math.PI };
      if (this.firstKill) g.musicOverride = 'victory';
      this.after(7, () => { if (this.game.interior === 'arena') this.game.musicOverride = 'dungeon'; });
    });
  }
  private loot() {
    const g = this.game;
    if (this.looted || this.stage !== 'done' || g.interior !== 'arena' || !this.chest.visible) return;
    // Release the fittings over the near lip of the open bin.
    const pos = this.chest.localToWorld(new THREE.Vector3(0, 1.10, .99));
    this.looted = true; g.sfx('chest_open'); g.haptic(40);
    const first = !g.state.flag('titan_chest');
    const manifest = first ? TITAN_BOX.parts : { core:1, cell:2, lens:2, kit:2 };
    g.state.commitReward(() => {
      if (first) claimTitanBox(g.state);
      else deliver(g.state,500,manifest);
    });
    g.loot.showDelivery(pos, Object.keys(manifest), .75);
    g.fx.smoke(pos,3,.38,0x9c8e76,.25);
  }

  // ------------------------------------------------------------------ frame
  update(dt: number, rdt: number) {
    const g = this.game;
    if (this.stage === 'idle') return;
    const entryReady = this.stage === 'wait' || this.stage === 'done' ? 1 : 0;
    this.entryLift.setOpen(this.entryLift.open + Math.max(-rdt, Math.min(rdt, entryReady - this.entryLift.open)));
    if (g.interior !== 'arena') { if (!g.travelling) this.shutdown(); return; }   // left by some other road (fast travel, dev teleport)
    this.t += rdt;
    const crossing = this.relief.recalled && !this.relief.crewClear;
    this.relief.advance(dt);
    if (this.stage==='fight' && this.titan) g.bossSub = this.relief.phaseLabel(this.titan.phase);
    if (crossing && this.relief.crewClear && this.stage==='fight') {
      g.sfx('lift_start', {pos:VENT,vol:.72,pitch:1.24});
    }
    this.support.update(dt, this.t, this.relief, this.stage === 'fight' ? g.fx : undefined);
    this.exhaust.update(dt, this.vents.some(v => v.fire));
    if (g.renderer.quality.name !== 'low') {
      g.mirror.show(g.player.root);
      if (this.titan) g.mirror.show(this.titan.rig.root);
    }
    const pl = g.player, m = this.titan;
    for (let i = this.timers.length - 1; i >= 0; i--) { const q = this.timers[i]; q.t -= dt; if (q.t <= 0) { this.timers.splice(i, 1); q.fn(); } }
    // door
    {
      const d = this.door, target = d.want ? 1 : 0;
      if (d.open !== target) {
        d.open = target > d.open ? Math.min(1, d.open + rdt / 0.9) : Math.max(0, d.open - rdt / 0.4);
        this.placeDoor();
      }
    }
    // the hall's mood follows the phase
    {
      const L = this.look, tg = LOOKS[this.lookPhase], k = 1 - Math.exp(-rdt * 1.4);
      const C = this.lookC;
      L.fog = C.fog.lerp(_c2.setHex(tg.fog), k).getHex(); L.hemiSky = C.hemiSky.lerp(_c2.setHex(tg.hemiSky), k).getHex();
      L.hemiGround = C.hemiGround.lerp(_c2.setHex(tg.hemiGround), k).getHex(); L.light = C.light.lerp(_c2.setHex(tg.light), k).getHex();
      L.fogD = lerp(L.fogD, tg.fogD, k); L.hemiI = lerp(L.hemiI, tg.hemiI, k); L.lightI = lerp(L.lightI, tg.lightI, k);
      this.lampCol.lerp(_c2.setHex(tg.lamp), k);
      this.lampFlick = Math.max(0, this.lampFlick - rdt * 2);
      const pulse = this.lookPhase >= 3 ? 0.8 + Math.sin(this.t * 5) * 0.2 : 1;
      this.lamps.color.copy(this.lampCol).multiplyScalar(1.35 * pulse);
      (this.shaftM.uniforms.uColor.value as THREE.Color).copy(this.lampCol);
    }
    // safety net: nobody leaves the hall through the floor
    if (pl.pos.y < Y - 5 && !g.travelling) {
      const inAlcove = pl.pos.z > Z + 55;
      const d = Math.hypot(pl.pos.x - X, pl.pos.z - Z) || 1, k = inAlcove ? 1 : Math.min(1, 52 / d);
      pl.teleport(inAlcove ? X : X + (pl.pos.x - X) * k, Y + 0.6, inAlcove ? SPAWN_Z : Z + (pl.pos.z - Z) * k);
      this.rescues++;
    }
    // scripted holds
    if (m && this.holdSpawn) { m.state = 'spawn'; m.stT = 0; m.yaw = 0; }
    if (m && this.holdDead) m.stT = 0;

    switch (this.stage) {
      case 'wait': {
        if (this.restoringRelease) {
          if (!g.travelling && !g.fadeHold) this.replayRelease();
          break;
        }
        const dz = pl.pos.z - Z;
        if (dz < 51 && !pl.dead && Math.hypot(pl.pos.x - X, dz) < 56) this.startIntro();
        break;
      }
      case 'intro': this.updateIntro(rdt); break;
      case 'fight': {
        if (!m) break;
        if (this.transT > 0) {
          this.transT -= dt;
          if (Math.random() < dt * 20) { const a = rand(0, TAU), r = rand(5, 30); g.fx.dust(_v.set(m.pos.x + Math.sin(a) * r, Y + 0.2, m.pos.z + Math.cos(a) * r), 1, 2); }
          if (this.transT > 1.2) g.cameraRig.shake(0.35);
        }
        this.updateShield(dt);
        this.updateVents(dt);
        this.updatePlant(dt);
        // footfalls
        if (m.alive && m.pose.action === 'move' && m.state === 'chase') {
          this.stepAcc += Math.min(3.2, 0.9 + m.pose.speed * 0.45) * dt;
          if (this.stepAcc > Math.PI) {
            this.stepAcc -= Math.PI; this.foot ^= 1;
            const s = m.rig.sockets[this.foot ? 'footL' : 'footR'];
            if (s) s.getWorldPosition(_v); else _v.copy(m.pos);
            _v.y = Y + 0.3;
            g.fx.dust(_v, 8, 3.5); g.sfx('titan_step', { pos: _v });
            g.cameraRig.shake(clamp(0.42 - Math.hypot(pl.pos.x - m.pos.x, pl.pos.z - m.pos.z) * 0.006, 0.1, 0.42));
          }
        }
        break;
      }
      case 'dying': this.updateDying(dt, rdt); break;
      case 'done': {
        this.exitRise = Math.min(1, this.exitRise + rdt * 0.5);
        const e = 1 - Math.pow(1 - this.exitRise, 3);
        this.exitGate.position.y = Y - 9 + 9 * e;
        this.exitLift.setOpen(clamp01((this.exitRise - 0.7) / 0.3));
        if (this.exitRise >= 1) this.exitLift.land(true);
        if (this.exitRise < 1 && Math.random() < rdt * 20) g.fx.dust(_v.set(X + rand(-4, 4), Y + 0.2, EXIT_Z + rand(-2, 2)), 2, 2);
        if (this.looted && this.chestOpen < 1) { this.chestOpen = Math.min(1, this.chestOpen + rdt * 3); this.chestLid.rotation.x = -1.9 * (1 - Math.pow(1 - this.chestOpen, 3)); }
        break;
      }
    }
    this.updateDrops(dt);
  }
}

export function start(game: Game) { (game as any).arena = new Arena(game); }
