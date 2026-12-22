import * as THREE from 'three';
import { mulberry32 } from '../../core/math.ts';
import { FENN_CUP, FENN_STALL } from '../townTrades.ts';
import type { WaterJar } from './marketJars.ts';
import { JARS } from './lastwaterCeramics.ts';

const SIZE = 448;
const ground = [-17, 26, 14] as const;
const table = [FENN_STALL.x - 1.7, FENN_STALL.z - 1.9, 3.4] as const;
const chart = (index: number) => index < 2 ? ground : table;

// A single stationary map for the two receiving planes. RG hold the
// contact and spilt water on the square. BA belong to the smaller bench.
// No camera inputs. Sun shadows and soles remain live.
export class MarketShade {
  readonly texture: THREE.DataTexture;
  readonly ripple = { value: new THREE.Vector3(FENN_CUP.x, FENN_CUP.z, 0) };
  get surface() { return marketSurface; }
  private readonly data = new Uint8Array(SIZE * SIZE * 4);

  readonly y: number;
  constructor(y: number, jars: readonly WaterJar[]) { this.y = y;
    this.texture = new THREE.DataTexture(this.data, SIZE, SIZE, THREE.RGBAFormat);
    this.texture.name = 'Lastwater · spilled water and contact';
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
    const stain = mulberry32(8910293);
    for (const j of jars) {
      const { x, z, scale, tilt, yaw, kind } = j;
      const profile = JARS[kind];
      const belly = Math.max(...profile.map(p => p[0])) * scale;
      if (tilt) {
        const dx = Math.sin(yaw) * scale, dz = Math.cos(yaw) * scale;
        const h = kind === 3 ? .42 : .32;
        this.dab(0, x + dx * (h + .065), z + dz * (h + .065), belly * 1.39, .76 * scale, yaw, .72);
        this.dab(0, x + dx * h, z + dz * h, belly * .71, .42 * scale, yaw, .93, .31);
        // A dark crescent where the last few drops ran out.
        this.spill(x + dx * .94, z + dz * .94, stain(), 1);
      } else {
        const foot = profile[1][0] * scale;
        this.dab(0, x, z, belly * 1.56, belly * 1.56, 0, .69, .075);
        this.dab(0, x, z, foot * 1.8, foot * 1.8, 0, .94, .53);
        if (kind === 2) this.spill(x + .19, z - .06, stain(), 1);
      }
    }
    const pole = (x: number, z: number) => {
      this.dab(0, x, z, .43, .43, 0, .54);
      this.dab(0, x, z, .18, .18, 0, .91, .42);
    };
    const { x, z } = FENN_STALL;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      pole(x + sx * 1.535, z + sz * 1.19);
      pole(-11.2 + sx * 1.1, 35.6 + sz * 1.5);
    }
    pole(-11.5, 33.2);
    this.dab(0, -16.5, 32.4, .96, .96, .3, .92, .22);
    this.dab(0, x, z - .75, 2.47, 1.32, 0, .44, .21);
    for (let j = -6; j <= 6; j++) this.dab(0, x + j * .208, z - .75, .36, .64, 0, .85, .49);
    // A much older trail out from the bank, broken up by the grain of the stones.
    for (let j = 0; j < 15; j++) {
      const t = j / 14;
      this.dab(1, -14.08 + t * 2.7 + (stain() - .5) * .58, 28 + 2.47 * t, .46, .81, 1.17, .38 * stain());
    }
  }

  private dab(channel: number, x: number, z: number, w: number, h: number, yaw: number, strength: number, core = 0) {
    const [ox, oz, span] = chart(channel);
    const px = SIZE / span, cx = (x - ox) * px - .5, cz = (z - oz) * px - .5;
    const r = Math.ceil(px * Math.max(w, h));
    const c = Math.cos(yaw) / px, s = Math.sin(yaw) / px;
    for (let j = Math.max(0, Math.ceil(cz - r)); j <= Math.min(SIZE - 1, cz + r); j++) {
      for (let i = Math.max(0, Math.ceil(cx - r)); i <= Math.min(SIZE - 1, cx + r); i++) {
        const dx = i - cx, dz = j - cz;
        const d = ((dx * c - dz * s) / w) ** 2 + ((dx * s + dz * c) / h) ** 2;
        if (d >= 1) continue;
        const k = Math.max(0, (Math.sqrt(d) - core) / (1 - core));
        const id = 4 * (j * SIZE + i) + channel;
        this.data[id] += Math.round((255 - this.data[id]) * strength * (1 - k * k * (3 - 2 * k)));
      }
    }
  }

  private spill(x: number, z: number, seed: number, channel: number) {
    const r = channel === 1 ? .43 : .13;
    for (let i = 0; i < 7; i++) {
      const a = i * 1.32 + seed * 13, size = r * (1 - .122 * i);
      this.dab(channel, x + .087 * i * r * Math.cos(a), z + .099 * i * r * Math.sin(a),
        size, size * .71, a, .45, .16);
    }
  }

  counter(x: number, z: number, kind: number, scale: number, serving: boolean) {
    const r = JARS[kind][1][0] * scale;
    this.dab(2, x, z, r * 2.83, r * 2.83, 0, .53);
    this.dab(2, x, z, r * 1.68, r * 1.68, 0, .92, .57);
    if (serving || kind === 2) this.spill(x + .1, z + .093, x - z, 3);
  }
}

// The table chart samples a smaller area. Its boundary is clamped to empty
// texels. The lamp light is free to move over both surfaces at night.
const lookup = ([x, z, span]: readonly number[]) =>
  'texture2D(uMarket, (wp.xz-vec2(' + x.toFixed(3) + ',' + z.toFixed(3) + '))/' + span.toFixed(3) + ')';

const marketSurface = /* glsl */ `
  float bench=wp.y-uMarketBase;
  // Grain runs with each board. A narrow band between boards and the
  // end of a buried branch break up the broad strip beneath the cups.
  if (st>.5 && st<1.5 && bench>.846 && bench<.92 && wN.y>.65) {
    vec2 plank=vec2(wp.x-(${FENN_STALL.x.toFixed(1)}),${FENN_STALL.z.toFixed(1)}-wp.z);
    vec2 p=vec2(plank.x,plank.y-.432);
    float board=floor(p.y/.208+.5);
    float across=p.y-board*.208;
    float edge=smoothstep(.068,.097,abs(across));
    if(plank.y<.342) edge=smoothstep(.141,.166,abs(plank.y-.222));
    vec2 v=vec2((p.x-1.096*sin(7.2*board+.48))*.41,across-.022*sin(9.*board));
    float radius=length(v);
    float bow=exp(-radius*15.)*v.y;
    vec4 curl=texture2D(uNoiseTex,plank*vec2(.24,2.1));
    float grain=p.y+.028*curl.b+bow*.83+.007*sin(5.4*p.x+7.4*board);
    vec4 fibre=texture2D(uNoiseTex,vec2(p.x*.53,grain*9.75));
    vec4 cut=texture2D(uNoiseTex,vec2(p.x*1.63,grain*33.)+.22*fibre.gb);
    float rings=sin(grain*541.+fibre.a*2.8);
    float knot=1.-smoothstep(.008,.059,radius+(cut.g-.44)*.019);
    float streak=smoothstep(.53,.76,.6*fibre.b+.43*cut.b);
    float rate=1.-smoothstep(.004,.018,fwidth(grain));
    float scrape=smoothstep(.5,.71,curl.r+.33*(cut.g-.55));
    vec3 wood=diffuseColor.rgb*vec3(.966,.686,.56)*(.78+.42*curl.g);
    wood*=.82+rate*(.42*(fibre.r-.47)+.34*(cut.b-.56)+.048*rings-.34*streak);
    wood*=1.-.54*knot-.31*edge;
    wood=mix(wood,vec3(.51,.31,.152),.31*scrape);
    diffuseColor.rgb=wood;
    float lift=(.002*fibre.r+.00061*rings+.001*cut.g-.002*streak-.0023*knot)*rate-.0037*edge;
    normal=wornNormal(normal,-vViewPosition,lift,.41,.24);
  }
  if (bench<1.32) {
    bool shelf=bench>.835 && st<13.5 && (st<1.5 || yarn);
    bool tile=st>1.5 && st<2.5 && vPUv.x>1025.5;
    bool earthen=st>13.5 && st<14.5;
    vec2 trace=${lookup(ground)}.rg;
    float closeY=bench;
    if (shelf || (earthen && vSurf.w>254.5)) {
      trace=${lookup(table)}.ba;
      closeY=bench-.914;
    }
    float blot=smoothstep(.14,.62,trace.y+.17*(nB.b-.48)+.17*(nA.g-.53));
    vec3 n=normalize((vec4(normal,0.)*viewMatrix).xyz);
    float sun=max(0.,dot(n,uSunDir));
    float shine=max(0.,dot(n,normalize(Vw+uSunDir)));
    float contact=trace.x;
    if (tile || shelf) {
      float direct=objectShadow(wp,wN);
      float wet=blot*(.42+.52*nB.r);
      float glint=(.035+.16*wet)*pow(shine,32.)+.46*wet*pow(shine,92.);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.44,.53,.57),wet);
      totalEmissiveRadiance+=uSunColor*(glint*direct+diffuseColor.rgb*vec3(.106,.059,.027)*(1.-direct*sun));
      if(tile) {
        diffuseColor.rgb*=vec3(1.115,1.,.92);
        totalEmissiveRadiance*=vec3(1.,.89,.73);
      }
    } else {
      contact*=1.-smoothstep(.015,earthen ? .21 : .36,closeY);
      if (earthen) contact*=.84;
    }
    float cover=1.-.934*contact;
    diffuseColor.rgb*=vec3(cover,cover*(1.-contact*.14),cover*(1.-contact*.21));
    totalEmissiveRadiance*=cover;
  }
`;
