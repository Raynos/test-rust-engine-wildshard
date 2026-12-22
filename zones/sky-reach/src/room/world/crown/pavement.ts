import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import { band } from '../rootvault/mosaic.ts';
import { brass, coal, edge, gilt, iron, patina, sky } from './palette.ts';
import { socketBearing } from './sockets.ts';

const point = (r: number, a: number, y: number) => V(r*Math.sin(a), y, r*Math.cos(a));
const lead = { color:0x403d54, kind: KIND.metal };
const chip = { color:0xa6908c,kind:KIND.rock };
const dull = { color:0xb18a6e, kind: KIND.metal };

/** Thin brass beveled edges between dark mortar and slate. Joints follow
 * the rim chords. Each row offsets the seams of the row to its left. */
function slabs(b: MeshBuilder): void {
  const rng = new Rng(83144);
  const palette = [0x655c73,0x786d7d,0x6c6474,0x696374,0x786f81,0x736c7e,0x677081,0x7c737d]
    .map(color => ({color,kind:KIND.rock,jitter:0.037,ao:0.932}));
  const rows = [1.106,2.831,4.87,6.968,9.168,11.387,13.87,15.763,18.082,20.31,22.907,25.141,27.301,28.886,29.957];
  for (let row = 0; row < rows.length - 1; row++) {
    const r = rows[row], o = rows[row+1];
    // Every tile follows the same 96 chords, regardless of its width.
    // A course change should never leave a wedge in the neighbouring row.
    const count = row < 2 ? 12 : row < 4 ? 16 : row < 6 ? 24 : row < 9 ? 32 : 48;
    const span = 96 / count;
    const offset = row % 2 ? Math.floor(span / 2) : 0;
    for (let i = 0; i < count; i++) {
      const inset = rng.range(0.017, 0.026);
      const stone = rng.pick(palette);
      for (let c = 0; c < span; c++) {
        const a = (span*i + c + offset) * TAU/96, d = a + TAU/96;
        const left = c === 0 ? inset : 0, right = c === span - 1 ? inset : 0;
        const top = [point(r+inset,a+left/r,0.171),point(o-inset,a+left/o,0.171),
          point(o-inset,d-right/o,0.171),point(r+inset,d-right/r,0.171)];
        const low = [point(r,a,0.136),point(o,a,0.136),point(o,d,0.136),point(r,d,0.136)];
        b.quad(top[0],top[1],top[2],top[3],stone);
        for (let j = 0; j < 4; j++) {
          if ((j === 0 && !left) || (j === 2 && !right)) continue;
          const k = (j+1)%4;
          b.quad(low[j],low[k],top[k],top[j],j === 2 ? coal : stone);
        }
      }
    }
  }
}

/** No single unbroken bright lane in the combat space. The long arcs
 * separate the inner ground from the orbit. The short dots count time. */
function circles(b: MeshBuilder): void {
  for (const r of [2.912, 11.371, 20.231, 28.636]) {
    const n = r < 5 ? 48 : 96;
    const w = r < 28 ? 0.379 : 0.871;
    band(b, r, w, 0.177, n, iron);
    for (const s of SIDES) {
      band(b, r + s*w*0.414, w*0.092, 0.183, n, dull);
      band(b, r + s*(w*0.5 + 0.096), 0.065, 0.182, n, lead);
    }
    for (let i = 0; i < n; i += 2) {
      band(b,r,w*0.222,0.185,1,i%8===0 ? sky : patina,1.782*TAU/n,i*TAU/n);
    }
  }
  for (let i = 0; i < 48; i++) {
    b.push().rotateY(i*TAU/48);
    const long = i%4===0;
    const a = V(0,0.186,long ? 26.012 : 27.703);
    const c = V(-0.247,0.187,28.631), d = V(0.247,0.187,28.631), f = V(0,0.186,29.436);
    const fold = V(0,0.191,28.631);
    b.tri(a,c,fold,edge);
    b.tri(a,fold,d,gilt);
    b.tri(c,f,fold,patina);
    b.tri(d,fold,f,brass);
    if (long) for (const s of SIDES) {
      b.tri(V(s*0.351,0.186,28.236),V(s*0.684,0.186,28.236),V(s*0.212,0.184,26.932),iron,true);
    }
    b.pop();
  }
}

function rose(b: MeshBuilder): void {
  b.cyl(1.178,1.239,0.064,24,patina,0,0.114,0);
  band(b,1.157,0.058,0.181,36,brass);
  band(b,0.377,0.067,0.187,24,gilt);
  for (let j = 0; j < 3; j++) {
    b.push().rotateY(PI/2-socketBearing(j));
    const wing = (v: number, side:number) => point(0.471+v*2.196, -1.506*(1-v)**2+0.339*Math.sin(PI*v)*side,0.18);
    for (let i = 0; i < 15; i++) {
      for (const s of SIDES) {
        const a = i/15, d = (i+1)/15;
        b.quad(wing(a,0),wing(a,s),wing(d,s),wing(d,0),s < 0 ? dull : iron,true);
      }
    }
    b.pop();
  }
}

/** An old chain has dragged through here hundreds of times. Cut deep,
 * irregular scalps in the slate with a bright edge and a dark trough. */
function scores(b: MeshBuilder, index:number): void {
  const rng = new Rng(40508 + index);
  b.push().rotateY(PI/2 - socketBearing(index)).translate(0,0,7);
  for (let track = 0; track < 7; track++) {
    const reach = rng.range(4.211,12.476);
    const heading = rng.range(-1.104,1.336);
    const turn = rng.range(-1.004,0.968);
    const origin = rng.range(-0.51,0.467);
    const at = (u:number, s:number) => {
      const width = (1.06-u) * 0.094 * s;
      return V(origin+width+reach*(0.132*turn*u+0.351*turn*u*u+Math.sin(8.642*u)*0.016),0.175+track*0.00025+0.002*Math.abs(s),0.638+u*reach);
    };
    b.push().rotateY(heading);
    for (let i = 0; i < 24; i++) {
      if (i && rng.chance(i*0.015)) continue;
      const u = i/24, t = (i+1)/24;
      b.quad(at(u,-1),at(t,-1),at(t,0.624),at(u,0.624),lead);
      b.quad(at(u,0.624),at(t,0.624),at(t,1),at(u,1),chip);
      if (rng.chance(0.257)) {
        b.tri(at(u,0.324),at(u,1.976),at(t,1.216),dull,true);
        b.tri(at(t,-0.324),at(t,-1.976),at(u,-1.216),lead,true);
      }
    }
    b.pop();
  }
  b.pop();
}

export function paveCrown(b: MeshBuilder): void {
  b.cyl(30.039,30.57,0.491,72,coal,0,-0.34,0);
  b.cyl(30.041,30.063,0.167,72,iron,0,-0.012,0,true);
  const mid = detail(b, 'throughMid');
  slabs(b);
  circles(b);
  rose(b);
  mid();
  const near = detail(b, 'near');
  for (let i = 0; i < 3; i++) scores(b,i);
  near();
  const far = detail(b, 'far');
  for (const r of [11.371,20.231,28.636]) band(b,r,0.219,0.181,48,dull);
  far();
}
