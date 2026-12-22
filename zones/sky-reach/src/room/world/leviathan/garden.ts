import { canopy } from '../../render/canopy.ts';
import { SPRIG } from '../../render/leafAtlas.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { noise2, smoothstep } from '../../util/noise.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
export { backTrees } from './grove.ts';
import { throat } from './blowhole.ts';
import { clearing, spine } from './meadow.ts';
import { tuft } from '../crownGrowth.ts';
import { blade, stem, V, vertex } from '../growth.ts';

const tau=2*Math.PI;
type Height=(x:number,z:number)=>number;

function mix(a: number, b: number, t: number): number {
  const channel = (i: number) => Math.round(((a >> i) & 255) * (1 - t) + ((b >> i) & 255) * t);
  return channel(16) << 16 | channel(8) << 8 | channel(0);
}

function soil(b: MeshBuilder, slices: number, layers: number) {
  const first=b.vertexCount;
  for(let i=0;i<=layers;i++)for(let j=0;j<slices;j++){
    const a=j*tau/slices;
    const t=(i+.001)/(layers+.001)*2.46;
    const r=Math.sin(t);
    const x=Math.cos(a)*24*r,z=-2+32*Math.sin(a)*r;
    const acorn=noise2(x*.17,z*.17,33);
    const turf=noise2(x*.47,z*.51,9);
    const fine=noise2(x*1.31,z*1.31,11);
    const path=clearing(x,z);
    const earth=Math.cos(t);
    const wear=1-smoothstep(-.62,.451,path+fine*.26);
    const bloom=smoothstep(-.78,.51,.72*acorn+.4*turf+.08*fine);
    const p=V(x,-5+5*earth+.044*turf-.028*wear-(earth>0?throat(x,z):0),z);
    // The saddle compresses the turf. Without this shallow bed the
    // rounded back pokes through the centre of the second timber run.
    if(z<-28.2&&earth>0)p.y-=.237*(1-smoothstep(2.07,3.96,Math.abs(x)))*(1-smoothstep(-31,-28.2,z));
    const n=V(x/(24*24),earth/5,(z+2)/(32*32)).normalize();
    const dark=.57+.44*smoothstep(-.16,.49,earth);
    const green = mix(0x49713b, 0x96ac43, bloom);
    const soil = mix(0x96734d, 0xc29b6d, smoothstep(-.399, .426, turf + fine * .39));
    const sun = smoothstep(-.06, .27, earth);
    const dye = mix(0x48533a, mix(green, soil, wear), sun);
    const shade = smoothstep(-.193, 1.315, Math.min(
      Math.hypot(x+9,z+5)-2.224, Math.hypot(x-7.5,z+9)-1.856, Math.hypot(x-2,z+8)-.792));
    // Match the fine texture on the shell. Colour can be interpolated
    // across a path, but mixing the surface IDs yields spurious water.
    vertex(b,p,n,dye,(.68+.32*sun)*(.56+.44*shade),KIND.rock,dark*(.87+.13*bloom+.112*fine));
    if(!i)continue;
    const u=first+(i-1)*slices+j,w=first+(i-1)*slices+(j+1)%slices;
    b.rawTri(u,w,u+slices);b.rawTri(u+slices,w,w+slices);
  }
}

/** The oldest roots reach around the outer edge and trail off the shell.
 * The individual ribs support small outcrops and fans of bladderwrack. */
function shore(b:MeshBuilder,rng:Rng) {
  const leaf=canopy(b);
  for(let j=0;j<43;j++){
    // Part the roots either side of the saddle without changing the
    // seed stream for all the leaf sprays around the other shore.
    const raw=tau*j/43+rng.range(-.038,.027);
    const delta=raw-tau*.75;
    const a=raw+Math.sign(delta)*Math.max(0,.234-.268*Math.abs(delta));
    const dir=V(Math.cos(a),0,Math.sin(a)),along=V(-dir.z,0,dir.x);
    const foot=V(dir.x*23.6,-4.7,-2+dir.z*31.5);
    const toe=foot.clone().addScaledVector(dir,rng.range(.41,1.4));
    const root=foot.clone().addScaledVector(dir,-1.81);root.y+=1.88;
    const end=toe.clone().addScaledVector(dir,1.56).addScaledVector(along,rng.range(-1,1));
    end.y-=rng.range(1.56,4.26);
    stem(b,[root,foot,toe,end],{r:1.19,end:.27,colour:0x5a4232,tip:0x413037,
      sides:8,twist:.34,rib:.18,grain:3});
    b.push().translate(foot.x,foot.y-.09,foot.z).rotateY(-a).rotateZ(rng.range(-.39,.23));
    b.blob(rng.range(.94,1.61),rng.range(.85,1.5),rng.range(1.91,2.84),1,
      {color:[0x463541,0x847360],ao:[.47,.99],kind:KIND.rock,lump:[.23,.39]});
    b.pop();
    tuft(b,rng,foot.clone().add(V(0,1.24,0)),rng.range(1.45,2.51),
      j%7===3?{lo:0xd9768e,hi:0xffd2d8}:{lo:0x34502d,hi:0x94ac44},13,.46,.17, j%7===3?SPRIG.blossom:SPRIG.ivy);
    const mid=detail(b,'throughMid');
    const len=rng.range(2.79,8.7);
    for(let h=0;h<4;h++){
      const start=toe.clone().addScaledVector(along,rng.range(-1.49,1.49));
      const low=start.clone().addScaledVector(dir,rng.range(.9,1.98));
      low.y-=len*rng.range(.58,1.17);low.z-=rng.range(.77,2.93);
      const elbow=start.clone().lerp(low,.44).addScaledVector(dir,1.13);
      stem(b,[start,elbow,low],{r:rng.range(.051,.122),end:.021,sides:4,
        colour:0x4e6733,tip:0x98ad4a,flex:.21,twist:.47});
      const tone=h%3===0?0x8fa941:0x537934;
      for(let i=0;i<3;i++){
        const u=i*.29;
        const spray=start.clone().lerp(low,u).addScaledVector(dir,Math.sin(u*3.14));
        const tip=spray.clone().lerp(low,.55).addScaledVector(dir,.88);
        leaf.spray(spray,tip,rng.range(.97,1.88),rng.range(-1.8,1.8),dir,
          tone,.91,i===1?SPRIG.willow:SPRIG.ivy,.46,i===0?0:1,.33);
      }
    }
    mid();
  }
}

function green(b:MeshBuilder,rng:Rng,surface:Height) {
  const tufting=detail(b,'throughMid');
  for(let j=0;j<2672;j++){
    const x=rng.range(-24,24),z=rng.range(-34,30);
    const r=(x/24)**2+((z+2)/32)**2;
    if(r>.971||clearing(x,z)<.421)continue;
    const y=surface(x,z)-.096;
    const cloud=noise2(x*.29,z*.29,52);
    const h=rng.range(.29,.663)*(.88+.53*cloud);
    const colour=cloud>.3?0xb4bd51:cloud<-.21?0x739635:0x8bad44;
    for(let k=0;k<4;k++){
      const a=k*2.399+z+x;
      const dx=Math.cos(a),dz=Math.sin(a);
      const p=V(x+dx*.19,y,z+dz*.19),n=V(dx,.61,dz).normalize();
      const l=rng.range(.67,1.11)*h;
      const m=vertex(b,p,n,colour,.62,KIND.foliage,.72,.04,0,.25);
      vertex(b,p.add(V(-.083*dz,0,.083*dx)),n,colour,.64,KIND.foliage,.84,.05,0,.31);
      vertex(b,V(x+.18*dx+l*.36,y+l,z+.38*dz-l*.18),n,colour,.99,KIND.foliage,1.12,.44,0,.68);
      b.rawTri(m,m+1,m+2);b.rawTri(m,m+2,m+1);
    }
    if(cloud>.17&&j%4===0){
      const p=V(x,y,z),tip=V(x+.15,y+h*1.36,z+.067);
      stem(b,[p,tip],{r:.021,end:.013,sides:3,colour:0x587632,kind:KIND.foliage,flex:.31});
      const petals=j%3===0?0xf29193:j%3===1?0xffdda2:0xfffae7;
      for(let i=0;i<5;i++){
        const a=z+tau*i/5;
        blade(b,tip,tip.clone().add(V(Math.cos(a)*.16,.066,Math.sin(a)*.16)),.124,.14,petals,.34);
      }
      b.blob(.068,.041,.068,0,{color:0xffbb34,kind:3,sway:.31},tip.x,tip.y+.031,tip.z);
    }
  }
  tufting();
}

export function backGarden(b:MeshBuilder,surface:Height){
  const rng=new Rng(58035);
  const close = detail(b, 'near');
  soil(b, 167, 68);
  close();
  const far = detail(b, 'beyondNear');
  soil(b, 74, 28);
  far();
  shore(b,rng);
  green(b,rng,surface);
  // Small blue shell fragments follow the landing path toward Suli.
  // Keep these in the meadow's moving frame, in the same soil as the
  // original stepping stones. The shrine stands inside the fork.
  const walk=new Rng(4971);
  for(const [x0,z0,dx,dz,n] of [[-6.35,12.09,2.90,-11.34,11],[-3.45,.75,6.65,-2.25,7],
    [-4.89,7.32,8.47,-.13,9],[3.58,7.19,-.38,-8.69,8]]){
    for(let i=0;i<n;i++){
      const t=i/n;
      const x=x0+t*dx+walk.range(-.171,.171),z=z0+t*dz+walk.range(-.132,.132);
      if(Math.abs(x-spine(z))<1.17)continue;
      const y=surface(x,z);
      const slope=Math.atan((surface(x,z-1)-surface(x,z+1))*.5);
      b.push().translate(x,y-.068,z).rotateX(slope).rotateZ(-Math.atan(x/113)).rotateY(Math.atan2(dx,dz)+walk.range(-.278,.278));
      b.blob(walk.range(.63,.864),.13,walk.range(.443,.609),1,
        {color:[0x98785a,i%2===0?0xdcaf7b:0xd7b997],kind:KIND.rock,lump:[.061,1.93]});
      if(!(i%3))for(const s of [-1,1]){
        b.blob(.081,.061,.227,1,{color:[0x305760,0x58a8ae],kind:KIND.rock},s*.146,.022,.037);
        b.blob(.101,.072,.117,1,{color:[0x75514c,0xf3dcc1],kind:KIND.rock},s*.342,.006,.071);
      }
      b.pop();
    }
  }
  // Worn flagstones take the slope of the meadow. Keep the blowhole clear.
  for(let j=0;j<42;j++){
    const z=-25.5+1.19*j;
    if(Math.abs(z-17)<2.77||Math.abs(z-4)<2.84)continue;
    const x=spine(z)+rng.range(-.29,.26);
    const slope=Math.atan((surface(x,z-1)-surface(x,z+1))*.5);
    b.push().translate(x,surface(x,z)-(j===0?.303:.069),z).rotateX(slope).rotateY(rng.range(-.61,.44));
    b.blob(rng.range(.79,1.27),rng.range(.112,.17),rng.range(.56,.87),1,
      {color:[0x9e7859,j%3===0?0xeecc9d:0xdbb78c],kind:KIND.rock,lump:[.07,1.94]});
    for(const sign of [-1,1]){
      b.blob(rng.range(.09,.28),.108,.22,0,{color:[0x866655,0xdabd94],kind:KIND.rock},
        sign*rng.range(1.02,1.41),-.029,rng.range(-.36,.46));
    }
    b.pop();
  }
}
