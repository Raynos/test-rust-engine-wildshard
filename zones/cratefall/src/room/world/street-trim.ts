import { T } from '../gfx/textures.ts';
import type { Raw } from './props.ts';

/** A pair of painted boards stepped off the wall on iron pintles. The
 * lower edges have lost more paint. Close-set inn windows share a narrow gap. */
export function shutters(r: Raw, w: number, h: number, paint: number, seed: number, narrow: boolean) {
  const g = r.geo, trim = g.trim;
  g.trim = true;
  const color = paint === 0x2b7f8c ? 0x416d68 : paint === 0xb84a20 ? 0x98543a : 0x496068;
  const width = narrow ? .24 : w*.414;
  g.group(()=>{
    for (const s of [-1,1]) {
      const swing = .05+.048*((seed+s+1)%4);
      const at = (x:number,y:number,z:number,k=1) =>
        r.v(s*(w*.582+x*width),y*h,.10+x*swing+z,-s*swing/width,0,1,x*.57,y,k);
      const panel = (a:number,b:number,lo:number,hi:number,z:number,base:number) => {
        const l = s>0 ? a:b, u = s>0 ? b:a;
        r.quad(at(l,lo,z,base),at(u,lo,z,base),at(u,hi,z),at(l,hi,z));
      };
      r.mat(color,T.TIMBER);
      panel(0,1,-.54,.54,0,.43);
      r.mat(0x493e31,T.TIMBER);
      const x = s>0 ? 1:0, y = 1-x;
      r.quad(at(x,-.54,0),at(x,-.54,-.06),at(x,.54,-.06),at(x,.54,0));
      r.quad(at(y,-.54,-.06),at(y,-.54,0),at(y,.54,0),at(y,.54,-.06));
      r.quad(at(y,.54,0),at(x,.54,0),at(x,.54,-.06),at(y,.54,-.06));
      r.quad(at(y,-.54,-.06),at(x,-.54,-.06),at(x,-.54,0),at(y,-.54,0));
      r.mat(0x574f3b,T.METAL);
      for (const v of [-.34,.33]) panel(-.07,.76,v,v+.046,.009,.71);
      r.mat(0xbb9466,T.ENDGRAIN);
      panel(.04,.65,-.54,-.526,.006,.61);
    }
  });
  g.trim = trim;
}

/** Uneven evaporation line. Same world UV as the lime or masonry under
 * it, so the mortar joints survive the ochre wash and chalky salt deposits. */
export function salt(r: Raw, w: number, seed: number, pigment: number, layer: number, uv: number) {
  const g = r.geo, trim = g.trim;
  g.trim = true;
  g.group(()=>{
    let prev: number[] = [];
    const n = Math.ceil(w*1.6);
    for (let i=0;i<=n;i++) {
      const x = (i/n-.5)*w;
      const h = .13+.10*Math.sin(seed+3.3*i)+.16*Math.abs(Math.cos(i*.49+seed));
      // Keep the pale crust intermittent on a long exposed face.
      const patch = .5+.5*Math.sin(i*1.69+seed);
      r.mat(pigment,layer);
      const foot = r.vp(x,0,.008,0,0,1,uv,.52+.26*patch);
      r.mat(patch>.61 ? 0xd9cbb2 : pigment,layer);
      const chalk = r.vp(x,h,.008,0,0,1,uv,.76+.19*patch);
      r.mat(pigment,layer);
      const top = r.vp(x,.17+1.07*h,.008,0,0,1,uv);
      if (prev.length) {
        r.quad(prev[0],foot,chalk,prev[1]);
        r.quad(prev[1],chalk,top,prev[2]);
      }
      prev = [foot,chalk,top];
    }
  });
  g.trim = trim;
}

/** Dog roses taking hold at an upper timber joint. Two bent runners
 * spread sideways along the rail, then turn down under their own weight. */
export function roses(r: Raw, side: number, scale: number, seed: number) {
  const g = r.geo, trim = g.trim;
  g.trim = true;
  g.group(()=>{
    for (const branch of [0,1]) {
      const count = branch ? 6 : 10;
      let prev: number[] = [];
      for (let i=0;i<=count;i++) {
        const t = i/count, phase = seed + i*2.39 + branch;
        const x = side*(branch ? -.34*t : 1.09*Math.sin(t*1.67)) + .07*Math.cos(phase);
        const y = -.1*t - t*t*(branch ? 1.21 : .64) + .054*Math.sin(phase);
        const z = .13*t+.054*Math.sin(phase+.4);
        const point = (u:number,v:number,d:number,k=1) =>
          r.v((x+u)*scale,(y+v)*scale,(z+d)*scale,u,.42,1,0,0,k);
        r.mat(0x495231,T.FLAT);
        const a = point(-.018,0,0), b = point(.018,0,0);
        if (prev.length) r.quad(prev[0],a,b,prev[1]);
        prev = [a,b];
        for (const s of [-1,1]) {
          r.mat([0x3c5234,0x5f753a,0x728046,0x849643][(i+seed+s+1)%4],T.FLAT);
          const size = (.19+.052*Math.sin(phase+s))*(1-.36*t);
          const tip = point(s*size,-.09+.14*Math.cos(phase),.12,1.16);
          const root = point(0,0,0,.44);
          const lo = point(s*size*.59,-.135,.064,.61), hi = point(s*size*.62,.061,.078);
          if (s>0) { r.tri(root,lo,tip); r.tri(root,tip,hi); }
          else { r.tri(root,hi,tip); r.tri(root,tip,lo); }
        }
        if ((i+branch)%3===1 && t<.91) {
          r.mat(i%2 ? 0xffc395 : 0xd7654b,T.FLAT,.11);
          const centre = point(0,0,.138,.76);
          const petal = (j:number) => {
            const angle = j*Math.PI/5 + phase, d = j%2 ? .11 : .061;
            return point(d*Math.cos(angle),d*Math.sin(angle),j%2 ? .16 : .14,j%2 ? 1.22 : .78);
          };
          for (let j=0;j<10;j++) r.tri(centre,petal(j),petal(j+1));
        }
      }
    }
  });
  g.trim = trim;
}
