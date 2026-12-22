import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { ASHLAR, BRASS, IRON, OAK } from '../west/millwork.ts';
import { Raw } from '../props.ts';

const fixed = { col: 'none' } as const;

/** In local coordinates the foot is at z=9 and the survey axis is at z=0.
 * The shoe is centred on the raking timber where it enters the pier. */
export function plumbFrame(g: Geo, height: number, bottom: number, standard: boolean) {
  const seat = 3.48, seatZ = 9*(1-seat/height);
  const radial = Math.atan2(9,height);
  g.at(0,0,seatZ,0,() => {
    g.cylUp(2.25,2.42,.37-bottom,8,{at:[0,bottom,0],color:ASHLAR,layer:T.FREESTONE,...fixed});
    g.cylUp(1.9,2.12,2.69,8,{at:[0,.36,0],color:0x9a8a73,layer:T.BRICK,uvScale:.45,...fixed});
    for (const y of [.46,1.46,2.56]) {
      const r=2.18-.09*y;
      g.cyl(r,r+.045,.12,8,{at:[0,y,0],color:ASHLAR,layer:T.FREESTONE,...fixed});
    }
    g.cylUp(1.99,1.91,.28,8,{at:[0,3.04,0],color:ASHLAR,layer:T.FREESTONE,...fixed});
    g.cylUp(1.53,1.76,.19,8,{at:[0,3.32,0],color:IRON,layer:T.METAL,...fixed});
    g.colCyl(1.94,3.4-bottom,{at:[0,(3.4+bottom)/2,0]});
  });
  const length=(height-seat)/Math.cos(radial);
  const start=1.06, end=.35;
  g.push().translate(0,seat,seatZ).rotateX(-radial);
  g.cylUp(end,start,length,10,{color:OAK,layer:T.TIMBER,uvScale:.22,...fixed});
  // Pairs of shrink bands bind the scarfed sections of this built-up spar.
  for (const fraction of [.012,.18,.36,.54,.72,.89]) {
    const y=fraction*length, r=start+(end-start)*fraction;
    for (const dy of [-.29,.29]) g.cyl(r+.08,r+.09,.24,10,{
      at:[0,y+dy,0],color:IRON,layer:T.METAL,...fixed});
    for(const side of [-1,1]) g.box(.17,.84,.10,{
      at:[0,y,side*(r+.04)],color:0x807a68,layer:T.METAL,...fixed});
  }
  g.pop();
  if (!standard) return;

  // Two sleeves carry the rod and the diagonal strut through to the mast.
  // The textile is laced along the top edge; its free end hangs downwind.
  const y=15.7, z=9*(1-y/height);
  g.tube([[0,y,z],[4.12,y,z]],.095,8,{color:IRON,layer:T.METAL,curve:false,...fixed});
  g.tube([[.65,y-2.6,z+.32],[3.75,y-.04,z]],.083,8,{color:IRON,layer:T.METAL,curve:false,...fixed});
  for(const x of [1.24,1.88,2.54,3.2,3.84])g.torus(.135,.035,5,10,{
    at:[x,y,z],rot:[0,Math.PI/2,0],color:BRASS,layer:T.BRASS,...fixed});
  const raw=new Raw(g), cols=12, rows=20;
  for(const side of [1,-1]) {
    const verts:number[][]=[];
    for(let j=0;j<=rows;j++){
      const row:number[]=[],v=j/rows;
      for(let i=0;i<=cols;i++){
        const u=i/cols, dx=(u-.5)*2, dy=(v-.39)*3.2;
        const ring=Math.hypot(dx,dy);
        const mark=Math.abs(ring-.50)<.105 ||
          (Math.abs(dx)<.089 && v>.19 && v<.65) || (v>.83 && v<.9);
        const fold=Math.sin(u*Math.PI*5+.8*v)*(.045+.16*v);
        raw.mat(mark?0xd8bc86:0x885343,T.CANVAS);
        row.push(raw.v(1.15+2.78*u,y-.105-5.1*v+.45*v*v*Math.abs(dx),
          z+fold+.52*v*v+.01*side,0,.08,side,u,v,.92+.08*Math.cos(u*15.7+v)));
      }
      verts.push(row);
      if(j)for(let i=0;i<cols;i++){
        const a=verts[j-1][i],b=verts[j][i],c=verts[j][i+1],d=verts[j-1][i+1];
        if(side>0)raw.quad(a,b,c,d);else raw.quad(d,c,b,a);
      }
    }
  }
}
