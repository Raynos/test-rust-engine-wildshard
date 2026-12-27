// Forest floor: chunked heightfield mesh with a four-layer, slope-aware ground material.
import * as THREE from 'three';
import { patchMaterial, texPair } from '../../cuts/gfx.ts';
import { heightfield, GRID_HALF, CRAG, MANA, PATHS, resample, trees } from './layout.ts';
import { noise2, smoothstep, clamp, fbm2 } from '../core/noise.ts';
import { cullOff, isMainCam } from './lod.ts';

const STEP = 2; // metres per quad
/** lane T: the ground's distance LOD (Terrain.lodMesh): quads per chunk side (even), where the full-density ground
 *  starts sliding onto the half-density surface and where it is there (metres from the lens, level), skirt depth */
export const LOD_CH = 30, LOD_NEAR = 120, LOD_FAR = 160, SKIRT = 0.6;

/** Opening lanterns, world x, z and yaw. The timber, packing and earth share these centres. */
export const TRACK_LAMPS = [[-.6,212,1.57],[5.9,196,-1.57]] as const;
const trackContact = TRACK_LAMPS.map(([x,z]) =>
  `length(wp.xz-vec2(${x.toFixed(2)},${z.toFixed(2)}))`).join(',');

// Store the vector to the cart road at each metre, so bilinear sampling
// across its centre keeps the two wheel marks separate even on a bend.
// The blue channel holds contact shade beneath the forest and root flare.
export function roadBed() {
  const { n, half } = heightfield();
  const data = new Uint8Array(n*n*4);
  const nearest = new Float32Array(n*n).fill(64);
  for(const p of PATHS) {
    if(p.kind!=='track')continue;
    const line = resample(p.pts, 1.2, p.closed);
    for(let i=0; i<line.length-(p.closed?0:1); i++){
      const [x,z] = line[i], [bx,bz] = line[(i+1)%line.length];
      const dx=bx-x,dz=bz-z,ll=dx*dx+dz*dz||1;
      for(let v=Math.max(0, Math.floor(z+half-5));v<=Math.min(n-1,z+half+5);v++){
        for(let u=Math.max(0, Math.floor(x+half-5));u<=Math.min(n-1,x+half+5);u++){
          const px=u-half-x,pz=v-half-z,t=clamp((px*dx+pz*dz)/ll,0,1);
          const sx=px-t*dx,sz=pz-t*dz,d2=sx*sx+sz*sz,k=v*n+u;
          if (d2>=nearest[k] || d2>14) continue;
          nearest[k]=d2;
          data[k*4]=Math.round(128+sx*32);
          data[k*4+1]=Math.round(128+sz*32);
          data[k*4+3]=255;
        }
      }
    }
  }
  for(const {x,z,r} of trees()){
    const w=1+r*2.6;
    for(let v=Math.max(0, Math.floor(z+half-w));v<=Math.min(n-1,z+half+w);v++){
      for(let u=Math.max(0, Math.floor(x+half-w));u<=Math.min(n-1,x+half+w);u++){
        const d=Math.hypot(u-half-x,v-half-z),k=(v*n+u)*4+2;
        const f=smoothstep(w,r*.94,d)*Math.min(.84,.27+r);
        data[k]=Math.max(data[k],Math.round(f*255));
      }
    }
  }
  const map = new THREE.DataTexture(data,n,n);
  map.minFilter=map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export class Terrain {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshStandardMaterial;
  /** the LOD's centre (the lens, xz), and where the slide starts and 1 / its length */
  private readonly lod = { value: new THREE.Vector4(0, 0, 1e9, 0) };

  constructor() {
    const hf = heightfield();
    const need = texPair('ground_needles'), moss = texPair('ground_moss'), trail = texPair('ground_dirt'), rock = texPair('rock_mossy');
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
    this.material = patchMaterial(mat, {
      canopy: true, key: 'terrain',
      uniforms: {
        tNeedA: { value: need.map }, tNeedN: { value: need.nra }, tMossA: { value: moss.map }, tMossN: { value: moss.nra },
        tTrailA: { value: trail.map }, tTrailN: { value: trail.nra }, tRockA: { value: rock.map }, tRockN: { value: rock.nra },
        uTerrLod: this.lod, tRoad: {value:roadBed()},
      },
      // lane T: far ground is drawn at half density; between LOD_NEAR and LOD_FAR from the lens the full-density ground
      // slides its in-between vertices onto the half-density surface (aMorph*), so the swap is never seen (terrainLod)
      vertexPars: /* glsl */ `attribute vec4 splat; varying vec4 vSplat; varying vec3 vTNormal; attribute float aMorphY; attribute vec3 aMorphN; attribute vec4 aMorphS; uniform vec4 uTerrLod;`,
      vertexMain: /* glsl */ `float phM = clamp( ( length( transformed.xz - uTerrLod.xy ) - uTerrLod.z ) * uTerrLod.w, 0.0, 1.0 );
        transformed.y = mix( transformed.y, aMorphY, phM );
        vSplat = mix( splat, aMorphS, phM ); vTNormal = mix( normal, aMorphN, phM );
        #ifndef FLAT_SHADED
        vNormal = normalize( normalMatrix * vTNormal );
        #endif`,
      fragmentPars: /* glsl */ `
        uniform sampler2D tRoad; uniform sampler2D tNeedA; uniform sampler2D tNeedN; uniform sampler2D tMossA; uniform sampler2D tMossN;
        uniform sampler2D tTrailA; uniform sampler2D tTrailN; uniform sampler2D tRockA; uniform sampler2D tRockN;
        varying vec4 vSplat; varying vec3 vTNormal;
        vec3 phN; float phRough; float phAO; float phPool;
        float phHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
        float phNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( phHash( i ), phHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( phHash( i + vec2( 0.0, 1.0 ) ), phHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
        // Smoothly spaced annular slopes. Both ends of a drop fade to zero
        // and the ring expires before reaching the edge of its cell.
        vec2 phDrop(vec2 p) {
          vec2 cell=floor(p);
          float seed=phHash(cell);
          vec2 d=fract(p)-.35-.30*fract(vec2(seed*31.,seed*43.));
          float r=length(d), t=fract(uTime*1.85+seed);
          float crest=(r-.277*t)*37.;
          float power=sin(t*3.141593)*(1.-smoothstep(.26,.345,r));
          return d/max(.018,r)*crest*exp(-crest*crest)*power;
        }
      `,
      fragmentColor: /* glsl */ `
        {
          vec3 wp = vPhWorld;
          vec3 gn = normalize( vTNormal );
          vec2 uv = wp.xz * 0.31;
          float macro = phNoise( wp.xz * 0.045 ) * 0.6 + phNoise( wp.xz * 0.17 + 7.0 ) * 0.4;
          float fine = phNoise( wp.xz * 1.9 );
          vec4 bed = texture2D(tRoad, vec2(.5) + wp.xz / ${hf.n}.0);
          vec2 toward = (bed.rg*255.-128.) / 32.;
          float road = smoothstep(.85,1.,bed.a);
          float centre = length(toward);
          float fracture = phNoise(wp.xz * 8.1 + 7.0);
          float axle = centre - .79 - (fine-.5)*.118 - .29*(macro-.5) - (fracture-.5)*.112;
          float worn = phNoise(wp.xz*.71+7.)*.5 + fine*.35 + fracture*.15;
          float wheel = road*(1.-smoothstep(.055,.25,abs(axle))) * smoothstep(.16,.53,worn);
          float lip = road*(1.-smoothstep(.0,.115,abs(abs(axle)-.23)));
          vec4 aN = texture2D( tNeedA, uv * 1.7 ); vec4 nN = texture2D( tNeedN, uv * 1.7 );   // litter is small: a leaf is a thumb long, not a hand
          vec4 aM = texture2D( tMossA, uv * 0.83 + 0.37 ); vec4 nM = texture2D( tMossN, uv * 0.83 + 0.37 );
          vec4 aT = texture2D( tTrailA, uv * 1.5 ); vec4 nT = texture2D( tTrailN, uv * 1.5 );
          // height-ish blend: bright litter pokes through moss
          float hN = dot( aN.rgb, vec3( 0.33 ) ), hM = dot( aM.rgb, vec3( 0.33 ) );
          // moss in cushions everywhere the ground is left alone, deepest in the damp shade the map marks
          float cush = smoothstep( 0.46, 0.74, phNoise( wp.xz * 0.8 + 13.0 ) * 0.6 + phNoise( wp.xz * 2.7 + 5.0 ) * 0.4 );
          float wM = smoothstep( 0.0, 0.28, vSplat.r + cush * 0.25 + ( macro - 0.5 ) * 0.5 + ( hM - hN ) * 0.6 - 0.16 );
          float wT = smoothstep( 0.0, 0.3, vSplat.g + ( fine - 0.5 ) * 0.47 + (fracture-.5)*.15 - 0.34 );
          vec3 alb = mix( aN.rgb * vec3( 0.92, 0.86, 0.76 ) * ( 0.66 + 0.6 * macro ), aM.rgb * vec3( 0.52, 0.66, 0.38 ) * ( 0.62 + 0.6 * fine ), wM );
          vec4 nra = mix( nN, nM, wM );
          // a trodden track: damp earth, darker and smoother down its middle, stones standing pale in it
          float rut = smoothstep( 0.5, 0.95, vSplat.g ) * ( 0.55 + 0.45 * phNoise( wp.xz * 0.7 + 3.0 ) );
          float stone = smoothstep( 0.14, 0.265, dot( aT.rgb, vec3( 0.33 ) ) );
          float mossSeam = road*(1.-smoothstep(.085,.60,centre)) * smoothstep(.35,.82,worn);
          // Islands of pine duff and grass grow through loose gravel along the margins.
          float verge = road*smoothstep(1.05,2.1,centre)*smoothstep(.32,.72,worn+(.5-stone)*.14);
          wT *= 1.-max(.72*mossSeam,.9*verge);
          // Packed earth, brown and damp, small stones trodden into it. (It has been dry red gravel, then wet
          // grey gravel a hand across, which drew near black: every target picture shows a warm earth road.)
          alb = mix( alb, aT.rgb * mix( vec3( 1.5, 1.32, 1.12 ) * ( 1.0 - 0.3 * rut ), vec3( 1.5, 1.46, 1.4 ), stone ), wT );
          nra = mix( nra, nT, wT );
          alb *= 1.0 - (wheel*(.16+.16*uSoil) - lip*.19)*(1.-stone*.86);
          alb *= mix(1.,.64+fracture*.52+fine*.26,wT);

          // Wheel load depresses the bed. As water drains the bright patches
          // shrink inside the darker soaked edge. Steep ground drains first.
          float footprint = max(length(dFdx(wp.xz)),length(dFdy(wp.xz)));
          float hollow = phNoise(wp.xz*.78+21.)*.38 + fine*.30 + fracture*.18
                       + nT.a*.14 + wheel*.24 - stone*.29 - lip*.1;
          float head = hollow + .19*uSoil - .847 - (1.-gn.y)*3.2;
          float edge = min(.085,.028 + footprint*.66);
          // Churned-up packing interrupts the puddle around each lamp foot.
          float post = 1.-smoothstep(.082,.32,min(${trackContact})+(fracture-.5)*.105);
          float basin = wT*smoothstep(.90,.99,gn.y)*smoothstep(.02,.29,uSoil)*(1.-post);
          float pud = basin*smoothstep(-edge,edge,head);
          float soak = basin*smoothstep(-.19,-.018,head);
          float closePool = 1.-smoothstep(.018,.106,footprint);
          phPool = pud*closePool;
          // steep ground turns to granite (triplanar)
          float slope = 1.0 - gn.y;
          float wR = smoothstep( 0.2, 0.42, slope + vSplat.b * 0.5 + ( macro - 0.5 ) * 0.12 );
          vec3 bw = pow( abs( gn ), vec3( 5.0 ) ); bw /= ( bw.x + bw.y + bw.z );
          vec2 ux = wp.zy * 0.16, uy = wp.xz * 0.16, uz = wp.xy * 0.16;
          vec4 aR = texture2D( tRockA, ux ) * bw.x + texture2D( tRockA, uy ) * bw.y + texture2D( tRockA, uz ) * bw.z;
          vec4 nRx = texture2D( tRockN, ux ), nRy = texture2D( tRockN, uy ), nRz = texture2D( tRockN, uz );
          vec3 tx = vec3( nRx.xy * 2.0 - 1.0, 0.0 ), ty = vec3( nRy.xy * 2.0 - 1.0, 0.0 ), tz = vec3( nRz.xy * 2.0 - 1.0, 0.0 );
          vec3 rockN = normalize( vec3( 0.0, tx.y, tx.x ) * bw.x * 1.4 + vec3( ty.x, 0.0, ty.y ) * bw.y * 1.4 + vec3( tz.x, tz.y, 0.0 ) * bw.z * 1.4 + gn );
          vec2 gxy = nra.xy * 2.0 - 1.0;
          gxy = gxy*(1.0-.36*wheel) - toward*wheel*axle*2.35;
          vec3 groundN = normalize( gn + vec3(gxy.x,0.,gxy.y)*.9 );
          vec2 flutter = (vec2(fracture,fine)-.5)*.009;
          if (phPool>.01 && uWet>.001) {
            flutter += phDrop(wp.xz*2.8)*uWet*.105*(1.-smoothstep(.006,.046,footprint));
          }
          groundN = normalize(mix(groundN,vec3(flutter.x,1.,flutter.y),pud));
          alb *= 0.78 + macro * 0.42;
          alb = mix( alb, aR.rgb * vec3( 0.9, 0.9, 0.86 ) * ( 0.8 + macro * 0.3 ), wR );
          phN = normalize( mix( groundN, rockN, wR ) );
          phRough = mix( nra.b, nRx.b * bw.x + nRy.b * bw.y + nRz.b * bw.z, wR );
          phAO = mix( nra.a, nRx.a * bw.x + nRy.a * bw.y + nRz.a * bw.z, wR );
          // damp ground near water
          float level = wp.y-vSplat.a + (fracture-.5)*.05;
          float shore = 1.-smoothstep(.075,.285,level);
          float wet = max(shore, .72*(1.0-smoothstep(.17,.75,level)));
          float rain = max(soak,uSoil * smoothstep(.58,.94,gn.y) * (.46+.44*fine));
          float damp = max(rain,wet);
          alb = mix(alb, aT.rgb*vec3(.98,.90,.72),shore*.78);
          alb *= 1.-.68*bed.b;
          phAO *= 1.-.62*bed.b;
          alb *= 1.-.59*post;
          phAO *= 1.-.57*post;
          alb *= 1.-.23*rain;
          alb *= mix( 1.0, 0.55, wet );
          phRough = mix( phRough, 0.21, damp * 0.91 );
          phRough = mix( phRough, .62-.29*uSoil, wT*(.5+.5*rut)*(1.-stone)*.8 );
          phRough = mix(phRough,.54-.32*uSoil,.74*wheel*(1.-stone));
          alb *= 1.0 - 0.43*pud; phRough = mix( phRough, 0.15, pud ); phAO = mix( phAO, 1.0, pud );
          diffuseColor.rgb = alb;
        }
      `,
      fragmentEnd: /* glsl */ `
        if(phPool>.001) {
          vec3 eye = normalize(cameraPosition-vPhWorld);
          vec3 ray = reflect(-eye,phN);
          // Read the same stand as the sun transmittance field. Estimate how
          // much sky is visible through two layers of canopy along the ray.
          vec2 sky = ray.xz/max(.27,ray.y)-phSunDir.xz/phSunDir.y;
          float gap = textureLod(uCanopy,(vPhWorld.xz+sky*11.)*uCanopyScale.x+uCanopyScale.y,0.).r;
          gap *= textureLod(uCanopy,(vPhWorld.xz+sky*21.)*uCanopyScale.x+uCanopyScale.y,0.).r;
          vec3 scene = mix(vec3(.046,.063,.058),vec3(.79,.91,1.02),smoothstep(.04,.58,gap));
          // The blue channel already contains the trunk footprints. A short
          // trace through them breaks up the open sky at a grazing angle.
          float trunk = 0.;
          vec2 stepXZ = ray.xz*min(1.72,1.15/max(.25,ray.y));
          for(int i=1;i<=10;i++){
            vec2 xy = vec2(.5)+(vPhWorld.xz+stepXZ*float(i))/${hf.n}.0;
            trunk = max(trunk,textureLod(tRoad,xy,0.).b);
          }
          scene *= 1.-.78*smoothstep(.07,.6,trunk);
          float sun = max(0.,dot(ray,phSunDir));
          scene += vec3(1.,.82,.53)*pow(sun,17.)*.36;
          scene *= 1.-.32*uWet;
          float fresnel=.05+.92*pow(1.-clamp(dot(eye,phN),0.,1.),4.);
          outgoingLight = mix(outgoingLight,scene,phPool*fresnel*.82);
        }
      `,
    });
    this.material.onBeforeCompile = ((orig) => (sh: Parameters<THREE.Material['onBeforeCompile']>[0], r: THREE.WebGLRenderer) => {
      orig.call(this.material, sh, r);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = phRough;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize( mat3( viewMatrix ) * phN );')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= phAO; reflectedLight.indirectSpecular *= phAO;');
    })(this.material.onBeforeCompile);

    if (!cullOff('terrain')) { this.group.add(this.lodMesh()); return; }
    const CH = 55; // quads per chunk side
    const total = (GRID_HALF * 2) / STEP;
    for (let cz = 0; cz < total; cz += CH) for (let cx = 0; cx < total; cx += CH) {
      const geo = this.chunk(cx, cz, Math.min(CH, total - cx), Math.min(CH, total - cz));
      const m = new THREE.Mesh(geo, this.material);
      m.receiveShadow = true; m.castShadow = false;
      m.matrixAutoUpdate = false;
      this.group.add(m);
    }
    void hf;
  }

  private chunk(cx: number, cz: number, nx: number, nz: number): THREE.BufferGeometry {
    const vx = nx + 1, vz = nz + 1;
    const pos = new Float32Array(vx * vz * 3), nor = new Float32Array(vx * vz * 3), spl = new Float32Array(vx * vz * 4);
    for (let j = 0, k = 0; j < vz; j++) for (let i = 0; i < vx; i++, k++) Terrain.vertex(cx + i, cz + j, pos, nor, spl, k);
    const idx = Terrain.gridIndices(nx, nz);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('splat', new THREE.BufferAttribute(spl, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }

  /** The ground's vertex at grid index (gi, gj): position, normal and splat into the arrays at vertex k. */
  private static vertex(gi: number, gj: number, pos: Float32Array, nor: Float32Array, spl: Float32Array, k: number): void {
    const hf = heightfield();
    const H = (x: number, z: number) => hf.h[clamp(z + hf.half, 0, hf.n - 1) * hf.n + clamp(x + hf.half, 0, hf.n - 1)];
    let p = k * 3, s = k * 4;
    {
      const x = -GRID_HALF + gi * STEP, z = -GRID_HALF + gj * STEP;
      const y = H(x, z);
      pos[p] = x; pos[p + 1] = y; pos[p + 2] = z;
      const dx = H(x + 1, z) - H(x - 1, z), dz = H(x, z + 1) - H(x, z - 1);
      const l = Math.hypot(dx, 2, dz);
      nor[p] = -dx / l; nor[p + 1] = 2 / l; nor[p + 2] = -dz / l;
      p += 3;
      const k = (z + hf.half) * hf.n + (x + hf.half);
      const rd = hf.riverDist[k], pd = hf.pathDist[k];
      const moist = smoothstep(22, 1, rd) * 0.75 + fbm2(x * 0.02 - 7, z * 0.02 + 21, 2) * 0.55 + 0.32;
      const dm = Math.hypot(x - MANA.x, z - MANA.z);
      spl[s] = clamp(moist + smoothstep(70, 30, dm) * 0.4, 0, 1);
      spl[s + 1] = smoothstep(1.4, -0.4, pd) * 0.95 + smoothstep(3.5, 0.6, rd) * 0.5;
      spl[s + 2] = smoothstep(60, 20, Math.hypot(x - CRAG.x, z - CRAG.z)) * 0.5 + Math.max(0, noise2(x * 0.03 + 50, z * 0.03) - 0.45);
      spl[s + 3] = rd < 4 ? hf.waterY[k] : y-1.5;
      s += 4;
    }
  }

  /**
   * Lane T (docs/PERF.md, round 2): the ground in LOD_CH-quad chunks, each built twice into one BatchedMesh (one
   * draw): at full density, and at half density (every second vertex: the same heights, normals and splats there)
   * with a skirt. A chunk whose nearest point is LOD_FAR or more from the lens is drawn at half density, any other
   * at full. The full-density chunk carries, per vertex, where it lies on the half-density surface (an in-between
   * vertex: the mean of the two half-density vertices on its edge or quad diagonal, as gridIndices cuts the quad),
   * and the shader slides it there between LOD_NEAR and LOD_FAR (uTerrLod). Beyond LOD_FAR the two are the same
   * triangles, so neither a swap nor a seam between a full and a half-density chunk can show; the skirts only
   * cover rounding along those seams.
   */
  private lodMesh(): THREE.BatchedMesh {
    const total = (GRID_HALF * 2) / STEP, CH = LOD_CH;
    type Part = { pos: Float32Array; nor: Float32Array; spl: Float32Array; my: Float32Array; mn: Float32Array; ms: Float32Array; idx: Uint32Array };
    const geo = (q: Part): THREE.BufferGeometry => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(q.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q.nor, 3));
      g.setAttribute('splat', new THREE.BufferAttribute(q.spl, 4)); g.setAttribute('aMorphY', new THREE.BufferAttribute(q.my, 1));
      g.setAttribute('aMorphN', new THREE.BufferAttribute(q.mn, 3)); g.setAttribute('aMorphS', new THREE.BufferAttribute(q.ms, 4));
      g.setIndex(new THREE.BufferAttribute(q.idx, 1));
      return g;
    };
    const alloc = (nv: number, idx: Uint32Array): Part => ({ pos: new Float32Array(nv * 3), nor: new Float32Array(nv * 3), spl: new Float32Array(nv * 4), my: new Float32Array(nv), mn: new Float32Array(nv * 3), ms: new Float32Array(nv * 4), idx });
    const fine: THREE.BufferGeometry[] = [], coarse: THREE.BufferGeometry[] = [], box: number[][] = [];
    for (let cz = 0; cz < total; cz += CH) for (let cx = 0; cx < total; cx += CH) {
      const nx = Math.min(CH, total - cx), nz = Math.min(CH, total - cz), vx = nx + 1, vz = nz + 1;
      // full density, with where each vertex lies on the half-density surface
      const f = alloc(vx * vz, Terrain.gridIndices(nx, nz));
      for(let j=0,k=0;j<vz;j++)for(let i=0;i<vx;i++,k++){
        Terrain.vertex(cx+i,cz+j,f.pos,f.nor,f.spl,k);
      }
      // Each chunk is even-sized. The two source endpoints of every morph
      // lie in this same fine grid, including its shared boundary vertices.
      for(let j=0,k=0;j<vz;j++)for(let i=0;i<vx;i++,k++){
        const diagonal=(i&1)-vx*(j&1), a=k+diagonal, b=k-diagonal;
        f.my[k]=(f.pos[3*a+1]+f.pos[3*b+1])/2;
        for(let c=0;c<3;c++)f.mn[3*k+c]=(f.nor[3*a+c]+f.nor[3*b+c])/2;
        for(let c=0;c<4;c++)f.ms[4*k+c]=(f.spl[4*a+c]+f.spl[4*b+c])/2;
      }
      // half density, every second vertex (chunks start on even indices; LOD_CH is even), and a skirt round it
      const hx = nx / 2, hz = nz / 2, hvx = hx + 1, hvz = hz + 1, rim = 2 * (hx + hz), nv = hvx * hvz;
      const grid = Terrain.gridIndices(hx, hz), idx = new Uint32Array(grid.length + rim * 6);
      idx.set(grid);
      const h = alloc(nv + rim * 2, idx);
      for (let j=0,k=0;j<hvz;j++)for(let i=0;i<hvx;i++,k++){
        const v=2*(j*vx+i);
        for(let c=0;c<3;c++){h.pos[3*k+c]=f.pos[3*v+c];h.nor[3*k+c]=f.nor[3*v+c];}
        for(let c=0;c<4;c++)h.spl[4*k+c]=f.spl[4*v+c];
      }
      // the rim, walked round the edge: each rim vertex again, and once SKIRT metres below it
      const ring: number[] = [];
      for (let i = 0; i < hx; i++) ring.push(i);
      for (let j = 0; j < hz; j++) ring.push(j * hvx + hx);
      for (let i = hx; i > 0; i--) ring.push(hz * hvx + i);
      for (let j = hz; j > 0; j--) ring.push(j * hvx);
      ring.forEach((v, r) => {
        for (const [d, drop] of [[nv + r, 0], [nv + rim + r, SKIRT]] as const) {
          for (let c = 0; c < 3; c++) h.pos[d * 3 + c] = h.pos[v * 3 + c], h.nor[d * 3 + c] = h.nor[v * 3 + c];
          for (let c = 0; c < 4; c++) h.spl[d * 4 + c] = h.spl[v * 4 + c];
          h.pos[d * 3 + 1] -= drop;
        }
      });
      let q = grid.length;
      for (let r = 0; r < rim; r++) {
        const a = nv + r, b = nv + (r + 1) % rim, c = nv + rim + r, d = nv + rim + (r + 1) % rim;
        // facing out: a seam with a full-density chunk is only seen from its side (that chunk is the nearer)
        idx.set([a, b, c, b, d, c], q); q += 6;
      }
      // the half-density chunk is its own morph target
      h.my.set(Array.from({ length: h.pos.length / 3 }, (_, k) => h.pos[k * 3 + 1])); h.mn.set(h.nor); h.ms.set(h.spl);
      fine.push(geo(f)); coarse.push(geo(h));
      box.push([-GRID_HALF + cx * STEP, -GRID_HALF + cz * STEP, -GRID_HALF + (cx + nx) * STEP, -GRID_HALF + (cz + nz) * STEP]);
    }
    let nv = 0, ni = 0;
    for (const g of [...fine, ...coarse]) { nv += g.attributes.position.count; ni += g.index!.count; }
    const bm = new THREE.BatchedMesh(fine.length * 2, nv, ni, this.material);
    bm.name = 'terrain'; bm.receiveShadow = true; bm.castShadow = false; bm.perObjectFrustumCulled = true; bm.sortObjects = false;
    const ids = [...fine, ...coarse].map((g) => { const id = bm.addInstance(bm.addGeometry(g)); g.dispose(); return id; });
    const N = fine.length, u = this.lod.value;
    bm.onBeforeRender = function (r, sc, cam, g, m, gr) {
      if (isMainCam(cam)) {
        const e = cam.matrixWorld.elements, px = e[12], pz = e[14];
        u.set(px, pz, LOD_NEAR, 1 / (LOD_FAR - LOD_NEAR));
        for (let i = 0; i < N; i++) {
          const [x0, z0, x1, z1] = box[i], dx = Math.max(x0 - px, 0, px - x1), dz = Math.max(z0 - pz, 0, pz - z1);
          const near = Math.hypot(dx, dz) < LOD_FAR;
          bm.setVisibleAt(ids[i], near); bm.setVisibleAt(ids[N + i], !near);
        }
      }
      THREE.BatchedMesh.prototype.onBeforeRender.call(this, r, sc, cam, g, m, gr);
    };
    for (let i = 0; i < N; i++) bm.setVisibleAt(ids[N + i], false);
    bm.computeBoundingSphere();
    return bm;
  }

  /** Triangles of an nx by nz grid of quads, rows of nx + 1 vertices: every quad a-b / c-d is cut
   *  along its b-c diagonal. The drawn chunks and the physics trimesh both use this, so they agree. */
  static gridIndices(nx: number, nz: number): Uint32Array {
    const vx = nx + 1, idx = new Uint32Array(nx * nz * 6);
    let q = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * vx + i, b = a + 1, c = a + vx, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    return idx;
  }

  /** Metres per quad of the drawn and physics ground. */
  static readonly STEP = STEP;

  /** Height of the drawn (and physics) ground surface at (x, z): the 2 m triangles exactly, which
   *  differ from the 1 m bilinear `groundHeight` by up to a few centimetres on curved ground. */
  static heightAt(x: number, z: number): number {
    const hf = heightfield();
    const H = (gx: number, gz: number) => hf.h[clamp(gz + hf.half, 0, hf.n - 1) * hf.n + clamp(gx + hf.half, 0, hf.n - 1)];
    const x0 = Math.floor(x / STEP) * STEP, z0 = Math.floor(z / STEP) * STEP;
    const u = (x - x0) / STEP, v = (z - z0) / STEP;
    const ha = H(x0, z0), hb = H(x0 + STEP, z0), hc = H(x0, z0 + STEP), hd = H(x0 + STEP, z0 + STEP);
    // triangle a-c-b holds u + v <= 1; b-c-d the rest
    return u + v <= 1 ? ha + (hb - ha) * u + (hc - ha) * v : hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
  }

  /** Match a grounded body's render origin to the same three morphed vertices
   * as the terrain shader. Simulation and nearby foot placement stay exact. */
  static footOffset(x:number,y:number,z:number,cx:number,cz:number):number{
    const dx=x-cx,dz=z-cz,inner=LOD_NEAR-STEP*Math.SQRT2;
    if(dx*dx+dz*dz<=inner*inner || cullOff('terrain'))return 0;
    if(Math.abs(x)>GRID_HALF||Math.abs(z)>GRID_HALF||Math.abs(y-Terrain.heightAt(x,z))>.12)return 0;
    const delta=(vx:number,vz:number)=>{
      const oddX=((vx+GRID_HALF)/STEP)&1,oddZ=((vz+GRID_HALF)/STEP)&1;
      if(!oddX&&!oddZ)return 0;
      const sx=oddX*STEP,sz=oddZ*STEP;
      const y0=Terrain.heightAt(vx,vz);
      const coarse=(Terrain.heightAt(vx+sx,vz-sz)+Terrain.heightAt(vx-sx,vz+sz))*.5;
      return (coarse-y0)*clamp((Math.hypot(vx-cx,vz-cz)-LOD_NEAR)/(LOD_FAR-LOD_NEAR),0,1);
    };
    const x0=Math.floor(x/STEP)*STEP,z0=Math.floor(z/STEP)*STEP;
    const u=(x-x0)/STEP,v=(z-z0)/STEP;
    if(u+v<=1)return (1-u-v)*delta(x0,z0)+u*delta(x0+STEP,z0)+v*delta(x0,z0+STEP);
    return (u+v-1)*delta(x0+STEP,z0+STEP)+(1-u)*delta(x0,z0+STEP)+(1-v)*delta(x0+STEP,z0);
  }

  /** Triangle soup of the walkable area for the physics trimesh. */
  static collider(extent = 262): { vertices: Float32Array; indices: Uint32Array } {
    const hf = heightfield();
    const n = Math.floor((extent * 2) / STEP), v = n + 1;
    const vertices = new Float32Array(v * v * 3);
    let p = 0;
    for (let j = 0; j < v; j++) for (let i = 0; i < v; i++) {
      const x = -extent + i * STEP, z = -extent + j * STEP;
      vertices[p++] = x; vertices[p++] = hf.h[(z + hf.half) * hf.n + (x + hf.half)]; vertices[p++] = z;
    }
    return { vertices, indices: Terrain.gridIndices(n, n) };
  }
}
