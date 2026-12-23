import { smoothstep } from '../core/math.ts';
import type { Vec3Like } from '../core/events.ts';
import type { ChimeSlot, UndercroftLayout } from '../dungeon/layout.ts';
import { Relief } from './embossing.ts';
import { VOICE_GLYPH } from './voiceGlyph.ts';
import { MAT_ID as M } from './undercroftStone.ts';
import type { Builder } from './undercroftStone.ts';

const B=M.bronze, G=M.gilt, S=M.carved, T=M.jade, D=M.lapis, N=M.cavity;
export const BELL_TAG=16;
export const PIVOT_Y=3.17;
export const STRIKE_Y=1.19;
// Keep the whole casting together as it passes the lens. The row can
// be nearly parallel to the view, with several bells in front of the
// courier. Keep the next bell on the far side of the player.
export function bellOcclusion(eye:Vec3Like,feet:Vec3Like,centre:Vec3Like) {
  const dx=feet.x-eye.x,dy=feet.y+1.42-eye.y,dz=feet.z-eye.z;
  const reach=Math.max(.001,Math.hypot(dx,dy,dz));
  const a=centre.x-eye.x,b=centre.y-eye.y,c=centre.z-eye.z;
  const close=1-smoothstep(.58,1.04,Math.hypot(a,c,Math.max(0,Math.abs(b)-.86)));
  const t=(a*dx+b*dy+c*dz)/(reach*reach);
  if(t<=0||t>=1)return close;
  const across=Math.hypot(a-dx*t,c-dz*t,Math.max(0,Math.abs(b-dy*t)-.95));
  return Math.max(close,(1-smoothstep(.69,1.11,across))*smoothstep(.03,.66,(1-t)*reach));
}

const pigments:Record<string,number>={erg:M.ochre,marrow:B,glass:T,high:D,fifth:N};
const TAU=Math.PI*2;

// A dune with a folded lip, three ribs, a cut crystal and a split peak.
// The same stamp appears on either side of the spindle and above it.
// Consequently the ear can be wrong and the colours can be absent.
export function voiceMark(r:Relief,voice:string,x:number,y:number,size:number,h:number,ink:number) {
  const strokes=VOICE_GLYPH[voice];
  if(!strokes){r.eye(x,y,.57*size,.57*size,.056*size,h,B,18);return;}
  for(const {pts,width} of strokes)r.rib(pts.map(([a,b])=>[a*size+x,b*size+y]),width*size,h,ink);
}

// The sockets are embedded in the floor. The last one has an unbroken
// view into its dark throat. No light, no clapper and no hanging bell.
export function bellSeat(g:Builder,c:ChimeSlot,tag:number) {
  const {x,y,z}=c, empty=c.voice==='fifth';
  const band=empty?N:tag;
  g.lathe(x,y,z,[
    [.006,.94,N,.63],[.011,.911,B],[.012,.842,N,.42],[.013,.802,G],[.019,.787,S],
    [.021,.633,G],[.027,.614,N,.53],[.046,.596,B],[.069,.565,G],
    [.087,.58,B],[.099,.552,pigments[c.voice]],[.139,.491,G],
    [.151,.47,B],[.155,.396,band],[.156,.365,G],[.162,.341,N,.41],
    [.115,.286,B,.61],[.098,.275,N,.36],[.033,.254,N,.16],[.026,0,N,.132],
  ],32);
  for(let j=0;j<12;j++){
    const a=TAU*j/12;
    const w=j%3===0?.117:.064;
    g.box(x+.65*Math.sin(a),y+.021,z+.65*Math.cos(a),.029,.012,w,a,0,j%3===0?G:B);
  }
  if(!empty) {
    g.lathe(x,y,z,[[.033,.168,N],[.087,.168,B],[.129,.136,tag],[.152,.124,G],[.182,.087,tag],[.23,0,N]],12,4);
  }
}

// Coordinates below start on the floor, then move to the hinge for
// oscillation. The hollow lip is a returning profile, with a second,
// differently coloured liner. Four voices have different bell outlines.
export function singingBell(g:Builder,c:ChimeSlot,tag:number) {
  const voice=c.voice;
  if(voice==='fifth')return;
  const flared=voice==='erg', ribs=voice==='marrow', glass=voice==='glass';
  const flutes=flared?5:ribs?8:glass?4:6;
  const lip=flared?.65:ribs?.788:glass?.753:.856;
  const mouth=flared?.516:ribs?.393:glass?.372:.329;
  const shoulder=flared?1.985:ribs?2.059:glass?2.217:2.37;
  const coat=pigments[voice];
  const w=glass?.259:ribs?.327:flared?.336:.228;
  const relief=glass?.03:.009;
  g.lathe(0,0,0,[
    [lip+.691,.69*w,N,.43],[lip+.212,mouth*.736,N,.26],[lip+.06,mouth*.849,B,.49],
    [lip+.006,mouth*.91,G],[lip,mouth*.97,G],[lip+.016,mouth,B],[lip+.047,mouth+.004,G],
    [lip+.065,mouth-.012,B],[lip+.096,mouth-.015,tag],[lip+.112,mouth-.017,B],
    [lip+.155,mouth*.91,G],[lip+.17,mouth*.885,B],[lip+.194,w+.019,coat,.75,relief],
    [1.68,w*.997,coat,.96,relief],[shoulder-.102,w*.901,B,.91,relief],
    [shoulder-.07,.915*w,G],[shoulder-.031,.992*w,B],[shoulder,.985*w,tag],
    [shoulder+.044,.946*w,G],[shoulder+.072,.832*w,B],[shoulder+.15,.631*w,G],
    [shoulder+.17,.443*w,B],[shoulder+.187,.437*w,N,.52],[shoulder+.19,.076,G],
    [shoulder+.26,.098,B],[shoulder+.271,.052,G],[shoulder+.3,0,N],
  ],flutes*4,flutes);
  // A weighted pear hangs from a worn cord inside the open skirt.
  g.cyl(0,lip+.088,0,.023,.229,B,8);
  g.lathe(0,lip,0,[[-.319,.0,G],[-.261,.062,B],[-.19,.09,tag],[-.154,.084,G],[-.11,.046,B],[-.063,.018,N]],10);
  const beamStart=shoulder+.157;
  for(const s of [-1,1]){
    const q=s*.099;
    g.cyl(q,(beamStart+PIVOT_Y)/2,0,.022,(PIVOT_Y-beamStart)/2,N,7);
    g.cyl(q+.014,(beamStart+PIVOT_Y)/2,-.013,.009,(PIVOT_Y-beamStart)/2,G,5);
    for(const h of [beamStart+.064,PIVOT_Y-.057])g.cyl(q,h,0,.037,.042,G,8,.03);
  }
  for(let j=0;j<flutes;j++){
    const a=(j+.5)*TAU/flutes;
    const cx=Math.sin(a),cz=Math.cos(a);
    const r=new Relief(g,-cx*w,0,-cz*w,a);
    r.rib([[0,lip+.18],[0,1.597],[0,shoulder-.162]],.016,-.004,B);
    if(!ribs)r.gem(0,shoulder-.306,.05,.099,G,.004,4);
  }
  for(const a of [0,Math.PI]){
    const scale=ribs?.282:glass?.233:flared?.287:.216;
    const r=new Relief(g,0,0,-Math.cos(a)*(w+relief+.006),a);
    const t=STRIKE_Y+.107;
    r.gem(0,t,scale,scale+.018,N,.021,12,.028);
    r.eye(0,t,scale*.826,scale*.826,.012,.035,G,12);
    voiceMark(r,voice,0,t,scale,.051,tag);
  }
  for(let j=1;j<g.pos.length;j+=3)g.pos[j]-=PIVOT_Y;
}

// Two cast rails and pairs of tendons carry the lintel from the ceiling.
// The strike order follows the actual sockets in each room. The marks
// descend from High in the second hall. A broken cord hangs at the fifth socket.
export function bellRail(g:Builder,L:UndercroftLayout,chord:number,fixed:Builder=g) {
  const bells=L.chimes.filter(c=>c.chord===chord);
  const {x,y,z,room}=bells[0];
  const climb=chord===2?-.21:0;
  const roof=L.rooms.find(r=>r.id===room)!.ceilY-y;
  const last=bells.length-1;
  const center=(x+bells[last].x)/2;
  const w=2*last+1.923;
  for(const [h,d,t,m] of [[3.315,.19,.16,M.wood],[3.204,.223,.034,B],[3.478,.247,.052,G],
    [5.813,.268,.163,S],[5.634,.302,.032,G],[6.012,.293,.049,B]]){
    g.box(center,y+h,z,w,t,d,0,0,m);
  }
  for(const c of bells){
    const a=c.x;
    const silent=c.voice==='fifth';
    const tag=silent?N:BELL_TAG+L.chimes.indexOf(c);
    bellSeat(fixed,c,tag);
    // Bronze collars stop the lintel from pulling through the stone.
    g.box(a,y+3.294,z,.296,.185,.265,0,0,B);
    for(const s of [-1,1]){
      g.box(a+s*.221,y+3.311,z,.026,.201,.286,0,0,G);
      if(silent){
        const len=s<0?.426:.67;
        g.cyl(a+s*.102,y+3.15-len*.5,z,.023,len*.5,N,6);
        g.cyl(a+s*.102,y+3.15-len,z,.043,.051,B,6);
      }
    }
    const height=4.606+climb*(c.order-last/2);
    for(const s of [-1,1]){
      const yaw=s===1?0:Math.PI;
      const r=new Relief(g,a,y,z-.107*s,yaw);
      r.panel([[-1.96,3.471],[1.96,3.471],[1.96,5.741],[-1.96,5.741]],D,.016,.73,.056,B);
      const base=height-4.44;
      r.gem(0,height,.754,.768,pigments[c.voice],.061,12,.05);
      r.gem(0,height,.62,.654,N,.068,16,.019);
      r.eye(0,height,.556,.579,.013,.078,B,16);
      voiceMark(r,c.voice,0,height,.567,.108,tag);
      for(const side of [-1,1]){
        r.rib([[1.88*side,3.49],[1.553*side,4.11],[1.455*side,4.755+base],[1.16*side,5.04+base*.64],[.281*side,5.588]],.063,.047,B);
        r.rib([[1.91*side,3.813],[1.747*side,4.706],[1.467*side,5.24],[.817*side,5.609]],.018,.071,G);
        r.gem(side*1.76,5.31,.094,.186,T,.071,4);
        r.rib([[side*.807,height],[side*1.185,height],[side*1.511,4.4],[side*1.93,4.4]],.028,.09,G);
      }
    }
  }
  for(let j=0;j<=bells.length;j++){
    const a=center-w+(2*w*j/bells.length);
    g.box(a,y+4.573,z,.107,1.301,.29,0,0,B);
    for(const t of [3.51,5.58,6.059])g.box(a,y+t,z,.264,.105,.308,0,0,G);
    g.cyl(a,y+6.08+(roof-6.08)/2,z,.049,(roof-6.08)/2,B,8);
    for(const h of [6.245,roof-.248]){
      (h===6.245?g:fixed).lathe(a,y+h,z,[[-.253,.062,B],[-.171,.071,G],[-.162,.21,B],[-.107,.216,N],
        [-.062,.271,G],[0,.269,B],[.065,.18,G],[.206,.085,B],[.229,.03,N]],10);
    }
    fixed.box(a,y+roof-.156,z,.43,.149,.41,0,0,S);
  }
}
