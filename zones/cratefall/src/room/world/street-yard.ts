import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import type { Raw } from './props.ts';

const oak = { color: 0x68513c, layer: T.TIMBER, col: false };
const iron = { color: 0x383d39, layer: T.METAL, col: false };
const copper = { ...iron, color: 0x50746c };
const worn = { color: 0xb58a54, layer: T.BRASS, col: false };
const stone = { color: 0xafa48f, layer: T.FREESTONE, col: false };
const oxblood = 0x984631, green = 0x32665f;
const halfPi = Math.PI / 2;

// Group the openings separately from the hardware. Viewed from the wire,
// a few metres of dark glass must survive the last bolt dropping out.
function detail(g: Geo, scale: number, build: () => void) {
  const trim = g.trim, lod = g.lodK;
  g.trim = true;
  g.lodK *= scale;
  g.group(build);
  g.lodK = lod;
  g.trim = trim;
}

/** A clerk's tall north light. The pale stone moulding stands off the
 * glass on a splayed reveal. Iron fans follow the curve of the head. */
export function northLight(r: Raw, heat: number) {
  const g = r.geo;
  const spring = 2.24, width = .91;
  const point = (side: number, step: number, offset: number, z: number) => {
    const radius = 2 * width + offset;
    const t = step * Math.acos(width / radius) / 5;
    return [side * (radius * Math.cos(t) - width), spring + radius * Math.sin(t), z] as [number, number, number];
  };
  detail(g, 1, () => {
    const pane = (x: number, y: number, k: number) => {
      r.mat(y > spring ? 0x65919a : y===0 ? 0x322722 : 0x789598, T.TILE, -heat * k);
      return r.v(x, y, .028, 0, 0, 1, x*.56, y*.56, k);
    };
    r.quad(pane(-width,0,.36),pane(width,0,.36),pane(width,spring,1.15),pane(-width,spring,1.15));
    for (const side of [-1,1]) {
      for (let i=0;i<5;i++) {
        const a = point(side,i,0,0), b = point(side,i+1,0,0);
        const p = pane(a[0],a[1],1-i*.10), q = pane(b[0],b[1],.90-i*.10);
        r.tri(pane(0,spring,1),side>0?p:q,side>0?q:p);
      }
      for (let j=-1;j<5;j++) {
        const at = (i: number, d: number, z: number): [number,number,number] =>
          i < 0 ? [side*(width+d),0,z] : point(side,i,d,z);
        const strip = (a: number, z: number, b: number, depth: number) => {
          const lo = side>0 ? j : j+1, hi = side>0 ? j+1 : j;
          r.flatQuad(at(lo,a,z),at(lo,b,depth),at(hi,b,depth),at(hi,a,z));
        };
        r.mat(0x564f40,T.FREESTONE);
        strip(-.035,.01,.065,.175);
        r.mat(j%2 ? 0xb6a98f : 0xc4b79b,T.FREESTONE);
        strip(.065,.175,.23,.175);
        strip(.23,.175,.29,.004);
      }
    }
    g.box(2.55,.18,.38,{...stone,at:[0,-.06,.112]});
    g.box(1.82,.105,.096,{...iron,at:[0,spring,.074]});
    g.box(.12,3.71,.11,{...iron,at:[0,1.86,.078]});
    g.box(1.87,.129,.12,{...iron,at:[0,.68,.093]});
  });
  detail(g,.45,()=>{
    for (const x of [-.45,.45]) g.box(.053,2.22,.07,{...iron,at:[x,1.11,.071]});
    g.box(1.82,.065,.073,{...iron,at:[0,1.46,.081]});
    for (const side of [-1,1]) {
      for (const i of [1,3]) g.beam([0,spring,.069],point(side,i,0,.069),.058,.058,iron);
      g.box(.36,.15,.29,{...stone,at:[side*1.04,spring,.095]});
    }
  });
}

/** Half-open boards. Paint goes first at the toe and where the boards
 * rub together, leaving the strip tucked under the head rail darkest. */
function leaf(r: Raw, x: number, side: number, width: number, paint: number, tilt: number) {
  const p = (u: number,y: number,d: number,k=1) =>
    r.v(x+side*u*width,y,.115+u*tilt+d,-side*tilt/width,0,1,u*width,y*.76,k);
  const strip = (a: number, b: number, bottom: number, top: number, z: number, k=1) => {
    const l = side>0?a:b, h = side>0?b:a;
    r.quad(p(l,bottom,z,k),p(h,bottom,z,k),p(h,top,z),p(l,top,z));
  };
  r.mat(0x40332a,T.TIMBER);
  strip(0,1,-.7,.7,-.023,.51);
  const edgePoint = (u: number,y: number,d: number): [number,number,number] =>
    [x + side*u*width, y, .115 + u*tilt + d];
  for (const dir of [-1,1]) {
    const a = dir===side ? 1 : 0, b = 1-a, y = -.7*dir;
    r.flatQuad(edgePoint(a,y,0),edgePoint(b,y,0),edgePoint(b,y,-.066),edgePoint(a,y,-.066));
    r.flatQuad(edgePoint(a,y,0),edgePoint(a,y,-.066),edgePoint(a,-y,-.066),edgePoint(a,-y,0));
  }
  const n = Math.ceil(width/.28);
  for (let i=0;i<n;i++) {
    const a=i/n+.006, b=(i+1)/n-.006;
    const edge = (u: number,fade: number) => {
      r.mat(0xb58a57,T.TIMBER);
      const foot = p(u,-.7,0,.44);
      const chip = p(u,-.686+fade,0,.94);
      r.mat(paint,T.TIMBER);
      return [foot,chip,p(u,-.61+fade,0,.72),p(u,.40,0,1.23-i*.07),p(u,.70,0,.43)];
    };
    const l=edge(side>0?a:b,.012*(i%3)), h=edge(side>0?b:a,.056/(i+1));
    for (let j=1;j<l.length;j++) r.quad(l[j-1],h[j-1],h[j],l[j]);
  }
  r.mat(0x423e33,T.METAL);
  for (const y of [-.47,.38]) strip(-.06,.82,y,y+.073,.012,.6);
}

/** A few pixels of glass remain behind the dormer when the fine
 * casement and its bars fall below the mesh detail threshold. */
export function dormerGlass(r: Raw, lit: boolean) {
  detail(r.geo, 3.2, () => {
    r.mat(0x3b4c4f, T.TILE, lit ? -.42 : 0);
    r.flatQuad([-.36,-.40,.022],[.36,-.40,.022],[.36,.40,.022],[-.36,.40,.022]);
  });
}

/** Deep sill, folded leaf and a dark opening behind the existing
 * casement. One silhouette even when the kit's glazing is culled. */
export function workWindow(r: Raw, paint: number, side: number, pair: boolean, lit: boolean) {
  detail(r.geo,1.65,()=>{
    r.mat(0x344141,T.TILE,lit ? -.42 : 0);
    r.flatQuad([-.51,-.64,.038],[.51,-.64,.038],[.51,.64,.038],[-.51,.64,.038]);
    leaf(r,side*.56,side,.49,paint,.092);
    if (pair) leaf(r,-side*.56,-side,.49,paint,.026);
    r.geo.box(pair?2.29:1.72,.12,.24,{...oak,at:[pair?0:side*.23,.76,.052]});
  });
}

export type Service = 'mail' | 'tally' | 'casks' | 'lots' | 'stores';

function stock(g: Geo, kind: Service) {
  if (kind==='casks') {
    // Circular ends of returned kegs in a low cradle.
    for (const x of [-.40,.12]) {
      g.cyl(.232,.243,.12,12,{...oak,at:[x,-.445,.09],rot:[halfPi,0,0]});
      g.torus(.221,.023,4,12,{...iron,at:[x,-.445,.151]});
      g.cyl(.042,.042,.035,6,{...oak,color:0xbb9360,at:[x,-.56,.154],rot:[halfPi,0,0]});
    }
  } else if (kind==='lots') {
    // The smith stacks steel blanks by length.
    for(const [n,y] of [[4,-.59],[3,-.423],[2,-.256]])for(let i=0;i<n;i++){
      g.cyl(.093,.094,.15,6,{...iron,at:[(i-(n-1)/2)*.19,y,.097],
        rot:[halfPi,0,0],color:i%2 ? 0x8a8477:0x6c6c5f});
    }
  } else if (kind==='stores') {
    for (const x of [-.46,.46]) {
      g.box(.45,.19,.057,{...iron,at:[x,-.04,.158]});
      g.torus(.085,.027,4,9,{...worn,at:[x,-.11,.197]});
    }
  } else if (kind==='tally') {
    // A short stack under the rolled blind. Cloth tape and paper labels
    // use the same colours as the parcels being carried across the lane.
    for (const [x,y,w,h] of [[-.43,-.49,.62,.35],[.33,-.53,.72,.265],[-.33,-.18,.49,.25]]) {
      g.box(w,h,.14,{...oak,at:[x,y,.091],color:y<-.5?0xab7043:0xc69b64,grad:.61});
      g.box(.066,h+.006,.155,{...copper,at:[x-w*.23,y,.091]});
      g.box(.15,.083,.012,{at:[x+w*.19,y,.168],color:0xead1a5,layer:T.CANVAS,col:false});
    }
    for(let i=-3;i<=3;i++)g.box(.03,1.36,.04,{...iron,at:[i*.237,0,.207]});
  } else {
    // Polished lip of the letter slot, set into the closed leaves.
    g.box(.89,.185,.041,{...iron,at:[0,.006,.19]});
    g.box(.76,.062,.055,{...worn,at:[0,.033,.212],rot:[.39,0,0]});
  }
}

/** The shutter stands only a handspan proud of the existing foundation.
 * Shallow brackets carry the brow above head height. */
export function serviceHatch(r: Raw, kind: Service) {
  const g=r.geo, closed=kind==='mail' || kind==='stores';
  const paint=kind==='mail' || kind==='casks' ? oxblood : kind==='stores'?0x455765:green;
  const width=closed ? 1.24:.64;
  detail(g,1,()=>{
    r.mat(0x272926,T.TIMBER);
    r.flatQuad([-1.27,-.71,.018],[1.27,-.71,.018],[1.27,.71,.018],[-1.27,.71,.018]);
    if (!closed) {
      r.mat(0x77583c,T.TIMBER);
      r.quad(r.v(-1,-.67,.023,0,0,1,0,0,.16),r.v(1,-.67,.023,0,0,1,1,0,.16),
        r.v(1,.68,.023,0,0,1,1,1,.7),r.v(-1,.68,.023,0,0,1,0,1,.7));
      for (const y of [.25,.39,.53,.67])g.box(2.18,.13,.074,{...oak,at:[0,y,.061],color:0x9e794c,grad:.44});
    }
    for (const side of [-1,1]) {
      g.box(.146,1.56,.181,{...oak,at:[side*1.328,0,.069]});
      leaf(r,side*1.253,-side,width,paint,closed ? .026 : side<0 ? .071 : .037);
    }
    g.box(2.92,.158,.31,{...stone,at:[0,-.77,.073]});
    g.box(2.95,.104,.216,{...oak,at:[0,.746,.077]});
    if (kind==='lots' || kind==='stores') {
      g.box(2.81,.422,.118,{...iron,at:[0,1,.037],color:0x282524});
      for (const y of [.881,1.049])g.box(2.76,.117,.162,{...oak,at:[0,y,.123],rot:[-.36,0,0]});
    } else g.box(2.88,.397,.153,{...oak,at:[0,.988,.072],color:0x3b4a41});
  });
  detail(g,closed ? 1.1 : .68,()=>g.dressed(()=>stock(g,kind)));
  // The sheet-metal drip shades the fascia below it.
  g.box(3.18,.082,.55,{...copper,at:[0,1.245,.213],rot:[.18,0,0]});
  for (const s of [-1,1]) {
    g.beam([s*1.35,.945,.116],[s*1.35,1.18,.42],.087,.08,oak);
    g.box(.106,.39,.05,{...iron,at:[s*1.274,.99,.165]});
  }
}

/** The cooper's block and tackle. Its joist bears on two raking struts
 * in the end truss. The empty sling has been wound clear of the lane. */
export function hoistLoft(r: Raw) {
  const g=r.geo;
  g.group(()=>{
    for (const s of [-1,1]) {
      g.beam([s*3.98,.02,.03],[s*.12,3.68,.03],.17,.16,oak);
      g.beam([s*2.76,0,.03],[s*1.27,1.51,.03],.16,.15,oak);
      g.box(.18,2.63,.21,{...oak,at:[s*1.15,1.19,.04]});
    }
    g.box(3.45,.23,.31,{...oak,at:[0,2.41,.086]});
    g.box(.24,1.31,.2,{...oak,at:[0,3.08,.065]});
  });
  detail(g,1,()=>{
    r.mat(0x2b2822,T.TIMBER);
    r.flatQuad([-1.10,.06,.022],[1.10,.06,.022],[1.10,2.36,.022],[-1.10,2.36,.022]);
    for (const s of [-1,1]) {
      g.box(.29,2.25,.14,{...oak,at:[s*.92,1.16,.096],color:0x43352b});
      for (let i=0;i<3;i++) {
        const x=.985-(i+.5)*.308;
        g.box(.30,2.08,.10,{...oak,at:[s*(x+(s>0 ? .55 : 0)),1.15,s>0 ? .245 : .183],
          color:[0x386760,0x477569,0x427268][i],grad:.5});
      }
      for (const y of [.42,1.87]) {
        g.box(.937,.118,.041,{...iron,at:[s*(s>0?1.07:.52),y,s>0 ? .316 : .254]});
      }
    }
    g.box(2.97,.15,.48,{...oak,at:[0,.065,.154]});
  });
  detail(g,.52,()=>{
    // A bundle of staves rests in the open half.
    for (let i=0;i<5;i++) {
      const x=.145+(i%3)*.145;
      g.cyl(.066,.067,.15,7,{...oak,layer:T.ENDGRAIN,at:[x,.23+Math.floor(i/3)*.145,.15],
        rot:[halfPi,0,0],color:i%2?0xa47948:0xc0915b});
    }
  });
  g.group(()=>{
    g.box(.32,.33,2.1,{...oak,at:[0,2.46,.97]});
    for (const s of [-1,1]) {
      // The sliding doors run between the two projecting bearings.
      g.box(.23,.24,.49,{...oak,at:[s*1.73,1.07,.2]});
      g.beam([s*1.73,1.08,.38],[s*.085,2.38,1.34],.139,.15,iron);
    }
    for (const z of [1.41,1.88])g.box(.35,.36,.12,{...iron,at:[0,2.46,z]});
    g.cyl(.24,.24,.2,12,{...worn,at:[0,2.14,1.68],rot:[0,0,halfPi]});
    for (const s of [-1,1]) {
      g.box(.064,.46,.255,{...iron,at:[s*.123,2.28,1.68]});
      g.beam([0,2.15,1.68+s*.21],[0,1.2,1.68+s*.074],.043,.043,oak);
    }
    g.cyl(.126,.126,.17,8,{...iron,at:[0,1.2,1.68],rot:[0,0,halfPi]});
    g.torus(.114,.038,4,10,{...iron,at:[0,1.01,1.68]});
  });
}

/** Circular drying vent in a gable. Lapped wooden blades
 * narrow toward the head and foot of the cast ring. */
export function gableVent(g: Geo) {
  g.group(()=>{
    for (const s of [-1,1]) {
      g.beam([s*4.17,.01,.042],[s*.09,3.75,.042],.16,.16,oak);
      g.beam([s*2.78,0,.03],[s*1.15,2.58,.03],.17,.13,oak);
    }
    g.box(3.04,.19,.23,{...oak,at:[0,2.5,.04]});
    g.box(.18,1.32,.17,{...oak,at:[0,3.18,.05]});
  });
  detail(g,1.4,()=>{
    const y=1.28;
    g.cyl(.986,1.02,.13,16,{...iron,at:[0,y,.057],rot:[halfPi,0,0],color:0x252826});
    g.torus(.976,.112,5,16,{...copper,at:[0,y,.161]});
    for (let j=-3;j<=3;j++) {
      const offset=j*.22;
      g.box(2*Math.sqrt(.887-offset*offset),.132,.095,
        {...oak,at:[0,y+offset,.174],rot:[-.43,0,0],color:0x9a7551,grad:.46});
    }
    g.box(.092,1.81,.11,{...iron,at:[0,y,.222]});
  });
}

/** North-facing shed light. Its long, shallow slope meets the slates
 * at the head. The gutter and the glazing rails share the lower curb. */
export function roofLight(g: Geo, slope: number) {
  const half=1.94, low=2.28, run=2.5;
  const foot=slope*1.12, head=foot+slope*run+.05;
  g.group(()=>{
    for(const s of [-1,1]){
      g.extrude([[0,foot-.09],[0,low],[-run,head]],.116,
        {...oak,at:[s*half,0,0],rot:[0,-halfPi,0]});
    }
    g.box(half*2,1.32,.14,{...iron,at:[0,low-.666,0],color:0x293536});
    g.box(half*2+.3,.18,.38,{...copper,at:[0,low-1.11,.044]});
    const pitch=Math.atan2(head-low,run);
    g.box(4.38,.123,Math.hypot(run,head-low)+.43,{...copper,at:[0,(head+low)/2,-run/2],rot:[pitch,0,0],grad:.54});
    for (const x of [-1.97,-.66,.66,1.97]) {
      g.beam([x,head+.066,-run],[x,low-.056,.2],.054,.086,{...iron,color:0x797767});
    }
  });
  detail(g,1,()=>{
    for (let i=0;i<5;i++){
      const x=(i-2)*.755;
      g.box(.666,.90,.069,{at:[x,low-.58,.089],layer:T.TILE,col:false,
        color:i%2 ? 0x91b0ae:0x7f9e9d,grad:.29,emit:-[.07,.14,.28,.22,.08][i]});
    }
    g.box(3.86,.064,.071,{...iron,at:[0,low-.353,.147]});
  });
}

/** Stepped cast-iron necking and hollow pots, seated on the existing
 * masonry cap. No change to the smoke source. */
export function potBands(g: Geo) {
  g.group(()=>{
    g.box(1.012,.15,1.012,{...stone,at:[0,-.246,0],color:0x837160});
    g.box(.966,.13,.966,{...iron,at:[0,-.116,0]});
    g.box(1.096,.076,1.096,{...stone,at:[0,.084,0],color:0x746356});
    for (const x of [-.2,.2]) {
      g.cyl(.175,.164,.106,8,{...oak,at:[x,.466,0],color:0x965439});
      g.cyl(.117,.117,.012,8,{...iron,at:[x,.52,0],color:0x241e1a});
    }
  });
}

/** The crate trader's faded striped duck. Bias-cut tabs fold down
 * over a continuous roller. Both sides show the same canvas. */
export function tradeCanvas(r: Raw, width: number) {
  const g=r.geo;
  const cuts=11, pitch=width/cuts;
  g.group(()=>{
    for(let i=0;i<cuts;i++){
      const x=i*pitch-width/2;
      const nodes=[[x,0],[x+pitch,0],[x+pitch,-.21],[x+pitch*.78,-.315],[x+pitch*.22,-.315],[x,-.21]];
      const dye=i%2?0xd8bd8b:0x356764;
      r.mat(dye,T.CANVAS);
      r.flatQuad([x,-.267,.81],[x+pitch,-.267,.81],[x+pitch,.267,-.81],[x,.267,-.81]);
      r.flatQuad([x,.267,-.81],[x+pitch,.267,-.81],[x+pitch,-.267,.81],[x,-.267,.81],.5,.73);
      for (const side of [-1,1]){
        const v=nodes.map(([u,y])=>r.v(u,y-.265,.81,0,0,side,u,y,y===0 ? .61 : 1.08));
        if(side>0)v.reverse();
        for(let j=2;j<v.length;j++)r.tri(v[0],v[j-1],v[j]);
      }
    }
    g.cyl(.056,.056,width+.14,8,{...oak,at:[0,-.274,.78],rot:[0,0,halfPi]});
    for (const side of [-1,1]) {
      const x=side*(width/2-.14);
      g.beam([x,-.79,-1.23],[x,-.29,.77],.061,.072,iron);
      g.beam([x,.22,-.78],[x,-.29,.77],.076,.082,oak);
      g.box(.127,.47,.15,{...iron,at:[x,-.71,-1.23]});
      g.cyl(.092,.092,.125,8,{...worn,at:[side*(width/2+.035),-.274,.78],rot:[0,0,halfPi]});
    }
  });
}
