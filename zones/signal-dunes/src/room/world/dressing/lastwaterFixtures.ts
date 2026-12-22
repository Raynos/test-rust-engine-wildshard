import * as THREE from 'three';
import { M, S, cylGeo, tubeGeo } from './kit.ts';
import type { Area, Batch } from './kit.ts';

const bronze = { surf: S.METAL, color: 0x71523b, color2: 0xae7c46, ground: null, cutaway: true };
const timber = { surf: S.WOOD, color: 0x5f4127, color2: 0x926b46, ground: null, round: true, cutaway: true };
const rope = { ...timber, color: 0xad875b, color2: 0xcdab75, close: true };
const tau = 2 * Math.PI;

/** The amber shade sits inside a frame with an open crown and six caged faces. */
export function oilLantern(b: Batch, x: number, y: number, z: number, s: number, detail: boolean, power = s) {
  const nodes = 6;
  const cage = { ...bronze, cutaway: true };
  const wick = new THREE.Vector4(x, y + .127 * s, z, 1);
  if (b.xf) wick.applyMatrix4(b.xf);
  wick.w = power;
  (b.oilWicks ??= []).push(wick);
  b.cyl(x, y - .015 * s, z, .105 * s, .064 * s, .058 * s, { ...cage, seg: nodes });
  b.cyl(x, y + .040 * s, z, .089 * s, .086 * s, .174 * s, {
    surf: S.GLASS, ground: null, color: 0xefa34d, glow: 1.68, seg: nodes, cutaway: true,
  });
  b.cyl(x, y + .212 * s, z, .102 * s, .102 * s, .021 * s, { ...cage, seg: nodes });
  b.cyl(x, y + .233 * s, z, .030 * s, .114 * s, .079 * s, { ...cage, seg: nodes });
  b.beam(x, y + .301 * s, z, x, y + .347 * s, z, .024 * s, cage);
  if (!detail) return;
  const hanger = new THREE.TorusGeometry(.038 * s, .006 * s, 5, 9);
  b.add(hanger, M(x, y + .346 * s, z), { ...cage, close: true });
  hanger.dispose();
  for (let i = 0; i < nodes; i++) {
    const angle = i * tau / nodes, next = angle + tau / nodes;
    const left = [Math.cos(angle), Math.sin(angle)], right = [Math.cos(next), Math.sin(next)];
    const at = (u: number, h: number) => [
      x + s * .104 * (left[0] + (right[0] - left[0]) * u),
      y + s * h,
      z + s * .104 * (left[1] + (right[1] - left[1]) * u),
    ] as const;
    b.beam(...at(0, .031), ...at(0, .231), .018 * s, cage);
    for (const sign of [1, -1]) {
      const u = (1 + sign) * .5;
      b.beam(...at(u, .055), ...at(.5, .137), .0081 * s, { ...cage, close: true });
      b.beam(...at(.5, .137), ...at(u, .215), .0081 * s, { ...cage, close: true });
    }
  }
}

function lashing(b: Batch, x: number, y: number, z: number, radius: number, seed: number, turns: number) {
  const n = turns * 7;
  const cord = Array.from({ length: n + 1 }, (_, i) => {
    const a = seed + i / n * tau * turns;
    const r = radius + .0035 * Math.sin(i * .81);
    return new THREE.Vector3(x + Math.sin(a) * r, y + i / n * .113, z + Math.cos(a) * r);
  });
  const twist = tubeGeo(cord, .0105, 5, { caps: false });
  b.add(twist, null, rope);
  twist.dispose();
  const last = cord[n];
  b.beam(last.x, last.y, last.z, last.x + .084, last.y - .102, last.z + .049, .011, rope);
}

export function streetLamp(A: Area, x: number, z: number, h = 3.1, yaw = 0) {
  const b = A.props, y = A.h(x, z);
  b.frame(x, y, z, yaw, () => {
    const trunk = tubeGeo([
      new THREE.Vector3(-.018, -.23, .008), new THREE.Vector3(.009, h * .26, -.019),
      new THREE.Vector3(-.028, h * .57, -.013), new THREE.Vector3(.034, h * .83, .015),
      new THREE.Vector3(.045, h + .123, .039),
    ], (t) => .095 - t * .031, 7, { caps: true });
    b.add(trunk, null, { ...timber, ground: y });
    ferrule(b, y, .092);
    binding(b, .003, .94, -.017, .097, .42, 0x23566a, 0xe69742);
    trunk.dispose();
    b.beam(-.156, h - .021, .03, .776, h + .14, .015, .048, timber);
    b.beam(.019, h - .337, .024, .36, h + .027, .011, .035, timber);
    b.beam(.634, h + .112, .018, .634, h - .172, .018, .012, bronze);
    oilLantern(b, .634, h - .603, .018, 1.27, true);
    lashing(b, .037, h - .116, .029, .082, 1.7, 4);
    lashing(b, -.024, h * .60, -.014, .082, .2, 3);
  });
  A.post(x, y, z, h, .1);
}

const brass = { ...bronze, color: 0x94602c, color2: 0xf7c471, seg: 9 };
/** Beaten metal shoe over a tapered stone socket. Keep the whole
 * assembly in the same foreground cutaway as the crooked timber. */
function ferrule(b:Batch, ground:number, r:number) {
  b.cyl(0,-.13,0,1.39*r,1.88*r,.35,{
    color:0x665342,color2:0xbe8b5e,surf:S.STONE,seg:7,ground,cutaway:true,
  });
  b.cyl(0,.198,0,1.14*r,1.47*r,.176,{...bronze,seg:9});
  b.cyl(0,.211,0,1.48*r,1.48*r,.027,brass);
  b.cyl(0,.356,0,1.29*r,1.29*r,.032,brass);
}

/** An offcut of a tent fly wrapped around the shaft. Anchor both
 * loose ends under the top knot, beyond the wood even in a gust. */
function binding(b:Batch,x:number,y:number,z:number,r:number,h:number,color:number,dye:number) {
  const cloth=cylGeo(r-.004,r,h,10,true).clone();
  const uv=cloth.getAttribute('uv');
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/(tau*r),uv.getY(i)/h);
  b.add(cloth,M(x,y,z),{surf:S.FLY,color,dye,ground:null});
  cloth.dispose();
  for(const t of [-.009,h-.022])b.cyl(x,y+t,z,r+.004,r+.004,.028,brass);
  lashing(b,x,y+h-.073,z,r+.011,1.04,4);
  const tip=y+h-.051;
  for(const side of [-1,1]){
    const mat={surf:S.CLOTH,color:side<0?dye:color,color2:0xd1a871,ground:null,close:true};
    const px=x+r*.96, pz=z+r*.54;
    b.beam(px,tip,pz,px+.05,tip-.076,pz+.048*side,.032,mat);
    b.beam(px+.05,tip-.076,pz+.048*side,px+.077,tip-.31+.052*side,pz+.114*side,.034,
      {...mat,sway:(_x,y)=>Math.max(0,.12-y*.5)});
  }
}

/** A low, wide binding at each corner of the water court, a second
 * beneath the tensioned edge and a brass collar around each line. */
export function shadeMast(A:Area,x:number,z:number,h:number,line:number,dye:number) {
  const b=A.props,y=A.h(x,z);
  b.frame(x,y,z,Math.atan2(z-14,-4.6-x),()=>{
    b.cyl(0,-.5,0,.07,.12,h+.9,{...timber,seg:8,ground:y});
    ferrule(b,y,.12);
    binding(b,0,.58,0,.129,.79,dye,0xedb856);
    binding(b,0,h-1.74,0,.098,.53,0x365770,0xd58441);
    for(const y of [h-line,h-.06]){
      b.cyl(0,y-.038,0,.107,.107,.09,brass);
      lashing(b,0,y+.034,0,.092,.532,3);
    }
    b.cyl(0,h+.327,0,.113,.082,.095,brass);
    b.cyl(0,h+.42,0,.052,.124,.13,{...bronze,seg:9});
    b.cyl(0,h+.55,0,0,.055,.15,brass);
  });
  A.post(x,y,z,h,.14);
  return new THREE.Vector3(x,y+h,z);
}

/** Only the two larger, dropped oil lamps receive a shadow field. */
export function courtLamp(b:Batch,x:number,y:number,z:number) {
  b.beam(x,y+.01,z,x,y-.114,z,.016,bronze);
  oilLantern(b,x,y-.68,z,1.55,true);
}
