// The visible survey is shared with the dormant collider. Work from its
// directed edges so every notch and detached island gets a back and a lip.
import { BufferGeometry, Float32BufferAttribute, Mesh } from 'three';
import { surveyHeight } from '../entities/ridge.ts';
import { noise2 } from '../core/math.ts';

export function ridgeBreak(face:Mesh) {
  const g=face.geometry;
  const top=g.getAttribute('position').array;
  const triangles=g.index!.array;
  const count=top.length/3;
  const inward=new Float32Array(2*count);
  const edge=new Set<number>();
  const pos:number[]=[],idx:number[]=[],dust:number[]=[];
  const depth:number[]=[];
  for(let k=0;k<triangles.length;k+=3) {
    const a=triangles[k],b=triangles[k+1],c=triangles[k+2];
    idx.push(c,b,a);
    for(let i=0;i<3;i++){
      const m=triangles[k+i],n=triangles[k+(i+1)%3];
      if(!edge.delete(n*count+m))edge.add(m*count+n);
    }
  }
  for(const code of edge){
    const a=Math.floor(code/count),b=code%count;
    const dx=top[3*b]-top[3*a],dz=top[3*b+2]-top[3*a+2];
    for(const i of [a,b]){
      inward[2*i]+=dz;
      inward[2*i+1]-=dx;
    }
  }
  for(let i=0;i<count;i++){
    const x=top[3*i],y=top[3*i+1],z=top[3*i+2];
    const k=1/Math.max(1,Math.hypot(inward[2*i],inward[2*i+1]));
    inward[2*i]*=k;
    inward[2*i+1]*=k;
    // Cut back towards the summit as well as down. A vertical cut
    // alone would leave paper-thin walls on the western escarpment.
    const taper=.404+.044*noise2(x*.057,z*.072,349)+.043*noise2(x*.07,y*.12,539);
    const u=x+taper*(3-x)+.19*inward[2*i];
    const v=z+taper*(14-z)+.19*inward[2*i+1];
    const depthHere=9.6+noise2(x*.23,z*.23,221)*1.4+5.1*(1-g.attributes.normal.getY(i));
    const d=Math.max(depthHere,y-surveyHeight(u,v)+2);
    depth.push(d);
    pos.push(u,y-d,v);
    dust.push(0);
  }
  function ring(i:number,band:number) {
    if(band===3){
      pos.push(pos[3*i],pos[3*i+1],pos[3*i+2]);
      dust.push(0);
      return;
    }
    const x=top[3*i],y=top[3*i+1],z=top[3*i+2];
    const high=band===1;
    const fraction=band===0?0:high?.12+.04*noise2(x*.17,z*.17,72):.57+.13*noise2(x*.17,z*.17,341);
    const inset=band===0?0:high?.47+.12*noise2(x*.51,z*.51,279):-.26+.31*noise2(x*.38,z*.32,271);
    const u=x+inset*inward[2*i]+(pos[3*i]-x)*fraction;
    const v=z+inset*inward[2*i+1]+(pos[3*i+2]-z)*fraction;
    const h=band===0?y:Math.min(y-depth[i]*fraction,surveyHeight(u,v)-.32);
    pos.push(u,h,v);
    dust.push(band===0?.34:.06);
  }
  for(const code of edge){
    const a=Math.floor(code/count),b=code%count;
    // Split normals at the chisel line and at each turn of the fault.
    for(let band=0;band<3;band++){
      const i=pos.length/3;
      ring(a,band);ring(b,band);ring(a,band+1);ring(b,band+1);
      idx.push(i,i+2,i+1,i+1,i+2,i+3);
    }
  }
  // At the abrupt toe of the sleeping survey, some adjacent samples
  // differ by a storey per metre. Split those exposed sides along their
  // original bedding. A line running up the inside of each fault joins
  // every step, even where several outcrops project beyond the escarpment.
  let cap=-Infinity,base=Infinity;
  for(let i=1;i<top.length;i+=3){
    cap=Math.max(cap,top[i]);
    base=Math.min(base,top[i]);
  }
  if(cap>47 && cap-base>92){
    const corners=[[-.52,-.84],[.37,-.91],[.93,-.58],[1,.34],
      [.61,.83],[-.45,1],[-.93,.54],[-1,-.35]];
    // Keep a single frame even where a strip of the summit turns inward.
    let ax=0,az=0;
    for(let i=0;i<count;i++){
      ax+=top[3*i]-3;
      az+=top[3*i+2]-14;
    }
    const norm=Math.max(.01,Math.hypot(ax,az));
    const rx=ax/norm,rz=az/norm;
    const ribs=[-1,1].map(side=>({side,last:-1}));
    for(let bed=0;bed*9.17<cap;bed++){
      const level=bed*9.17;
      const cuts:number[]=[];
      for(const code of edge){
        const a=3*Math.floor(code/count),b=3*(code%count);
        if((top[a+1]>level)===(top[b+1]>level))continue;
        const t=(level-top[a+1])/(top[b+1]-top[a+1]);
        cuts.push(top[a]+(top[b]-top[a])*t,top[a+2]+(top[b+2]-top[a+2])*t);
      }
      if(!cuts.length)continue;
      const toss=(tag:number)=>noise2(ax/count*.73+bed*.72,az/count*.36,tag);
      for(const rib of ribs){
        const side=rib.side;
        let best=-Infinity,x=0,z=0;
        for(let j=0;j<cuts.length;j+=2){
          const d=side*(rx*cuts[j+1]-rz*cuts[j]);
          if(d>best){best=d;x=cuts[j];z=cuts[j+1];}
        }
        const width=4.68+2.02*toss(187+side);
        const run=4.86+1.29*toss(201+side);
        const ledge=1.15*Math.cos(bed*1.47+side);
        const projection=ledge+1.78*toss(17+side);
        const taper=1-Math.max(0,1-(cap-level)/37)*.89;
        const line=pos.length/3;
        const scale=.95;
        const h=3.26*toss(606+side);
        for(let i=0;i<8;i++){
          const [dx,dz]=corners[i];
          const along=(dz*width*scale+side*(projection-.09*h)+.44*toss(410+i))*taper;
          const y=level+h+.76*toss(820+i)+.27*along;
          let depth=run*(1.06+dx*scale)+.34*toss(10+i);
          let u=0,v=0;
          for(let check=0;check<13;check++){
            u=x-rx*depth-rz*along;
            v=z-rz*depth+rx*along;
            if(surveyHeight(u,v)>y+.43)break;
            depth+=.58;
          }
          pos.push(u,Math.min(y,surveyHeight(u,v)-.36),v);
          dust.push(0);
        }
        for(let i=0;i<8;i++){
          const a=line+i,b=line+(i+1)%8;
          if(rib.last>=0) {
            const p=rib.last+i,q=rib.last+(i+1)%8;
            idx.push(p,q,a,q,b,a);
          }
          else if(i>0 && i<7)idx.push(line,b,a);
        }
        rib.last=line;
      }
    }
    for(const {last} of ribs)if(last>=0){
      for(let i=1;i<7;i++)idx.push(last,last+i,last+i+1);
    }
  }
  const back=new BufferGeometry();
  back.setIndex(idx);
  back.setAttribute('position',new Float32BufferAttribute(pos,3));
  back.setAttribute('aDust',new Float32BufferAttribute(dust,1));
  // Same local coordinates as the survey. With uLocalTex the strata
  // continue across the crack and turn with the rock.
  back.setAttribute('aTexOff',new Float32BufferAttribute(new Float32Array(pos.length),3));
  back.computeVertexNormals();
  const inside=new Mesh(back,face.material);
  inside.matrixAutoUpdate=false;
  inside.matrix=face.matrix;
  return inside;
}
