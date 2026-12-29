import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { roses, salt } from './street-trim.ts';
import { roomPane } from './street-glass.ts';
import { Raw, slab } from './props.ts';

type Point = [number, number, number];
const lime = { color: 0xb6ae96, layer: T.FREESTONE, uvScale: .78, col: false };
const oak = { color: 0x675443, layer: T.TIMBER, uvScale: .66, col: false };
const iron = { color: 0x494a43, layer: T.METAL, uvScale: .7, col: false };
const slate = { color: 0x696c65, layer: T.ROOF, uvScale: .74 };
const strapCopper = { color: 0x547269, layer: T.METAL, col: false };
const ashlar = [0xbab19a, 0xa79e89, 0xb3aa94, 0xac9f88, 0xc0b69c];

/** A slightly battered buttress, dressed in alternating long and short beds.
 * Its upper weathering sheds water away from the joint with the gallery sill. */
function galleryPier(g: Geo, x: number) {
  const beds = [0, .26, .78, 1.14, 1.65, 2.07, 2.49, 2.91, 3.35, 3.60];
  for (let i = 0; i < beds.length - 1; i++) {
    const y = beds[i], h = beds[i + 1] - y;
    const width = (i === 0 ? 1.02 : .87) - .19 * y / 3.6;
    const depth = (i === 0 ? 1.16 : 1.00) - .38 * y / 3.6;
    g.box(width, h - .01, depth, { ...lime, at: [x, y + h / 2, depth / 2 - .31],
      color: ashlar[(i * 3 + (x > 0 ? 0 : 2)) % ashlar.length], bevel: .026, col: true });
  }
  for (const [y, w, d] of [[3.6, .94, .93], [3.76, 1.10, 1.23]]) {
    g.box(w, .17, d, { ...lime, at: [x, y + .085, d / 2 - .31], bevel: .035, col: true });
  }
}

function casement(g: Geo, width: number, columns: number, lit: boolean) {
  const low = 4.46, high = 6.36, step = width / columns;
  g.box(width, high - low, .13, { ...oak, at: [0, (low + high) / 2, -.035], color: 0x39382f });
  for (let i = 0; i < columns; i++) {
    const x = -width / 2 + (i + .5) * step;
    const heat = columns === 6 ? [.14,.57,.93,.89,.59,.28][i] : lit ? .37 : .09;
    g.at(x,(low+high)/2,.041,0,()=>roomPane(new Raw(g),step-.067,high-low-.1,0,heat,
      columns===6?'loft':'side',i));
    g.box(.027, high - low - .12, .033, { ...iron, at: [x, (low + high) / 2, .092] });
  }
  for (let i = 0; i <= columns; i++)
    g.box(i === 0 || i === columns ? .105 : .074, high - low + .06, .17,
      { ...oak, at: [-width / 2 + i * step, (low + high) / 2, .087] });
  for (const y of [low, 5.68, high])
    g.box(width + .12, y === 5.68 ? .075 : .12, .18, { ...oak, at: [0, y, .095] });
  g.box(width, .029, .032, { ...iron, at: [0, 5.04, .092] });
}

/** A glazed oriel for the pattern loft. The two canted returns keep the
 * windows looking down the lane and the square from the same bench. */
function patternLoft(g: Geo) {
  const corners = [[-3.28, .04], [-2.5, 1.02], [2.50, 1.02], [3.28, .04]];
  for (const x of [-2.55, 2.41]) galleryPier(g, x);
  for (const x of [-2.55, -1.3, 0, 1.33, 2.41]) {
    // Joist tails are socketed into the shop wall, with a pegged knee under each cantilever.
    const reach = 1.03;
    g.box(.24, .29, reach + .29, { ...oak, at: [x, 4.03, (reach - .29) / 2] });
    if (Math.abs(x) < 2) g.beam([x, 3.41, -.01], [x, 3.96, .83], .15, .18, oak);
    g.cyl(.039, .039, .26, 8, { ...iron, at: [x, 4.04, .84], rot: [0, 0, Math.PI / 2] });
  }
  const ends: Point[] = corners.map(([x,z]) => [x, 4.19, z]);
  slab(g, ends, [0, -.13, 0], {color: 0x776154, layer: T.TIMBER}, oak);
  for (let i = 0; i < corners.length - 1; i++) {
    const [x1,z1] = corners[i], [x2,z2] = corners[i+1];
    const length = Math.hypot(x2-x1,z2-z1);
    g.at((x1+x2)/2, 0, (z1+z2)/2, -Math.atan2(z2-z1,x2-x1), () => {
      g.colBox(length,2.74,.23,{at:[0,5.30,.025]});
      g.box(length + .08, .34, .30, { ...oak, at: [0, 4.24, .01], bevel: .025 });
      g.box(length + .11, .085, .32, { ...oak, at: [0, 4.43, .07] });
      // The sill sheds rain past a patinated copper apron and an oak bead.
      g.box(length,.155,.034,{...strapCopper,at:[0,4.245,.178]});
      g.box(length+.02,.055,.09,{...oak,at:[0,4.15,.158]});
      g.box(length,.072,.095,{...strapCopper,at:[0,6.47,.17]});
      casement(g, length - .20, i === 1 ? 6 : 2, i !== 0);
      g.box(length + .14, .29, .29, { ...oak, at: [0, 6.54, .025] });
      for (const s of [-1, 1]) {
        g.box(.18, 2.40, .19, { ...oak, at: [s * (length / 2 - .055), 5.38, .06] });
        for (const y of [4.25, 6.49]) g.cyl(.036, .045, .032, 8, { ...iron,
          at: [s * (length / 2 - .055), y, .19], rot: [Math.PI / 2, 0, 0] });
      }
    });
  }
  // One old rose trails down the south cheek. The open corner over the
  // workshop stays bare so the tools in the panes read from the square.
  g.at(-2.41,4.4,1.27,0,()=>roses(new Raw(g),1,1.27,12));
  g.at(-3.01,6.34,.53,-.90,()=>roses(new Raw(g),-1,.83,31));
  // The three planes of the apron run back to the base of the stone lantern.
  // Each hip and the upstand at the tower take a separate length of lead.
  const back = -.88, ridge = 8.39, eave = 6.73;
  const front: Point[] = [[-3.61,eave,.16],[-2.70,eave,1.38],[2.70,eave,1.38],[3.61,eave,.16]];
  const left: Point = [-2.79,ridge,back], right: Point = [2.79,ridge,back];
  slab(g,[front[0], front[1], left],[0,-.13,0],slate,oak);
  slab(g,[front[1],front[2],right,left],[0,-.13,0],slate,oak);
  slab(g,[front[2],front[3],right],[0,-.13,0],slate,oak);
  // Slate cheeks close the two ends where the pitch changes at the tower.
  for (const side of [-1,1]) {
    const hip = side < 0 ? left : right, tip = side < 0 ? front[0] : front[3];
    const foot: Point = [hip[0],eave-.10,back];
    const cheek = side < 0 ? [hip,foot,tip] : [tip,foot,hip];
    slab(g,cheek,[-side*.10,0,0],{color:0x66655b,layer:T.ROOF,uvScale:.79},oak);
    g.beam(tip,hip,.15,.14,oak);
  }
  const pitch = Math.atan2(ridge-eave,front[1][2]-back);
  g.colBox(5.40,.13,Math.hypot(ridge-eave,front[1][2]-back),{
    at:[0,(ridge+eave)/2-.065*Math.cos(pitch),(front[1][2]+back)/2-.065*Math.sin(pitch)],rot:[pitch,0,0],
  });
  for (const [a,b] of [[front[1],left],[front[2],right]]) g.beam(a,b,.10,.10,iron);
  g.box(5.70, .24, .14, { ...iron, at: [0, ridge + .048, back] });
  for (let i=0;i<3;i++) g.beam(front[i],front[i+1],.12,.17,oak);
}

/** The former tracery box starts at 9.36 m. The slates below its east end
 * are only 7 m high. Run its corner masonry down into the workshop walls. */
export function forgeGallery(g: Geo) {
  g.at(-48, 0, 11.4, 0, () => {
    g.box(8.39, 3.28, 5.52, { ...lime, at: [0, 7.8, 0], color: 0xa39e89, col: true });
    g.at(4.195,7.75,0,Math.PI/2,()=>salt(new Raw(g),5.4,2,0xa39e89,T.FREESTONE,.78));
    g.box(8.65, .19, 5.76, { ...lime, at: [0, 9.43, 0], bevel: .028 });
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const x = side * 4.08, z = end * 2.64;
        for (let i = 0; i < 10; i++) {
          const h = .59, y = 7.33 + (i + .5) * h;
          g.box(i % 2 ? .56 : .45, h - .012, i % 2 ? .43 : .61, { ...lime,
            at: [x,y,z], color: ashlar[(i + (side === end ? 0 : 2)) % ashlar.length], bevel: .018 });
        }
      }
      for (const z of [-2.72, 2.72]) g.box(.38, .22, .52, { ...lime, at: [side * 4.17, 13.25,z] });
      g.box(8.64, .20, .23, { ...lime, at: [0, 13.25, side * 2.76], bevel: .028 });
      g.box(.24, .20, 5.76, { ...lime, at: [side * 4.20, 13.25, 0], bevel: .028 });
    }
  });
  g.at(-43, 0, 11.4, Math.PI / 2, () => patternLoft(g));
}
