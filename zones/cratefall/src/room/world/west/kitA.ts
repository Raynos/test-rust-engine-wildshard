import { chestBody, chestHinge, chestLid } from '../strongbox.ts';
import * as THREE from 'three';
import { Rng, TAU, damp, easeOutBack } from '../../core/util.ts';
import type { Game } from '../../../cuts/types.ts';
import { SP } from '../../gfx/fx.ts';
import { Geo } from '../../gfx/geo.ts';
import { GU, worldMat } from '../../gfx/material.ts';
import { T } from '../../gfx/textures.ts';
import { PAL } from '../layout.ts';
import { gear, pixelText } from '../props.ts';
import { ASHLAR, BRASS, CHALK, IRON, OAK, VERDIGRIS, stoneArch } from './millwork.ts';

/** Shared helpers for the west-A activity areas (range, physics yard, movers run, climb yard, the Rock). */

const _v = new THREE.Vector3();
export const PLAYER_CENTER_Y = 0.86;

/** Build a stand-alone mesh (for things that move) with the shared world material. */
export function dynMesh(build: (g: Geo) => void, shadows = true): THREE.Mesh {
  const g = new Geo();
  build(g);
  const m = g.mesh(worldMat(), shadows);
  m.geometry.computeBoundingSphere();
  return m;
}

/** Place the player directly (used by climbing modes; skips collision). */
export function placePlayer(game: Game, x: number, y: number, z: number) {
  const p = game.player;
  p.pos.set(x, y, z);
  p.body.setNextKinematicTranslation({ x, y: y + PLAYER_CENTER_Y, z });
}

// ---------------------------------------------------------------------------------------------
// Signage
// ---------------------------------------------------------------------------------------------
/** Course board on two posts, facing local +Z. Origin at ground centre. */
export function courseBoard(g: Geo, title: string, lines: string[] = [], o: { color?: number; w?: number } = {}) {
  const w = o.w ?? Math.max(3.2, title.length * 0.17 * 4 * 0.62 + 0.8);
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 0.13);
    g.box(0.24,3.4,0.24,{at:[x,1.7,0],color:OAK,layer:T.TIMBER,bevel:0.025,col:'none'});
    g.box(0.47,0.54,0.47,{at:[x,0.27,0],color:ASHLAR,layer:T.ROCK,bevel:0.05,col:'none'});
    g.cylUp(0.055,0.19,0.43,8,{at:[x,3.38,0],color:BRASS,layer:T.METAL,col:'none'});
  }
  g.colBox(w,3.3,0.3,{at:[0,1.65,0]});
  g.box(w,1.9,0.14,{at:[0,2.25,0],color:0x404b45,layer:T.TIMBER,uvScale:0.55,bevel:0.035,col:'none'});
  g.box(w+0.22,0.16,0.47,{at:[0,3.28,0],color:VERDIGRIS,layer:T.METAL,col:'none'});
  g.box(w+0.12,0.12,0.23,{at:[0,1.33,0],color:BRASS,layer:T.METAL,col:'none'});
  for(const side of [-1,1]) for (const y of [1.51,3.02])
    g.cyl(0.055,0.055,0.06,8,{at:[side*(w/2-0.19),y,0.092],rot:[Math.PI/2,0,0],color:BRASS,layer:T.METAL,col:'none'});
  g.push().translate(0,2.72,0.09);
  pixelText(g,title,Math.min(0.105,(w-0.5)/(title.length*4)),{color:o.color ?? CHALK,emit:0.22}); g.pop();
  lines.forEach((line,i)=>{
    g.push().translate(0,2.2-i*0.36,0.09);
    pixelText(g,line,Math.min(0.055,(w-0.4)/(line.length*4)),{color:0xe1d8be,emit:0.24}); g.pop();
  });
}

/** Course portals use a cut-limestone ring around an iron inner rib, facing local +Z. */
export function arch(g: Geo, w: number, h: number, label: string, o: { color?: number; emit?: number; both?: boolean } = {}) {
  const rise=Math.min(1.45,w*0.24), spring=h-rise, ring=Math.min(0.53,w*0.10), r=w/2-0.15;
  for(const side of [-1,1]){
    const x=side*(r+ring*0.5);
    g.colBox(0.36,h,0.36,{at:[side*w/2,h/2,0]});
    g.box(ring+0.16,spring,0.76,{at:[x,spring/2,0],color:ASHLAR,layer:T.BRICK,uvScale:0.40,col:'none'});
    for(const y of [0.24,spring-0.11])g.box(ring+0.35,0.24,0.94,{at:[x,y,0],color:0xa59c85,layer:T.ROCK,col:'none'});
    g.box(0.09,spring-0.3,0.12,{at:[side*(r-0.02),spring/2,0.02],color:IRON,layer:T.METAL,col:'none'});
  }
  stoneArch(g,r,rise,spring,ring,0.73);
  const rib: Array<[number,number,number]>=[];
  for(let i=0;i<=20;i++) {
    const a=Math.PI*i/20; rib.push([(r-0.03)*Math.cos(a),spring+(rise-0.03)*Math.sin(a),0.03]);
  }
  g.tube(rib,0.065,6,{color:IRON,layer:T.METAL,curve:false,col:'none'});
  const signW=Math.min(w+0.3,Math.max(2.05,label.length*0.31+0.48));
  for(const side of [-1,1])g.box(0.09,0.58,0.12,{at:[side*(signW/2-0.16),h+ring*0.6,0],color:IRON,layer:T.METAL,col:'none'});
  g.box(signW,0.61,0.21,{at:[0,h+ring+0.31,0],color:0x424c44,layer:T.TIMBER,bevel:0.035,col:'none'});
  for(const side of (o.both===false?[1]:[-1,1])){
    g.push().translate(0,h+ring+0.31,side*0.12).rotateY(side>0?0:Math.PI);
    pixelText(g,label,0.075,{color:o.color ?? CHALK,emit:0.25}); g.pop();
  }
}

/** Painted hazard edge strip on the ground along local X. */
export function hazardStrip(g: Geo, len: number, w = 0.4, y = 0.03) {
  g.box(len, 0.05, w, { at: [0, y, 0], color: PAL.orange, layer: T.STRIPE, uv: 'world', uvScale: 0.7 });
}

/** Sandbag wall along local X. */
export function sandbags(g: Geo, len: number, rows = 2, col = true) {
  const n = Math.max(1, Math.round(len / 0.72));
  for (let r = 0; r < rows; r++) for (let i = 0; i < n - (r % 2); i++) {
    const x = -len / 2 + (i + 0.5 + (r % 2) * 0.5) * (len / n);
    g.ico(0.4, 1, { at: [x, 0.17 + r * 0.3, ((i * 7 + r * 3) % 5) * 0.012], scale: [1, 0.46, 0.62], rot: [0, ((i * 13 + r) % 7) * 0.05 - 0.15, 0], lump: 0.1, seed: 3 + ((i + r) % 3), layer: T.CANVAS, color: (i + r) % 3 === 0 ? 0xc9b98f : 0xd9c8a2, uvScale: 1.5, grad: 0.72 });
  }
  if (col) g.colBox(len, rows * 0.3 + 0.1, 0.55, { at: [0, (rows * 0.3 + 0.1) / 2, 0] });
}

/** Steel catwalk deck (top surface at y = 0 of the current transform) with optional legs down to `drop`. */
export function deck(g: Geo, w: number, d: number, o: { drop?: number; color?: number; layer?: number; rails?: Array<'n' | 's' | 'e' | 'w'>; legs?: boolean; trim?: number } = {}) {
  const th = 0.3;
  g.box(w, th, d, { at: [0, -th / 2, 0], color: o.color ?? PAL.slate, layer: o.layer ?? T.PLATE, col: true, uvScale: 0.4, bevel: 0.04 });
  g.box(w + 0.12, 0.12, d + 0.12, { at: [0, -th - 0.02, 0], color: PAL.slateDark, layer: T.METAL });
  const tc = o.trim ?? PAL.orange;
  g.box(w, 0.04, 0.22, { at: [0, 0.012, d / 2 - 0.11], color: tc, layer: T.STRIPE, uv: 'world', uvScale: 0.8 });
  g.box(w, 0.04, 0.22, { at: [0, 0.012, -d / 2 + 0.11], color: tc, layer: T.STRIPE, uv: 'world', uvScale: 0.8 });
  if (o.legs !== false && o.drop && o.drop > 0.5) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      g.box(0.22, o.drop, 0.22, { at: [sx * (w / 2 - 0.25), -th - o.drop / 2, sz * (d / 2 - 0.25)], color: PAL.slateDark, layer: T.METAL, grad: 0.7 });
      g.box(0.5, 0.2, 0.5, { at: [sx * (w / 2 - 0.25), -th - o.drop + 0.1, sz * (d / 2 - 0.25)], color: PAL.concrete, layer: T.CONCRETE });
    }
    // cross braces
    for (const sz of [-1, 1]) g.box(Math.hypot(w - 0.5, Math.min(o.drop, 3)), 0.08, 0.08, { at: [0, -th - Math.min(o.drop, 3) / 2, sz * (d / 2 - 0.25)], rot: [0, 0, Math.atan2(Math.min(o.drop, 3), w - 0.5)], color: PAL.slateDark, layer: T.METAL });
  }
  for (const r of o.rails ?? []) rail(g, r === 'n' || r === 's' ? w : d, r === 'n' ? [0, 0, -d / 2 + 0.06] : r === 's' ? [0, 0, d / 2 - 0.06] : r === 'e' ? [w / 2 - 0.06, 0, 0] : [-w / 2 + 0.06, 0, 0], r === 'e' || r === 'w' ? Math.PI / 2 : 0);
}
/** Handrail of length len centred at `at`, running along X (or rotated by ry). */
export function rail(g: Geo, len: number, at: [number, number, number], ry = 0, o: { h?: number; col?: boolean; color?: number } = {}) {
  const h = o.h ?? 1.05, c = o.color ?? PAL.slateDark;
  g.push().translate(at[0], at[1], at[2]).rotateY(ry);
  const n = Math.max(1, Math.round(len / 1.8));
  for (let i = 0; i <= n; i++) g.box(0.07, h, 0.07, { at: [-len / 2 + (i / n) * len, h / 2, 0], color: c, layer: T.METAL });
  g.box(len, 0.07, 0.09, { at: [0, h, 0], color: PAL.orange, layer: T.METAL });
  g.box(len, 0.05, 0.05, { at: [0, h * 0.5, 0], color: c, layer: T.METAL });
  if (o.col !== false) g.colBox(len, h + 0.6, 0.12, { at: [0, (h + 0.6) / 2, 0] });
  g.pop();
}
/** Straight stair flight rising along +Z from y=0 to y=h; solid ramp collider underneath. */
export function stairs(g: Geo, w: number, h: number, run: number, o: { color?: number; layer?: number; rails?: boolean } = {}) {
  const n = Math.max(2, Math.round(h / 0.32)), sh = h / n, sd = run / n;
  for (let i = 0; i < n; i++) {
    g.box(w, sh + 0.06, sd + 0.04, { at: [0, (i + 0.5) * sh, (i + 0.5) * sd], color: o.color ?? PAL.slate, layer: o.layer ?? T.PLATE, uvScale: 0.5 });
    g.box(w, 0.03, 0.08, { at: [0, (i + 1) * sh + 0.02, i * sd + 0.05], color: PAL.orange, layer: T.FLAT });
  }
  const len = Math.hypot(h, run), ang = Math.atan2(h, run);
  for (const s of [-1, 1]) g.box(0.1, 0.5, len, { at: [s * (w / 2 + 0.03), h / 2 - 0.22, run / 2], rot: [-ang, 0, 0], color: PAL.slateDark, layer: T.METAL });
  g.colBox(w, 0.3, len, { at: [0, h / 2 - 0.15 * Math.cos(ang), run / 2 + 0.15 * Math.sin(ang)], rot: [-ang, 0, 0] });
  if (o.rails !== false) for (const s of [-1, 1]) {
    g.box(0.06, 0.06, len, { at: [s * (w / 2), h / 2 + 1.0, run / 2], rot: [-ang, 0, 0], color: PAL.orange, layer: T.METAL });
    for (let i = 0; i <= 2; i++) g.box(0.06, 1.0, 0.06, { at: [s * (w / 2), (i / 2) * h + 0.5, (i / 2) * run], color: PAL.slateDark, layer: T.METAL });
    g.colBox(0.1, 1.6, len, { at: [s * (w / 2), h / 2 + 0.6, run / 2], rot: [-ang, 0, 0] });
  }
}

// ---------------------------------------------------------------------------------------------
// Canvas rubber with pressed ribs, two stitched edges and worn directional paint.
// The repeat advances the same distance as the belt collider every second.
// ---------------------------------------------------------------------------------------------
export function beltMat(speed: number, len: number, color: number) {
  const canvas = document.createElement('canvas');
  canvas.width=256; canvas.height=256;
  const c=canvas.getContext('2d')!, r=new Rng(271);
  c.fillStyle='#403f39';c.fillRect(0,0,256,256);
  for(let x=0;x<256;x+=16){
    c.fillStyle='#262922';c.fillRect(x,0,3,256);
    c.fillStyle='#635f53';c.fillRect(x+3,0,2,256);
  }
  const dir=Math.sign(speed);
  c.strokeStyle='#'+color.toString(16).padStart(6,'0');c.lineWidth=13;
  for(const x of [56,184]){
    c.beginPath();c.moveTo(x-dir*16,42);c.lineTo(x+dir*16,128);c.lineTo(x-dir*16,214);c.stroke();
  }
  for(let i=0;i<2000;i++){
    c.fillStyle=i%3?'rgba(40,35,31,.23)':'rgba(184,170,144,.19)';
    c.fillRect(r.range(0,256),r.range(0,256),r.range(1,6),1);
  }
  for(const y of [8,246]){
    c.fillStyle='#292922';c.fillRect(0,y-3,256,7);
    for(let x=0;x<256;x+=16){c.fillStyle='#968b76';c.fillRect(x,y,8,2);}
  }
  const map=new THREE.CanvasTexture(canvas);
  map.wrapS=THREE.RepeatWrapping;map.repeat.x=len/1.6;
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const mat=new THREE.MeshStandardMaterial({map,roughness:.84,metalness:.04});
  mat.onBeforeRender=()=>{map.offset.x=-(GU.uTime.value*speed/1.6)%1;};
  return mat;
}

// ---------------------------------------------------------------------------------------------
// Per-game kit: collectible cogs, chests, tiny tweens. One system for all west-A modules.
// ---------------------------------------------------------------------------------------------
interface CogRec { id: string; mesh: THREE.Mesh; x: number; y: number; z: number; taken: boolean; label: string }
interface ChestRec { id: string; lid: THREE.Mesh; open: number; want: boolean }
interface Tween { t: number; dur: number; fn: (k: number) => void; done?: () => void }

export class Kit {
  private cogs: CogRec[] = [];
  private chests: ChestRec[] = [];
  private tweens: Tween[] = [];
  private t = 0;
  private cogGeo: THREE.BufferGeometry | null = null;
  public game: Game;
  constructor(game: Game) { this.game = game; game.addSystem(this); }

  tween(dur: number, fn: (k: number) => void, done?: () => void) { this.tweens.push({ t: 0, dur, fn, done }); }
  after(sec: number, fn: () => void) { this.tweens.push({ t: 0, dur: sec, fn: () => {}, done: fn }); }

  /** Floating brass cog collectible. */
  cog(id: string, x: number, y: number, z: number, label = 'Hidden cog') {
    const g = this.game;
    if (g.state.found(id)) return;
    if (!this.cogGeo) { const gg = new Geo(); gear(gg, 0.36, 8, 0.12, 0xffc04a, { emit: 0.9, spokes: false }); gg.torus(0.52, 0.03, 4, 20, { color: PAL.cyan, emit: 2 }); this.cogGeo = gg.build(); }
    const mesh = new THREE.Mesh(this.cogGeo, worldMat());
    mesh.position.set(x, y, z); mesh.castShadow = true;
    g.scene.add(mesh);
    this.cogs.push({ id, mesh, x, y, z, taken: false, label });
  }

  /**
   * Loot cache. Geometry is two small meshes (base + hinged lid). Opens once per save.
   * `loot` runs when it is first opened.
   */
  chest(id: string, x: number, y: number, z: number, yaw: number, loot: { scrip?: number; items?: Array<[string, number]>; xp?: number }, o: { label?: string; secret?: string } = {}) {
    const g = this.game;
    const base = dynMesh(b => chestBody(b, !!o.secret));
    const lid = dynMesh(b => chestLid(b, !!o.secret));
    base.position.set(x, y, z); base.rotation.y = yaw;
    lid.position.set(0, chestHinge.y, chestHinge.z); base.add(lid);
    g.scene.add(base);
    g.physics.addBox(x, y + 0.4, z, 0.66, 0.4, 0.44, yaw);
    const rec: ChestRec = { id, lid, open: g.state.found(id) ? 1 : 0, want: g.state.found(id) };
    lid.rotation.x = -rec.open * 1.9;
    this.chests.push(rec);
    g.interact.add({
      id: 'cache#' + id, pos: new THREE.Vector3(x + Math.sin(yaw) * 0.7, y + 0.4, z + Math.cos(yaw) * 0.7), radius: 2.2, icon: 'bag', label: o.label ?? 'Open cache',
      enabled: () => !g.state.found(id),
      onUse: () => {
        g.state.markFound(id); rec.want = true;
        g.sfx('chest_open'); g.haptic(20);
        g.player.action = 'interact'; g.player.actionT = 0;
        _v.set(x, y + 0.9, z);
        this.after(0.28, () => {
          const p = new THREE.Vector3(x, y + 0.9, z);
          if (loot.scrip) g.loot.scrip(p, loot.scrip, 1.5);
          for (const [it, n] of loot.items ?? []) g.loot.item(p, it, n, 1.4);
          if (loot.xp) g.state.addXp(loot.xp);
          g.fx.dust(p, 4, 0.35, 0xa8967d);
          g.hud.toast(o.secret ?? 'Cache opened', o.secret ? 'secret' : 'loot', o.secret ? 'Secret found' : '');
          if (o.secret) g.sfx('secret');
          g.state.save();
        });
      },
    });
  }

  update(_dt: number, rdt: number) {
    const g = this.game, p = g.player.pos;
    this.t += rdt;
    for (const c of this.cogs) {
      if (c.taken) continue;
      const dx = c.x - p.x, dz = c.z - p.z;
      if (Math.abs(dx) > 70 || Math.abs(dz) > 70) { c.mesh.visible = false; continue; }
      c.mesh.visible = true;
      c.mesh.rotation.y = this.t * 2.2; c.mesh.rotation.x = 0.25;
      c.mesh.position.y = c.y + Math.sin(this.t * 2.4 + c.x) * 0.12;
      if (dx * dx + dz * dz < 1.5 * 1.5 && Math.abs(c.y - (p.y + 1)) < 1.9) {
        c.taken = true; g.scene.remove(c.mesh);
        if (g.state.markFound(c.id)) {
          _v.set(c.x, c.y, c.z);
          g.loot.item(_v, 'cog', 1, 0.6);
          g.fx.emit(_v, { count: 18, speed: [2, 6], life: [0.3, 0.7], size: [0.05, 0.12], color: 0xffc04a, color2: 0x3fe3ff, glow: 4, drag: 2, sprite: SP.STAR });
          g.fx.ring(_v, 2, 0xffc04a, 0.4, 2);
          g.sfx('collectible'); g.haptic(14);
          if (!g.hooks.tallyFind?.(c.id)) g.hud.toast(c.label, 'secret', 'Cog collected');
          g.state.addXp(20 + 6 * g.state.d.level);
          g.state.save();
        }
      } else if (Math.random() < rdt * 3 && dx * dx + dz * dz < 900) {
        g.fx.emit({ x: c.x, y: c.mesh.position.y, z: c.z }, { count: 1, speed: [0.2, 0.8], life: [0.5, 0.9], size: [0.04, 0.08], color: 0xffd36a, glow: 3, gravity: -1, sprite: SP.STAR, radius: 0.4 });
      }
    }
    for (const c of this.chests) {
      const target = c.want ? 1 : 0;
      if (c.open !== target) { c.open = Math.min(1, c.open + rdt / 0.5); c.lid.rotation.x = -easeOutBack(c.open) * 1.9; }
    }
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += rdt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(k);
      if (k >= 1) { this.tweens.splice(i, 1); tw.done?.(); }
    }
    void damp; void TAU;
  }
}
const kits = new WeakMap<Game, Kit>();
export function kit(game: Game): Kit {
  let k = kits.get(game);
  if (!k) { k = new Kit(game); kits.set(game, k); }
  return k;
}

/** True when the player is within `r` metres (XZ) of a point; cheap gate for per-frame work. */
export function near(game: Game, x: number, z: number, r: number) {
  const p = game.player.pos;
  return Math.abs(p.x - x) < r && Math.abs(p.z - z) < r;
}
