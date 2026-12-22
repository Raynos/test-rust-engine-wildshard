// Perennial roof planting. Patches follow the pitched turf and the trailing
// stems turn over its lip, leaving the retaining boards visible between beds.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';
import type { Geo } from './geo.ts';

type Point = [number, number, number];
type Surface = (x: number, angle: number, side: number, offset: number) => Point;
type Paint = [number, number];

// A wrapping pigment tile for the short grass and sedum carpeting the sod.
// Strokes grow together in small fans and settle into the mip levels at distance.
export function turfPigment(): THREE.DataTexture {
  const n=128, pixels=new Uint8Array(n*n*4), rng=mulberry32(818531);
  for(let i=3;i<pixels.length;i+=4) pixels[i]=255;
  for(let clump=0;clump<120;clump++) {
    const x=rng()*n,y=rng()*n,base=rng()*6.28;
    const tone=.42+.56*rng();
    for(let k=0;k<5;k++) {
      const turn=base+(k-2)*.36, dx=Math.cos(turn), dy=Math.sin(turn);
      const reach=2.9+4*rng(),width=.8+1.3*rng();
      for(let ix=Math.floor(x-reach-2);ix<Math.ceil(x+reach+2);ix++)
        for(let iy=Math.floor(y-reach-2);iy<Math.ceil(y+reach+2);iy++) {
          const px=ix+.5-x,py=iy+.5-y,t=(dx*px+dy*py)/reach;
          if(t<=0 || t>=1) continue;
          const cross=-dy*px+dx*py-.42*t*t;
          const cov=Math.min(1,Math.max(0,(Math.sin(t*Math.PI)**.74*width-Math.abs(cross))));
          const i=4*((iy+n)%n*n+(ix+n)%n);
          pixels[i]=Math.max(pixels[i],Math.round(255*cov*tone));
          pixels[i+1]=Math.max(pixels[i+1],Math.round(255*cov*(.35+.6*t)));
        }
    }
  }
  const tex=new THREE.DataTexture(pixels,n,n);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.generateMipmaps=true;
  tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

/** Root-bound sheets of sod overlap across the pitch. Their broad backs meet
 * at the ridge and the lower, scalloped tongues roll back underneath. */
export function roofShoulders(leaf: Geo, length: number, seed: number, surface: Surface, deepTurf = false, weathered = false): void {
  const rand = mulberry32(seed*127+18019);
  const positions: number[] = [], indices: number[] = [], colors: number[] = [];
  const color = new THREE.Color();
  const dampMoss = new THREE.Color(0x485f42), dryGrass = new THREE.Color(0xbb9c59);
  const count = Math.max(2, Math.round(length/3.7));
  const rows = [[.024,.08],[0,.28],[.040,.47],[.12,.57],[.29,.61],
    [.50,.59],[.71,.48],[.87,.39],[1,.12]];
  for (const side of [-1,1]) {
    const pitch=length/count;
    for (let layer=0;layer<2;layer++) for (let bank=0;bank<count;bank++) {
      const centre=(bank+.5+.13*(layer-.5))*pitch-length/2;
      const width=pitch*(.62+.14*rand()), lean=(rand()-.5)*pitch*.84;
      const fall=.32+rand()*.36, phase=rand()*Math.PI*2, thickness=.82+rand()*.55;
      const base=positions.length/3, cols=Math.ceil(width*(deepTurf ? 7 : 4.4));
      for (let i=0;i<=cols;i++) {
        const u=2*i/cols-1, shoulder=Math.pow(Math.max(0,1-u*u),.57);
        const scallop=.07*Math.sin(2.1*Math.PI*u+phase)+.045*Math.cos(3.2*Math.PI*u-.5*phase);
        const lip=(layer ? 1.40 : .80)-fall*shoulder+.22*u+scallop*shoulder;
        const summit=(layer ? 1.79 : 1.32)+.13*Math.sin(2.8*u+phase);
        const gathered=shoulder*(.83+.17*Math.cos(3.3*u+phase));
        for(let j=0;j<rows.length;j++) {
          const [v,height]=rows[j], angle=lip+(summit-lip)*v;
          const x=Math.max(-length*.488,Math.min(length*.488,
            centre+width*u+lean*(1-v)*shoulder));
          // Fold the underside into the underlying turf course. The narrow
          // return at the verge seats on the timber curb at either gable.
          const end = Math.min(1, Math.max(0, (length*.49 - Math.abs(x)) / .60));
          const crest = (layer ? .10 : .035) + gathered*height*thickness*(layer ? .78 : .68);
          const seated = -.07 + end*(crest+.07) * (j === 0 ? .10 : 1);
          // Heavy sod on the small stone cottage folds over the lower bank.
          // Its gable ends still settle onto the common timber curb.
          const full = (layer ? .25 : .09) + gathered*height*thickness*(layer ? 1.04 : .84);
          const offset = deepTurf ? seated + end*(full-seated) : seated;
          positions.push(...surface(x,angle,side,offset));
          // The rolled return exposes roots before the dense moss turns
          // into brighter new growth. Broken dark patches follow the slope.
          const fleck=Math.sin(x*4.7+v*9+phase)*.34+Math.cos(x*2.2-v*13)*.22;
          const patch=Math.sin(u*3.5+v*8.5+phase)+fleck+.28*Math.sin(x*5.8-v*2.1);
          const rich=bank%3===1?0x6c9349:bank%3===2?0x78934a:0x689043;
          const moss=layer ? (bank%3===1?0x8da94d:0xa4af56) : (bank%3===2?0x718d4a:0x74934e);
          const dye=j===0 ? 0x35432c : j===1 ? 0x496236 : j===2 ? rich : moss;
          color.setHex(dye);
          if (weathered && j > 1) {
            // Moist pockets and straw follow the turn of the existing sheet.
            // Keep the crest, underside and thin return in their original dyes.
            const edge = THREE.MathUtils.smoothstep(v, .025, .16) *
              (1 - THREE.MathUtils.smoothstep(v, .38, .77)) *
              (1 - THREE.MathUtils.smoothstep(angle, 1.22, 1.53));
            const field = Math.sin(x * 1.43 + phase + v * 4.6) +
              .55 * Math.sin(x * 3.1 - phase - v * 8.2);
            const dry = THREE.MathUtils.smoothstep(field, .08, .85);
            color.lerp(dampMoss, edge * (1-dry) * .81);
            color.lerp(dryGrass, edge * dry * .84);
          }
          const wash=.90+.14*patch+.065*Math.sin(u*8.5-v*3.7);
          colors.push(color.r*wash,color.g*wash,color.b*wash);
          if (!i || !j) continue;
          const k=base+i*rows.length+j, n=rows.length;
          if(side===1) indices.push(k-n-1,k-1,k,k-n-1,k,k-n);
          else indices.push(k-n-1,k,k-1,k-n-1,k-n,k);
        }
      }
      // Short fibres hang downward from the cut turf in uneven groups.
      for(let i=0;i<cols;i++) {
        const u=2*(i+.5)/cols-1;
        if(Math.abs(u)>.91 || Math.sin(5*u+phase)<-.74) continue;
        const e=base+i*rows.length+2, f=e+rows.length;
        const size=.075+.12*rand(), tip=positions.length/3;
        for(const t of [.23,.76,.4]) {
          const x=positions[e*3]*(1-t)+positions[f*3]*t;
          const y=positions[e*3+1]*(1-t)+positions[f*3+1]*t;
          const z=positions[e*3+2]*(1-t)+positions[f*3+2]*t;
          const low=positions.length/3===tip+2;
          positions.push(x+(low?size*.19:0),y-(low?size:.01),z+side*(low?.02:.005));
          color.setHex(low?0x546c38:0x70893b);colors.push(color.r,color.g,color.b);
        }
        if(side===1) indices.push(tip,tip+2,tip+1);else indices.push(tip,tip+1,tip+2);
        if (weathered && layer === 0 && Math.cos(u*6+phase) > -.28) {
          // Short straw and grass tips part beside the existing root fringe.
          // Their bases share the cut face and their tips stay above its roots.
          const shoot=positions.length/3;
          for (const [t,drop] of [[.54,0],[.74,0],[.95,.61]]) {
            const x=THREE.MathUtils.lerp(positions[e*3],positions[f*3],t);
            const y=THREE.MathUtils.lerp(positions[e*3+1],positions[f*3+1],t);
            const z=THREE.MathUtils.lerp(positions[e*3+2],positions[f*3+2],t);
            positions.push(x,y-size*drop,z+side*(.008+drop*.047));
            color.setHex(drop ? 0xa99c55 : 0x768649);
            colors.push(color.r,color.g,color.b);
          }
          if(side===1) indices.push(shoot,shoot+2,shoot+1);else indices.push(shoot,shoot+1,shoot+2);
        }
      }
    }
  }
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  mesh.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  mesh.setIndex(indices);mesh.computeVertexNormals();
  leaf.add(mesh,{painted:true});
  mesh.dispose();
}

export function roofGarden(leaf: Geo, sod: Geo, length: number, seed: number, surface: Surface,
    bedSurface: Surface = surface, deepTurf = false, weathered = false) {
  roofShoulders(sod,length,seed,bedSurface,deepTurf,weathered);
  const rng = mulberry32(seed + 21811);
  const fern: Paint = [0x28452f, 0x688642], moss: Paint = [0x476631, 0x96a941];
  const sedum: Paint = [0x648136, 0xb1b54a], sprout: Paint = [0x365936, 0x729844];
  const wax: Paint = [0x294c3b, 0x587c46];
  const violet: Paint = [0x674185, 0xb595df], blue: Paint = [0x424c91, 0x93a6df];
  const ivory: Paint = [0xd7d6af, 0xfff7df], pollen: Paint = [0xc89431, 0xffcf55];
  const buckets = new Map<Paint,{ p: number[]; f: number[] }>();
  function patch(points: Point[], faces: number[], paint: Paint, reverse = false) {
    let b = buckets.get(paint);
    if (!b) { b = {p: [], f: []}; buckets.set(paint,b); }
    const base = b.p.length / 3;
    for (const pt of points) b.p.push(...pt);
    for (let i=0;i<faces.length;i+=3) b.f.push(base+faces[i],base+faces[i+(reverse?2:1)],base+faces[i+(reverse?1:2)]);
  }
  // A moss cushion has a buried skirt, a scalloped shoulder and a soft dome.
  function cushion(x: number, angle: number, side: number, width: number, arc: number, fullness: number, color: Paint) {
    const n=9, verts:Point[]=[], faces:number[]=[], rim:number[]=[];
    for(let j=0;j<n;j++) rim.push(0.78+rng()*0.35);
    for (const [ring,height] of [[1.0,0.035],[0.92,0.65],[0.55,0.99]]) {
      for(let j=0;j<n;j++) {
        const a=j*2*Math.PI/n, l=rim[j]*ring;
        verts.push(surface(x+Math.cos(a)*width*l,angle+Math.sin(a)*arc*l,side,
          0.145+fullness*height*(0.88+0.12*Math.cos(3*a+angle))));
      }
    }
    verts.push(surface(x-width*0.08,angle+arc*0.05,side,0.18+fullness));
    for(let j=0;j<n;j++) {
      const k=(j+1)%n;
      for(let row=0;row<2;row++) {const a=row*n;faces.push(a+j,a+k,a+n+j,a+k,a+n+k,a+n+j);}
      faces.push(2*n+j,2*n+k,3*n);
    }
    patch(verts,faces,color,side<0);
  }
  // A keeled, curved leaf presents an upper surface to both the yard and the sky.
  function blade(p:Point,dx:number,dy:number,dz:number,width:number,paint:Paint) {
    const [x,y,z]=p, span=Math.hypot(dx,dz)||1, sx=-dz/span*width, sz=dx/span*width;
    const mid:Point=[x+dx*.48,y+dy*.66+.045,z+dz*.48];
    patch([p,[mid[0]+sx,mid[1],mid[2]+sz],[mid[0],mid[1]+width*.45,mid[2]],
      [mid[0]-sx,mid[1],mid[2]-sz],[x+dx,y+dy,z+dz]],[0,1,2,0,2,3,1,4,2,2,4,3],paint);
  }
  // A fleshy trailing leaf turns its broad face out over the eave. The tip
  // curls away while the pale midrib stays lit above the dark lower lobes.
  function trailingLeaf(p:Point,side:number,dx:number,dy:number,width:number,paint:Paint) {
    const span=Math.hypot(dx,dy), nx=-dy/span*width, ny=dx/span*width;
    const at=(t:number,w:number,bow:number):Point=>[
      p[0]+dx*t+nx*w,p[1]+dy*t+ny*w,p[2]+side*bow,
    ];
    patch([p,at(.28,-.69,.028),at(.52,-1,.046),at(.67,-.68,.057),at(1,0,.014),
      at(.69,.69,.058),at(.42,.95,.045),at(.26,.53,.026),at(.49,0,.095)],
      [0,1,8,1,2,8,2,3,8,3,4,8,4,5,8,5,6,8,6,7,8,7,0,8],paint,side<0);
  }
  // Five ivory rays turn around a raised amber disk. The face tilts towards
  // the eave instead of disappearing edge-on from an ordinary approach.
  function star(p:Point,side:number,r:number,spin:number) {
    const [x,y,z]=p;const disk:Point[]=[[x,y+.016,z+side*.014]], fan:number[]=[];
    for(let k=0;k<5;k++) {
      const a=spin+k*2*Math.PI/5, dx=Math.cos(a), dz=Math.sin(a);
      const spot=(l:number,w:number,lift:number):Point=>[x+r*(dx*l-dz*w),
        y+r*(dz*l+dx*w)*.68+lift,z-side*r*(dz*l+dx*w)*.72];
      patch([spot(.17,0,.004),spot(.69,-.27,.012),spot(.98,-.16,.014),spot(1,.13,.016),spot(.71,.26,.012)],
        [0,1,2,0,2,3,0,3,4],ivory,side<0);
      disk.push(spot(.29,0,.011));fan.push(0,k+1,(k+1)%5+1);
    }
    patch(disk,fan,pollen,side<0);
  }
  function bell(p:Point,side:number,r:number,paint:Paint) {
    const [x,y,z]=p,n=6,v:Point[]=[[x,y,z]],faces:number[]=[];
    for(let j=0;j<n;j++) {
      const a=j*2*Math.PI/n, c=Math.cos(a),s=Math.sin(a);
      v.push([x+c*r*.81,y-r*(.86+.30*s),z+side*(.50*r-.68*r*s)]);
    }
    v.push([x,y-.53*r,z+side*r*.18]);
    for(let j=0;j<n;j++) {const a=1+j,b=1+(j+1)%n;faces.push(0,a,b,n+1,b,a);}
    patch(v,faces,paint,side<0);
  }

  for(const side of [-1,1]) {
    const beds=length>10?4:length>6?3:2;
    for(let k=0;k<beds;k++) {
      const x=length*((k+.5+(rng()-.5)*.28)/beds-.5);
      const width=Math.min(1.38,length/beds*(.35+rng()*.09));
      const angle=.035+rng()*.09;
      // Each colony starts upslope; the lower, darker cushion falls over wood.
      cushion(x,angle,side,width,.21,.26,fern);
      cushion(x-width*.19,angle+.23,side,width*.89,.29,.29,moss);
      cushion(x+width*.27,angle+.40,side,width*.68,.22,.22,sedum);
      // Lobes of stonecrop knit the mats together. Short leaf blades overlap
      // the cut, with brighter tufts on the rise and darker leaves under it.
      for(let tuft=0;tuft<11;tuft++) {
        const u=(tuft+.4+rng()*.25)/11-.5, px=x+width*u*1.83;
        const pa=angle-.11+Math.abs(u)*.16+rng()*.045;
        const anchor=surface(px,pa,side,.42);
        for(let j=0;j<4;j++) {
          const bearing=rng()*Math.PI*2, size=.13+.13*rng();
          trailingLeaf(anchor,side,Math.cos(bearing)*size,Math.sin(bearing)*size-.075,
            .071+rng()*.035,tuft%3===0?sprout:fern);
        }
        if(tuft%3===1) cushion(px,pa+.13,side,.20+rng()*.19,.10,.24,tuft%2?moss:fern);
      }
      const trailers = k%2 ? 4 : 3;
      for(let t=0;t<trailers;t++) {
        const u=(t+.48)/trailers-.5, sx=x+u*width*1.45;
        const start=surface(sx,.14+Math.abs(u)*.10,side,.42);
        const lip=surface(sx+width*.13*Math.sin(t+seed),-.111,side,.48);
        const depth=Math.min((.43+.48*(1-Math.abs(u)*1.7))*(.75+rng()*.39),
          Math.max(.15,lip[1]-2.10));

        const drift = (rng()-.5)*.59, bow=(t%2?-1:1)*(.12+.08*rng());
        const trail=(f:number):Point=>[
          lip[0]+drift*f+bow*Math.sin(f*Math.PI),lip[1]-depth*f,lip[2]+side*(.10*f+.05*Math.sin(f*Math.PI)),
        ];
        leaf.sweep([[...start,.039],[...lip,.038],[...trail(.36),.031],[...trail(.70),.024],
          [...trail(1),.009]],5,{color:0x3e633e,colorTop:0x6c8148},.85);
        for(let j=0;j<5;j++) {
          const f=(j+.31+rng()*.24)/5, dir=j%2?-1:1,p=trail(f);
          const size=1-.49*f, dx=dir*(.29+.08*rng())*size;
          trailingLeaf(p,side,dx,-.18*size,.13*size,j%2?fern:sprout);
          const bud:Point=[p[0]-dir*.081,p[1]-.035,p[2]+side*.053];
          leaf.limb(...p,...bud,.015,.011,3,{color:0x4a633d});
          bell(bud,side,(.147+.044*rng())*size,k%2?blue:violet);
          if(j<3) {
            const twin:Point=[p[0]+dir*.095,p[1]-.06,p[2]+side*.089];
            leaf.limb(...p,...twin,.014,.010,3,{color:0x4a633d});
            bell(twin,side,(.13+.042*rng())*size,k%2?blue:violet);
          }
        }
      }
      for(let j=0;j<19;j++) {
        const u=(rng()-.5)*1.75,v=rng(),a=angle+.11+v*.42;
        const p=surface(x+width*u,a,side,.43+.10*Math.cos(u*2.4));
        const dir=rng()*Math.PI*2;
        blade(p,.24*Math.cos(dir),.13+.10*rng(),.22*Math.sin(dir),.072,sprout);
        if(j%2===0) {
          const head:Point=[p[0]+.03*Math.cos(dir),p[1]+.17,p[2]+side*.10];
          leaf.limb(...p,...head,.020,.015,4,{color:0x536d41});
          star(head,side,.15+rng()*.09,dir);
        }
        if(j%3===0) {
          const b=surface(x+width*u,a+.033,side,.49);
          for(let l=0;l<4;l++) {
            const leafDir=dir+l*1.67;
            trailingLeaf(b,side,.30*Math.cos(leafDir),.26*Math.sin(leafDir)+.02,.13,l%2?wax:sprout);
          }
        }
      }
    }
    // Broken ridge cushions and upright seed stalks interrupt the crown in
    // silhouette without laying a continuous hedge above the dormers.
    for(let k=0;k<Math.ceil(length/1.28);k++) {
      const x=(k+.5)*length/Math.ceil(length/1.28)-length/2;
      const a=1.10+rng()*.40,w=.56+rng()*.50;
      cushion(x,a,side,w,.19+rng()*.10,.12+rng()*.11,k%3?moss:sedum);
      for(let j=0;j<5;j++){
        const p=surface(x+(rng()-.5)*w*1.2,a+(rng()-.5)*.21,side,.31);
        const d=rng()*Math.PI*2;
        blade(p,.19*Math.cos(d),.20+rng()*.18,.15*Math.sin(d),.05,moss);
        if(j===1 && k%2===0) {
          const head:Point=[p[0],p[1]+.20,p[2]+side*.035];
          leaf.limb(...p,...head,.014,.011,3,{color:0x637746});
          star(head,side,.118,d);
        }
      }
    }
  }
  for(const [paint,b] of buckets) {
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(b.p,3));
    geo.setIndex(b.f);geo.computeVertexNormals();
    leaf.add(geo,{color:paint[0],colorTop:paint[1],speckle:.045,seed});
    geo.dispose();
  }
}
