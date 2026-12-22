import { Vector3 } from 'three';
import { TAU } from '../core/util.ts';
import type { Geo } from '../gfx/geo.ts';
import { Raw } from './props.ts';
import type { Terrain } from './terrain.ts';

type Species = 'daisy' | 'scabious' | 'cattail';
const base = new Vector3();

/** One plant is one LOD primitive. The head, stem and leaves use the same
 * height-based wind displacement, including where a leaf meets its stalk. */
export function wildflower(g: Geo, species: Species, x: number, z: number, height: number,
  yaw: number, pigment: number, terrain?: Terrain, flowering = true) {
  g.worldPoint(x, 0, z, base);
  const foot = terrain ? terrain.h(base.x, base.z) - base.y : 0;
  // Narrow leaves and stalks occupy a small fraction of their bounding box.
  const previousBias = g.lodK, previousTrim = g.trim;
  g.lodK *= species === 'cattail' ? .42 : .38;
  g.trim = true;
  g.at(x, foot, z, yaw, () => g.group(() => {
    const raw = new Raw(g), reed = species === 'cattail', purple = species === 'scabious';
    const bend = (reed ? .09 : .14) * height;
    const lean = (y: number) => bend * (y / height)**2;
    const vertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number, shade = 1) =>
      raw.v(x, y, z, nx, ny, nz, x, z, shade, .19*height*Math.max(0,y/height)**1.45);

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
    const green = reed ? 0x73804e : 0x6d7952, ochre = 0x989061;
    const r = reed ? .009 : .0036;
    stalk([[-.035,r*1.15,0x495734],[height*.38,r,green],[height*.75,r*.81,green],
      [height,r*.61,ochre]], reed ? 5 : 3);

    // Individually folded blades start in the basal sheath and on stem nodes.
    const blades = reed ? 5 : 4;
    for (let i=0; i<blades; i++) {
      const t = i/(blades-1), angle = 2.39996*i+.36;
      const ca = Math.cos(angle), sa = Math.sin(angle);
      const y0 = height*(reed ? .015+t*.075 : .08+t*.49);
      const length = height*(reed ? .70+t*.28 : .24-.08*t);
      const reach = length*(reed ? .38 : .83), rise = length*(reed ? .90 : .47);
      const width = height*(reed ? .0095 : .022)*(1-.24*t);
      const bladePoint = (u: number, side: number) => {
        const off = side*width*Math.sin(Math.PI*u)**.70;
        const radial = reach*u*(.33+.67*u), ridge = (1-Math.abs(side))*width*.32;
        const arc = reed ? 2.57-.72*t : 1.92;
        const y = y0 + rise*Math.sin(u*arc) + ridge;
        return vertex(lean(y0)+ca*radial-sa*off, y, sa*radial+ca*off,
          -ca*.64-sa*side*.42, .67, -sa*.64+ca*side*.42, .85+.15*u);
      };
      raw.color(i%3 === 0 ? ochre : green);
      const root = bladePoint(0,0);
      let left = root, mid = root, right = root;
      for (const u of reed ? [.28,.55,.79] : [.55]) {
        const l = bladePoint(u,-1), m = bladePoint(u,0), r = bladePoint(u,1);
        if (mid === root) { raw.tri(root,m,l); raw.tri(root,r,m); }
        else { raw.quad(left,mid,m,l); raw.quad(mid,right,r,m); }
        left=l; mid=m; right=r;
      }
      const tip = bladePoint(1,0);
      raw.tri(left,mid,tip); raw.tri(mid,right,tip);
    }

    if (reed) {
      if (!flowering) return;
      // Female spike, weathered shoulder and the spent male spike on one axis.
      const h = height;
      stalk([[h*.80,.009,0x674c34],[h*.82,.023,0x76583c],[h*.92,.023,0x69492f],
        [h*.955,.020,0x795b3d],[h*.964,.0046,ochre],[h*1.045,.0022,0xa6996c]], 7);
      return;
    }

    const cx = lean(height), cy = height;
    const disc = purple ? .019 : .0115, radius = purple ? .038 : .049;
    // A slightly inclined head lets the player see the receptacle and bracts
    // from below. A vertex at the same position always gets the same sway.
    const head = (x: number, y: number, z: number, nx: number, ny: number, nz: number, shade = 1) =>
      vertex(cx+x, cy+y-.20*x+.16*z, z, nx+.20*ny,ny,nz-.16*ny,shade);
    raw.color(purple ? 0x73805a : 0x77845b);
    const neck = head(0,-.009,0,0,-1,0);
    const edge: number[] = [];
    for (let i=0;i<10;i++) {
      const a = TAU*i/10, dx = Math.cos(a), dz = Math.sin(a);
      edge.push(head(dx*disc,0,dz*disc,dx,-.3,dz));
    }
    for (let i=0;i<10;i++) raw.tri(neck,edge[i],edge[(i+1)%10]);
    raw.color(purple ? 0x9584a8 : 0xc99a32);
    const centre = head(0,purple ? .015 : .006,0,0,1,0);
    const cap: number[] = [];
    for (let i=0;i<10;i++) {
      const a = TAU*i/10, dx = Math.cos(a), dz = Math.sin(a);
      cap.push(head(dx*disc,.002,dz*disc,dx*.40,.9,dz*.40));
    }
    for (let i=0;i<10;i++) raw.tri(centre,cap[(i+1)%10],cap[i]);
    // Scabious has a convex cushion of small tubular florets and a fringe
    // of larger lobes. The daisy has one overlapping whorl of ligulate rays.
    const petals = purple ? 13 : 15;
    for (let i=0;i<petals;i++) {
      const a = TAU*i/petals+.042*Math.sin(4*i), dx = Math.cos(a), dz = Math.sin(a);
      const radial = radius*(1+.10*Math.sin(5.3*i));
      const breadth = purple ? .007 : .0057, lift = .005*Math.sin(a*2+.5);
      raw.color(pigment, .91+.09*Math.cos(a*3+.4));
      const petal = (f: number, off: number, y: number, shade: number) =>
        head(dx*f-dz*off,y,dz*f+dx*off,dx*.20,.95,dz*.20,shade);
      const root = petal(disc*.76,0,.003,.72);
      const l = petal(radial*.76,-breadth,.001+lift,.93), rr = petal(radial*.76,breadth,.001+lift,.93);
      const tipL = petal(radial,-breadth*.47,lift+(purple ? .006 : -.004),1);
      const tipR = petal(radial,breadth*.50,lift-.003,1);
      raw.tri(root,rr,l); raw.quad(l,rr,tipR,tipL);
    }
    const florets = purple ? 11 : 6;
    for (let i=0;i<florets;i++) {
      const a = 2.39996*i, d = disc*Math.sqrt((i+.3)/florets)*.85;
      const fx = d*Math.cos(a), fz = d*Math.sin(a);
      const y = (purple ? .015 : .006)*(1-.52*d/disc);
      const size = purple ? .0032 : .0017;
      raw.color(purple ? 0xc2b1c8 : 0xe7bc53);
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
    for (let i=0; i<=24; i++) {
      const a = .21+(TAU-.42)*i/24, dx = Math.cos(a), dz = Math.sin(a);
      const reach = radius*(1+.024*Math.sin(7*a+z));
      const ridge = i%3 === 0 ? .004 : 0;
      mid.push(raw.v(dx*reach*.58, .008+ridge,dz*reach*.55,dx*.035,1,dz*.035,
        dx,dz,i%3 === 0 ? 1.07 : .90));
      rim.push(raw.v(dx*reach,.003+.005*Math.sin(a*3+x),dz*reach*.90,
        dx*.045,1,dz*.045,dx,dz,.89+.11*Math.cos(a*4)));
      if (i) {
        raw.tri(hub,mid[i],mid[i-1]);
        raw.quad(mid[i-1],mid[i],rim[i],rim[i-1]);
      }
    }
    if (!flower) return;
    const bx = radius*.68, h = .070+radius*.12;
    g.cyl(.009,.012,h+.06,6,{at:[bx,(h-.06)/2,0],color:0x666d46,col:'none'});
    for (let tier=0; tier<3; tier++) {
      const n = 8-tier, reach = .080-tier*.019, y = h+tier*.006;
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
