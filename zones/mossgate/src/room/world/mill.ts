// The Sunken Mill, under the bog: a drowned mill house, a stone quay with its
// cold hearth, and the great wheel still turning in black water.
import * as THREE from 'three';
import { Geo } from '../art/geo.ts';
import { C, PropSet, barrel, crate, hewnStone } from '../art/kit.ts';
import { toon } from '../render/toon.ts';
import type { Heights } from './heights.ts';

/** The wheel's axle: it runs east into the mill wall. */
export const WHEEL = { x: 206.5, y: 123.6, z: 212, r: 10.5, width: 3.4 };
/** The quay where the mill hearth stands (and Grindle holds court). */
export const QUAY = { x: 189, z: 228, y: 121.3, hx: 11, hz: 6.5 };
const WATER = 120.5;

// The spokes and felloes are hewn timbers. Their clipped arrises catch the
// hearth at different points as the wheel turns, including on its back face.
function wheelSpoke(g: Geo, x: number, angle: number, from: number, to: number, shade: number, timber: number): void {
  const pos: number[] = [], idx: number[] = [];
  for (const [r, half] of [[from, 0.43], [from + 1.0, 0.53], [to, 0.34]]) {
    const d = 0.26, bevel = 0.10;
    for (const [axial, tangent] of [
      [-d+bevel,-half], [d-bevel,-half], [d,-half+bevel], [d,half-bevel],
      [d-bevel,half], [-d+bevel,half], [-d,half-bevel], [-d,-half+bevel],
    ]) pos.push(axial,r,tangent);
  }
  for (let edge = 0; edge < 8; edge++) {
    const next = (edge + 1) % 8;
    for (const i of [0,8]) idx.push(i+edge,i+8+edge,i+next,i+next,i+8+edge,i+8+next);
    if (edge > 0 && edge < 7) idx.push(0,edge,next,16,16+next,16+edge);
  }
  const beam = new THREE.BufferGeometry();
  beam.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  beam.setIndex(idx);
  g.push().move(x,0,0).rot(angle,0,0);
  g.add(beam,{color:shade,colorTop:timber,flat:true});
  g.pop();
}

function rimTimber(g: Geo, x: number, r: number, halfWidth: number, halfDepth: number, a: number, b: number,
  shade: number, high: number): void {
  const pos: number[] = [], idx: number[] = [];
  const edge = Math.min(halfWidth,halfDepth)*0.36;
  const section = [[-halfDepth+edge,-halfWidth],[halfDepth-edge,-halfWidth],[halfDepth,-halfWidth+edge],
    [halfDepth,halfWidth-edge],[halfDepth-edge,halfWidth],[-halfDepth+edge,halfWidth],
    [-halfDepth,halfWidth-edge],[-halfDepth,-halfWidth+edge]];
  for (const phase of [a,(a+b)/2,b]) for (const [axial,radial] of section) {
    pos.push(x+axial,(r+radial)*Math.cos(phase),(r+radial)*Math.sin(phase));
  }
  for (let k=0;k<8;k++) {
    const next=(k+1)%8;
    for (const i of [0,8]) idx.push(i+k,i+next,i+k+8,i+next,i+next+8,i+k+8);
    if (k>0 && k<7) idx.push(0,next,k,16,16+k,16+next);
  }
  const part = new THREE.BufferGeometry();
  part.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  part.setIndex(idx);
  g.add(part,{color:shade,colorTop:high,flat:true});
}

// Pennywort grips the outer arris at a joint and creeps over its face.
function wheelPennywort(g: Geo, x: number, radius: number, seed: number): void {
  for (let sprig = 0; sprig < 5; sprig++) {
    const t = sprig / 4, spread = (t - .5) * 1.38;
    const length = .63 + 1.12 * Math.abs(Math.sin(seed + sprig * 1.9));
    const stem: [number, number, number, number][] = [];
    for (let node = 0; node < 5; node++) {
      const u = node / 4, xx = x - .42 * Math.sin(u * Math.PI / 2);
      const yy = radius + .42 - u * length, zz = spread + .16 * Math.sin(seed + u * 4);
      stem.push([xx, yy, zz, .056 - u * .043]);
      if (node < 4) {
        for (const side of [-1, 1]) {
          const width = .19 - u * .056;
          g.ico(1, 0, [xx - .035, yy + .035, zz + side * width * .68,
            side * .43, 0, .3, .10, width * 1.13, width], {
            color: 0x4c6e37, colorTop: sprig % 2 ? 0xb7c45a : 0x8da54e,
          });
        }
      }
    }
    g.sweep(stem, 4, {color: 0x566a36, colorTop: 0x94a84c});
    g.ico(1, 1, [x + .10, radius + .38, spread, 0, seed + t, .12, .42, .19, .39],
      {color: 0x516b36, colorTop: 0x9db14d});
  }
}

export function buildSunkenMill(H: Heights): { ps: PropSet; wheel: THREE.Group } {
  const ps = new PropSet();
  const S = ps.stone, W = ps.wood;
  const wall = { color: 0x4a5a58, colorTop: 0x7c9088, lumpy: 0.1 };
  // Pennywort trails down damp joints. A stem is rooted in the coping and its
  // opposing leaves lie against the vertical stone, clear of the moving rim.
  function wallWeed(x: number, y: number, z: number, length: number, seed: number): void {
    const stem: [number,number,number,number][] = [];
    for (let j=0;j<=6;j++) {
      const t=j/6, zz=z+Math.sin(t*4.3+seed)*0.22;
      stem.push([x-0.08*Math.sin(t*Math.PI),y-t*length,zz,0.065*(1-0.84*t)]);
      if (!j || j===6) continue;
      for (const side of [-1,1]) {
        const reach=0.16+(1-t)*0.17, yy=y-t*length;
        ps.leaf.ico(1,0,[x-0.12,yy,zz+side*reach*0.47,side*0.42,0.12,0,
          0.085,0.21+(1-t)*0.13,reach],{color:0x436b37,colorTop:0xa7bb59,sway:[0.03,0.14]});
      }
    }
    ps.leaf.sweep(stem,4,{color:0x4c6535,colorTop:0x879c46,sway:[0.03,0.13]});
  }
  const wet = { color: 0x35423f, colorTop: 0x5e7068, lumpy: 0.08 };

  // ---- the quay: old flagstones a hand above the water, steps down into it
  {
    const q = QUAY;
    S.box(q.hx * 2, 3.1, q.hz * 2, [q.x, q.y - 1.65, q.z], { color: 0x2c3836, colorTop: 0x3a4744, lumpy: 0.06, seed: 3 });
    // worn flags, each a shade of its own, with dark joints between
    const tones = [0x767a71, 0x66726f, 0x82847a, 0x717a70, 0x7d7b70];
    for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
      const w = (q.hx * 2) / 7, d = (q.hz * 2) / 4, k = (i * 7 + j * 3) % 5;
      S.box(w - 0.16, 0.22, d - 0.16, [q.x - q.hx + w * (i + 0.5), q.y - 0.1 - (k % 2) * 0.025, q.z - q.hz + d * (j + 0.5), 0, ((k - 2) * 0.012), 0], { color: 0x34413e, colorTop: tones[k], lumpy: 0.035, seed: i * 9 + j, flat: true });
    }
    ps.box(q.x, q.y - 1.6, q.z, q.hx, 1.6, q.hz);
    for (let i = 0; i < 4; i++) {
      S.box(7, 0.45, 1.1, [q.x - 1, q.y - 0.3 - i * 0.42, q.z - q.hz - 0.5 - i * 1.0], { color: 0x414e4a, colorTop: 0x7c8c82, lumpy: 0.04, seed: 10 + i });
    }
    ps.ramp(q.x - 1, q.y, q.z - q.hz, q.x - 1, q.y - 2.0, q.z - q.hz - 4.6, 3.5, 0.4);
    // mooring posts, sacks and barrels left when the water came
    for (const [dx, dz] of [[-9.5, -5.6], [-4, -5.8], [5, -5.8], [9.6, -5.5]] as const) {
      W.limb(q.x + dx, q.y - 2, q.z + dz, q.x + dx + 0.06, q.y + 1.1, q.z + dz, 0.2, 0.17, 6, { color: 0x3c3226, colorTop: 0x6a5238 });
      ps.cyl(q.x + dx, q.y + 0.4, q.z + dz, 0.22, 0.7);
    }
    // Old hemp winds around the mooring horns and settles into coils on
    // the quay. The rope stays inside the existing footprint of each post.
    for (const [dx,dz,loops] of [[-9.5,-5.6,2],[-4,-5.8,0],[5,-5.8,3],[9.6,-5.5,0]]) {
      const x=q.x+dx, z=q.z+dz;
      for (let band=0;band<3;band++) {
        const y=q.y+0.22+band*0.10;
        W.cyl(0.235,0.24,0.095,8,[x+0.03,y,z],{color:0x896b46,colorTop:0xc1a578});
      }
      if (!loops) continue;
      const rope: [number,number,number,number][] = [[x+0.16,q.y+0.42,z,0.055],[x+0.38,q.y+0.15,z+0.35,0.055]];
      for (let i=0;i<=loops*15;i++) {
        const a=i*Math.PI*2/15, radius=0.29+0.013*i;
        rope.push([x+0.85+Math.cos(a)*radius,q.y+0.09+0.014*Math.sin(a),z+0.75+Math.sin(a)*radius*0.67,0.061]);
      }
      W.sweep(rope,5,{color:0x896b45,colorTop:0xc8a875});
    }
    ps.at(q.x + 7.2, q.y, q.z + 3.2, 0.4, 1, () => { barrel(ps, 0, 0); barrel(ps, 1.0, 0.3); crate(ps, -1.2, 0.2); crate(ps, -1.1, 0.3, 0.7, 0.5, 0.3); });
    ps.at(q.x - 8, q.y, q.z + 3.6, -0.3, 1, () => { crate(ps, 0, 0, 0, 0.9); barrel(ps, 1.2, -0.2); });
    ps.spot('boss:mill', q.x - 2, q.y, q.z + 1.5, Math.PI);
  }

  // ---- the mill house: a tall drowned wall on the east side, the axle running into it
  {
    const x = WHEEL.x + WHEEL.width / 2 + 2.6, z0 = 196, z1 = 228, base = H.floorAt(x - 2, 212) - 1, top = WHEEL.y + 15;
    // A deep masonry wall with genuine openings; the reveal catches the water light.
    const sill = [{ y: WHEEL.y + 1.5 }, { y: WHEEL.y + 8 }];
    const windows = [200, 224];
    const stoneBand = (lo: number, hi: number, from: number, to: number) => {
      if (hi <= lo || to <= from) return;
      S.box(2.18,hi-lo,to-from,[x,(lo+hi)/2,(from+to)/2],{color:0x383e41,colorTop:0x4a5050,plain:true});
      const foot=Math.max(lo,WATER-1.2), courses=Math.ceil((hi-foot)/1.55);
      for (let row=0;row<courses;row++) {
        const height=(hi-foot)/courses, y=foot+row*height;
        const offset=(row+Math.floor(lo))%2===0 ? 1.17 : 0;
        for (let edge=from-offset;edge<to-0.12;edge+=2.58) {
          const start=Math.max(edge,from), end=Math.min(edge+2.58,to);
          if (end-start<0.13) continue;
          const variant=Math.abs(Math.round(edge*3+row*5+lo))%5;
          const shades=[0x555958,0x5a605c,0x53575c,0x5d625e,0x5a5d63];
          const lights=[0x92978a,0x8a928d,0x828b8d,0x93978a,0x939592];
          const center=x+(variant-2)*0.023, depth=2.39+0.03*variant;
          if (variant===1 || variant===4) {
            hewnStone(S,center,y+0.022,(start+end)/2,depth,height-0.044,end-start-0.045,shades[variant],lights[variant]);
          } else {
            S.box(depth,height-0.045,end-start-0.045,[center,y+height/2,(start+end)/2],
              {color:shades[variant],colorTop:lights[variant],lumpy:0.026,seed:Math.round(edge*7)+row,plain:true});
          }
        }
      }
    };
    let bottom = base;
    for (const { y } of sill) {
      stoneBand(bottom, y - 1.4, z0, z1);
      let start = z0;
      for (const z of windows) {
        stoneBand(y - 1.4, y + 1.55, start, z - 1.12);
        start = z + 1.12;
        S.box(0.3, 2.85, 2.14, [x + 0.87, y, z], { color: 0x46341f, colorTop: 0xdd9946, glow: 0.28 });
        for (const side of [-1, 1]) {
          for (let j = 0; j < 3; j++) S.box(1.36, 0.61, 0.34, [x - 0.85, y - 1.13 + j * 0.62, z + side * 1.06], wet);
        }
        for (let j = 0; j < 7; j++) {
          const angle = (j + 0.5) * Math.PI / 7;
          S.box(1.38, 0.44, 0.57, [x - 0.85, y + 0.3 + 1.11 * Math.sin(angle), z + 1.11 * Math.cos(angle), angle, 0, 0], { ...wall, seed: j });
        }
        W.box(0.25, 2.65, 0.14, [x + 0.18, y - 0.04, z], { color: 0x392f26 });
        W.box(0.23,0.13,2.01,[x+0.19,y+0.30,z],{color:0x4d3f2f});
        S.box(0.58,0.15,2.18,[x-0.70,y-1.27,z],{color:0x6e6a52,colorTop:0xc3ac7c});
        S.box(1.1, 0.4, 2.75, [x - 1.12, y - 1.53, z], { color: 0x607366, colorTop: 0x9da98c });
      }
      stoneBand(y - 1.4, y + 1.55, start, z1);
      bottom = y + 1.55;
    }
    stoneBand(bottom, top, z0, z1);
    ps.box(x, (top + base) / 2, (z0 + z1) / 2, 1.2, (top - base) / 2, (z1 - z0) / 2);
    for (const z of [198,205.5,218.5,226]) {
      const start=WATER-1.5, height=top-3-start, courses=Math.ceil(height/1.68);
      for (let k=0;k<courses;k++) {
        const t=k/courses;
        hewnStone(S,x-1.53+t*0.21,start+k*height/courses,z+(k%2)*0.035,
          1.92-t*0.46,height/courses-0.04,1.97-t*0.31,0x495554,0x8a9387);
      }
      hewnStone(S,x-1.33,top-3.02,z,2.13,0.38,2.13,0x5d6960,0xa7aa94);
    }
    for (let i = 0; i < 7; i++) {
      const crest = top + 0.4 + (i % 3) * 0.5, z = z0 + 2.4 + i * 4.5;
      const h = 1.2 + (i % 3) * 1.1;
      S.box(2.5, h, 3.2, [x, crest, z], { ...wall, seed: 30 + i });
      ps.leaf.ico(1, 0, [x - 0.3, crest + h / 2, z, 0, i, 0, 1.3, 0.38, 1.8], { color: 0x516539, colorTop: 0x93a948, lumpy: 0.1 });
      ps.leaf.sweep([[x - 1.27, crest + h / 2, z, 0.29], [x - 1.38, crest - 0.5, z + 0.23, 0.24], [x - 1.32, crest - 1.7 - i % 3, z + 0.09, 0.04]], 5, { color: 0x465c34, colorTop: 0x819348 });
    }
    for (const [z,h,length] of [[198.1,top+1.05,3.8],[199.1,top+0.88,2.2],
      [218.7,top+1.77,4.1],[222.2,WHEEL.y+6.5,3.2],[225.2,WHEEL.y+6.55,2.4],[226.4,top-2.74,4.4]]) {
      const face=(z<199 || z>226) ? x-2.39 : x-1.36;
      wallWeed(face,h,z,length,Math.floor(z));
      for (let k=0;k<4;k++) {
        const zz=z+(k-1.5)*0.34;
        ps.leaf.ico(1,0,[face+0.14,h+0.06,zz,0,k,0,0.46,0.15,0.42],{color:0x557138,colorTop:0x9fa951});
      }
    }
    // the bearing block the axle sits in, and the launder that still spills on the wheel
    S.box(2.2, 3.2, 3.2, [x - 1.9, WHEEL.y - 0.4, WHEEL.z], { color: 0x3a4644, colorTop: 0x6c7c74, lumpy: 0.05 });
    W.box(WHEEL.width + 4.4, 0.3, 2.0, [WHEEL.x + 1.4, WHEEL.y + WHEEL.r + 2.3, WHEEL.z - 1.2, 0, 0, -0.06], { color: 0x3c3226, colorTop: 0x6a5238 });
    for (const s of [-1, 1]) W.box(WHEEL.width + 4.4, 0.7, 0.16, [WHEEL.x + 1.4, WHEEL.y + WHEEL.r + 2.6, WHEEL.z - 1.2 + s * 0.95, 0, 0, -0.06], { color: 0x3c3226, colorTop: 0x5a4630 });
    for (const dx of [-1.2, 2.6]) W.limb(WHEEL.x + dx, WHEEL.y + WHEEL.r + 2.2, WHEEL.z - 1.2, x - 0.8, WHEEL.y + WHEEL.r - 1.5, WHEEL.z - 1.2, 0.14, 0.12, 5, { color: 0x3c3226 });
    // The flume feeds the near buckets; separate thin ribbons and air
    // between them keep the spokes visible through the falling water.
    for (let strand=0;strand<8;strand++) {
      const x=WHEEL.x-2.49+(strand%3)*0.09, y=WHEEL.y+WHEEL.r+2.18;
      const z=WHEEL.z-1.90+strand*0.18, fall=2.8+0.65*Math.sin(strand*1.7)+strand%3*0.68;
      const width=0.038+(strand%3)*0.024;
      ps.air.sweep([[x,y,z,width*0.72],[x-0.20,y-0.24,z+0.015,width],
        [x-0.35,y-fall*0.46,z-0.02,width*0.68],[x-0.43,y-fall,z+0.04,width*0.18]],
        4,{color:0x6daba9,colorTop:0xc3ddd2,glow:0.10},0.64);
    }
    ps.spot('mill:launder', WHEEL.x - 0.9, WHEEL.y + WHEEL.r + 2.1, WHEEL.z - 1.2);
  }
  // the outer bearing: a stone pier standing in the water on the wheel's west side
  {
    const x = WHEEL.x - WHEEL.width / 2 - 1.5, base = H.floorAt(x, WHEEL.z) - 1;
    S.box(1.8, WHEEL.y + 0.6 - base, 3.0, [x, (WHEEL.y + 0.6 + base) / 2, WHEEL.z, 0, 0, -0.02], { ...wet, seed: 8 });
    S.box(2.2, 0.5, 3.4, [x, WHEEL.y + 0.8, WHEEL.z], { color: 0x5e7068, colorTop: 0x8a9a8e, lumpy: 0.04 });
    const foot=Math.max(base,WATER-1.9), courses=4;
    for (let k=0;k<courses;k++) {
      const row=(WHEEL.y+0.59-foot)/courses;
      hewnStone(S,x,foot+row*k,WHEEL.z,1.99+(k%2)*0.09,row-0.035,3.15,0x49595a,0x87948b);
    }
    // A fixed flanged bush carries the shaft through the quay-facing stone.
    // The recessed bronze lip leaves daylight around the turning timber.
    const bearingFace = x - 1.06;
    const iron = { color: 0x3b4440, colorTop: 0x746b55, flat: true };
    W.lathe([[0.66,-0.08],[1.06,-0.08],[1.09,0.04],[1.01,0.13],[0.78,0.13],[0.66,0.09]],
      14, [bearingFace,WHEEL.y,WHEEL.z,0,0,Math.PI/2], iron);
    W.lathe([[0.64,0.08],[0.78,0.08],[0.78,0.16],[0.72,0.21],[0.64,0.18]],
      14, [bearingFace,WHEEL.y,WHEEL.z,0,0,Math.PI/2], {color:0x665036,colorTop:0xa98a54});
    for (const side of [-1,1]) for (const level of [-1,1]) {
      W.cyl(0.095,0.11,0.09,6,[bearingFace-0.12,WHEEL.y+level*0.60,WHEEL.z+side*0.69,0,0,Math.PI/2],iron);
    }
    for (let i=0;i<9;i++) {
      const a=i*2.4, xx=x+0.77*Math.cos(a), zz=WHEEL.z+1.20*Math.sin(a);
      ps.leaf.ico(1,0,[xx,WHEEL.y+1.06,zz,0,a,0,0.43,0.12,0.44],{color:0x526d37,colorTop:0x9aab53});
      if (Math.cos(a)<-0.25) ps.leaf.sweep([[xx,WHEEL.y+1.08,zz,0.10],
        [x-1.09,WHEEL.y+0.81,zz+0.08,0.075],[x-1.04,WHEEL.y+0.09,zz+0.15,0.016]],
        4,{color:0x607a3c,colorTop:0xa0b35c},0.64);
    }
    ps.box(x, (WHEEL.y + 0.6 + base) / 2, WHEEL.z, 0.9, (WHEEL.y + 0.6 - base) / 2, 1.5);
  }

  // A dressed arch lines the existing flooded passage at the back of the
  // chamber. Its springers sit in the rock jambs outside the swimming lane.
  {
    const cx=196.9, cz=191.7, spring=WATER+2.38, span=6.08, rise=5.33, count=15;
    for (const side of [-1,1]) {
      const x=cx+side*(span+0.42), floor=H.floorAt(x,cz);
      for (let row=0;row<3;row++) {
        const h=(spring-floor+0.16)/3;
        if (h>0) hewnStone(S,x,floor-0.16+row*h,cz,1.04,h-0.025,1.20,0x4d5558,0x8c9289);
      }
      hewnStone(S,x,spring-0.16,cz,1.41,0.30,1.52,0x626866,0xa3a490);
    }
    for (let i=0;i<count;i++) {
      const a=i*Math.PI/count+0.005, b=(i+1)*Math.PI/count-0.005;
      const key=i===(count-1)/2, breadth=key ? 1.24 : 0.88;
      const pos: number[]=[];
      for (const face of [-1,1]) for (const [theta,r] of [[a,0],[b,0],[b,breadth],[a,breadth]]) {
        pos.push(cx+Math.cos(theta)*(span+r),spring+Math.sin(theta)*(rise+r),cz+face*(key?0.78:0.66));
      }
      const block=new THREE.BufferGeometry();
      block.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      block.setIndex([0,1,2,0,2,3,4,6,5,4,7,6,0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0]);
      S.add(block,{color:i%3===1?0x686a5e:0x586264,colorTop:key?0xb5af90:0x959b8a,flat:true,plain:true});
    }
    // Small wick niches identify the mouth from across the water.
    for (const side of [-1,1]) {
      const x=cx+side*(span+0.40), y=spring+0.63;
      S.box(0.86,1.38,0.24,[x,y,cz+0.68],{color:0x433c31,colorTop:0x534c3b});
      W.box(0.37,0.73,0.17,[x,y,cz+0.84],{color:0xb76c31,colorTop:0xf3ca72,glow:0.38});
      for (const dx of [-0.21,0.21]) W.box(0.06,0.92,0.15,[x+dx,y,cz+0.93],{color:C.iron});
      S.box(0.79,0.14,0.57,[x,y-0.55,cz+0.80],{color:0x796e52,colorTop:0xb4a781});
      S.box(0.80,0.20,0.55,[x,y+0.55,cz+0.80],{color:0x61695e,colorTop:0x92957a});
    }
  }
  // ---- drowned things in the hall: column stumps, a sunk cart, millstones like stepping stones
  const stones: [number, number, number][] = [[196, 200, 1.5], [192.5, 204.5, 1.3], [189.5, 209.5, 1.6], [187.5, 215, 1.3], [188, 220, 1.5]];
  stones.forEach(([x, z, r], i) => {
    S.cyl(r, r * 1.04, 0.5, 12, [x, WATER - 0.22, z, (i % 2) * 0.05, i, 0.04], { color: 0x5a6860, colorTop: 0x94a498, lumpy: 0.03, flat: true });
    S.cyl(0.28, 0.28, 0.52, 6, [x, WATER - 0.21, z], { color: 0x20282a });
    // Dressing grooves are cut in opposing fans on the old millstone faces.
    for (let cut=0;cut<9;cut++) {
      const a=cut*Math.PI*2/9+i;
      S.limb(x+Math.cos(a)*r*0.30,WATER+0.275,z+Math.sin(a)*r*0.30,
        x+Math.cos(a+0.30)*r*0.85,WATER+0.278,z+Math.sin(a+0.30)*r*0.85,
        0.024,0.016,3,{color:0x67746c});
    }
    S.cyl(r * 0.7, r * 0.9, 2.2, 8, [x, WATER - 2.4, z], { ...wet, seed: i });
    ps.cyl(x, WATER - 0.1, z, r, 0.36);
  });
  for (const [x, z, h, lean] of [[182, 203, 5, 0.06], [178, 212, 2.2, 0.2], [201, 199, 6.5, -0.04], [180, 222, 3.4, -0.1], [213, 232, 4, 0.08]] as const) {
    const b = H.floorAt(x, z);
    S.cyl(0.8, 0.95, h + WATER - b, 8, [x, b - 0.3, z, lean, 0, lean * 0.6], { ...wet, seed: Math.round(x) });
    S.cyl(1.05, 0.85, 0.5, 8, [x + lean * 2, WATER + h - 0.3, z + lean * 3, lean, 0, lean * 0.6], { color: 0x5e7068, colorTop: 0x8a9a8e, flat: true });
    ps.cyl(x, WATER + h / 2 - 1, z, 0.9, h / 2 + 1);
  }

  // ---- the wheel
  const wheel = new THREE.Group();
  const g = new Geo();
  const R = WHEEL.r, wd = WHEEL.width, N = 20;
  // Paired hubs sit proud of the bearings. The axle and shaft remain a
  // single rotating assembly, through the stone pier and into the mill.
  g.cyl(0.58, 0.58, wd+6, 10, [-(wd+6)/2,0,0,0,0,-Math.PI/2], {color:0x443222,colorTop:0x79563b});
  g.cyl(1.34, 1.34, wd+0.64, 12, [-(wd+0.64)/2,0,0,0,0,-Math.PI/2], {color:0x593e2c,colorTop:0x946b46});
  for (const side of [-1,1]) {
    const x = side*wd/2;
    for (let i=0;i<N;i++) {
      const a=i*2*Math.PI/N, b=(i+1)*2*Math.PI/N;
      const cy=Math.cos(a), sz=Math.sin(a);
      const wood = side > 0 ? 0x584d48 : [0x956849,0xa97c58,0x8e624a,0xa57653][i%4];
      const endGrain = side > 0 ? 0x302e32 : 0x513730;
      rimTimber(g,x,R-0.13,0.39,0.28,a+0.0018,b-0.0018,endGrain,wood);
      rimTimber(g,x,R*0.79,0.27,0.24,a+0.001,b-0.001,endGrain,wood);
      if (i%2===0) {
        wheelSpoke(g,x,a,0.83,R+0.10,side>0 ? 0x332f33 : 0x624339,wood);
        const face = x+side*0.28;
        // Smith's fishplates lap the hub-side end of the heavy spokes.
        g.push().move(face,0,0).rot(a,0,0);
        g.box(.09,1.34,.62,[side*.04,1.83,0],{color:0x4b4240,colorTop:0x786759});
        g.cyl(.105,.12,.13,6,[side*.10,2.30,0,0,0,-side*Math.PI/2],
          {color:0x6b6055,colorTop:0xac9b7d});
        g.pop();
        g.box(0.09,1.12,0.52,[face,cy*(R-0.10),sz*(R-0.10),a,0,0],{color:0x4c4b40,colorTop:0x827764});
        for (const radius of [R-0.48,R+0.20,R*0.79,1.67]) {
          g.cyl(0.13,0.17,0.12,7,[face+side*0.04,cy*radius,sz*radius,0,0,-side*Math.PI/2],
            {color:0x77715f,colorTop:0xc4b699});
        }
      } else {
        // Cross-ties join the inner and outer felloes; the bays stay open to the hub.
        wheelSpoke(g, x, a, R * .78, R + .08, endGrain, wood);
        g.cyl(0.10,0.15,0.10,6,[x+side*0.28,cy*R,sz*R,0,0,-side*Math.PI/2],
          {color:0x776c51,colorTop:0xb5ad8a});
      }
    }
    for (const dx of [0.32,0.48]) {
      g.cyl(1.43,1.43,0.13,14,[x+side*dx,0,0,0,0,-side*Math.PI/2],{color:0x41433c,colorTop:0x89806a});
    }
  }
  for (let i=0;i<N;i++) {
    const a=i*2*Math.PI/N;
    // The edges of three cupped boards and their companion cleat show
    // through between the two rings. Algae gathers on a few bucket ends.
    g.push().rot(a,0,0);
    for (let plank=0;plank<3;plank++) {
      g.box((wd+0.27)/3-0.035,1.85,0.18,[(plank-1)*(wd+0.27)/3,R-0.48,0,0.18,0,0],
        {color:0x49382b,colorTop:plank%2 ? 0x8a7950 : 0x8d8258});
    }
    g.box(wd+0.30,0.16,0.24,[0,R+0.40,0.19],{color:0x7b7250,colorTop:0xb0a467});
    if (i===0 || i===4 || i===8 || i===13 || i===17) {
      wheelPennywort(g, -wd/2-.08, R, i);
      const end=(i%3-1)*0.72;
      for (let l=0;l<4;l++) {
        const xx=end+l*0.17-0.25;
        g.ico(1,0,[xx,R+0.45,0.20+l*0.025,0,l,0,0.29,0.11,0.28],
          {color:0x4b703e,colorTop:0xa3af55});
      }
    }
    g.pop();
  }
  const mesh = new THREE.Mesh(g.build({grain:true}), toon({ vertexColors: true, wheelWaterLevel: WATER, rim: 0.27 }));
  mesh.frustumCulled = false;
  wheel.add(mesh);
  wheel.position.set(WHEEL.x, WHEEL.y, WHEEL.z);
  wheel.name = 'millwheel';
  return { ps, wheel };
}
