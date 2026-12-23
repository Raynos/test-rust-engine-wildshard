// Carried into the fifth cut. The pole at local zero stays against the palm
// while the lower point and the vanes fit inside the chiselled lip.
import * as THREE from 'three';
import { CROWN_RITE } from '../boss/crown.ts';
import { smoothstep } from '../core/math.ts';

export const reflection = { value:new THREE.Vector4(0,0,0,0) };

export function heartCut() {
  const data:number[]=[], pigment:number[]=[];
  const vertex=(i:number,r:number,y:number,turn:number,intensity:number,metal=false)=>{
    const a=i*Math.PI/3+turn;
    data.push(r*Math.cos(a), -y, r*Math.sin(a));
    const c = metal?[1.93,.98,.22]:[.22+.33*intensity,1.68+.22*intensity,2.15];
    pigment.push(c[0]*intensity,c[1]*intensity,c[2]*intensity);
  };
  const band=(r:number,h:number,t:number,R:number,H:number,T:number,k:number,metal=false)=>{
    for(let i=0;i<6;i++){
      const g=k*(.7+.31*Math.cos(4.3*i+h*27));
      vertex(i,r,h,t,g,metal);vertex(i+1,r,h,t,.9*g,metal);vertex(i,R,H,T,.55*g,metal);
      vertex(i+1,r,h,t,g*1.2,metal);vertex(i,R,H,T,g,metal);vertex(i+1,R,H,T,.7*g,metal);
    }
  };
  band(0,0,0,.058,.049,.2,1.53);
  band(.058,.049,.2,.093,.138,0,1.35);
  band(.093,.138,0,.097,.149,0,.77);
  band(.097,.149,0,.094,.178,0,.78,true);
  band(.094,.178,0,.092,.188,0,.92);
  band(.092,.188,0,.043,.282,.2,1.07);
  band(.043,.282,.2,0,.32,0,.54);
  for (let i=0;i<6;i++){
    const a=i*Math.PI/3;
    vertex(0,.107,.164,a,.94,true);
    vertex(0,.096,.154,a-.1,.63,true);
    vertex(0,.073,.096,a+.084,1.8,true);
    vertex(0,.096,.173,a+.12,1.4,true);
    vertex(0,.107,.164,a,.9,true);
    vertex(0,.091,.196,a+.04,.69,true);
  }
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(data,3));
  mesh.setAttribute('color',new THREE.Float32BufferAttribute(pigment,3));
  return mesh;
}

export class HeartStone {
  readonly mesh=new THREE.Mesh(heartCut(),new THREE.MeshBasicMaterial({
    vertexColors:true,side:THREE.DoubleSide,fog:false
  }));

  constructor(){
    this.mesh.name='Fifth Voice • Heart';
    this.hide();
  }

  hide(){
    this.mesh.visible=false;
    reflection.value.w=0;
  }

  update(t:number,hand:THREE.Object3D, socket:THREE.Vector3) {
    const m=this.mesh;
    m.visible=true;
    // Rig and stone have a common parent on the moving surface.
    m.parent!.worldToLocal(hand.getWorldPosition(m.position));
    const dock=smoothstep(.57,CROWN_RITE.strike,t), open=smoothstep(.06,.35,t);
    if(t>=CROWN_RITE.strike)m.parent!.worldToLocal(m.position.copy(socket));
    m.rotation.set(-.39*(1-dock),.27+(1-dock)*.43,-.55*(1-dock));
    m.scale.setScalar(open*(.53+.47*dock));
    const pulse=smoothstep(1.20,1.30,t)*(1-smoothstep(1.32,1.85,t));
    const signal=smoothstep(1.95,2.56,t);
    m.material.color.setScalar(.57+.35*dock+.74*pulse+.08*Math.sin(t*10.3));
    m.updateWorldMatrix(true,false);
    const center=reflection.value.set(0,-.117,0,1).applyMatrix4(m.matrixWorld);
    center.w=open*(.32+.37*dock+1.2*pulse+.44*signal);
  }
}
