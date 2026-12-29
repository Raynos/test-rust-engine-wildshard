import { caskRowan, apronVine } from './trees.ts';
import type { Chunks } from './chunks.ts';
import { Rng } from '../core/util.ts';
import { T } from '../gfx/textures.ts';
import { Raw } from './props.ts';
import type { Geo } from '../gfx/geo.ts';

const OXIDE = 0xb43d24, BLUE = 0x166676, CREAM = 0xf3dca1, GOLD = 0xeaa949;
type Pt = [number, number, number];

/** Each pair is a yard signal. Wide coloured panels can be read from the
 * far end of the street. Cut hems and paired selvedges follow the same
 * folded sheet as the cloth, including when wind lifts the free edge. */
function pennant(g: Geo, length: number, width: number, dye: number, phase: number) {
  const r = new Raw(g);
  const rows = [0, .06, .11, .34, .63, .76, .8, 1];
  const cols = [-1, -.83, -.48, 0, .48, .83, 1];
  for (const side of [-1, 1]) {
    const points: number[][] = [];
    for (const [j, t] of rows.entries()) {
      const row: number[] = [];
      for (const u of cols) {
        const a = 5.6 * u + t * 2.4 + phase;
        const dz = Math.cos(a) * .43 * t;
        const end = t * (1 - .21 * Math.max(0, (t - .8) * 5) * (1 - Math.abs(u)));
        const trim = j === 1 || j === 6;
        const col = trim ? GOLD : Math.abs(u) === 1 ? CREAM : dye;
        r.mat(col, T.CANVAS);
        const lean = t * t * .095;
        row.push(r.v(u * width * .5 + lean, -length * end,
          t * (.046 * Math.sin(a) + .1 * t), -dz * side, .13, side,
          u * .5, t, .79 + .14 * Math.cos(a) + .06 * t, t * t * length * .11));
      }
      points.push(row);
      if (!j) continue;
      const prev = points[j-1];
      for (let i = 1; i < cols.length; i++) {
        if (side > 0) r.quad(prev[i - 1], row[i - 1], row[i], prev[i]);
        else r.quad(prev[i], row[i], row[i - 1], prev[i - 1]);
      }
    }
  }
}

function signalLine(chunks: Chunks, x: number, height: number, sag: number, colours: number[]) {
  const iron = chunks.solid(x, 0), fabric = chunks.leaf(x, 0);
  const y = (z: number) => height - sag * (1 - (z / 6.2) ** 2);
  const rope: Pt[] = [];
  for (let j = -8; j <= 8; j++) {
    const z = j * .8;
    rope.push([x, y(z), z]);
  }
  iron.tube(rope, .024, 4, { layer: T.TIMBER, color: 0x684530, col: 'none' });
  for (const sign of [-1, 1]) {
    iron.box(.22, .34, .46, {at: [x, height, sign * 6.16], color: 0x443a33, layer: T.METAL, col: 'none'});
    for (let i = 0; i < colours.length; i++) {
      const z = sign * (4.91 - 1.1 * i);
      const tilt = Math.atan(2 * z * sag / (6.2 ** 2));
      fabric.push().translate(x, y(z), z).rotateY(-Math.PI / 2).rotateZ(tilt);
      pennant(fabric, 1.36 - i * .20, .84, colours[i], z + x);
      fabric.pop();
    }
  }
}

/** Cascades of young and old leaves growing down from the planter lip.
 * Build the leaf folds into the foliage batch, with a warmer growing tip. */
function hangingGarden(chunks: Chunks, x: number, z: number, y: number, yaw: number, width: number, seed: number) {
  const g = chunks.solid(x, z), rng = new Rng(seed);
  const f = chunks.leaf(x, z);
  g.at(x, y, z, yaw, () => {
    g.box(width, .23, .43, {at: [0, 0, 0], color: 0x6d4030, layer: T.TIMBER, col: 'none'});
    g.box(width+.06, .065, .46, {at: [0,.112,0], color: 0x896048, layer:T.TIMBER,col:'none'});
    for (const s of [-1, 1]) {
      g.box(.08,.39,.51, {at: [s * width * .39,-.08,0],color:0x493d31,layer:T.METAL,col:'none'});
    }
  });
  f.at(x, y, z, yaw, () => {
    const r = new Raw(f);
    for (let i = 0; i < 13; i++) {
      const u = (i - 6) * width / 13, l = rng.range(.2,1.15), curl = rng.range(-.2,.2);
      for (let j = 0; j <= Math.ceil(l * 10); j++) {
        const t = j / Math.ceil(l * 10), a = Math.sin(j * 3.5 + i);
        const px = u + curl * t + .08 * a, py = .21 - t * l, pz = .25 + .075 * Math.cos(i + t * 3);
        const w = rng.range(.073,.15) * (1 - t*.45);
        r.mat(rng.pick(t > .66 ? [0x789343,0x90a94b,0x9f913f] : [0x345839,0x57752d,0x416831,0x688e46]), T.FLAT);
        const v = (dx:number, dy:number, dz:number, light:number) => r.v(px+dx*w,py+dy*w,pz+dz*w,dx*.38,.65,1,0,0,light,.025*t);
        const root = v(0,.6,0,.47), tip = v(a,-1.1,.58,1.1);
        r.tri(root, v(-.96,0,.25,.82), tip);
        r.tri(root, tip, v(.88,.02,.48,1.08));
        if (j === 0 || (j < 3 && rng.chance(.46))) {
          r.mat(rng.pick([0xffbb5d,0xff7650,0xde3c27]),T.FLAT);
          r.quad(v(-.48,.45,.75,.69),v(0,.01,1,.8),v(.49,.45,.75,.99),v(.1,.98,.72,1.2));
        }
      }
    }
  });
}

/** A half dial in green enamel carries the hour strokes of the square
 * through the shaded passage. The stone jambs take the feet of the band. */
function dialArch(chunks: Chunks) {
  const g = chunks.solid(-72.5, 1);
  const bronze = { color: 0xd69746, layer: T.BRASS, col: false };
  const casing = { color: 0x25494a, layer: T.METAL, col: false };
  const face = { color: 0x116166, layer: T.PANEL, col: false };
  const light = { color: 0xffcb6e, layer: T.FLAT, emit: .42, col: false };
  for (const dir of [-1,1]) g.at(-72.5+dir*3.645,3.5,0,dir*Math.PI/2,()=>{
    const p = (a:number,r:number):[number,number]=>[r*Math.cos(a),r*Math.sin(a)];
    for (let i=0;i<24;i++) {
      const a = i*Math.PI/24, b = (i+1)*Math.PI/24;
      g.extrude([p(a,3.194),p(a,3.467),p(b,3.467),p(b,3.194)],.13,casing);
      g.extrude([p(a+.004,3.223),p(a+.004,3.443),p(b-.004,3.443),p(b-.004,3.223)],.022,
        {...face,at:[0,0,.074]});
      const major = i%4===0, h = major ? .33 : .15;
      g.box(major ? .084 : .035,h,.073,{...(major?light:bronze),at:[...p(a,3.325),.113],rot:[0,0,a-Math.PI/2]});
    }
    for (const s of [-1,1]) {
      const x = s*3.54;
      g.box(.34,2.46,.21,{...casing,at:[x,-1.17,-.084]});
      g.box(.075,2.46,.064,{...bronze,at:[x,-1.17,.036]});
      for (const y of [-2.23,-.07]) {
        g.box(.59,.22,.26,{...casing,at:[x,y,.01]});
        g.box(.64,.056,.30,{...bronze,at:[x,y+.059,.02]});
      }
    }
    // Cast sun over the keystone. A dark eye prevents the lamp in the
    // tunnel from merging with the emblem at street distance.
    g.translate(0,3.4,.177);
    g.cyl(.497,.532,.159,16,{...casing,rot:[Math.PI/2,0,0]});
    g.torus(.468,.041,4,16,{...bronze,at:[0,0,.077]});
    for(let k=0;k<8;k++) {
      g.rotateZ(Math.PI/4);
      g.extrude([[-.072,.181],[0,.413],[.072,.181]],.033,{...bronze,at:[0,0,.108]});
    }
    g.cyl(.157,.181,.112,12,{...light,at:[0,0,.116],rot:[Math.PI/2,0,0]});
  });
}

/** Clumps in the troughs beside the working ledges. Flowers meet the
 * lower edge of the window, leaving the shop emblems and sightline clear. */
function windowGarden(chunks: Chunks, x: number, y: number, z: number, yaw: number, width: number) {
  const g=chunks.solid(x,z), leaves=chunks.leaf(x,z), rng=new Rng(Math.floor(-x*971+z*21));
  g.at(x,y,z,yaw,()=>{
    g.box(width,.243,.36,{color:0x784530,layer:T.TIMBER,col:false});
    g.box(width+.071,.047,.416,{color:0xb27849,layer:T.TIMBER,at:[0,.12,0],col:false});
    for (const s of [-1,1]) g.box(.084,.27,.419,{color:0x364949,layer:T.METAL,col:false,at:[s*width*.42,0,0]});
  });
  leaves.at(x,y,z,yaw,()=>{
    const raw = new Raw(leaves);
    for (let j=0;j<Math.round(width*15);j++) {
      const cx = rng.range(-.48,.48)*width, cz = rng.range(-.116,.19), h = rng.range(.245,.51);
      for(let k=0;k<4;k++) {
        const a = j*1.62+k*1.57, len=rng.range(.15,.31);
        raw.mat(rng.pick([0x264e3d,0x506926,0x78872e,0x385b26]),T.FLAT);
        const point=(dx:number,dy:number,t:number)=>raw.v(cx+Math.cos(a)*dx+Math.sin(a)*t,dy,
          cz+Math.sin(a)*dx-Math.cos(a)*t, Math.cos(a)*.33,.78,.72,0,0,.42+dx*3,dx*.25);
        const foot=point(0,.078,0), tip=point(len,h-rng.range(.03,.23),0);
        raw.quad(foot,point(len*.48,h*.82,.064),tip,point(len*.48,h*.77,-.061));
      }
      const hue=rng.pick([0xd84925,0xff7927,0xf4ae39,0xffc35b,0xef5926]);
      raw.mat(hue,T.FLAT);
      const v=(dx:number,dy:number,dz:number,l:number)=>raw.v(cx+dx,h+dy,cz+dz,.16,.64,1,0,0,l,.052);
      const mid=v(0,.043,.02,.98);
      for(let k=0;k<4;k++) {
        const a=k*Math.PI/2+j, b=a+1.57;
        raw.tri(mid,v(Math.cos(a)*.092,Math.sin(a)*.067+.04,-.032,1.21),
          v(Math.cos(b)*.092,Math.sin(b)*.067+.04,-.032,.76));
      }
    }
  });
}

/** A collar on the street lamp carries a little copper bowl. A low lip
 * lets the trailing foliage read against the shop walls from below. */
function flowerBowl(chunks: Chunks, x: number, z: number) {
  const iron = chunks.solid(x,z), plants = chunks.leaf(x,z);
  const rng = new Rng(Math.round(1700 - x * 17 + z * 21));
  const y = rng.range(2.51,2.78);
  const copper = { color: 0xbb8047, layer: T.BRASS, col: false };
  iron.at(x,y,z,0,()=>{
    iron.cyl(.336,.149,.22,10,{color:0x286261, layer:T.METAL,col:false,grad:.52});
    iron.cyl(.353,.345,.043,10,{...copper,at:[0,.102,0]});
    iron.cyl(.158,.165,.056,8,{...copper,at:[0,-.12,0]});
  });
  plants.at(x,y,z,0,()=>{
    const r = new Raw(plants);
    for (let k=0; k<19; k++) {
      const a = k*2.40, ca = Math.cos(a), sa = Math.sin(a);
      const point = (d:number, t:number, h:number, light:number) =>
        r.v(ca*d-sa*t, h, sa*d+ca*t, ca,.64,sa,0,0,light,.04*d);
      const length = rng.range(.31,.58);
      r.mat(rng.pick([0x568431,0x668d36,0xa7b737,0x425b21,0x7b922c]),T.FLAT);
      const p = point(.27,0,.1,.51), fold = point(.36,0,.24,1.04);
      const l = point(.417,-.10,.184,.88), h = point(.417,.10,.184,.77);
      const tip = point(rng.range(.35,.54),0,.45-length,1.08);
      r.quad(p,l,fold,h); r.tri(l,tip,fold); r.tri(fold,tip,h);
      if (k%3 === 0) continue;
      const y = rng.range(.19,.41), d = rng.range(.26,.43);
      r.mat(rng.pick([0xff8035,0xee4321,0xffab27,0xffda82,0xd93218]),T.FLAT,.058);
      const centre = point(d+.054,0,y,.83);
      let prev = point(d,.087,y,1.1);
      for (let j=1;j<=6;j++) {
        const b=j*Math.PI/3;
        const q = point(d+(j%2)*.034,.087*Math.cos(b),y+.089*Math.sin(b),1+.32*Math.sin(b));
        r.tri(centre,q,prev); prev=q;
      }
    }
  });
}

/** Verdigris covers mark the inspection runs along the west road. Keep
 * their centres just inside the kerbs and their tops flush with the setts. */
function serviceStrips(chunks: Chunks) {
  for (const side of [-1,1]) for (let bay=0;bay<15;bay++) {
    const x = -45.1-3.92*bay, z = side*3.68;
    const raw = new Raw(chunks.solid(x,z));
    const plate = (u:number,v:number,w:number,d:number,y:number,c:number) => {
      raw.mat(c,T.FREESTONE);
      const p=(a:number,b:number)=>raw.vp(x+u+a*w,y,z+v+b*d,0,1,0,.85,1);
      raw.quad(p(-1,-1),p(-1,1),p(1,1),p(1,-1));
    };
    plate(0,0,1.959,.281,.052,0x3c3d38);
    plate(0,0,1.934,.208,.056,bay%3===0 ? 0x50746c : 0x426761);
    for (const s of [-1,1]) {
      plate(0,.23*s,1.937,.016,.056,0xbe9453);
      plate(1.83*s,0,.033,.205,.059,0xb9955e);
    }
    for (let i=-3;i<=3;i++) plate(i*.116,0,.034,.157,.061,0x1d2728);
  }
}

export function dressGuildStreet(chunks: Chunks) {
  dialArch(chunks);
  serviceStrips(chunks);
  chunks.dressed(() => {
  yardCanopy(chunks);
  for (const [x,z] of [[-54.6,-4.75],[-54.6,4.75],[-67.2,-4.75],[-67.2,4.75],[-87.3,4.75],[-78,-4.75]]) flowerBowl(chunks,x,z);
  for (const side of [-1,1]) {
    windowGarden(chunks,-41.64,4.22,11.4+1.26*side,Math.PI/2,2.14);
  }
  // The opposite jamb houses the clockmaker's working mechanism.
  windowGarden(chunks,-68.87,1.257,5.01,Math.PI/2,1.76);
  signalLine(chunks, -44.5, 7.72, 1.14, [OXIDE, GOLD, BLUE]);
  signalLine(chunks, -64, 6.35, .98, [BLUE, CREAM, OXIDE]);
  signalLine(chunks, -82, 5.64, .76, [OXIDE, BLUE]);
  for (const dx of [-2.47, 2.47]) {
    hangingGarden(chunks, -48 + dx, 6.07, 4.14, Math.PI, 1.96, 500 + Math.round(dx * 100));
  }
  for (const x of [-79.55,-84.48,-89.7,-94.25]) hangingGarden(chunks, x, -5.74, 3.47, 0, 1.52, Math.abs(x * 100));
  for (const side of [-1, 1]) {
    // Clock arch buttresses, clear of the name and the clock hands.
    hangingGarden(chunks, -68.9, side * 4.98, 7.15, Math.PI / 2, 1.72, 750 + side);
  }
  });
}

/** Reclaimed freight cask at Pim's and the return wall of the armoury.
 * Both sit on the square side of the portals, clear of the central route. */
function yardCanopy(chunks: Chunks) {
  const x = -41.3, z = 14.6;
  const pot = chunks.solid(x,z);
  pot.at(x,1.1,z,0,()=>{
    pot.cyl(.34,.345,.055,10,{at:[0,-.015,0],layer:T.METAL,color:0x335557,col:false});
    pot.cyl(.31,.31,.02,10,{at:[0,.017,0],layer:T.DIRT,color:0x695336,col:false});
    pot.cyl(.36,.364,.025,10,{at:[0,-.088,0],layer:T.BRASS,color:0xe49145,col:false});
  });
  const bough = chunks.leaf(x,z);
  bough.at(x,1.11,z,0,()=>caskRowan(bough));
  const ax = -42.62, az = -8.92;
  const brackets = chunks.solid(ax,az);
  brackets.at(ax,3.42,az,0,()=>{
    for (const s of [-1,1]) {
      brackets.box(.83,.08,.08,{at:[-.19,-.137,s*1.22],layer:T.METAL,color:0x493d31,col:'none'});
      brackets.box(.09,.37,.10,{at:[-.374,-.235,s*1.22],layer:T.METAL,color:0x493d31,col:'none'});
    }
  });
  hangingGarden(chunks, ax,az,3.42,Math.PI/2,3.13,348);
  const espalier = chunks.leaf(ax,az);
  espalier.at(ax+.16,3.60,az,0,()=>apronVine(espalier));
}
