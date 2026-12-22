import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';
import { Geo } from '../art/geo.ts';

/** Broken slate emerging through a turf bank. Flat, distinct faces give the
 * warm lip and violet fracture plane different normals in real sunlight. */
export function fieldStone(): THREE.BufferGeometry {
  const g = new Geo();
  g.ico(1, 0, [0, 0.12, 0, -0.18, 0.27, 0.12, 1.36, 0.63, 0.90],
    { color: 0x686074, colorTop: 0xb4a58b, flat: true, lumpy: 0.15, seed: 913 });
  g.ico(0.57, 0, [0.74, 0.05, 0.47, 0.14, 2.0, 0.17, 1.18, 0.67, 0.80],
    { color: 0x726d79, colorTop: 0xb4a997, flat: true, lumpy: 0.17, seed: 214 });
  g.ico(0.38, 0, [-1.01, 0.02, -0.40, 0.1, -1.0, 0.13, 1.04, 0.62, 0.88],
    { color: 0x696778, colorTop: 0xaeac8c, flat: true });
  return g.build();
}

/** Near and distant clumps share a seed, stem endpoints and crown silhouette. */
export function fieldFlowers(spikes: boolean, distant = false): THREE.BufferGeometry {
  const pos: number[] = [], colors: number[] = [], sway: number[] = [], index: number[] = [];
  const headSpread: number[] = [];
  const ink = new THREE.Color(), random = mulberry32(spikes ? 321 : 217);
  function vertex(x: number, y: number, z: number, color: number) {
    pos.push(x, y, z);
    headSpread.push(0,0,0);
    ink.setHex(color, THREE.SRGBColorSpace);
    colors.push(ink.r, ink.g, ink.b);
    sway.push(Math.max(0, y) * 0.48);
    return sway.length - 1;
  }

  // A raised vein runs from the crown to a drooping, rounded leaf tip.
  // A second cross-section lets the margin bow away from the midrib.
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, dx = Math.cos(a), dz = Math.sin(a);
    const length = 0.31 + random() * 0.32, h = 0.10 + random() * 0.14;
    const leaf = (t: number, across: number, y: number, color: number) =>
      vertex(dx * length * t - dz * across, y, dz * length * t + dx * across, color);
    if (distant) {
      if (i % 2 === 0) {
        const base = leaf(0.04, 0, 0.008, 0x365741);
        leaf(0.49, -0.073, h, 0x739052);
        leaf(0.50, 0.064, h - 0.026, 0x526c43);
        leaf(1.0, 0, h * 0.62, 0x82994f);
        index.push(base,base+1,base+2,base+2,base+1,base+3);
      }
      continue;
    }
    const base = leaf(0.08, 0, 0.02, 0x365741);
    for (const [t, width, lift] of [[0.46, 0.065, h], [0.83, 0.043, h * 0.91]]) {
      leaf(t, -width, lift - 0.027, 0x62824c);
      leaf(t, 0, lift + 0.014, 0x869d5c);
      leaf(t, width, lift - 0.015, 0x52764b);
    }
    const tip = leaf(1, 0.008, h * 0.68, 0x779253);
    index.push(base,base+1,base+2,base,base+2,base+3,
      base+1,base+4,base+2,base+4,base+5,base+2,base+2,base+5,base+3,base+5,base+6,base+3,
      base+4,tip,base+5,base+5,tip,base+6);
  }

  function bell(x: number, y: number, z: number, bearing: number, r: number) {
    const dx = Math.cos(bearing), dz = Math.sin(bearing);
    // The tube points out and down. The lower lip flares; a recessed throat
    // closes the back without covering the dark opening in frontal views.
    const point = (along: number, across: number, lift: number, color: number) =>
      vertex(x + dx * (along * 0.74 + lift * 0.67) - dz * across,
        y - along * 0.67 + lift * 0.74,
        z + dz * (along * 0.74 + lift * 0.67) + dx * across, color);
    const n = distant ? 4 : 8;
    const neck = point(0, 0, 0, 0xa47db0);
    if (!distant) {
      for (let j=0; j<n; j++) {
        const a=2*Math.PI*j/n, cs=Math.cos(a), sn=Math.sin(a);
        point(r*0.44, cs*r*0.46, sn*r*0.46, sn>0 ? 0xba93c6 : 0x805890);
      }
    }
    const lip = neck + 1 + (distant ? 0 : n);
    for (let j = 0; j < n; j++) {
      const a = 2 * Math.PI * j / n;
      const cs = Math.cos(a), sn = Math.sin(a);
      const curl = j % 2 ? 0.94 : 1.08;
      point(r * (0.95 - sn * 0.18) * curl, cs * r * 0.63, sn * r * 0.64,
        sn > 0.1 ? 0xd0a6d9 : 0xb98bc5);
    }
    const throat = point(r * 0.43, 0, 0, 0x643f76);
    for (let j = 0; j < n; j++) {
      const a = lip + j, b = lip + (j + 1) % n;
      if (distant) index.push(neck,a,b);
      else index.push(neck,a-n,b-n,a-n,a,b,b-n,a-n,b);
      index.push(throat,b,a);
    }
  }

  const shoots = spikes ? 4 : 6;
  for (let i = 0; i < shoots; i++) {
    const a = i * 2.4 + random(), reach = 0.18 + random() * 0.48;
    const x = Math.cos(a) * reach, z = Math.sin(a) * reach;
    const h = (spikes ? 0.67 : 0.35) + random() * 0.38;
    const root = pos.length / 3;
    // A tapered triangular stalk retains width at the last bell in profile.
    for (const t of [0, 1]) {
      const thickness = t === 0 ? 0.016 : 0.010;
      for (let j=0; j<3; j++) {
        const angle = a + j*2*Math.PI/3;
        vertex(x*(0.14+0.86*t) + Math.cos(angle)*thickness, h*t,
          z*(0.14+0.86*t) + Math.sin(angle)*thickness, t ? 0x829057 : 0x557347);
      }
    }
    for (let j=0; j<(distant ? 1 : 3); j++) {
      const left=root+j, right=root+(j+1)%3;
      index.push(left,left+3,right+3,left,right+3,right);
    }
    if (spikes) {
      for (let k = 0; k < 4; k++) {
        if (distant && k === 3) continue;
        const t = 0.58 + k * 0.115;
        bell(x * (0.14 + 0.86*t), h*t, z * (0.14 + 0.86*t),
          a + k * 2.4, (0.129 - k * 0.013) * (distant ? 1.42 : 1));
      }
      // A dry, ridged capsule remains on one spent stalk in each clump.
      const spent = i === 2;
      if (distant && !spent) continue;
      const bud = vertex(x,h+(spent ? 0.066 : 0.034),z,spent ? 0xb4a779 : 0xb4a7b1);
      const foot = vertex(x,h-0.026,z,0x748152);
      for (let j = 0; j < 5; j++) {
        const b = a + j*2*Math.PI/5, w = spent ? 0.030 : 0.017;
        vertex(x+w*Math.cos(b),h+0.009,z+w*Math.sin(b),
          spent ? (j%2 ? 0xa29868 : 0x817849) : 0xa59a9b);
      }
      for (let j=0; j<5; j++) {
        const left = foot+1+j, right = foot+1+(j+1)%5;
        index.push(bud,left,right,foot,right,left);
      }
    } else {
      const r = 0.116 + random()*0.048, petals = 7;
      if (distant) {
        // A continuous scalloped corolla keeps its area as the gaps between
        // individual petals fall below a pixel. Tilt every disk about the stem.
        const center = vertex(x,h+0.030,z,0xe5ac45);
        const count = 10;
        for (let j=0; j<count; j++) {
          const b = a + j*2*Math.PI/count;
          const radius = r*(j%2 ? 0.78 : 1.24);
          const dx = Math.cos(b)*radius, dz = Math.sin(b)*radius;
          vertex(x+dx,h+0.018-0.45*dx+0.16*dz,z+dz,j%2 ? 0xddcfb8 : 0xfff5df);
        }
        for (let j=0; j<count; j++) index.push(center,center+1+(j+1)%count,center+1+j);
        continue;
      }
      const center = vertex(x,h+0.027,z,0xd6a13d), eye: number[] = [];
      for (let j=0;j<petals;j++) {
        const b=a+j*2*Math.PI/petals, dx=Math.cos(b), dz=Math.sin(b);
        const petal=(t:number,w:number,lift:number,color:number) => {
          const v = vertex(x+(dx*t-dz*w)*r,h+lift-t*dx*0.046,z+(dz*t+dx*w)*r,color);
          headSpread[3*v] = (dx*t*.27 - dz*w*.93)*r;
          headSpread[3*v+1] = lift*.30 - t*dx*.014;
          headSpread[3*v+2] = (dz*t*.27 + dx*w*.93)*r;
          return v;
        };
        const base=petal(0.27,0,0.012,0xe3bd63);
        petal(0.73,-0.21,0.013,0xeadfc7);
        petal(0.97,-0.12,0.024,0xfff1da);
        petal(0.98,0.11,0.026,0xfff7df);
        petal(0.74,0.21,0.014,0xe9deca);
        index.push(base,base+1,base+2,base,base+2,base+3,base,base+3,base+4);
        eye.push(base);
      }
      for(let j=0;j<petals;j++) index.push(center,eye[j],eye[(j+1)%petals]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aHeadSpread', new THREE.Float32BufferAttribute(headSpread, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function distantFieldFlowers(spikes: boolean): THREE.BufferGeometry {
  return fieldFlowers(spikes, true);
}
