import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Rng } from '../../core/math.ts';
import { S } from './kit.ts';
import type { Batch } from './kit.ts';

type Corner = readonly [x: number, y: number, z: number];
type Pigment = number | readonly number[];

interface WallEnd {
  x: number;
  z: number;
  nx: number;
  nz: number;
  feet: number;
  crest: number;
  exposed: boolean;
  shoulder?: number;
}

export interface WallSpan {
  index: number;
  start: WallEnd;
  end: WallEnd;
  merlon: boolean;
  worn: boolean;
}

const LIME = [0xc5aa82,0xc0a17a,0xbda07a,0xc7a77e,0xbfa17e] as const;
const FOOT = [0xa28868,0xa78b6d,0xac9070,0xa1896b] as const;
const FILL = 0xb18f6c;
const BIND = 0xbf9f77;
const COPE = 0xcfb08b;
const PLASTER_SHADOW = 0xbb9d77;
const SANDSTONE = 0xb39875;
const color = new THREE.Color();
const secondColor = new THREE.Color();
const ox = (hex: number, gain: number) => color.setHex(hex).multiplyScalar(gain).getHex();
const mix = (a: number,b: number,t: number) => color.setHex(a).lerp(secondColor.setHex(b),t).getHex();

/** Small per-object mesh writer. The profile's hard creases survive tiling. */
class Facing {
  private readonly vertices: number[] = [];
  private readonly colors: number[] = [];
  private readonly normals: number[] = [];
  private readonly faces: number[] = [];
  private readonly far: number[] = [];
  private hasCut = false;

  add(corners: readonly Corner[], paint: Pigment, distant: boolean | 'only' = true, reverse = false): void {
    const offset = this.vertices.length / 3;
    const ordered = reverse ? [...corners].reverse() : corners;
    const [a,b,c] = ordered;
    const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
    const vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
    const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
    const length = Math.hypot(nx,ny,nz) || 1;
    for (let i=0; i<ordered.length; i++) {
      this.vertices.push(...ordered[i]);
      this.normals.push(nx/length,ny/length,nz/length);
      const value = typeof paint === 'number' ? paint : paint[reverse ? ordered.length-1-i : i];
      this.colors.push(...color.setHex(value).toArray());
    }
    for (let i=1; i<ordered.length-1; i++) {
      if (distant !== 'only') this.faces.push(offset,offset+i,offset+i+1);
      if (distant) this.far.push(offset,offset+i,offset+i+1);
    }
    this.hasCut ||= distant !== true;
  }

  replaceCut(): void {
    this.far.length = 0;
    this.hasCut = true;
  }

  build(b: Batch, options: { tint?: number; ground?: number | null; shadowLevel?: number } = {}): void {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(this.normals,3));
    g.setIndex(this.faces);
    if (this.hasCut) g.userData.panelLevels = [this.far];
    b.add(g,null,{ surf:S.RAMMED, ground:null, ...options });
    g.dispose();
  }
}

function bedColor(y: number, pigment: number): Pigment {
  return [ox(pigment,.9+y*.07),ox(pigment,.95+y*.06),pigment,ox(pigment,1.04)];
}

export function perimeterWall(b: Batch, detail: Batch, span: WallSpan): void {
  const {index, start, end, merlon, worn} = span;
  const rng = mulberry32(0x145beb ^ Math.imul(index,0x4201));
  const skin = new Facing();
  const pigment = LIME[index % LIME.length];
  const toe = FOOT[index % FOOT.length];
  const point = (u: number, side: number, layer: number): Corner => {
    const line = (a: number, z: number) => a+(z-a)*u;
    const feet = line(start.feet,end.feet);
    const crest = line(start.crest,end.crest);
    const swell = Math.sin(Math.PI*u) * Math.sin(index*.81);
    const plinth = Math.min(crest-.18,feet+.58+Math.cos(u*Math.PI+index*.77)*.089+swell*.026);
    const lift = plinth + (crest-.15-plinth) * (.46+.054*swell);
    const levels = [feet-.81,plinth,lift,crest-.15,crest];
    const depths = [.575,.558,.501,.477,.516];
    const bevel = depths[layer] + swell * (layer<2 ? .012 : .025);
    return [line(start.x,end.x)+line(start.nx,end.nx)*side*bevel,
      levels[layer]+(layer>=3 ? swell*.054 : 0),line(start.z,end.z)+line(start.nz,end.nz)*side*bevel];
  };
  for (const side of [-1,1]) {
    const feetPaint = ox(toe,.86);
    const lowerLime = ox(mix(toe,pigment,.72),.99);
    // Carry the aged lower colour through the same vertices as the skim.
    // Actual bedding and repairs make the broken seams in front of it.
    const breaks = [0,.42 + .18*rng(),1];
    for (let i=1; i<breaks.length; i++) {
      const a = breaks[i-1], z = breaks[i];
      const lime = ox(mix(pigment, FILL, worn ? .32 : .08),.972+.061*rng());
      skin.add([point(a,side,0),point(z,side,0),point(z,side,1),point(a,side,1)],
        [feetPaint,ox(feetPaint,.977),lowerLime,lowerLime],true,side>0);
      const liftCoat = ox(lime,.962+.034*rng());
      skin.add([point(a,side,1),point(z,side,1),point(z,side,2),point(a,side,2)],
        [lowerLime,lowerLime,liftCoat,liftCoat],true,side>0);
      skin.add([point(a,side,2),point(z,side,2),point(z,side,3),point(a,side,3)],
        [liftCoat,liftCoat,ox(lime,1.034),lime],true,side>0);
      skin.add([point(a,side,3),point(z,side,3),point(z,side,4),point(a,side,4)],ox(COPE,.922+.062*rng()),true,side>0);
    }
  }
  skin.add([point(0,-1,4),point(1,-1,4),point(1,1,4),point(0,1,4)],COPE);
  for (const [u,show,shoulder] of [[0,start.exposed,start.shoulder],[1,end.exposed,end.shoulder]] as const) {
    if (!show) continue;
    for (let h=0; h<4; h++) {
      let left = point(u,-1,h), right = point(u,1,h);
      const lt = point(u,-1,h+1), rt = point(u,1,h+1);
      if (shoulder !== undefined) {
        if (lt[1] <= shoulder) continue;
        const t = Math.max(0,(shoulder-left[1])/(lt[1]-left[1]));
        left = along(left,lt,t);
        right = along(right,rt,t);
      }
      skin.add([left,right,rt,lt],h===0 ? toe : h<3 ? pigment : COPE,true,u===0);
    }
  }
  // From the well the lifts occupy only a couple of pixels. Keep both
  // tapered planes and the bedded outline without all the inset returns.
  skin.replaceCut();
  for (const side of [-1,1]) skin.add([point(0,side,0),point(1,side,0),point(1,side,4),point(0,side,4)],
    [ox(toe,.89),ox(toe,.93),pigment,ox(pigment,1.05)],'only',side>0);
  skin.add([point(0,-1,4),point(1,-1,4),point(1,1,4),point(0,1,4)],COPE,'only');
  for (const [u,edge] of [[0,start],[1,end]] as const) {
    if (edge.exposed) skin.add([point(u,-1,0),point(u,1,0),point(u,1,4),point(u,-1,4)],pigment,'only',u===0);
  }
  // The old wall used one tint draw per span and one per original merlon.
  skin.build(b,{tint:.07,ground:(start.feet+end.feet)*.5,shadowLevel:0});
  if (merlon) {
    const crown = new Facing();
    const left = .23 + rng()*.105, right = .65 + rng()*.135;
    const tip = .25 + rng() * .18;
    const crestPoint = (u: number, side: number, high: boolean): Corner => {
      const p = point(u,side*.83,4);
      return [p[0],p[1]+(high?tip+Math.sin(index+u*4)*.055:-.034),p[2]];
    };
    crown.add([crestPoint(left,-1,true),crestPoint(right,-1,true),crestPoint(right,1,true),crestPoint(left,1,true)],COPE);
    for (const side of [-1,1]) crown.add([crestPoint(left,side,false),crestPoint(right,side,false),crestPoint(right,side,true),crestPoint(left,side,true)],
      ox(pigment,side<0?.99:.92),true,side>0);
    for (const u of [left,right]) crown.add([crestPoint(u,-1,false),crestPoint(u,1,false),crestPoint(u,1,true),crestPoint(u,-1,true)],
      ox(pigment,.92),true,u===left);
    crown.build(b,{tint:.07});
  }
  // The heavily used stretches retain two older courses below the lime.
  // On the windward curtain they only show in small groups above the drift.
  const continuous = index >= 54 || index <= 4 || (index >= 10 && index <= 20);
  if (continuous || index % 5 === 0 || index % 5 === 1 || start.exposed || end.exposed) {
    const exposed = new Facing();
    for (const side of [-1,1]) {
      const aim = .28 + rng() * .44;
      const q = (u: number, y: number, depth: number): Corner => {
        const base = point(u,side,1);
        const nx = start.nx + (end.nx - start.nx) * u;
        const nz = start.nz + (end.nz - start.nz) * u;
        return [base[0] + nx * side * depth, base[1] + y, base[2] + nz * side * depth];
      };
      const mortar = ox(mix(FOOT[index % FOOT.length],FILL,.24),.93);
      if (continuous) {
        exposed.add([q(0,-.66,.008),q(1,-.66,.008),q(1,-.124,.009),q(0,-.13,.009)],
          [ox(mortar,.89),ox(mortar,.87),mortar,ox(mortar,1.018)],false,side>0);
      } else {
        exposed.add([
          q(aim-.229,-.66,.009),q(aim+.214,-.64,.011),q(aim+.242,-.35,.011),q(aim+.171,-.121,.014),
          q(aim-.018,-.067,.014),q(aim-.196,-.189,.009),q(aim-.252,-.38,.011),
        ],mortar,false,side>0);
      }
      for (let course=0; course<2; course++) {
        let u = continuous ? .011 + course * .058 : aim - .199 + course * .056;
        const endU = continuous ? .986 - course*.021 : aim + .19 - course*.047;
        while (u + .052 < endU) {
          const right = Math.min(endU,u + (continuous ? .126 : .079) + rng() * .030);
          const dy = -.538+course*.213+rng()*.026;
          const h = .186+rng()*.027;
          const depth = .026+rng()*.024;
          const stone = (t: number, y: number, inset: number) => q(u+(right-u)*t,dy+y,inset);
          const tint = ox(mix(SANDSTONE,BIND,.22),.809+.191*rng()+course*.022);
          const face = [stone(.057,0,depth),stone(.91,-.008,depth),stone(1,.04,depth),
            stone(.91,h,depth),stone(.053,h+.006,depth),stone(0,h-.036,depth)];
          exposed.add(face,tint,false,side>0);
          exposed.add([face[4],face[3],stone(.92,h+.038,.012),stone(.068,h+.044,.012)],ox(tint,1.105),false,side>0);
          exposed.add([face[2],face[3],stone(.97,h+.035,.012),stone(1,.034,.012)],ox(tint,.91),false,side>0);
          u = right + .004 + rng() * .009;
        }
      }
    }
    exposed.build(detail,{shadowLevel:0});
  }
  // Trowelled repairs feather back into the limewash. Only the small dry
  // lip is raised enough to catch light at the normal playing distance.
  if (index % 7 === 1 || index % 7 === 6) {
    const patch = new Facing();
    for (const side of [-1,1]) {
      const u = .30 + rng() * .35, v = .25 + rng() * .22;
      const w = .17 + rng() * .12, h = .13 + rng() * .12;
      const onWall = (s: number, t: number, depth: number): Corner => {
        const p = t<.46 ? along(point(s,side,1),point(s,side,2),t/.46)
          : along(point(s,side,2),point(s,side,3),(t-.46)/.54);
        return [p[0]+side*start.nx*depth,p[1],p[2]+side*start.nz*depth];
      };
      const worn = ox(mix(pigment,COPE,.27),.956 + rng() * .06);
      const substrate = ox(mix(FOOT[index % FOOT.length],pigment,.86),.998);
      const shape = Array.from({length:9},(_,i)=>{
        const angle = i / 9 * Math.PI * 2;
        const su = Math.cos(angle) * (.8 + rng()*.22);
        const tv = Math.sin(angle) * (.78 + rng()*.22);
        return [su,tv] as const;
      });
      const skirt = shape.map(([sa,tv])=>onWall(u+w*sa,v+h*tv,.006));
      const skim = shape.map(([sa,tv],i)=>onWall(u+w*sa*(.78+.067*Math.sin(i)),v+h*tv*.73,.017+ .003*Math.sin(i*1.78)));
      const middle = onWall(u+.011,v-.027,.018);
      for (let i=0; i<shape.length; i++) {
        const j = (i+1)%shape.length;
        const tint = ox(worn,1.009+.044*Math.sin(i*1.29+index));
        patch.add([skirt[i],skirt[j],skim[j],skim[i]],
          [substrate,substrate,tint,tint],false,side>0);
        patch.add([skim[i],skim[j],middle],[tint,tint,worn],false,side>0);
      }
    }
    patch.build(detail,{shadowLevel:0});
  }
}

interface Tower {
  width: number;
  depth: number;
  crown: number;
  body: number;
  plaster: number;
  gated: boolean;
  dye?: number;
}

function towerRing(y: number, width: number, depth: number, chip: number): Corner[] {
  return [[-width+chip,y,depth],[width-chip,y,depth],[width,y,depth-chip],
    [width,y,-depth+chip],[width-chip,y,-depth],[-width+chip,y,-depth],
    [-width,y,-depth+chip],[-width,y,depth-chip]];
}

const along = (a: Corner,b: Corner,t: number): Corner => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];

function between(facing: Facing, a: readonly Corner[], b: readonly Corner[], paint: Pigment, skip?: ReadonlySet<number>, distant: boolean | 'only' = true): void {
  for (let i=0; i<a.length; i++) {
    if (skip?.has(i)) continue;
    const n = (i+1)%a.length;
    facing.add([a[i],a[n],b[n],b[i]],paint,distant);
  }
}

function niche(facing: Facing, ring: readonly Corner[], top: readonly Corner[], face: number, interior: number, paint: number): void {
  const a = ring[face], z = ring[(face+1)%ring.length], c = top[face], d = top[(face+1)%top.length];
  const opening = .167;
  const lo = (1-opening)*.5, hi = 1-lo;
  const left = along(a,z,lo), right = along(a,z,hi), upRight = along(c,d,hi), upLeft = along(c,d,lo);
  facing.add([a,left,upLeft,c],paint);
  facing.add([right,z,d,upRight],paint);
  const recess = (p: Corner,m: number): Corner => [p[0]*.61,p[1]+m,p[2]-Math.sign(p[2])*interior];
  const inner = [recess(left,.048),recess(right,.048),recess(upRight,-.032),recess(upLeft,-.032)];
  facing.add([left,right,inner[1],inner[0]],ox(SANDSTONE,1.10));
  facing.add([right,upRight,inner[2],inner[1]],ox(FILL,.73));
  facing.add([upRight,upLeft,inner[3],inner[2]],ox(FILL,.82));
  facing.add([upLeft,left,inner[0],inner[3]],ox(SANDSTONE,.90));
  facing.add(inner,ox(FILL,.29));
}

function cornerStone(facing: Facing, x: number,y: number,z: number,w: number,h: number,out: number,paint: number, distant = false): void {
  const p = (sx: number, py: number, forward: number): Corner => [x+sx*w,y+py,z+Math.sign(z)*out*forward];
  const plate = [p(-.44,0,1),p(.41,-.023,1),p(.5,.058,1),p(.43,h,1),p(-.43,h-.014,1),p(-.5,h-.072,1)];
  facing.add(plate,paint,distant,z<0);
  facing.add([plate[4],plate[3],p(.46,h+.057,0),p(-.44,h+.057,0)],ox(paint,1.12),false,z<0);
}

function buildTower(b: Batch, trimBatch: Batch, tower: Tower, rng: Rng): void {
  const {width,depth,crown,body,plaster,gated,dye} = tower;
  const bodySkin = new Facing();
  const foot = -.8, plinth = gated ? .87 : .52;
  const sill = body * (gated ? .59 : .53), lintel = body * (gated ? .746 : .73);
  const inset = (y: number) => 1-.175*(y-foot)/(body-foot);
  const ring = (y: number, widen = 0, bevel = .128) => towerRing(y,width*inset(y)+widen,depth*inset(y)+widen,bevel);
  const levels = [ring(foot,.014,.093),ring(plinth,.012),ring(sill),ring(lintel),ring(body-.21),ring(body,.039)];
  const darkFoot = ox(FILL,.873), baseCoat = ox(mix(FILL,plaster,.69),.995);
  between(bodySkin,levels[0],levels[1],[darkFoot,ox(darkFoot,.965),baseCoat,baseCoat]);
  between(bodySkin,levels[1],levels[2],[baseCoat,baseCoat,plaster,ox(plaster,1.024)]);
  between(bodySkin,levels[2],levels[3],plaster,new Set([0,4]));
  niche(bodySkin,levels[2],levels[3],0,.276,plaster);
  niche(bodySkin,levels[2],levels[3],4,.297,plaster);
  between(bodySkin,levels[3],levels[4],ox(plaster,1.026));
  const roll = ring(body-.164,.045), belt = ring(body-.061,.069);
  between(bodySkin,levels[4],roll,ox(FILL,.89));
  between(bodySkin,roll,belt,ox(BIND,1.053));
  between(bodySkin,belt,levels[5],ox(PLASTER_SHADOW,.969));
  const shoulder = levels[5], ledge = ring(body+.104,.083), outer = ring(Math.max(crown-.33,body+.123),.147,.093), cap = ring(crown-.25,.132,.095);
  between(bodySkin,shoulder,ledge,ox(FILL,.83));
  between(bodySkin,ledge,outer,BIND);
  between(bodySkin,outer,cap,COPE);
  bodySkin.add(cap,ox(COPE,1.06));
  bodySkin.replaceCut();
  between(bodySkin,levels[0],shoulder,[darkFoot,darkFoot,plaster,plaster],undefined,'only');
  between(bodySkin,shoulder,cap,COPE,undefined,'only');
  bodySkin.add(cap,COPE,'only');
  bodySkin.build(b,{ tint:gated ? .05 : undefined, ground:b.ground, shadowLevel:0 });

  const trim = new Facing();
  // The repair stones bridge the battered corners instead of floating in the lime.
  for (const face of [1,3,5,7]) {
    const k = (face+1)%8;
    for (const t of [.15,.32,.52,.73,.9]) {
      if (rng() < .14) continue;
      const y = body*t;
      const lower = ring(y), upper = ring(y+(gated ? .29 : .22)+.11*rng());
      const tag = (edge: Corner, h: number): Corner => [edge[0]+Math.sign(edge[0])*h,edge[1],edge[2]+Math.sign(edge[2])*h];
      const depth = .021+.018*rng();
      const a = tag(lower[face],depth), b0 = tag(lower[k],depth), c = tag(upper[k],depth), d = tag(upper[face],depth);
      const stone = ox(mix(SANDSTONE,BIND,.28),.82+.176*rng());
      trim.add([a,b0,c,d],stone,false);
      trim.add([d,c,upper[k],upper[face]],ox(stone,1.109),false);
      trim.add([b0,lower[k],upper[k],c],ox(stone,.93),false);
    }
  }
  const footCourses = (facing: Facing, w: number, d: number): void => {
    for (const side of [-1,1]) {
      for (let course=0; course<(gated ? 3 : 2); course++) {
        const y = -.09+course*.24+.021*rng();
        let edge = -w*inset(y)+.115+course%2*.132;
        while (edge < w*inset(y)-.245) {
          const span = Math.min(w*inset(y)-edge-.11,.38+.28*rng());
          if (rng() > (gated ? .03 + course*.062 : .09+course*.225)) {
            const paint = ox(mix(SANDSTONE,BIND,.38),.76+.176*rng()+course*.037);
            cornerStone(facing,edge+span*.5,y,d*inset(y)*side,span,.209+.027*rng(),.043,paint,course===1);
          }
          edge += span+.015+.015*rng();
        }
      }
    }
  };
  footCourses(trim,width,depth);
  for (const side of [-1,1]) {
    const slab = (x: number,y: number): Corner => [x,y,side*(depth*inset(y)+.031)];
    if (dye !== undefined) {
      const y = sill-.56;
      trim.add([slab(-.213,y-.122),slab(.182,y-.135),slab(.232,y-.081),slab(.224,y+.115),
        slab(.173,y+.155),slab(-.182,y+.141),slab(-.243,y+.083)],ox(BIND,1.124),false,side<0);
      const marker = (x: number,z: number): Corner => { const m=slab(x,z); return [m[0],m[1],m[2]+side*.012]; };
      trim.add([marker(-.127,y),marker(0,y-.100),marker(.127,y),marker(0,y+.106)],ox(dye,.74),false,side<0);
    }
  }
  trim.build(trimBatch,{shadowLevel:0});
  if (gated) trimBatch.frame(0,0,0,Math.PI/2,()=>{
    const returnCourses = new Facing();
    footCourses(returnCourses,depth,width);
    returnCourses.build(trimBatch,{shadowLevel:0});
  });
  const crownY = crown-.26;
  for (const side of [-1,1]) {
    if (gated || rng()>.46) b.box((rng()-.5)*.156,crownY,side*(depth*inset(crownY)-.182),
      gated ? .49 : .385,.167+rng()*.079,.383,{ surf:S.RAMMED,color:ox(COPE,.947+rng()*.057),ground:null,taper:.126 });
    for (const edge of [-1,1]) {
      const rise = .132+rng()*(gated ? .129:.104);
      b.box(side*(width*inset(crownY)-.258),crownY,edge*(depth*inset(crownY)-.217),
        gated ? .548:.425,rise,gated ? .58:.432,{ surf:S.RAMMED,color:ox(COPE,.92+rng()*.095),ground:null,taper:.135,rz:(rng()-.5)*.066 });
    }
  }
}

export function perimeterButtress(b: Batch, height: number, seed: number): void {
  const rng = mulberry32(0x51fb4 ^ seed);
  buildTower(b,b,{ width:1.30, depth:1.30, body:height+1.37, crown:height+1.78,
    plaster:ox(LIME[(seed+2)%LIME.length],.924+rng()*.063), gated:false },rng);
}

export function perimeterGateTower(b: Batch, trimBatch: Batch, dye: number, seed: number): void {
  const rng = mulberry32(0x6fbc ^ seed);
  buildTower(b,trimBatch,{ width:1.7, depth:1.8, body:5.83, crown:6.78,
    plaster:ox(0xc3a17b,.957+rng()*.077), gated:true,dye },rng);
}
