/** Lanternwood's five lamps swing from their own pivots. The silhouettes
 * turn with the wind. After the hand-in, a line of little lanterns drops
 * all the way below the trees and crosses to Sunnock. */
import { Group, Vector3 } from 'three';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { haloMesh, softLights } from '../skyways.ts';
import { PI, SIDES, TAU, V, beam, brass, redwood, hemp } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import { night, bronze, gilt, verde, salt, slate } from '../heights/palette.ts';
import type { Zone } from '../zone.ts';

const {sin,cos}=Math;
const colours=[0xffb338,0xff8a44,0xff7983,0xe79bfc,0xffbb7b];
const shade=[0xa3461c,0x9b2235,0xbd406a,0x6b4278,0xb75932];
const glass:Paint={color:[0x713b48,0xf2b674],finish:16,sss:.59};
const wing:Paint={color:[0x366d67,0x8cce89],finish:16,sss:.54};
const coal:Paint={color:0xffb142,kind:4,emissive:1.74};

function bracket(b:MeshBuilder){
  b.cyl(.104,.146,4.224,8,redwood,0,-.352,0);
  b.cyl(.213,.342,.513,8,slate,0,-.17,0);
  b.cyl(.244,.284,.123,8,salt,0,.342,0);
  b.cyl(.119,.181,.162,8,brass,0,.465,0);
  b.cyl(.177,.144,.183,8,bronze,0,3.504,0);
  b.beam(V(-.356,3.619,0),V(1.419,3.821,0),.139,beam);
  b.beam(V(-.079,2.999,0),V(.588,3.673,0),.083,gilt);
  b.beam(V(.183,3.6,0),V(1.377,3.748,0),.029,gilt);
  b.cyl(.167,.19,.098,8,gilt,0,3.821,0);
  b.cyl(.011,.139,.332,8,verde,0,3.918,0);
  for(let i=0;i<6;i++){
    b.ring(.105,.017,5,11,hemp,0,3.216+.033*i,0);
    b.ring(.133,.017,5,11,hemp,0,1.143+.033*i,0);
  }
  b.torus(.088,.016,6,13,gilt,.977,3.672,0);
  b.box(.079,.206,.081,brass,1.341,3.813,0);
  b.blob(.122,.15,.112,1,bronze,-.298,3.631,0);
}

function ribs(b:MeshBuilder,id:number){
  const dye:Paint={color:shade[id],finish:16};
  b.torus(.069,.014,6,12,bronze,0,.821,0);
  b.cyl(.031,.056,.109,9,gilt,0,.679,0);
  b.lathe([[.041,.749],[.093,.702],[.12,.647],[.086,.629],[.097,.563],[.283,.458],[.362,.439],[.389,.399],[.12,.396]],15,verde);
  b.ring(.34,.022,6,18,gilt,0,.443,0);
  b.ring(.249,.046,6,16,night,0,-.426,0);
  b.ring(.251,.023,6,16,gilt,0,-.459,0);
  b.cyl(.222,.079,.094,10,bronze,0,-.553,0);
  b.torus(.075,.014,6,11,brass,0,-.604,0);
  for(let j=0;j<10;j++){
    b.push().rotateY(TAU*(j+.5)/10);
    b.pole(V(0,.4,.235),V(0,.135,.395),.012,6,brass);
    b.pole(V(0,.135,.395),V(0,-.164,.384),.012,6,bronze);
    b.pole(V(0,-.164,.384),V(0,-.418,.236),.012,6,brass);
    b.blob(.028,.047,.027,0,brass,0,.134,.395);
    if(id===0){
      b.quad(V(-.102,-.383,.293),V(0,-.429,.225),V(.102,-.383,.293),V(0,-.193,.574),dye,true);
      b.tri(V(-.063,-.339,.368),V(0,-.225,.515),V(.063,-.339,.368),gilt,true);
      b.pole(V(0,-.401,.274),V(.041,-.244,.496),.012,5,brass);
    }
    b.pop();
  }
  for(let j=0;j<3;j++){
    b.push().translate((j-1)*.036,-.738,0).rotateZ((j-1)*.19);
    b.cyl(.026,.044,.226+.061*(j%2),6,dye,0,-.147,0);
    b.cyl(.044,.046,.023,6,gilt,0,-.117,0);
    b.pop();
  }
  if(id===1||id===3){
    for(const s of SIDES){
      b.push().translate(.149*s,.434,0).rotateZ(-s*.338);
      b.blob(.093,id===1?.197:.37,.074,1,dye,0,.148,0);
      b.blob(.053,id===1?.143:.262,.035,1,gilt,0,.147,.052);
      b.pop();
    }
  }
  for(const s of SIDES){
    if(id===0)continue;
    b.blob(.069,.093,.04,1,night,.138*s,.123,.379);
    b.blob(.025,.024,.013,1,gilt,.149*s,.154,.413);
    if(id!==3){
      b.push().translate(.325*s,0,.01);
      for(let j=0;j<(id===2?2:4);j++){
        b.push().rotateZ(-s*(.473+j*.394));
        const len=id===2?.556:.354-j*.036;
        b.blob(.104,len*.577,.047,1,id===2?dye:wing,0,len*.432,0);
        b.blob(.053,len*.421,.025,1,gilt,0,len*.397,.033);
        b.pop();
      }
      b.pop();
    }else{
      b.pole(V(.096*s,-.073,.383),V(.545*s,-.048,.418),.008,5,night);
      b.pole(V(.096*s,-.123,.383),V(.539*s,-.18,.418),.008,5,night);
    }
  }
  if(id===1||id===4){
    b.pole(V(0,-.006,.377),V(0,-.057,.607),.092,6,brass,.002);
  }
  if(id===2)for(const s of SIDES){
    b.pole(V(0,.23,.38),V(.246*s,.612,.426),.014,6,brass);
    b.blob(.047,.053,.047,1,dye,.246*s,.612,.426);
  }
}

function shell(b:MeshBuilder,id:number,on:boolean){
  const body:Paint=on?{color:[colours[id],0xffe6a4],kind:4,emissive:1.269,sss:.519}:glass;
  b.lathe([[.029,-.436],[.221,-.422],[.301,-.313],[.376,-.162],[.388,.134],[.344,.261],[.231,.404],[.048,.439]],20,body);
}

function oldLamp(z:Zone,x:number,y:number,i:number){
  const place='lanternwood',key='lantern_'+(i+1),p=z.pt(place,x,y);
  const yaw=z.face(x,y,1.5,1.5)-1.149;
  const k=z.put(place,x,y,yaw,2.06);
  bracket(k.b);
  k.solid(0,1.7,0,.14,1.7,.14);
  const hinge=k.world(.977,3.641,0);
  const lamp=new Group();
  lamp.name=i===0?'Marigold':i===1?'Pip':'Fenn • '+(i+1);
  lamp.position.copy(hinge);
  lamp.rotation.order='YXZ';
  z.h.scene.add(lamp);
  const parts=[z.piece(({b})=>ribs(b,i)),z.piece(({b})=>shell(b,i,false),false),z.piece(({b})=>shell(b,i,true),false)];
  for(const piece of parts){
    piece.position.y=-.849;
    lamp.add(piece);
  }
  const light=hinge.clone().add(V(0,-.849,0));
  const halo=haloMesh(z.h.scene,[{pos:light,size:1.912,color:[0xad682a,0xb85223,0xb1484b,0x9a497e,0xc67739][i]}]);
  const glow=softLights(z.h.scene,[{pos:p.clone().add(V(0,.223,0)),r:3.44,color:colours[i],power:.48}],[]);
  let lit=false;
  const set=(on:boolean)=>{
    lit=on;
    parts[1].visible=!lit;
    parts[2].visible=lit;
    if(halo)halo.visible=lit;
    if(glow)glow.visible=lit;
  };
  set(false);
  z.questObject(key,V(p.x,p.y+1,p.z),'Old Lamp','Light',{
    onUse:()=>{
      z.ctx?.rpg.flagEvent('lit:'+key);
      set(true);
      z.ctx?.fx.burst(light,16,[3,2.2,1.0],3,.07,.6,-1);
    }
  });
  let alpha=0;
  z.ticks.push((dt,{rpg})=>{
    const on=rpg.flag('lit:'+key)>0||rpg.quests.isComplete('sq_lanterns')||!!rpg.flag('fenn_lantern_shortcut');
    if(on!==lit)set(on);
    alpha+=((lit?1:0)-alpha)*Math.min(1,4.11*dt);
    const t=z.time*2.681+i*1.773;
    lamp.rotation.set(.101*sin(t),yaw+.971+.296*cos(t*.661),.131*sin(t+.337)+.055*alpha);
  });
}

// From the old second lamp, follow two drooping strings of seed lights
// down to the first bank. Each one hangs beside the flight envelope.
function lowRoad(z:Zone){
  let lights:Group|undefined;
  const centre=V(0,0,0);
  const side=new Vector3();
  const mark=z.pt('lanternwood',-15,-11);
  z.ticks.push((_dt,{rpg,player})=>{
    const near=mark.distanceToSquared(player.pos)<128*128;
    const road=z.h.flows.river('fenn_lantern_run');
    const active=near&&!!rpg.flag('fenn_lantern_shortcut')&&!!road?.active;
    if(lights)lights.visible=active;
    if(!active||lights||!road)return;
    lights=z.piece(({b})=>{
      for(const s of SIDES){
        let prev:Vector3|undefined;
        for(let i=0;i<=32;i++){
          const t=i/32;
          road.curve.getPointAt(t,centre);
          const tangent=road.curve.getTangentAt(t,side);
          const angle=Math.atan2(tangent.x,tangent.z);
          const dx=cos(angle)*s,dz=-sin(angle)*s;
          const u=2.442+sin(PI*t)*.582;
          const post=V(centre.x+dx*u,centre.y+2.036-.717*Math.abs(sin(i*PI/4)),centre.z+dz*u);
          if(prev)b.pole(prev,post,.028,5,hemp);
          if(!(i%4)){
            const ground=z.isl(i<16?'lanternwood':'sunnock').topY(post.x,post.z);
            const anchored=ground!==null&&ground!==undefined&&ground<post.y-.106;
            if(anchored&&post.y-ground<9.75){
              b.pole(V(post.x,ground-.335,post.z),post,.106,7,redwood,.069);
            }else{
              b.push().translate(post.x,post.y,post.z).rotateY(angle);
              b.box(.531,.531,.472,bronze,0,-.42,0);
              b.cyl(.256,.183,.156,8,coal,0,-.719,0);
              b.cyl(.348,.276,.114,8,verde,0,-.813,0);
              b.pop();
            }
            b.blob(.124,.176,.119,1,brass,post.x,post.y,post.z);
            b.pole(post,V(post.x,post.y+.314,post.z),.026,5,brass);
            b.blob(.159,.306,.162,1,coal,post.x,post.y+.353,post.z);
          }else{
            b.pole(post,V(post.x,post.y-.216,post.z),.012,5,hemp);
            b.blob(.151,.219,.161,1,coal,post.x,post.y-.289,post.z);
            b.cyl(.082,.064,.089,8,bronze,post.x,post.y-.526,post.z);
          }
          if(i===0&&s===1){
            b.push().translate(post.x,post.y-.282,post.z).rotateY(PI+angle);
            b.box(2.543,.546,.135,redwood);
            b.box(2.468,.439,.142,verde);
            b.push().translate(0,0,.078);
            caption(b,'SUNNOCK',.236,2.151);
            b.pop().pop();
          }
          prev=post;
        }
      }
    },false);
    lights.name='Pip’s low road';
  });
}

export function lamplighter(z:Zone){
  const posts=[[10,-14],[-18.31,-11.14],[18,10],[-6,22],[-24,12]];
  posts.forEach(([x,y],i)=>oldLamp(z,x,y,i));
  lowRoad(z);
}
