import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';

const wood = { color: 0x59452f, layer: T.TIMBER, col: false };
const iron = { color: 0x36393b, layer: T.METAL, col: false };
const paint = { ...wood, color: 0x3f645b };
const bronze = { color: 0xb18a51, layer: T.BRASS, col: false };
const stone = { color: 0xada390, layer: T.FREESTONE, col: false };
const pi = Math.PI;

/** The tavern doors stand forward of the projecting masonry base. A
 * pair of high transoms picks up the warm colour of the inn windows. */
export function saloon(g: Geo) {
  g.group(()=>{
    g.box(2.25,2.23,.203,{...wood,at:[0,1.25,.085]});
    g.box(2.48,.17,.31,{...paint,at:[0,2.33,.118]});
    g.box(2.55,.066,.37,{...wood,at:[0,2.44,.146],color:0x916f49});
    g.box(2.6,.14,.60,{...stone,at:[0,.07,.3]});
    for (const side of [-1,1]) {
      const x=side*.471;
      g.box(.919,2.10,.113,{...wood,at:[x,1.19,.164],color:0x854526,grad:.44});
      g.box(.163,2.12,.302,{...paint,at:[side*1.036,1.20,.096]});
      g.box(.208,.38,.346,{...stone,at:[side*1.037,.33,.121],grad:.58});
      g.box(.237,.12,.35,{...wood,at:[side*1.037,2.19,.118]});
      for (const dir of [-1,1])g.box(.098,2.09,.055,{...wood,at:[x+dir*.395,1.19,.231]});
      for (const y of [.286,1.23,2.15])g.box(.82,.112,.06,{...wood,at:[x,y,.239]});
      g.box(.68,.703,.02,{at:[x,1.69,.236],layer:T.TILE,color:0x9d7752,grad:.52,emit:-.35,col:false});
      g.box(.042,.74,.035,{...wood,at:[x,1.688,.255]});
      g.box(.714,.047,.037,{...wood,at:[x,1.822,.255]});
    }
  });
  // Footplates take boot marks. The ring pulls catch a thread of light.
  for (const s of [-1,1]) {
    g.box(.903,.14,.062,{...iron,at:[s*.47,.209,.24],grad:.4});
    for (const y of [.39,1.19])g.box(.56,.083,.057,{...iron,at:[s*.684,y,.26]});
    g.box(.12,.28,.04,{...iron,at:[s*.167,1.078,.245]});
    g.torus(.083,.021,4,10,{...bronze,at:[s*.167,1.05,.287]});
    g.cyl(.042,.042,.071,6,{...bronze,at:[s*.167,1.131,.27],rot:[pi/2,0,0]});
  }
}

/** Fitted joinery below a row of casements. Keep the rail behind the
 * paving furniture, no deeper than the course it stands on. */
export function kickRail(g: Geo, span: number, panels: number) {
  const step = span/panels;
  g.group(()=>{
    g.box(span,.38,.105,{...paint,at:[0,.7,.063],grad:.36});
    g.box(span+.10,.087,.193,{...wood,at:[0,.93,.083]});
    g.box(span+.064,.041,.17,{...wood,at:[0,.863,.084],color:0x99784b});
    for(let i=0;i<=panels;i++)g.box(.096,.325,.165,{...wood,at:[i*step-span/2,.71,.057]});
  });
}

/** A replaceable bumper where carts back up against the cooperage.
 * Two iron dogs protect the ends, leaving the rubbed face of the oak bare. */
export function cartBuffer(g: Geo) {
  g.group(()=>{
    g.box(4.79,.27,.144,{...wood,at:[0,1.08,.084],color:0x886342,grad:.38});
    g.box(4.68,.058,.147,{...wood,at:[0,1.15,.09],color:0xb18958});
    for (const side of [-1,1]) {
      const x = side*2.07;
      g.box(.32,.89,.119,{...wood,at:[x,1.00,.037]});
      g.box(.235,.346,.181,{...iron,at:[x,1.084,.087],grad:.54});
      g.box(.353,.109,.165,{...iron,at:[x,1.414,.04]});
    }
  });
}

/** Air grille above the coaling chute. Inset cast slats and a raised
 * lintel keep this quiet behind the workers crossing the street. */
export function coalGrate(g: Geo) {
  g.group(()=>{
    g.box(1.57,.72,.12,{...iron,at:[0,.97,.054],color:0x2c2825});
    for (const x of [-.806,.806])g.box(.146,.76,.204,{...stone,at:[x,.982,.056],color:0x847361});
    g.box(1.91,.171,.26,{...stone,at:[0,1.404,.087]});
    for(let i=-4;i<=4;i++)g.box(.069,.70,.077,{...iron,at:[i*.164,.96,.129],color:0x535049,grad:.48});
    g.box(1.51,.087,.073,{...iron,at:[0,1.02,.14]});
  });
}

/** Iron scupper and rain leader. The two bends put the shoe over the
 * existing plinth without passing through the slates or the wall. */
export function drain(g: Geo, lip: number, height: number, foot: number) {
  const neck=height-.33;
  const pipe={...iron,color:0x47544e};
  g.group(()=>{
    g.cyl(.225,.108,.346,8,{...pipe,at:[0,height-.144,lip]});
    g.cyl(.237,.238,.067,8,{...bronze,at:[0,height-.03,lip],open:true});
    g.beam([0,neck+.06,lip],[0,neck-.39,.101],.136,.142,pipe);
    g.box(.136,neck-foot-.46,.141,{...pipe,at:[0,(neck+foot)/2-.09,.101]});
    g.beam([0,foot+.19,.101],[0,foot,.214],.136,.142,pipe);
  });
  for(const y of [foot+.28,neck-.51,(neck+foot)/2]){
    g.cyl(.102,.102,.103,8,{...iron,at:[0,y,.10]});
    g.box(.3,.082,.12,{...iron,at:[0,y,.043]});
  }
}
