import * as THREE from 'three';
import type { Geo } from '../../gfx/geo.ts';
import { WorldMaterial } from '../../gfx/material.ts';
import { Rng } from '../../core/util.ts';
import { cbox } from './shapes.ts';
import { T } from '../../gfx/textures.ts';

const TAU = Math.PI * 2;
const BAY = 0x86492f;
const chestnut = new THREE.Color(BAY), flank = new THREE.Color(0xa26540);
const underside = new THREE.Color(0x674432), seal = new THREE.Color(0x3f302a);
const ink = new THREE.Color();
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const mix = THREE.MathUtils.lerp;

// UV tags distinguish rubbed leather and hair direction from the standard yard materials.
const LEATHER = 30, BODY = 40, LEG = 60, FACE = 70, HAIR = 80, HORN = 90;

class Surface {
  pos: number[] = [];
  color: number[] = [];
  uv: number[] = [];
  normal: number[] = [];
  index: number[] = [];

  point(x: number, y: number, z: number, color: THREE.Color, u = 0, v = 0) {
    this.pos.push(x, y, z);
    this.color.push(color.r, color.g, color.b);
    this.uv.push(u,v);
    return this.pos.length / 3 - 1;
  }
  bridge(a: number[], b: number[]) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      this.index.push(a[i], a[j], b[i], a[j], b[j], b[i]);
    }
  }
  cap(ring: number[], reverse: boolean) {
    for (let i = 1; i < ring.length - 1; i++) {
      this.index.push(ring[0], ring[reverse ? i + 1 : i], ring[reverse ? i : i + 1]);
    }
  }
  addTo(g: Geo, tag: number | null, layer: number = T.FLAT) {
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    b.setIndex(this.index);
    if (this.normal.length) b.setAttribute('normal',new THREE.Float32BufferAttribute(this.normal,3));
    else b.computeVertexNormals();
    const first = g.vertexCount;
    g.add(b, { color: 0xffffff, layer, grad: 1 });
    for (let i = 0; i < this.color.length / 3; i++) {
      const v = first + i;
      g.col[v * 3] = this.color[i * 3];
      g.col[v * 3 + 1] = this.color[i * 3 + 1];
      g.col[v * 3 + 2] = this.color[i * 3 + 2];
      if (tag !== null) {
        g.uv[v * 2] = tag + this.uv[i * 2];
        g.uv[v * 2 + 1] = this.uv[i * 2 + 1];
      }
    }
    b.dispose();
  }
}

// z, half-width, underline, topline. Keep the withers, girth and short back under the fitted tack.
const barrel = [
  [-.87,.043,.055,.215],[-.825,.204,-.082,.345],[-.755,.312,-.177,.412],
  [-.65,.363,-.231,.445],[-.51,.378,-.27,.442],[-.39,.354,-.26,.398],
  [-.29,.331,-.247,.36],[-.15,.325,-.3,.346],[.07,.34,-.355,.353],
  [.23,.335,-.367,.385],[.34,.331,-.368,.435],[.46,.316,-.341,.477],
  [.565,.276,-.308,.43],[.656,.203,-.237,.344],[.728,.09,-.162,.231],[.75,.028,-.066,.13],
];
interface WeightBand { first: number; count: number; weight: number }
interface LimbSkin { front: boolean; side: number; rows: WeightBand[] }
export interface HorseBones {
  body: THREE.Bone; neck: THREE.Bone; mane: THREE.Bone; head: THREE.Bone;
  ears: THREE.Bone[]; ribs: THREE.Bone;
  tail1: THREE.Bone; tail2: THREE.Bone;
}
interface LegJoint { upper: THREE.Bone; lower: THREE.Bone; hoof: THREE.Bone; joint: THREE.Vector3; front: boolean; side: number }

function coat(x: number, y: number, z: number) {
  const warm = Math.exp(-((z + .15) ** 2 / .23 + (y + .05) ** 2 / .17));
  return ink.copy(chestnut).lerp(flank, warm * .73)
    .lerp(underside, clamp((-y - .14) * 2.7 + (1 - clamp(Math.abs(x) * 3.6)) * .14));
}

/** The upper limbs grow out of four openings in the barrel. The ring around each opening
 * is shared by both surfaces, with common normals and progressively more influence from the IK. */
export function addHorseBody(g: Geo) {
  const surface = new Surface(), sides = 32, base = g.vertexCount;
  const ribs: WeightBand[] = [];
  const rings = barrel.map(([z, w, bottom, top], k) => Array.from({ length: sides }, (_, i) => {
    const a = i * TAU / sides, x = w * Math.cos(a);
    const y = (top + bottom) * .5 + (top - bottom) * .5 * Math.sin(a);
    // Only the two free rings between the hind sockets and the girth
    // expand on the in-breath. Fade out under the edge of the pad.
    if ((k === 7 || k === 8) && y < 0) {
      ribs.push({first:base+surface.pos.length/3,count:1,weight:clamp(-y*5)*(k===7 ? 1 : .32)});
    }
    return surface.point(x,y,z,coat(x,y,z));
  }));
  const sockets: { front: boolean; side: number; lo: number; hi: number; a0: number; a1: number }[] = [];
  for (const front of [false, true]) for (const side of [-1, 1]) {
    sockets.push({ front, side, lo: front ? 9 : 1, hi: front ? 14 : 6,
      a0: side > 0 ? 25 : 14, a1: side > 0 ? 34 : 23 });
  }
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < sides; i++) {
    if (k >= 10 && i >= 2 && i < 14) continue; // opening from withers to brisket
    if (sockets.some(s => k >= s.lo && k < s.hi && (i < s.a0 ? i + sides : i) < s.a1)) continue;
    const j = (i + 1) % sides;
    surface.index.push(rings[k][i],rings[k][j],rings[k+1][i],rings[k][j],rings[k+1][j],rings[k+1][i]);
  }
  surface.cap(rings[0], true);
  surface.cap(rings[rings.length - 1], false);

  const skin: LimbSkin[] = [];
  for (const {front,side,lo,hi,a0,a1} of sockets) {
    const border: [number, number][] = [];
    for (let a = a0; a < a1; a++) border.push([lo,a]);
    for (let k = lo; k < hi; k++) border.push([k,a1]);
    for (let a = a1; a > a0; a--) border.push([hi,a]);
    for (let k = hi; k > lo; k--) border.push([k,a0]);
    const edge = border.map(([k,a]) => rings[k][a % sides]);
    const jx = side * (front ? .2 : .215), jz = front ? .47 : -.5, jy = front ? -.2 : -.16;
    // Below the scapula the forearm tapers to the carpus. The stifle projects forward
    // and the gaskin runs back to the hock. Last row meets the lower bone at its pivot.
    // relative height, width, depth, fore/aft centre, socket contribution, IK weight
    const profile = front ? [
      [.042,.122,.177,-.018,.55,.15],[-.065,.110,.145,-.041,.2,.42],
      [-.14,.093,.113,-.04,0,.71],[-.215,.083,.102,-.018,0,.89],
      [-.34,.059,.074,.003,0,1],[-.415,.048,.056,.011,0,1],
      [-.471,.054,.055,.011,0,1],[-.496,.051,.057,0,0,1],[-.522,.044,.045,-.004,0,1],
    ] : [
      [.046,.146,.206,.028,.6,.11],[-.045,.147,.187,.055,.24,.36],
      [-.131,.128,.155,.083,0,.60],[-.205,.102,.133,.077,0,.84],
      [-.283,.088,.114,.046,0,1],[-.37,.068,.087,.016,0,1],
      [-.435,.054,.076,-.009,0,1],[-.491,.052,.074,-.018,0,1],
      [-.52,.051,.069,-.019,0,1],[-.542,.044,.05,-.008,0,1],
    ];
    const rows: WeightBand[] = [];
    let previous = edge;
    for (const [dy, width, depth, dz, fromEdge, weight] of profile) {
      const first = surface.pos.length / 3;
      const ring = border.map(([k,a], i) => {
        const angle = Math.atan2(2*(barrel[k][0]-barrel[lo][0])/(barrel[hi][0]-barrel[lo][0])-1, 2*(a-a0)/(a1-a0)-1);
        const source = edge[i] * 3;
        const x = mix(jx + width * Math.cos(angle),surface.pos[source],fromEdge);
        const y = mix(jy + dy,surface.pos[source+1],fromEdge);
        const z = mix(jz + dz + depth * Math.sin(angle),surface.pos[source+2],fromEdge);
        const color = coat(x,y,z).lerp(seal,clamp((-dy-.16)*2.95));
        return surface.point(x,y,z,color);
      });
      surface.bridge(previous,ring);
      rows.push({first:base+first,count:ring.length,weight});
      previous = ring;
    }
    surface.cap(previous,false);
    skin.push({front,side,rows});
  }
  // Turn the dorsal opening up into the arch of the neck. Its lowest points share
  // the shoulder and breast vertices, including the edge that moves during a gathered jump.
  const border: [number, number][] = [];
  const last = barrel.length - 1;
  for (let a = 2; a < 14; a++) border.push([10,a]);
  for (let k = 10; k < last; k++) border.push([k,14]);
  for (let a = 14; a > 2; a--) border.push([last,a]);
  for (let k = last; k > 10; k--) border.push([k,2]);
  const collar = border.map(([k,a]) => rings[k][a]);
  const neckRows: WeightBand[] = [];
  let previous = collar;
  const xyz = new THREE.Vector3();
  for (const [y,w,rear,throat,edge,weight] of [
    [.18,.212,-.239,.205,.54,.16],[.282,.193,-.237,.178,.16,.47],
    [.377,.175,-.222,.146,0,.75],[.47,.16,-.206,.122,0,.95],
    [.563,.144,-.181,.11,0,1],[.64,.127,-.15,.115,0,1],
    [.711,.108,-.112,.126,0,1],[.767,.084,-.067,.105,0,1],
  ]) {
    const first = surface.pos.length / 3;
    const ring = border.map(([k,a],i) => {
      const angle = Math.atan2(2*(barrel[k][0]-barrel[10][0])/(barrel[last][0]-barrel[10][0])-1, 1-(a-2)/6);
      xyz.set(w*Math.cos(angle),y,(rear+throat+(throat-rear)*Math.sin(angle))*.5).applyMatrix4(neckRest);
      const v = collar[i] * 3;
      const x = mix(xyz.x,surface.pos[v],edge), by = mix(xyz.y,surface.pos[v+1],edge), z = mix(xyz.z,surface.pos[v+2],edge);
      const tone = coat(x,by,z).lerp(underside,clamp(.35*Math.sin(angle))*.4);
      return surface.point(x,by,z,tone);
    });
    surface.bridge(previous,ring);
    neckRows.push({first:base+first,count:ring.length,weight});
    previous = ring;
  }
  surface.cap(previous,false);
  surface.addTo(g, BODY);
  return { legs: skin, neck: neckRows, ribs };
}

const neckRest = new THREE.Matrix4().makeRotationX(.72).setPosition(0,.17,.56);

/** Register an articulated surface sculpted in the space of its parent bone. Each row
 * bends between that parent and the animated joint, while the shared seam stays fixed. */
function bindRows(mesh: THREE.SkinnedMesh, parent: THREE.Object3D, bone: THREE.Bone, rest: THREE.Matrix4, rows: WeightBand[]) {
  const { bones, boneInverses } = mesh.skeleton;
  const parentIndex = bones.findIndex(b => b === parent), jointIndex = bones.length;
  bones.push(bone);
  boneInverses.push(rest.clone().invert());
  const idx = mesh.geometry.getAttribute('skinIndex'), weights = mesh.geometry.getAttribute('skinWeight');
  for (const {first,count,weight} of rows) for (let i = first; i < first + count; i++) {
    idx.setXY(i,parentIndex,jointIndex);
    weights.setXY(i,1-weight,weight);
  }
}

type HorseSkin = ReturnType<typeof addHorseBody> & {
  ears: WeightBand[];
  tailRows: WeightBand[];
  maneRows: WeightBand[];
  feet: WeightBand[][];
  reins: WeightBand[];
};

export function bindHorseSkin(mesh: THREE.SkinnedMesh, bones: HorseBones, legs: LegJoint[], skin: HorseSkin) {
  const {body,neck,tail1,tail2,mane,head} = bones;
  const {tailRows,maneRows,feet,reins} = skin;
  for (const {front,side,rows} of skin.legs) {
    const leg = legs.find(l => l.front === front && l.side === side)!;
    // solve2 faces the hind bones' local +Z toward the hock.
    const rest = new THREE.Matrix4().makeRotationY(front ? 0 : Math.PI).setPosition(leg.joint);
    bindRows(mesh,body,leg.upper,rest,rows);
  }
  bindRows(mesh,body,neck,neckRest,skin.neck);
  bindRows(mesh,tail1,tail2,new THREE.Matrix4().makeTranslation(0,-.4,0),tailRows);
  bindRows(mesh,neck,mane,new THREE.Matrix4().makeTranslation(0,.36,-.2),maneRows);
  legs.forEach((leg,i) => bindRows(mesh,leg.lower,leg.hoof,
    new THREE.Matrix4().makeTranslation(0,-FETLOCK,0),feet[i]));
  // Head geometry already has its own local space. Reins start in body space,
  // so the bit uses a second inverse bind for the same animated head.
  bindRows(mesh,body,head,headRest,reins);
  bones.ears.forEach((ear,i) => bindRows(mesh,head,ear,
    new THREE.Matrix4().makeTranslation(ear.position),[skin.ears[i]]));
  bindRows(mesh,body,bones.ribs,new THREE.Matrix4(),skin.ribs);
  mesh.skeleton.init();
}

// section = height, half-width, rear edge, front edge, sRGB. Top to bottom, +Z is forward.
type Section = [number, number, number, number, number];
function vertical(g: Geo, rows: Section[], tag: number, forward = 1, sides = 18) {
  const surface = new Surface();
  let previous: number[] = [];
  for (const [y,width,back,front,tone] of rows) {
    const ring = Array.from({length:sides}, (_,i) => {
      const a = i * TAU / sides;
      const x = width * Math.cos(a) * forward, z = ((back+front) + (front-back)*Math.sin(a))*.5*forward;
      return surface.point(x,y,z,ink.setHex(tone));
    });
    if (previous.length) surface.bridge(previous,ring);
    else surface.cap(ring,true);
    previous = ring;
  }
  surface.cap(previous,false);
  surface.addTo(g,tag);
}

export const FETLOCK = .34;
export function addHorseLowerLeg(g: Geo, front: boolean, side: number, base: number) {
  const f = front ? 1 : -1, sock = front && side > 0;
  vertical(g,[
    [.038,.044,-.047,.045,0x46332b],[.012,.054,front?-.057:-.081,.058,0x43332b],
    [-.026,.057,front?-.061:-.077,.052,0x3f302a],[-.069,.044,-.053,.032,0x392c28],
    [-.15,.036,-.046,.027,0x382c27],[-.242,.035,-.045,.027,0x392d2a],
    [-.282,.041,-.052,.031,sock?0x736151:0x392d28],[-.309,.052,-.071,.035,sock?0xbba88a:0x3b302b],
    [-.335,.055,-.077,.035,sock?0xcebfa6:0x3a2d27],[-.36,.048,-.064,.045,sock?0xcab99d:0x403029],
    [-.399,.043,-.036,.059,sock?0xc9b79b:0x47362b],[-.438,.057,-.028,.08,sock?0xb5a185:0x49382d],
    [-.452,.062,-.033,.087,sock?0x9b886e:0x45352b],
  ],LEG,f,16);
  const rows: WeightBand[] = [];
  for (let i=0; i<g.vertexCount; i+=16) {
    const weight = THREE.MathUtils.smoothstep(-g.pos[i*3+1],.285,.395);
    if (weight) rows.push({first:base+i,count:16,weight});
  }
  const rim = g.vertexCount;
  // The heel bulbs project either side of the cleft, while the toe has a longer,
  // sloping wall. The narrow bearing rim stays at the IK's original sole height.
  const hoof = new Surface(), n = 24;
  let last: number[] = [];
  for (const [y,w,rear,toe,tilt,tone] of [
    [-.43,.053,-.032,.072,.012,sock?0x87725b:0x433a32],
    [-.444,.064,-.05,.088,.012,sock?0x97866f:0x554b40],
    [-.475,.071,-.055,.105,.007,sock?0x897662:0x51463e],
    [-.51,.077,-.059,.121,.002,sock?0x796857:0x473e35],
    [-.516,.077,-.060,.124,0,0x433c32],[-.52,.074,-.057,.122,0,0x353330],
  ]) {
    const ring = Array.from({length:n},(_,i) => {
      const a = i*TAU/n, cx = Math.cos(a), sn = Math.sin(a);
      const heel = Math.max(0,-sn), cleft = .027*heel**13;
      const x = w*cx*(1-.16*heel), z = (rear+toe+(toe-rear)*sn)*.5+cleft;
      const horn = ink.setHex(tone).multiplyScalar(.97+.07*Math.sin(a*5+side)+.025*Math.cos(a*9));
      return hoof.point(f*x,y+tilt*sn,f*z,horn);
    });
    if (last.length) hoof.bridge(last,ring);
    else hoof.cap(ring,true);
    last=ring;
  }
  hoof.cap(last,false);
  hoof.addTo(g,HORN);

  // Short working feathers hang behind the fetlock. Leave the front of the pastern
  // and the coronary band visible, particularly on the one pale sock.
  const feather = new Surface(), rng = new Rng((front?534:1125)+side);
  for (let i=0;i<10;i++) {
    const a = Math.PI*(.88+i*.138)+rng.range(-.035,.035), cx=Math.cos(a), sn=Math.sin(a);
    const length = .04+.044*Math.max(0,-sn)+rng.range(-.014,.019);
    const knots: Knot[] = [
      [f*.047*cx,-.307,f*(-.017+.046*sn),.011,.006],
      [f*.056*cx,-.334,f*(-.018+.060*sn),.015,.008],
      [f*.054*cx,-.351-length*.30,f*(-.021+.063*sn),.012,.006],
      [f*.053*cx,-.351-length*.72,f*(-.018+.060*sn),.008,.004],
      [f*.052*cx,-.351-length,f*(-.012+.055*sn),.001,.001],
    ];
    lock(feather,knots,sock?rng.pick([0xb6a58b,0xc9b99e,0xc2b097]):rng.pick([0x392e28,0x48392e,0x3f322a]),
      new THREE.Vector3(-sn*f,0,cx*f),4);
  }
  feather.addTo(g,HAIR);
  rows.push({first:base+rim,count:g.vertexCount-rim,weight:1});
  return rows;
}

// A lock has a lenticular section, a dark underside and a ridge facing the light.
// Sections turn with the sweep of the hair so side-on strands retain their thickness.
type Knot = [x: number, y: number, z: number, width: number, depth: number];
const hairColors = [0x29241f,0x332b25,0x302820,0x3c3027,0x44362c,0x352b25];
function lock(surface: Surface, knots: Knot[], tone: number, widthAxis: THREE.Vector3, sides = 7) {
  const tangent = new THREE.Vector3(), wide = new THREE.Vector3(), deep = new THREE.Vector3();
  let previous: number[] = [];
  const color = new THREE.Color(tone);
  let length = 0;
  for (let k = 0; k < knots.length; k++) {
    const [x,y,z,w,d] = knots[k], a = knots[Math.max(0,k-1)], b = knots[Math.min(knots.length-1,k+1)];
    if (k) length += Math.hypot(x-a[0],y-a[1],z-a[2]);
    tangent.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
    wide.copy(widthAxis).addScaledVector(tangent,-widthAxis.dot(tangent)).normalize();
    deep.crossVectors(tangent,wide);
    const ring = Array.from({length:sides}, (_,i) => {
      const angle = i*TAU/sides, u = w*Math.cos(angle), v = d*Math.sin(angle);
      const tint = ink.copy(color).multiplyScalar(.84+.28*Math.sin(angle+.3)**2+.12*k/knots.length);
      return surface.point(x+wide.x*u+deep.x*v,y+wide.y*u+deep.y*v,z+wide.z*u+deep.z*v,tint,length,w*angle);
    });
    if (k) surface.bridge(previous,ring);
    else surface.cap(ring,true);
    previous = ring;
  }
  surface.cap(previous,false);
}

export function addHorseMane(g: Geo, base: number) {
  const rows: WeightBand[] = [];
  const surface = new Surface(), rng = new Rng(9283), width = new THREE.Vector3(0,1,.15);
  // Heights and depth of the crest in neck space. The mane bone is part-way up the crest.
  const crest = (y: number) => -.247 + .165 * Math.max(0,(y-.16)/.6)**1.65;
  for (const side of [-1,1]) {
    const count = side > 0 ? 30 : 18;
    for (let i = 0; i < count; i++) {
      const u = clamp((i+rng.range(-.32,.32))/(count-1)), h = .075+u*.689, y = h-.36;
      const z = crest(h)+.20, thick = .205-.104*u, w = rng.range(.021,.032);
      const fall = rng.range(.12,.193)*(1+.18*Math.sin(i*.77))*(side>0?1:.64);
      const reach = rng.range(.97,1.12)*(side>0?1.05:.92);
      const first = base + surface.pos.length/3;
      lock(surface,[
        [-side*.015,y+.016,z+.021,w*.78,.012],
        [side*.018,y+.018,z-.01,w,.017],
        [side*thick*.45,y-.001,z-.031,w*1.12,.016],
        [side*thick*.76,y-fall*.36,z-.005,w*.98,.013],
        [side*thick*.96*reach,y-fall*.74,z+.058,w*.65,.01],
        [side*(thick+.009)*reach,y-fall,z+.102+rng.range(-.025,.025),.002,.002],
      ],rng.pick(hairColors),width,5);
      // The roots move with the neck. Only the exposed lengths catch the wind.
      [0,0,.12,.38,.74,1].forEach((weight,j) => rows.push({first:first+5*j,count:5,weight}));
    }
  }
  for (let i=0;i<surface.pos.length;i+=3) {
    surface.pos[i+1]+=.36;
    surface.pos[i+2]-=.2;
  }
  surface.addTo(g,HAIR);
  return rows;
}

export function addHorseForelock(g: Geo) {
  const surface = new Surface(), rng = new Rng(573), axis = new THREE.Vector3(1,0,0);
  for (let i = 0; i < 12; i++) {
    const x = (i-5.5)*.009, end = rng.range(.143,.23), w = rng.range(.011,.02);
    lock(surface,[[x*.45,.135,-.05,w,.012],[x*.76,.157,-.008,w,.015],
      [x,.154,.044,w,.013],[x+.013,.14,.096,w*.9,.009],
      [x+.022,.121,end-.03,w*.6,.007],[x+.027,.101,end,.001,.001]],
      rng.pick(hairColors),axis,5);
  }
  surface.addTo(g,HAIR);
}

/** A dock and a layered switch. Each lock crosses both animated tail joints in one
 * piece; the ends feather apart while the middle bends without a gap. */
export function addHorseTail(g: Geo, firstVertex: number) {
  const surface = new Surface(), rng = new Rng(7091), rows: WeightBand[] = [];
  for (let i = 0; i < 19; i++) {
    const a = i*2.399963, inner = i<5, radius = inner ? .28 : rng.range(.79,1.04);
    const len = rng.range(.734,1.055)-(inner?0:.055)*Math.max(0,Math.sin(a));
    const knots: Knot[] = [];
    for (const [u,spread,w,d] of [
      [0,.033,.028,.022],[.08,.047,.035,.027],[.2,.061,.041,.03],[.34,.071,.043,.031],
      [.46,.079,.046,.032],[.61,.085,.043,.032],[.76,.081,.038,.025],
      [.88,.072,.032,.021],[.955,.064,.022,.014],[1,.061,.002,.002],
    ]) {
      const bend = a + .23*Math.sin(u*4.6+a)*u;
      const fan = 1+.45*u*u*Math.sin(3*a+u);
      const x = Math.cos(bend)*spread*radius*fan+.034*Math.sin(u*6.1+a*.25)*u;
      const z = Math.sin(bend)*spread*.87*radius-.068*Math.sin(u*Math.PI)+.024*Math.sin(7*u+a)*u;
      knots.push([x,.049-u*len,z,w*(inner?1.18:1),d]);
    }
    const first = surface.pos.length/3;
    lock(surface,knots,rng.pick(hairColors),new THREE.Vector3(-Math.sin(a),0,Math.cos(a)),6);
    knots.forEach((k,j) => {
      const weight = THREE.MathUtils.smoothstep(-k[1],.27,.53);
      rows.push({first:firstVertex+first+j*6,count:6,weight});
    });
  }
  surface.addTo(g,HAIR);
  return rows;
}

let fibreTile: THREE.DataTexture | null = null;

/** An unlit tile of overlapping tapered guard hairs. Mips average the fibres to the base
 * coat at gallery and gameplay distances. Shared by the loaner and all mounted adventurers. */
function groomTile() {
  if (fibreTile) return fibreTile;
  const size = 256, rng = new Rng(44320), height = new Float32Array(size*size);
  for (let i = 0; i < 8500; i++) {
    const x = rng.int(0,size-1), y = rng.int(0,size-1), length = rng.int(8,39);
    const value = rng.range(-.38,.40), slant = rng.range(-.065,.065), arch = rng.range(-1.7,1.7);
    for (let dx = 0; dx < length; dx++) {
      const t = dx/(length-1), shape = Math.sin(Math.PI*t);
      const cy = y+dx*slant+arch*shape, iy = Math.floor(cy), fy = cy-iy;
      const px = (x+dx)&255, alpha = value*shape;
      height[(iy&255)*size+px] += alpha*(1-fy);
      height[((iy+1)&255)*size+px] += alpha*fy;
    }
  }
  const pixels = Uint8Array.from(height,h => Math.round(127.5+123*Math.tanh(h*1.8)));
  const tex = new THREE.DataTexture(pixels,size,size,THREE.RedFormat);
  tex.name = 'Brushed bay coat';
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  fibreTile = tex;
  return tex;
}

export function horseMaterial() {
  const material = new WorldMaterial({rim:true});
  const compile = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key+'|bay-coat';
  material.onBeforeCompile = (shader,renderer) => {
    compile(shader,renderer);
    shader.uniforms.uHorseFibre = {value:groomTile()};
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vCoatRest;
varying vec3 vCoatNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vCoatRest = position;
vCoatNormal = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uHorseFibre;
varying vec3 vCoatRest;
varying vec3 vCoatNormal;`)
      .replace('#include <map_fragment>', /* glsl */ `
if (vWUv.x > 25. && vWUv.x < 35.) {
  vec3 p = vCoatRest;
  float grain = texture2D(uNoise,(p.xy+p.z*vec2(.82,.46))*4.).r;
  diffuseColor.rgb *= .87+.28*grain;
  gTA.a = .46+.16*grain;
} else if (vWUv.x > 35.) {
  vec3 p = vCoatRest;
  float fibre;
  if (vWUv.x > 75. && vWUv.x < 85.) {
    // Each switch and mane lock has its own longitudinal coordinates.
    fibre = texture2D(uHorseFibre,vec2(vWUv.x-80.,vWUv.y)*vec2(2.4,4.8)).r;
  } else {
    vec3 w = pow(abs(normalize(vCoatNormal)),vec3(4.));
    w /= max(dot(w,vec3(1.)),.001);
    // Hair lays back from the withers, fans across the croup, and runs down the cannon.
    vec2 side = vec2(p.z,p.y-.20*p.z-.32*p.z*p.z+.019*sin(p.z*9.));
    vec2 top = vec2(p.z,p.x+.017*sin(8.*p.z+3.*p.x));
    vec2 end = vec2(-p.y,p.x+.17*p.x*p.y);
    if (vWUv.x < 45.) {
      float limb = 1.-smoothstep(-.44,-.11,p.y);
      side = mix(side,vec2(-p.y,p.z+.065*sin(5.*p.y)),limb);
      side.y += .15*smoothstep(.49,1.04,p.z)*p.y;
    } else if (vWUv.x < 65. || vWUv.x > 85.) {
      side = vec2(p.y,p.z+.016*sin(9.*p.y));
    }
    float scale = vWUv.x > 85. ? 5. : 3.5;
    fibre = dot(w,vec3(texture2D(uHorseFibre,side*scale).r,
                        texture2D(uHorseFibre,top*scale).r,
                        texture2D(uHorseFibre,end*scale).r));
  }
  float drift = texture2D(uNoise,vec2(p.z+.31*p.x,p.y-.4*p.x)*.91).g-.5;
  diffuseColor.rgb *= 1.+(fibre-.5)*.53+drift*.21;
  float gloss = vWUv.x > 75. ? .48 : .63;
  gTA.a = gloss+.12*fibre;
  gTN.b = 0.;
}
#include <map_fragment>`);
  };
  return material;
}

// Poll, jowl, nasal bridge, soft muzzle. The closely spaced last stations pick up
// the alar cartilages and nostril recesses directly in the face surface.
const skull = [
  [-.10,.043,.003,.095],[-.067,.095,-.062,.134],[-.03,.126,-.112,.151],
  [.015,.146,-.14,.154],[.068,.15,-.165,.146],[.104,.146,-.168,.141],
  [.143,.135,-.156,.132],[.178,.122,-.138,.125],[.218,.108,-.118,.11],
  [.265,.093,-.108,.089],[.319,.081,-.102,.066],[.367,.079,-.101,.046],
  [.407,.086,-.111,.041],[.431,.094,-.122,.035],[.45,.097,-.129,.032],
  [.463,.098,-.132,.03],[.477,.096,-.134,.026],[.49,.091,-.133,.021],
  [.505,.085,-.128,.014],[.519,.073,-.121,.002],[.537,.049,-.105,-.016],[.544,.026,-.087,-.031],
];

function sectionAt(profile: number[][], z: number) {
  const j = profile.findIndex(row => row[0]>=z);
  const i = j < 0 ? profile.length-1 : Math.max(1,j);
  const a = profile[i-1], b = profile[i], t = clamp((z-a[0])/(b[0]-a[0]));
  return [mix(a[1],b[1],t),mix(a[2],b[2],t),mix(a[3],b[3],t)];
}

function addEars(g: Geo, base: number) {
  const surface = new Surface(), rows: WeightBand[] = [];
  for (const side of [-1,1]) {
    const start = surface.pos.length/3;
    const shape = [[0,0],[.021,.012],[.032,.038],[.037,.069],[.031,.101],[.017,.133],
      [.001,.158],[-.012,.139],[-.027,.111],[-.034,.081],[-.032,.049],[-.022,.019]];
    const vertex = (x: number, y: number, z: number, tone: number) =>
      surface.point(side*(.074+.20*y)+x,.11+y,-.038-.38*y-side*.27*x+z,ink.setHex(tone));
    const rim = shape.map(([x,y]) => vertex(x,y,.007,y>.12?0x45352c:0x825038));
    const inner = shape.map(([x,y]) => vertex(x*.68,.071+(y-.071)*.81,.004,0x825b47));
    const cup = vertex(0,.064,-.013,0x3c312b), back = vertex(0,.071,-.028,0x754831);
    for (let i=0;i<rim.length;i++) {
      const j=(i+1)%rim.length;
      surface.index.push(rim[i],rim[j],inner[i],rim[j],inner[j],inner[i]);
      surface.index.push(inner[i],inner[j],cup,rim[j],rim[i],back);
    }
    rows.push({first:base+g.vertexCount+start,count:surface.pos.length/3-start,weight:1});
  }
  surface.addTo(g,FACE);
  return rows;
}

export function addHorseHead(g: Geo, base: number) {
  const surface = new Surface(), sides = 36;
  const velvet = new THREE.Color(0x514139), star = new THREE.Color(0xc4ad8a);
  const lip = new THREE.Color(0x392f2a), nostril = new THREE.Color(0x201e1c);
  let previous: number[] = [];
  for (const [z,width,bottom,top] of skull) {
    const ring = Array.from({length:sides},(_,i) => {
      const a = i*TAU/sides, sy = Math.sin(a), cx = Math.cos(a);
      const y = (top+bottom+(top-bottom)*sy)*.5;
      const d = ((z-.478)/.032)**2 + ((sy-.085+5.4*(z-.478))/.33)**2;
      const hollow = Math.exp(-d*1.65), fold = Math.exp(-((Math.sqrt(d)-1.23)**2)/.22);
      const x = width*cx*(1-.22*hollow+.053*fold);
      const muzzle = THREE.MathUtils.smoothstep(z-.018*sy,.348,.493);
      const color = ink.copy(chestnut).lerp(underside,clamp(-sy*.48)).lerp(velvet,muzzle);
      const fleck = Math.exp(-(((x-.008-(z-.13)*.13)/.033)**2));
      const blaze = Math.exp(-(((z-.147)/.07)**2)) * fleck * clamp((sy-.68)*3.5);
      color.lerp(star,clamp((blaze-.11)*1.38));
      color.lerp(lip,.55*Math.exp(-(((sy+.44)/.10)**2))*THREE.MathUtils.smoothstep(z,.38,.43));
      color.lerp(nostril,clamp(hollow*1.28));
      return surface.point(x,y,z,color);
    });
    if (previous.length) surface.bridge(previous,ring);
    else surface.cap(ring,true);
    previous = ring;
  }
  surface.cap(previous,false);
  surface.addTo(g,FACE);
  const ears = addEars(g,base);

  const leather = new Surface(), strap = 0x44281e;
  // Poll strap and caveçon follow the changing section of the head.
  for (const nose of [false,true]) {
    let prior: number[] = [];
    for (const [offset,lift] of [[-1,.0035],[-.80,.008],[.80,.008],[1,.0035]]) {
      const ring = Array.from({length:32},(_,i) => {
        const a = i*TAU/32, z = (nose ? .367 : .021-.080*Math.sin(a))+offset*(nose?.012:.01);
        const [w,lo,hi] = sectionAt(skull,z);
        return leather.point((w+lift)*Math.cos(a),(hi+lo)*.5+((hi-lo)*.5+lift)*Math.sin(a),z,ink.setHex(strap));
      });
      if (prior.length) leather.bridge(prior,ring);
      prior = ring;
    }
  }
  for (const side of [-1,1]) {
    const knots: Knot[] = [];
    for (const [z,sy] of [[-.013,.48],[.018,.17],[.078,-.12],[.16,-.24],[.255,-.25],[.355,-.22],[.408,-.36]]) {
      const [w,lo,hi] = sectionAt(skull,z);
      knots.push([side*(.006+w*Math.sqrt(1-sy*sy)),(hi+lo+(hi-lo)*sy)*.5,z,.0095,.004]);
    }
    lock(leather,knots,strap,new THREE.Vector3(0,1,0),8);
    g.torus(.022,.004,6,16,{at:[side*.088,-.063,.405],rot:[0,Math.PI/2,0],color:0xe2b167,layer:T.METAL});
    // A dark-lidded, laterally set eye with a horizontal pupil. Keep the tear duct
    // and lower lid close to the jowl rather than mounting a sphere on its surface.
    g.sphere(.029,14,8,{at:[side*.132,.048,.123],scale:[.49,.62,1.13],color:0x30251e});
    g.sphere(.016,12,7,{at:[side*.144,.047,.125],scale:[.19,.62,1],color:0x65432a});
    g.sphere(.012,12,6,{at:[side*.147,.048,.124],scale:[.17,.27,.89],color:0x201c19});
    g.sphere(.0033,7,4,{at:[side*.148,.053,.13],color:0xc1b7a4});
    g.tube([[side*.129,.051,.093],[side*.135,.064,.109],[side*.138,.065,.129],[side*.13,.049,.153]],
      .0045,6,{color:0x5c3b2a,div:12});
  }
  leather.addTo(g,LEATHER);
  addHorseForelock(g);
  return ears;
}

/** Fitted wool and the leather girth use the same section measurements as the horse.
 * An even clearance is particularly important at the high withers above the shoulder. */
export function addSaddlePad(g: Geo) {
  const pad = new Surface();
  const point = (surface: Surface, z: number, a: number, lift: number, tone: number) => {
    const [width,bottom,top] = sectionAt(barrel,z);
    const [fw,fb,ft] = sectionAt(barrel,z+.002), [bw,bb,bt] = sectionAt(barrel,z-.002);
    const sa = Math.sin(a), ca = Math.cos(a);
    const nx = ((top-bottom)*.5+lift)*sa, ny = (width+lift)*ca;
    const dx = (fw-bw)*sa/.004, dy = (ft+fb-bt-bb+(ft-fb-bt+bb)*ca)/.008;
    const nz = -(nx*dx+ny*dy), length = Math.hypot(nx,ny,nz);
    surface.normal.push(nx/length,ny/length,nz/length);
    return surface.point((width+lift)*sa,(top+bottom)*.5+((top-bottom)*.5+lift)*ca,z,ink.setHex(tone));
  };
  const ends = [0,.016,.032,.064,.076,.092,.17,.32,.5,.7,.83,.908,.924,.936,.968,.984,1];
  const sides = [-1,-.98,-.964,-.937,-.91,-.8,-.65,-.5,-.35,-.2,0,.2,.35,.5,.65,.8,.91,.937,.964,.98,1];
  const panel = (s: number, t: number) => {
    const hem = Math.min(t,1-t), a = Math.abs(s);
    if (hem < .018 || a>.981) return 0x5d3527;
    if (hem>.03 && hem<.074 || a>.94 && a<.97) return 0xe3bf81;
    if (hem>.075 && hem<.093 || a>.91 && a<.939) return 0xad4733;
    return 0x345169;
  };
  // Separate the narrow stripes at their selvedges to retain the woven pattern in motion.
  for (let k=1;k<ends.length;k++) for (let j=1;j<sides.length;j++) {
    const tone = panel((sides[j-1]+sides[j])*.5,(ends[k-1]+ends[k])*.5);
    const tile: number[] = [];
    for (const [s,t] of [[sides[j-1],ends[k-1]],[sides[j-1],ends[k]],[sides[j],ends[k]],[sides[j],ends[k-1]]]) {
      const z = mix(-.355,.32,t) + (t<.5?1:-1)*.023*Math.abs(s)**6*Math.abs(2*t-1)**6;
      const a = s*(1.86-.095*Math.abs(2*t-1)**8);
      tile.push(point(pad,z,a,.021+.003*Math.cos(z*42)**2,tone));
    }
    pad.index.push(tile[0],tile[1],tile[2],tile[0],tile[2],tile[3]);
  }
  pad.addTo(g,null,T.CANVAS);

  const girth = new Surface();
  for (const [z0,z1,lift,tone] of [[.102,.11,.011,0x74624a],[.11,.161,.012,0x604a35],[.161,.169,.011,0x74624a]]) {
    let last: number[] = [];
    for (let i=0;i<=48;i++) {
      const a = i*TAU/48, clearance = lift + .022*(1-THREE.MathUtils.smoothstep(Math.min(a,TAU-a),1.80,1.92));
      const row = [point(girth,z0,a,clearance,tone),point(girth,z1,a,clearance,tone)];
      if (i) girth.index.push(last[0],last[1],row[0],last[1],row[1],row[0]);
      last = row;
    }
  }
  girth.addTo(g,LEATHER);

  const leathers = new Surface();
  for (const side of [-1,1]) {
    // Sweep the leather over the pad before it drops through the stirrup eye.
    lock(leathers,[
      [side*.19,.342,.075,.025,.007],[side*.286,.284,.073,.024,.008],
      [side*.342,.207,.071,.022,.007],[side*.365,.121,.067,.020,.006],
      [side*.37,.014,.061,.017,.005],[side*.366,-.061,.06,.014,.005],
    ],0x513a2c,new THREE.Vector3(0,0,1),8);
    g.box(.011,.017,.046,{at:[side*.37,.108,.067],color:0x867452,layer:T.METAL});
  }
  leathers.addTo(g,LEATHER);
}

const headRest = neckRest.clone().multiply(new THREE.Matrix4().makeRotationX(.08).setPosition(0,.74,.03));

/** A pair of split reins draped outside the cheek and shoulder. The standing
 * end runs under the rider's fingers and back to the horn on the saddle. */
export function addReins(g: Geo) {
  const surface = new Surface(), rows: WeightBand[] = [];
  for (const side of [-1,1]) {
    const bit = new THREE.Vector3(side*.088,-.055,.391).applyMatrix4(headRest);
    const knots: Knot[] = [];
    const first = g.vertexCount+surface.pos.length/3;
    for (const [u,x,sag,weight] of [
      [0,.088,0,1],[.04,.108,.017,.99],[.22,.154,.052,.87],[.42,.205,.064,.62],
      [.60,.234,.052,.37],[.75,.218,.026,.16],[.88,.163,.008,.04],[1,.093,0,0],
    ]) {
      rows.push({first:first+knots.length*6,count:6,weight});
      knots.push([side*x,mix(bit.y,.505,u)-sag,mix(bit.z,.259,u),.009,.0045]);
    }
    knots.push([side*.082,.482,.18,.008,.004],[side*.061,.429,.109,.007,.003]);
    lock(surface,knots,0x643b23,new THREE.Vector3(0,1,0),6);
  }
  surface.addTo(g,LEATHER);
  return rows;
}

/** The bedroll and courier bags have the same madder, slate and brass as the
 * rider. Edge binding, folded flaps and straps read from the chase camera. */
export function addHorseTack(g: Geo) {
  addSaddlePad(g);
  const hide = 0x593524, binding = 0x926044, brass = 0xe4ad58;
  g.sphere(.23,12,6,{at:[0,.345,-.03],scale:[.95,.36,1.25],color:hide});
  g.sphere(.075,8,5,{at:[0,.43,.22],scale:[1,1.1,.8],color:binding});
  g.sphere(.15,10,5,{at:[0,.41,-.27],scale:[1.25,.6,.45],color:hide});
  g.cyl(.091,.091,.59,14,{at:[0,.43,-.453],rot:[0,0,Math.PI/2],color:0xa33f30,layer:T.CANVAS});
  for (const s of [-1,1]) {
    const roll = (x:number,r:number,w:number,color:number) =>
      g.cyl(r,r,w,14,{at:[s*x,.43,-.453],rot:[0,0,Math.PI/2],color});
    roll(.269,.092,.014,0xe6b878);
    const fold: [number,number,number][] = [];
    for (let k=0;k<=22;k++) {
      const a = k*.55, r = .075-.0029*k;
      fold.push([s*.296,.43+r*Math.cos(a),-.453+r*Math.sin(a)]);
    }
    g.tube(fold,.006,4,{color:0x65251d,div:26});
    roll(.161,.096,.038,hide);
    g.box(.045,.019,.022,{at:[s*.161,.474,-.535],color:brass,layer:T.METAL});
    // A soft canvas gusset under the folded leather lid and twin keepers.
    const tilt: [number,number,number] = [.08,0,-s*.16];
    cbox(g,.133,.252,.319,.047,{at:[s*.372,.063,-.415],rot:tilt,color:0x996440,layer:T.CANVAS,uvScale:2.35});
    cbox(g,.139,.113,.33,.036,{at:[s*.387,.154,-.408],rot:tilt,color:hide});
    cbox(g,.02,.023,.28,.007,{at:[s*.45,.114,-.407],rot:tilt,color:binding});
    for (const z of [-.5,-.323]) {
      cbox(g,.022,.186,.035,.008,{at:[s*.445,.06,z],rot:tilt,color:hide});
      g.box(.013,.039,.047,{at:[s*.463,.086,z],rot:tilt,color:brass,layer:T.METAL});
      g.box(.015,.019,.027,{at:[s*.465,.086,z],rot:tilt,color:hide});
    }
    // Rear gusset with a bound edge and a small stamped brass diamond.
    cbox(g,.084,.142,.023,.01,{at:[s*.375,.064,-.569],rot:tilt,color:hide});
    g.box(.04,.04,.012,{at:[s*.377,.06,-.585],rot:[.08,0,.785],color:brass,layer:T.METAL});
    const x=s*.396;
    g.tube([[s*.367,-.054,.06],[x,-.07,.018],[x,-.163,.002],[x,-.177,.017],
      [x,-.177,.147],[x,-.158,.159],[x,-.072,.11],[s*.367,-.054,.06]],.009,5,{color:brass,layer:T.METAL,div:18});
    cbox(g,.117,.019,.075,.008,{at:[s*.371,-.179,.096],color:0x897156,layer:T.METAL});
  }
}
