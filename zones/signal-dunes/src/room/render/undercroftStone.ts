import * as THREE from 'three';

export const MAT_ID = { stone_block: 0, carved: 1, sand_floor: 2, bronze: 3, signal_glass: 4, mural: 5, rubble: 6, stair: 7, wood: 8, gilt: 9, lapis: 10, ochre: 11, cavity: 12, jade: 13, hemp: 14, cover: 15,
  // The chimes occupy 16 through 28. Ceiling apertures start at 32.
  pillow: 30, dust: 31 };

export class Builder {
  shade: number[] = []; pos: number[] = []; nor: number[] = []; mat: number[] = []; idx: number[] = [];
  private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private n = new THREE.Vector3();
  /** Tessellated oriented box; faces are cut into ~cell-sized quads so vertex lighting has something to chew. */
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw: number, pitch: number, mat: number, cell = 2.4) {
    this.q.setFromEuler(this.e.set(pitch, yaw, 0, 'YXZ'));
    const H = [hx, hy, hz];
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const u = (ax + 1) % 3, w = (ax + 2) % 3;
      const nu = Math.max(1, Math.min(24, Math.ceil((H[u] * 2) / cell))), nw = Math.max(1, Math.min(24, Math.ceil((H[w] * 2) / cell)));
      const base = this.pos.length / 3;
      this.n.set(0, 0, 0).setComponent(ax, s).applyQuaternion(this.q);
      for (let j = 0; j <= nw; j++) for (let i = 0; i <= nu; i++) {
        this.v.setComponent(ax, s * H[ax]).setComponent(u, -H[u] + (i / nu) * H[u] * 2).setComponent(w, -H[w] + (j / nw) * H[w] * 2).applyQuaternion(this.q);
        this.pos.push(cx + this.v.x, cy + this.v.y, cz + this.v.z);
        this.nor.push(this.n.x, this.n.y, this.n.z);
        this.mat.push(mat);
      }
      for (let j = 0; j < nw; j++) for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
        if (s > 0) this.idx.push(a, b, d, a, d, c); else this.idx.push(a, d, b, a, c, d);
      }
    }
  }
  cyl(cx: number, cy: number, cz: number, r: number, hh: number, mat: number, seg = 12, rTop = r) {
    const rings = Math.max(1, Math.ceil((hh * 2) / 2.4)), base = this.pos.length / 3;
    for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, t = j / rings, rr = r + (rTop - r) * t;
      this.pos.push(cx + Math.cos(a) * rr, cy - hh + t * hh * 2, cz + Math.sin(a) * rr);
      const lift=(r-rTop)/Math.max(.001,2*hh), u=1/Math.hypot(1,lift);
      this.nor.push(Math.cos(a)*u, lift*u, Math.sin(a)*u);
      this.mat.push(mat);
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const a = base + j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1;
      this.idx.push(a, c, b, b, c, d);
    }
    const top = this.pos.length / 3;
    this.pos.push(cx, cy + hh, cz); this.nor.push(0, 1, 0); this.mat.push(mat);
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; this.pos.push(cx + Math.cos(a) * rTop, cy + hh, cz + Math.sin(a) * rTop); this.nor.push(0, 1, 0); this.mat.push(mat); }
    for (let i = 0; i < seg; i++) this.idx.push(top, top + 2 + i, top + 1 + i);
  }
  /** Run a chisel profile round a vertical spindle. Each ledge keeps a
   * crisp normal. The optional flute count makes a true fluted casting. */
  lathe(cx:number, cy:number, cz:number, rows:number[][], seg=24, waves=0, scale=1) {
    for(let j=1;j<rows.length;j++){
      const [y0,r0,mat,shade0=1,scallop=0]=rows[j-1];
      const [y1,r1,,shade1=1,mouth=0]=rows[j];
      if(r0===r1&&y0===y1)continue;
      const base=this.mat.length;
      const half=Math.PI*2/seg;
      for(let i=0;i<seg;i++){
        const a=i*half,cs=Math.cos(a),sn=Math.sin(a),ca=Math.cos(waves*a);
        const inner=r0+scallop*ca, outer=r1+mouth*ca;
        const slope=y1-y0, lift=inner-outer;
        const u=1/Math.max(1e-6,Math.hypot(lift,slope));
        for(let t=0;t<2;t++){
          const radius=scale*(t?outer:inner), y=scale*(t?y1:y0);
          this.pos.push(cx+cs*radius,cy+y,cz+sn*radius);
          this.nor.push(cs*slope*u,lift*u,sn*slope*u);
          this.shade[this.mat.length]=(t?shade1:shade0)*(.94+.06*ca);
          this.mat.push(mat);
        }
        const k=base+2*i,l=base+2*((i+1)%seg);
        if(inner>.00001)this.idx.push(k,k+1,l);
        if(outer>.00001)this.idx.push(l,k+1,l+1);
      }
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 1));
    const shade=new Float32Array(this.mat.length).fill(1);
    for(let i=0;i<this.shade.length;i++) if(this.shade[i]!==undefined)shade[i]=this.shade[i];
    g.setAttribute('aShade',new THREE.BufferAttribute(shade,1));
    g.setIndex(this.idx);
    return g;
  }
}
