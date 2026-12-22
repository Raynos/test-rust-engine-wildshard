// Botanical meshes and rainwater for the playable moss shrine.
import * as THREE from 'three';
import { Geo } from './geo.ts';
import { mulberry32 } from '../core/math.ts';
import { toon } from '../render/toon.ts';
import { G } from '../render/globals.ts';
import { veilBlend } from '../render/look.ts';
import type { Heights } from '../world/heights.ts';

/** Moss hugs the crown and then overhangs in deeper cushions at the damp
 * joints. Both faces have their own fringe where the water runs off. */
export function lintelMoss(g: Geo): void {
  const random = mulberry32(5621),
    pos: number[] = [],
    colors: number[] = [],
    index: number[] = [];
  const pigment = new THREE.Color(),
    shade = new THREE.Color(0x334f29),
    sun = new THREE.Color(0xb2c749);
  const vertex = (x: number, y: number, z: number, light: number) => {
    pos.push(x, y, z);
    pigment.copy(shade).lerp(sun, THREE.MathUtils.clamp(light, 0, 1));
    colors.push(pigment.r, pigment.g, pigment.b);
  };
  const hump = (x: number, center: number, width: number) => {
    const d = (x - center) / width;
    return Math.exp(-d * d);
  };
  function depth(x: number, front: boolean): number {
    const u = front ? x : -x + 0.23;
    const bank =
      0.36 * hump(u, -1.99, 0.21) +
      0.1 * hump(u, -1.35, 0.14) +
      0.24 * hump(u, -0.78, 0.36) +
      0.12 * hump(u, -0.58, 0.13) +
      0.13 * hump(u, 0.13, 0.15) +
      0.3 * hump(u, 0.92, 0.35) +
      0.17 * hump(u, 1.12, 0.12) +
      0.29 * hump(u, 2.02, 0.19);
    const scallop = 0.5 + 0.5 * Math.cos(49 * u + 1.7 * Math.sin(11 * u));
    return 0.047 + (front ? bank : 0.65 * bank) + (0.015 + 0.12 * bank) * scallop;
  }
  function crown(x: number, z: number): number {
    return 2.978 + 0.027 * Math.sin(x * 3.4 + 2.7 * z) + 0.018 * Math.cos(8.5 * x - 4 * z);
  }
  const n = 100,
    rows = 11;
  let last = 0;
  for (let i = 0; i <= n; i++) {
    const first = pos.length / 3;
    const x = (i / n - 0.5) * 4.12;
    const back = depth(x, false),
      front = depth(x, true);
    const retreat = 0.055 * Math.max(0, 1 - (2.06 - Math.abs(x)) / 0.15);
    const near = -0.242 - retreat + 0.005 * Math.sin(9 * x + 0.4),
      far = -1.553 + retreat + 0.005 * Math.cos(12 * x);
    for (const [row, [z, y, tone]] of [
      [far + 0.008, 2.89 - back, 0.015],
      [far - 0.012, 2.896 - back * 0.83 + 0.012 * Math.sin(x * 34), 0.08],
      [far - 0.019, 2.9 - back * (0.51 + 0.11 * Math.sin(x * 24)), 0.48],
      [far + 0.035, crown(x, far) - 0.035, 0.62],
      [far + 0.19, crown(x, far + 0.19) + 0.015, 0.77],
      [-0.91, crown(x, -0.91) + 0.042, 0.89],
      [near - 0.18, crown(x, near - 0.18) + 0.02, 0.82],
      [near - 0.017, crown(x, near) - 0.015, 0.72],
      [near + 0.024, 2.9 - front * (0.5 + 0.13 * Math.cos(x * 24)), 0.58],
      [near + 0.011, 2.896 - front * 0.8 + 0.013 * Math.cos(x * 37), 0.1],
      [near + 0.001, 2.89 - front, 0.012],
    ].entries()) {
      const edge = row === 0 || row === rows - 1;
      const value =
        tone + 0.075 * Math.sin(7 * x + 4 * row) + 0.065 * Math.cos(13 * x - 2 * row) + (random() - 0.5) * 0.055;
      vertex(x + (edge ? 0.012 * Math.sin(31 * x) : 0), y, z, value);
      if (i > 0 && row > 0) {
        const a = first + row,
          b = last + row;
        index.push(b - 1, b, a - 1, b, a, a - 1);
      }
    }
    // The blanket also turns over the two short ends of the supporting stone.
    if (i === 0 || i === n) {
      const top = first,
        bottom = pos.length / 3;
      for (let row = 0; row < rows; row++) {
        const at = (top + row) * 3,
          z = pos[at + 2],
          t = row / (rows - 1);
        vertex(
          x + Math.sign(x) * 0.009,
          Math.min(pos[at + 1], 2.87 - 0.047 * Math.sin(t * Math.PI) ** 2 - 0.019 * Math.cos(t * 11 + x) ** 2),
          z,
          0.09 + 0.14 * Math.sin(t * 7),
        );
        if (row > 0) {
          const a = top + row - 1,
            b = bottom + row - 1;
          if (i === 0) index.push(a, b, a + 1, a + 1, b, b + 1);
          else index.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    last = first;
  }
  // A folded pointed leaflet with a midrib and two light planes. The same
  // small shape forms upright shoots and the smaller tips of trailing fronds.
  function leaflet(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    w: number,
    light: number,
  ): void {
    const k = pos.length / 3,
      l = Math.hypot(dx, dz) || 1,
      sx = (-dz / l) * w,
      sz = (dx / l) * w;
    vertex(x, y, z, light - 0.26);
    vertex(x + dx * 0.46 + sx, y + dy * 0.49, z + dz * 0.46 + sz, light - 0.11);
    vertex(x + dx * 0.48, y + dy * 0.55 + 0.012, z + dz * 0.48 + 0.006, light);
    vertex(x + dx * 0.53 - sx, y + dy * 0.54, z + dz * 0.53 - sz, light + 0.05);
    vertex(x + dx, y + dy, z + dz, light + 0.1);
    index.push(k, k + 1, k + 2, k + 1, k + 4, k + 2, k + 2, k + 4, k + 3, k, k + 2, k + 3);
  }
  for (let i = 0; i < 118; i++) {
    const x = (random() - 0.5) * 4.04,
      z = -1.5 + random() * 1.2;
    const y = crown(x, z) + 0.026,
      angle = random() * Math.PI * 2;
    const length = 0.055 + random() * 0.075;
    for (let j = 0; j < 3; j++) {
      const a = angle + j * 2.17;
      leaflet(
        x,
        y,
        z,
        Math.cos(a) * length,
        0.024 + random() * 0.048,
        Math.sin(a) * length,
        0.024 + random() * 0.014,
        0.52 + random() * 0.43,
      );
    }
  }
  // Smaller fans tip over the face. Their layered lobes interrupt the
  // lip at different heights and leave a little of its shaded backing visible.
  function apron(along: number, side: number, width: number, length: number, end = false): void {
    const front = side > 0,
      k = pos.length / 3;
    const edge = end ? side * 2.078 : front ? -0.197 : -1.592;
    const top = end ? 2.949 + 0.015 * Math.sin(along * 11) : 2.91 - depth(along, front) * 0.19;
    const tip = (u: number, y: number, outward: number, tone: number) => {
      if (end) vertex(edge + side * outward, y, along - u, tone);
      else vertex(along + u, y, edge + side * outward, tone);
    };
    const skew = (random() - 0.5) * width,
      tone = 0.32 + random() * 0.28;
    tip(0, top + 0.018, -0.028, tone + 0.16);
    for (const [dx, down] of [
      [-1, 0.34],
      [-0.86, 0.66],
      [-0.48, 0.63],
      [-0.43, 0.89],
      [-0.05, 0.8],
      [0.18, 1],
      [0.45, 0.77],
      [0.8, 0.71],
      [1, 0.41],
    ]) {
      tip(
        width * dx + skew * down,
        top - length * down,
        0.012 * (1 - Math.abs(dx)),
        tone - 0.25 * down + 0.1 * Math.sin(dx * 6),
      );
    }
    for (let j = 1; j < 9; j++) {
      if (front) index.push(k, k + j, k + j + 1);
      else index.push(k, k + j + 1, k + j);
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 43; i++) {
      const x = -1.98 + i * 0.094 + (random() - 0.5) * 0.047,
        d = depth(x, side > 0);
      apron(x, side, 0.06 + random() * 0.06, d * (0.34 + random() * 0.41) + 0.04);
    }
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 16; j++) {
      const z = -1.48 + j * 0.077;
      const skirt = 0.14 + 0.17 * hump(z, -1.19, 0.16) + 0.11 * hump(z, -0.61, 0.2);
      apron(z, side, 0.074 + random() * 0.036, skirt * (0.88 + 0.24 * random()), true);
    }
  }
  function frond(x: number, y: number, z: number, height: number, side: number): void {
    const lean = (random() - 0.5) * 0.13,
      reach = height * 0.19;
    for (let j = 0; j < 7; j++) {
      const t = j / 7,
        hand = j % 2 ? 1 : -1;
      leaflet(
        x + lean * t,
        y - height * t,
        z + side * reach * t,
        lean / 7 + hand * (0.071 - 0.04 * t),
        -height * 0.26,
        side * (0.025 + 0.016 * (1 - t)),
        0.027 - 0.012 * t,
        0.43 + 0.14 * (1 - t),
      );
    }
  }
  for (const side of [-1, 1]) {
    for (const x of [-1.98, -0.78, -0.55, 0.14, 0.83, 1.12, 1.98]) {
      const h = depth(x, side > 0);
      frond(x, 2.92 - h * 0.59, side > 0 ? -0.226 : -1.56, h * (0.43 + random() * 0.29), side);
    }
  }
  // One small tuft roots in the exposed joint of the courtyard-side pier.
  for (let i = 0; i < 6; i++) {
    const a = i * 0.96;
    leaflet(
      1.42,
      1.741,
      -0.428,
      0.063 * Math.cos(a),
      -0.04 - 0.06 * Math.sin(a) ** 2,
      0.032 + 0.033 * Math.sin(a),
      0.028,
      0.43 + i * 0.036,
    );
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mesh.setIndex(index);
  mesh.computeVertexNormals();
  g.add(mesh, { painted: true });
  mesh.dispose();
}

const circle = Math.PI * 2;

function foldedBlade(): THREE.BufferGeometry {
  const positions: number[] = [],
    indices: number[] = [];
  for (let row = 0; row <= 5; row++) {
    const t = row / 5;
    const width = 0.008 + Math.pow(Math.sin(t * Math.PI), 0.73) * (1.2 - 0.38 * t);
    const y = 0.5 * Math.sin(t * Math.PI) - 0.25 * t;
    positions.push(-width, y, t, 0, y + 0.17 * width, t, width, y, t);
    if (row < 5) {
      for (let j = row * 3; j < row * 3 + 2; j++) indices.push(j, j + 3, j + 1, j + 1, j + 3, j + 4);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const blade = foldedBlade();

// A rolled leaf has a shaded reverse, turned margins, and a midrib that
// continues the petiole. The two blades grow in different vertical planes.
function spiritBlade(g: Geo, right: boolean): void {
  const side = right ? 1 : -1;
  const dx = right ? .81 : -.93, dz = right ? .59 : -.37;
  const length = right ? .36 : .30, spread = right ? .107 : .085;
  const root = [.074,1.024,.014];
  const vertices: number[] = [], colors: number[] = [], triangles: number[] = [];
  const rib: [number,number,number,number][] = [];
  const across = [-1,-.65,-.12,0,.12,.65,1];
  const n=10, cols=across.length, color=new THREE.Color();
  function surface(t: number, u: number, underside = false): [number,number,number] {
    const arc=Math.sin(t*Math.PI);
    const width=(.012+Math.pow(arc,.79)*(1.11-.26*t))*spread;
    const roll=(right ? -.62 : .24)-side*(.38*t-.08*arc);
    const lateral=u*width;
    const cx=root[0]+dx*length*t-dz*.025*arc;
    const cz=root[2]+dz*length*t+dx*.025*arc;
    const cy=root[1]+.047*arc-(right ? .133 : .145)*Math.pow(t,1.55);
    const keel=(1-Math.abs(u))*.022*arc;
    const edge=Math.pow(Math.abs(u),1.7)*width*(.26+.12*Math.sin(t*5.2));
    return [cx-dz*lateral*Math.cos(roll),cy+lateral*Math.sin(roll)+keel-edge
      -(underside ? .004+.005*arc : 0),cz+dx*lateral*Math.cos(roll)];
  }
  for (let face=0; face<2; face++) {
    for (let i=0; i<=n; i++) {
      const t=i/n;
      if (!face) rib.push([...surface(t,0),.012*(1-.92*t)]);
      for (const u of across) {
        vertices.push(...surface(t,u,face===1));
        color.setHex(face ? 0x8da548 : u*side>.05 ? 0x799637 : 0xc5d45e);
        if (!face && u===0) color.setHex(0xdedb80);
        if (face && u===0) color.setHex(0xc4cb68);
        colors.push(color.r,color.g,color.b);
      }
    }
  }
  const stride=(n+1)*cols;
  for (let i=0;i<n;i++) for (let j=0;j<cols-1;j++) {
    const a=i*cols+j, b=a+cols;
    triangles.push(a,a+1,b,b,a+1,b+1,
      a+stride,b+stride,a+1+stride,b+stride,b+1+stride,a+1+stride);
  }
  for (let i=0;i<n;i++) for (const j of [0,cols-1]) {
    const a=i*cols+j,b=a+cols;
    if(j===0) triangles.push(a,b,b+stride,a,b+stride,a+stride);
    else triangles.push(a,b+stride,b,a,a+stride,b+stride);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(triangles);
  geo.computeVertexNormals();
  g.add(geo,{painted:true});
  g.sweep(rib,5,{color:0xaac05b,colorTop:0xf1e89c});
  // Fine veins branch from the raised midrib and thin into the blade.
  for (let i=0;i<2;i++) for (const side of [-1,1]) {
    const t=.24+i*.23;
    const branch: [number,number,number,number][]=[];
    for (let j=0;j<4;j++) {
      const v=j/3, p=surface(t+.23*v,side*v*.83);
      branch.push([p[0],p[1]+.0015,p[2],.0038*(1-.86*v)]);
    }
    g.sweep(branch,4,{color:0xa9bb4d,colorTop:0xd4d781});
  }
  geo.dispose();
}

function spiritGirth(y: number): number {
  return 1-.20*y-.042*y*y;
}

export function mossSpirit(g: Geo, scale = 1): void {
  g.push().scale(scale);
  // The cream belly shares the body's curved silhouette and has three soft points.
  const body = new THREE.SphereGeometry(1, 24, 15);
  const pos = body.getAttribute('position');
  const skin: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    // Moss stays rich around the flanks and under the chin. The light
    // chartreuse crown rolls into this shaded side before the cream bib.
    const moss = (1-Math.max(0,z))*(.11+.10*(1-y)) + .06*(1-y*y);
    skin.push(1-moss*1.25,1-moss*.58,1-moss*.25);
    const girth = spiritGirth(y);
    pos.setXYZ(i, x * .399 * girth + .018*y, .39 + y*.385, z*.349*girth);
  }
  body.setAttribute('color',new THREE.Float32BufferAttribute(skin,3));
  body.computeVertexNormals();
  g.add(body, { color: 0x547b39, colorTop: 0xbacd6a, painted: true });
  body.dispose();

  // A conforming bib on the same pear-shaped surface gives the three points
  // their own outline, independent of the spacing of the body's triangles.
  const bibPos: number[] = [],
    bibIndex: number[] = [];
  const cols = 18,
    rows = 6;
  for (let row = 0; row <= rows; row++)
    for (let col = 0; col <= cols; col++) {
      const u = (col / cols - 0.5) * 2,
        t = row / rows;
      const top = -.11 + .084*Math.cos(u*Math.PI*3) - .23*Math.pow(Math.abs(u),4);
      const latitude = -1.38 + (top + 1.38) * t;
      const angle = u * (.87 + .15 * Math.sin(t * Math.PI)),
        y = Math.sin(latitude);
      const radius = Math.cos(latitude) * spiritGirth(y);
      bibPos.push(.403*radius*Math.sin(angle)+.018*y,.39+y*.386,.353*radius*Math.cos(angle));
      if (col < cols && row < rows) {
        const v = row * (cols + 1) + col;
        bibIndex.push(v, v + 1, v + cols + 1, v + 1, v + cols + 2, v + cols + 1);
      }
    }
  const bib = new THREE.BufferGeometry();
  bib.setAttribute('position', new THREE.Float32BufferAttribute(bibPos, 3));
  bib.setIndex(bibIndex);
  bib.computeVertexNormals();
  g.add(bib, { color: 0xd0bd88, colorTop: 0xf9e4b0 });
  bib.dispose();
  for (const side of [-1, 1]) {
    g.sphere(1, [side * 0.147, 0.482, 0.317, 0, side * 0.28, 0, 0.043, 0.046, 0.031], { color: 0x33231f }, 10, 7);
    g.sphere(0.012, [side * 0.147 - 0.011, 0.498, 0.34], { color: 0xfff4d9 }, 6, 4);
    g.sphere(1, [side * 0.249, 0.397, 0.269, 0, side * 0.57, 0, 0.049, 0.034, 0.023], { color: 0xf18680 }, 9, 5);
    g.sphere(1, [side * 0.169, 0.057, 0.056, 0, side * 0.17, 0, 0.088, 0.05, 0.102], { color: 0x648448 }, 9, 5);
    g.sphere(1, [side*.365,.316,.150,0,side*.38,side*.25,.067,.105,.065], { color: 0x739342, colorTop: 0xb2c957 }, 9, 6);
    g.limb(0, 0.416, 0.354, side * 0.029, 0.433, 0.350, 0.009, 0.006, 5, { color: 0x524733 });
  }
  g.sweep([[.013,.751,-.003,.037],[.025,.80,.003,.023],[.029,.874,.006,.016],
    [.044,.935,.010,.013],[.063,.995,.013,.012],[.074,1.024,.014,.011]],
    8,{color:0x647d30,colorTop:0xaab94a});
  spiritBlade(g,false);
  spiritBlade(g,true);
  g.pop();
}

// The broad peltate blade grows from an off-centre stalk. The same surface
// also places the rain splashes and runoff used by the shelter interaction.
const shelterRibs = [
  // direction, vein diameter relative to the midrib, reach, arc
  [0.03, 1.02, 0.97, -0.08],
  [0.77, 0.63, 0.88, 0.06],
  [1.52, 1.0, 0.98, -0.1],
  [2.32, 0.58, 0.79, 0.07],
  [3.06, 0.97, 0.93, 0.13],
  [3.91, 0.63, 0.85, -0.09],
  [4.64, 0.83, 0.92, 0.07],
  [5.49, 0.59, 0.8, -0.08],
];

function ribDirection(rib: number[], t: number): number {
  return rib[0] + rib[3] * Math.sin(Math.PI * t * 0.8) * t;
}

function bladeRidge(a: number, t: number): number {
  let ridge = 0;
  for (const rib of shelterRibs) {
    const angle = ribDirection(rib, t);
    ridge = Math.max(ridge, Math.exp((Math.cos(a - angle) - 1) * 58));
  }
  return ridge;
}

export function shelterSurface(a: number, t: number): [number, number, number] {
  const ridge = bladeRidge(a, t);
  const radius = t * (1 + 0.105 * ridge * t + 0.053 * Math.sin(3 * a + 0.22));
  const x = 0.16 + Math.cos(a) * radius * 1.34;
  const z = -0.12 + Math.sin(a) * radius * 0.98;
  const turn = t * t * (0.047 * Math.sin(3 * a + 0.37) + 0.028 * Math.cos(5 * a - 0.2));
  return [
    x,
    1.43 + 0.28 * Math.sin(Math.PI * t) - 0.055 * t - 0.12 * ridge * t * t + 0.17 * z + 0.05 * x + turn,
    z,
  ];
}

function shelterRunoff(): THREE.Mesh {
  const water = new Geo(), pool = new THREE.SphereGeometry(1, 9, 3, 0, circle, 0, Math.PI / 2);
  // A pool sits in the plane of the blade. Only its domed shoulder breaks
  // the surface. At the rolled margin it feeds a heavier, vertical drop.
  function poolAt(a: number, t: number, radius: number): void {
    const p = new THREE.Vector3(...shelterSurface(a, t));
    const tangent = new THREE.Vector3(...shelterSurface(a + .003, t)).sub(p).normalize();
    const radial = new THREE.Vector3(...shelterSurface(a, t - .003)).sub(p).negate();
    const normal = new THREE.Vector3().crossVectors(tangent, radial).normalize();
    const across = new THREE.Vector3().crossVectors(tangent, normal);
    const transform = new THREE.Matrix4().makeBasis(tangent, normal, across)
      .scale(new THREE.Vector3(radius * 1.32, radius * .57, radius))
      .setPosition(p.addScaledVector(normal, .001));
    water.add(pool, {}, transform);
  }
  // Water gathers at separate low tips. Small shoulders beside the two
  // fullest tips stay on the wet leaf while the lower lens hangs beneath it.
  for (const [index, offset, size, length] of [
    [0, 0, 1.04, .092], [2, 0, .68, .056], [4, 0, 1.02, .087],
    [4, .17, .65, .047], [5, 0, .72, .079], [7, 0, .81, .088],
  ]) {
    const angle = ribDirection(shelterRibs[index], 1) + offset;
    const [x, y, z] = shelterSurface(angle, 1);
    water.lathe([[0, -length], [.018 * size, -length * .91], [.030 * size, -length * .69],
      [.026 * size, -length * .45], [.010 * size, -length * .22], [.007 * size, .001]], 8,
      [x, y, z], {});
    poolAt(angle, .996, .029 * size);
    if (index === 0) poolAt(angle + .078, .975, .017 * size);
  }
  for (const [a, t, r] of [[.62, .93, .035], [.67, .90, .015], [2.53, .96, .034], [4.10, .86, .028]]) poolAt(a, t, r);
  pool.dispose();
  const material = new THREE.ShaderMaterial({
    uniforms: G, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 wp, wn;
      void main() {
        wp = (modelMatrix * vec4(position, 1.)).xyz;
        wn = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
      }`,
    fragmentShader: `uniform vec3 uCamPos, uSkyColor, uSunColor, uSunDir;
      varying vec3 wp, wn;
      void main() {
        vec3 N=normalize(wn), V=normalize(uCamPos-wp), R=reflect(-V,N);
        float edge=1.-max(dot(N,V),0.);
        vec3 opening=normalize(vec3(uSunDir.x*.66, .86, uSunDir.z*.66));
        float cloud=smoothstep(.77,.94,dot(R,opening));
        vec3 focus=normalize(vec3(-uSunDir.x*.69,-1.,-uSunDir.z*.69));
        float lower=smoothstep(.50,.77,dot(N,focus))*smoothstep(.13,.43,dot(N,V));
        float rim=smoothstep(.39,.78,edge)*(.23+.77*smoothstep(-.60,.36,R.y));
        float reflection=max(max(cloud,.94*lower),.73*rim);
        vec3 sky=uSkyColor*.85+uSunColor*.56;
        vec3 tint=mix(vec3(.041,.078,.035),sky*vec3(.52,.65,.62),smoothstep(-.30,.55,R.y));
        vec3 water=mix(tint,sky*vec3(.94,.98,.96),reflection);
        gl_FragColor=vec4(water,.23+.24*edge+.49*reflection);
      }`,
  });
  veilBlend(material, false);
  return new THREE.Mesh(water.build({ smooth: true }), material);
}

export function shelterLeaf(): THREE.Mesh {
  const rings = 13,
    sectors = 96;
  const positions: number[] = [],
    fields: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const deep = new THREE.Color(0x305427),
    fresh = new THREE.Color(0x7f9b39),
    pigment = new THREE.Color();
  function bladePoint(a: number, t: number, folded = false) {
    const p = shelterSurface(a, t),
      ridge = bladeRidge(a, t);
    const swale = 0.5 + 0.5 * Math.sin(3 * a + 0.4 + 2.2 * t);
    // Turn the tissue back under its existing edge. Runoff and the game's
    // splash sampler still meet the same top surface.
    if (folded) {
      const turn = .016 + .022 * swale;
      p[0] -= Math.cos(a) * turn;
      p[1] -= .008 + .009 * ridge;
      p[2] -= Math.sin(a) * turn;
    }
    positions.push(...p);
    fields.push(folded ? 1.07 : t, ridge, swale);
    pigment
      .copy(deep)
      .lerp(fresh, 0.2 + 0.35 * t + 0.12 * swale + 0.1 * Math.sin(Math.PI * t) - 0.14 * ridge * t);
    colors.push(pigment.r, pigment.g, pigment.b);
  }
  bladePoint(0, 0);
  for (let ring = 1; ring <= rings + 1; ring++)
    for (let s = 0; s < sectors; s++) {
      const t = ring < rings - 1 ? ring / (rings - 1) : ring === rings - 1 ? .966 : 1;
      bladePoint((circle * s) / sectors, t, ring > rings);
      const a = 1 + (ring - 1) * sectors + s,
        b = 1 + (ring - 1) * sectors + ((s + 1) % sectors);
      if (ring === 1) indices.push(0, b, a);
      else indices.push(a - sectors, b, a, b - sectors, b, a - sectors);
    }
  const canopy = new THREE.BufferGeometry();
  canopy.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  canopy.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  canopy.setAttribute('aBladeField', new THREE.Float32BufferAttribute(fields, 3));
  canopy.setIndex(indices);
  canopy.computeVertexNormals();
  const leafMaterial = toon({ vertexColors: true, side: THREE.DoubleSide, rim: 0.04 });
  leafMaterial.defines.ALIVE = '';
  // The leaf turns with the player. Its ribs stay in blade space while the
  // illuminated margin follows the real sun around the world.
  const varyings = 'varying vec3 leafField; varying vec3 leafRay; varying vec2 leafPatch;\n';
  leafMaterial.vertexShader =
    'attribute vec3 aBladeField;\n' +
    varyings +
    leafMaterial.vertexShader.replace(
      'vWp = wp.xyz;',
      `
    leafField=aBladeField;
    leafRay=mat3(modelMatrix)*vec3(position.x-.16,0.,position.z+.12);
    leafPatch=position.xz;
    vWp=wp.xyz;`,
    );
  leafMaterial.fragmentShader =
    varyings +
    leafMaterial.fragmentShader.replace(
      'gl_FragColor =',
      `
    float t=leafField.x, rib=leafField.y;
    float fleck=texture2D(uNoiseTex,leafPatch*.43).g;
    float towardsSun=dot(normalize(leafRay.xz+vec2(.0001)),normalize(uSunDir.xz+vec2(.0001)));
    float facing=smoothstep(-.30,.60,towardsSun+.32*(leafField.z-.5));
    float tissue=.32*leafField.z+.21*(1.-rib)+.20*fleck+.27*facing;
    float window=smoothstep(.793,.887,t+.25*(tissue-.48))*(.20+.80*facing);
    float reflected=smoothstep(.635,.669,t*.60+.32*tissue+.10*leafField.z);
    // A sliver of thinner tissue turns into the sky at the lip. The
    // broad green border stays in shade between these short wet shoulders.
    float edgeLight=smoothstep(.38,.68,.39*leafField.z+.23*fleck+.35*facing+.20*rib);
    float shoulder=smoothstep(.964,.997,t)*(1.-smoothstep(1.008,1.069,t));
    float rim=shoulder*(.14+.86*edgeLight)*(.63+.37*facing);
    vec3 sky=uSkyColor*.54+uSunColor*.46;
    if(!gl_FrontFacing){
      // Thick cool tissue cuts most transmission. Small thin sectors can
      // glow near the edge without brightening the entire underside.
      col*=vec3(.59,.76,.65)*(.88+.21*leafField.z);
      col+=sky*vec3(.021,.040,.014)*(.53+.47*fleck);
      col+=sky*vec3(.25,.28,.054)*window*(1.-.65*rib);
      col+=sky*vec3(.062,.085,.031)*reflected;
    }else{
      col*=vec3(.86,.99,.82)*(.83+.26*tissue);
      float midrib=pow(rib,7.)*smoothstep(.12,.28,t)*(1.-smoothstep(.73,.96,t));
      col*=1.-.19*rib*smoothstep(.10,.38,t);
      col+=sky*vec3(.043,.063,.020)*midrib*(.42+.58*facing);
      float raised=smoothstep(.33,.72,facing+.27*leafField.z+.15*fleck-.16*rib);
      col+=sky*vec3(.096,.125,.034)*raised*smoothstep(.24,.86,t);
      vec3 view=normalize(uCamPos-vWp);
      float wet=pow(max(0.,dot(reflect(-uSunDir,N),view)),30.);
      col+=sky*vec3(.18,.22,.19)*wet*smoothstep(.45,.74,fleck);
    }
    col+=sky*vec3(.72,.61,.21)*rim;
    float film=smoothstep(.987,.999,t)*(1.-smoothstep(1.002,1.039,t));
    col+=sky*vec3(.31,.36,.23)*film*smoothstep(.41,.76,edgeLight*rib);
    gl_FragColor =`,
    );
  const bladeMesh = new THREE.Mesh(canopy, leafMaterial);
  bladeMesh.castShadow = true;
  const frame = new Geo();
  frame.sweep(
    [
      [-0.012, -0.21, 0, 0.019],
      [0, 0, 0, 0.029],
      [0.044, 0.49, -0.04, 0.03],
      [0.071, 0.87, -0.071, 0.027],
      [...shelterSurface(0, 0), 0.039],
    ],
    8,
    { color: 0x647a30, colorTop: 0x8aa03d },
  );

  for (const [i, rib] of shelterRibs.entries()) {
    const weight = rib[1],
      end = rib[2],
      start = i % 2 ? 0.19 : 0;
    const path: [number, number, number, number][] = [];
    function veinPoint(a: number, t: number, r: number): [number, number, number, number] {
      const [x, y, z] = shelterSurface(a, t);
      return [x, y - 0.011 - r * 0.28, z, r];
    }
    const veinDirection = (t: number): number => {
      const angle = ribDirection(rib, t);
      if (i % 2 === 0) return angle;
      const parent = ribDirection(shelterRibs[i - 1], t);
      const bend = Math.min(1, (t - start) / 0.35);
      return parent + (angle - parent) * bend * bend * (3 - 2 * bend);
    };
    for (let j = 0; j <= 10; j++) {
      const t = start + ((end - start) * j) / 10;
      const r = 0.0016 + 0.02 * weight * Math.pow(1 - j / 10, 1.22);
      path.push(veinPoint(veinDirection(t), t, r));
    }
    frame.sweep(
      path,
      6,
      { color: weight > 0.8 ? 0x647d34 : 0x4c692f, colorTop: weight > 0.8 ? 0x839340 : 0x70863a },
      0.73,
    );
    const nodes = i % 2 ? [0.44, 0.66] : [0.29, 0.49, 0.68];
    for (const [k, t] of nodes.entries()) {
      const side = (k + i) % 2 ? 1 : -1,
        spread = 0.22 + 0.06 * Math.cos(i + k);
      const reach = (0.24 + 0.046 * Math.sin(i * 2 + k)) * (1 - 0.33 * t);
      const fork: [number, number, number, number][] = [];
      for (let j = 0; j <= 5; j++) {
        const f = j / 5,
          radial = t + reach * f;
        const angle = veinDirection(radial) + side * spread * Math.sin(f * 1.27);
        fork.push(veinPoint(angle, radial, 0.0012 + 0.0068 * weight * (1 - f)));
      }
      frame.sweep(fork, 4, { color: 0x526e31, colorTop: 0x78883b }, 0.68);
    }
  }
  const mesh = new THREE.Mesh(
    frame.build({ smooth: true }),
    toon({ vertexColors: true, side: THREE.DoubleSide }),
  );
  mesh.add(bladeMesh, shelterRunoff());
  mesh.castShadow = true;
  return mesh;
}

/** A hanging corolla with a hood, a lower landing lip and a recessed throat. */
function foxgloveBell(violet: boolean): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const petal = new THREE.Color(violet ? 0x8550bc : 0xba438f);
  const rim = new THREE.Color(violet ? 0xd9b6ed : 0xf5afce);
  const throat = new THREE.Color(violet ? 0xa65b76 : 0xb06669);
  const pigment = new THREE.Color();
  const sides = 8;
  // Radius, height and reach from the pedicel. The last two rings turn
  // back inside the mouth, so its depth and light change with the view.
  const rings = [
    [0.012, 0.000, 0.000], [0.036, -0.005, 0.032], [0.051, -0.029, 0.075],
    [0.071, -0.078, 0.126], [0.063, -0.077, 0.122], [0.035, -0.045, 0.085],
  ];
  for (let row = 0; row < rings.length; row++) {
    const [radius, height, reach] = rings[row];
    for (let j = 0; j < sides; j++) {
      const angle = circle * j / sides;
      const x = Math.cos(angle), up = Math.sin(angle);
      const lip = row === 3 || row === 4;
      const lobe = lip ? 0.87 + 0.13 * Math.cos(4 * angle) : 1;
      const landing = lip ? Math.max(-up, 0) ** 2 : 0;
      positions.push(radius * lobe * x, height + radius * up * 0.72 - landing * 0.014,
        reach + radius * up * 0.62 + landing * 0.049);
      pigment.copy(petal);
      if (lip) pigment.lerp(rim, row === 4 ? 0.94 : 0.39 + 0.27 * landing);
      else if (row === 5) pigment.copy(throat).multiplyScalar(j % 3 === 1 ? 0.55 : 1);
      else pigment.multiplyScalar(0.75 + row * 0.12 + 0.09 * up);
      colors.push(pigment.r, pigment.g, pigment.b);
      if (row > 0) {
        const k = row * sides, next = (j + 1) % sides;
        indices.push(k - sides + j, k - sides + next, k + j, k - sides + next, k + next, k + j);
      }
    }
  }
  const center = positions.length / 3;
  positions.push(0, -0.034, 0.064);
  pigment.setHex(0x79454e);
  colors.push(pigment.r, pigment.g, pigment.b);
  for (let j = 0; j < sides; j++) {
    const k = center - sides;
    indices.push(k + j, k + (j + 1) % sides, center);
  }
  const bell = new THREE.BufferGeometry();
  bell.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  bell.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  bell.setIndex(indices);
  bell.computeVertexNormals();
  return bell;
}

const pinkBell = foxgloveBell(false), violetBell = foxgloveBell(true);

function foxglove(g: Geo, height: number, bell: THREE.BufferGeometry, rand: () => number): void {
  const lean = 0.12 * height;
  g.limb(0, 0, 0, lean, height, 0, 0.016, 0.006, 5, { color: 0x49723e });
  for (let i = 0; i < 6; i++) {
    const t = 0.38 + i * 0.104, reach = 0.072 - i * 0.006;
    g.push().move(lean * t, height * t, 0).rot(0, i * 2.12, 0);
    g.limb(0, 0, 0, 0, 0.025, reach, 0.011, 0.009, 4, { color: 0x628942 });
    g.move(0, 0.025, reach).rot(0.08 * i, 0, 0.24 * (rand() - 0.5)).scale(1.16 - i * 0.113);
    g.add(bell, { painted: true });
    g.pop();
  }
}

function flowers(g: Geo, rand: () => number, daisy: boolean): void {
  const h = (daisy ? 0.30 : 0.45) + rand() * 0.31;
  const petal = rand() < 0.22 ? 0xa99bdb : 0xffedd9;
  for (let i = 0; i < 5; i++) {
    const s = 0.16 + rand() * 0.12;
    g.push()
      .rot(-0.48 - rand() * 0.46, i * 2.4, 0)
      .scale(s * 0.28, s * 0.79, s);
    g.add(blade, { color: 0x487d40, colorTop: 0x89a749, sway: [0, 0.3] });
    g.pop();
  }
  if (!daisy) {
    foxglove(g, h, rand() > 0.45 ? pinkBell : violetBell, rand);
    return;
  }
  g.limb(0, 0, 0, 0.04, h, 0.01, 0.012, 0.007, 5, { color: 0x567b39 });
  g.push()
    .move(0.04, h, 0.01)
    .rot(0.29, rand() * circle, -0.14);
  for (let i = 0; i < 8; i++) {
    g.push()
      .rot(0, (i * circle) / 8, 0)
      .scale(0.026, 0.035, 0.104);
    g.add(blade, { color: petal, colorTop: 0xfff8e7 });
    g.pop();
  }
  g.sphere(1, [0, 0.014, 0, 0, 0, 0, 0.035, 0.025, 0.035], { color: 0xe9ad38 }, 7, 4);
  g.pop();
}

export function shrinePlanting(heights: Heights, spirit: THREE.Vector3): THREE.Mesh {
  const g = new Geo(),
    rand = mulberry32(0x3712);
  // Keep a lane open from the spirit to the pond. Plant in drifts along the
  // two banks rather than distributing the same mixed flowers everywhere.
  const forward = Math.atan2(-spirit.x, -spirit.z);
  for (const side of [-1, 1])
    for (let bed = 0; bed < 5; bed++) {
      const along = -4.0 + bed * 1.7,
        across = side * (1.76 + rand() * 1.05);
      const cx = spirit.x + Math.sin(forward) * along + Math.cos(forward) * across;
      const cz = spirit.z + Math.cos(forward) * along - Math.sin(forward) * across;
      for (let i = 0; i < 5; i++) {
        const x = cx + (rand() - 0.5) * 1.35,
          z = cz + (rand() - 0.5) * 1.4;
        g.push()
          .move(x - spirit.x, heights.h(x, z) - spirit.y, z - spirit.z)
          .rot(0, rand() * circle, 0)
          .scale(0.72 + rand() * 0.45);
        flowers(g, rand, bed % 3 !== 0);
        g.pop();
      }
    }
  // Curved sedge blades have one shaded side and one sunlit side. Set their
  // roots in loose tussocks, leaving damp hollows between them.
  const ribbon = new THREE.BufferGeometry();
  ribbon.setAttribute('position', new THREE.Float32BufferAttribute([
    -.055,0,0, 0,0,.018, .055,0,0,
    -.049,.42,.13, 0,.44,.16, .047,.42,.13,
    -.032,.70,.34, 0,.71,.36, .030,.70,.34, 0,.84,.63
  ], 3));
  ribbon.setIndex([0,1,3,3,1,4,1,2,4,4,2,5,3,4,6,6,4,7,4,5,7,7,5,8,6,7,9,7,8,9]);
  ribbon.computeVertexNormals();
  const moss = [0x839740, 0xb1b957, 0x70994e, 0x678b41, 0x9eaf46];
  for (let i = 0; i < 285; i++) {
    const along = rand()*9-4.2, across = (rand()-.5)*12;
    if (Math.abs(across+.32) < 1.06 && along > -.7 && along < 2.8) continue;
    const x = spirit.x + Math.sin(forward)*along + Math.cos(forward)*across;
    const z = spirit.z + Math.cos(forward)*along - Math.sin(forward)*across;
    const size = .24 + rand()*.52, tip = moss[Math.floor(rand()*moss.length)];
    g.push().move(x-spirit.x, heights.h(x,z)-spirit.y-.015, z-spirit.z);
    for (let j=0; j<8; j++) {
      g.push().rot(rand()*.25-.12, j*2.4+rand(), 0).scale(size*(.62+rand()*.4),size*(.54+rand()*.55),size);
      g.add(ribbon, { color:0x34552d, colorTop:tip, sway:[0,.55] });
      g.pop();
    }
    g.pop();
  }
  ribbon.dispose();
  const mesh = new THREE.Mesh(g.build(), toon({ vertexColors: true, side: THREE.DoubleSide, wind: 0.045 }));
  mesh.position.copy(spirit);
  return mesh;
}

/** A single wet-ground draw with world-space reflected sky and expanding rings.
 * The rims follow the same height samples as the playable ground. */
export function shrinePuddles(heights: Heights, spirit: THREE.Vector3) {
  const pos: number[] = [],
    indices: number[] = [],
    rim: number[] = [];
  const rand = mulberry32(8962);
  const span = 25, pixels = 128, soil = new Uint8Array(pixels * pixels);
  for (let patch = 0; patch < 21; patch++) {
    const a = rand() * circle,
      dist = 2.1 + rand() * 7.7;
    const cx = spirit.x + (patch < 4 ? [0.1, 2.8, 5.6, 1.9][patch] : Math.cos(a) * dist),
      cz = spirit.z + (patch < 4 ? [1.1, 2.2, 4.9, 5.2][patch] : Math.sin(a) * dist);
    if (patch >= 4 && heights.slope(cx, cz) > 0.14) continue;
    const base = pos.length / 3,
      rx = (0.48 + rand() * 1.08) * (patch < 4 ? 1.36 : 1),
      rz = (0.26 + rand() * 0.48) * (patch < 4 ? 1.48 : 1);
    const phase = rand() * circle;
    // Draw the same irregular shoreline into a small local soil map. Grass
    // thins in each depression as it fills, leaving the reflected bank visible.
    const px = (cx - spirit.x) * pixels / span + pixels / 2 - 0.5;
    const pz = (cz - spirit.z) * pixels / span + pixels / 2 - 0.5;
    const ex = rx * pixels / span, ez = rz * pixels / span;
    for (let iz = Math.max(0, Math.floor(pz - 1.25 * ez)); iz <= Math.min(pixels - 1, Math.ceil(pz + 1.25 * ez)); iz++) {
      for (let ix = Math.max(0, Math.floor(px - 1.25 * ex)); ix <= Math.min(pixels - 1, Math.ceil(px + 1.25 * ex)); ix++) {
        const x = (ix - px) / ex, z = (iz - pz) / ez, th = Math.atan2(z, x);
        const edge = 1 + 0.14 * Math.cos(th * 3 + phase) + 0.09 * Math.sin(th * 5);
        const cover = Math.min(1, Math.max(0, (edge - Math.hypot(x, z)) / 0.24));
        soil[iz * pixels + ix] = Math.max(soil[iz * pixels + ix], Math.round(255 * cover));
      }
    }
    for (let ring = 0; ring <= 2; ring++)
      for (let i = 0; i < 14; i++) {
        const th = (i * circle) / 14,
          t = ring / 2;
        const d = t * (1 + 0.14 * Math.cos(th * 3 + phase) + 0.09 * Math.sin(th * 5));
        const x = cx + rx * d * Math.cos(th),
          z = cz + rz * d * Math.sin(th);
        pos.push(x - spirit.x, heights.h(x, z) - spirit.y + 0.032, z - spirit.z);
        rim.push(1 - t);
        if (ring > 0) {
          const p = base + ring * 14 + i,
            q = base + ring * 14 + ((i + 1) % 14);
          indices.push(p - 14, q, p, q - 14, q, p - 14);
        }
      }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('rim', new THREE.Float32BufferAttribute(rim, 1));
  geo.setIndex(indices);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...G,
      uReflection: { value: null }, uReflectedCamera: { value: new THREE.Matrix4() }, uReflectHeight: { value: -1e5 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `attribute float rim; varying float shore; varying vec3 wp; void main(){shore=rim; wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: `varying vec3 wp; varying float shore;uniform float uTime;uniform vec4 uFog;uniform vec3 uSkyColor,uSunColor,uCamPos;uniform sampler2D uNoiseTex;
    uniform sampler2D uReflection; uniform mat4 uReflectedCamera; uniform float uReflectHeight;
    void main(){
      vec2 field=wp.xz*2.6;
      float seed=texture2D(uNoiseTex,(floor(field)+.5)/69.).r;
      vec2 p=fract(field)-.5+vec2(sin(seed*34.),cos(seed*21.))*.13;
      float age=fract(uTime*.9+seed*9.);
      float d=length(p)-age*.40;
      float ring=(1.-smoothstep(.009,.035,abs(d)))*(1.-age)*smoothstep(0.,.06,age);
      float grazing=1.-abs(normalize(uCamPos-wp).y);
      float fleck=texture2D(uNoiseTex,wp.xz*vec2(.043,.17)+vec2(uTime*.004,0.)).g;
      vec3 cloudySky=mix(uSkyColor,vec3(dot(uSkyColor,vec3(.21,.72,.07))),.57);
      vec3 water=mix(vec3(.037,.057,.049),cloudySky*(.40+grazing*.58),smoothstep(.32,.72,fleck));
      vec3 reflected=reflect(normalize(wp-uCamPos),vec3(0.,1.,0.));
      float skyBreak=texture2D(uNoiseTex,reflected.xz*.34 + wp.xz*.014).b;
      water*=.72+.46*smoothstep(.35,.64,skyBreak);
      if (abs(wp.y - uReflectHeight) < 0.8) {
        vec2 ripple = p / max(length(p), 0.01) * cos(d * 92.0) * (1.0 - age) * exp(-abs(d)*21.0);
        vec4 projected = uReflectedCamera * vec4(wp + vec3(ripple.x, 0.0, ripple.y) * 0.048, 1.0);
        vec2 uv = projected.xy / max(projected.w, 0.001) * 0.5 + 0.5;
        vec2 border = min(uv, 1.0 - uv);
        float edge = smoothstep(0.0, 0.035, min(border.x, border.y)) * step(0.001, projected.w);
        float strength = edge * (0.31 + 0.50 * grazing * grazing) *
          (1.0 - smoothstep(0.24, 0.80, abs(wp.y - uReflectHeight)));
        vec3 reflectedBank = texture2D(uReflection, clamp(uv, 0.0, 1.0)).rgb;
        water = mix(water, reflectedBank * vec3(0.81, 0.94, 1.0), strength);
      }
      water+=ring*(uSkyColor*1.1+uSunColor*.35);
      gl_FragColor=vec4(water,smoothstep(.02,.27,uFog.w)*smoothstep(.015,.42,shore+(.5-fleck)*.18)*(.50+grazing*.30));}`,
  });
  veilBlend(mat, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(spirit);
  mesh.renderOrder = 1;
  const wetSoil = new THREE.DataTexture(soil, pixels, pixels, THREE.RedFormat);
  wetSoil.minFilter = wetSoil.magFilter = THREE.LinearFilter;
  wetSoil.needsUpdate = true;
  return { mesh, wetSoil, span };
}

/** Fine rain on the shrine clearing and the hillside behind it. Place each
 * column above its own ground elevation so the far shower clears the ridge. */
export function shrineRain(heights: Heights, spirit: THREE.Vector3): THREE.Mesh {
  const positions: number[] = [], corners: number[] = [], seeds: number[] = [], indices: number[] = [];
  const rand = mulberry32(37510);
  for (let i = 0; i < 5200; i++) {
    const span = i < 4000 ? 64 : 108;
    const x = (rand() - .5) * span, z = (rand() - .5) * span, seed = rand();
    const y = heights.h(spirit.x + x, spirit.z + z) - spirit.y;
    for (let corner = 0; corner < 4; corner++) {
      positions.push(x, y, z);
      seeds.push(seed);
    }
    corners.push(-1, 0, 1, 0, -1, 1, 1, 1);
    const v = i * 4;
    indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('corner', new THREE.Float32BufferAttribute(corners, 2));
  geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  geometry.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    uniforms: G,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `attribute vec2 corner; attribute float seed;
      uniform float uTime; varying vec2 uvRain; varying float opacity;
      void main() {
        float h=mod(seed*17.-uTime*(12.+5.*seed),17.);
        vec3 p=position; p.y+=h-.20; p.x-=h*.089;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        float distanceFade=smoothstep(2.3,7.,-eye.z)*(1.-smoothstep(43.,78.,-eye.z));
        opacity=distanceFade*(.36+.51*seed)*smoothstep(.0,1.0,h)*(1.-smoothstep(15.7,17.,h));
        eye=modelViewMatrix*vec4(p+corner.y*vec3(-.065,.62+.50*seed,-.018),1.);
        eye.x+=corner.x*max(.006,-eye.z*.00058);
        gl_Position=projectionMatrix*eye; uvRain=corner;
      }`,
    fragmentShader: `uniform vec4 uFog; uniform vec3 uSkyColor;
      varying vec2 uvRain; varying float opacity;
      void main(){
        float edge=1.-abs(uvRain.x), tip=1.-abs(uvRain.y*2.-1.);
        gl_FragColor=vec4(mix(uSkyColor,vec3(.68,.80,.85),.72),uFog.w*opacity*clamp(edge,0.,1.)*smoothstep(0.,.65,tip));
      }`,
  });
  veilBlend(material, false);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 2;
  return mesh;
}
