import { Rng } from '../core/util.ts';
import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { bbox, face, gableRoof, Raw, slab } from './props.ts';

type Point = [number, number, number];
const limestone = [0xcec6b3, 0xbab39f, 0xc2bba8, 0xb5b1a1, 0xc8bdab];
const iron = 0x655e52, shadow = 0x776f62;
const spring = 6.55, rise = 6.1, radius = 5.01;

/** Thin quarry-face ashlar over the wall core. Course heights are shared between
 * bays, while each mason's run has its own stretcher lengths and weathering. */
export function quarryCourses(g: Geo, x: number, z0: number, z1: number, top: number, seed: number) {
  const courses = new Rng(1127), stones = new Rng(seed);
  const r = new Raw(g);
  let y = 0.86;
  while (y < top - 0.16) {
    const height = Math.min(top - y, courses.range(0.55, 0.92));
    let z = z0;
    while (z < z1 - 0.12) {
      let width = Math.min(z1 - z, stones.range(1.0, 2.76));
      if (z1 - z - width < 0.56) width = z1 - z;
      const retreat = stones.range(0.046, 0.115);
      const bevel = stones.range(0.018, 0.043), slant = stones.range(-0.035, 0.035);
      const zL = z + 0.011, zR = z + width - 0.011, y0 = y + 0.012, y1 = y + height - 0.014;
      const split = y < 2.3 || stones.chance(0.22);
      const pigment = stones.pick(limestone);
      // A broken arris removes a different amount at each corner. The face and
      // its bevel share the same outline, leaving a complete stone at a raking angle.
      const chips = Array.from({ length: 4 }, () => stones.range(.018, split ? .155 : .082));
      const outline = [
        [zR-chips[0],y0], [zL+chips[1],y0],
        [zL,y0+chips[1]*.7], [zL+slant,y1-chips[2]*.7],
        [zL+slant+chips[2],y1], [zR+slant-chips[3],y1],
        [zR+slant,y1-chips[3]*.7], [zR,y0+chips[0]*.7],
      ];
      const midZ=(zL+zR)*.5, midY=(y0+y1)*.5;
      const tiltY=stones.range(-.032,.032), tiltZ=stones.range(-.019,.019);
      const uvZ=stones.next(), uvY=stones.next();
      const shade=.89+.11*Math.min(1,y*.37);
      const face:number[]=[], lip:number[]=[], seat:number[]=[];
      r.mat(pigment,split ? T.ROCK : T.FREESTONE);
      for (let i=0; i<outline.length; i++) {
        const [zz,yy]=outline[i];
        const frontZ=zz+(midZ-zz)*2*bevel/width;
        const frontY=yy+(midY-yy)*2*bevel/height;
        const xx=x+retreat+tiltZ*(frontZ-midZ)+tiltY*(frontY-midY);
        const u=uvZ+frontZ*.5, v=uvY+frontY*.5;
        face.push(r.v(xx,frontY,frontZ,1,-tiltY,-tiltZ,u,v,shade));
        // Bisect the two adjoining edge normals where the bevel turns a corner.
        const [prevZ,prevY]=outline[(i+7)%8], [nextZ,nextY]=outline[(i+1)%8];
        const prevLength=Math.hypot(zz-prevZ,yy-prevY), nextLength=Math.hypot(nextZ-zz,nextY-yy);
        const ny=(zz-prevZ)/prevLength+(nextZ-zz)/nextLength;
        const nz=(prevY-yy)/prevLength+(yy-nextY)/nextLength;
        lip.push(r.v(xx,frontY,frontZ,.76,ny*.54,nz*.54,u,v,shade));
        seat.push(r.v(x,yy,zz,.32,ny*.66,nz*.66,uvZ+zz*.5,uvY+yy*.5,shade*.87));
      }
      for (let i=1; i<face.length-1; i++) r.tri(face[0],face[i],face[i+1]);
      for (let i=0; i<face.length; i++) {
        const next=(i+1)%face.length;
        r.quad(seat[i],seat[next],lip[next],lip[i]);
      }
      z += width;
    }
    y += height;
  }
}

/** A battered pier built against the field face, with projecting water tables
 * at the changes of section. Its toe sits within the existing buttress footprint. */
export function quarryButtress(g: Geo, z: number, height: number, primary: boolean) {
  const r = new Raw(g), bat = primary ? 1 : 0.81;
  const levels = [
    [-0.24, 5.04, 1.02], [2.10, 5.01, 0.97], [2.43, 4.83, 0.92],
    [6.09, 4.61, 0.81], [6.39, 4.35, 0.73], [9.74, 4.11, 0.63],
    [10.11, 3.91, 0.58], [height, 3.56, 0.50],
  ];
  for (let i = 0; i < levels.length - 1; i++) {
    const [y0, x0, w0] = levels[i], [y1, x1, w1] = levels[i + 1];
    const loX = 3 + (x0 - 3) * bat, hiX = 3 + (x1 - 3) * bat;
    const lowL: Point = [loX, y0, z - w0], lowR: Point = [loX, y0, z + w0];
    const highL: Point = [hiX, y1, z - w1], highR: Point = [hiX, y1, z + w1];
    r.mat(i % 2 === 0 ? 0xbcb29d : 0xc6bda9, T.ROCK);
    r.flatQuad(lowR, lowL, highL, highR, 0.34);
    r.flatQuad(lowL, [2.98, y0, z - w0], [2.98, y1, z - w1], highL, 0.34);
    r.flatQuad([2.98, y0, z + w0], lowR, highR, [2.98, y1, z + w1], 0.34);
    if (i % 2 === 0) {
      g.box(hiX - 2.92, 0.18, 2 * w1 + 0.18, { at: [(hiX + 3.12) / 2, y1 - 0.13, z],
        color: 0xb6ac96, layer: T.ROCK, uvScale: 0.34, col: 'none' });
    }
  }
}

function archPoint(x: number, angle: number, width: number, height: number): Point {
  return [x, spring + height * Math.sin(angle), width * Math.cos(angle)];
}

type LeafPoint = [number, number];
const wrought = { color: 0x65615a, layer: T.METAL, col: 'none' } as const;

// The strip has flat faces like rolled iron. Sweep its two edges as a continuous
// outline so curved crowns have neither gaps nor overlapping segment caps.
function gateStrip(g: Geo, points: LeafPoint[], breadth: number, depth: number, z = 0, color: number = wrought.color) {
  const left: LeafPoint[] = [], right: LeafPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const [u, y] = points[i];
    const prev = points[Math.max(i - 1, 0)], next = points[Math.min(i + 1, points.length - 1)];
    const du = next[0] - prev[0], dy = next[1] - prev[1];
    const half = breadth / (2 * Math.hypot(du, dy));
    left.push([-u - dy * half, y - du * half]);
    right.push([-u + dy * half, y + du * half]);
  }
  g.extrude(left.concat(right.reverse()), depth, { at: [0, 0, z], ...wrought, color });
}

function openLeaf(g: Geo, side: number) {
  const width = 4.81, heel = .24, heelTop = spring - .32;
  const hingeZ = side * 5.08;
  g.push().translate(6.62, 0, hingeZ).rotateY(side * Math.PI * .544);
  const rivet = (u: number, y: number, z: number, r: number) =>
    g.cyl(r, r * .87, .038, 8, { at: [-u, y, z], rot: [Math.PI / 2, 0, 0], ...wrought, color: 0x9d917a });
  const bottom = .17, sill = .38, waist = 1.97;
  for (let i = 0; i < 10; i++) {
    const pitch = (width - heel) / 10;
    bbox(g, pitch - .009, waist - bottom, .165, { at: [-heel - (i + .5) * pitch, (waist + bottom) / 2, 0],
      bevel: .015, color: [0x897057, 0x796550, 0x816a51, 0x74614b][i % 4], layer: T.TIMBER, uvScale: .55, col: 'none' });
  }
  const rail = (y: number, h: number) => g.box(width - heel, h, .245,
    { at: [-(width + heel) / 2, y, 0], ...wrought });
  rail(sill, .21);
  rail(waist, .22);
  rail(heelTop, .26);
  // The two closed leaves form a single semicircular fan. The curved bars run
  // into the hanging stile and the meeting stile at the same level on both leaves.
  const fan = (angle: number, scale: number): LeafPoint =>
    [width - (width - heel) * Math.cos(angle) * scale, heelTop + (rise - .22) * Math.sin(angle) * scale];
  const crown = (scale: number) => Array.from({ length: 23 }, (_, i) => fan(i / 22 * Math.PI / 2, scale));
  gateStrip(g, crown(1), .235, .28);
  gateStrip(g, crown(.87), .095, .19, 0, 0x81745e);
  gateStrip(g, crown(.37), .14, .20);
  for (let i = 1; i < 6; i++) {
    const angle = i * Math.PI / 12;
    gateStrip(g, [fan(angle, .37), fan(angle, 1)], .108, .15);
    const [u, y] = fan(angle, .87);
    for (const face of [-1, 1]) rivet(u, y, face * .103, .072);
  }
  // Paired cusps rise out of each spoke and meet on the outer band.
  for (let i = 0; i < 6; i++) {
    for (const flank of [-1, 1]) {
      const curve: LeafPoint[] = [];
      for (let j = 0; j <= 8; j++) {
        const t = j / 8;
        curve.push(fan((i + .5 + flank * .5 * (1 - t * t)) * Math.PI / 12, .55 + .32 * t));
      }
      gateStrip(g, curve, .067, .105, 0, 0x827766);
    }
  }
  // The waist arcade stiffens the open middle of the door. Paired branches
  // seat into the posts and meet the underside of the transom.
  const bays = 3, pitch = (width - heel) / bays;
  for (let i = 0; i <= bays; i++) {
    const u = heel + i * pitch, outer = i === 0 || i === bays;
    const h = i === bays ? heelTop + rise - .22 : heelTop;
    const foot = outer ? bottom : waist;
    g.box(outer ? .21 : .13, h - foot, outer ? .26 : .17,
      { at: [-u, (h + foot) / 2, 0], ...wrought });
    if (i === bays) break;
    for (const flank of [-1, 1]) {
      const curve: LeafPoint[] = [];
      for (let j = 0; j <= 9; j++) {
        const t = j / 9;
        curve.push([u + pitch * (.5 + flank * .5 * (1 - t * t)), 3.82 + t * (heelTop - 3.82)]);
      }
      gateStrip(g, curve, .125, .16);
    }
    const middle = u + pitch / 2;
    gateStrip(g, [[middle, waist], [middle, 4.55]], .095, .14);
    const lance: LeafPoint[] = [[-middle, 4.88], [-middle - .109, 4.56], [-middle, 4.42], [-middle + .109, 4.56]];
    g.extrude(lance, .15, { ...wrought, color: 0x8b8170 });
  }
  // Three strap hinges turn on one plumb pin line. Only the middle knuckle
  // travels with the door. Its paired straps rivet through the timber and rails.
  for (const y of [sill, waist, heelTop]) {
    g.cyl(.175, .175, .27, 12, { at: [0, y, 0], ...wrought });
    for (const face of [-1, 1]) {
      const strap: LeafPoint[] = [[.045, y-.12], [-.41, y-.13], [-1.43, y-.08], [-1.65,y],
        [-1.43,y+.08], [-.41,y+.13], [.045,y+.12]];
      g.extrude(strap, .045, { at: [0, 0, face * .143], ...wrought, color: 0x817763 });
      for (const u of [.29, .88, 1.37]) rivet(u, y, face * .177, .055);
    }
  }
  g.colBox(width - heel, waist - bottom, .245, { at: [-(width + heel) / 2, (waist + bottom) / 2, 0] });
  g.pop();
  for (const y of [sill, waist, heelTop]) {
    g.box(.17, .82, .55, { at: [6.305, y, side * 5.26], ...wrought });
    for (const end of [-1, 1]) {
      const yy = y + end * .225;
      g.box(.36, .145, .24, { at: [6.47, yy, hingeZ], ...wrought });
      g.cyl(.183, .183, .15, 12, { at: [6.62, yy, hingeZ], ...wrought });
    }
    g.cyl(.10, .10, .71, 12, { at: [6.62, y, hingeZ], ...wrought, color: 0x968973 });
  }
}
// The portcullis passes between two independent barrel vaults. All dimensions
// are in gate-local space. The wall walk runs north/south on the field side.
const gateX = -3.30, slotHalf = .29;
const barrelRuns = [[-5.5, gateX-slotHalf], [gateX+slotHalf, 5.5]];

// Each transverse course terminates at the portcullis slot. Adjacent courses
// break joint by half a stone. The existing vault core beds the backs of the stones.
function layVaultSoffit(g: Geo, lo: number, hi: number, seed: number) {
  const mason = new Rng(seed), mesh = new Raw(g);
  const courses = Math.round((hi - lo) / .86), pitch = Math.PI / 17;
  for (let row = 0; row < courses; row++) {
    const x0 = lo + row * (hi - lo) / courses + .009;
    const x1 = lo + (row + 1) * (hi - lo) / courses - .009;
    for (let j = 0; j < 17 + (row % 2); j++) {
      const start = (j - (row % 2) * .5) * pitch;
      const a = Math.max(0, start) + .0018, b = Math.min(Math.PI, start + pitch) - .0018;
      const depth = mason.range(.048, .085), bevel = mason.range(.014, .032);
      const corners = (x: number, y: number, angle0: number, angle1: number, inset: number) => [
        archPoint(x, angle0, radius - inset, rise - inset), archPoint(x, angle1, radius - inset, rise - inset),
        archPoint(y, angle1, radius - inset, rise - inset), archPoint(y, angle0, radius - inset, rise - inset),
      ];
      const front = corners(x0 + bevel, x1 - bevel, a + bevel / rise, b - bevel / rise, depth);
      const bed = corners(x0, x1, a, b, -.016);
      mesh.mat(mason.pick(limestone), T.FREESTONE);
      face(mesh, front, .43, 1, mason.next(), mason.next());
      for (let k = 0; k < 4; k++) {
        const n = (k + 1) % 4;
        mesh.flatQuad(bed[k], bed[n], front[n], front[k], .45, .84);
      }
    }
  }
}

function raisedGrille(g: Geo, deck: number) {
  const steel = { color: 0x514f48, layer: T.METAL, col: 'none' } as const;
  const oak = { color: 0x68543f, layer: T.TIMBER, col: 'none' } as const;
  const rope = { color: 0x958461, layer: T.CANVAS, col: 'none' } as const;
  const foot = 7.18, crown = foot + 12.43, track = 4.38;
  const shaftX = gateX + .38, shaftY = crown + 1.33, eave = shaftY + .93;
  const axle = (x: number, y: number, z: number, radius: number, length: number, color: number) =>
    g.cyl(radius,radius,length,18,{at:[x,y,z],rot:[Math.PI/2,0,0],...steel,color});
  for (const sign of [-1,1]) {
    // A masonry rebate and two cheek irons guide each end continuously. The
    // lintels bridge the slot. The posts stand on stone on either side of it.
    const z = sign*track;
    bbox(g,1.13,deck,.59,{at:[gateX,deck/2,sign*4.73],bevel:.035,
      color:0xada48e,layer:T.FREESTONE,col:true});
    for (const face of [-1,1]) {
      g.box(.10,crown+.18,.31,{at:[gateX+face*.226,(crown+.18)/2,z],...steel});
    }
    for (const x of [gateX-1.02,gateX+1.20]) {
      const postZ = sign*4.02, stoneTop=deck+1.16;
      bbox(g,.67,1.16,.73,{at:[x,deck+.58,postZ],bevel:.046,color:0xb4aa93,layer:T.ROCK,col:true});
      bbox(g,.74,.18,.80,{at:[x,stoneTop-.07,postZ],bevel:.032,color:0xc1b59e,layer:T.FREESTONE,col:true});
      g.box(.42,eave-stoneTop,.48,{at:[x,(eave+stoneTop)/2,postZ],...oak,col:true});
      for (const h of [stoneTop+.16,shaftY-.67]) {
        g.box(.445,.14,.505,{at:[x,h,postZ],...steel});
      }
      g.beam([x,deck+1.2,postZ],[x,deck+3.48,sign*2.37],.17,.22,oak);
    }
    for (const h of [deck+.60,deck+3.47,crown-.19]) {
      for (const face of [-1,1]) {
        const postX = face < 0 ? gateX-1.02 : gateX+1.20;
        const trackX = gateX+face*.226;
        g.beam([postX,h,sign*4.17],[trackX,h,sign*(track+.065)],.13,.14,steel);
      }
    }
    g.box(2.77,.40,.50,{at:[gateX+.09,shaftY-.50,sign*4.02],...oak});
    bbox(g,.67,.48,.38,{at:[shaftX,shaftY-.11,sign*4.02],bevel:.055,...steel});
    axle(shaftX,shaftY,sign*4.02,.232,.42,0x8b795c);
    g.box(2.72,.28,.35,{at:[gateX+.09,eave-.08,sign*4.02],...oak});
    for (const x of [gateX-1.02,gateX+1.20]) {
      g.beam([x,eave,sign*4.02],[gateX+.09,eave+1.18,sign*4.02],.15,.18,oak);
    }
  }
  for (const x of [gateX-1.02,gateX+1.20]) {
    g.box(.25,.28,8.46,{at:[x,deck+3.48,0],...oak});
    g.box(.37,.34,8.54,{at:[x,eave-.11,0],...oak});
  }

  // Each iron drops to the same sill. Paired transverse straps meet the
  // uprights face to face. The two end stiles ride in the cheek irons.
  const bars=13;
  for (let i=0;i<bars;i++) {
    const z=track*(2*i/(bars-1)-1), outer=i===0||i===bars-1;
    g.box(.15,crown-foot,outer ? .22 : .11,{at:[gateX,(foot+crown)/2,z],...steel,col:true});
    const r=outer ? .133 : .094;
    g.cone(r,.37,4,{at:[gateX,foot-.185,z],rot:[Math.PI,Math.PI/4,0],...steel});
  }
  for (const h of [foot+.49,foot+2.39,foot+4.31,foot+6.24,foot+8.19,foot+10.17,crown-.12]) {
    for (const face of [-1,1]) {
      g.box(.062,.19,2*track+.19,{at:[gateX+face*.106,h,0],...steel,col:true});
      for (let i=0;i<bars;i+=2) {
        const z=track*(2*i/(bars-1)-1);
        g.cyl(.046,.046,.039,8,{at:[gateX+face*.15,h,z],rot:[0,0,Math.PI/2],
          ...steel,color:0x786c58});
      }
    }
  }

  // Two falls leave their drums at the tangent above the lifting eyes.
  // Each drum has a continuous helical wrap terminating in the loaded fall.
  axle(shaftX,shaftY,0,.14,8.52,0x5f5b50);
  for (const side of [-1,1]) {
    const z=side*2.19, turns=7, pitch=.066;
    axle(shaftX,shaftY,z+side*turns*pitch/2,.342,.62,0x756853);
    for (const flange of [-.08,.54]) axle(shaftX,shaftY,z+side*flange,.44,.072,0x59584e);
    const pts: Point[]=[];
    for (let j=turns*12;j>=0;j--) {
      const t=j/12,a=t*Math.PI*2;
      pts.push([shaftX-.38*Math.cos(a),shaftY+.38*Math.sin(a),z+side*t*pitch]);
    }
    pts.push([gateX,crown+.20,z]);
    g.tube(pts,.032,6,{curve:false,div:pts.length-1,...rope});
    g.torus(.12,.035,7,14,{at:[gateX,crown+.12,z],rot:[0,Math.PI/2,0],...steel});
    g.box(.18,.19,.20,{at:[gateX,crown-.012,z],...steel});
  }
  // A winding chain is reachable from the walk. Its wheel keys to a small
  // pinion below the shaft. Both journals sit in the same oak end frame.
  const gearZ=3.65, pitch=.49, pinion=.18, pinionX=shaftX+.61, pinionY=shaftY-Math.sqrt((pitch+pinion)**2-.61**2);
  for (const [x,y,rad,teeth] of [[shaftX,shaftY,pitch,22],[pinionX,pinionY,pinion,8]]) {
    axle(x,y,gearZ,rad-.033,.15,0x635c4e);
    for (let i=0;i<teeth;i++) {
      const a=Math.atan2(pinionX-shaftX,pinionY-shaftY)+(i+(teeth===8 ? .5 : 0))*2*Math.PI/teeth;
      g.box(.065,.083,.135,{at:[x+Math.sin(a)*rad,y+Math.cos(a)*rad,gearZ],rot:[0,0,-a],...steel});
    }
  }
  bbox(g,.39,.36,.36,{at:[pinionX,pinionY,4.02],bevel:.04,...steel});
  axle(pinionX,pinionY,3.73,.079,.86,0x84785e);
  axle(pinionX,pinionY,3.34,.36,.11,0x665e50);
  const chain: Point[]=[];
  for (let i=0;i<=12;i++) {
    const a=Math.PI*i/12;
    chain.push([pinionX+.375*Math.cos(a),pinionY+.375*Math.sin(a),3.34]);
  }
  const pull=deck+1.06;
  for (let i=0;i<=10;i++) {
    const a=Math.PI*i/10;
    chain.push([pinionX-.375*Math.cos(a),pull-.24*Math.sin(a),3.34]);
  }
  chain.push(chain[0]);
  g.tube(chain,.025,6,{curve:false,div:chain.length-1,...steel});
  g.at(gateX+.09,eave,0,0,()=>gableRoof(g,2.66,8.48,1.43,{ov:.28,tiles:true,color:0x65665f,trim:0x544c3c}));
}

export function foundryPortal(g: Geo, wallHeight: number) {
  // The existing wall walk crosses the bridge. Give the camera and projectiles
  // a matching curved underside as well as the walkable deck on top.
  const spans = 16, span = 10 / spans;
  for (let i = 0; i < spans; i++) {
    const z = -5 + (i + 0.5) * span;
    const head = spring + rise * Math.sqrt(1 - (z / radius) ** 2);
    for (const [lo, hi] of barrelRuns) {
      g.colBox(hi-lo, wallHeight-head, span, { at: [(hi+lo)/2, (wallHeight+head)/2, z] });
    }
  }
  for (const [lo, hi] of barrelRuns) layVaultSoffit(g, lo, hi, Math.round(1219 + hi * 10));
  const sectors = 23;
  const stoneEdge = { color: 0xafa38c, layer: T.ROCK };
  for (let i = 0; i < sectors; i++) {
    const a = Math.PI * i / sectors, b = Math.PI * (i + 1) / sectors;
    for (const [lo, hi] of barrelRuns) {
      const innerA = archPoint(hi, a, radius, rise), innerB = archPoint(hi, b, radius, rise);
      slab(g, [innerA, innerB, [hi, wallHeight, innerB[2]], [hi, wallHeight, innerA[2]]], [lo-hi, 0, 0],
        { color: 0xa39984, layer: T.FREESTONE, uvScale: .41 }, { color: 0x887f70, layer: T.FREESTONE });
    }
    for (const x of [gateX-slotHalf-.025,gateX+slotHalf+.21,2.73]) {
      const rib = [archPoint(x, a, radius - 0.13, rise - 0.15), archPoint(x, b, radius - 0.13, rise - 0.15),
        archPoint(x, b, radius + 0.04, rise + 0.04), archPoint(x, a, radius + 0.04, rise + 0.04)];
      slab(g, rib, [-0.19, 0, 0], { color: iron, layer: T.METAL }, { color: iron, layer: T.METAL });
    }
    for (const side of [-1, 1]) {
      // Three depths give the springing and crown a readable shadow from the field.
      const archBand = (x: number, innerWidth: number, innerHeight: number, outerWidth: number, outerHeight: number,
        depth: number, col: number, layer: number, joint: number) => {
        const p = [archPoint(side * x, a + joint, innerWidth, innerHeight), archPoint(side * x, b - joint, innerWidth, innerHeight),
          archPoint(side * x, b - joint, outerWidth, outerHeight), archPoint(side * x, a + joint, outerWidth, outerHeight)];
        if (side < 0) p.reverse();
        slab(g, p, [-side * depth, 0, 0], { color: col, layer, uvScale: 0.45 }, stoneEdge);
      };
      archBand(5.74, 4.98, 6.07, 5.42, 6.48, 0.78, iron, T.METAL, 0);
      const key = i === 11;
      archBand(key ? 6.58 : 6.19, 5.43, 6.47, key ? 7.38 : 6.87, key ? 8.70 : 8.10, 1.08,
        key ? 0xd2c9b6 : limestone[(i * 3) % limestone.length], T.FREESTONE, 0.0046);
      // The extrados has a projecting rain hood on the exposed field side.
      if (side > 0) archBand(6.42, 6.85, 8.08, 7.14, 8.38, 0.73, 0x9d9583, T.ROCK, 0.0014);
    }
  }
  for (const side of [-1, 1]) {
    // Stone jambs directly support the segmental arch instead of disappearing into the facade.
    for (const xSide of [-1, 1]) {
      g.colBox(1.32, spring, 1.75, { at: [xSide * 5.64, spring / 2, side * 5.875] });
      for (let row = 0; row < 8; row++) {
        const w = row % 2 ? 1.61 : 1.87, h = spring / 8;
        bbox(g, 1.32, h - 0.023, w, { at: [xSide * 5.64, (row + 0.5) * h, side * (5.00 + w / 2)],
          bevel: 0.047, color: limestone[row % limestone.length], layer: T.ROCK, uvScale: 0.21, col: 'none' });
      }
      bbox(g, 1.65, 0.38, 2.08, { at: [xSide * 5.75, spring - 0.17, side * 6.03],
        bevel: 0.07, color: 0xc5baa5, layer: T.ROCK, col: 'none' });
    }
    // The heavy doors park against timber buffers on a solid curb. Fill
    // the dead space between the door and tower on both sides of the road.
    bbox(g, 1.24, 2.25, 4.87, {at: [6.08, .86, side * 7.56], bevel: .07,
      layer: T.FREESTONE, color: 0x958775, col: 'none'});
    for (let i = 0; i < 4; i++) {
      g.box(.22 + .14*i, 2.25, .29, {at: [6.66 + .07*i, 1, side * (5.65 + 1.26*i)],
        layer: T.TIMBER, color: 0x705137, col: 'none'});
    }
    g.colBox(1.94, 2.42, 4.94, {at: [6.35, .91, side * 7.51]});
    openLeaf(g, side);
  }
  raisedGrille(g, wallHeight);
}

/** The roof is carried on masonry shoulders with an open, arched bell chamber.
 * Leave the town-facing side open to the existing wall-walk. */
export function gateTowerFront(g: Geo, z: number, wallHeight: number) {
  quarryCourses(g, 5.54, z - 2.95, z + 2.95, wallHeight - 0.42, 1301 + z);
  const center = wallHeight + 1.72, span = 1.28;
  for (const flank of [-1, 1]) {
    const zz = z + flank * 2.22;
    bbox(g, 1.95, 3.76, 1.86, { at: [4.93, wallHeight + 1.83, zz], bevel: 0.10,
      color: 0xc1b69e, layer: T.ROCK, uvScale: 0.32, col: 'none' });
  }
  for (let i = 0; i < 11; i++) {
    const a = Math.PI * i / 11, b = Math.PI * (i + 1) / 11;
    const p = (t: number, r: number): Point => [5.94, center + Math.sin(t) * r, z + Math.cos(t) * r];
    slab(g, [p(a + 0.004, span), p(b - 0.004, span), p(b - 0.004, 2.04), p(a + 0.004, 2.04)], [-1.82, 0, 0],
      { color: limestone[(i + 2) % limestone.length], layer: T.FREESTONE, uvScale: 0.5 }, { color: shadow, layer: T.ROCK });
  }
  bbox(g, 2.30, 0.43, 6.58, { at: [4.94, wallHeight + 3.88, z], bevel: 0.085, color: 0xc9bda7, layer: T.ROCK, col: 'none' });
  if (z < 0) {
    g.box(0.45, 0.42, 3.28, { at: [4.60, center + 0.84, z], color: 0x68553f, layer: T.TIMBER, col: 'none' });
    const bell = { color: 0x8e7958, layer: T.BRASS, col: 'none' } as const;
    g.cyl(0.29, 0.47, 0.72, 16, { at: [4.60, center + 0.29, z], ...bell });
    g.cyl(0.47, 0.65, 0.28, 16, { at: [4.60, center - 0.21, z], ...bell });
    g.cyl(0.65, 0.70, 0.11, 16, { at: [4.60, center - 0.40, z], ...bell });
    g.ico(0.13, 1, { at: [4.60, center - 0.51, z], color: iron, layer: T.METAL, col: 'none' });
  }
}
