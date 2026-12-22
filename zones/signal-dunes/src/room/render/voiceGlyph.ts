import type { Vector4 } from 'three';
import type { Cantor } from '../../cuts/types.ts';
import type { XY } from './embossing.ts';

export type Engraving = {pts:XY[]; width:number};

/** Drawn once in the same one-unit frame for the road, each spindle,
 * and the figure that answers it above the Cantor's hand. */
function glyph(voice:string){
  const strokes:Engraving[]=[];
  const path=(pts:XY[],width=.047)=>strokes.push({pts,width});
  const line=(pts:XY[])=>path(pts,.081);
  if(voice==='erg'){
    line([[-.79,-.24],[-.35,-.09],[.14,.37],[.59,.39],[.84,.27]]);
    path([[.01,.23],[.198,-.015],[.39,-.167],[.76,-.294]]);
    path([[-.52,-.45],[-.27,-.29],[.064,-.135],[.23,-.305]]);
  }else if(voice==='marrow'){
    for(let j=0;j<=2;j++){
      const q=.635-j*.227;
      path([[-q,-.539],[-q,.05],[-q*.723,q*.76],[0,q*1.068],[q*.723,q*.76],[q,.05],[q,-.539]],.056);
    }
  }else if(voice==='glass'){
    line([[0,-.78],[-.485,.163],[0,.701],[.485,.163],[0,-.78]]);
    path([[-.46,.143],[.46,.143]]);
    path([[0,.69],[0,-.65]]);
  }else if(voice==='high'){
    line([[-.692,-.562],[-.23,.56],[.014,-.225],[.36,.422],[.712,-.525]]);
    path([[-.693,-.56],[0,-.412],[.71,-.524]]);
    path([[-.433,-.09],[-.313,-.17],[-.231,-.011],[-.096,-.137]]);
  }
  return strokes;
}

export const VOICE_GLYPH:Readonly<Record<string,Engraving[]>>={
  erg:glyph('erg'),marrow:glyph('marrow'),glass:glyph('glass'),high:glyph('high'),
};

/** The same centre and radius drive the image and its reflection in the
 * wet pavement. An open shutter immediately extinguishes the last note. */
export function handSeal(point:Vector4,c:Cantor|undefined,quiet:boolean){
  point.w=0;
  if(!c?.alive||!c.engaged||c.stage!==1||!c.score.chord||c.silent)return 1;
  const j=c.score.chord-1;
  const age=Math.max(0,(c.pose.progress??0)*4-j);
  if(age>=1)return 1;
  const hand=c.score.wrist[j], sign=j%2?-1:1;
  const rx=-Math.cos(c.yaw),rz=Math.sin(c.yaw);
  const reach=j<2 ? .676 : .82;
  const out=sign*(quiet ? reach+.06 : reach+(j<2?.224:.344)*Math.sin(Math.PI*age));
  point.set(hand.x+rx*out-rz*.22,hand.y+(j<2?.301:-.105),hand.z+rz*out+rx*.22,
    quiet ? .534 : .587-.103*age+.083*Math.sin(Math.PI*age*1.4));
  return age;
}
