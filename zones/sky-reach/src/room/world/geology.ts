/** The reach was torn away in sheets. The old seabed still dips under every
 * island on the same bearing. Cliff cuts and the close stone material share
 * this function in world metres, even across the gaps. */
import { clamp, noise2, smoothstep } from '../util/noise.ts';
import { Rng } from '../util/rng.ts';
import type { IslandDef } from './island.ts';

export function strike(x:number,z:number) {
  return 1.82*Math.sin(x*.051+z*.029)+1.34*Math.sin(z*.039-x*.024)+.167*z-.104*x;
}
export const ROCK_BED=5.45;
export const BED_GLSL=/* glsl */ `
float rockBed(vec3 p) {
  float cut=1.82*sin(p.x*.051+p.z*.029)+1.34*sin(p.z*.039-p.x*.024)+.167*p.z-.104*p.x;
  return (p.y-cut)/5.45;
}
`;

type Formation='buttress'|'hanging'|'karst'|'split'|'spire'|'plate';
const key:Record<string,Formation>={
  westgate:'buttress', kitewick:'split', orchard1:'karst', orchard2:'hanging',
  goatfell:'plate', lanternwood:'hanging', millstone:'plate', windfall:'karst',
  eastgate:'karst',northgate:'spire',southgate:'plate',heights_dock:'buttress',
  shrine_echo:'split',shrine_gale:'spire',shrine_ember:'buttress',
  highmeadow:'plate',storm_crown:'buttress',smugglers_hollow:'karst',
  mushroom_terraces:'hanging',sunken_belfry:'split',rootfall:'hanging',
};
type Fault = { x:number; z:number; width:number; amount:number; depth:number; skew:number };

export class Geology {
  readonly type:Formation;
  readonly flutes:number;
  private readonly faults: Fault[]=[];
  private readonly tilt:number;
  private readonly phase:number;
  readonly tiny:boolean;
  readonly def: IslandDef;
  constructor(def:IslandDef) { this.def = def;
    const r=new Rng(def.seed*739+4131);
    this.tiny=def.r<6;
    this.type=key[def.id]??(def.tier==='low'?'hanging':
      r.pick<Formation>(['buttress','hanging','spire','split','plate','karst']));
    this.flutes=Math.min(34,Math.round(r.range(.60,1.14)*def.r)+4);
    this.tilt=r.range(-.46,.43);
    this.phase=r.range(0,Math.PI*2);
    const n=r.int(3,6);
    for(let i=0;i<n;i++) {
      const a=this.phase+Math.PI*2*(i+r.range(-.29,.29))/n;
      this.faults.push({x:Math.cos(a),z:Math.sin(a),width:r.range(.036,.27),
        amount:r.range(.51,1.17),depth:r.range(.24,.78),skew:r.range(-.28,.38)});
    }
  }
  /** Fracture runs and a shallow recess under each hard layer. Fade both
   * into the turf. The lower section also needs to meet the shaft exactly. */
  ledge(x:number,y:number,z:number,theta:number,t:number) {
    const d=this.def;
    const bed=(y-strike(x+d.x,z+d.z))/ROCK_BED;
    const f=bed-Math.floor(bed);
    const a=this.flutes*theta+this.phase;
    const joint=a+.36*Math.sin(3*theta)+this.tilt*y*.34;
    const flute=Math.sin(joint)*.6+.24*Math.sin(joint*2+.5)+.16*Math.sin(joint*3);
    const lip=smoothstep(.24,.97,f)-smoothstep(.939,1,f);
    const local=noise2(x*.138+z*.061,y*.097-z*.092,d.seed+68);
    const bevel=(.73*(lip-.51)+flute*.42+.45*local)*Math.min(1.68,d.r*.048)*smoothstep(0,.27,t);
    if (this.tiny || d.hole) return bevel;
    // Soft rock washes back in tongues below every inclined hard band.
    // Turn off at the very top, where walkable ground meets the cliff.
    const cell=Math.floor(bed);
    const wear=noise2(x*.087+cell*.709,z*.078-cell*.373,d.seed+913);
    const pockets=noise2(x*.329+y*.051,z*.278-y*.031,d.seed+2327);
    const seam=f+pockets*.061;
    const lower=smoothstep(.075,.34,seam)*(1-smoothstep(.554,.811,seam));
    const chink=1-smoothstep(.31,.93,Math.abs(Math.sin(joint*.47+.54*local)));
    const erosion=(1+.49*wear+.43*local)*lower + chink*(.29+.17*wear);
    const deep=this.type==='plate'?1.23:this.type==='karst'?.78:1;
    return bevel-Math.min(2.16,d.r*.066)*deep*smoothstep(0,.247,t)*erosion;
  }
  /** Fraction of the shoulder retained at each step down the keel.
   * A narrow joint can excavate a cove, but cannot change dry land. */
  keel(theta:number,t:number) {
    const a=theta+t*this.tilt;
    const x=Math.cos(a),z=Math.sin(a);
    const speed=this.tiny?1.12:1;
    const around=noise2(x*2.5-.24*t,z*2.5+t*.49,this.def.seed+33);
    let fault=0,bay=0;
    for(const f of this.faults){
      const s=1-x*f.x-z*f.z+(x*f.z-z*f.x)*f.skew*t;
      const g=1-smoothstep(0,f.width,s);
      const d=t-f.depth;
      fault=Math.max(fault,f.amount*g);
      bay=Math.max(bay,g*(1-smoothstep(0,.37,Math.abs(d))));
    }
    const flute=Math.sin(this.flutes*theta+this.phase+1.42*this.tilt*t+.73*around);
    const scallop=(around*.105+flute*.026)*speed;
    const f0=smoothstep(0,.16,t);
    const f1=1-smoothstep(.77,1,t);
    // Radii are multiplied by the local rim, preserving long coastlines.
    let width=1, drop=t, jut=0;
    switch(this.type) {
      case 'plate': // an old terrace. The broad underside ends in broken teeth.
        width=1-.27*t-.27*smoothstep(.27,.4,t)-.17*smoothstep(.79,.92,t);
        drop=.57*t+.27*Math.pow(t,3);
        jut=.15*fault-.057*bay;
        break;
      case 'buttress':
        width=1-.37*t-.19*smoothstep(.21,.29,t)-.21*smoothstep(.61,.7,t);
        drop=.96*t;
        jut=.21*fault-.16*bay;
        break;
      case 'split':
        width=1-.49*t-.135*smoothstep(.38,.48,t)-.17*smoothstep(.74,.9,t);
        drop=.97*t;
        jut=.22*fault-.33*bay;
        break;
      case 'karst':
        width=1-.58*t-.26*smoothstep(.17,.49,t);
        drop=.93*t;
        jut=.25*fault-.135*bay+.077*Math.sin(t*Math.PI*4.65);
        break;
      case 'hanging':
        width=1-.36*t-.51*smoothstep(.16,.53,t);
        drop=.81*t;
        jut=.21*fault+.072*Math.sin(t*Math.PI*4);
        break;
      case 'spire':
        width=Math.pow(1-t,.90)*(.94+.06*Math.cos(13*t));
        drop=t;
        jut=.14*fault-.1*bay;
        break;
    }
    const split=this.type==='hanging'||this.type==='plate'||this.type==='split';
    const reach=(split?.30:.16)*fault+.115*around+.032*flute;
    const radius=(width+f0*(scallop+jut)*(.62+.38*f1))*(1-smoothstep(.83,1,t));
    return {
      radius:clamp(radius,.029,1.01),
      drop:drop+reach*t*(.41+.59*f1),
      face:fault-.72*bay+.29*around+.12*flute,
    };
  }
}

/**
 * A light band can cross an entire island. The same inclined stratum
 * runs through wall and projecting blocks. Broad mineral stains cut
 * across it from the rim. Use the existing tint, occlusion and depth
 * channels, leaving both the walking surface and the geometry alone.
 */
export function bakeIslandColours(
  d: IslandDef, pos: number[], colours: number[], masks: number[],
  wall: { first: number; end: number; small: boolean },
) {
  const wet = d.biome === 'lake' || d.biome === 'forest';
  const high = d.tier === 'high';
  const pale = d.id === 'goatfell' || d.biome === 'ruin' || d.id === 'shrine_gale';
  const spacing = d.r < 11 ? .77 : high ? 1.86 : 2.35;
  const phase = (d.seed % 71) * .389;
  const scale = d.r < 11 ? .31 : .084;
  const breadth = pale ? .46 : wet ? .32 : .235;
  const light = pale ? .24 : d.biome === 'mushroom' ? .17 : .11;
  const col = new Uint8Array(masks.length * 4);
  const mat = new Uint8Array(masks.length * 4);
  const byte = (v: number) => Math.round(clamp(v, 0, 1) * 255);
  for (let v = 0; v < masks.length; v++) {
    const m = v * 4;
    const fringe = masks[v] >>> 16;
    let tint = colours[v * 3], ao = colours[v * 3 + 1], under = colours[v * 3 + 2];
    col[m + 2] = byte(tint);
    // The shaft and the turf skirt have their own boundaries.
    if (v >= wall.first && v < wall.end && !fringe) {
      const x = pos[3 * v], y = pos[3 * v + 1], z = pos[3 * v + 2];
      const bed = (y - strike(x, z)) / ROCK_BED;
      const stain = noise2(x * scale + y * .011, z * scale + y * .016, d.seed + 37);
      const band = Math.sin(bed * Math.PI / spacing + phase + .57 * stain);
      const lime = smoothstep(-.12, .71, band + stain * .56);
      const dark = 1 - smoothstep(-.98, -.62, band);
      // Keep cool stone in the recesses. The lightest bed is dry almost
      // through to the base, so its cut edge reads on the shady side too.
      const dry = lime * breadth + .13 * stain + (pale ? .23 : 0);
      tint += light + .29 * lime - .15 * dark + .18 * stain;
      ao += under * (.12 + .17 * lime) + .052 * stain - .108 * dark;
      under = under * (1 - dry) + (wet ? .17 * (1 - lime) : 0);
    }
    col[m] = byte(tint);
    col[m + 1] = wall.small ? 255 : 0;
    col[m + 3] = byte(ao);
    mat[m] = masks[v] & 255;
    mat[m + 1] = (masks[v] >>> 8) & 255;
    mat[m + 2] = byte(under);
    mat[m + 3] = fringe;
  }
  return { col, mat };
}
