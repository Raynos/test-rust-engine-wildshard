import * as THREE from 'three';
import type { Physics } from '../core/physics.ts';
import { Rng, vnoise } from '../core/util.ts';
import { T } from '../gfx/textures.ts';
import type { Chunks } from './chunks.ts';
import { HALF, PAL, ROADS, ROAD_SAMPLES, bandAt, inTown, roadDist, roadKind } from './layout.ts';
import { Raw, bbox, cloth, pixelText, wallLantern } from './props.ts';
import { oatClump } from './wildflowers.ts';
import type { Terrain } from './terrain.ts';
import { slagRoad } from './dressing/slag-road.ts';
import type { HaulSurface } from './dressing/slag-road.ts';
import { GAUGE } from './stories.ts';
import { workMarks } from './paving.ts';

const _n = new THREE.Vector3();

interface Pt { x: number; z: number; nx: number; nz: number; d: number }

// A steel rim scours the stone clean at the bottom and packs black grit
// against the shoulders. Offsets from each wheel centre, tint, depth, slope.
const wheel = [
  [-.49, 1, 0, 0], [-.23, .45, 0, .08], [-.15, .21, .009, .14],
  [0, .62, .014, 0], [.16, .24, .009, -.12], [.24, .48, 0, -.07],
  [.51, 1, 0, 0],
];

/** Replace the coarse six strips inside the east road's existing kerbs.
 * Both wheels follow the same slight wander. Sample by station so the
 * profile agrees across chunk joins and never advances the verge RNG. */
function cartway(r: Raw, terrain: Terrain, p: Pt, hw: number, lift: number,
  bond?: { scale: number; phase: number; v: number }) {
  const row: number[] = [];
  const drift = .51*(vnoise(p.d*.095, 8, 17)-.5);
  const vertex = (off: number, tone: number, depth = 0, slope = 0, outside = false) => {
    const x = p.x + p.nx*off, z = p.z + p.nz*off;
    terrain.normal(x, z, _n);
    const flags = !outside && bond;
    const grit = vnoise(x*.62,z*.62,77);
    r.layer = flags ? T.PAVER : T.COBBLE;
    const i = r.v(x, terrain.h(x,z)+lift-depth, z, _n.x+p.nx*slope, _n.y, _n.z+p.nz*slope,
      flags ? off*flags.scale+flags.phase : off*.46+.16*grit,
      flags ? flags.v : p.d*.46+.14*grit, tone*(.78+.40*grit));
    // Warm dust rides into the grooves from the ochre banks.
    if (depth > 0) {
      r.geo.col[i*3+1] *= .82;
      r.geo.col[i*3+2] *= .61;
    }
    row.push(i);
  };
  const verge = (off: number, tone: number) => vertex(off,tone,0,0,true);
  for (const side of [-1,1]) {
    const strength = .49+.57*vnoise(p.d*.34,side*2,46);
    const spread = .87+.33*vnoise(p.d*.73,side*3,79);
    // End the dressed bed just outside each groove. Duplicate the boundary
    // vertex only where the material changes, keeping the road profile intact.
    const joint = drift+side*(GAUGE+wheel[wheel.length-1][0]*spread);
    if (side < 0) {
      verge(-hw,.51); verge(-hw*.69,.94);
      if (bond) verge(joint,.78);
    } else vertex(drift,1.04);
    for (let j = 0; j < wheel.length; j++) {
      const [d,tint,depth,slope] = wheel[side < 0 ? wheel.length-1-j : j];
      const tone = bond && d>.5 ? .81 : 1+(tint-1)*strength;
      vertex(drift + side*(GAUGE+d*spread), tone, depth, side*slope*strength);
    }
    if (side > 0) {
      if (bond) verge(joint,.78);
      verge(hw*.69,.94); verge(hw,.51);
    }
  }
  return row;
}

/** Decimate a sampled centreline to ~`step` m spacing and attach left-normals + running distance. */
function centreline(S: Array<[number, number]>, step: number): Pt[] {
  const out: Pt[] = [];
  let acc = 0, total = 0;
  for (let i = 0; i < S.length; i++) {
    if (i > 0) { const dl = Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]); acc += dl; total += dl; }
    if (i === 0 || i === S.length - 1 || acc >= step) { out.push({ x: S[i][0], z: S[i][1], nx: 0, nz: 0, d: total }); acc = 0; }
  }
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)];
    const tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1;
    out[i].nx = tz / l; out[i].nz = -tx / l;
  }
  return out;
}

// A little fan of stone chips, occasionally mixed with long splinters
// shed by crates. Seat each piece independently so it follows the bank.
// The sharp ends and the rim of the stone run into the dirt.
function shoulder(chunks: Chunks, terrain: Terrain, p: Pt, width: number, paved: boolean, rng: Rng) {
  const s = rng.sign(), distance = width + rng.range(.56,1.09);
  const x = p.x + p.nx*distance*s, z = p.z + p.nz*distance*s;
  if (inTown(x,z,2) || roadDist(x,z) < .4 || terrain.slope(x,z) > .10) return;
  const band = bandAt(x,z)?.id ?? 0;
  const g = chunks.solid(x,z), r = new Raw(g,false);
  const tint = band === 3 ? 0xba8059 : band === 4 || band === 5 ? 0x68605a :
    band === 6 ? 0xa3bbc3 : rng.pick([0xb4a693,0x90897a,0x998877]);
  const split = paved && band < 5 && rng.chance(.23);
  const lod = g.lodK, trim = g.trim;
  g.trim = true;
  g.lodK *= .62;
  const count = rng.int(3,6);
  for (let i=0; i<count; i++) {
    const u = rng.range(-.59,.59), v = s*rng.range(-.09,.42);
    const cx = x + p.nx*v - p.nz*u, cz = z + p.nz*v + p.nx*u;
    if (roadDist(cx,cz) < .46) continue;
    const wood = split && i < 2;
    const yaw = Math.atan2(p.nx,-p.nz) + rng.range(-.56,.56);
    const dx = Math.cos(yaw), dz = Math.sin(yaw);
    const a = wood ? rng.range(.15,.28) : rng.range(.045,.14);
    const b = wood ? .022 : a*rng.range(.46,.85);
    const h = wood ? .021 : a*rng.range(.29,.51);
    r.mat(wood ? 0xba844f : tint, wood ? T.PLANKS : T.ROCK);
    const point = (along: number, across: number, lift: number, light: number) => {
      const px = cx + dx*a*along - dz*b*across, pz = cz + dz*a*along + dx*b*across;
      return r.v(px,terrain.h(px,pz)+lift,pz,dx*along-dz*across,.89,dz*along+dx*across,along*a,across*b,light);
    };
    g.group(() => {
      const tip = point(-.18,.08,h,1.15);
      const left = point(-1,-.62,-.009,.59), front = point(-.74,.87,-.009,.66);
      const right = point(1,.34,-.009,.78), back = point(wood ? .69 : .46,-.92,-.009,.7);
      r.tri(tip,left,front); r.tri(tip,front,right); r.tri(tip,right,back); r.tri(tip,back,left);
    });
  }
  g.lodK = lod; g.trim = trim;

  // Thin tufts occupy the gap between the gravel apron and full meadow.
  const reach = s*rng.range(.55,1.2), bx = x+p.nx*reach, bz = z+p.nz*reach;
  if (terrain.grassAt(bx,bz) > .12 && roadDist(bx,bz) > .85 && terrain.slope(bx,bz) < .09) {
    oatClump(chunks.leaf(bx,bz),terrain,bx,bz,rng);
  }
}

/**
 * Drapes ribbon meshes over the terrain for every road, trail and the riding track, then raises
 * the four zone-edge arches where the main roads leave the cube.
 */
export function buildRoads(chunks: Chunks, terrain: Terrain, physics?: Physics): void {
  const rng = new Rng(9091);
  const haulSurface: HaulSurface = { vertices: [], indices: [] };
  for (let ri = 0; ri < ROADS.length; ri++) {
    const road = ROADS[ri];
    const verge = new Rng(17871 + ri);
    const P = centreline(ROAD_SAMPLES[ri], 1.45);
    const paved = road.kind === 'road', track = road.kind === 'track';
    const hw = paved ? road.w : track ? road.w * 0.9 : road.w * 0.66;
    const strips = paved ? 6 : track ? 6 : 4;
    const lift = paved ? 0.06 : track ? 0.05 : 0.04;
    const us = paved ? 0.46 : 0.28;
    const colHex = paved ? 0xb3ac9e : track ? 0xbc824e : 0xa88356;
    // Dressed transverse flags on the east freight road, smaller setts on
    // the older roads out to the mill, wheelwright and western courses.
    const layer = !paved ? T.DIRT : ri === 1 ? T.PAVER : T.COBBLE;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1];
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      if (inTown(mx, mz, -1.2)) continue;
      const g = chunks.solid(mx, mz);
      // a trail takes the colour of the ground it crosses: dark trodden cinder through the Slagworks and Rivet Row
      const band = paved || track ? 0 : bandAt(mx, mz)?.id ?? 0;
      const haul = ri === 1 && mx >= 125 && mx < 222;
      // The two turnouts have replaceable cobble setts. This material takes
      // the actual branching mud tracks from the ground story map.
      const freight = ri === 1 && mx < 125;
      const turnout = freight && ((mx > 30 && mx < 41) || (mx > 58 && mx < 67));
      const ground = band === 4 || band === 5 ? 0x6f655c : band === 6 ? 0x8e8c86 : colHex;
      const r = new Raw(g, false).mat(haul ? 0x51483d : turnout ? 0xafa394 : ground,
        haul ? T.GRAVEL : turnout ? T.COBBLE : layer);
      const row: number[][] = [[], []];
      // Start each section of transverse flags on a mortar joint. V spans a
      // whole number of stone rows. Continuous cobbles take the turning ruts.
      const flags = freight && !turnout;
      const phase = flags ? vnoise(a.d*3.1,8,21) : 0;
      const scale = flags ? .39+.15*vnoise(a.d,3,25) : us;
      const courses = flags ? Math.max(1,Math.round((b.d-a.d)*1.8)) : 0;
      for (let e = 0; e < 2; e++) {
        const p = e === 0 ? a : b;
        if (freight) {
          row[e] = cartway(r, terrain, p, hw, lift, flags ? {scale,phase,v:(i+e*courses)*.25} : undefined);
          continue;
        }
        for (let j = 0; j <= strips; j++) {
          const t = j / strips * 2 - 1; // -1..1
          const edge = Math.abs(t) > 0.999;
          // unpaved edges wobble and dive under the turf so there is no ruler-straight seam
          const wob = paved ? 0 : (vnoise(p.d * 0.21, j * 7.3, 31 + ri) - 0.5) * (edge ? 1.1 : 0.25);
          const off = t * hw + (edge ? wob * Math.sign(t) : wob * 0.3);
          const x = p.x + p.nx * off, z = p.z + p.nz * off;
          // The trail to Movers Run ends under the flags. Drop its visual
          // skin before the first slab at x=-52 so dirt can't cut through it.
          const apron = !paved && !track && x >= -85 && x < -50 && z > 71.5 && z < 87.2;
          const y = terrain.h(x, z) + (haul ? .007 : edge && !paved ? -.05 : apron ? .01 : lift);
          terrain.normal(x, z, _n);
          // Polished crown, twin wheel lanes and accumulated gutter dirt.
          // Same station samples on both segments keep the course continuous.
          const rut = Math.abs(j - strips/2) === 1;
          const grit = vnoise(p.d*.24, j*2.8, ri+43);
          const wear = .78 + .51*vnoise(x*.35,z*.35,77)
            - (edge ? .27 + .18*grit : .07*Math.abs(t))
            - (rut ? (paved ? .37 : .26)*(.45+grit) : 0);
          const u = off*us + .28*(grit-.5);
          const v = p.d*us + .20*(vnoise(x*.44,z*.44,43)-.5);
          row[e].push(r.v(x, y, z, _n.x, _n.y, _n.z, u, v, wear));
        }
      }
      for (let j = 1; j < row[0].length; j++) {
        if (flags && g.lay[row[0][j-1]] !== g.lay[row[0][j]]) continue;
        r.quad(row[0][j-1], row[1][j-1], row[1][j], row[0][j]);
      }

      if (haul) slagRoad(g, terrain, a, b, hw, i, haulSurface);

      if (paved) {
        // kerbs: a raised dressed-stone lip both sides
        const k = new Raw(g, false).mat(0xbab2a0, T.BRICK);
        for (const s of [-1, 1]) {
          const ring: number[][] = [[], []];
          for (let e = 0; e < 2; e++) {
            const p = e === 0 ? a : b;
            const pit = vnoise(p.d*.53,s*2.17,ri+71);
            const offs = [hw-.02, hw, hw+.31+.05*pit, hw+.4];
            // Lower the kerb on the side the track leaves from.
            const rise = freight ? Math.min(1, Math.max(0, (Math.abs(p.x - (s > 0 ? 36.6 : 63.4))-2.3)*.6)) : 1;
            const ys = [lift-.02, lift+.13*rise, lift-.014+(.114+.025*pit)*rise, -.1];
            const nrm: Array<[number, number]> = [[-s,.3], [-.27*s,1], [.29*s,1], [s,.5]];
            const tones = [.43,1.05,.78+.24*pit,.38];
            for (let q = 0; q < 4; q++) {
              const x = p.x + p.nx * offs[q] * s, z = p.z + p.nz * offs[q] * s;
              const y = terrain.h(x, z) + ys[q];
              const nn = nrm[q];
              ring[e].push(k.v(x, y, z, p.nx * nn[0], nn[1], p.nz * nn[0], q*.21, p.d*.6, tones[q]));
            }
          }
          for (let q = 0; q < 3; q++) {
            if (s > 0) k.quad(ring[0][q], ring[1][q], ring[1][q + 1], ring[0][q + 1]);
            else k.quad(ring[0][q], ring[0][q + 1], ring[1][q + 1], ring[1][q]);
          }
        }
      }
      if (!haul && i > 1 && i < P.length-2 && verge.chance(.39)) {
        shoulder(chunks,terrain,a,road.w,paved,verge);
      }
    }

    // ---- dressing along the way
    if (!paved && !track) {
      // half-buried stones marking the trail edge
      for (let i = 2; i < P.length - 2; i++) {
        if (!rng.chance(0.2)) continue;
        const p = P[i], s = rng.sign(), off = (road.w * 0.72 + rng.range(0.1, 0.9)) * s;
        const x = p.x + p.nx * off, z = p.z + p.nz * off;
        if (inTown(x, z, 1)) continue;
        const g = chunks.solid(x, z), big = rng.range(0.22, 0.5), n = rng.int(1, 3);
        for (let k = 0; k < n; k++) {
          const sx = x + rng.range(-0.5, 0.5) * k, sz = z + rng.range(-0.5, 0.5) * k, br = big * (k === 0 ? 1 : 0.6);
          const pitch = rng.range(-.3,.3), yaw = rng.range(0,6), seed = rng.int(0,7);
          const color = rng.chance(.5) ? 0x9aa0a8 : 0x8a8f96;
          // A trail can start on the centreline of a paved road. Draw all
          // randoms before the skip so later markers stay where they were.
          if (roadKind(sx,sz) !== 2 || roadDist(sx,sz) < br-.65) continue;
          g.ico(br, 0, { at: [sx, terrain.h(sx, sz) + br * .12, sz], rot: [pitch,yaw,0],
            scale: [1.2,.6,.95], lump: .25, seed, flat: true, layer: T.ROCK, uvScale: .5,
            color, col: 'none', grad: .7 });
        }
      }
    }
    if (track) {
      // white running rail on the outside of the loop
      let cx = 0, cz = 0;
      for (const p of P) { cx += p.x; cz += p.z; }
      cx /= P.length; cz /= P.length;
      const others: Array<[number, number]> = [];
      ROADS.forEach((o, oi) => { if (o.kind !== 'track') for (let q = 0; q < ROAD_SAMPLES[oi].length; q += 3) others.push(ROAD_SAMPLES[oi][q]); });
      const nearOther = (x: number, z: number) => { for (const o of others) if (Math.hypot(o[0] - x, o[1] - z) < 6.5) return true; return false; };
      const posts: Array<[number, number, number] | null> = [];
      for (let i = 0; i < P.length; i += 2) {
        const p = P[i];
        const side = (p.nx * (p.x - cx) + p.nz * (p.z - cz)) >= 0 ? 1 : -1;
        const x = p.x + p.nx * (road.w + 0.7) * side, z = p.z + p.nz * (road.w + 0.7) * side;
        posts.push(nearOther(x, z) ? null : [x, terrain.h(x, z), z]);
      }
      for (let i = 0; i < posts.length; i++) {
        const a = posts[i], b = posts[(i + 1) % posts.length];
        if (!a) continue;
        const g = chunks.solid(a[0], a[2]);
        g.box(0.13, 1.25, 0.13, { at: [a[0], a[1] + 0.55, a[2]], color: 0xf4efe6, layer: T.PLANKS, uvScale: 1, col: 'none', grad: 0.75 });
        g.box(0.2, 0.06, 0.2, { at: [a[0], a[1] + 1.2, a[2]], color: PAL.orange, col: 'none' });
        if (!b || i === posts.length - 1) continue;
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], hd = Math.hypot(dx, dz);
        if (hd > 6) continue;
        for (const hgt of [1.02, 0.55]) {
          g.box(0.07, hgt > 1 ? 0.12 : 0.08, Math.hypot(hd, dy) + 0.05, {
            at: [a[0] + dx / 2, a[1] + dy / 2 + hgt, a[2] + dz / 2], rot: [-Math.atan2(dy, hd), Math.atan2(dx, dz), 0],
            color: 0xf4efe6, layer: T.PLANKS, uvScale: 1, col: 'none',
          });
        }
      }
    }
  }

  workMarks();
  buildExit(chunks, terrain, -HALF + 7, 0, -1, 0, 'WEST ROAD');
  buildExit(chunks, terrain, HALF - 7, 0, 1, 0, 'EAST ROAD');
  buildExit(chunks, terrain, 0, -HALF + 7, 0, -1, 'NORTH ROAD');
  buildExit(chunks, terrain, 0, HALF - 7, 0, 1, 'SOUTH ROAD');
  physics?.addTrimesh(new Float32Array(haulSurface.vertices), new Uint32Array(haulSurface.indices));
}

/** Open toll gates beneath the lettered iron road truss. Local +Z points out of the zone. */
function buildExit(chunks: Chunks, terrain: Terrain, x: number, z: number, dx: number, dz: number, label: string) {
  const ry = Math.atan2(dx, dz);
  const y0 = terrain.h(x, z);
  const hw = 5.7, H = 7.6;
  const g = chunks.solid(x, z);
  g.at(x, y0, z, ry, () => {
    for (const s of [-1, 1]) {
      // pillar: battered stone base, dressed shaft, steel cap
      bbox(g, 3.0, 2.6, 3.2, { at: [s * hw, 0.3, 0], bevel: 0.12, layer: T.BRICK, color: 0x7c828a, uvScale: 0.4, col: true, grad: 0.7 });
      bbox(g, 2.2, H, 2.4, { at: [s * hw, H / 2 - 0.5, 0], bevel: 0.08, layer: T.BRICK, color: 0x9a968c, uvScale: 0.4, col: true });
      bbox(g, 2.5, 0.5, 2.7, { at: [s * hw, H - 0.4, 0], bevel: 0.06, layer: T.METAL, color: PAL.slate, col: 'none' });
      g.box(2.28,.18,2.49,{at:[s*hw,2.12,0],layer:T.FREESTONE,color:0xb7ad96,bevel:.025});
      g.cylUp(.12,.25,.68,8,{at:[s*hw,H-.15,0],layer:T.BRASS,color:0x9d8961});
      g.sphere(.22,10,8,{at:[s*hw,H+.57,0],layer:T.BRASS,color:0xb19a6c});
      // Open leaves swing away from the road and into the verge. Each outer
      // stile is pinned to three iron straps socketed into the stone reveal.
      const hinge = s*(hw-1.20), width = hw-1.2;
      for(const y of [.55,2.28,4.01]){
        g.box(.32,.18,.24,{at:[hinge+s*.15,y,.13],color:0x5d5950,layer:T.METAL});
        g.cyl(.096,.096,.31,10,{at:[hinge,y,.13],color:0xb2986d,layer:T.BRASS});
      }
      g.at(hinge,0,.13,s*1.39,()=>{
        const inward=-s, xmid=inward*width/2;
        for(const y of [.43,1.47,3.78])
          g.box(width,.114,.15,{at:[xmid,y,0],color:0x706b5c,layer:T.METAL});
        for(const x of [0,inward*(width-.07)])
          g.box(.13,3.85,.16,{at:[x,2.15,0],color:0x57564e,layer:T.METAL});
        for(let i=1;i<16;i++){
          const t=i/16,x=inward*width*t,h=4.10+.32*Math.cos(t*Math.PI*2);
          g.cyl(.026,.029,h-.45,6,{at:[x,(h+.45)/2,0],color:0x625f53,layer:T.FLAT});
          g.cyl(.017,.075,.17,6,{at:[x,h+.07,0],color:0xaa926c,layer:T.BRASS});
        }
        g.box(Math.hypot(width,2.30),.09,.12,{at:[xmid,2.62,-.09],rot:[0,0,inward*Math.atan2(2.30,width)],color:0x8d7d60,layer:T.METAL});
        g.colBox(width,3.65,.15,{at:[xmid,2.08,0]});
      });
      // lantern looking into the zone
      g.push().translate(s * hw, 3.6, -1.22).rotateY(Math.PI);
      wallLantern(g, 0xe6bd88, 1.05);
      g.pop();
    }
    // lintel truss
    bbox(g, hw * 2 + 2.6, 0.5, 1.5, { at: [0, H + 0.1, 0], bevel: 0.05, layer: T.METAL, color: PAL.slate, uvScale: 0.5, col: 'none' });
    bbox(g, hw * 2 + 2.6, 0.4, 1.5, { at: [0, H + 1.5, 0], bevel: 0.05, layer: T.METAL, color: PAL.slate, uvScale: 0.5, col: 'none' });
    for (let i = -4; i <= 4; i++) {
      g.box(0.14, 1.2, 0.14, { at: [i * 1.45, H + 0.8, 0.6], layer: T.METAL, color: PAL.slateDark, col: 'none' });
      g.box(0.14, 1.2, 0.14, { at: [i * 1.45, H + 0.8, -0.6], layer: T.METAL, color: PAL.slateDark, col: 'none' });
      if (i < 4) g.box(1.9, 0.1, 0.1, { at: [i * 1.45 + 0.72, H + 0.8, 0.6], rot: [0, 0, i % 2 ? 0.72 : -0.72], layer: T.METAL, color: PAL.orangeDeep, col: 'none' });
    }
    g.box(hw * 2 - 2.6, 0.24, 1.0, { at: [0, H - 0.27, 0], layer: T.STRIPE, color: PAL.orange, uvScale: 0.6, col: 'none' });
    // sign facing into the zone
    g.push().translate(0, H + 0.8, -0.82).rotateY(Math.PI);
    bbox(g, 7.6, 1.5, 0.14, { at: [0, 0, -0.04], bevel: 0.04, layer: T.PANEL, color: PAL.slateDeep, uvScale: 0.4, col: 'none' });
    g.box(7.8, 0.08, 0.18, { at: [0, -0.8, -0.02], color: 0xac946a, layer:T.BRASS, col: 'none' });
    g.translate(0, 0.02, 0.05);
    pixelText(g, label, 0.17, { color: 0xe3d4af, emit: 0.15, depth: 0.05 });
    g.pop();
  });
  // banners that catch the wind
  for (const s of [-1, 1]) {
    const lg = chunks.leaf(x, z);
    lg.at(x, y0, z, ry, () => {
      lg.push().translate(s * hw, 6.3, -1.26).rotateY(Math.PI);
      cloth(lg, 2.8, 1.1, 0x344742, 'banner', 0.12, 0xb39768);
      lg.pop();
    });
  }
}
