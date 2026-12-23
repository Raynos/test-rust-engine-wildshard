// The Great Mural. In the side registers generations of keepers
// lift their hands towards the same four voices. Read down the middle
// column from the closed eyes to the black socket at arm's reach.
import { mulberry32 } from '../core/math.ts';
import type { BoxShape } from '../dungeon/layout.ts';
import { Relief } from './embossing.ts';
import type { XY } from './embossing.ts';
import { MAT_ID as M } from './undercroftStone.ts';
import type { Builder } from './undercroftStone.ts';

const pi=Math.PI;
function keeper(r:Relief,x:number,y:number,k:number,s:number,ink:number,pose:number,age:number) {
  function path(points:XY[]) {return points.map(([u,v]):XY=>[x+u*k*s,y+v*k]);}
  function glaze(p:XY[],m=ink,z=.047,w=.018){
    r.panel(path(p),m,z,1.-age*.46,w*k,age>.59?M.bronze:M.gilt);
  }
  function trim(p:XY[],w=.016,h=.076,m=M.gilt){ r.rib(path(p),w*k,h,m); }
  const gown:XY[]=[[-.428,0],[-.38,.12],[-.177,1.12],[-.191,1.54],[-.116,1.68],[-.04,1.69],
    [.086,1.63],[.16,1.43],[.13,1.14],[.302,.077],[.36,0]];
  glaze(gown,ink,.043,.023);
  trim([[-.33,.24],[-.172,.29],[.25,.178]],.011);
  trim([[-.35,.15],[-.135,.19],[.28,.114]],.008);
  trim([[-.22,.096],[-.056,.944],[.094,1.17]],.011,.064,M.bronze);
  trim([[-.144,1.097],[.13,1.168]],.022,.081);
  // A birdlike face, a long cowl and a burnished eyelid.
  glaze([[-.16,1.995],[-.02,2.145],[.129,2.07],[.136,1.98],[.223,1.891],[.12,1.858],
    [.102,1.75],[-.015,1.719],[-.133,1.847]],M.bronze,.053,.014);
  glaze([[-.294,1.349],[-.252,1.821],[-.178,2.093],[-.06,2.187],[.054,2.164],[.137,2.074],
    [-.061,1.99],[-.077,1.72],[-.13,1.53]],ink,.077);
  trim([[0,1.953],[.094,1.967]],.024,.089);
  trim([[-.116,1.784],[-.026,1.586],[.11,1.55]],.012,.098);
  if(age<.75)r.eye(x-.08*s*k,y+2.024*k,.261*k,.283*k,.014*k,.032,M.bronze,14);
  const ay=pose===0?2.255:pose===1?1.975:1.69;
  const angles:XY[]=[[-.113,1.558],[-.39,1.865],[-.503,2.03],[-.506,2.259],[-.471,2.17],[-.361,1.94],[-.07,1.736]];
  if(pose===0)glaze(angles,ink,.053,.015);
  else {
    glaze([[-.16,1.61],[-.425,1.346],[-.47,.922],[-.362,.84],[-.348,1.268],[-.115,1.40]],ink,.036,.015);
    trim([[-.416,1.02],[-.401,1.22]],.023,.074);
  }
  glaze([[-.098,1.657],[.267,1.749],[.482,ay-.201],[.546,ay-.098],[.63,ay-.047],
    [.597,ay-.182],[.327,1.56],[.025,1.435]],ink,.096,.018);
  trim([[.441,ay-.21],[.534,ay-.267]],.016,.111,M.bronze);
  if(age<.53)trim([[.529,ay-.174],[.615,ay-.128],[.644,ay-.028]],.011,.11);
  if(pose===1)r.eye(x+.49*s*k,y+2.025*k,.076*k,.076*k,.019*k,.074,M.gilt,9);
}

function hill(r:Relief,x:number,y:number,w:number,awake:boolean) {
  const p=(pts:XY[])=>pts.map(([u,v]):XY=>[x+u*w,y+v*w]);
  const peak:XY[]=[[-1.,0],[-.92,.127],[-.79,.148],[-.736,.234],[-.64,.232],[-.57,.286],
    [-.444,.291],[-.394,.501],[-.256,.554],[-.213,.627],[-.076,.609],[-.048,.376],
    [.071,.36],[.106,.576],[.18,.653],[.297,.609],[.341,.45],[.445,.427],
    [.513,.296],[.62,.301],[.659,.234],[.75,.217],[.815,.122],[.898,.087],[1,0]];
  r.panel(p(peak),awake?M.lapis:M.jade,.058,.97,.041,M.bronze);
  r.rib(p(peak),.018,.091);
  // The broken band on the shoulder, with its small gap in daylight.
  for(const s of [-1,1]){
    const f=(pts:XY[])=>p(pts.map(([u,v])=>[s*u,v]));
    r.rib(f([[.068,.341],[.23,.343],[.445,.253],[.66,.18],[.873,.092]]),.026,.092);
    r.rib(f([[.093,.316],[.24,.309],[.446,.211],[.69,.115]]),.013,.088,M.bronze);
    r.rib(f([[.261,.531],[.253,.433],[.352,.413]]),.016,.084);
    const lid:XY[]=[[.059,.171],[.15,.145],[.259,.168],[.351,.211]];
    if(awake){
      r.panel(f([...lid,[.258,.226],[.156,.227],[.111,.214]]),M.cavity,.095,.84,.034,M.gilt);
      r.gem(x+s*w*.196,y+w*.19,w*.04,w*.052,M.gilt,.107,12);
      r.gem(x+s*w*.196,y+w*.19,.033,w*.038,M.lapis,.125,8);
    } else r.rib(f(lid),.039,.086);
    for(let k=0;k<3;k++)r.rib(f([[.16+k*.057,.135+k*.008],[.18+k*.076,.09+k*.017]]),.021,.11,M.bronze);
    r.rib(f([[.081,.279],[.038,.196],[.104,.056]]),.028,.109);
    r.rib(f([[.423,.167],[.471,.107],[.615,.04]]),.017,.102);
  }
}

function duneSwimmer(r:Relief,x:number,y:number,s:number,scale:number) {
  const line=(pts:XY[])=>pts.map(([u,v]):XY=>[x+u*scale*s,y+v*scale]);
  const top:XY[]=[[-1.13,-.11],[-.84,.017],[-.39,.321],[.01,.415],[.45,.402],[.72,.436],[1.13,.236]];
  r.panel(line([...top,[.67,.081],[.21,.15],[-.17,.12],[-.78,-.104]]),M.jade,.065,1,.026,M.bronze);
  r.rib(line(top),.015,.096);
  r.rib(line([[.729,.365],[.663,.257],[.798,.14]]),.034,.106);
  r.gem(x+.876*s*scale,y+.266*scale,.05,.039,M.lapis,.108,8);
  for(let i=0;i<6;i++){
    const u=.5-i*.16;
    const b=i<4?.38:.32-(i-4)*.054;
    r.rib(line([[u,b],[u-.09,b*.82],[u-.072,b*.45]]),.018,.093,i%2===0?M.gilt:M.bronze);
  }
}
function socket(r:Relief,y:number,empty:boolean) {
  r.gem(0,y,.428,.436,M.cavity,.105,30,.046);
  for(const [radius,w,c] of [[.53,.033,M.bronze],[.479,.027,M.gilt],[.31,.036,M.bronze],[.26,.022,M.gilt]]) {
    r.eye(0,y,radius,radius,w,.14,c,32);
  }
  for(let i=0;i<24;i++){
    const a=i*pi/12, l=i%6?.531:.61;
    r.rib([[.48*Math.cos(a),y+.48*Math.sin(a)],[l*Math.cos(a),y+l*Math.sin(a)]],.014,.16,i%6?M.bronze:M.gilt);
  }
  if(empty) {
    r.gem(0,y,.239,.239,M.cavity,.117,28,.009);
    // Thousands of hands reach the lower lip and wear through the patina.
    r.rib(Array.from({length:27},(_,i):XY=>[.297*Math.cos(pi*(i+5)/34),y-.297*Math.sin(pi*(i+5)/34)]),.043,.171);
  }else{
    r.gem(0,y,.21,.239,M.jade,.134,6,.028);
    r.rib([[0,y+.19],[-.074,y+.021],[.036,y-.012],[0,y-.19]],.016,.161);
  }
  for(const s of [-1,1]){
    r.rib([[0,y-.68],[.382*s,y-.541],[.627*s,y-.182],[.666*s,y+.121]],.057,.137,M.bronze);
    r.rib([[0,y-.65],[.362*s,y-.519],[.623*s,y-.145]],.016,.188);
  }
}

export function greatMural(g:Builder,wall:BoxShape) {
  const r=new Relief(g,wall.cx,wall.cy-wall.hy,wall.cz-wall.hz);
  const seed=mulberry32(83041);
  const X=wall.hx,H=2*wall.hy;
  // Receding border. Dark casting, warm arris, band of lapis, a
  // second rim with intermittent stolen pieces. Leave the centre free.
  for(const s of [-1,1]){
    for(let i=0;i<=4;i++) {
      const y=.2+i*(H-.4)/4;
      const course=(p:number,w:number,m:number,h:number)=>{
        r.rib([[s*4.33,y+p],[s*7.72,y+p],[s*10.24,y+p],[s*(X-.126),y+p]],w,h,m);
      };
      course(0,.092,M.bronze,.056);
      course(.028,.043,M.jade,.116);
      course(-.121,.019,M.gilt,.058);
      course(.122,.026,M.gilt,.078);
      for(let j=0;j<12;j++){
        const x=4.63+j*.622;
        if(seed()<.09)continue;
        r.gem(x*s,y,.067,.049,M.ochre,.127,4,.013);
      }
    }
    for(let j=0;j<4;j++)for(let i=0;i<5;i++){
      const x=(4.98+1.456*i)*s;
      const h=.421+j*2.9;
      keeper(r,x,h,.983-(seed()-.58)*.054,-s,j%2?M.lapis:M.ochre,(i+j)%3,seed()*.83);
    }
    for(const u of [4.18,X-.08]){
      const x=u*s;
      r.rib([[x,0],[x,3],[x,6],[x,9],[x,H]],.135,.063,M.bronze);
      r.rib([[x,0],[x,H]],.044,.161,M.jade);
      for(const d of [-1,1])r.rib([[x+d*.187,0],[x+d*.187,H]],.023,.074);
    }
    const spire=(a:number,b:number,h:number)=>{
      const x=a*s;
      r.panel([[x-.42,b],[x-.17,b+h-.38],[x,b+h],[x+.17,b+h-.38],[x+.42,b]],M.lapis,.034,.77,.028,M.gilt);
      r.rib([[x,b+.089],[x,b+h-.267]],.033,.068,M.jade);
    };
    spire(3.38,7.02,1.351);
    spire(2.268,7.02,1.715);
    keeper(r,3.38*s,8.397,.939,-s,M.jade,0,.21);
    keeper(r,2.268*s,8.901,1.035,-s,M.ochre,1,.24);
    duneSwimmer(r,s*2.532,5.967,-s,1.01);
    duneSwimmer(r,s*1.973,4.374,-s,1.282);
    duneSwimmer(r,s*3.132,.842,-s,.702);
    for(const y of [7.019,4.12,11.818,.272]){
      r.rib([[0,y],[s*2.11,y],[s*4.13,y]],.053,.089,M.bronze);
      r.rib([[0,y+.081],[s*2.17,y+.081],[s*4.06,y+.081]],.026,.102);
    }
  }
  r.eye(0,9.873,1.694,1.728,.047,.025,M.bronze,60);
  r.eye(0,9.873,1.535,1.563,.017,.047,M.gilt,60);
  hill(r,0,9.071,1.863,false);
  hill(r,0,1.611,3.335,true);
  keeper(r,-.997,4.392,.927,1,M.lapis,1,.11);
  socket(r,5.522,false);
  socket(r,1.102,true);
  for(let i=0;i<4;i++){
    const t=.71*i;
    const q=Array.from({length:67},(_,j):XY=>[j*.121-4.,(i<2?5.04:6.38)+.12*(i%2)+.085*Math.sin(t+j*.38)]);
    r.rib(q,.022,.027,i%2?M.bronze:M.gilt);
  }
}
