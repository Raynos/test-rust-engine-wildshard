import { Vector3 } from 'three';
import { TAU } from '../core/util.ts';
import type { Rng } from '../core/util.ts';
import type { Geo } from '../gfx/geo.ts';
import { Raw } from './props.ts';
import type { Terrain } from './terrain.ts';

type Species = 'daisy' | 'scabious' | 'cattail';
const base = new Vector3();

/** Wild oats on the disturbed verge. A narrow folded banner leaf and a
 * drooping fan of grains share the stem's bend. No shadow or collision. */
export function oatClump(g: Geo, terrain: Terrain, x: number, z: number, rng: Rng) {
  const lod = g.lodK, trim = g.trim;
  g.lodK *= .24; g.trim = true;
  const raw = new Raw(g,false);
  const count = rng.int(3,5), height = rng.range(.30,.56);
  for (let i = 0; i < count; i++) {
    const a = i*2.39996, dx = Math.cos(a), dz = Math.sin(a);
    const r = rng.range(.035,.18), h = height*rng.range(.7,1.16);
    const bx = x+dx*r, bz = z+dz*r, by = terrain.h(bx,bz);
    const point = (d: number, y: number, w: number, tone: number) =>
      raw.v(bx+dx*h*d-dz*w,by+h*y,bz+dz*h*d+dx*w,-dz,.89,dx,0,0,tone,.21*h*Math.max(0,y)**1.5);
    g.group(() => {
      raw.color(0x8a9041);
      const rootL = point(0,-.08,-.006,.56), rootR = point(0,-.08,.006,.56);
      const l = point(.09,.55,-.005,.9), rr = point(.09,.55,.005,.91);
      const tip = point(.27,.96,0,1.12);
      raw.quad(rootL,rootR,rr,l); raw.tri(l,rr,tip);
      const blade = point(.27,.73,.017,1), edge = point(.26,.7,-.013,.9);
      raw.tri(l,blade,edge); raw.tri(edge,blade,point(.56,.66,0,1.1));
      raw.color(rng.chance(.4) ? 0xdeae57 : 0xcfbc78);
      for (const side of [-1,1]) {
        const ear = point(.34,.99,.019*side,1.16);
        const husk = point(.38,.94,.025*side,.94);
        raw.tri(tip,ear,husk); raw.tri(husk,ear,point(.50,.87,.051*side,1.04));
      }
    });
  }
  g.lodK = lod; g.trim = trim;
}

/** One plant is one LOD primitive. The head, stem and leaves use the same
 * height-based wind displacement, including where a leaf meets its stalk. */
export function wildflower(g: Geo, species: Species, x: number, z: number, height: number,
  yaw: number, pigment: number, terrain?: Terrain, flowering = true) {
  g.worldPoint(x, 0, z, base);
  const foot = terrain ? terrain.h(base.x, base.z) - base.y : 0;
  // Narrow leaves and stalks occupy a small fraction of their bounding box.
  const previousBias = g.lodK, previousTrim = g.trim;
  g.lodK *= species === 'cattail' ? .25 : .32;
  g.trim = true;
  g.at(x, foot, z, yaw, () => g.group(() => {
    const raw = new Raw(g), reed = species === 'cattail', purple = species === 'scabious';
    const variation = Math.sin(base.x*13.7 + base.z*9.1 + yaw);
    const bend = (reed ? .10 : .15) * height * (1 + .37*variation);
    // The leaves sprout on the straight lower internode. Interpolate its
    // endpoints for both lean and flex so their bases stay on the moving stalk.
    const node = reed ? .38 : .59;
    const lean = (y: number) => bend * Math.max(0,y/height) * Math.max(node,y/height);
    const flex = (y: number) => (reed ? .16 : .21)*Math.max(0,y)*Math.sqrt(Math.max(node,y/height));
    const vertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number, shade = 1) =>
      raw.v(x, y, z, nx, ny, nz, x, z, shade, flex(y));

    // Profiles share their rings. The two lowest samples pass into the soil.
    function stalk(profile: number[][], sides: number) {
      let prev = -1;
      for (const [y, radius, color] of profile) {
        raw.color(color);
        const ring = g.vertexCount;
        for (let i=0; i<sides; i++) {
          const a = TAU*i/sides, dx = Math.cos(a), dz = Math.sin(a);
          vertex(lean(y) + dx*radius, y, radius*dz, dx, .06, dz);
        }
        if (prev >= 0) for (let i=0; i<sides; i++) {
          const j = (i+1)%sides;
          raw.quad(prev+i, ring+i, ring+j, prev+j);
        }
        prev = ring;
      }
    }
    const green = reed ? (variation > .2 ? 0x758741 : 0x577747) : 0x587344;
    const ochre = reed ? 0xb19c50 : 0x93a04c;
    if (reed) {
      // Russet velvet and the spent tip follow the same continuous axis.
      const profile = [[-.055,.012,0x374835],[height*node,.010,green],[height*.79,.008,ochre]];
      if (flowering) profile.push([height*.81,.029,0x663b28],[height*.916,.028,0x84472b],[height*.939,.024,0x995f38],
        [height*.955,.006,0xc19358],[height*1.045,.002,0xbca467]);
      else profile.push([height,.003,ochre]);
      stalk(profile, flowering ? 5 : 4);
    } else {
      stalk([[-.035,.0049,0x394b32],[height*node,.0039,green],[height,.003,ochre]],3);
    }

    // Individually folded blades start in the basal sheath and on stem nodes.
    const blades = reed ? 5 : 4;
    for (let i=0; i<blades; i++) {
      const t = i/(blades-1), angle = 2.39996*i+.36+.26*variation;
      const ca = Math.cos(angle), sa = Math.sin(angle);
      const y0 = height*(reed ? .015+t*.075 : .08+t*.49);
      const length = height*(reed ? .67+t*.31 : .27-.10*t);
      const reach = length*(reed ? .38 : .83), rise = length*(reed ? .90 : .47);
      const width = height*(reed ? .013 : .03)*(1-.24*t);
      const bladePoint = (u: number, side: number) => {
        const off = side*width*Math.sin(Math.PI*u)**.70;
        const radial = reach*u*(.33+.67*u);
        const arc = reed ? 2.65-.83*t+.18*variation : 2.04;
        const y = y0 + rise*Math.sin(u*arc);
        // Turn the sunlit edge over as the tip bows past its highest point.
        const slope = Math.cos(u*arc), turn = side*(.36+.27*u);
        return vertex(lean(y0)+ca*radial-sa*off, y+turn*width*u, sa*radial+ca*off,
          -ca*slope-sa*turn, .35+.64*u, -sa*slope+ca*turn, .65+.47*u+.09*side);
      };
      raw.color(i%3 === 0 ? ochre : green);
      const root = bladePoint(0,0);
      let left = root, right = root;
      // Concentrate the extra samples where the long reed folds back.
      for (const u of reed ? [.30,.49,.62,.75,.88] : [.55]) {
        const l = bladePoint(u,-1), r = bladePoint(u,1);
        if (left === root) raw.tri(root,r,l);
        else raw.quad(left,right,r,l);
        left=l; right=r;
      }
      const tip = bladePoint(1,0);
      raw.tri(left,right,tip);
    }

    if (reed) return;

    const cx = lean(height), cy = height;
    const disc = purple ? .023 : .014, radius = (purple ? .046 : .055)*(1+.12*variation);
    const tilt = .29+.22*variation;
    // A slightly inclined head lets the player see the receptacle and bracts
    // from below. A vertex at the same position always gets the same sway.
    const head = (x: number, y: number, z: number, nx: number, ny: number, nz: number, shade = 1) =>
      vertex(cx+x, cy+y-tilt*x+.16*z, z, nx+tilt*ny,ny,nz-.16*ny,shade);
    raw.color(purple ? 0x73805a : 0x77845b);
    const neck = head(0,-.009,0,0,-1,0);
    const edge: number[] = [];
    const sides = 7;
    for (let i=0;i<sides;i++) {
      const a = TAU*i/sides, dx = Math.cos(a), dz = Math.sin(a);
      edge.push(head(dx*disc,0,dz*disc,dx,-.3,dz));
    }
    for (let i=0;i<sides;i++) raw.tri(neck,edge[i],edge[(i+1)%sides]);
    raw.color(purple ? 0x7551aa : 0xeb9c1d);
    const centre = head(0,purple ? .015 : .006,0,0,1,0);
    const cap: number[] = [];
    for (let i=0;i<sides;i++) {
      const a = TAU*i/sides, dx = Math.cos(a), dz = Math.sin(a);
      cap.push(head(dx*disc,.002,dz*disc,dx*.40,.9,dz*.40,.62));
    }
    for (let i=0;i<sides;i++) raw.tri(centre,cap[(i+1)%sides],cap[i]);
    // Scabious has a convex cushion of small tubular florets and a fringe
    // of larger lobes. The daisy has one overlapping whorl of ligulate rays.
    const petals = purple ? 10 : 12;
    for (let i=0;i<petals;i++) {
      const a = TAU*i/petals+.042*Math.sin(4*i), dx = Math.cos(a), dz = Math.sin(a);
      const radial = radius*(1+.10*Math.sin(5.3*i));
      const breadth = purple ? .011 : .0083, lift = .006*Math.sin(a*2+.5+variation);
      raw.color(pigment, .91+.09*Math.cos(a*3+.4));
      const petal = (f: number, off: number, y: number, shade: number) =>
        head(dx*f-dz*off,y,dz*f+dx*off,dx*.20,.95,dz*.20,shade);
      const root = petal(disc*.73,0,.003,.58);
      const l = petal(radial*.76,-breadth,.003+lift,.9), rr = petal(radial*.76,breadth,.003+lift,.98);
      const tipL = petal(radial,-breadth*.47,lift+(purple ? .012 : -.004),1.08);
      const tipR = petal(radial,breadth*.50,lift+(purple ? .006 : -.003),1.08);
      raw.tri(root,rr,l); raw.quad(l,rr,tipR,tipL);
    }
    const florets = purple ? 8 : 5;
    for (let i=0;i<florets;i++) {
      const a = 2.39996*i, d = disc*Math.sqrt((i+.3)/florets)*.85;
      const fx = d*Math.cos(a), fz = d*Math.sin(a);
      const y = (purple ? .015 : .006)*(1-.52*d/disc);
      const size = purple ? .0038 : .0022;
      raw.color(purple ? 0xe9d5ff : 0xffdf65);
      const a0=head(fx-size,y,fz-size,0,1,0), b=head(fx+size,y,fz-size,0,1,0);
      const c=head(fx+size*.4,y+.0036,fz+size,0,1,0);
      raw.tri(a0,c,b);
    }
  }));
  g.lodK = previousBias; g.trim = previousTrim;
}

/** A notched floating leaf. The flower rises on its own stalk in the water
 * beside the cleft. Both parts share the shoreline patch's distance LOD. */
export function waterLily(g: Geo, x: number, z: number, radius: number, color: number, flower: number) {
  g.at(x, 0, z, x*5+z*3, () => g.group(() => {
    const raw = new Raw(g);
    raw.color(color);
    const hub = raw.v(-radius*.11,.008,0,0,1,0,0,0,.83);
    const rim: number[] = [], mid: number[] = [];
    const ribs = 18;
    for (let i=0; i<=ribs; i++) {
      const a = .21+(TAU-.42)*i/ribs, dx = Math.cos(a), dz = Math.sin(a);
      const reach = radius*(1+.024*Math.sin(7*a+z));
      const ridge = i%3 === 0 ? .005 : 0;
      mid.push(raw.v(dx*reach*.58, .008+ridge,dz*reach*.55,dx*.035,1,dz*.035,
        dx,dz,i%3 === 0 ? 1.07 : .90));
      rim.push(raw.v(dx*reach,.006+ridge+.006*Math.sin(a*3+x),dz*reach*.90,
        dx*.045,1,dz*.045,dx,dz,.91+.16*Math.cos(a*4)));
      if (i) {
        raw.tri(hub,mid[i],mid[i-1]);
        raw.quad(mid[i-1],mid[i],rim[i],rim[i-1]);
      }
    }
    if (!flower) return;
    const bx = radius*.68, h = .070+radius*.12;
    g.cyl(.009,.012,h+.06,4,{at:[bx,(h-.06)/2,0],color:0x666d46,col:'none'});
    for (let tier=0; tier<3; tier++) {
      const n = 7-tier, reach = .085-tier*.019, y = h+tier*.006;
      for (let i=0; i<n; i++) {
        const a = TAU*i/n+tier*1.1, dx = Math.cos(a), dz = Math.sin(a);
        const point = (along: number, side: number, lift: number, tone: number) =>
          raw.v(bx+dx*along-dz*side, y+lift, dz*along+dx*side, -dx*.54, .84,-dz*.54,along,side,tone);
        raw.color(tier === 0 && i%2 === 0 ? 0xbda89c : flower);
        const root = point(.004,0,0,.60), l = point(reach*.54,-.015,.012,.87);
        const centre = point(reach*.56,0,.008,.97), r = point(reach*.54,.015,.012,.89);
        const tip = point(reach,0,.025+tier*.017,1.04);
        raw.tri(root,centre,l); raw.tri(root,r,centre); raw.tri(l,centre,tip); raw.tri(centre,r,tip);
      }
    }
    for (let i=0;i<9;i++) {
      const a=i*2.39996, d=.012*Math.sqrt(i/9);
      raw.color(0xe4bd65);
      const x0=bx+Math.cos(a)*d, z0=Math.sin(a)*d;
      const l=raw.v(x0-.002,h+.019,z0,0,1,0,0,0);
      const tip=raw.v(x0,h+.040+.007*Math.cos(i),z0+.003,0,1,0,0,0);
      const r=raw.v(x0+.002,h+.019,z0,0,1,0,0,0);
      raw.tri(l,tip,r);
    }
  }));
}
