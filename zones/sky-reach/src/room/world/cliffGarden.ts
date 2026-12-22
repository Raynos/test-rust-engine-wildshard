/** The tiny Orchard islands flower both ways. Lanternwood bears golden
 * pods on the same vine. Lower down the light belongs to the gills of
 * enormous bracket fungi, growing in fans under the shelf. */
import type { Vector3 } from 'three';
import { KIND } from '../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../util/meshBuilder.ts';
import { Rng } from '../util/rng.ts';
import { detail } from './artDistance.ts';
import { blade, stem, vertex, V } from './growth.ts';
import type { Island } from './island.ts';
import { cliffPoint } from './scarps.ts';

const tau = Math.PI * 2;

/** Three overlapping whorls on a bent raceme. The petals turn back at
 * the lip and have a lighter reverse. Every seam sways with its stem. */
function bloom(b: MeshBuilder, anchor: Vector3, size: number, r: Rng) {
  const tilt = r.range(-.31,.34);
  const sweep = r.range(-.36,.47);
  const angle = r.range(0,tau);
  const at = (x: number, h: number, z: number) =>
    anchor.clone().add(V(x+tilt*h,-h,z+.16*h*h*sweep).multiplyScalar(size));
  stem(b,[anchor,at(0,1,0),at(0,2.46,0)],{
    r:size*.21,end:size*.064,sides:3,colour:0x8a2d49,tip:0xffbf43,kind:KIND.foliage,flex:.34,
  });
  for(let j=0;j<3;j++) {
    const hue = [0xd9315b,0xf95b78,0xff9e87][j];
    const width = [.91,.71,.48][j];
    for(let i=0;i<3;i++) {
      const a = angle + (i+j*.46) * tau/3 + r.range(-.12,.11);
      const c = Math.cos(a), s = Math.sin(a);
      const root = j*.754 + r.range(-.05,.045);
      const reach = width*r.range(.9,1.17);
      const span = width*r.range(.92,1.21);
      // Lateral distance, drop and flare, with a fold down the middle.
      const petal = [
        [0,0,.056],[-.63,.55,.27],[0,.44,.68],[.62,.51,.24],
        [-.53,.97,.66],[.13,1.18,.85],[.61,.93,.61],
      ];
      for (const sign of [1,-1]) {
        const start=b.vertexCount;
        for(const [x,y,z] of petal) {
          const drop=root+y*reach;
          const p=at(c*z*reach-s*x*span,drop,s*z*reach+c*x*span);
          const normal=V(c-x*s,1.31-y*1.61,s+x*c).normalize().multiplyScalar(sign);
          const colour=y>1 ? 0xffddbb : y===0 ? 0x992145 : hue;
          vertex(b,p,normal,colour,.62+.35*y,KIND.foliage,
            (sign>0 ? .96 : .85)+.12*z,.06+.093*drop,y>1 ? .18 : 0,.75);
        }
        const face = (a: number, u: number, v: number) =>
          b.rawTri(start+a,start+(sign>0 ? u : v),start+(sign>0 ? v : u));
        face(0,2,1); face(0,3,2);
        face(1,2,4); face(4,2,5);
        face(5,2,6); face(2,3,6);
      }
    }
  }
}

/** The light of a ripe pod shines between its darker ribs. */
function pod(b: MeshBuilder, anchor: Vector3, size: number, r: Rng) {
  const start = b.vertexCount, n = 10;
  const hues = [0x4e622c,0x81953c,0xff8e21,0xffd869,0xfff6b9,0xd05a28];
  const flare = [.08,.38,.62,.52,.24,.026];
  const bias = r.range(-.39,.34);
  const turn = r.range(0,tau);
  for (let j=0; j<flare.length; j++) {
    const t=j/(flare.length-1);
    for (let i=0; i<n; i++) {
      const a=tau*i/n+turn+.71*t;
      const x=Math.cos(a),z=Math.sin(a);
      const radius=flare[j]*size*(i%2 ? .81 : 1);
      const p=anchor.clone().add(V(x*radius+size*(bias*t+.26*t*t),
        -size*(1.92*t+(j===1 ? .23*(i%2) : 0)),z*radius));
      const normal=V(x,1.3-2.7*t,z).normalize();
      vertex(b,p,normal,hues[j],.65+.35*t,KIND.foliage,i%2 ? .83 : 1.05,
        .09+.2*t,j<2 ? 0 : i%2 ? .29 : 1.23,.62);
      if (!j) continue;
      const k=start+(j-1)*n+i,l=start+(j-1)*n+(i+1)%n;
      b.rawTri(k,l,k+n);
      b.rawTri(l,l+n,k+n);
    }
  }
  const tip=start+(flare.length-1)*n;
  for(let i=1; i<n-1; i++) {
    b.rawTri(start,start+i+1,start+i);
    b.rawTri(tip,tip+i,tip+i+1);
  }
}

function vineyard(b: MeshBuilder, island: Island, amber: boolean) {
  const d = island.def, r = new Rng(d.seed*541+97);
  const w = { ...island.flank, pos: island.colliderVerts };
  const blossom=amber ? pod : bloom;
  const bends = amber ? [0,3.5,7.5,13.2,18,22.3] : d.id==='orchard1' ? [1,6,11,3.03] : [3,8,14,21];
  for(const [index,mark] of bends.entries()) {
    const s = mark*w.segments/24;
    // Only the south lip can carry a high bough. Brisa flies west
    // immediately below the opposite bank.
    const lip = d.id==='orchard1' && index===3;
    const spread = amber ? 5 : lip ? 1.87 : 2.62;
    const row = lip ? 2.41 : w.foot + (w.rings.length-1-w.foot) * (amber ? .23 : .32);
    const shoulder = cliffPoint(w,s,row);
    const out=V(shoulder.x-d.x,0,shoulder.z-d.z).normalize();
    const u=V(out.z,0,-out.x);
    const span = amber ? 3.87 : lip ? 1.04 : 1.58;
    const start = cliffPoint(w,s-spread,row-1.68);
    const end = cliffPoint(w,s+spread,row+1.76);
    const bough = Array.from({length:7},(_,i) => {
      const v=i/6,curve=Math.sin(Math.PI*v);
      const p = start.clone().lerp(end,v).lerp(shoulder,curve*.76);
      p.y -= span*curve*(.95+.26*Math.sin(v*tau));
      return p.addScaledVector(out,span*(1.41*curve-.22));
    });
    stem(b,bough,{r:span*.19,end:span*.13,colour:0x6b453c,rib:.17,sides:4,grain:4});
    for(let j=1; j<6; j++) {
      const close = j%2 ? undefined : detail(b,'throughMid');
      const root=bough[j];
      const size=span*r.range(.37,.61);
      const length=span*r.range(1.36,amber ? 4.1 : lip ? 3.58 : 5.72);
      const sway=r.range(-.62,.9);
      const vine=Array.from({length:5},(_,i)=>{
        const t=i/4;
        return root.clone().addScaledVector(u,size*sway*Math.sin(Math.PI*t))
          .addScaledVector(out,size*t).setY(root.y-length*t);
      });
      stem(b,vine,{r:.087*span,end:.03*span,colour:0x6a773d,sides:3,flex:.09});
      blossom(b,vine[4],size,r);
      for(let i=0;i<3;i++) {
        const v=vine[i===2 ? 3 : i];
        const tip=v.clone().addScaledVector(out,size*r.range(.58,1.34))
          .addScaledVector(u,size*((i+j)%2 ? 1.39 : -1.39));
        tip.y-=size*r.range(.12,.87);
        blade(b,v,tip,size*.83,r.range(-1.08,.99),i===0 ? 0xb5bf55 : 0x67934b,.46);
      }
      if (close) {
        blossom(b,vine[2],size*.72,r);
        close();
      }
    }
  }
}

/** An irregular fan with a folded upper surface and a scalloped lower
 * edge. Adjacent ribs share their tips so the light cannot leak through. */
function bracket(b: MeshBuilder, base: Vector3, out: Vector3, size: number, r: Rng) {
  const side = V(out.z,0,-out.x);
  const skew=r.range(-.32,.32);
  const shell = r.pick([0xc74846,0xe46c32,0xc25764]);
  const n=11;
  const spokes = Array.from({length:n+1},(_,j)=>{
    const a = (j/n-.5)*Math.PI*1.1;
    const x=Math.sin(a), z=Math.cos(a);
    const length = size*r.range(.86,1.07);
    const at = (dist: number,h: number) =>
      base.clone().addScaledVector(side,x*length*dist*1.45)
        .addScaledVector(out,z*length*dist)
        .setY(base.y + size*(h+dist*(skew*x+.067*Math.sin(5*a))));
    return [at(0,.35),at(.69,.11),at(1,-.27),at(.96,-.39),at(.51,-.48-(j%2)*.172),at(0,-.77)];
  });
  for (const edge of [spokes[0],spokes[n]]) {
    const p = edge===spokes[n] ? edge : edge.slice().reverse();
    b.quad(p[0],p[1],p[4],p[5],{color:0x72354a,kind:KIND.foliage});
    b.quad(p[1],p[2],p[3],p[4],{color:shell,kind:KIND.foliage});
  }
  for(let j=0;j<n;j++) {
    const a=spokes[j],c=spokes[j+1];
    const colors = [0x753447,shell,0xffac54,0xffe097,j%2 ? 0xffc451 : 0xb93a23,0x85303f];
    for(let k=0;k<5;k++) {
      const surface: Paint = {color:[colors[k+1],colors[k]],kind:KIND.foliage,
        sss:k<2 ? .18 : .68,emissive:k===2 || k===3 ? .44 : 0,ao:k===0 ? [.96,.47] : 1};
      if(k===0) b.tri(a[k],a[k+1],c[k+1],surface);
      else if(k===4) b.tri(a[k],a[k+1],c[k],surface);
      else b.quad(a[k],a[k+1],c[k+1],c[k],surface);
    }
  }
}

function gills(b: MeshBuilder, island: Island) {
  const w={...island.flank,pos:island.colliderVerts};
  const d=island.def, r=new Rng(d.seed*92+1941);
  const count = d.id === 'rootfall' ? 5 : 7;
  for(let i=0;i<count;i++) {
    const s=(i+r.range(.08,.51))*w.segments/count;
    const y=w.foot+(w.rings.length-1-w.foot)*(i%2 ? r.range(.04,.18) : r.range(.34,.55));
    const width=r.range(4.87,7.24);
    for(let j=0; j<3; j++) {
      const u = s + [0,-2.85,2.18][j];
      const p = cliffPoint(w,u,y+j*1.07);
      const out = V(p.x-d.x,0,p.z-d.z).normalize();
      const close = j===0 ? undefined : detail(b,'throughMid');
      bracket(b,p.addScaledVector(out,-.08*width),out,[1,.7,.58][j]*width,r);
      close?.();
    }
  }
}

export function cliffGarden(b: MeshBuilder, island: Island) {
  const id = island.def.id;
  if (id==='orchard1' || id==='orchard2' || id==='lanternwood') vineyard(b,island,id==='lanternwood');
  if (id==='mushroom_terraces' || id==='rootfall') gills(b,island);
}
