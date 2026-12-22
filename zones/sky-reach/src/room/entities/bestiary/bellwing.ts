/** Bellwings live above the Gale Heights. Pale ventral gills reflect the
 * clouds. The eyes on the backs of the fins flash on the downstroke.
 * All parts of the fin, down to the pearl spots and quills at the rim,
 * use the same chord profile and move through the same bend. */
import { MeshBuilder } from '../../util/meshBuilder.ts';
import { smoothstep } from '../../util/noise.ts';
import type { clamp } from '../../util/noise.ts';
import { curl, eye, glow, ink, ivory, loft, nacre, pebble, sides, tint, V } from './form.ts';
import type { TAU, Joint } from './form.ts';

const {sin,cos,abs,pow,PI} = Math;
const night=0x171d4e, plum=0x571b51, blue=0x1458a0, surf=0x169795, pearl=0xfff3c1;
const gold=0xffab36, coral=0xf25048, light=0x90ffec, milk=0xffdcc2;

function surface(s:number,h:number,u:number,v:number) {
  const scallop = sin(PI*u);
  const delta = v*(1-v);
  const x = .616+7.074*u;
  const nose = 2.27+.8*scallop-3.78*pow(u,1.37);
  const cut = sin(u*PI*7)**2*(.146+.07*cos(u*PI*3));
  const rim = -2.72-1.41*scallop+1.21*u+(cut+.14*sin(PI*u*14))*scallop;
  const z = nose+(rim-nose)*v;
  const lift = .273*u*u+.186*scallop*(1-1.7*v)+.17*(1-u)*sin(v*PI)+.06*v*cos(3*u*PI);
  const thickness = (1-u)*(.046+.26*Math.sqrt(Math.max(0,delta))*(2.4-1.71*u)*(1.35-v));
  const flute = v*v*pow(sin(PI*u*7),2)*scallop*.104;
  return V(x*s,lift+h*thickness-flute,z);
}

function membrane(b:MeshBuilder,s:number,h:number,major:boolean) {
  const nu=major?86:32,nv=major?30:14,stride=nv+1;
  const n=V(),du=V(),dv=V();
  const base=b.vertexCount;
  for(let i=0;i<=nu;i++){
    const u=i/nu;
    for(let j=0;j<=nv;j++){
      const v=j/nv;
      const p=surface(s,h,u,v);
      du.subVectors(surface(s,h,Math.min(.99995,u+.001),v),surface(s,h,Math.max(0,u-.001),v));
      dv.subVectors(surface(s,h,Math.min(.999,u),Math.min(1,v+.001)),surface(s,h,Math.min(.999,u),Math.max(0,v-.001)));
      n.crossVectors(du,dv).normalize().multiplyScalar(s*h);
      const band=v-.09*sin(u*PI*2.8)+.039*sin(u*PI*7);
      const curl=u+.015*sin(v*PI*3+u*7);
      const dark=h>0?night:blue;
      const fleck=pow(Math.max(0,sin(PI*(curl*34-v*1.46))),6);
      let color=tint(dark, h>0?blue:surf,smoothstep(.13,.44,band));
      color=tint(color,h>0?surf:milk,smoothstep(.33,.65,band));
      color=tint(color,h>0?0x3dfbce:pearl,smoothstep(.62,.82,band));
      color=tint(color,plum,smoothstep(.75,.93,v));
      const edge=smoothstep(.87,.97,v);
      color=tint(color,tint(coral,gold,.5+.5*sin(7*PI*u)),edge);
      if(h>0)color=tint(color,surf,.22*Math.max(0,sin(u*PI*13-3*band)));
      // A pear-shaped eye on each fin. A thin orange limbus separates
      // the cold iridescence of the iris from its dark surroundings.
      const x=(u-.637+.039*(v-.43))/.116,y=(v-.466)/.261;
      const r=Math.sqrt(x*x+y*y*(1+.35*x));
      color=tint(color,night,1-smoothstep(1,1.13,r));
      color=tint(color,h>0?gold:coral,1-smoothstep(.87,1,r));
      color=tint(color,light,1-smoothstep(.75,.86,r));
      color=tint(color,blue,1-smoothstep(.55,.76,r));
      color=tint(color,night,1-smoothstep(.3,.48,r));
      color=tint(color,pearl,1-smoothstep(.13,.28,Math.hypot(x-.18,y+.29)));
      const fire = (1-smoothstep(.015,.153,abs(r-.749)))*.74;
      const shade = .94+.056*sin(curl*39.1+band*35.3)+fleck*.117;
      b.rawVertex(p.x,p.y,p.z,n.x,n.y,n.z,
        shade*(color>>16&255)/255,shade*(color>>8&255)/255,shade*(color&255)/255,
        (.78+.19*Math.min(1,u*7))*(1-.24*edge),0,0,fire+edge*.22,.57,undefined,nacre);
      if(!i||!j)continue;
      const d=base+stride*i+j,a=d-stride-1;
      if(s*h>0){b.rawTri(a,a+stride,d);b.rawTri(a,d,a+1);}
      else{b.rawTri(a,d,a+stride);b.rawTri(a,a+1,d);}
    }
  }
}

function joint(p:ReturnType<typeof V>,r:number,aspect?:number):Joint {
  return [p.x,p.y,p.z,r,aspect];
}

function flightFeathers(b:MeshBuilder,s:number,major:boolean){
  // In section the leading edge is a deep rounded spar. It matters
  // against the sun when all the viewer sees is a fine edge.
  for(const v of [0,1]){
    const band:Joint[]=[];
    for(let i=0;i<=41;i++){
      const u=i/41;
      const r=(v?.08:.148)*pow(1-u,.67)+.014;
      band.push(joint(surface(s,0,u,v),r));
    }
    loft(b,band,{color:v?plum:night,tip:v?coral:gold,axis:V(0,1,0),finish:nacre,sides:major?10:6});
  }
  for(const h of sides) {
    const path=(u:number,v:number)=>surface(s,h,u,v).add(V(0,h*.012,0));
    const ribbon:Joint[]=[];
    for(let i=0;i<=36;i++){
      const u=i/36;
      const v=.077+.035*sin(PI*u*4);
      ribbon.push(joint(path(u,v),.041-.023*u,.6));
    }
    loft(b,ribbon,{color:coral,tip:pearl,axis:V(0,0,1),sides:5,finish:nacre,emissive:.37});
    for(let i=0;i<(major?24:15);i++){
      const u=.136+(major?.034:.053)*i;
      const v=.207+.047*sin(PI*u*5);
      const p=path(u,v);
      const r=(.039+.03*(.5+.5*sin(13*u*PI)))*(1-.38*u);
      pebble(b,p.x,p.y,p.z,r,.78*r,r*1.24,glow(i%4===0?pearl:light,2.87),major?7:5);
    }
    // Undulating bars down the scallops, terminating in a single bead.
    for(let i=1;i<7;i++){
      const u=i/7;
      const pathLine:Joint[]=[];
      const v0=.53+.17*abs(sin(u*9));
      for(let k=0;k<=9;k++){
        const f=k/9;
        const p=path(u-.037*sin(PI*f),v0+(.98-v0)*f);
        pathLine.push(joint(p,.011+.064*f*f,.41));
        if(k===1&&major)pebble(b,p.x,p.y,p.z,.064,.036,.095,glow(pearl,1.67),7);
      }
      loft(b,pathLine,{color:pearl,tip:coral,emissive:.43,finish:nacre,sides:5});
    }
  }
  for(let i=1;i<=6;i++){
    const u=i/7, p=surface(s,0,u,1);
    const shift=1.27-.117*i;
    const q=p.clone().add(V(s*.47,-.28,-shift));
    const a=p.clone().add(V(s*.16,-.041,-.82*shift));
    const fin:Joint[]=[joint(p,.076),joint(a,.147,.29),joint(q,.01,.7)];
    loft(b,fin,{color:coral,tip:pearl,emissive:.29,sides:major?8:5,finish:nacre,sss:.67});
    if(i%2&&major){
      curl(b,p,a.clone().add(V(-.04*s,.075,0)),q,.036,.004,{color:plum,tip:gold,finish:nacre},6);
    }
  }
}


function face(b:MeshBuilder,s:number,major:boolean){
  // Eyebrow, socket and a ring of burnt amber round the pupil.
  pebble(b,1.065*s,.162,2.187,.487,.371,.476,{color:[plum,blue],finish:nacre},major?17:10);
  eye(b,s,1.296*s,.218,2.524,s*.792,.229,0xffb728,.927,major,.47);
  curl(b,V(.591*s,.282,2.221),V(1.325*s,.891,2.847),V(1.685*s,.222,2.091),
    .112,.024,{color:night,tip:coral,finish:nacre,sides:8},9);
  curl(b,V(.951*s,.394,2.481),V(1.315*s,.592,2.624),V(1.606*s,.229,2.184),
    .029,.007,{color:coral,tip:gold,emissive:.41,finish:nacre},7);
  for(let j=0;j<(major?5:3);j++){
    const r=.057-j*.007;
    pebble(b,s*(.553-.074*j),.391+j*.073,2.289-.103*j,r,r,r*1.33,glow(light,1.542),7);
  }
  // The cephalic fins roll inward to funnel air into the mouth.
  loft(b,[[.74*s,-.11,1.811,.404],[.832*s,-.141,2.16,.348,.61],[.895*s,-.182,2.594,.277,.59],
    [1.016*s,-.176,2.94,.192,.57],[1.227*s,-.046,3.204,.167,.47],[1.372*s,.195,3.337,.137,.43],
    [1.405*s,.407,3.296,.096,.61],[1.328*s,.534,3.201,.039],[1.22*s,.612,3.045,.007]],
    {color:blue,tip:gold,underside:ivory,finish:nacre,sides:major?16:9,twist:-s*1.42,flutes:.044,sss:.47});
  const ribbon:Joint[]=[[.82*s,-.047,2.291,.048],[.91*s,-.041,2.658,.035],
    [1.076*s,-.021,2.955,.032],[1.227*s,.065,3.207,.028],[1.362*s,.253,3.369,.014]];
  loft(b,ribbon,{color:light,tip:pearl,sides:6,emissive:1.6});
  const lobes=major?6:4;
  for(let i=0;i<lobes;i++){
    const z=1.574-.359*i,offset=.037*i;
    curl(b,V(.17*s,-.588,z+.094),V(.583*s,-.731+offset,z-.26),V(1.093*s,-.386+offset,z-.029),
      .062-.004*i,.01,{color:plum,tip:blue,axis:V(0,1,0),aspect:1.44,sides:6},8);
    curl(b,V(.225*s,-.602,z+.131),V(.583*s,-.758+offset,z-.137),V(1.083*s,-.386+offset,z+.021),
      .021,.006,{color:pearl,tip:light,axis:V(0,1,0),emissive:.89,sides:5},8);
  }

  // Crest. Bright edges repeat the hooked brass of the nine sound boxes.
  const long=major?1:.77;
  for(let i=0;i<3;i++){
    const y=long*(1-i*.21), z=1.582-.594*i;
    const x=.469+i*.156;
    const base=V(s*x,.42,z);
    loft(b,[joint(base,.218),[s*x,.731,z-.095,.316,.33],[s*x*1.31,.56+.53*y,z-.452,.271,.44],
      [s*x*1.76,.58+.71*y,z-.916,.159,.46],[s*x*1.838,.51+.787*y,z-1.089,.046],[s*x*1.773,.53+.842*y,z-1.218,.015]],
      {color:blue,tip:gold,finish:nacre,axis:V(0,0,1),sides:major?10:7,sss:.53});
    curl(b,base.clone().add(V(0,.13,.205)),V(s*x*1.03,.897+.42*y,z),V(s*x*1.824,.521+.816*y,z-1.159),
      .067,.017,{color:coral,tip:pearl,emissive:.58,finish:nacre},9);
  }
}

function train(b:MeshBuilder,s:number,major:boolean){
  // Two silk-like streamers. Hollow fins frame a light at the tip.
  const spine:Joint[]=[], stripe:Joint[]=[];
  const at=(t:number)=>V(s*(.178+.482*t+.085*sin(3.83*PI*t)),.079-.386*t-.114*sin(t*7),-2.169-6.239*t);
  const steps=major?34:20;
  for(let i=0;i<=steps;i++){
    const f=i/steps;
    const p=at(f), r=.037+.231*pow(1-f,3);
    spine.push(joint(p,r,.78));
    stripe.push(joint(p.add(V(0,.749*r,0)),.031-.013*f));
  }
  loft(b,spine,{color:night,tip:surf,underside:milk,finish:nacre,sides:major?10:6});
  loft(b,stripe,{color:coral,tip:light,emissive:2.27,sides:5});
  for(let i=0;i<6;i++){
    const p=at(.131+.14*i), r=.078-.005*i;
    pebble(b,p.x,p.y+.101*(1-i/6),p.z,r,r,r*1.81,glow(i===0?pearl:light,2.43),7);
  }
  for(const a of sides){
    const p=at(.838);
    const q=at(.968);
    q.x+=.23*a; q.y+=.17*s*a;
    const tip=at(1.132);
    tip.x+=.073*a; tip.y-=.08*a;
    curl(b,p,q,tip,.074,.009,{color:surf,tip:gold,aspect:.46,finish:nacre,sss:.7,sides:6},11);
    if(major){
      q.x+=.053*a;
      curl(b,p,q,tip,.024,.007,{color:light,tip:pearl,emissive:1.14,sides:4},11);
    }
  }
  const p=at(1.005);
  pebble(b,p.x,p.y,p.z,.094,.092,.235,glow(pearl,2.74),9);
}

function ridge(b:MeshBuilder,s:number,major:boolean){
  const shape:Joint[]=[
    [.12*s,.3,2.402,.046],[.312*s,.581,2.114,.071],[.653*s,.744,1.545,.097],
    [.772*s,.721,.85,.068],[.733*s,.674,.028,.129],[.558*s,.568,-1.007,.089],
    [.358*s,.394,-1.869,.044],[.302*s,.248,-2.326,.011]];
  loft(b,shape,{color:pearl,tip:coral,emissive:.54,finish:nacre,aspect:.77});
  for(let i=0;i<=5;i++){
    const z=.64-.55*i;
    const y=.793-.091*i-.053*(i===5?1:0)+.055*sin(i*1.17);
    const d=.092-.009*i;
    const reach=.431-.042*i;
    const root=V(s*.019,y+.036,z+.17),mid=V(s*reach*.69,y+.146,z),tip=V(s*reach,y-.058,z-.16);
    curl(b,root,mid,tip,d,.012,{color:light,tip:blue,finish:nacre,emissive:1.66,sides:6},5);
  }
  if(!major)return;
  for(let i=0;i<12;i++){
    const t=i/11,y=.681-.125*t-.256*t*t,x=.89-.475*t*t+.088*sin(PI*t);
    const r=.042+.024*sin(i*.98);
    pebble(b,s*x,y,1.391-3.223*t,r,r,r*1.14,glow(pearl,2.43),7);
  }
}

export function bellwing(major:boolean) {
  const b=new MeshBuilder();
  loft(b,[[0,.02,-2.97,.109],[0,.061,-2.516,.38,.57],[0,.044,-2.143,.57,.63],[0,.07,-1.651,.779,.54],
      [0,.081,-1.081,1.006,.51],[0,.064,-.212,1.267,.52],[0,.098,.71,1.437,.51],
      [0,.071,1.448,1.436,.52],[0,.056,1.972,1.208,.511],[0,.002,2.374,.827,.51],
      [0,-.042,2.502,.547,.511],[0,-.063,2.561,.132,.62]],
    {color:night,tip:blue,underside:milk,finish:nacre,sides:major?33:19,sss:.31});
  const jaw:Joint[]=[];
  for(let i=-8;i<=8;i++){
    const t=i/8;
    jaw.push([.813*t,-.13+.117*t*t,2.539-.196*t*t,.051-.027*t*t,.69]);
  }
  loft(b,jaw,{color:ink,axis:V(0,1,0),sides:7});
  loft(b,jaw.map<Joint>(([x,y,z,r])=>[x,y-.057,z-.009,r*.816,.7]),{color:milk,tip:pearl,axis:V(0,1,0),sides:7,finish:nacre});
  for(const s of sides){
    membrane(b,s,1,major);
    membrane(b,s,-1,major);
    flightFeathers(b,s,major);
    face(b,s,major);
    ridge(b,s,major);
    train(b,s,major);
  }
  const geo=b.build();
  geo.computeBoundingSphere();
  geo.boundingSphere!.radius+=2.45;
  return geo;
}

