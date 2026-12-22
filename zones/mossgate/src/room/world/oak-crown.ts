// The oak's limbs carry groups of foliage, with a cool inner mass and smaller
// sprays turning out toward the sun. The same limbs survive the distant mesh.
import * as THREE from 'three';
import { Geo } from '../art/geo.ts';
import { mulberry32 } from '../core/math.ts';

// The spreading form carries a long low shoulder. The ascending form divides
// higher, with a subordinate shelf sweeping out below its leaning leader.
// x, y, z, width, depth, height, major-axis rotation
const spreading = [
  [-2.55, 5.55, 0.62, 2.18, 1.48, 1.32, 0.25],
  [-1.53, 6.49, 0.18, 2.65, 1.95, 1.85, 0.34],
  [-0.64, 6.18, -1.77, 2.24, 1.45, 1.58, -0.57],
  [0.54, 6.72, 1.30, 2.15, 1.55, 1.80, -0.67],
  [1.78, 6.09, -0.40, 1.63, 1.30, 1.30, 0.85],
  [-0.68, 7.69, -0.29, 2.23, 1.68, 1.68, 0.37],
];
const ascending = [
  [1.72, 5.45, 1.25, 2.04, 1.42, 1.37, -0.64],
  [0.95, 6.28, 0.49, 2.57, 1.89, 1.84, -0.55],
  [-1.40, 6.47, 1.16, 1.65, 1.39, 1.62, 0.43],
  [-1.54, 7.42, -0.67, 2.30, 1.81, 1.91, -0.46],
  [-0.18, 7.05, -1.67, 2.03, 1.46, 1.70, 0.62],
  [-1.22, 8.29, -0.87, 1.67, 1.40, 1.25, -0.18],
];

// In crowded woods the crown breaks into light-seeking boughs.
const woodland = [
  // x, y, z, width, depth, height, major-axis rotation
  [-2.03, 6.04, -1.04, 2.07, 1.63, 1.49, -0.54],
  [1.99, 6.17, 0.79, 2.1, 1.51, 1.6, -0.36],
  [0.4, 6.45, -2.03, 1.88, 1.61, 1.69, 0.38],
  [-0.63, 5.75, 1.94, 1.9, 1.48, 1.42, 0.73],
  [-1.22, 7.47, 0.52, 1.89, 1.71, 1.76, -0.8],
  [1.12, 7.65, -0.54, 1.85, 1.58, 1.55, 0.61],
  [0.13, 6.71, -0.03, 2.16, 1.89, 2.12, 0.23],
];

const cached = new Map<string, THREE.BufferGeometry>();

// A spray is a folded, irregular cushion. Its long outer edge divides into
// unequal leaf groups, with the tips rolling down below the upper surface.
function spray(variant: number, sides: number): THREE.BufferGeometry {
  const key = variant + '-' + sides;
  const old = cached.get(key);
  if (old) return old;
  const random = mulberry32(7151 + 193 * variant);
  const phase = random() * Math.PI * 2;
  const groups = 3 + (variant % 3);
  const shoulder = Array.from({ length: groups }, () => 0.68 + 0.2 * random());
  const sag = Array.from({ length: groups }, () => 0.09 + 0.21 * random());
  const pos = [0.03, -0.55, -0.05],
    idx: number[] = [];
  const rings =
    sides > 10
      ? [
          [0.71, -0.31],
          [1, -0.015],
          [0.8, 0.42],
          [0.39, 0.69],
        ]
      : sides === 5
        ? [[1, 0.035]]
        : [
            [1, -0.06],
            [0.66, 0.48],
          ];
  for (const [width, y] of rings)
    for (let i = 0; i < sides; i++) {
      const t = (i * groups) / sides,
        g = Math.floor(t),
        f = t - g;
      const angle = phase + (i * 2 * Math.PI) / sides;
      const lobe = Math.sin(Math.PI * f);
      const radial = width * (shoulder[g] * (1 - f) + shoulder[(g + 1) % groups] * f + 0.32 * lobe);
      const lift = 0.1 * Math.sin(angle * 2 + phase) + 0.065 * Math.sin(angle * 3 - 0.67);
      pos.push(
        Math.cos(angle) * radial + 0.14 * y,
        y + lift - sag[g] * lobe * width,
        Math.sin(angle) * radial - 0.13 * y,
      );
    }
  const end = pos.length / 3;
  pos.push(0.09, 0.78, -0.08);
  for (let i = 0; i < sides; i++) {
    const a = 1 + i,
      b = 1 + ((i + 1) % sides);
    idx.push(0, a, b);
    for (let j = 0; j < rings.length - 1; j++) {
      const u = a + j * sides,
        v = b + j * sides;
      idx.push(u, u + sides, v, v, u + sides, v + sides);
    }
    const last = (rings.length - 1) * sides;
    idx.push(a + last, end, b + last);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  cached.set(key, geometry);
  return geometry;
}

// An oak shoot carries several lobed leaves along a short, arched twig.
// The bases share a shadow; the free ends roll out over the edge of the bough.
const shoots = new Map<number, THREE.BufferGeometry>();
function shoot(variant: number): THREE.BufferGeometry {
  const old = shoots.get(variant);
  if (old) return old;
  const random = mulberry32(811 + 37 * variant);
  const pos: number[] = [],
    idx: number[] = [];
  for (let i = 0; i < 3; i++) {
    const start = i * 0.115,
      side = i % 2 ? 1 : -1;
    const angle = side * (0.4 + 0.65 * random());
    const length = 0.56 + random() * 0.38,
      width = 0.14 + 0.07 * random();
    const dx = Math.cos(angle),
      dz = Math.sin(angle);
    const base = pos.length / 3;
    const outline = [
      [0, 0, 0],
      [0.3, -0.73, 0.1],
      [0.54, -0.99, 0.12],
      [0.71, -0.75, 0.07],
      [1, 0, 0],
      [0.78, 0.62, 0.045],
      [0.51, 0.95, 0.11],
      [0.28, 0.53, 0.1],
      [0.52, 0, 0.17],
    ];
    for (const [t, lobe, fold] of outline) {
      const along = t * length,
        cross = lobe * width;
      pos.push(
        start + along * dx - cross * dz,
        0.04 + fold + Math.sin(t * 2.8) * 0.15 - t * t * 0.25 - i * 0.016,
        along * dz + cross * dx + side * 0.033,
      );
    }
    for (let j = 0; j < 8; j++) idx.push(base + j, base + 8, base + ((j + 1) % 8));
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setIndex(idx);
  geom.computeVertexNormals();
  shoots.set(variant, geom);
  return geom;
}

// A terminal fan has one arched shoulder with five smaller rounded leading
// lobes. Adjacent lobes share vertices all the way into the shaded underside.
function matureFan(variant: number): THREE.BufferGeometry {
  const key = 'mature-fan-' + variant;
  const previous = cached.get(key);
  if (previous) return previous;
  const random = mulberry32(6231+variant*89);
  const sag = Array.from({length:5},()=>.09+random()*.22);
  const points = [0,-.54,0], indices: number[] = [];
  const sides = 15;
  for (const [radius,height] of [[.72,-.34],[1,.02],[.77,.41]]) {
    for (let i=0; i<sides; i++) {
      const a = i*Math.PI*2/sides, lobe = i%3 ? 1 : 0;
      const reach = radius*(.83+.20*lobe+.11*Math.cos(a*2+.42*variant));
      const tip = lobe*sag[Math.floor(i/3)]*radius;
      points.push(Math.cos(a)*reach, height-tip+.12*Math.sin(a+.3*variant),Math.sin(a)*reach);
    }
  }
  const top=points.length/3;
  points.push(-.16,.7,.03);
  for (let i=0; i<sides; i++) {
    const a=1+i,b=1+(i+1)%sides;
    indices.push(0,a,b);
    for (let j=0; j<2; j++) {
      const u=a+j*sides,v=b+j*sides;
      indices.push(u,u+sides,v,v,u+sides,v+sides);
    }
    indices.push(a+2*sides,top,b+2*sides);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  cached.set(key,geom);
  return geom;
}

// Two folded leaves at the end of one twig. These small silhouettes also
// appear in the shadow pass, so each leaf uses only four triangles.
function fringe(variant: number): THREE.BufferGeometry {
  const key = 'old-fringe-' + variant;
  const previous = cached.get(key);
  if (previous) return previous;
  const points: number[] = [], indices: number[] = [];
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1, length = .74 + .15*Math.sin(variant+i);
    const base = points.length/3;
    for (const [t,w,y] of [[0,0,0],[.49,-.22,-.06],[1,0,-.27],[.58,.20,.02],[.54,0,.12]]) {
      points.push(t*length+i*.14,y,t*side*.27+w);
    }
    for (let j=0; j<4; j++) indices.push(base+j,base+4,base+(j+1)%4);
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(points,3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  cached.set(key,mesh);
  return mesh;
}

// Old forest oaks carry foliage out along fans of smaller limbs. Each fan
// has a shaded shoulder behind overlapping sprays and a ragged outer edge.
export function oldOakBough(
  g: Geo, x: number, y: number, z: number, radius: number, squash: number,
  yaw: number, seed: number, bottom: number, top: number, full: boolean, sway: [number, number],
): void {
  if (g.stamping) {
    // Three full boughs, one golden and two small ones stand for the 200 of the room, each tinted to its own green.
    const gold = top === 0xf0c85a, name = gold ? 'old bough gold' : full ? `old bough ${Math.abs(Math.round(seed)) % 3}` : `old fork ${Math.abs(Math.round(seed)) % 2}`;
    const [low, high] = gold ? [bottom, top] : full ? [0x4a8a3a, 0xa8cf5c] : [0x2d6344, 0x86a84d], of = new THREE.Color(bottom), up = new THREE.Color(top), a = new THREE.Color(low), b = new THREE.Color(high);
    const part = (x: number, y: number, p: number, q: number) => Math.min(1, (x + 2 * y) / (p + 2 * q)), tint = new THREE.Color(part(of.r, up.r, a.r, b.r), part(of.g, up.g, a.g, b.g), part(of.b, up.b, a.b, b.b));
    g.push().move(x, y, z).rot(0, yaw, 0).scale(radius, radius * squash, radius);
    g.stamp(name, tint, () => { const one = new Geo(); oldOakBough(one, 0, 0, 0, 1, 1, 0, gold ? 3 : +name.at(-1)! + 1, low, high, full, full ? [0.05, 0.22] : [0.07, 0.28]); return one.build(); });
    g.pop();
    return;
  }
  const random = mulberry32(seed * 29 + 6113);
  const pigment = new THREE.Color(top);
  const middle = pigment.clone().lerp(new THREE.Color(0x44783c), 0.52).getHex();
  const sun = pigment.lerp(new THREE.Color(0xc7d855), 0.34).getHex();
  const shade = new THREE.Color(bottom).lerp(new THREE.Color(0x174e44), 0.64).getHex();
  const count = full ? 6 : 4;
  g.push().move(x, y, z).rot(0, yaw, 0).scale(radius, radius * squash, radius);
  // The low fork gradually widens into the shared inner part of a bough.
  g.push().move(-0.08, -0.01, 0).scale(0.96, 1.02, 0.83);
  g.add(spray(seed % 8, 13), { color: shade, colorTop: middle, sway });
  g.pop();
  for (let i = 0; i < count; i++) {
    const angle = i * 2.39996 + 0.36 * random();
    const along = 0.48 + 0.26 * random();
    const cx = along * Math.cos(angle), cz = along * Math.sin(angle) * 0.82;
    const cy = -0.05 + 0.28 * Math.cos(angle + 0.7) + 0.32 * random();
    const span = 0.51 + 0.25 * random();
    g.push().move(cx, cy, cz).rot(0, -angle, 0).scale(span, span * 0.79, span * 0.78);
    g.add(matureFan((seed + 3 * i) % 8), { color: shade, colorTop: i % 3 === 1 ? sun : top, sway });
    // The underside trails beyond the last fork in clumps of small leaves.
    // Independent angles and heights break the outline from above and below.
    for (let j = 0; j < 4; j++) {
      const side = (j - 1.5) * 0.30;
      const lit = j === 1 && Math.cos(angle + 0.7) > -0.15;
      g.push().move(0.42 + 0.10*random(), lit ? 0.31 : -0.10, side)
        .rot(0, -side + 0.2*random(), lit ? 0.10 : -0.36 - 0.44*random())
        .scale(0.61 + 0.26*random(), 0.8, 0.78);
      g.add(fringe((seed + i + j) % 8), { color: lit ? middle : 0x174c42,
        colorTop: lit ? sun : 0x437c49, sway });
      g.pop();
    }
    g.pop();
  }
  g.pop();
}

// Sample the outside of the overlapping bough volumes from a point in the
// heart of the tree. This makes one continuous shadowed lower crown, with
// the shoulders of individual limbs still swelling through its surface.
function crownSurface(banks: number[][], wide: boolean, near: boolean): THREE.BufferGeometry {
  const origin = wide ? [-0.43, 6.52, 0.02] : [-0.22, 6.66, -0.05];
  const sides = near ? 24 : 14, rings = near ? 12 : 7;
  const points: number[] = [], faces: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const latitude = Math.PI * (i / rings - 0.5);
    for (let j = 0; j < sides; j++) {
      const azimuth = 2 * Math.PI * j / sides;
      const x = Math.cos(latitude) * Math.cos(azimuth), y = Math.sin(latitude);
      const z = Math.cos(latitude) * Math.sin(azimuth);
      let extent = 1;
      for (const [cx, cy, cz, w, d, h, turn] of banks) {
        const c = Math.cos(turn), t = Math.sin(turn);
        const ox = origin[0] - cx, oz = origin[2] - cz;
        const dx = (c*x-t*z)/w, dz = (t*x+c*z)/d, dy = y/(h*1.06);
        const px = (c*ox-t*oz)/w, pz = (t*ox+c*oz)/d, py = (origin[1]-cy)/(h*1.06);
        const aa = dx*dx+dy*dy+dz*dz, bb = dx*px+dy*py+dz*pz;
        const disc = bb*bb-aa*(px*px+py*py+pz*pz-1);
        if (disc > 0) extent = Math.max(extent, (Math.sqrt(disc)-bb)/aa);
      }
      const scallop = 0.09 * Math.cos(latitude) * Math.cos(7*azimuth + 2.8*latitude)
        + 0.06 * Math.cos(latitude) * Math.sin(11*azimuth-4*latitude);
      extent += scallop;
      points.push(origin[0]+extent*x, origin[1]+extent*y, origin[2]+extent*z);
      if (i < rings) {
        const a=i*sides+j, b=i*sides+(j+1)%sides;
        faces.push(a,a+sides,b, b,a+sides,b+sides);
      }
    }
  }
  const surface = new THREE.BufferGeometry();
  surface.setAttribute('position', new THREE.Float32BufferAttribute(points,3));
  surface.setIndex(faces);
  surface.computeVertexNormals();
  return surface;
}

// A group of terminal twigs swells into several overlapping, rounded heads.
// The low valleys
// between heads survive in the distant model as well as the near one.
function roundedLeafHead(variant: number): THREE.BufferGeometry {
  const key = 'pasture-head-' + variant;
  const previous = cached.get(key);
  if (previous) return previous;
  const r = mulberry32(9511 + variant * 127), phase = r() * Math.PI * 2;
  const buds: THREE.Vector3[] = [];
  for (let i=0; i<12; i++) {
    const a=phase+i*2.39996, y=-.75+i*1.50/11, r=Math.sqrt(1-y*y);
    buds.push(new THREE.Vector3(Math.cos(a)*r,y,Math.sin(a)*r));
  }
  const sides=12, rings=5;
  const pos:number[]=[], idx:number[]=[], norms:number[]=[], pigment:number[]=[];
  function skin(latitude:number,azimuth:number) {
    const c=Math.cos(latitude),x=c*Math.cos(azimuth),y=Math.sin(latitude),z=c*Math.sin(azimuth);
    let head=0, second=0;
    for(const bud of buds) {
      const d=x*bud.x+y*bud.y+z*bud.z;
      if(d>head){second=head;head=d;}else second=Math.max(second,d);
    }
    const bulge=.79+.24*THREE.MathUtils.smoothstep(head,.77,1)+.06*Math.cos(2*azimuth+phase)*c;
    const cleft=THREE.MathUtils.smoothstep(head-second,0,.15);
    return {p:new THREE.Vector3(x*bulge,y*bulge*.89+.07*x,z*bulge*.96),cleft};
  }
  for(let i=0;i<=rings;i++)for(let j=0;j<sides;j++){
    const lat=Math.PI*(i/rings-.5),a=phase+j*Math.PI*2/sides;
    const point=skin(lat,a),north=skin(lat+.014,a).p.sub(skin(lat-.014,a).p);
    const around=skin(lat,a+.014).p.sub(skin(lat,a-.014).p);
    const normal=i===0||i===rings?new THREE.Vector3(0,i===0?-1:1,0):north.cross(around).normalize();
    pos.push(...point.p.toArray());norms.push(...normal.toArray());
    const wash=.73+.27*point.cleft;
    pigment.push(wash,wash,Math.min(1,wash+.045*(1-point.cleft)));
    if(i<rings){
      const u=i*sides+j,v=i*sides+(j+1)%sides;
      idx.push(u,u+sides,v,v,u+sides,v+sides);
    }
  }
  const shell=new THREE.BufferGeometry();
  shell.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  shell.setAttribute('normal',new THREE.Float32BufferAttribute(norms,3));
  shell.setAttribute('color',new THREE.Float32BufferAttribute(pigment,3));
  shell.setIndex(idx);cached.set(key,shell);
  return shell;
}

// One small spray, rounded across its shoulder and tucked in beneath.
// The broad normals describe the whole leaf bunch across its scalloped contour.
function tipBunch(variant:number, distant=false):THREE.BufferGeometry {
  const key='twig-bunch-'+variant+'-'+distant,hit=cached.get(key);
  if(hit)return hit;
  const n=distant?7:12, pos:number[]=[], normals:number[]=[], colors:number[]=[], idx:number[]=[];
  const vertex=(x:number,y:number,z:number,k:number)=>{
    pos.push(x,y,z);
    const normal=new THREE.Vector3(x*.82,y*1.15,z*.92).normalize();
    normals.push(...normal.toArray());colors.push(k,k,Math.min(1,k+.025));
  };
  vertex(.07,-.63,-.05,.71);
  const rings = distant ? [[1,-.04],[.72,.46]] : [[.81,-.28],[1,.07],[.69,.50]];
  for(const [row,rise] of rings)for(let k=0;k<n;k++){
    const a=k*Math.PI*2/n+.31*variant;
    const r=row*(.94+.14*Math.cos(4*a+variant)+.048*Math.sin(3*a-.31*variant));
    vertex(Math.cos(a)*r,rise+.10*Math.sin(a+.6*variant)*row,Math.sin(a)*r*.91,.91+.09*Math.cos(2*a+variant));
  }
  const top=pos.length/3;vertex(-.12,.69,.08,1);
  for(let k=0;k<n;k++){
    const a=1+k,b=1+(k+1)%n;idx.push(0,a,b);
    for(let l=0;l<rings.length-1;l++){const q=a+l*n,v=b+l*n;idx.push(q,q+n,v,v,q+n,v+n);}
    const last=(rings.length-1)*n;idx.push(a+last,top,b+last);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(idx);cached.set(key,g);return g;
}

function pastureBough(g: Geo, seed: number, near: boolean, index: number): void {
  const random=mulberry32(seed*71+index*395),phase=random()*Math.PI*2;
  g.push().scale(.95,.88,.94);
  g.add(near ? roundedLeafHead((seed+index)%11) : tipBunch((seed+index)%9,true),{
    painted:true,color:0x315444,colorTop:0x799358,sway:[.22,.50],
  });
  g.pop();
  // Twigs project from the sides and the underside as well as the top.
  // Their tips overlap like scales along each limb, with gaps between limbs.
  const count=near?10:1;
  for(let j=0;j<count;j++) {
    const a=phase+j*2.39996, level=near?(j%4)/3:(j%3)/2;
    const lift=-.34+level*.89+.12*random(), reach=.79-.21*level+.13*random();
    const span=.32+.17*random();
    g.push().move(Math.cos(a)*reach,lift,Math.sin(a)*reach).rot(0,-a,0)
      .scale(span*(1.04+.14*random()),span*(.85+.20*random()),span);
    g.add(tipBunch((seed+4*index+j)%9,!near),{
      painted:true,color:level>.6?0x516e44:0x355b47,
      colorTop:level>.6?0xcac653:0x8ea75b,sway:[.30,.62],
    });
    g.pop();
  }
}

// Birch carries small bunches at the ends of light, upright branches.
export function birchBough(g:Geo,seed:number,near:boolean):void {
  const r=mulberry32(seed+912);
  const fans=[[0,5.3,0,1.19],[.93,4.78,.32,.86],[-.73,5.14,-.38,.88],
    [.08,4.60,-.84,.80],[.16,6.32,.1,1.05]];
  for(const [i,[x,y,z,radius]] of fans.entries()) {
    const turn=r()*Math.PI*2;
    if(i>0 && i<4) g.limb(.04,y-1.19,.03,x,y+.12,z,.082,.043,4,{color:0xbabcb2,colorTop:0xdbdaca});
    g.push().move(x,y,z).rot(0,turn,0).scale(radius,radius*.91,radius*.86);
    g.add(near ? roundedLeafHead((seed+i)%11) : tipBunch((seed+i)%9,true),{painted:true,color:0x4f7147,colorTop:0xaabc67,sway:[.26,.62]});
    for(let j=0;j<(near?3:0);j++) {
      const a=j*2.40+turn, span=.37+.12*r();
      g.push().move(Math.cos(a)*.65,.12+.41*r(),Math.sin(a)*.65).rot(0,a,0).scale(span,span*.87,span);
      g.add(tipBunch((i*3+j)%9),{painted:true,color:0x66874c,colorTop:0xb9c85f,sway:[.39,.73]});g.pop();
    }
    g.pop();
  }
}

export function oakCrown(g: Geo, seed: number, near: boolean, sheltered = false): void {
  const random = mulberry32(seed * 7 + 1721);
  const wide = seed % 2 === 1;
  const boughs = sheltered ? woodland : wide ? spreading : ascending;
  const bark = { color: 0x5c4630, colorTop: 0x7d6447, sway: [0, 0.15] as [number, number] };
  const sides = near ? 6 : 4;
  if (sheltered) {
    g.limb(-.10,2.85,.05,-1.62,5.65,-.76,.33,.17,sides,bark);
    if (near) {
      g.sweep([[.18,3,0,.31],[.67,4,.29,.25],[1.37,4.51,.62,.18],[2.07,5.54,.87,.13]],5,bark);
      g.limb(.17,3.2,0,.2,6,-1.2,.30,.18,5,bark);
    }
  } else if (wide) {
    g.sweep([[-0.08,2.53,0.08,0.39],[-0.69,3.51,0.32,0.34],[-1.65,4.03,0.44,0.26],
      [-2.43,4.53,0.46,0.19],[-2.91,5.62,0.73,0.09]], sides, bark);
    g.sweep([[-0.69,3.51,0.32,0.27],[-1.18,4.47,-0.24,0.21],[-1.10,5.38,-1.07,0.16],
      [-0.65,6.28,-1.74,0.08]], sides, bark);
    g.sweep([[0.17,3.45,-0.02,0.31],[0.89,4.43,0.05,0.25],[1.58,4.96,-0.15,0.18],
      [1.86,6.16,-0.43,0.09]], sides, bark);
    g.sweep([[0.89,4.43,0.05,0.18],[0.69,5.34,0.91,0.13],[0.54,6.52,1.32,0.08]], sides, bark);
  } else {
    g.sweep([[-0.09,2.60,0.08,0.38],[0.38,3.32,0.53,0.32],[1.37,3.88,0.94,0.24],
      [1.94,4.41,1.28,0.18],[2.02,5.62,1.48,0.10]], sides, bark);
    g.sweep([[0.18,3.47,-0.02,0.35],[-0.54,4.58,-0.32,0.30],[-1.35,5.44,-0.58,0.23],
      [-1.58,6.48,-0.76,0.16],[-1.27,7.85,-0.87,0.08]], sides, bark);
    g.sweep([[-0.54,4.58,-0.32,0.23],[-1.20,5.06,0.29,0.18],[-1.54,6.37,1.13,0.09]], sides, bark);
    g.sweep([[0.42,5.40,-0.39,0.17],[0.30,6.00,-1.18,0.12],[-0.11,7.03,-1.68,0.07]], sides, bark);
  }
  if (!sheltered) {
    // Each bank belongs to one of the scaffold limbs above. Their own shoulders
    // meet near the leader, leaving air beneath the lateral forks.
    for(const [i,[x,y,z,w,d,h,turn]] of boughs.entries()) {
      g.push().move(x,y,z).rot(0,turn,0).scale(w*1.06,h*1.10,d*1.06);
      pastureBough(g, seed, near, i);
      g.pop();
    }
    return;
  }
  const farWoodland = !near;
  if (farWoodland) {
    // Distant sprays merge in projection. Keep the shadowed inner shoulder
    // between the upper leader and the two lower, outward-growing limbs.
    // The lower edge stops inside those limbs, leaving their fork visible.
    g.push().move(0,6.55,0).scale(.96).move(0,-6.55,0);
    const shoulders = boughs.map(([x,y,z,w,d,h,turn]) => {
      const rise = (wide ? -x : z)*.13;
      return [x*.91,y+rise,z*.91,w*.91,d*.85,h*.88,turn];
    });
    g.add(crownSurface(shoulders,wide,false),{
      color:0x1b4b43,colorTop:0x819e53,sway:[.22,.54],
    });
  }
  for (const [i, [x, y, z, w, d, h, turn]] of boughs.entries()) {
    const phase = random() * Math.PI * 2;
    g.push().move(x, y, z).rot(0, turn, 0).scale(w, h, d);
    if (sheltered) {
      // Keep daylight between occupied branches instead of filling the
      // heart with the single canopy of an open-grown pasture oak.
      if (near) {
        g.push().scale(.89,.75,.88);
        g.add(spray((seed + i) % 8,14),{
          color:0x204e48,colorTop:0x658d45,sway:[.22,.54],
        });
        g.pop();
      }
      g.scale(.80,.76,.80);
    }
    // Stagger the outer groups above and below the limb, with shorter
    // sprays nesting in the grooves of the larger ones.
    const count = near ? 6 : 3;
    for (let j = 0; j < count; j++) {
      const angle = phase + j * 2.39996;
      const upper = farWoodland ? j === 0 : (i + j) % 3 === 0 || (!near && j === 0);
      const outer = upper ? 0.48 + 0.09 * Math.sin(angle) : 0.80 + 0.09 * Math.sin(angle * 3 + 0.3);
      const spread = upper ? 0.57 : 0.49 + 0.085 * Math.sin(angle * 2 + 1.7);
      const height = upper ? 0.76 + 0.06 * Math.cos(angle) : 0.24 + 0.28 * Math.sin(angle * 2 + 0.67);
      const bright = (j + i) % 4 !== 2;
      g.push()
        .move(Math.cos(angle) * outer, height, Math.sin(angle) * outer)
        .rot(0, -angle, 0)
        .scale(spread * 1.2, spread, spread * 1.07);
      g.add(spray((seed + j * 3 + i) % 8, near ? 9 : 5), {
        color: bright ? 0x356345 : 0x2a5441,
        colorTop: bright ? 0x98b850 : 0x769649,
        sway: [0.32, 0.64],
      });
      if (near && (i + j) % 3 !== 1) {
        g.push()
          .move(0.27, 0.32, -0.16)
          .rot(0, 0.28 * Math.sin(angle), 0.04)
          .scale(0.99, 1.18, 0.96);
        g.add(shoot((i + j) % 5), {
          color: 0x567b37,
          colorTop: bright ? 0xb6c849 : 0x92ae47,
          sway: [0.42, 0.71],
        });
        g.pop();
      }
      g.pop();
    }
    g.pop();
  }
  if (farWoodland) g.pop();
}

// A wrapping brush tile carries the smaller groups across the curved leaf
// surfaces. Its mip chain keeps the painted edges quiet beyond the near mesh.
export function oakLeafPigment(broad = false): THREE.DataTexture {
  const size = 128,
    pixels = new Uint8Array(size * size * 4),
    random = mulberry32(1672);
  for (let i = 0; i < pixels.length; i += 4) pixels[i + 3] = 255;
  for (let spray = 0; spray < (broad ? 78 : 52); spray++) {
    const x = random() * size,
      z = random() * size,
      direction = random() * Math.PI * 2;
    const count = 3 + Math.floor(random() * 4);
    const tone = 0.58 + 0.42 * random();
    for (let i = 0; i < count; i++) {
      const angle = direction + (i % 2 ? 1 : -1) * (0.29 + random() * 0.74);
      const dx = Math.cos(angle),
        dz = Math.sin(angle);
      const length = (broad ? 7.4 : 4.8) + 4.7 * random(),
        width = (broad ? 4.4 : 1.9) + 1.8 * random();
      const cx = x + i * 2.0 * Math.cos(direction),
        cz = z + i * 2.0 * Math.sin(direction);
      const reach = Math.ceil(length + width);
      for (let yy = Math.floor(cz - reach); yy <= cz + reach; yy++)
        for (let xx = Math.floor(cx - reach); xx <= cx + reach; xx++) {
          const px = xx + 0.5 - cx,
            pz = yy + 0.5 - cz;
          const along = (px * dx + pz * dz) / length;
          if (along <= 0 || along >= 1) continue;
          const across = (-px * dz + pz * dx) / width;
          const edge = Math.sin(along * Math.PI) ** (broad ? .55 : .78) * (0.83 + 0.17 * Math.cos(along * Math.PI * 5));
          const coverage = Math.min(1, Math.max(0, (edge - Math.abs(across)) * width));
          const j = 4 * (((yy + size) % size) * size + ((xx + size) % size));
          pixels[j] = Math.max(pixels[j], Math.round(255 * tone * coverage));
          pixels[j + 1] = Math.max(pixels[j + 1], Math.round(255 * coverage * (across < 0 ? 0.8 : 0.33)));
        }
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
