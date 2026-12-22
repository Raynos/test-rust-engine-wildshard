// A terraced embossing. XY is the surface as read from the room. A
// positive third coordinate travels out of the stone towards the reader.
// Inlaid laps are intentionally separate from the soft, round copper ribs.
import { ShapeUtils, Vector2 } from 'three';
import { MAT_ID as M } from './undercroftStone.ts';
import type { Builder } from './undercroftStone.ts';
export type XY = [number,number];
const TAU=Math.PI*2;

export class Relief {
  private cx:number;
  private sx:number;
  readonly geo: Builder;
  private x: number;
  private y: number;
  private z: number;
  constructor(geo:Builder,x:number, y:number, z:number, yaw=0) { this.geo = geo; this.x = x; this.y = y; this.z = z;
    this.cx=Math.cos(yaw);
    this.sx=Math.sin(yaw);
  }
  private knot(x:number, y:number, height:number, nx:number,ny:number,nz:number, mat:number,shade=1) {
    const u=this.cx,v=this.sx, g=this.geo;
    const id=g.mat.length;
    g.pos.push(this.x-u*x-v*height,this.y+y,this.z+v*x-u*height);
    g.nor.push(-u*nx-v*nz,ny,v*nx-u*nz);
    g.mat.push(mat);
    g.shade[id]=shade;
    return id;
  }
  // A closed face recessed below the leading edge of its setting.
  panel(shape:XY[],mat:number,height:number,shade=1,bezel=.018,edge=M.bronze) {
    const start=this.geo.mat.length;
    const pts=shape.map(([x,y])=>new Vector2(x,y));
    for (const [x,y] of shape)this.knot(x,y,height,0,0,1,mat,shade);
    for(const [a,b,c] of ShapeUtils.triangulateShape(pts,[]))this.geo.idx.push(start+a,start+b,start+c);
    if(bezel>0)this.rib(shape,bezel,height+.004,edge,true);
  }
  // A strip with a rolled section. Normal at one rim faces the opposite
  // way from that at the other, with the cold highlight on the crown.
  rib(path:XY[],r:number,h:number,mat=M.gilt,closed=false) {
    const g=this.geo,n=path.length,start=g.mat.length;
    for(let j=0;j<n;j++){
      const [x,y]=path[j];
      const a=path[j===0?closed?n-1:0:j-1], b=path[j===n-1?closed?0:n-1:j+1];
      const l=Math.max(.0001,Math.hypot(b[1]-a[1],b[0]-a[0]));
      const nx=(a[1]-b[1])/l,ny=(b[0]-a[0])/l;
      this.knot(x-r*nx,y-r*ny,h-r*.38,-nx*.8,-ny*.8,.6,mat,.57);
      this.knot(x,y,h+r*.68,0,0,1,mat,1.);
      this.knot(x+r*nx,y+r*ny,h-r*.38,nx*.8,ny*.8,.6,mat,.63);
      if(j===0&&!closed)continue;
      const left=start+3*(j||n)-3, right=start+3*j;
      for(let i=0;i<2;i++){
        const q=left+i,p=right+i;
        g.idx.push(q,p,q+1,p,p+1,q+1);
      }
    }
  }
  ellipse(x:number,y:number,w:number,h:number,n=16,phase=0) {
    return Array.from({length:n},(_,i):XY=>[x+Math.cos(phase+i*TAU/n)*w,y+Math.sin(phase+i*TAU/n)*h]);
  }
  eye(x:number,y:number,w:number,h:number,r:number,high:number,ink=M.gilt,n=16){
    this.rib(this.ellipse(x,y,w,h,n),r,high,ink,true);
  }
  gem(x:number,y:number,w:number,h:number,ink:number,high:number,n=12,line=.01) {
    this.panel(this.ellipse(x,y,w,h,n),ink,high,1,line,M.gilt);
  }
}
