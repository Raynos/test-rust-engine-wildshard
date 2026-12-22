// The Kettle and Wick's outer wall, recessed front door and the short stone
// landing. All dimensions are local to the existing inn footprint.
import * as THREE from 'three';
import type { Geo } from './geo.ts';
import type { PropSet } from './kit.ts';

type Point = [number,number];
const OPENING = 0.83;
const OUTER = 1.16;

/** A sawn board or carved arch section extruded in the depth of the porch. */
function plank(g: Geo, profile: Point[], rear: number, face: number, color: number, light: number, plain=false) {
  const shape=new THREE.Shape();
  shape.moveTo(...profile[0]);
  for(const p of profile.slice(1))shape.lineTo(...p);
  shape.closePath();
  const board=new THREE.ExtrudeGeometry(shape,{depth:face-rear,bevelEnabled:false});
  board.translate(0,0,rear);
  g.add(board,{color,colorTop:light,plain});
  board.dispose();
}

export function innDoorBay(ps: PropSet,w:number,d:number,h:number,base:number,dx:number,wall:number,occupiedHeight = h) {
  const wood=ps.wood,stone=ps.stone,face=d/2;
  const sill=.315,spring=base+1.46, rise=.71, outerRise=.99;
  const leafZ=face-.48;
  const spans: [number,number][]=[[-w/2,dx-OUTER],[dx+OUTER,w/2]];

  // The solid core ends behind the door. The two front wings and the arched
  // plaster spandrel leave the full depth of the doorway open.
  const coreRear=-d/2,coreFront=leafZ-.10;
  wood.box(w,h,coreFront-coreRear,[0,base+h/2,(coreRear+coreFront)/2],
    {color:0xb9a484,colorTop:wall,plain:true,speckle:.03});
  stone.box(w+.45,base+.20,coreFront-coreRear+.225,[0,base/2-.10,(coreRear-.225+coreFront)/2],
    {color:0x696858,colorTop:0xaaa28c});
  for(const [left,right] of spans) {
    const x=(left+right)/2;
    wood.box(right-left,h,face-coreFront,[x,base+h/2,(coreFront+face)/2],
      {color:0xb9a484,colorTop:wall,plain:true,speckle:.03});
    stone.box(right-left+.13,base+.20,face+.22-coreFront,[x,base/2-.10,(coreFront+face+.22)/2],
      {color:0x696858,colorTop:0xaaa28c});
  }
  const curve=(r:number,ry:number,a:number):Point=>[dx+r*Math.cos(a),spring+ry*Math.sin(a)];
  const spandrel:Point[]=[[dx-OUTER,base+h]];
  for(let i=0;i<=20;i++)spandrel.push(curve(OUTER,outerRise,Math.PI*(1-i/20)));
  spandrel.push([dx+OUTER,base+h]);
  plank(wood,spandrel,coreFront,face,0xd3c3a3,wall,true);

  function arch(inner:number,innerRise:number,outer:number,outerHeight:number,from:number,to:number,
    rear:number,front:number,color:number,light:number) {
    const poly:Point[]=[],steps=Math.max(3,Math.ceil((to-from)*8));
    for(let i=0;i<=steps;i++)poly.push(curve(outer,outerHeight,from+(to-from)*i/steps));
    for(let i=steps;i>=0;i--)poly.push(curve(inner,innerRise,from+(to-from)*i/steps));
    plank(wood,poly,rear,front,color,light);
  }
  // Wide oak jambs bear on worn stone shoes. Dark return boards meet the
  // door at the back, while a narrow chamfer catches light on the front lip.
  for(const side of [-1,1]) {
    const x=dx+side*(OPENING+OUTER)/2;
    wood.box(OUTER-OPENING,spring-sill,0.52,[x,(spring+sill)/2,face+.10],
      {color:0x65432c,colorTop:0x98714a});
    wood.box(.115,spring-sill,face+.10-leafZ,[dx+side*(OPENING+.046),(spring+sill)/2,(leafZ+face+.10)/2],
      {color:0x392b23,colorTop:0x674b33});
    wood.box(.068,spring-sill-.08,.10,[dx+side*(OPENING+.035),(spring+sill+.08)/2,face+.35],
      {color:0x88623c,colorTop:0xb28855});
    stone.box(.46,.34,.72,[x,.26,face+.08],{color:0x766b58,colorTop:0xb6a58b});
    wood.box(.40,.13,.60,[x,spring-.055,face+.10],{color:0x6e4c32,colorTop:0xa17a4e});
    for(const y of [.67,spring-.28]) wood.cyl(.042,.042,.04,8,[x,y,face+.375,Math.PI/2,0,0],
      {color:0x4d3829,colorTop:0x7f6547});
    // Short ends of the wall rail are socketed into the doorway.
    const outer=dx+side*OUTER,corner=side*w/2;
    wood.box(Math.abs(corner-outer),.16,.17,[(corner+outer)/2,base+h*.52,face+.028],
      {color:0x67472f,colorTop:0x906c48});
    wood.box(.22,.23,.28,[outer+side*.08,base+h*.52,face+.105],{color:0x6d4b30,colorTop:0xa27a4a});
  }
  arch(OPENING-.03,rise-.035,OPENING+.11,rise+.11,0,Math.PI,leafZ-.025,face+.05,0x422f24,0x704f34);
  for(const [from,to] of [[0,1.26],[1.265,1.876],[1.881,Math.PI]]) {
    arch(OPENING,rise,OUTER,outerRise,from,to,face-.055,face+.35,0x775235,0xab7c4d);
    arch(OPENING+.016,rise+.01,OPENING+.081,rise+.074,from,to,face+.345,face+.392,0x90683e,0xb8905c);
  }
  for(const a of [.34,1.05,2.09,2.80]) {
    const [x,y]=curve(1.022,.854,a);
    wood.cyl(.039,.040,.027,8,[x,y,face+.361,Math.PI/2,0,0],{color:0x624832});
  }
  // Individual oak planks end on the real arch. The narrow rebate around
  // the leaf remains in shade even when sunlight enters the alcove.
  const r=OPENING-.092,leafRise=rise-.095, top=(x:number)=>spring+leafRise*Math.sqrt(Math.max(0,1-(x/r)**2));
  const dark:Point[]=[[dx-OPENING-.015,sill],[dx+OPENING+.015,sill]];
  for(let i=0;i<=22;i++)dark.push(curve(OPENING+.015,rise+.010,Math.PI*i/22));
  plank(wood,dark,leafZ-.11,leafZ-.035,0x372722,0x483329);
  for(let j=0;j<7;j++) {
    const l=-r+2*r*j/7+.008, rr=-r+2*r*(j+1)/7-.008, mid=(l+rr)/2;
    plank(wood,[[dx+l,sill+.015],[dx+rr,sill+.015],[dx+rr,top(rr)],[dx+mid,top(mid)],[dx+l,top(l)]],
      leafZ-.034,leafZ+.026+(j%3)*.004,j%2?0x6b432d:0x795036,j%2?0x94623e:0xa27347);
  }
  for(const y of [sill+.40,spring-.21]) {
    plank(wood,[[dx-r+.015,y-.054],[dx-.17,y-.036],[dx-.09,y],[dx-.17,y+.033],[dx-r+.015,y+.055]],
      leafZ+.036,leafZ+.067,0x49413a,0x655746);
    for(const x of [dx-r+.12,dx-.25])wood.ico(.027,0,[x,y,leafZ+.078],{color:0x8e8069});
  }
  wood.ico(.083,1,[dx+.48,sill+.75,leafZ+.102,0,0,0,1,.94,.65],
    {color:0x94723e,colorTop:0xd7af67});
  ps.glowG.box(.022,1.22,.018,[dx+r+.003,sill+.64,leafZ-.016],{color:0xd49a53});
  // Both treads are solid underfoot. Their top surfaces and the door face are
  // shared by the rendered masonry and the controller's boxes.
  const treads=[
    {front:face+1.01,back:face+.42,top:.155,width:2.18},
    {front:face+.44,back:leafZ-.10,top:sill,width:1.95},
  ];
  for(const t of treads) {
    const z=(t.front+t.back)/2;
    const joints=[-t.width/2,t===treads[0]?-.28:.18,t.width/2];
    for(let i=0;i<2;i++) {
      const left=joints[i]+.005,right=joints[i+1]-.005;
      stone.box(right-left,t.top+.13,t.front-t.back,[(left+right)/2+dx,(t.top-.13)/2,z],
        {color:i?0x776e5d:0x817867,colorTop:i?0xb4a88b:0xbdb299});
    }
    ps.box(dx,(t.top-.13)/2,z,t.width/2,(t.top+.13)/2,(t.front-t.back)/2);
  }
  const floor=-.16,ceiling=base+occupiedHeight+.20, midY=(ceiling+floor)/2,halfY=(ceiling-floor)/2;
  const rear=-d/2-.15,stop=leafZ+.035;
  ps.box(0,midY,(rear+stop)/2,w/2+.15,halfY,(stop-rear)/2);
  for(const [a,b] of [[-w/2-.15,dx-OPENING],[dx+OPENING,w/2+.15]]) {
    ps.box((a+b)/2,midY,(stop+face+.15)/2,(b-a)/2,halfY,(face+.15-stop)/2);
  }
  for(const side of [-1,1])ps.box(dx+side*(OPENING+OUTER)/2,(spring+sill)/2,face+.245,
    (OUTER-OPENING)/2,(spring-sill)/2,.15);
}
