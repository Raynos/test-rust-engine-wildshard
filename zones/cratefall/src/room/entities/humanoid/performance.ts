import * as THREE from 'three';
import type { Pose } from './anim.ts';
import { basisYZ } from './ik.ts';
import type { RecitalPose } from '../../../cuts/types.ts';
import type { Lead } from './types.ts';

// Shoulder line, supporting hip and resting feet. Hands are in chest space,
// feet are in body space. The same stance carries through a listening pause.
interface Bearing {
  span: number; lead: number; weight: number; twist: number; stoop: number;
  cant: number; emphasis: number;
}
export const BEARING: Record<Lead, Bearing> = {
  odell: { span:.143, lead: .052, weight:-.019, twist: .16, stoop: .087, cant:-.041, emphasis:.74 },
  ines:  { span:.117, lead:-.098, weight: .025, twist:-.24, stoop: .021, cant: .084, emphasis:.94 },
  brask: { span:.192, lead: .112, weight: .014, twist:-.18, stoop:-.054, cant:-.014, emphasis:.48 },
  pim:   { span:.126, lead: .084, weight:-.024, twist: .24, stoop: .111, cant: .116, emphasis:1.3 },
  voss:  { span:.218, lead:-.042, weight: .008, twist: .06, stoop: .034, cant:-.025, emphasis:.56 },
  wren:  { span:.108, lead: .113, weight:-.031, twist:-.31, stoop:-.024, cant:-.101, emphasis:.91 },
  tally: { span:.101, lead:-.033, weight: .012, twist:-.075, stoop: .146, cant: .042, emphasis:1.15 },
  marlo: { span:.181, lead:-.129, weight: .025, twist: .32, stoop: .067, cant: .068, emphasis:.78 },
  ilse:  { span:.121, lead: .073, weight: .027, twist: .18, stoop:-.031, cant:-.078, emphasis:.63 },
};

const euler = new THREE.Euler(), q = new THREE.Quaternion();
const p = new THREE.Vector3(), thumb = new THREE.Vector3(), fingers = new THREE.Vector3();
const L = 0, R = 1;
const beat = (x: number) => .5 - .5*Math.cos(x);
const tau = 2*Math.PI;

export function bearing(P: Pose, lead: Lead, time: number) {
  const a = BEARING[lead];
  P.hipsPos.x += a.weight;
  P.hipsPos.y -= .009 + a.span*.048;
  P.hipsQ.multiply(q.setFromEuler(euler.set(0,a.twist*.6,-a.weight*.8)));
  P.chestQ.multiply(q.setFromEuler(euler.set(a.stoop,a.twist*.4,a.weight)));
  P.headQ.multiply(q.setFromEuler(euler.set(-a.stoop*.67,-a.twist*.91,a.cant*.55)));
  for (let s = 0; s < 2; s++) {
    const k = s === L ? 1 : -1;
    P.footPos[s].set(k*a.span,.1,k*a.lead);
    P.footQ[s].setFromAxisAngle(thumb.set(0,1,0),a.twist*.47+k*(.08+a.span*.55));
    P.knee[s].x = k*a.span*1.7 + a.twist*.58;
    P.handPos[s].x += k*(a.span-.125)*.85;
  }
  // Rest the hands away from the tools they have to clear. Keep both
  // wrists alive in the pause before an answer.
  const breath = .007*Math.sin(time*1.8);
  switch (lead) {
    case 'odell':
      P.chestQ.multiply(q.setFromEuler(euler.set(0,0,-.127)));
      wrist(P,L,1,.181,-.026+breath,.238, .1,.94,.25, -.84,.24,.39); break;
    case 'ines':
      P.hipsPos.z -= .04;
      P.chestQ.multiply(q.setFromEuler(euler.set(-.063,0,0)));
      wrist(P,L,1,.31,-.167,.155, .1,.95,.2, -.25,-.38,.82);
      wrist(P,R,1,-.162,-.096+breath,.224, -.42,.84,.1, .89,.38,.13); break;
    case 'brask':
      wrist(P,L,1,.3,-.217,-.075, .13,.21,1, -.64,-.74,.09);
      wrist(P,R,1,-.3,-.217,-.075, -.13,.21,1, .64,-.74,.09); break;
    case 'pim': wrist(P,R,1,-.211,-.225,.106, -.16,.72,.64, .41,-.63,.6); break;
    case 'voss':
      wrist(P,L,1,.264,-.214,.19, .4,.84,.21, -.77,-.4,.39);
      wrist(P,R,1,-.264,-.214,.19, -.4,.84,.21, .77,-.4,.39); break;
    case 'wren': wrist(P,L,1,.193,-.269,.087, .24,.55,.84, -.44,-.72,.6); break;
    case 'tally':
      P.spineQ.multiply(q.setFromEuler(euler.set(.068,0,0)));
      P.headQ.multiply(q.setFromEuler(euler.set(-.135,0,0)));
      wrist(P,L,1,.113,-.176+breath,.244, 1,.4,.31, -.55,.21,.86);
      wrist(P,R,1,-.062,-.105+breath,.243, -.25,.85,.05, .9,.2,.36);
      P.elbow[L].x = .36; P.elbow[R].x = -.54; break;
    case 'marlo': wrist(P,L,1,.264,-.053+breath,.206, .3,1,.06, -.6,.61,.5); break;
    case 'ilse': wrist(P,R,1,-.216,.009+breath,.165, -.12,.87,.36, .62,.65,.4); break;
  }
}

function wrist(P: Pose, s: number, k: number, x: number, y: number, z: number,
               tx: number, ty: number, tz: number, fx: number, fy: number, fz: number) {
  P.handPos[s].lerp(p.set(x,y,z),k);
  basisYZ(q,thumb.set(tx,ty,tz),fingers.set(fx,fy,fz));
  P.handQ[s].slerp(q,k);
  P.elbow[s].lerp(p.set(s === L ? .8 : -.8,-.86,-.42),k);
}

/** In a live conversation the final mark carries into the choice. These
 * offsets ride the chest, so the same hands work from either approach. */
function converse(P: Pose, lead: Lead, cue: NonNullable<RecitalPose['recital']>) {
  const { lift, reach, pressure, turnPalm } = cue;
  switch (lead) {
    case 'odell':
      P.chestQ.multiply(q.setFromEuler(euler.set(.047*reach,-.16*reach,.04*pressure)));
      P.headQ.multiply(q.setFromEuler(euler.set(-.04*lift,0,-.098*pressure)));
      // Hold the other elbow down as the weight goes into the order.
      wrist(P,R,Math.min(1,1.58*lift),-.156-.082*reach,.088+.122*lift-.05*reach,.275+.154*reach,
        -.35,.89,-.26, .91-.76*reach,.38,.33+.63*reach);
      // "Wait." Stop the hand edge-on, then turn the palm out.
      wrist(P,R,turnPalm,-.224,.182,.36, .91,-.3,.07, .18,.96,.14);
      break;
    case 'ines':
      P.chestQ.multiply(q.setFromEuler(euler.set(-.038*reach,-.025*reach,-.04*pressure)));
      P.headQ.multiply(q.setFromEuler(euler.set(-.035*reach,0,.086*pressure)));
      wrist(P,R,lift,-.131,.157,.31, .35,.32,-.85, .21,.89,.39);
      wrist(P,L,lift,.079+.11*reach,.157+.044*reach,.305+.02*reach,
        -.35,.32,-.85, -.2,.89,.39);
      break;
    case 'tally':
      P.headQ.multiply(q.setFromEuler(euler.set(-.018,0,.11*reach-.07*pressure)));
      wrist(P,L,lift,.097,.112,.335, .84,.05,.69, -.68,.1,.77);
      wrist(P,R,lift,-.018+.055*reach,.347-.099*pressure,.313-.01*reach,
        -.46,.045,.86, .60,-.72,.36);
      // Raise the counting elbow before the finger descends, so the
      // wrist can stay in line with the forearm. "Zero" opens both hands.
      P.elbow[L].x = .36;
      P.elbow[R].lerp(p.set(-.78,-.18,-.21),lift);
      wrist(P,L,turnPalm,.157,.122,.342, .88,.07,.52, -.32,.23,.89);
      wrist(P,R,turnPalm,-.159,.138,.327, -.86,.14,.52, .32,.24,.89);
      break;
  }
}

/** Motions cross the loop boundary continuously. The listener stays in
 * their own stance while the dialogue system eases the hands down. */
export function delivery(P: Pose, lead: Lead, hp: RecitalPose, k: number) {
  if (hp.recital) return converse(P,lead,hp.recital);
  const c = tau*hp.actionT, a = beat(c), b = beat(c*2-.6);
  const stroke = a*a, lift = k*stroke;
  const style = BEARING[lead];
  P.chestQ.multiply(q.setFromEuler(euler.set(.063*lift,-style.twist*lift,.024*k*Math.sin(c))));
  P.headQ.multiply(q.setFromEuler(euler.set(.075*(b-.5)*k*style.emphasis,0,style.cant*(1-lift))));
  switch (lead) {
    case 'odell': // From the watch chain to an invitation, palm up.
      wrist(P,R,k,-.17-.15*a,-.123+.21*stroke,.266+.127*a, -.93,.25,.12, .27,.19,1);
      wrist(P,L,k,.19,-.102+.035*b,.223, .22,.93,.12, -.88,.18,.36); break;
    case 'ines': // Bracket a measurement. The second hand corrects it.
      wrist(P,L,k,.093+.159*a,.055+.06*b,.338, 0,.93,.14, -.18,.11,1);
      wrist(P,R,k,-.096-.079*a,-.017+.09*a,.364, 0,.91,.32, .19,-.2,1); break;
    case 'brask': // A clipped order, from the breast out along the road.
      wrist(P,R,k,-.101-.129*stroke,.103+.06*b,.237+.267*stroke, -.16,1,.07, .71*(1-stroke),.105, .4+.6*stroke); break;
    case 'pim': // Tilt the gauge into view, tap it twice.
      wrist(P,L,k,.133,.017+.074*a,.305, .01,.9,.26, -.79,.44,.27);
      wrist(P,R,k,-.098-.045*b,.117+.074*a+.073*b,.333, -.21,.84,.4, .93,-.49,.03); break;
    case 'voss': // A hammer fist above the broad anvil of the other palm.
      wrist(P,L,k,.076,-.076-.023*b,.339, .62,0,.8, -.87,.12,.45);
      wrist(P,R,k,-.097,.057+.163*stroke,.341, 0,.85,.48, .73,-.41,.4); break;
    case 'wren': // Settle a skittish horse with a low, slow sweeping palm.
      wrist(P,L,k,.18+.187*a,.112-.225*stroke,.33+.062*b, -1,.1,.21, .07,-.25,1);
      wrist(P,R,k,-.19,-.067+.045*b,.219, -.57,.81,.1, .89,.5,.17); break;
    case 'tally': { // Three counts across the left palm.
      const tick = beat(3*c);
      wrist(P,L,k,.088,-.029,.308, .84,.05,.69, -.68,.1,.77);
      wrist(P,R,k,-.108+.093*a,.083+.089*tick,.349, -.64,.42,.67, .66,-.73,.12); break;
    }
    case 'marlo': // Pull an imaginary line, keeping hold of the hawser.
      wrist(P,R,k,-.355+.192*a,.179-.273*a,.364-.153*a, -.45,.83,.36, .39,.1,1); break;
    case 'ilse': // Trace a horizontal sight line, then show its error.
      wrist(P,L,k,.106+.253*a,.183+.095*stroke,.393, -.96,.17,.3, -.19,.018,1); break;
  }
}

export function fingerCurl(lead: Lead, side: number, t: number, cue?: RecitalPose['recital']) {
  const left = side === L;
  switch (lead) {
    case 'odell':
      if (left) return .58;
      return cue ? .25 + .53*cue.pressure - .17*cue.turnPalm : .33-.22*beat(t*tau);
    case 'ines': return cue ? .26 + .48*cue.pressure : .17;
    case 'brask': return left ? .62 : .76;
    case 'pim': return left ? .51 : .65;
    case 'voss': return left ? .25 : .93;
    case 'wren': return left ? .092 : .36;
    case 'tally': {
      const curl = left ? .19 : .74;
      return cue ? curl + (.1-curl)*cue.turnPalm : curl;
    }
    case 'marlo': return left ? .86 : .44+.46*beat(t*tau);
    case 'ilse': return left ? .33 : .68;
  }
}
