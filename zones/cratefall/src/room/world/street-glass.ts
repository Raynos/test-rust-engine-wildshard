import { T } from '../gfx/textures.ts';
import type { Raw } from './props.ts';

export type Room = 'casement' | 'home' | 'inn' | 'loft' | 'arms' | 'side';

/** A shallow recess between the back of the room and the existing glazing bars.
 * The upper lights take the sky. A warm patch spills across the table even by
 * day, while the surrounding glass uses the world's dusk response. All surfaces
 * share the static batch and stay below the lamp bake threshold. */
export function roomPane(r: Raw, w: number, h: number, z: number, heat: number, room: Room, seed: number) {
  const g = r.geo, trim = g.trim, lod = g.lodK;
  // Let the low-poly glazing survive the heavier frame at phone distance.
  g.lodK *= 1.55;
  g.trim = true;
  g.group(() => {
    const at = (u: number, v: number, dz = 0, k = 1) =>
      r.v((u-.5)*w,(v-.5)*h,z+dz,0,0,1,u,v,k);
    const edge = seed%2 ? .38 : .62;
    // Split exactly under the transom. Interpolating from positive emission
    // (the warm tabletop) to negative (dusk glass) would draw a dark seam.
    const rail = room === 'loft' || room === 'arms' ? .32 : .34;
    for (const upper of [false,true]) {
      let last: number[] = [];
      for (const v of upper ? [rail,.64,1] : [0,rail]) {
        const row: number[] = [];
        for (const u of [0,edge,1]) {
          const centre = u === edge;
          const falloff = centre ? 1 : u === 0 ? .32 : .46;
          const warm = heat * falloff * (v === 0 ? .62 : v === rail ? 1 : v === .64 ? .53 : .07);
          const tint = warm > .55 ? 0xffc57b : warm > .28 ? 0xd9a26a : warm > .12 ? 0x95765c :
            v === 1 ? 0x71949a : v === 0 ? 0x303e3c : 0x48646c;
          r.mat(tint,T.TILE,upper ? -.62*warm : .43*warm);
          row.push(at(u,v,0,centre ? 1 : .74));
        }
        if (last.length) for (let i=0;i<2;i++) r.quad(last[i],last[i+1],row[i+1],row[i]);
        last = row;
      }
    }

    // Backlit silhouettes sit between the glass and the lead strips.
    const strip = (x0: number,x1: number,y0: number,y1: number,depth = .015) =>
      r.quad(at(x0,y0,depth),at(x1,y0,depth),at(x1,y1,depth),at(x0,y1,depth));
    const bottle = (x: number, height: number) => {
      const y = .09+height*.67;
      strip(x-.056,x+.056,.08,y);
      r.quad(at(x-.056,y,.015),at(x+.056,y,.015),at(x+.02,y+.035,.015),at(x-.02,y+.035,.015));
      strip(x-.02,x+.02,y+.035,.09+height);
    };
    r.mat(0x3a3228,T.TIMBER);
    strip(0,1,0,.092);
    if ((room === 'inn' && seed%2===0) || (room === 'home' && seed%4 === 1)) {
      bottle(.24,.27); bottle(.385,.19);
      if (room === 'inn') bottle(.74,.23);
    } else if (room === 'arms' && seed===1) {
      // Two long, differently raked blades on the armourer's rack.
      for (const x of [.22,.62]) {
        const lean = x < .4 ? .15 : .06;
        r.quad(at(x,.09,.016),at(x+.08,.09,.016),at(x+lean+.07,.48,.016),at(x+lean,.48,.016));
        r.tri(at(x+lean,.48,.016),at(x+lean+.07,.48,.016),at(x+lean+.046,.59,.016));
        strip(x-.065,x+.143,.115,.148,.02);
      }
    } else if (room === 'loft') {
      // The pattern maker's wheel and its axle sit on a short bearing block.
      if (seed === 2) {
        const point = (a:number,d:number) => at(.49+Math.cos(a)*d,.319+Math.sin(a)*d*w/h,.021);
        for (let i=0;i<12;i++) {
          const a=i*Math.PI/6, b=(i+1)*Math.PI/6;
          r.quad(point(a,.389),point(b,.389),point(b,.31),point(a,.31));
          if (i%2===0) r.quad(point(a,.32),point(a+.19,.32),point(a+2.2,.055),point(a-1.4,.055));
        }
        strip(.45,.53,.08,.325);
      } else if (seed === 3) {
        strip(.03,.8,.09,.175);
        for (const x of [.18,.33,.47]) strip(x,x+.087,.174,.46-.43*x);
      }
    }
    // Gathered linen with a turned hem, or a partly lowered workroom blind.
    if ((room === 'home' && seed%3 !== 0) || room === 'inn') {
      r.mat(room === 'home' ? 0xb69770 : 0x984e35,T.CANVAS,.09);
      for (const s of [0,1]) {
        if (room === 'home' && seed%2 && s) continue;
        const f = (x:number,y:number,k:number) => at(s ? 1-x : x,y,.031,k);
        const a = f(0,.01,.46), b = f(.21,.01,.88), c = f(.10,.37,.63);
        const d = f(.24+(seed%3)*.046,1,1.14), e = f(0,1,.57), tie = f(0,.37,.46);
        if (s) { r.quad(tie,c,b,a); r.quad(e,d,c,tie); }
        else { r.quad(a,b,c,tie); r.quad(tie,c,d,e); }
      }
    } else if (room === 'loft' && (seed===0 || seed===5)) {
      r.mat(0xb9996b,T.CANVAS,.10);
      const y = seed===0 ? .53 : .74;
      strip(0,1,y,1,.025);
      r.mat(0x5b3e2c,T.TIMBER);
      strip(0,1,y-.025,y,.027);
    }
    // Narrow dark lead strips remain readable when the kit's fine joinery
    // falls out of the distance LOD. Keep them behind the oak moulding.
    if (room === 'home' || room === 'inn' || room === 'casement') {
      r.mat(0x463e30,T.TIMBER);
      strip(.48,.52,0,1,.058);
      strip(0,.03,0,1,.052);
      strip(.97,1,0,1,.052);
      strip(0,1,.965,1,.052);
      for (const y of [rail,.67]) strip(0,1,y-.016,y+.016,.055);
    }
  });
  g.trim = trim; g.lodK = lod;
}
