import { Vector3 } from 'three';
import type { Game } from '../../../cuts/types.ts';
import { clamp } from '../../core/util.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import type { HitInfo, Hittable } from '../../../cuts/types.ts';
import { skillKeys } from '../../../cuts/game.ts';
import { dynMesh } from './kitA.ts';
import { BRASS, CHALK, IRON, OAK, OXIDE, VERDIGRIS } from './millwork.ts';

// The north half of the ring faces the shooting lanes. Two freight
// sleds run down converging rails, stopping short of the centre mark.
const SIDES=[-1,1], IN=.86, OUT=-1.08;
const X=1.23, Z=-2.85;
const yaw=(side:number)=>-side*.115;
const tint=0x8aefe0;

/** Keep the guide rails and chalk in the yard's existing static chunk. */
export function freightRails(g:Geo) {
  for(const side of SIDES) g.at(side*X,0,Z,yaw(side),()=>{
    for(let i=0;i<6;i++) g.box(1.07,.075,.16,{at:[0,.078,-1.28+i*.49],color:OAK,layer:T.TIMBER,col:'none'});
    for(const sign of SIDES) {
      const x=sign*.38;
      g.box(.085,.09,2.85,{at:[x,.15,-.05],color:IRON,layer:T.METAL,col:'none'});
      g.box(.045,.018,2.85,{at:[x,.202,-.05],color:BRASS,layer:T.BRASS,col:'none'});
      for(const z of [OUT-.36,IN+.36]) {
        g.box(.21,.24,.18,{at:[x,.22,z],color:OXIDE,layer:T.METAL,col:'none'});
        // L-shaped chalk marks. Each bay is the size of one axle.
        g.box(.33,.015,.065,{at:[sign*.65,.064,z],color:CHALK,col:'none'});
        g.box(.065,.015,.51,{at:[sign*.8,.064,z-Math.sign(z)*.22],color:CHALK,col:'none'});
      }
      for(const z of [-.9,.86]) g.box(.33,.02,.09,{at:[sign*.14,.129,z],rot:[0,sign*Math.sign(z)*.54,0],
        color:z<0 ? 0xffbc62 : tint,emit:.34,col:'none'});
    }
  });
}

/** One mesh per sled. An iron lifting eye and a strap hold a painted
 * freight case on a bogie. Marks on the side line up with the chalk. */
function freightSled(g:Geo) {
  g.box(1.16,.18,.78,{at:[0,.52,0],color:IRON,layer:T.METAL,bevel:.05});
  for(const sign of SIDES) {
    for(const z of [-.23,.23]) {
      g.cyl(.158,.158,.16,9,{at:[sign*.38,.36,z],rot:[0,0,Math.PI/2],color:IRON,layer:T.METAL});
      g.cyl(.079,.079,.032,7,{at:[sign*.47,.36,z],rot:[0,0,Math.PI/2],color:BRASS,layer:T.BRASS});
    }
    g.box(.13,.15,.3,{at:[sign*.59,.54,.25],color:CHALK});
    g.box(.08,.78,.68,{at:[sign*.4,.97,0],color:IRON,layer:T.METAL});
    g.box(.13,.16,.12,{at:[sign*.4,.73,.33],color:BRASS,layer:T.BRASS});
  }
  g.box(1.02,.74,.6,{at:[0,.965,0],color:0xba7f48,layer:T.CRATE2,uv:'fit',bevel:.04});
  g.box(1.16,.105,.68,{at:[0,1.36,0],color:VERDIGRIS,layer:T.PANEL,bevel:.026});
  g.torus(.165,.055,5,14,{at:[0,1.54,0],color:BRASS,layer:T.BRASS});
  for(const [r,z,color] of [[.31,.32,IRON],[.26,.35,CHALK],[.192,.38,OXIDE],[.124,.41,IRON],[.073,.44,tint]]) {
    g.cyl(r,r,.036,12,{at:[0,1.01,z],rot:[Math.PI/2,0,0],color,emit:color===tint ? 1.3 : 0});
  }
}

class Sled implements Hittable {
  readonly name='Freight Sled'; readonly cls='practice'; readonly drill=true;
  readonly alive=true; readonly hpFrac=1; readonly radius=.55; readonly height=1.6;
  targetable=false;
  readonly mesh=dynMesh(freightSled);
  readonly pos=this.mesh.position;
  private axis:Vector3;
  private slide=0; private speed=0; private want=0; private hold=0;
  clearAt=-1;
  private game: Game;
  private rest: Vector3;
  private meter: (n:number,crit:boolean)=>void;
  constructor(game:Game, rest:Vector3, angle:number, meter:(n:number,crit:boolean)=>void) { this.game = game; this.rest = rest; this.meter = meter;
    this.axis=new Vector3(Math.sin(angle),0,Math.cos(angle));
    this.pos.copy(rest);this.mesh.rotation.y=angle;
    game.scene.add(this.mesh);
  }
  get level(){return this.game.state.d.level;}
  // The ordinary dummies keep priority outside the hook drill.
  get practice(){return this.game.state.weapon.id!=='rebar_pike';}
  center(out:Vector3){return out.copy(this.pos).setY(this.pos.y+1.01);}
  takeHit(h:HitInfo) {
    if(!this.targetable) return 0;
    const axial=h.dirX*this.axis.x+h.dirZ*this.axis.z;
    const pull=h.knock<0, shove=h.knock>=10;
    if((pull || shove) && Math.abs(axial)>.35) {
      this.want=(axial*h.knock>0) ? IN : OUT;
      this.hold=pull ? 3 : 1.45;
      if(h.hookClear && this.want===OUT && this.slide>IN*.65) this.clearAt=this.game.time;
    }
    this.speed=clamp(this.speed+axial*h.knock,-14,10);
    const n=Math.max(1,Math.round(h.dmg));
    this.meter(n,h.crit);
    return n;
  }
  update(dt:number) {
    if((this.hold-=dt)<=0) this.want=0;
    if(!this.slide && !this.speed && !this.want) return;
    // Short substeps also keep the spring stable through a long frame.
    const steps=Math.ceil(dt*90), step=dt/Math.max(1,steps);
    for(let i=0;i<steps;i++) {
      this.speed+=((this.want-this.slide)*95-this.speed*13)*step;
      this.slide+=this.speed*step;
      if(this.slide<OUT || this.slide>IN) {
        this.slide=clamp(this.slide,OUT,IN);
        if(Math.abs(this.speed)>1.6) this.game.sfx('lever',{pos:this.pos,vol:.32,pitch:this.want===OUT ? .86 : 1.35});
        this.speed*= -.16;
      }
    }
    if(Math.abs(this.slide-this.want)+Math.abs(this.speed)<.002) {this.slide=this.want;this.speed=0;}
    this.pos.copy(this.rest).addScaledVector(this.axis,this.slide);
  }
}

/** An optional exercise with no quest, XP, kill or loadout changes. */
export function freightDrill(game:Game, ring:{x:number;z:number}, y:number, meter:(n:number,crit:boolean)=>void) {
  const pair=SIDES.map(s=>new Sled(game,new Vector3(ring.x+s*X,y,ring.z+Z),yaw(s),meter));
  game.combat.extras.push(...pair);
  let shown='', complete=false;
  return (dt:number)=>{
    const p=game.player.pos, c=game.combat, hud=game.hud;
    const inside=Math.hypot(p.x-ring.x,p.z-ring.z)<8.6 && Math.abs(p.y-y)<4;
    for(const sled of pair) {sled.targetable=inside; sled.update(dt);}
    if(!inside && !shown) return;
    const slot=c.skillSlots.findIndex(s=>s?.id==='sweep');
    const ready=inside && !complete && !game.player.mode && game.state.weapon.id==='rebar_pike' &&
      !c.holstered && slot>=0 && p.z>ring.z-1.8 && p.z<ring.z+1.8 && Math.abs(p.x-ring.x)<1.6 &&
      Math.cos(game.cameraRig.yaw)>.63;
    const clear=!complete && pair[0].clearAt>=0 && pair[0].clearAt===pair[1].clearAt;
    if(clear) {
      complete=true;
      game.sfx('ring_pass',{pitch:1.15});
      for(const sled of pair) game.fx.ring(sled.pos,1.35,tint,.38,1.7);
    }
    const step=ready && !clear && c.skillCd('sweep')<=0 ? (c.hookOpen ? 'Great Sweep' : 'Rebar Hook') : '';
    if(shown && step!==shown) {
      if(hud.notices.state.on===shown) hud.notices.dismissTip();
      shown='';
    }
    if(clear) hud.toast('Both sleds clear','good');
    if(!step) return;
    const at=c.hookOpen ? 'skill'+(slot+1) : 'attack';
    if(!hud.canTeach(at)) return;
    const text=c.hookOpen ? (hud.touchUi ? 'Tap Great Sweep to drive both sleds back.' : 'Press '+skillKeys(false)[slot]+' to drive both sleds back.')
      : (hud.touchUi ? 'Tap Attack once. Hold, then release to pull both sleds.' : 'Click once. Hold left mouse, then release to pull both sleds.');
    if(!shown && hud.tip({title:step,text,at,secs:7})) shown=step;
    else if(shown && hud.notices.state.on===shown) hud.notices.refreshTip(text);
  };
}
