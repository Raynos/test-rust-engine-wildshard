// Restoration changes are driven by the same quest and ride history as prices.
import * as THREE from 'three';
import type { Audio3D } from '../../cuts/types.ts';
import type { RideState } from '../../cuts/types.ts';
import type { Game } from '../../cuts/types.ts';
import { brakeFitted, bridgeOpen, fledged, forgeLit, millOpen, OwlPassage } from '../../cuts/finished.ts';
import type { EnemySim } from '../../cuts/types.ts';
import { Kit, kitHold, DECKS } from './kit.ts';
import { waterLevel } from './layout.ts';
import { LIFT_PATH, canopyRoutes } from './canopy.ts';
import { buildFlyer } from './rigs.ts';
import type { World } from './world.ts';
import { AlderTrade } from './millwork.ts';

const forge = new THREE.Vector3(-30, -82, 62);

/** One span, tall enough for the Alder Canoe. The old piles are always visible. */
class AlderBridge {
  private deck!: THREE.Group;
  private readonly handles: number[] = [];

  private world: World;
  constructor(world: World, parent: THREE.Group) { this.world = world;
    const yaw = -Math.atan2(22, 46);
    const k = new Kit(150 - 33 * 22/46, 6.22, 49, yaw);
    const piers = new Kit(k.x, k.y, k.z, yaw);
    kitHold(() => {
      for (const s of [-1, 1]) {
        const z = s * 1.31;
        for (const x of [-10, -6, 6, 10]) {
          piers.log('old', x,-4.7,z, x,.04,z,.2,{seg:7});
          piers.log('mosswood', x,-4.7,z, x,-2.42,z,.21,{seg:7});
          piers.log('pale', x,.04,z, x,.06,z,.18,{seg:7});
          if (s > 0) piers.box('old', x,-.49,0,.34,.32,3);
          piers.beam('old', x,-1.8,z, x - Math.sign(x)*1.3,-.31,z,.18,.18);
        }
        k.box('old',0,-.23,s,23,.22,.3);
        for (let x = -10; x <= 10; x += 2.5) {
          k.log('old',x,-.35,z, x,1.07,z,.1,{seg:7});
          k.log('rope',x,.82,z, x,.96,z,.117,{seg:7});
          k.log('pale',x,1.07,z, x,1.10,z,.095,{seg:7});
          if (x < 10) k.rope(x,.9,z, x+2.5,.9,z,.12,.037);
        }
      }
      for (let i = 0; i < 72; i++) {
        const x = -12 + (i+.5)/3;
        k.box(i%13 === 3 ? 'old' : 'planks', x,-.064,0,.322,.128,2.78+.07*Math.sin(3.6*i));
        if (i%9 === 2) for (let j = 0; j < 3; j++) k.box('old', x+j*.039,.002,1.27,.012,.005,.23,{yaw:.12});
      }
      this.deck = k.finish(null, 'alder:crossing');
      parent.add(piers.finish(null, 'alder:remains'), this.deck);
    });
    // Ignore these in the terrain stamp, as for door leaves. Continue restores
    // the quest log before the crossing is rebuilt.
    const ph = world.physics;
    for (const s of [0,-1,1]) {
      const p = k.world(0,s ? .46 : -.12,s*1.31);
      const h = ph.addBox(p.x,p.y,p.z,s ? 10.08 : 12,s ? .46 : .12,s ? .08 : 1.38,
        {x:0, y:Math.sin(yaw/2), z:0, w:Math.cos(yaw/2)}, 'wood');
      if (!s) DECKS.add(h);
      ph.moving.add(h);
      this.handles.push(h);
    }
    this.open(false);
  }

  open(value: boolean): void {
    if (this.deck.visible === value) return;
    this.deck.visible = value;
    for (const h of this.handles) this.world.physics.setEnabled(h, value);
  }
}

/** A pair of banded brake shoes travels on the first run and stays on the upper landing. */
function brakeCargo(): THREE.Group {
  const k = new Kit(0,0,0);
  kitHold(() => {
    k.box('planks',-1.04,.20,-.87,.73,.4,.98);
    for (const z of [-1.24,-.50]) k.box('bronze',-1.04,.21,z,.76,.44,.065);
    for (const x of [-1.2,-.88]) {
      k.box('steel',x,.53,-.87,.24,.18,.79);
      for (const z of [-1.18,-.56]) k.log('bronze',x,.62,z,x,.66,z,.06,{seg:6});
      k.box('bronze',x,.49,-.87,.27,.3,.062);
    }
  });
  return k.finish(null, 'whisper:brake');
}

function runoff() {
  const pos: number[] = [], uv: number[] = [], faces: number[] = [];
  const rows = 18, cols = 8;
  for (const band of [0,1]) {
    for (let i=0; i<=rows; i++) for (let j=0; j<=cols; j++) {
      const f = i/rows, u = j/cols, x = u-.5;
      if (!band) pos.push(x, -.24 - 1.17*f - 3.43*f*f, 2.44+.66*f+.11*Math.sin(14*u));
      else pos.push(x*2.25+.12, -4.66 - .032*f, 2.28+2.25*f);
      uv.push(u, f+2*band);
      if (i && j) {
        const n = pos.length/3-1;
        faces.push(n-cols-2,n-cols-1,n, n-cols-2,n,n-1);
      }
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geom.setIndex(faces);
  const mat = new THREE.ShaderMaterial({
    transparent:true, side:THREE.DoubleSide, depthWrite:false, uniforms:{time:{value:0}},
    vertexShader:`varying vec2 st; void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st; uniform float time;
      void main() {
        vec2 p = st;
        bool foam = p.y>1.5;
        if (foam) { p.y -= 2.; p = vec2(p.x-.5,p.y-.36); }
        float f = foam ? length(p+vec2(.036*sin(31.*p.y+time*4.),.041*sin(24.*p.x-time*3.)))*2. : p.y;
        float t = 5.8*(f-time*1.12);
        float a = .5 + .25*sin(t*3. + sin(p.x*61.)) + .25*sin(t*6.+sin(19.*p.x+t)*2.);
        float bands = .5+.5*sin(55.*p.x+sin(23.*p.x+t*.93));
        float edge = smoothstep(0.,.14,min(p.x,1.-p.x));
        float flow = edge*(.16+.26*a+.22*bands)*smoothstep(.0,.12,f)*(1.-.54*f);
        float pool = (.23+.59*a)*(1.-smoothstep(.13,.83,f+.23*bands));
        gl_FragColor = vec4(mix(vec3(.074,.154,.155),vec3(.84,.91,.85),a*a+.19*bands),foam?pool:flow);
      }`,
  });
  mat.forceSinglePass = true;
  const sheet = new THREE.Mesh(geom,mat);
  sheet.renderOrder = 2;
  return sheet;
}

// Thin wedges with one rough pointed end and a broad freshly cut face.
function chipGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([
    -.45,-.37,-.5, .52,-.37,-.42, -.14,-.37,.56,
    -.52,.45,-.5, .42,.28,-.45, -.16,-.08,.56,
  ],3));
  geometry.setIndex([0,1,2, 3,5,4, 0,3,4, 0,4,1, 1,4,5, 1,5,2, 2,5,3, 2,3,0]);
  geometry.computeVertexNormals();
  return geometry;
}

/** Spent water spills off the turning buckets. Chips ride the near bank
 * downstream in the restored current rather than travelling with the wheel. */
class Millrace {
  private readonly sheet = runoff();
  private readonly drops = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({color:0xb4d5dc,transparent:true,opacity:.31,depthWrite:false}), 106);
  private readonly chips = new THREE.InstancedMesh(
    chipGeometry(), new THREE.MeshStandardMaterial({color:0xa58358,flatShading:true}), 34);
  private readonly cursor = new THREE.Object3D();

  constructor(holder: THREE.Object3D, parent: THREE.Group) {
    this.drops.name = 'alder:spray';
    this.chips.name = 'alder:chips';
    // Cull by distance before writing any matrices. Both bounds are local to the race.
    this.drops.frustumCulled = this.chips.frustumCulled = false;
    this.chips.castShadow = false;
    holder.add(this.drops,this.sheet);
    parent.add(this.chips);
  }

  update(t: number, running: boolean, flowing: boolean): void {
    this.drops.visible = this.sheet.visible = running;
    this.sheet.material.uniforms.time.value = t;
    this.chips.visible = running && flowing;
    if (!running) return;
    const c = this.cursor;
    for (let i = 0; i < this.drops.count; i++) {
      const r = Math.sin(i*27.43);
      const f = (t * (1.08+.06*r) + .618*i)%1;
      if (i < 80) {
        const fall = .94*f;
        c.position.set(.48*Math.cos(i*3.72)+.08*r*f, -.34-1.12*fall-4.9*fall*fall, 2.42+.14*r+fall*(.62+.43*r));
        c.rotation.x = -.09-.17*(1-f);
        c.scale.set(.013+.006*r,.042+.071*f+.025*r,.016);
      } else {
        // Short arc from the end of the headrace to the paddle backs.
        c.position.set(.44*r,2.56-.31*f*f,-1.74+.63*f);
        c.rotation.x = -Math.PI/2 + .78*f;
        c.scale.set(.051,.14,.037);
      }
      c.updateMatrix();
      this.drops.setMatrixAt(i,c.matrix);
    }
    this.drops.instanceMatrix.needsUpdate = true;
    if (!flowing) return;
    for (let i = 0; i < this.chips.count; i++) {
      const age = (.031*t + .618*i)%1;
      const z = 32 + 29*age, x = 150 - (z-16)*22/46 - 3 + 1.12*Math.sin(9.8*i) + .28*Math.sin(z*.67);
      const y = waterLevel(x,z);
      c.position.set(x, y+.016+.012*Math.sin(2*t+i), z);
      c.rotation.set(.08*Math.cos(i+t*2),i*2.2 + .4*Math.sin(t*.6+i),.07*Math.sin(i+t*2));
      c.scale.set(.082,.036,.18+.084*Math.sin(i)).multiplyScalar(Math.min(1, age*25, (1-age)*25));
      c.updateMatrix();
      this.chips.setMatrixAt(i,c.matrix);
    }
    this.chips.instanceMatrix.needsUpdate = true;
  }
}

/** The two younger birds follow the hunter with their heads. Their sibling
 * flies a banked circuit above the Dawnward pavilion. */
function bridgeOwls(parent: THREE.Group, game: Game, audio: Audio3D) {
  const crossings = ['bridge_plaza-be','bridge_be-g2a'].map(id => canopyRoutes().find(r => r.id === id)!.pts);
  const call = new OwlPassage();
  const seen = new Set<number>();
  // Dawnward lies between the two approach spans.
  const mid = new THREE.Vector3(62,131,10);
  const a = crossings[0][1], b = crossings[1].at(-2)!, yaw = Math.atan2(b[0]-a[0],b[2]-a[2]);
  const dx = Math.sin(yaw), dz = Math.cos(yaw);
  const birds = [0,1,2].map(i => {
    const r = buildFlyer([.22+.04*i,.145+.045*i,.093+.05*i], 'fur', true);
    r.u.uVein.value = 0;
    r.u.uGlowAmt.value = .34;
    const m = r.mesh;
    m.name = 'aerie:fledgling'+i;
    m.visible = false;
    m.scale.setScalar(.56);
    m.castShadow = false;
    parent.add(m);
    if (i !== 2) {
      const s = i ? -1 : 1;
      const pts = crossings[i], a = pts[1], b = pts.at(-2)!;
      const facing = Math.atan2(b[0]-a[0],b[2]-a[2]);
      const p = pts[Math.round((pts.length-1)*(i ? .63 : .48))];
      m.position.set(p[0]+1.17*s*Math.cos(facing),p[1]+1.225,p[2]-1.17*s*Math.sin(facing));
      m.rotation.set(-.78,facing-s*1.73,0,'YXZ');
      for (const side of [-1,1]) {
        const bone = m.skeleton.getBoneByName(side < 0 ? 'wl0' : 'wr0')!;
        bone.rotation.y = side*1.09;
        bone.scale.set(.48,1,.34);
      }
    }
    return r;
  });
  // Six pairs of small glass beads per span count down along the
  // hand ropes. The last pair goes dark as the regular patrol resumes.
  const markers = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.095),
    new THREE.MeshBasicMaterial({color:new THREE.Color(.55,1.6,1.85)}),24);
  markers.name = 'aerie:crossing';
  markers.visible = false;
  let n = 0;
  for (let i=0;i<6;i++) for (const pts of crossings) {
    const p = pts[Math.round((pts.length-1)*(i+1)/7)];
    const a = pts[1], b = pts.at(-2)!, rot = Math.atan2(b[0]-a[0],b[2]-a[2]);
    for (const s of [-1,1]) markers.setMatrixAt(n++,new THREE.Matrix4().makeTranslation(
      p[0]+s*1.17*Math.cos(rot), p[1]+1, p[2]-s*1.17*Math.sin(rot)));
  }
  markers.computeBoundingSphere();
  parent.add(markers);
  return (t: number, dt: number, feet: THREE.Vector3Like, saved: boolean, approaching: boolean, sim: EnemySim) => {
    const near = saved && mid.distanceToSquared(feet) < 76**2;
    const here = saved && approaching && Math.abs(feet.x-62)<30 && Math.abs(feet.z-11)<5 && Math.abs(feet.y-131)<3.5;
    if (call.tick(dt, here)) {
      seen.clear();
      const pos = birds[feet.x < 62 ? 0 : 1].mesh.position;
      audio.play('owl_screech',{pos,volume:.18,pitch:1.45});
      game.bus.emit('toast',{text:'The owls draw the patrol away. Cross Dawnward in 18 seconds, before the lights fade.',kind:'good'});
    }
    // A camp populates a few slots at a time. A late arrival should join
    // the retreat only until the original signal ends.
    if (call.open > 0) {
      let arrival = false;
      for (const e of sim.enemies) if (e.camp === 'c_sb_bridge_e' && !seen.has(e.id)) {
        seen.add(e.id);
        arrival = true;
      }
      if (arrival) sim.scatterCamps(['c_sb_bridge_e'],call.open);
    }
    markers.visible = near && call.open>0;
    markers.count = 4*Math.ceil(call.open/3);
    for (const r of birds) r.mesh.visible = near;
    if (!near) return;
    for (let i = 0; i < 2; i++) {
      const r = birds[i];
      const m = r.mesh, off = Math.atan2(feet.x-m.position.x,feet.z-m.position.z)-m.rotation.y;
      const turn = Math.atan2(Math.sin(off),Math.cos(off));
      const look = call.ready ? (i ? 1.08 : -1.08) : m.position.distanceToSquared(feet) < 100 ? THREE.MathUtils.clamp(turn,-1.23,1.23) : Math.sin(.73*t+m.position.z)*.48;
      r.head.rotation.y += (look-r.head.rotation.y) * (1-Math.exp(-7*dt));
      r.head.rotation.x += ((call.ready ? .29 : .72)+.061*Math.sin(3*t+m.position.z)-r.head.rotation.x)*(1-Math.exp(-9*dt));
      r.u.uGlowAmt.value = call.ready ? .72+.32*Math.sin(t*8) : .34;
      r.head.rotation.z = .075*Math.sin(t*1.8+m.position.x);
    }
    const r = birds[2], angle = .53*t, sn = Math.sin(angle), cs = Math.cos(angle);
    r.mesh.position.set(mid.x+dx*13*sn+dz*6*cs,mid.y+5.4+1.3*sn,mid.z+dz*13*sn-dx*6*cs);
    r.mesh.rotation.set(-.07*cs,yaw+Math.atan2(-6*sn,13*cs),.19+.34*sn*sn,'YXZ');
    r.pose({time:t*1.57, gait:0,pace:1,state:'fly',t:0,dur:0,atk:'',hit:0,phase:0,aggro:false,dying:0});
  };
}

export class WorldWorks {
  private readonly root = new THREE.Group();
  private readonly wheel;
  private readonly race: Millrace;
  private readonly bridge: AlderBridge;
  readonly trade: AlderTrade;
  private readonly cargo = brakeCargo();
  private owls?: ReturnType<typeof bridgeOwls>;
  private safe = false;
  private running = false;
  private crossing = false;
  private brake = false;
  private hot = false;
  private heat = 0;
  private setHeat?: (t: number) => void;
  private clock = 0;
  private check = 0;
  private beat = 0;
  private nearMill = false;
  private nearForge = false;

  private world: World;
  private g: Game;
  private audio: Audio3D;
  constructor(world: World, g: Game, audio: Audio3D) { this.world = world; this.g = g; this.audio = audio;
    this.root.name = 'sites:works';
    this.wheel = world.spinners.find(s => s.id === 'mill_wheel')!;
    this.bridge = new AlderBridge(world, this.root);
    this.trade = new AlderTrade(world, this.root);
    this.race = new Millrace(this.wheel.group.parent!, this.root);
    this.race.update(0, false, false);
    this.root.add(this.cargo);
    this.cargo.visible = false;
    world.gfx.scene.add(this.root);
    this.sync(true);
  }

  private sync(initial = false): void {
    const g = this.g;
    const tell = (text: string) => { if (!initial) g.bus.emit('toast', { text, kind: 'good' }); };
    this.running = millOpen(g);
    this.safe = fledged(g);
    if (this.safe && !this.owls) this.owls = bridgeOwls(this.root, g, this.audio);
    if (initial) this.wheel.speed = this.running ? .5 : 0;
    const open = bridgeOpen(g);
    if (!this.crossing && open) tell('Alder footbridge open below the mill. Lodge weapon work costs 25% less.');
    this.crossing = open;
    this.bridge.open(this.crossing);
    this.trade.open(this.crossing);
    const fitted = brakeFitted(g);
    if (!this.brake && fitted) tell('Dorrik’s brake is fitted. The Whisper Lift now takes 20% less time.');
    this.brake = fitted;
    this.hot = forgeLit(g);
    if (!this.setHeat && this.world.ready('mines')) {
      this.setHeat = this.world.gfx.scene.getObjectByName('forgeGlow')?.userData.heat;
      this.heat = this.hot ? 1 : 0;
      this.setHeat?.(this.heat);
    }
    if (!this.hot && this.heat > 0) {
      this.heat = 0;
      this.setHeat?.(0);
    }
  }

  update(dt: number, feet: {x: number; y: number; z: number}, ride: RideState | null, sim: EnemySim): void {
    this.clock += dt;
    if ((this.check -= dt) <= 0) { this.sync(); this.check = .15; }
    this.trade.inspect(this.g.playTime,dt,feet,this.audio);
    this.owls?.(this.clock, dt, feet, this.safe, !ride && !this.g.player.dead, sim);
    const aboard = ride && ride.id.startsWith('whisper_lift');
    const stop = LIFT_PATH[this.brake ? LIFT_PATH.length - 1 : 0];
    this.cargo.visible = !!stop && this.g.quests.isDone('mq6_forge');
    if (this.cargo.visible) {
      if (this.brake) this.cargo.position.set(stop[0]+2.1, stop[1], stop[2]-2.9);
      else if (aboard) this.cargo.position.copy(ride.pos);
      else this.cargo.position.set(...stop);
      this.cargo.visible = this.cargo.position.distanceToSquared(feet) < 95**2;
    }
    const axle = this.wheel.group.parent!.position;
    const d2 = axle.distanceToSquared(feet);
    const mill = this.running && d2 < 38**2;
    this.race.update(this.clock, this.running && d2 < 68**2, this.crossing);
    if (mill !== this.nearMill) {
      this.nearMill = mill;
      if (mill) this.audio.loop('mill_wheel','alder-wheel',{pos:axle,volume:.65});
      else this.audio.stopLoop('alder-wheel');
    }
    this.wheel.speed += ((this.running ? .5 : 0) - this.wheel.speed) * Math.min(1, 2 * dt);
    if (this.hot && this.heat < 1) this.setHeat?.(this.heat = Math.min(1, this.heat + dt / 3.3));
    const inHall = forge.distanceToSquared(feet) < 34**2;
    if ((inHall && this.hot) !== this.nearForge) {
      this.nearForge = inHall && this.hot;
      if (this.nearForge) this.audio.loop('forge','great-forge',{pos:forge,volume:.6});
      else this.audio.stopLoop('great-forge');
      this.beat = .12;
    }
    if (inHall && (this.beat -= dt) <= 0) {
      this.audio.play(this.hot ? 'anvil' : 'lever_pull',{pos:forge,volume:this.hot ? .35 : .19});
      this.beat = this.hot ? (this.clock % 7 < 4 ? 1.1 : 3.7) : 3 + 2 * Math.sin(this.clock);
    }
  }
}
