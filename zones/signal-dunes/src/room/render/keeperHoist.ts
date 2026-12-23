import type { PointDef } from '../dungeon/layout.ts';
import { Builder, MAT_ID as M } from './undercroftStone.ts';
import { apertures, supplyWell } from './galleryLight.ts';
import { oculus } from './oculus.ts';
import { Relief } from './embossing.ts';
import type { XY } from './embossing.ts';

const B=M.bronze,G=M.gilt,J=M.jade,K=M.cavity,W=M.wood,S=M.signal_glass;
const tau=Math.PI*2;

/** Three separate lays of hemp. The old stain and light thread wind
 * continuously through the grip bindings. */
function line(g:Builder,h:number) {
  const steps=Math.ceil((h-.33)*20),sides=5;
  for(let lay=0;lay<3;lay++){
    const start=g.mat.length;
    for(let i=0;i<=steps;i++){
      const y=.33+(h-.33)*i/steps;
      const a=tau*(lay/3+y/.34);
      const x=.038*Math.sin(a),z=.038*Math.cos(a);
      for(let j=0;j<sides;j++){
        const t=j*tau/sides,nx=Math.sin(t),nz=Math.cos(t);
        const ny=.7*(nz*Math.sin(a)-nx*Math.cos(a)),len=Math.sqrt(1+ny*ny);
        g.pos.push(x+.041*nx,y,z+.041*nz);
        g.nor.push(nx/len,ny/len,nz/len);
        g.shade[g.mat.length]=lay===1?1.34:lay===0?1:.71;
        g.mat.push(lay===2?M.ochre:M.hemp);
        if(i){
          const q=start+(i-1)*sides+j,r=start+(i-1)*sides+(j+1)%sides;
          g.idx.push(q,r,q+sides,r,r+sides,q+sides);
        }
      }
    }
  }
  for(let y=.53;y<h-.22;y+=.58){
    g.lathe(0,y,0,[[-.071,.073,W],[-.034,.104,B],[0,.119,G],[.03,.108,W],[.071,.069,W]],9);
  }
  // The bronze becket and tread sit above the coil. The tread is
  // suspended, so it can pass out of the courier's way.
  g.lathe(0,0,0,[[.189,.046,B],[.209,.108,G],[.253,.106,B],[.303,.08,J],
    [.345,.114,G],[.377,.102,W],[.438,.077,W]],12);
  const sling=new Relief(g,0,0,0,Math.PI);
  for(const s of [-1,1])sling.rib([[s*.054,.29],[s*.196,.171],[s*.187,.108],[0,.105]],.037,0,B);
  g.box(0,.107,0,.22,.036,.077,0,0,W);
  for(const s of [-1,1])g.box(s*.19,.107,0,.019,.045,.087,0,0,G);
}

// A fluted ratchet sunk into the back wall. Broken enamel on the spoke
// tips leaves a half circle worn bright on the haul side.
function winch(g:Builder){
  const z=-2.453, y=2.426;
  const r=new Relief(g,0,y,z,Math.PI);
  g.box(0,y,z-.013,1.774,2.387,.022,0,0,M.lapis);
  for(const s of [-1,1]){
    const x=s*1.776;
    g.box(x,y,z+.022,.176,2.411,.073,0,0,M.carved);
    g.box(x,y,z+.092,.119,2.401,.032,0,0,B);
    g.box(x,y,z+.132,.037,2.402,.011,0,0,G);
    for(let j=0;j<6;j++){
      const h=.35+j*.813;
      g.box(x,h,z+.091,.199,.048,.068,0,0,B);
      r.gem(x,h-y,.079,.128,G,.175,4);
    }
    // Stay and timber above head height, clear of the crossing.
    g.box(s*.79,4.526,-1.048,.102,.148,1.44,0,0,W);
    g.box(s*.79,4.405,-1.062,.12,.021,1.49,0,0,B);
    g.box(s*.79,3.92,-1.75,.077,.093,.91,0,-.72,W);
    g.box(s*.79,4.528,.116,.122,.169,.099,0,0,G);
    for(const k of [.25,.44,.63])r.eye(s*1.251,-1.83,k*.6,k*.281,.022,.074,B,12);
  }
  for(const h of [.108,.202,4.718,4.86])g.box(0,h,z+.074,2.021,.051,.086,0,0,h===.202||h===4.718?G:B);
  r.gem(0,0,1.623,1.623,K,.053,48,.038);
  r.eye(0,0,1.518,1.518,.071,.108,B,48);
  r.eye(0,0,1.362,1.362,.093,.112,J,48);
  r.eye(0,0,1.263,1.263,.033,.147,G,48);
  for(let j=0;j<16;j++){
    const a=tau*j/16;
    const point=(h:number,t:number):XY=>[Math.sin(a)*h+Math.cos(a)*t,Math.cos(a)*h-Math.sin(a)*t];
    r.panel([point(1.442,-.095),point(1.612,-.104),point(1.54,.097),point(1.447,.082)],j%4?B:G,.182,.94,0);
    if(j%2===1)continue;
    const spoke:XY[]=[point(.335,0),point(.826,.123),point(1.282,0)];
    r.rib(spoke,.102,.129,B);
    r.rib(spoke,.031,.192,G);
    const [x,y]=point(1.374,0);
    r.gem(x,y,.08,.08,j===0?S:j%4?M.ochre:G,.197,8);
  }
  r.gem(0,0,.53,.53,B,.177,24,.058);
  r.gem(0,0,.36,.36,J,.196,16);
  r.gem(0,0,.17,.258,G,.209,4);
  for(const s of [-1,1]){
    const cable:XY[]=[[s*1.51,0],[s*1.515,1.426],[s*1.06,1.928],[s*.8,2.12]];
    r.rib(cable,.041,.166,M.hemp);
    r.rib(cable,.013,.195,G);
    g.box(s*1.526,1.027,z+.087,.055,1.01,.056,0,0,B);
  }
  for(const x of [-.79,.79])g.box(x,4.56,-.2,.134,.187,.104,0,0,B);
  for(const offset of [-.208,.208])g.box(0,4.552,offset,.896,.142,.069,0,0,B);
  g.lathe(0,4.532,0,[[-.31,.099,G],[-.214,.143,B],[-.207,.192,J],[.141,.195,G],[.207,.242,B],[.239,.105,B]],16);
}

/** Local +z faces the player arriving from the chamber. Put the line
 * exactly over the interact point, with the daylight slot above it. */
export function keeperHoist(p:PointDef,ceiling:number){
  const g=new Builder(),h=ceiling-p.y;
  const deep=p.id==='exit_shortcut';
  line(g,h);
  if(deep)winch(g);
  else g.lathe(0,h,0,[[-.014,.52,B],[-.17,.46,J],[-.227,.35,G],[-.242,.112,K],[-.174,.075,B]].reverse(),20);
  const radius=deep?1.03:.74;
  g.lathe(0,0,0,[[.008,.047,K],[.012,.381,M.carved],[.023,.464,B],[.022,.636,J],
    [.013,.689,G],[.026,.727,B],[.021,.949,G],[.015,.985,B],[-.002,1.004,B]].reverse(),40,0,radius);
  for(let j=0;j<12;j++){
    const a=tau*j/12;
    g.box(.829*radius*Math.sin(a),.027,.829*radius*Math.cos(a),.032,.006,.065,a,0,j%3?G:J);
  }
  // Keep the ceiling grille in the same visibility bounds as its rope.
  // Including it in the distant mural would keep the whole chamber live.
  const cs=Math.cos(p.yaw),sn=Math.sin(p.yaw);
  for(let k=0;k<g.pos.length;k+=3){
    const x=g.pos[k],z=g.pos[k+2],nx=g.nor[k],nz=g.nor[k+2];
    g.pos[k]=p.x+cs*x+sn*z;
    g.pos[k+1]+=p.y;
    g.pos[k+2]=p.z+cs*z-sn*x;
    g.nor[k]=cs*nx+sn*nz;
    g.nor[k+2]=cs*nz-sn*nx;
  }
  if(deep)oculus(g,apertures.indexOf(supplyWell));
  return g.build();
}
