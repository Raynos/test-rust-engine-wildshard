// The Undercroft, drawn: every layout shape as dressed stone lit by the layout's own lights
// (braziers, signal glass, the crack of daylight over the landing) plus the player's lantern;
// stairs from the ramps; doors, the collapsing plate, chimes and chests follow G.dungeon's state.
import * as THREE from 'three';
import { G } from '../core/g.ts';
import { Builder, MAT_ID } from './undercroftStone.ts';
import { BELL_TAG, bellOcclusion, bellRail, PIVOT_Y, singingBell, STRIKE_Y } from './chimeRail.ts';
import { balanceHouses, hangingHand } from './balanceHouse.ts';
import { greatMural } from './greatMural.ts';
import { foot, resonator } from './acousticMetal.ts';
import { heartCut } from '../entities/heartStone.ts';
import { apertureLight, apertures, supplyWell } from './galleryLight.ts';
import { GalleryDust } from './galleryDust.ts';
import { keepersRest } from './keepersRest.ts';
import { keeperHoist } from './keeperHoist.ts';
import { oculus } from './oculus.ts';
import { stoneLight } from './stoneLight.ts';
import { handSeal } from './voiceGlyph.ts';
import { VOICE_COLOR } from '../dungeon/signals.ts';
import { U } from './atmosphere.ts';
import type { BoxShape, CylShape, UndercroftLayout } from '../dungeon/layout.ts';

const MAXL = 20;

const VERT = /* glsl */ `
attribute float aMat, aShade;
varying vec3 vRay;
varying float vShade;
uniform vec4 uLPos[${MAXL}];
uniform vec3 uLCol[${MAXL}];
varying vec3 vW; varying vec3 vN; varying vec3 vLight; varying float vMat;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vMat = aMat;
  vShade=aShade;
  vRay=vec3(0.);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${MAXL}; i++) {
    vec3 d = uLPos[i].xyz - w.xyz;
    float dist = length(d);
    float r = uLPos[i].w;
    float att = max(0.0, 1.0 - dist / r);
    att = att * att / (1.0 + dist * dist * 0.02);
    float nl = max(dot(vN, d / max(dist, 0.001)), 0.0) * 0.8 + 0.2;
    acc += uLCol[i] * att * nl;
    vRay+=d/max(dist,.001)*dot(uLCol[i],vec3(.23,.61,.16))*att*nl;
  }
  vLight = acc;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SPRITE_VERT = /* glsl */ `
attribute vec3 aCenter; attribute vec4 aInfo; // size, kind (0 glow, 1 flame, 2 shaft), level index, seed
attribute vec3 aColor;
uniform float uLvl[48];
uniform float uTime;
varying vec2 vUv; varying vec3 vCol; varying float vKind; varying float vSeed;
void main() {
  vUv = uv; vKind = aInfo.y; vSeed = aInfo.w;
  float lvl = uLvl[int(aInfo.z + 0.5)];
  // soft glows fade as the camera walks into them, or a brazier at arm's length fills the screen
  vCol = aColor * lvl * (aInfo.y < 0.5 ? smoothstep(2.0, 9.0, distance(cameraPosition, aCenter)) : 1.0);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = aInfo.y > 0.5 ? vec3(0.0, 1.0, 0.0) : vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float s = aInfo.x;
  vec2 o = uv - 0.5;
  vec3 p = aCenter + right * o.x * s * (aInfo.y > 1.5 ? 0.45 : (aInfo.y > 0.5 ? 0.6 : 1.0)) + up * (aInfo.y > 0.5 ? (uv.y) : o.y) * s * (aInfo.y > 1.5 ? -1.0 : 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const SPRITE_FRAG = /* glsl */ `
precision highp float;
uniform float uTime,uFlameMotion;
varying vec2 vUv; varying vec3 vCol; varying float vKind; varying float vSeed;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  float a;
  vec3 col = vCol;
  if (vKind < 0.5) {
    float d = length(vUv - 0.5) * 2.0;
    a = pow(max(0.0, 1.0 - d), 2.2);
  } else if (vKind < 1.5) {
    // An uneven bed of coals, two torn outer tongues and a white centre.
    // Advect each layer up the brazier. The front edge breaks before
    // the tip so the outline keeps changing even in the short wall lamps.
    float y=vUv.y,t=uTime*uFlameMotion+vSeed*13.;
    float x=vUv.x-.5;
    float q=vnoise(vec2(5.*x+t*.28,4.*y-1.86*t));
    float r=vnoise(vec2(11.*x+q*1.4,6.1*y-3.04*t));
    float f=vnoise(vec2(x*18.+r*1.45,11.*y-3.74*t));
    float h=y+.136*(r-.5)+.115*(f-.5);
    float sway=(.122*sin(4.12*t-6.*y)+.32*(q-.5))*y;
    float edge=abs(x-sway)*1.9+h*.68+.39*(.54-r)+.12*(.5-f);
    float gas=1.-smoothstep(.36,.53,edge);
    float a1=abs(x+.198-.11*y-.16*(q-.5))+.25*h;
    float a2=abs(x-.22-.126*(r-.5))+.28*h;
    float wick=1.-smoothstep(.078,.19,min(a1,a2)+.064*(.5-f));
    float heat=(1.-smoothstep(.05,.384,edge))*smoothstep(.67,.96,.98-y*.74+.31*q);
    float base=smoothstep(.0,.065,y)*(1.-smoothstep(.79,.99,y))*(1.-smoothstep(.421,.495,abs(x)));
    a=base*clamp(gas+wick*.79,0.,1.);
    col=vCol*(mix(vec3(1.28,.42,.09),vec3(1.38,1.26,1.35),heat)+.29*wick);
    col+=vCol.r*vec3(.04,.18,.337)*heat*heat;
  } else {
    float x = abs(vUv.x - 0.5) * 2.0;
    float dust = 0.75 + 0.25 * vnoise(vec2(vUv.x * 7.0, vUv.y * 5.0 + uTime * 0.12));
    a = pow(max(0.0, 1.0 - x), 1.6) * (1.0 - vUv.y * 0.85) * 0.11 * dust;
  }
  gl_FragColor = vec4(col * a, a);
}`;

interface Mover { mesh: THREE.Mesh; id: string; y0: number; drop: number; k: number; kind: string }

export class DungeonVisual {
  readonly root = new THREE.Group();
  private mat: THREE.ShaderMaterial;
  private sprites: THREE.ShaderMaterial;
  private lpos: THREE.Vector4[] = [];
  private lcol: THREE.Color[] = [];
  private lvl = new Float32Array(48);
  private doors: Mover[] = [];
  private plate: THREE.Mesh | null = null;
  private plateY = 0;
  private lids: { mesh: THREE.Mesh; id: string; k: number }[] = [];
  private chimeBase = 0;
  private notes:THREE.Vector4[]=[];
  private bells:(THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>|null)[]=[];
  private bellCentre=new THREE.Vector3();
  private frameRooms:THREE.Group[]=[];
  private fixedSeats:THREE.Mesh[]=[];
  private tilt=new Float32Array(26);
  private impulse=new Float32Array(26);
  private balance:THREE.Mesh;
  private dust:GalleryDust;
  private heart=new THREE.Mesh(heartCut(),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,fog:false}));
  private choir=new THREE.Group();
  private lantern = new THREE.PointLight(0xffc98a, 0, 16, 1.6);
  private near = new THREE.PointLight(0xff9a4a, 0, 20, 1.6);
  private fill = new THREE.AmbientLight(0x93a6b8, 0);
  private under = 0;
  private L: UndercroftLayout;

  constructor(parent: THREE.Object3D) {
    const L = (this.L = G.dungeon.layout as UndercroftLayout);
    for (let i = 0; i < MAXL; i++) {
      const l = L.lights[i];
      this.lpos.push(l ? new THREE.Vector4(l.x, l.y, l.z, l.range * 1.9) : new THREE.Vector4(0, -999, 0, 1));
      this.lcol.push(new THREE.Color(0, 0, 0));
    }
    const well=L.lights.find(l=>l.room==='chamber'&&l.kind==='signal')!;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: stoneLight,
      uniforms: {
        ...apertureLight,
        uChime: { value:this.notes },
        uTime: U.uTime, uLPos: { value: this.lpos }, uLCol: { value: this.lcol }, uGlass: { value: 0.4 },
        uLantern: { value: new THREE.Vector3() }, uLanternCol: { value: new THREE.Color(0, 0, 0) },
        uNoiseTex: U.uNoiseTex, uBell: { value: new THREE.Vector4(0,0,0,0) },
        uDais: { value: new THREE.Vector4(well.x,L.arena.y,well.z,well.y-L.arena.y) },
        uPillars: { value: L.arena.pillars.map(a=>new THREE.Vector3(a.x,L.arena.y,a.z)) },
        uQuiet: { value: 0 },
        uSeal: {value:new THREE.Vector4()}, uFacing:{value:new THREE.Vector3()},
        uSource: { value: new THREE.Vector4(0,0,0,0) }, uNote: { value: new THREE.Color() },
      },
    });
    const b=new Builder(), choir=new Builder();
    this.choir.name='Choir • metal and enamel';
    for (const s of L.shapes) {
      if (s.role === 'ramp' || s.role === 'door') continue;
      if(s.id==='keeper_blanket'||s.id==='keeper_bowl')continue;
      if(s.kind==='cyl'&&s.mat==='signal_glass'){
        resonator(s.room==='chamber'?choir:b,s);
        continue;
      }
      if(s.id==='heart_pedestal'&&s.kind==='cyl'){
        foot(choir,s.cx,s.cy-s.hh,s.cz,1,true);
        this.heart.position.set(s.cx,s.cy+s.hh+.34,s.cz);
        this.heart.name='Heart in the cradle';
        this.choir.add(this.heart);
        continue;
      }
      const m = MAT_ID[s.mat] ?? 0;
      if (s.kind === 'box') { const x = s as BoxShape; b.box(x.cx, x.cy, x.cz, x.hx, x.hy, x.hz, x.yaw, x.pitch, m); }
      else { const c = s as CylShape; b.cyl(c.cx, c.cy, c.cz, c.r, c.hh, m, c.mat === 'signal_glass' ? 8 : 14, c.mat === 'signal_glass' ? c.r * 0.72 : c.r); }
    }
    apertures.forEach((port,i)=>{
      if(port!==supplyWell)oculus(port.base[1]===L.arena.y?choir:b,i);
    });
    this.dust=new GalleryDust(L);
    this.root.add(this.dust.mesh);
    const hand=new Builder();
    hangingHand(hand);
    balanceHouses(b,L);
    this.balance=new THREE.Mesh(hand.build(),this.mat);
    this.balance.name='The fourth casting';
    this.root.add(this.balance);
    const wall=L.shapes.find(s=>s.mat==='mural');
    if(wall?.kind==='box')greatMural(choir,wall);
    // stairs
    for (const r of L.ramps) {
      const dx = r.x1 - r.x0, dz = r.z1 - r.z0, len = Math.hypot(dx, dz), n = Math.max(2, r.steps), yaw = Math.atan2(dx, dz);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, top = r.y0 + (r.y1 - r.y0) * t + Math.abs(r.y1 - r.y0) / n * 0.25;
        b.box(r.x0 + dx * t, top - 0.6, r.z0 + dz * t, r.w / 2, 0.6, len / n / 2 + 0.01, yaw, 0, MAT_ID.stair, 3);
      }
    }
    // dressing: brazier stands, signal shards, column bases and capitals under the glass, rope
    L.lights.forEach((l) => {
      if(l.kind==='brazier'&&l.room==='supply'){
        const bed=L.shapes.find(s=>s.id==='keeper_blanket');
        const bowl=L.shapes.find(s=>s.id==='keeper_bowl');
        if(bed?.kind==='box'&&bowl?.kind==='cyl'){
          const rest=new THREE.Mesh(keepersRest(bed,bowl,l),this.mat);
          rest.name='Blue dust under the pillow';
          this.choir.add(rest);
        }
      } else if (l.kind === 'brazier') {
        const fy = this.floorUnder(l.x, l.y, l.z);
        b.cyl(l.x, (fy + l.y - 0.5) / 2, l.z, 0.14, (l.y - 0.5 - fy) / 2, MAT_ID.bronze, 6);
        b.cyl(l.x, fy + 0.12, l.z, 0.55, 0.12, MAT_ID.bronze, 8, 0.3);
        b.cyl(l.x, l.y - 0.32, l.z, 0.3, 0.2, MAT_ID.bronze, 10, 0.72);
      } else if (l.kind === 'signal' || l.kind === 'glow') {
        const fy = this.floorUnder(l.x, l.y, l.z);
        const cut=l.room==='chamber', g=cut?choir:b;
        // The Glass voice on the balcony occupies this socket itself.
        if(l.room==='loft')return;
        const height=l.y-fy+.6;
        if(cut)foot(g,l.x,fy,l.z,.85);
        else g.cyl(l.x,fy+.2,l.z,.7,.2,MAT_ID.carved,8,.55);
        g.lathe(l.x,fy,l.z,[
          [cut?.753:.389,.312,MAT_ID.signal_glass],[height*.54,.183,MAT_ID.signal_glass,1,.06],
          [height-.21,.076,MAT_ID.signal_glass],[height,0,MAT_ID.signal_glass]],12,4);
      }
    });
    this.choir.add(new THREE.Mesh(choir.build(),this.mat));
    this.root.add(this.choir);
    for(const p of [L.points.exit_rope,L.points.exit_shortcut]){
      const room=L.rooms.find(r=>r.id===p.room)!;
      const line=new THREE.Mesh(keeperHoist(p,room.ceilY),this.mat);
      line.name=p.id;
      (p.room==='supply'?this.choir:this.root).add(line);
    }
    const mesh = new THREE.Mesh(b.build(), this.mat);
    mesh.name='Undercroft • halls';
    mesh.frustumCulled = false;
    this.root.add(mesh);

    // doors: slabs that sink into the floor; the gate is bars; the secret wall slides the same way
    for (const d of L.doors) {
      const db = new Builder(), m = MAT_ID[d.mat] ?? 3;
      if (d.kind === 'gate') {
        const nb = Math.round(d.w / 0.55);
        for (let i = 0; i <= nb; i++) db.cyl(-d.w / 2 + (i / nb) * d.w, d.h / 2, 0, 0.07, d.h / 2, MAT_ID.bronze, 5);
        for (const y of [0.25, d.h * 0.5, d.h - 0.25]) db.box(0, y, 0, d.w / 2, 0.08, 0.1, 0, 0, MAT_ID.bronze, 9);
      } else {
        db.box(0, d.h / 2, 0, d.w / 2, d.h / 2, d.thick / 2 - 0.05, 0, 0, m, 1.6);
        if (d.kind === 'door') { db.box(0, d.h * 0.5, 0, 0.12, d.h / 2 - 0.2, d.thick / 2, 0, 0, MAT_ID.stone_block, 9); db.cyl(0, d.h * 0.62, d.thick / 2 - 0.02, 0.7, 0.06, MAT_ID.signal_glass, 12); }
      }
      const dm = new THREE.Mesh(db.build(), this.mat);
      dm.position.set(d.x, d.y, d.z);
      dm.rotation.y = d.yaw;
      dm.frustumCulled = false;
      this.root.add(dm);
      this.doors.push({ mesh: dm, id: d.id, y0: d.y, drop: d.h + 0.2, k: 0, kind: d.kind });
    }
    // the collapsing plate
    const tr = L.traps.find((t) => t.kind === 'collapse');
    if (tr) {
      const pb = new Builder();
      pb.box(0, -0.2, 0, tr.hx ?? tr.r, 0.2, tr.hz ?? tr.r, 0, 0, MAT_ID.carved, 1.2);
      this.plate = new THREE.Mesh(pb.build(), this.mat);
      this.plate.position.set(tr.x, tr.y, tr.z);
      this.plateY = tr.y;
      this.root.add(this.plate);
    }
    // chests: a banded box and a lid that lifts
    for (const c of L.chests) {
      const cb = new Builder();
      cb.box(0, 0.35, 0, 0.7, 0.35, 0.42, 0, 0, MAT_ID.wood, 9);
      for (const x of [-0.5, 0, 0.5]) cb.box(x, 0.36, 0, 0.06, 0.37, 0.44, 0, 0, MAT_ID.bronze, 9);
      const base = new THREE.Mesh(cb.build(), this.mat);
      base.position.set(c.x, c.y, c.z); base.rotation.y = c.yaw;
      const lb = new Builder();
      lb.box(0, 0.12, 0.42, 0.72, 0.12, 0.44, 0, 0, MAT_ID.wood, 9);
      for (const x of [-0.5, 0, 0.5]) lb.box(x, 0.13, 0.42, 0.06, 0.14, 0.46, 0, 0, MAT_ID.bronze, 9);
      lb.cyl(0, 0.1, 0.86, 0.09, 0.05, MAT_ID.signal_glass, 6);
      const lid = new THREE.Mesh(lb.build(), this.mat);
      lid.position.set(0, 0.7, -0.42);
      base.add(lid);
      this.root.add(base);
      this.lids.push({ mesh: lid, id: c.id, k: 0 });
    }
    // Only the swinging row can cross the player or the camera. The
    // floor seats, stone, chains above the pulleys and doors stay opaque.
    const hanging=(cut:number)=>new THREE.ShaderMaterial({
      vertexShader:VERT, fragmentShader:stoneLight, uniforms:{...this.mat.uniforms,uCut:{value:cut}},
      defines:{ HANGING_CHIMES:1 },
    });
    const beam=hanging(-1);
    for(const chord of [1,2,3]){
      const rack=new Builder(),room=new THREE.Group();
      const fixed=new Builder();
      bellRail(rack,L,chord,fixed);
      const sockets=new THREE.Mesh(fixed.build(),this.mat);
      sockets.name='Chime sockets and pulleys '+chord;
      this.root.add(sockets);
      this.fixedSeats.push(sockets);
      room.name='Sounding board '+chord;
      room.add(new THREE.Mesh(rack.build(),beam));
      this.frameRooms.push(room);
      this.root.add(room);
    }
    L.chimes.forEach((c,i)=>{
      const lit=new THREE.Color(VOICE_COLOR[c.voice]??0x000000);
      this.notes.push(new THREE.Vector4(lit.r,lit.g,lit.b,0));
      if(c.voice==='fifth'){ this.bells.push(null);return; }
      const cast=new Builder();
      singingBell(cast,c,BELL_TAG+i);
      const bell=new THREE.Mesh(cast.build(),hanging(0));
      bell.name=c.id;
      bell.position.set(c.x,c.y+PIVOT_Y,c.z);
      this.frameRooms[c.chord-1].add(bell);
      this.bells.push(bell);
    });

    // glows, flames, the shaft of daylight
    const sp: { c: number[]; info: number[]; col: number[] }[] = [];
    const col = new THREE.Color();
    const add = (x: number, y: number, z: number, size: number, kind: number, lvl: number, hex: number, mul = 1) => {
      col.setHex(hex).multiplyScalar(mul);
      sp.push({ c: [x, y, z], info: [size, kind, lvl, sp.length * 0.37 % 1], col: [col.r, col.g, col.b] });
    };
    L.lights.forEach((l, i) => {
      if (l.kind === 'brazier') { add(l.x, l.y - 0.2, l.z, 1.5, 1, i, 0xff8a30, 2.6); add(l.x, l.y + 0.3, l.z, 5, 0, i, l.color, 0.35); }
      else if (l.kind === 'crack') { add(l.x, l.y + 1.2, l.z, 9, 2, i, l.color, 0.8); add(l.x, l.y + 1, l.z, 3, 0, i, l.color, 0.25); }
      else add(l.x, l.y, l.z, 4.5, 0, i, l.color, 0.55);
    });
    this.chimeBase = MAXL;
    L.chimes.forEach((c,i)=>{
      if(c.voice!=='fifth')add(c.x,c.y+STRIKE_Y,c.z,2.65,0,this.chimeBase+i,VOICE_COLOR[c.voice],.91);
    });
    const sg = new THREE.BufferGeometry();
    const P: number[] = [], UV: number[] = [], C: number[] = [], I: number[] = [], K: number[] = [], IX: number[] = [];
    sp.forEach((s, n) => {
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { P.push(0, 0, 0); UV.push(u, v); C.push(...s.c); I.push(...s.info); K.push(...s.col); }
      IX.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3);
    });
    sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    sg.setAttribute('aCenter', new THREE.Float32BufferAttribute(C, 3));
    sg.setAttribute('aInfo', new THREE.Float32BufferAttribute(I, 4));
    sg.setAttribute('aColor', new THREE.Float32BufferAttribute(K, 3));
    sg.setIndex(IX);
    this.sprites = new THREE.ShaderMaterial({
      vertexShader: SPRITE_VERT, fragmentShader: SPRITE_FRAG, uniforms: { uTime: U.uTime, uLvl: { value: this.lvl }, uFlameMotion: {value:1} },
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
    });
    const sm = new THREE.Mesh(sg, this.sprites);
    sm.frustumCulled = false;
    sm.renderOrder = 5;
    this.root.add(sm);

    this.root.visible = false;
    parent.add(this.root, this.lantern, this.near, this.fill);
  }

  private floorUnder(x: number, y: number, z: number): number {
    let best = -Infinity;
    for (const s of this.L.shapes) {
      if (s.kind !== 'box' || s.role !== 'floor') continue;
      const top = s.cy + s.hy;
      if (top <= y && top > best && Math.abs(x - s.cx) <= s.hx && Math.abs(z - s.cz) <= s.hz) best = top;
    }
    return best > -Infinity ? best : y - 3;
  }

  update(dt: number) {
    const D = G.dungeon;
    if (!D) return;
    // The sunken floor reaches −25 m in open air. Only the actual
    // crossing puts the courier under stone. Keep the exposure fade
    // after climbing out without submitting every hall behind the sand.
    const p=G.motor.pos;
    const want=D.inside?1:0;
    const entering=!!want && !this.root.visible;
    this.under += (want - this.under) * Math.min(1, dt * 3);
    if (this.under < 0.002 && !want) this.under = 0;
    U.uUnderground.value = G.titleActive ? 0 : this.under;
    this.root.visible=!!want;
    this.lantern.intensity = 11 * this.under * want;
    this.fill.intensity = 0.55 * this.under * want;
    this.near.intensity = 0;
    if (!this.root.visible) return;

    const t = G.time.now;
    const flames=G.ui?.settings?.reduceMotion?0:1;
    this.sprites.uniforms.uFlameMotion.value=flames;
    const flicker=flames*(G.ui?.settings?.flash??1);
    let nearI = -1, nearD = 1e9;
    for (let i = 0; i < this.L.lights.length && i < MAXL; i++) {
      const l = this.L.lights[i];
      let k = D.lightLevel(i) * l.intensity;
      if (l.kind === 'brazier') k *= 0.86 + flicker*(0.1 * Math.sin(t * 9 + i * 2.1) + 0.06 * Math.sin(t * 23 + i));
      else if (l.kind === 'signal') k *= 0.85 + 0.15 * Math.sin(t * 1.7 + i);
      else if (l.kind === 'crack') k *= 0.5;
      this.lcol[i].setHex(l.color).multiplyScalar(k * 1.15);
      this.lvl[i] = k / l.intensity;
      const d = (l.x - p.x) ** 2 + (l.y - p.y) ** 2 + (l.z - p.z) ** 2;
      if (d < nearD) { nearD = d; nearI = i; }
    }
    if (nearI >= 0) {
      const l = this.L.lights[nearI];
      this.near.position.set(l.x, l.y + 0.3, l.z);
      this.near.color.setHex(l.color);
      this.near.distance = l.range * 1.6;
      this.near.intensity = 26 * l.intensity * this.lvl[nearI] * this.under;
    }
    const st = D.state;
    this.dust.update(dt);
    const weight=D.signals.counterweight;
    this.balance.visible=weight.visible;
    this.balance.position.set(weight.x,weight.y,weight.z);
    this.balance.rotation.y=weight.yaw;
    this.choir.visible=Math.min(p.y,G.camera.position.y)< -49;
    if(this.choir.visible) {
      const job=G.quests?.currentStep?.('main_08_undercroft')?.id;
      this.heart.visible=!!st.cantorDead && (job==='mural'||job==='heart');
      if(this.heart.visible){
        this.heart.rotation.y=t*.47;
        this.heart.material.color.setScalar(.8+.14*Math.sin(t*2.82));
      }
    }
    const note=D.signals.note;
    const listener=G.camera.position;
    for(let j=0;j<3;j++){
      const seat=this.L.chimes[j*4];
      this.frameRooms[j].position.y=D.signals.rackHeight(j,!!st.cleared[seat.room]||st.chords[j]);
      this.fixedSeats[j].visible=this.frameRooms[j].visible=Math.min(Math.abs(listener.y-seat.y),Math.abs(p.y-seat.y))<23 &&
        Math.min(Math.abs(listener.z-seat.z),Math.abs(p.z-seat.z))<28;
    }
    for(let i=0;i<this.L.chimes.length;i++){
      const c=this.L.chimes[i], h=this.bells[i];
      if(!h||!this.frameRooms[c.chord-1].visible)continue;
      const done=st.chords[c.chord-1]||c.order<D.chordProgress[c.chord-1];
      const age=note?.id===c.id?note.age:10;
      const strike=age<1.5?Math.exp(-age*3.8)*(1-age/1.5):0;
      const k=this.chimeBase+i,cur=this.notes[i].w;
      const height=this.frameRooms[c.chord-1].position.y;
      const tgt=(height>.3?0:done?.72:.035)+strike*2.04*(G.ui?.settings?.flash??1);
      this.notes[i].w=cur+(tgt-cur)*Math.min(1,dt*(tgt>cur?22:6));
      // Yield to a passing shoulder. The chimes hang at the exact
      // interaction coordinates and remain free to swing on their pins.
      const dx=c.x-p.x,dz=c.z-p.z;
      const hit=Math.abs(p.y-c.y-height)<1.85?Math.max(0,.98-Math.hypot(dx,dz)):0;
      const kx=2*i, kz=kx+1;
      const n=Math.max(1,Math.ceil(dt*120)), step=dt/n;
      const sway=hit/Math.max(.015,Math.hypot(dx,dz))*.65;
      for(let j=0;j<n;j++){
        this.impulse[kx]+=step*((dx*sway-this.tilt[kx])*190-this.impulse[kx]*7.5);
        this.impulse[kz]+=step*((dz*sway-this.tilt[kz])*190-this.impulse[kz]*7.5);
        this.tilt[kx]+=step*this.impulse[kx];
        this.tilt[kz]+=step*this.impulse[kz];
      }
      h.rotation.set(-this.tilt[kz]+strike*.175*Math.sin(age*13),0,this.tilt[kx]);
      const centre=this.bellCentre.set(0,1.46-PIVOT_Y,0).applyQuaternion(h.quaternion).add(h.position);
      centre.y+=height;
      const cut=bellOcclusion(listener,p,centre);
      h.visible=cut<1;
      h.material.uniforms.uCut.value=cut;
      this.lvl[k]=this.notes[i].w*(1-cut);
    }
    const chords = (st.chords[0] ? 1 : 0) + (st.chords[1] ? 1 : 0) + (st.chords[2] ? 1 : 0);
    this.mat.uniforms.uGlass.value = 0.35 + chords * 0.22;
    (this.mat.uniforms.uLantern.value as THREE.Vector3).set(p.x, p.y + 1.5, p.z);
    (this.mat.uniforms.uLanternCol.value as THREE.Color).setRGB(1.25, 1.0, 0.72).multiplyScalar(0.26 + 0.012 * Math.sin(t * 11));
    const bell=D.cantor;
    if(bell){
      const fade=bell.alive?1:Math.max(0,1-bell.pose.dead*.62);
      this.mat.uniforms.uBell.value.set(bell.pos.x,bell.pos.y,bell.pos.z,fade);
    } else this.mat.uniforms.uBell.value.w=0;
    this.mat.uniforms.uQuiet.value+=(Number(!!bell?.silent)-this.mat.uniforms.uQuiet.value)*Math.min(1,dt*8);
    const score=bell?.score;
    if(score?.conducting&&bell.alive) {
      const {x,z}=score.origin;
      this.mat.uniforms.uSource.value.set(x,z,1,G.ui?.settings?.flash??1);
      this.mat.uniforms.uNote.value.setHex(VOICE_COLOR[score.voice]);
    } else this.mat.uniforms.uSource.value.z=0;
    const seal:THREE.Vector4=this.mat.uniforms.uSeal.value;
    const quiet=!!G.ui?.settings?.reduceMotion;
    const fade=handSeal(seal,bell,quiet);
    if(seal.w>0 && score){
      const shine=quiet?0:(G.ui?.settings?.flash??1)*Math.min(1,(1-fade)*3.6);
      this.mat.uniforms.uFacing.value.set(-Math.sin(bell.yaw),-Math.cos(bell.yaw),shine);
      this.mat.uniforms.uNote.value.setHex(VOICE_COLOR[score.voice]);
    }
    const cp = G.camera.position;
    const cdx = cp.x - p.x, cdz = cp.z - p.z, cl = Math.hypot(cdx, cdz) || 1;
    this.lantern.position.set(p.x + (cdx / cl) * 1.1, p.y + 1.9, p.z + (cdz / cl) * 1.1);

    for (const d of this.doors) {
      const open = D.doorOpen(d.id) ? 1 : 0;
      // Resume at a reached landing with its doors already open.
      if(entering)d.k=open;
      const moving = Math.abs(open - d.k) > 0.001;
      d.k += Math.sign(open - d.k) * Math.min(Math.abs(open - d.k), dt / 2.2);
      const e = d.k * d.k * (3 - 2 * d.k);
      d.mesh.position.y = d.y0 - e * d.drop + (moving ? Math.sin(t * 60) * 0.012 : 0);
      d.mesh.visible = d.k < 0.999;
    }
    if (this.plate) {
      const ps = D.plateState();
      if (ps === 0) { this.plate.position.y = this.plateY; this.plate.rotation.set(0, 0, 0); }
      else if (ps === 1) { this.plate.position.y = this.plateY + Math.sin(t * 70) * 0.03; this.plate.rotation.z = Math.sin(t * 43) * 0.012; }
      else if(entering)this.plate.position.y=this.plateY-9;
      else { this.plate.position.y = Math.max(this.plateY - 9, this.plate.position.y - dt * 14); this.plate.rotation.z += dt * 0.6; }
    }
    for (const l of this.lids) {
      const open = st.chests[l.id] ? 1 : 0;
      l.k = entering ? open : l.k+(open-l.k)*Math.min(1,dt*5);
      l.mesh.rotation.x = -l.k * 1.25;
    }
  }
}
