import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';

const iron = { color: 0x344143, layer: T.METAL, col: false };
const brass = { color: 0xd4a05a, layer: T.BRASS, col: false };
const enamel = { gear: 0x155253, mug: 0x873526, shoe: 0x385744, crate: 0x265563, sword: 0x303f57 };
type Trade = keyof typeof enamel;
type Outline = [number, number][];

// Through-cut relief gives the same contrast on both approaches, with no back-face copy.
function badge(g: Geo, icon: Trade) {
  const ivory = { color: 0xffedbb, layer: T.FLAT, emit: .34, col: false };
  function stamp(shape: Outline, ...holes: Outline[]) {
    g.extrude(shape, .164, { ...ivory, holes });
  }
  switch (icon) {
    case 'gear':
      g.rotateZ(-.88);
      stamp([[-.062,.112],[-.137,.17],[-.17,.27],[-.144,.36],[-.078,.41],[-.078,.26],
        [0,.223],[.078,.26],[.078,.41],[.144,.36],[.17,.27],[.137,.17],[.062,.112],
        [.071,-.247],[.114,-.306],[.114,-.384],[.058,-.443],[-.058,-.443],
        [-.114,-.384],[-.114,-.306],[-.071,-.247]],
        [[-.052,-.32],[0,-.29],[.052,-.32],[.052,-.376],[0,-.406],[-.052,-.376]]);
      break;
    case 'sword':
      g.rotateZ(-.84);
      stamp([[0,.49],[.085,.34],[.085,-.145],[.216,-.113],[.216,-.187],[.045,-.226],
        [.045,-.349],[.082,-.397],[0,-.474],[-.082,-.397],[-.045,-.349],[-.045,-.226],
        [-.216,-.187],[-.216,-.113],[-.085,-.145],[-.085,.34]]);
      break;
    case 'mug':
      stamp([[-.294,.13],[.128,.13],[.128,.085],[.29,.085],[.352,.024],[.352,-.14],
        [.29,-.206],[.128,-.206],[.128,-.26],[.166,-.31],[-.332,-.31],[-.294,-.26]],
        [[.128,.004],[.256,.004],[.256,-.12],[.128,-.12]]);
      stamp([[-.323,.169],[-.33,.233],[-.284,.28],[-.18,.28],[-.104,.341],[-.01,.341],
        [.052,.278],[.124,.278],[.165,.233],[.157,.169]]);
      break;
    case 'shoe':
      stamp([[-.355,.303],[-.154,.303],[-.154,.227],[-.19,.227],[-.193,.004],
        [-.12,-.13],[0,-.175],[.12,-.13],[.193,.004],[.19,.227],[.154,.227],[.154,.303],
        [.355,.303],[.355,.227],[.322,.227],[.343,-.034],[.244,-.228],[.114,-.312],
        [-.114,-.312],[-.244,-.228],[-.343,-.034],[-.322,.227],[-.355,.227]]);
      break;
    case 'crate':
      stamp([[-.34,.307],[.34,.307],[.34,-.307],[-.34,-.307]],
        [[-.164,.227],[.164,.227],[0,.065]],[[.164,-.227],[-.164,-.227],[0,-.065]],
        [[-.256,.169],[-.256,-.169],[-.08,0]],[[.256,.169],[.256,-.169],[.08,0]]);
  }
}

/** Wall at x=0, broad faces towards both ends of the street. Keep the entire sign in one LOD. */
export function tradeBoard(g: Geo, icon: Trade, scale = 1) {
  // A longer stay sets the tankard out beyond the first lamp on the tavern pavement.
  const reach = icon === 'mug' ? .56 : 0;
  g.push().scale(scale);
  g.group(() => {
    g.box(.115,.51,.16,{ ...iron, at: [0,.127,0] });
    g.beam([0,.32,0],[.55+reach,.005,0],.045,.054,iron);
    g.box(1.46+reach,.073,.082,{ ...iron, at: [.73+reach/2,0,0] });
    g.translate(reach,0,0);
    g.ico(.079,0,{ ...brass, at: [1.46,0,0], flat: true });
    for (const x of [.44,1.16]) g.box(.041,.205,.055,{ ...brass, at: [x,-.126,0] });
    g.translate(.8,-.643,0);
    const plate: Outline = [[-.59,.279],[-.46,.434],[.46,.434],[.59,.279],
      [.59,-.279],[.46,-.434],[-.46,-.434],[-.59,-.279]];
    g.extrude(plate,.098,brass);
    g.extrude(plate.map(([x,y]) => [x*.921,y*.896]),.126,{ color: enamel[icon], layer: T.FLAT, col: false });
    badge(g,icon);
  });
  g.pop();
}

/** Forged swan neck with a bronze stay. The crown is centred on the existing post top. */
export function streetCrown(g: Geo, top: number, arms: number[]) {
  g.push().translate(0,top,0);
  g.group(() => {
    g.cyl(.074,.091,.24,6,{ ...iron, at: [0,.03,0], open: true });
    g.cyl(.076,.107,.062,6,{ ...brass, at: [0,.12,0], open: true });
    g.cyl(0,.076,.184,6,{ ...brass, at: [0,.242,0], open: true });
    for (const side of arms) {
      g.push().rotateY(side < 0 ? Math.PI : 0);
      g.tube([[0,.067,0],[.22,.206,0],[.46,.226,0],[.62,.095,0],[.62,.018,0]],.046,4,{ ...iron, div: 6 });
      g.tube([[0,-.29,0],[.165,-.105,0],[.23,.082,0],[.378,.218,0]],.026,4,{ ...brass, div: 4 });
      g.translate(.62,-.30,0);
      // Bell, drip edge, six opal panes and a tapered brass shoe. Negative emission
      // follows the same dusk curve as the house windows, leaving daylight glass unlit.
      g.cyl(.044,.228,.14,6,{ ...iron, at: [0,.265,0] });
      g.cyl(.232,.182,.038,6,{ ...brass, at: [0,.178,0], open: true });
      g.cyl(.186,.131,.392,6,{ color: 0xadc9c4, layer: T.FLAT, grad: .53, emit: -1.32, open: true, col: false });
      for (let i = 0; i < 3; i++) {
        g.beam([0,.185,.187],[0,-.185,.132],.024,.023,iron);
        g.rotateY(2*Math.PI/3);
      }
      g.cyl(.159,.065,.075,6,{ ...brass, at: [0,-.217,0] });
      g.cyl(.067,0,.105,6,{ ...iron, at: [0,-.302,0], open: true });
      g.pop();
    }
  });
  g.pop();
}
