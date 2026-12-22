// A campfire comprises rising, twisting skins and sparks. Each tongue is
// rooted between the actual timbers. Faces depth-test independently, so
// stepping over a log cuts a hole in the right place, even from above.
import * as THREE from 'three';
import { raycastWorld } from '../core/physics.ts';
import { mulberry32 } from '../core/math.ts';
import { U, ATMO_PARS, mood } from './atmosphere.ts';
import { HearthLight, OilSpill } from './firelight.ts';

const flameVS = /* glsl */ `
  uniform float uTime;
  uniform vec4 uWind;
  attribute vec4 aStem;
  attribute vec3 aSeed;
  varying vec3 vPoint;
  varying vec4 vPlume;
  varying vec3 vGas;
  void main(){
    vec3 home = modelMatrix[3].xyz;
    float seed = aSeed.x + dot(home.xz, vec2(2.3,7.2));
    float t = uTime;
    float phase = seed+t*aSeed.y;
    vec2 wind = uWind.xz*(.2+.8*uWind.y);
    float h=position.y;
    vec3 p;
    float heat,fade;
    vec2 root=aStem.xy;
    vGas=vec3(0.,0.,1.);
    if(aSeed.z < 1.5){
      // A narrow throat fed by the core. Animate the convolutions at
      // different speeds, with a coherent lean from the wind field.
      float wave = phase - 7.6*h;
      float growth=.93+.18*sin(phase*.78)+.13*cos(phase*1.27)+.11*sin(phase*.43);
      float hot = aSeed.z;
      float lift = h*aStem.z*growth;
      float pinch=1.+.19*sin(wave)+.17*cos(1.7*wave+seed);
      float rad = aStem.w*pow(1.-h,.83)*(.54+.46*smoothstep(0.,.18,h))*pinch;
      vec2 turn=vec2(sin(wave)+.47*cos(wave*1.65),cos(wave*.73+seed));
      vec2 center=root*(1.-.72*h)+wind*lift*lift*.54+turn*(.014+.059*h);
      float angle=2.*h+.35*sin(wave);
      vec2 ellipse=position.xz*vec2(1.,.72);
      center+=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*ellipse*rad;
      p=vec3(center.x,.11+lift,center.y);
      vec3 normal=normalize(vec3(ellipse.x,.12,ellipse.y));
      vGas.z=dot(normal,normalize(cameraPosition-home-p));
      heat=clamp((1.-h)*.7+.35*hot-.12*sin(wave),0.,1.);
      fade=(.54+.24*hot)*smoothstep(.01,.12,h)*(1.-smoothstep(.49,1.,h));
    }else if(aSeed.z<2.5){
      // Embers pop from the edge, trail the wind and cool as they rise.
      float life=fract(t*aSeed.y+.11*seed);
      float rise=(1.-(1.-life)*(1.-life))*aStem.z;
      float k=life*life;
      vec2 center=root+wind*rise*(.17+k*.35)+
        life*vec2(.18*sin(phase*11.),.25*cos(phase*7.));
      center+=position.xz*aStem.w;
      p=vec3(center.x,.16+rise+h*.033,center.y);
      heat=(1.-life)*.91;
      fade=1.56*smoothstep(.05,.18,life)*(1.-smoothstep(.45,1.,life));
    }else{
      // The last part of each plume cools as it breaks up. Between
      // embers, a small amount of ash remains visible against the sky.
      float life=fract(phase);
      float lift=life*aStem.z;
      vec2 center=root+wind*lift*(.51+.43*life)+vec2(sin(9.*phase),cos(7.*phase))*.12;
      p=vec3(center.x,.43+lift,center.y);
      float radius=.175+life*.56;
      p+=(vec4(position.x*radius,position.z*radius*1.37,0.,0.)*viewMatrix).xyz;
      fade=smoothstep(0.,.19,life)*(1.-smoothstep(.41,.93,life));
      heat=life;
      vGas=vec3(position.xz,-2.);
    }
    vPoint=home+p;
    vPlume=vec4(heat,fade,h,phase);
    gl_Position=projectionMatrix*viewMatrix*vec4(vPoint,1.);
  }
`;

const flameFS=/* glsl */ `
  ${ATMO_PARS}
  uniform sampler2D uNoiseTex;
  varying vec3 vPoint;
  varying vec4 vPlume;
  varying vec3 vGas;
  void main(){
    float h=vPlume.z;
    vec2 uv=vec2(.53*(vPoint.x+vPoint.z),.49*vPoint.y-.71*uTime);
    vec2 curl=texture2D(uNoiseTex,uv*1.46).rg;
    float cut=texture2D(uNoiseTex,uv*1.77+curl*.32).r;
    float farFade=1.-smoothstep(65.,95.,distance(cameraPosition,vPoint));
    if(vGas.z < -1.5){
      float shape=length(vGas.xy+(curl-.5)*.53);
      float density=(1.-smoothstep(.1,.99,shape))*smoothstep(.23,.71,cut);
      vec3 smoke=(.08+uAmbSky)*vec3(.42,.39,.35)+vec3(.18,.072,.013)*(1.-vPlume.x);
      float a=.19*density*vPlume.y*farFade;
      gl_FragColor=vec4(smoke*a,a);
      return;
    }
    float heat=clamp(vPlume.x+.45*(curl.x-.5)+.63*(cut-.5),0.,1.);
    vec3 flame=mix(vec3(.63,.043,.006),vec3(1.42,.37,.025),smoothstep(.07,.55,heat));
    flame=mix(flame,vec3(2.12,1.37,.52),smoothstep(.59,1.,heat));
    float alpha = vPlume.y * (1.-smoothstep(.36,.96,h+(cut-.45)*1.35));
    alpha *= farFade*smoothstep(-.38,.45,vGas.z)*smoothstep(.17,.46,cut);
    // Premultiplied emission. The far side may add heat through the thin
    // tips, but the opaque wood and stone still cut the flame.
    gl_FragColor=vec4(flame*alpha,.24*min(1.,alpha));
  }
`;

export function flameGeometry() {
  const rnd=mulberry32(0x441);
  const pos:number[]=[], stems:number[]=[], seeds:number[]=[], index:number[]=[];
  for(let i=0;i<29;i++){
    const kind=i<10?0:i<16?1:2;
    const steps=kind===2?2:10, sides=kind===2?3:6;
    const root=(kind===1?.16:.30)*Math.sqrt(rnd());
    const angle=i*2.39996;
    const x=root*Math.sin(angle), z=root*Math.cos(angle);
    const rise=kind===2?.71+rnd()*1.21:kind===1?.25+rnd()*.25:.84+rnd()*.35-root*1.04;
    const r=kind===2?.005+rnd()*.007:kind===1?.072+rnd()*.038:.102+.095*rnd();
    const phase=rnd()*100, speed=kind===2?.53+rnd()*.74:3.7+5.8*rnd();
    for(let k=0;k<=steps;k++){
      const base=pos.length/3;
      for(let s=0;s<sides;s++){
        const phi=s*2*Math.PI/sides+angle;
        const w=kind===2?(k===1?1:0):1;
        pos.push(w*Math.sin(phi),k/steps,w*Math.cos(phi));
        stems.push(x,z,rise,r);
        seeds.push(phase,speed,kind);
        if(!k)continue;
        const a=base+s,b=base+(s+1)%sides;
        index.push(a-sides,b-sides,a,a,b-sides,b);
      }
    }
  }
  for(let i=0;i<7;i++){
    const base=pos.length/3;
    const rate=.43+.1*rnd(), h=1.43+.41*rnd(), seed=i/7;
    const x=.084*Math.sin(i), z=.072*Math.cos(i);
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      pos.push(u,0,v);
      stems.push(x,z,h,0);
      seeds.push(seed,rate,3);
    }
    index.push(base,base+1,base+2,base,base+2,base+3);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('aStem',new THREE.Float32BufferAttribute(stems,4));
  g.setAttribute('aSeed',new THREE.Float32BufferAttribute(seeds,3));
  g.setIndex(index);
  g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,1.14,0),3.35);
  return g;
}

export function campfires(scene:THREE.Scene) {
  const bases: THREE.Vector3[]=[];
  const wicks: THREE.Vector4[]=[];
  scene.traverse(o=>{
    if(o.userData.oilWicks)wicks.push(...o.userData.oilWicks);
    for(const p of o.userData.hearths ?? []) {
      if(!bases.some(q=>q.distanceToSquared(p)<.4))bases.push(p);
    }
  });
  const light=new HearthLight(bases,raycastWorld);
  const lamps=new OilSpill(wicks,raycastWorld);
  const geo=flameGeometry();
  const mat=new THREE.ShaderMaterial({
    vertexShader:flameVS,fragmentShader:flameFS,uniforms:{...U},
    transparent:true,depthWrite:false,premultipliedAlpha:true,toneMapped:false,
  });
  const flames=bases.map(p=>{
    const fire=new THREE.Mesh(geo,mat);
    fire.name='Fire • coals and embers';
    fire.position.copy(p);
    fire.renderOrder=3;
    scene.add(fire);
    return fire;
  });
  return (eye:THREE.Vector3,t:number)=>{
    light.update(eye,t);
    lamps.update(eye,t,Math.max(mood.stars,.38*mood.storm)*(1-U.uUnderground.value));
    for(const mesh of flames)mesh.visible=mesh.position.distanceToSquared(eye)<96*96;
  };
}
