import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Rng } from '../../core/math.ts';
import { M, S, latheGeo, tubeGeo } from './kit.ts';
import type { Area, Batch } from './kit.ts';
import { earthenware } from './lastwaterCeramics.ts';
import { plank, wagonWheel, waterCask } from './wreckWood.ts';
import type { TimberPoint } from './wreckWood.ts';
import { loomPanel } from './shelter.ts';
import { wreckStone } from './wreckShelters.ts';
import { CHASSIS, WRECK_WAGON_LAYOUT } from '../wreckOpening.ts';
export { WRECK_WAGON_LAYOUT } from '../wreckOpening.ts';

const timber = { surf: S.WOOD, color: 0x6f5034, color2: 0xa17e53, ground: null, round: true };
const lashing = { surf: S.WOOD, color: 0x93754c, color2: 0xc3a577, ground: null, round: true };
const metal = { surf: S.METAL, color: 0x494038, color2: 0x8a7762, ground: null };
const painted = [0x6d4a32,0x735538,0x7a5f44,0x4e3528,0x876a47,0x654631];
const up: TimberPoint = [0,1,0];
const side: TimberPoint = [1,0,0];
const fore: TimberPoint = [0,0,1];
export const WRECK_WHEEL_RADIUS = .618;
const RIM = WRECK_WHEEL_RADIUS;

type Load = 'water' | 'salt' | 'empty';
export type Wagon = {
  x: number;
  z: number;
  yaw: number;
  lean: number;
  pitch: number;
  seed: number;
  load: Load;
  lost: 1 | -1;
};

function rope(b: Batch, points: TimberPoint[], radius: number, dark = false) {
  const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'catmullrom', .43);
  const g = tubeGeo(path.getPoints(points.length * 2), t => radius * (1 - t * .16), 5, { caps: true });
  b.add(g, null, dark ? { ...lashing, color: 0x71533b, color2: 0x957151 } : lashing);
  g.dispose();
}

/** Find the lean at which the surviving wheel and the broken axle both meet the dune. */
export function settledWreckFrame(A: Pick<Area, 'h'>, w: Wagon): THREE.Matrix4 {
  const p = new THREE.Vector3();
  const wheel: TimberPoint[] = [];
  for (let i = 0; i < 16; i++) {
    const a = Math.PI - .86 + i * 1.72 / 15;
    wheel.push([-w.lost * .931, .67 + Math.cos(a) * (RIM + .019), .112 + Math.sin(a) * (RIM + .019)]);
  }
  const need = (m: THREE.Matrix4, local: TimberPoint) => {
    p.set(...local).applyMatrix4(m);
    return A.h(p.x,p.z) - p.y;
  };
  const measure = (roll: number) => {
    const frame = M(w.x,0,w.z,w.yaw,w.pitch,roll);
    const rim = Math.max(...wheel.map(contact => need(frame,contact)));
    const stub = need(frame,[w.lost * .82,.552,.112]);
    return { frame, rim, stub, error: rim - stub };
  };
  // A compact bracket is enough for all three beds, including the east slip face.
  let lo = -.68, hi = .68;
  const low = measure(lo), high = measure(hi);
  let best = measure(w.lean);
  for (const candidate of [low, high]) if (Math.abs(candidate.error) < Math.abs(best.error)) best = candidate;
  if (low.error * high.error < 0) for (let i = 0; i < 13; i++) {
    const mid = (hi + lo) * .5, candidate = measure(mid);
    if (Math.abs(candidate.error) < Math.abs(best.error)) best = candidate;
    if (candidate.error * low.error > 0) lo = mid;
    else hi = mid;
  }
  best.frame.elements[13] = Math.max(best.rim, best.stub) - .036;
  return best.frame;
}

function nailRow(b: Batch, side: number, z: number) {
  for (const y of [.825, .971, 1.121]) b.cyl(.823 * side, y, z, .024, .021, .014,
    { ...metal, seg: 5, rz: side * Math.PI * .5, close: true });
}

function sprungRail(b: Batch, w: Wagon, r: Rng) {
  for (const s of [-1,1]) {
    const outward: TimberPoint = [s,0,0];
    plank(b, [s*.68,.638,-1.43], [s*.72,.694,1.37], up, .193,.126, 0x64472d, w.seed + s * 389, s === w.lost ? .11 : .025);
    for (const zz of [-1.12, -.56, .34, 1.13]) {
      const loose = s === w.lost && zz > .4;
      const end: TimberPoint = [s * (loose ? .98 : .783), loose ? 1.036 : 1.334 + (.5 - r()) * .072, zz + (loose ? .21 : .014)];
      plank(b, [s*.767,.71,zz], end, outward, .116,.077, 0x654a33, w.seed + Math.round(2400 * zz) + s * 2244, loose ? .09 : .013);
      nailRow(b,s,zz);
    }
    for (let i = 0; i < 3; i++) {
      const y = .833 + i * .153, dye = painted[Math.floor(r() * painted.length)];
      const late = s === w.lost && i !== 0;
      const bay = -.46 + i * .21 + .16 * r();
      plank(b, [s * .733, y, -1.32], [s * (.738 + .024 * i), y + .011 * i, late ? bay : 1.24],
        outward, .137,.067, dye, w.seed + 31 * i + s * 281, late ? .116 : .024);
      if (late && i === 1) plank(b, [s*.82,y-.184,bay+.21], [s*1.04,y-.286,1.23], outward,
        .132,.068, painted[(i + 3) % painted.length], w.seed + 4998, .136);
    }
  }
  for (let i = 0; i < 2; i++) {
    const yy = .844 + i * .166;
    plank(b, [-.748,yy,-1.268], [.741,yy + .013,-1.297], fore,
      .153,.057, i ? 0x88664a : 0xa3825d, w.seed + 243 + i * 67, .036);
  }
}

function splinteredFloor(b: Batch, w: Wagon, r: Rng) {
  for (let i = 0; i < 8; i++) {
    const x = -.636 + i * .181 + (r() - .5) * .018;
    const z = -.327 + (r() - .5) * .41;
    const color = painted[Math.floor(r() * painted.length)];
    const short = w.load === 'empty' && i % 3 === 1;
    plank(b, [x,.762,-1.32], [x + .013,.771,short ? z : z+.03], up, .169,.077, color, w.seed + i * 278, short ? .176 : .032);
    if (!short) plank(b, [x + .01,.774,z + .044], [x - .012,.779,1.27 + .035 * r()], up,
      .168,.081, painted[(i + 1) % painted.length], w.seed + i * 278 + 12, .028);
  }
  for (const z of [-1.01, -.14, 1.02]) plank(b, [-.723,.663,z], [.742,.668,z - .011], up,
    .188,.124, 0x6d5137, w.seed + Math.round(12979 * (z + 2)), .029);
  b.beam(-.873,.669,.108,.862,.663,.092,.095,{...timber,color:0x513922});
  for (const s of [-1,1]) {
    const broken = s === w.lost;
    const from: TimberPoint = [s*.52,.735,.952], to: TimberPoint = [s*(broken ? .46 : .39), broken ? .17 : .47, broken ? 2.53 : 3.42];
    plank(b, from, to, up, .123,.111, broken ? 0x9d7852 : 0x735133, w.seed + s * 8878, broken ? .221 : .018);
    const wx = s*.66, wz = .097;
    b.cyl(wx-.071,.66,wz,.127,.133,.118, { ...metal, seg: 8, rz: -Math.PI / 2 });
    if (broken) continue;
    b.beam(to[0]-.048,to[1] + .012,to[2]-.082,to[0]+.054,to[1]+.013,to[2]-.063,.036,
      { ...lashing, color: 0x6b4b32 });
  }
}

function saltBag(b: Batch, x: number, y: number, z: number, yaw: number, scale: number, color: number, seed: number) {
  const r = mulberry32(seed);
  const belly = latheGeo([[0,0],[.168,.009],[.28,.124],[.303,.233],[.264,.391],[.162,.478],
    [.083,.496],[.142,.532],[.103,.573],[.054,.569],[.053,.528],[0,.508]], 12);
  const p = belly.getAttribute('position'), uv = belly.getAttribute('uv');
  const patina: number[] = [];
  for (let i=0;i<p.count;i++) {
    const s = uv.getX(i), h = p.getY(i);
    const lay = 1 + .052 * Math.sin(s * Math.PI * 18 + h * 15 + seed) + .094 * Math.cos(s * Math.PI * 6);
    p.setXYZ(i,p.getX(i)*lay,h + .028 * Math.cos(s * Math.PI * 6) * h,p.getZ(i)*lay);
    const shade = .73 + .22 * Math.pow(Math.sin(s * Math.PI*4 + h * 12), 2) + .16 * h;
    patina.push(shade,shade*.991,shade*.97);
    uv.setXY(i,s * 1.31,h * 1.93);
  }
  belly.setAttribute('color',new THREE.Float32BufferAttribute(patina,3));
  belly.computeVertexNormals();
  const angle = ((r() - .48) * .41);
  b.add(belly, M(x, y, z, yaw, angle, .06, [scale*1.07,scale*1.04,scale*.83]),
    { surf: S.CLOTH, color, color2: 0x9c815d, ground: null, ao: .38 });
  belly.dispose();
  const yy = y + .515 * scale, dz = z + Math.sin(angle) * .499 * scale;
  const strap = new THREE.TorusGeometry(.094 * scale,.016 * scale,5,12);
  b.add(strap, M(x,yy,dz,yaw,Math.PI * .5 + angle), lashing);
  strap.dispose();
}

const SALT_LOAD = [
  { x:-.302,y:.769,z:-.83,yaw:1.24,scale:1.02,color:0x9c835d,seed:3109 },
  { x:.279,y:.76,z:-.75,yaw:3.421,scale:.95,color:0xa38a67,seed:223 },
  { x:.02,y:.748,z:-.18,yaw:1.9,scale:.89,color:0x957852,seed:993 },
  { x:.126,y:1.153,z:-.63,yaw:2.4,scale:.88,color:0xa28f6c,seed:3536 },
];

/** The snapped outer sail is held down by the old cargo lines. */
function saltCover(b: Batch) {
  const at = (u: number, v: number): TimberPoint => {
    const x = -.708 + 1.27*u + .072*Math.sin(15*v)*v;
    const z = -1.24 + v*.92 + .051*Math.cos(28*u)*v*v + .13*Math.sin(18*u)*v**4;
    const hump = .30 * Math.exp(-(((u-.60)*3.3)**2 + ((v-.61)*2.3)**2));
    let y = 1.297 + hump - .33 * Math.max(0, (.30 - u)/.30)**1.4 - .13 * v
      + .042 * Math.sin(u*26 + v*8) * Math.sin(Math.PI*v);
    // Support the cover on the rounded shoulders of each packed sack.
    for (const bag of SALT_LOAD) {
      const distance = Math.hypot((x-bag.x)/(.373*bag.scale),(z-bag.z)/(.332*bag.scale));
      if (distance < 1.0) y = Math.max(y, bag.y+.068+bag.scale*(.604-.21*distance**1.5-.125*distance**4));
    }
    return [x,y,z];
  };
  const fly = loomPanel(16,12,at);
  const uv = fly.getAttribute('uv'), rgb: number[] = [];
  for (let i=0;i<uv.count;i++) {
    const u = uv.getX(i), v = uv.getY(i);
    const striped = u > .237 && u < .441 || u > .714 && u < .867;
    const c = new THREE.Color(striped ? 0x73674d : 0x9b895e).multiplyScalar(.87 + .16 * Math.cos(u*14+v*9)**2);
    rgb.push(c.r,c.g,c.b);
  }
  fly.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  b.add(fly,null,{surf:S.CLOTH,ground:null,double:true,sway:.029});
  fly.dispose();
  for (const v of [.22,.68]) {
    const along = Array.from({length:7},(_,i) => at(.05 + .134*i,v));
    for (const p of along) p[1] += .045;
    const a = along[0], e = along.at(-1)!;
    rope(b,[[-.79,1.007,a[2]+.018],...along,[.83,1.104,e[2]-.051]],.019,true);
  }
}

function loadWagon(b: Batch, w: Wagon) {
  if (w.load === 'water') {
    waterCask(b, -.28,.791,-.75,.18,.083, .94,w.seed + 9189);
    waterCask(b, .22,.784,-.47,2.1,-.23,.83,w.seed + 269);
    waterCask(b, -.20,.771,.27,.1,-1.31,.87,w.seed + 557);
    rope(b,[[-.79,.985,-.68],[-.40,1.494,-.64],[.171,1.462,-.63],[.71,1.13,-.641]],.017);
    rope(b,[[-.79,1.026,-1.01],[-.35,1.482,-.941],[.342,1.392,-.93],[.81,.929,-.98]],.017);
    rope(b,[[.702,.838,-.43],[.694,.95,-.39],[.752,.965,-.351],[.94,.829,-.282]],.016,true);
  } else if (w.load === 'salt') {
    for (const {x,y,z,yaw,scale,color,seed} of SALT_LOAD) saltBag(b,x,y,z,yaw,scale,color,w.seed+seed);
    saltCover(b);
  }
}

export function detachedWreckWheelFrame(A: Pick<Area, 'h'>, w: Wagon): THREE.Matrix4 {
  const x = w.x + Math.cos(w.yaw) * 2.2 + .6, z = w.z - Math.sin(w.yaw) * 2.2 + .9;
  const middle = A.h(x, z), p = new THREE.Vector3();
  const d = .39, gradientX = (A.h(x+d,z)-A.h(x-d,z))/(2*d), gradientZ = (A.h(x,z+d)-A.h(x,z-d))/(2*d);
  const normal = new THREE.Vector3(-gradientX,1,-gradientZ).normalize();
  const spin = new THREE.Quaternion().setFromAxisAngle(normal,.39 + w.yaw * .34);
  const lay = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1,0,0),normal).premultiply(spin);
  const transform = new THREE.Matrix4().makeRotationFromQuaternion(lay).setPosition(x,middle,z);
  let average = 0;
  for (let i=0;i<16;i++) {
    const a = i * Math.PI / 8;
    p.set(0,Math.cos(a)*RIM,Math.sin(a)*RIM).applyMatrix4(transform);
    average += (A.h(p.x,p.z) - p.y) / 16;
  }
  transform.elements[13] += average + .009;
  return transform;
}

function detachedWheel(A: Area, w: Wagon) {
  const transform = detachedWreckWheelFrame(A,w);
  const b = A.props, previous = b.xf;
  b.xf = previous ? previous.clone().multiply(transform) : transform;
  wagonWheel(b,0,0,0,RIM,w.seed + 1412,true);
  b.xf = previous;
}

function crashedWagon(A: Area, w: Wagon) {
  const b = A.props, r = mulberry32(w.seed);
  const current = b.xf;
  const frame = settledWreckFrame(A,w);
  b.xf = current ? current.clone().multiply(frame) : frame;
  splinteredFloor(b,w,r);
  sprungRail(b,w,r);
  wagonWheel(b,-w.lost*.931,.67,.112,RIM,w.seed + 18);
  loadWagon(b,w);
  b.xf = current;
  detachedWheel(A,w);
  const { hx,hy,hz } = CHASSIS;
  A.solid(w.x,A.h(w.x,w.z)+hy,w.z,hx,hy,hz,w.yaw);
}

function droppedCargo(A: Area, wx: number, wz: number) {
  const b = A.props;
  for (const [x,z,yaw,s] of [[4.10,5.39,.87,.92],[5.24,5.03,2.1,1.02],[4.93,4.02,-.83,.74]]) {
    const px = wx + x, pz = wz + z;
    waterCask(b,px,A.h(px,pz)-.039*s,pz,yaw,0,s,Math.round(z*556 + x*39));
  }
  for (const [x,z,yaw,s,tone,tilt] of [
    [3.44,5.81,2.1,.86,0xaa6140,.0], [2.44,4.93,1.2,.81,0x985739,1.31],
    [-3.91,-2.32,3.38,.72,0xb16941,.09],
  ]) {
    const px = wx + x, pz = wz + z;
    earthenware(b,px,A.h(px,pz)+.013,pz,{kind:0,scale:s,yaw,base:tone,tilt,footing:A,
      finish: tilt > .1 ? 'bare' : 'painted', detail:false});
  }
  for (const [x,z,yaw,scale] of [[.98,8.31,.72,.96],[-4.34,-2.72,.3,.87],[-4.69,-2.21,1.9,.77],[4.02,6.06,3.11,.86]]) {
    const px = wx+x, pz = wz+z;
    saltBag(b,px,A.h(px,pz)-.037,pz,yaw,scale,0xa58a63,Math.round(16769 + 333*x + 86*z));
  }
  const t = A.h(wx-.4,wz-.18);
  // A skin beside the actual usable water-cart, tucked on a torn board.
  plank(b,[wx-.68,t+.019,wz-.28],[wx+.44,t+.076,wz+.71],up,.246,.043,0x896649,37706,.094);
  const skin = latheGeo([[0,0],[.081,.003],[.134,.085],[.145,.187],[.105,.249],[.054,.300],[.030,.363],[0,.370]], 12);
  b.add(skin,M(wx-.321,t+.174,wz+.113,.3,1.39,.1,[1.02,.80,.68]),
    { surf:S.CLOTH,color:0x865e3d,color2:0xbe9561,ground:null,ao:.27 });
  skin.dispose();
  rope(b,[[wx-.345,t+.209,wz+.251],[wx-.266,t+.292,wz+.313],[wx-.176,t+.263,wz+.425],
    [wx-.245,t+.168,wz+.512],[wx-.418,t+.113,wz+.553]],.012,true);
}

function scatteredHarness(A: Area, wx: number, wz: number) {
  const b = A.props, x = wx - 3, z = wz + 4;
  const yaw = 1.1, c = Math.cos(yaw), s = Math.sin(yaw), y = A.h(x,z);
  const ground = (u: number,v: number) => A.h(x + u*c + v*s,z + v*c - u*s) - y;
  const bone = { surf: S.BONE, color: 0xbca17d, color2: 0xd2ba99, ground: null };
  const r = mulberry32(4213);
  b.frame(x,y,z,yaw,() => {
    for (let i = 0; i < 9; i++) {
      const vz = (i-4)*.291;
      const y0 = ground(0,vz) + .285 + .337 * Math.sin((i+1)*Math.PI/11);
      b.cyl(-.062+ r()*.095, y0, vz, .086, .114, .155,
        { ...bone, seg: 7, rx: Math.PI * .46 + (r()-.5)*.38, rz: (r()-.5)*.31 });
      if (i === 0 || i > 7) continue;
      for (const d of [-1,1]) {
        const breakRib = (i === 2 && d < 0) || (i === 6 && d > 0);
        const reach = (.4 + .236 * Math.sin(Math.PI*i/9)) * d;
        const foot = ground(reach,vz);
        const path = new THREE.CatmullRomCurve3([
          new THREE.Vector3(.014*d,y0,vz), new THREE.Vector3(reach*.53,y0+.022,vz+.056),
          new THREE.Vector3(reach*.91,y0*.69+foot*.31,vz+.112),
          new THREE.Vector3(reach*(breakRib ? .91 : .87), foot + (breakRib ? .214 : -.035),vz+.186),
        ]);
        const rib = tubeGeo(path.getPoints(8),t => (.048-.025*t) * (.88+.16*Math.cos(t*6+i)),6,{flat:.59,caps:true});
        b.add(rib,null,bone);
        rib.dispose();
      }
    }
    const skull = latheGeo([[.097,0],[.136,.061],[.148,.191],[.114,.310],[.061,.462],[.052,.548],[.016,.581]],10);
    b.add(skull,M(.14,ground(.14,1.554)+.113,1.554,.162,Math.PI*.453,.28,[1.11,1.12,.71]),bone);
    skull.dispose();
    const jaw = [[-.014, ground(0,1.56)+.10, 1.55],[.13,ground(.13,1.83)+.14,1.83],[.17,ground(.18,2.11)+.08,2.11]];
    const curve = jaw.map(([x,y,z])=>new THREE.Vector3(x,y,z));
    const mandibular = tubeGeo(curve,.041,5,{flat:.65,caps:true});
    b.add(mandibular,null,bone);
    mandibular.dispose();
  });
  const route: TimberPoint[] = [[x+.59,0,z-1.42],[x+1.92,0,z-1.74],[x+2.11,0,z-2.21],
    [x+3.06,0,z-2.85],[x+3.49,0,z-2.77],[x+3.66,0,z-3.31]];
  for (const point of route) point[1] = A.h(point[0],point[2]) + .037;
  rope(b, route, .027, true);
  const [ex,ey,ez] = route.at(-1)!;
  const buckle = new THREE.TorusGeometry(.080,.020,6,12);
  b.add(buckle,M(ex,ey+.027,ez,.31,Math.PI*.48),{...metal,color:0x77644a});
  buckle.dispose();
}

function provisionCrate(A: Area, x: number, z: number, yaw: number, size: number, seed: number) {
  const b = A.props, y = A.h(x,z), r = mulberry32(seed);
  const d = size * .71, h = size * .606;
  b.frame(x,y - .061,z,yaw,() => {
    // Cross braces make the thin side laths a readable shipping box.
    for (const s of [-1,1]) {
      for (let i = 0; i < 4; i++) {
        const yy = h * (i + .052) / 4;
        const shade = painted[Math.floor(r() * painted.length)];
        plank(b, [-size*.501,yy,s*d*.49],[size*.497,yy + .012*s,s*d*.50],fore,h*.226,.044,shade,seed+i*44+s*989);
        plank(b, [s*size*.499,yy,-d*.507],[s*size*.50,yy + .003,d*.506],side,h*.222,.047,shade,seed+i*103+s*881);
      }
      for (const d0 of [-1,1]) plank(b,[size*.455*s,-.015,d*.51*d0],[size*.458*s,h+.018,d*.522*d0],
        fore,.116*size,.057,0x694930,seed+s*141+d0*313);
      plank(b,[-size*.423,.06,d*.533*s],[size*.395,h*.89,d*.536*s],fore,.077*size,.052,
        0x8f6c45,seed+17*s);
    }
    for(let i=0;i<4;i++) {
      const z = d*(i-1.5)/4;
      plank(b,[-size*.489,h,z],[size*.49,h + .009*r(),z],up,d*.23,.046,
        painted[(i+3)%painted.length],seed+57*i, i===1 ? .096 : .016);
    }
  });
}

/** The existing camp pile stays beside the shelter, with boarded crates and tied provisions. */
export function drawWreckCampGoods(A: Area, x: number, z: number) {
  provisionCrate(A,x-.44,z+.16,.71,.74,7453);
  provisionCrate(A,x+.37,z+.43,-.46,.65,1167);
  const px=x+.08,pz=z-.63;
  waterCask(A.props,px,A.h(px,pz)-.034,pz,1.83,.12,.77,75117);
  saltBag(A.props,x-.82,A.h(x-.82,z-.59)-.05,z-.59,2.9,.83,0x8f7957,3246);
}

/** The light ends of the spill lie along the banks, away from the route up the saddle. */
function splashAlongRoad(A: Area, wx: number, wz: number) {
  const b = A.props, r = mulberry32(0xa6b3ae);
  const dents = [[-3.4,-3.65,.91],[3.92,-7.46,1.14],[-2.79,-10.05,.68]];
  for (let i = 0; i < dents.length; i++) {
    const [dx,dz,reach] = dents[i], x = wx+dx, z = wz+dz;
    const lean = [-1,1,1][i];
    const tipX = x + .379*reach*lean, tipZ = z - .753*reach;
    const origin: TimberPoint = [x,A.h(x,z)+.022,z];
    const tip: TimberPoint = [tipX,A.h(tipX,tipZ)+.027,tipZ];
    plank(b,origin,tip,up,.115-reach*.028,.045,0x746044,73314+i*91,.134);
    for (let j = 0; j < 4; j++) {
      const mx = x + (.5 - r()) * .73, mz = z - .86 * r(), stone = .037 + .078 * r();
      wreckStone(b,mx,A.h(mx,mz)-.015,mz,stone,stone*.38,.69+.31*r(),32122+i*811+j*97);
    }
  }
  const x = wx - 3.31, z = wz - 3.97;
  const line: TimberPoint[] = [];
  for (let i = 0; i < 6; i++) {
    const t = i/5, lx = x + .33*Math.sin(t*5.7)+.228*t, lz = z - .62*t;
    line.push([lx,A.h(lx,lz)+.021,lz]);
  }
  rope(b,line,.014,true);
}

export function drawWreckWagons(A: Area, x: number, z: number) {
  for (const {dx,dz,...w} of WRECK_WAGON_LAYOUT) crashedWagon(A,{...w,x:x+dx,z:z+dz});
  droppedCargo(A,x,z);
  scatteredHarness(A,x,z);
  splashAlongRoad(A,x,z);
}
