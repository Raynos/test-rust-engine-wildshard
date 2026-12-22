import type { Box3 } from 'three';

// The vertex shader moves the outer rows of each ring up to one grid cell, then
// bilinearly samples the near and horizon maps. The xz boxes already include that
// shift. Bound the full sample footprint, including both taps on a texture edge.
class Survey {
  private scale: number;
  private mip: { width: number; low: Float32Array; high: Float32Array }[] = [];

  private n: number;
  private half: number;
  constructor(samples: ArrayLike<number>, n: number, half: number) { this.n = n; this.half = half;
    this.scale = (n-1)/(2*half);
    // The smallest block spans about 4 m in the playable area. Successive
    // reductions keep the query cheap even for the 32 m clipmap ring.
    let width = Math.ceil(n/8);
    let low = new Float32Array(width*width).fill(Infinity);
    let high = new Float32Array(width*width).fill(-Infinity);
    for (let z=0; z<n; z++) for (let x=0; x<n; x++) {
      const i = (z>>3)*width+(x>>3), h = samples[z*n+x];
      low[i] = Math.min(low[i],h);
      high[i] = Math.max(high[i],h);
    }
    this.mip.push({width, low, high});
    while (width>2) {
      const prev = this.mip.at(-1)!;
      width = Math.ceil(width/2);
      low = new Float32Array(width*width).fill(Infinity);
      high = new Float32Array(width*width).fill(-Infinity);
      for (let z=0; z<prev.width; z++) for (let x=0; x<prev.width; x++) {
        const i = (z>>1)*width+(x>>1), j = z*prev.width+x;
        low[i] = Math.min(low[i],prev.low[j]);
        high[i] = Math.max(high[i],prev.high[j]);
      }
      this.mip.push({width, low, high});
    }
  }

  private coord(m: number, tap: number) {
    return Math.max(0,Math.min(this.n-1,Math.floor((m+this.half)*this.scale + tap*.001) + (tap>0?1:0)));
  }

  include(b: Box3, left:number, right:number, near:number, far:number) {
    const l = this.coord(left,-1), r = this.coord(right,1);
    const a = this.coord(near,-1), d = this.coord(far,1);
    const span = Math.max(r-l,d-a);
    let shift=3;
    while (span > (3<<shift) && shift-2<this.mip.length) shift++;
    const {width,low,high}=this.mip[shift-3];
    for (let row=a>>shift; row<=d>>shift; row++) for (let col=l>>shift; col<=r>>shift; col++) {
      const i = row*width+col;
      b.min.y = Math.min(b.min.y,low[i]);
      b.max.y = Math.max(b.max.y,high[i]);
    }
  }
}

type Depression = Readonly<{x:number; z:number; depth:number; edgeSq:number; maxCell:number}>;

export class ReliefBounds {
  private land: Survey;
  private horizon: Survey;
  private half: number;
  private drop?: Depression;
  constructor(zone: ArrayLike<number>, horizon: ArrayLike<number>, half: number, farHalf: number, drop?: Depression) { this.half = half; this.drop = drop;
    this.land = new Survey(zone,Math.sqrt(zone.length),half);
    this.horizon = new Survey(horizon,Math.sqrt(horizon.length),farHalf);
  }

  fit(box: Box3, x:number, z:number, cell:number) {
    const l=x+cell*box.min.x, r=x+cell*box.max.x;
    const n=z+cell*box.min.z, s=z+cell*box.max.z;
    const outer = this.half+40;
    box.min.y = Infinity;
    box.max.y = -Infinity;
    // Either map may contribute in the 40 m apron around the zone.
    if (l<=outer && r>=-outer && n<=outer && s>=-outer) this.land.include(box,l,r,n,s);
    if (Math.max(-l,r,-n,s)>=this.half) this.horizon.include(box,l,r,n,s);
    box.min.y -= .05; // heel tracks depress the surface by at most 8 mm
    box.max.y += .05;
    // The sand can drain with a stationary camera. Fit once for both states,
    // including morph padding, only on the rings displaced by the shader.
    const d=this.drop;
    if (d && cell<=d.maxCell) {
      const dx=Math.max(l-d.x,0,d.x-r), dz=Math.max(n-d.z,0,d.z-s);
      if(dx*dx+dz*dz<=d.edgeSq) box.min.y-=d.depth;
    }
  }
}
