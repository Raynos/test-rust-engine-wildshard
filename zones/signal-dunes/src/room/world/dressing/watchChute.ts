import * as THREE from 'three';
import { G } from '../../core/g.ts';
import { addStaticGeometry, markSandSurface } from '../../core/physics.ts';
import { DUST, S, Area, M, boulder, sheetGeo } from './kit.ts';
import { smoothstep, noise2, mulberry32 } from '../../core/math.ts';
import { WATCH_RUN as SPINE } from '../watchRun.ts';
import { PAL } from './furniture.ts';

// A sand-filled trough against the northeast face of Lastwater Rock. The archive and workshop
// remain on the south side. The toe opens on the service path behind the Warden's hall.
const SIDES = [-3.0, -2.58, -2.03, -1.52, -0.96, -0.54, 0, 0.54, 0.96, 1.52, 2.03, 2.58, 3.0];
const CROWN = [0.83, 0.58, 0.27, 0.12, 0.02, -0.017, 0, -0.017, 0.02, 0.12, 0.27, 0.58, 0.83];
const IDENTITY = new THREE.Matrix4();

export function watchChuteSpine(): { x: number; y: number; z: number }[] {
  return SPINE.map(([x, y, z], i) => ({ x, y: i === SPINE.length - 1 ? (G.terrain?.heightAt(x, z) ?? y) + 0.06 : y, z }));
}

function azimuth(s: ReturnType<typeof watchChuteSpine>, i: number): [number, number] {
  const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)];
  const size = Math.hypot(b.x - a.x, b.z - a.z);
  return [(b.z - a.z) / size, (a.x - b.x) / size];
}

function deckGeometry(position: number[], indices: number[], uv: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function buildWatchChute(parent: THREE.Object3D): void {
  const anchors = watchChuteSpine();
  const curve = new THREE.CatmullRomCurve3(anchors.map(({ x, y, z }) => new THREE.Vector3(x, y, z)));
  const divisions = (anchors.length - 1) * 4;
  const s = curve.getPoints(divisions);
  const A = new Area('lastwater-sand-chute', 533, DUST.sand, 'tan');
  const p: number[] = [], t: number[] = [], uv: number[] = [];
  const sand: number[] = [], prints: number[] = [];
  let run = 0;
  for (let i = 0; i < s.length; i++) {
    const row = s[i];
    const [nx, nz] = azimuth(s, i);
    if (i > 0) run += Math.hypot(row.x - s[i - 1].x, row.z - s[i - 1].z);
    const width = (0.85 + 0.12 * Math.sin(i * 0.1975)) * (1 + 0.55 * Math.max(0, 1 - (divisions - i) / 7));
    const fade = Math.min(1, i / 4.8, (divisions - i) / 4.8);
    for (let j = 0; j < SIDES.length; j++) {
      const offset = SIDES[j] * width;
      const z = row.z + nz * offset;
      const x = row.x + nx * offset;
      const shoulder = CROWN[j] * (0.89 + 0.11 * Math.sin(i * 0.79 + j * 0.37));
      const y = i === divisions ? A.h(x, z) + 0.055 : row.y + shoulder * fade;
      p.push(x, y, z);
      uv.push(offset, run);
      // Packed sand in the trough. Expose the iron-stained shoulder where
      // the wall catches the wind, leaving a pair of polished heel tracks.
      const edge = smoothstep(.97, 2.5, Math.abs(offset) + .44*noise2(run*.34,offset,127));
      const track = Math.abs(offset - .27*Math.sin(run*.49));
      const drag = Math.exp(-(((track - .49)*3.1)**2));
      sand.push(.83 - .49*edge + .03*drag + .14*noise2(run*.21,offset*1.8,62));
      prints.push(.41*edge + .17*drag, .24*noise2(run*.3,offset*3,141)-.34*drag);
      if (i < s.length - 1 && j < SIDES.length - 1) {
        const a = i * SIDES.length + j;
        const b = a + SIDES.length;
        t.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const ribbon = deckGeometry(p, t, uv);
  ribbon.setAttribute('aDust', new THREE.Float32BufferAttribute(sand, 1));
  ribbon.setAttribute('aHollow', new THREE.Float32BufferAttribute(prints, 2));
  A.rocks.add(ribbon, IDENTITY);
  ribbon.dispose();

  // Keep the terrace edge and its shadow solid. Both walls go down
  // to the basin floor, even behind the archive and out of sight.
  const hull = [...p], hullFaces = [...t];
  const sides: number[] = [];
  const rows = BANK_LAYERS + 1;
  for (const side of [-1, 1]) {
    const { pos, faces } = sculptBank(A, s, side, p);
    const base = hull.length / 3;
    sides.push(base);
    hull.push(...pos);
    hullFaces.push(...faces.map((n) => n + base));
  }
  // A closed support stops a save or rescue from interpreting the footing as a hidden room.
  for (let i = 0; i < s.length - 1; i++) {
    const end = i * rows + rows - 1;
    const l = sides[0] + end;
    const r = sides[1] + end;
    hullFaces.push(l, r, l + rows, r, r + rows, l + rows);
  }
  for (const row of [0, s.length - 1]) {
    const rim: number[] = [];
    for (let j = 0; j < SIDES.length; j++) rim.push(row * SIDES.length + j);
    for (let j = 1; j < rows; j++) rim.push(sides[1] + row * rows + j);
    for (let j = rows - 1; j > 0; j--) rim.push(sides[0] + row * rows + j);
    const centre = hull.length / 3;
    for (let a = 0; a < 3; a++) hull.push(rim.reduce((total, n) => total + hull[n * 3 + a], 0) / rim.length);
    for (let i = 0; i < rim.length; i++) {
      const a = rim[i], b = rim[(i + 1) % rim.length];
      if (row === 0) hullFaces.push(centre, b, a);
      else hullFaces.push(centre, a, b);
    }
  }
  const solid = new THREE.BufferGeometry();
  solid.setAttribute('position', new THREE.Float32BufferAttribute(hull, 3));
  solid.setIndex(hullFaces);
  markSandSurface(addStaticGeometry(solid, IDENTITY),t.length/3);
  solid.dispose();

  mouth((x,y,z) => A.post(x, y + .25, z, 1.5, .11));
  A.finish(parent);
}

// Strike the wall in horizontal courses. The hard cap hangs out from the
// chute, then soft layers undercut it. The irregular return to the deck
// shares every vertex at the sand seam. Use those same triangles for
// contact so that a sideways jump lands on the wall and the camera stops.
const BANK_LAYERS=17;
function sculptBank(A:Area, spine:THREE.Vector3[], side:number, deck:number[]) {
  const seed = side < 0 ? 847 : 359;
  const roll = mulberry32(seed);
  const pos:number[]=[], faces:number[]=[], uv:number[]=[], dust:number[]=[], cavity:number[]=[];
  const layers=BANK_LAYERS;
  const crown=(i:number) => {
    const lobe = (a:number,b:number,h:number)=>h*Math.exp(-(((i-a)/b)**2));
    return side < 0
      ? lobe(7,2.7,1.91)+lobe(12.7,2.15,2.64)+lobe(16.5,1.29,.91)+lobe(21,2.96,3.1)+lobe(27.3,1.7,.86)
      : lobe(9,3.1,2.82)+lobe(15.36,2.64,2.37)+lobe(18,2.1,1.13)+lobe(24,1.53,1.67)+lobe(28.2,1.2,.79);
  };
  const width=spine.length-1;
  for(let i=0;i<=width;i++) {
    const [nx,nz]=azimuth(spine,i);
    const start=(i*SIDES.length+(side<0?0:SIDES.length-1))*3;
    const x=deck[start],y=deck[start+1],z=deck[start+2];
    const bottom=Math.min(y-.24, A.h(x,z)-.48);
    const ease=smoothstep(0,5.7,i)*(1-smoothstep(width-9,width,i));
    const lift=ease*(.33+crown(i)+.44*noise2(i*.95,4,seed));
    const shoulder=.035+ease*(.705+lift*.22+.53*noise2(i*.57,24,seed));
    const prominence=.43*noise2(i*.31,2,seed)+.3*noise2(i*.97,21,seed+1);
    const joint=Math.abs(noise2(i*.31,10,seed+15));
    const notch=1-smoothstep(.023,.18,joint);
    for(let j=0;j<=layers;j++) {
      const t=Math.max(0,(j-3)/(layers-3));
      const step=(y+lift*.95-bottom)/(layers-3);
      const roof=j<=3;
      // Pull each point towards a nearby dipping bed without ever
      // changing the order of adjacent rows in this column.
      const h=y+lift*.95-t*(y+lift*.95-bottom);
      const band=(h+x*.034+z*.019+.16*Math.sin(i*.6))*.45;
      const d=(Math.round(band)-band)*Math.min(step,2.22)*.73;
      const level=roof ? y+lift*[0,.78,1,.95][j] : h+d*(1-t**4);
      const ledge=.18*Math.sin(level*2.68+x*.14+z*.082);
      const course=.39*noise2(i*.16,level*.52,seed+1)+.16*noise2(i*.89,level,seed+71);
      const heel=smoothstep(.75,1,t);
      const radial=roof ? shoulder*[0,.32,.74,1][j] :
        shoulder*(1-t)+2.66*t + ease*((prominence+course+ledge-.28*notch)*(1-heel*.82)+.41*heel);
      const along=ease*(roof ? j*.045*noise2(i*.65,j,seed+34) : .18*noise2(i*.62,level*.75,seed+86));
      pos.push(x+nx*side*radial-nz*along,level,z+nz*side*radial+nx*along);
      uv.push(x,level);
      dust.push(j===0?.39:roof?.27+.12*roll():.07+.36*heel);
      cavity.push(j===0?.43:Math.min(.92,.39*notch+.48*heel+Math.max(0,-course)*.84),.41*course+.27*prominence);
      if(i===width||j===layers)continue;
      const a=i*(layers+1)+j, b=a+layers+1;
      if(side>0)faces.push(a,b,a+1,a+1,b,b+1);
      else faces.push(a,a+1,b,a+1,b+1,b);
    }
    // Steps where the top of one buttress fell onto the next bed.
    if(i<2||i>width-2)continue;
    const main=(side>0?[7,10,16,18,22,26]:[6,11,15,20,24]).includes(i);
    const stone=main ? .89+roll()*.65 : .14+roll()*.59;
    const depth=shoulder*.67;
    const height=main ? 1.12+roll()*1.61 : stone*1.12;
    const axis=Math.atan2(nx,nz);
    // Cover the inner part of each block. Low reliefs point up the run.
    const inset=main ? .13 : .48;
    const dip=main ? 0 : .43*smoothstep(4,12,i)*(1-smoothstep(25,36,i));
    A.rocks.add(boulder((i+seed)%12,main?3:2,4.7),M(
      x+nx*side*depth, y+lift*.74-height*inset, z+nz*side*depth,
      axis+.34*(roll()-.5),.095*(roll()-.5),.18*(roll()-.5)+dip,
      [stone*1.19,height,Math.min(stone*.9,depth+.23)]),main);
    // Loose flakes nest between two of this row's actual deck samples.
    // A fixed drop from the rim left them hanging in space on the steep run.
    if (i>4 && roll()<.67) {
      const shift=1+(roll()>.48?1:0);
      const j=start-side*shift*3, k=j-side*3;
      const w=roll(), r=.064+.16*roll();
      const sample=(a:number)=>deck[j+a]*(1-w)+deck[k+a]*w;
      A.rocks.add(boulder((i+seed)%7,1,3.2),M(
        sample(0),sample(1)-.074*r,sample(2),
        axis-.28*roll(),.23*side,.56,[r*1.3,r*.81,r]),false,.31);
    }
  }
  const wall=deckGeometry(pos,faces,uv);
  wall.setAttribute('aDust',new THREE.Float32BufferAttribute(dust,1));
  wall.setAttribute('aHollow',new THREE.Float32BufferAttribute(cavity,2));
  A.rocks.add(wall,IDENTITY);
  wall.dispose();
  return {pos,faces};
}

function mouth(visit:(x:number,y:number,z:number,side:number,yaw:number)=>void) {
  const anchors=watchChuteSpine(), lip=anchors[1], [lx,lz]=azimuth(anchors,1);
  for(const side of [-1,1]) visit(lip.x+lx*side*2.15, lip.y, lip.z+lz*side*2.15, side, Math.atan2(lx,lz));
}

// Sew the two watch colours into the existing town draw. Their tails
// stream down the fall line even when seen edge-on from the shelter.
export function dressChute(b:Area['props']) {
  mouth((x,y,z,side,yaw)=>{
    const blue=side<0?PAL.saffron:PAL.indigo;
    const kit={ground:null,color:PAL.woodDark,surf:S.WOOD};
    b.frame(x,y,z,yaw,()=>{
      b.cyl(0,-.37,0,.068,.105,2.91,{...kit,seg:7});
      b.cyl(0,2.54,0,.026,.095,.23,{ground:null,color:PAL.brass,surf:S.METAL,seg:6});
      b.beam(0,2.36,-.1*side,0,2.29,.88*side,.061,{...kit,round:true});
      for(const h of [.68,.74,1.22,2.28,2.38,2.48]) b.cyl(0,h,0,.103,.098,.057,{
        seg:7,surf:S.CLOTH,color:h===1.22?PAL.cream:blue,ground:null});
      const v=(down:number,across:number,h:number)=>new THREE.Vector3(-down,h,side*across);
      const flag=sheetGeo(v(.02,.12,2.335),v(.03,.79,2.27),v(.83,.89,1.15),v(.67,.22,.98),
        6,7,{sag:.09,stripes:[blue,PAL.cream,5],scallop:.11});
      b.add(flag,null,{surf:S.CLOTH,double:true,ground:null,sway:(_x,h)=>.54*Math.max(0,2.32-h)});
      flag.dispose();
      b.beam(0,1.14,0,-.82,.07,side*.25,.05,{...kit,round:true});
    });
  });
}
