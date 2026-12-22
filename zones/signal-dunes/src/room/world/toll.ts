// Two lengths of the Red Road, in chalk, charcoal and iron earth.
// Paint the passing loads on one wall, the rider taking them on the other.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';

const chalk='#ffe5ac',salt='#fff2d4',oxide='#c63b1a',gold='#ec9a38',ash='#331a26';
type Brush=CanvasRenderingContext2D;

function mark(c:Brush,colour:string,path:string,width=0){
  const shape=new Path2D(path);
  if(width){
    c.strokeStyle=colour;
    c.lineWidth=width;
    c.stroke(shape);
  }else{
    c.fillStyle=colour;
    c.fill(shape);
  }
}

function disc(c:Brush,x:number,y:number,r:number,colour:string){
  c.fillStyle=colour;
  c.beginPath();
  c.arc(x,y,r,0,2*Math.PI);
  c.fill();
}

// All four feet change their bearing on the far wall. The rope lies
// loose across the second animal and draws taut under the rider.
function camel(c:Brush,x:number,y:number,s:number,stride:number,rider=false){
  c.save();c.translate(x,y);c.scale(s,s);
  const side=rider?ash:chalk, other=rider?oxide:ash;
  const path=(p:string,col=side,w=0)=>mark(c,col,p,w);
  path('M-57-86 Q-59-47-75-39 L-86-6 -83-1 -94-1 -81-44 -75-77 M34-89 L49-60 71-45 65-11 76-5 59-5 64-39 35-55 23-78',other);
  c.save();c.translate(-59,-81);c.rotate(stride);
  path('M-13-9 L9 1 4 27 -10 42 4 76 16 79 11 83 -1 82 -17 41 -9 21 Z');
  c.restore();
  c.save();c.translate(39,-78);c.rotate(-stride*.81);
  path('M-9-8 L11-11 4 23 6 35 3 44 4 73 15 78 -2 79 -5 41 -3 21 Z');
  c.restore();
  path('M-78-67 Q-85-103-68-111 Q-43-118-31-140 Q-17-169 4-143 L25-121 Q44-112 64-113 C92-115 68-171 95-178 L96-190 103-181 116-181 132-166 124-159 105-164 C94-153 114-84 58-77 L35-64 Q0-68-19-74 Q-54-80-63-62 Z');
  path('M-65-111Q-88-118-89-80L-100-58 -100-76Q-94-111-82-114Z');
  path('M83-130Q81-99 59-95L82-86 83-101 91-107Z',gold);
  path('M-63-84 Q-4-99 39-73 M93-165L116-170 115-180',other,3.7);
  path('M105-168 L116-163 125-164',oxide,3);
  disc(c,106,-175,2.8,other);
  path('M-61-111L29-124 42-96 -7-73 -57-92Z',oxide);
  path('M-52-114L-10-80 33-113 M-43-103L-29-94 -21-100 -8-90 3-99 14-94 26-106',salt,3.6);
  if(rider){
    path('M-33-127 L-17-168 -19-198 -4-214 16-206 17-174 -1-145 13-129 27-106 15-99 -5-123Z');
    path('M-15-209L-12-223 8-227 16-214 11-200 -7-201Z');
    path('M-29-185Q-75-211-115-184L-69-202 -44-202 -18-213Z',oxide);
    path('M-14-216L14-214 4-210 -13-209 M-9-198L11-186 -8-166 13-152',gold,4);
    path('M4-191L36-174 52-191 M-13-182L-48-167 -53-134',side,9);
    path('M47-184 Q80-149 118-165',ash,3);
    path('M61-107 L40-279',ash,5);
    path('M41-271 Q-3-254-54-273 L-74-219Q-40-233 46-222Z',oxide);
    path('M-11-263L12-244 -11-228 -30-245Z',chalk);
    path('M-10-258L4-244 -11-234 -23-245Z',ash);
  }else{
    path('M-64-122L-62-160 -28-155 -6-167 39-158 48-128 16-108 -39-111Z',ash);
    path('M-53-157L-43-97 -31-149 M14-158L19-112 29-156',gold,6);
    path('M-47-143L30-133 M-61-127L40-119',chalk,3);
  }
  c.restore();
}

function panel(c:Brush,east:boolean){
  const rand=mulberry32(east?29721:18301);
  const x=east?376:259;
  c.save();c.translate(x,east?184:186);
  disc(c,0,0,east?119:124,east?gold:oxide);
  c.lineCap='round';
  for(let k=0;k<76;k++){
    c.rotate(Math.PI/38);
    const t=rand();
    const tail=133+11*rand();
    c.globalAlpha=.36+.58*t;
    mark(c,k%4===0?chalk:oxide,`M${tail} 0 L${tail+4+t*(k%2===0?29:10)} -1`,2+rand()*4.2);
  }
  c.globalAlpha=.62;
  c.strokeStyle=chalk;
  c.lineWidth=3;
  c.beginPath();c.arc(0,0,113,-2.71,1.59);c.stroke();
  c.restore();
  // A chipped, double line of footfalls. Groups of five for
  // the loads that have already paid.
  for(let i=0;i<4;i++){
    c.globalAlpha=.48+.42*rand();
    mark(c,i===0?chalk:oxide,`M${22+i*21} ${325+i*6} Q256 ${305+i*4} ${696-i*27} ${300+i*9}`,rand()*6+1);
  }
  for(let j=0;j<(east?6:9);j++){
    if(rand()<.19)continue;
    const a=117+j*54+rand()*6,b=344+rand()*9;
    c.globalAlpha=.82;
    for(let i=0;i<4;i++){
      const k=a+i*8.5;
      mark(c,chalk,`M${k+rand()*6} ${b}l-5 ${14+rand()*11}`,rand()*2+3);
    }
    mark(c,oxide,`M${a-5} ${b+19}l37 -16`,4.6);
  }
  c.globalAlpha=1;
  if(east){
    camel(c,145,315,.63,.15);
    camel(c,382,307,.985,-.22,true);
    mark(c,ash,'M219 210Q252 240 294 206',3);
    mark(c,oxide,'M564 303L575 105 584 254 611 230 585 307Z M513 295L534 240 548 295Z');
    mark(c,chalk,'M574 108L529 158 575 199 617 159Z');
    mark(c,oxide,'M575 118L542 157 576 187 606 159Z');
  }else{
    camel(c,144,316,.76,-.25);
    camel(c,333,310,.98,.1);
    camel(c,546,304,.72,-.09);
    mark(c,ash,'M228 190Q251 221 265 200 M447 150Q442 212 487 222',3.4);
    mark(c,chalk,'M478 143L499 71 515 127 530 119 533 159 508 143Z M554 145L584 78 612 144 594 132 585 113Z');
  }
  // Dry brush, scratches and streaks where lime water has run.
  c.globalCompositeOperation='destination-out';
  for(let i=0;i<620;i++){
    c.globalAlpha=rand()*.73;
    const u=rand()*720,v=rand()*432;
    c.fillRect(u,v,rand()**4*21+1,.5+rand()*2.5);
    if(i%19===0)c.fillRect(u,v,2+rand()*4,21+rand()*76);
  }
  c.globalCompositeOperation='source-over';
  c.globalAlpha=1;
}

export function tollFrieze(){
  if(typeof document==='undefined')return;
  const sheet=document.createElement('canvas');
  sheet.width=1440;sheet.height=432;
  const ctx=sheet.getContext('2d');
  if(!ctx)return;
  panel(ctx,false);
  ctx.translate(720,0);
  panel(ctx,true);
  const paint=new THREE.CanvasTexture(sheet);
  paint.name='Red Gate • two faces of the toll';
  paint.colorSpace=THREE.SRGBColorSpace;
  return paint;
}

// Fade across relief and let the hand drift with the sandstone bed.
// The mineral pigment changes the diffuse rock, retaining its real
// normals, seams, soft shadows and the light of the oil cups.
export const TOLL_PAINT=/* glsl */`
#ifdef PASS_WALL
  bool west = wp.z>-2.;
  vec2 panel=vec2(west?183.-wp.x:wp.x-198.04,west?wp.y-2.47:wp.y+1.49);
  panel+=.097*(nHi.rg-.5)+.034*(nFine.rg-.5)+.023*(grit.y-.5);
  vec2 gateUv=panel/vec2(7.2,4.32)+.5;
  if(abs(wp.z+2.)<9.8 && max(abs(gateUv.x-.5),abs(gateUv.y-.5))<.5){
    vec4 paint=texture2D(uToll,vec2((gateUv.x+(west?0.:1.))*.5,gateUv.y));
    float powder=grit.y*.26+nFine.r*.39+nHi.g*.34+nMid.r*.14;
    float wash=smoothstep(.38,.63,powder);
    float hold=smoothstep(.12,.59,abs(N.z))*mix(.18,1.,cavity);
    hold*=1.-smoothstep(.5,.88,abs(N.y));
    float scale=smoothstep(.33,.54,chip.y*.64+mainSeam.y*.29+.18*nMid.g);
    vec3 tint=paint.rgb*(.43+.34*lichen+.11*nFine.b);
    alb=mix(alb,tint,paint.a*(.16+.79*wash)*hold*(.47+.53*scale));
  }
#endif
`;
