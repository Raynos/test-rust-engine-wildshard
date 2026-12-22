import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { P, V } from './craft.ts';

/** Hand-lettered capitals for the yard and quartermasters. Each path
 * is a list of (x,y) pairs in a six-by-nine-unit em, baseline y zero. */
const alphabet: Record<string, string> = {
  A: '003960 1555',
  B: '00094968664505 4564614000',
  C: '6859190801105061',
  D: '00094967624000',
  E: '69090060 0444',
  F: '690900 0454',
  G: '68591908011050616434',
  H: '0009 6069 0565',
  I: '0020 1019 0929',
  J: '196961501002',
  K: '0009 0569 2460',
  L: '090060',
  M: '0009346960',
  N: '00096069',
  O: '195968615010010819',
  P: '00095968655404',
  Q: '195968625010010819 3360',
  R: '00095968655404 3460',
  S: '685919080615546361501001',
  T: '0969 3930',
  U: '090110506169',
  V: '093069',
  W: '0910345069',
  X: '0960 0069',
  Y: '093569 3530',
  Z: '09690060',
  '’': '2916',
  '0': '195968615010010819 1168',
  '1': '073930 1050',
  '2': '0719596867540060',
  '3': '095968565445 4564615000',
  '4': '5059090464',
  '5': '6909055564615001',
  '6': '5859190701105061635404',
  '7': '096920',
  '8': '195968665415080819 145464615010010314',
  '9': '605905145546685919080615',
};

const advance = (s: string) => s === 'I' || s === '’' ? 5 : s === ' ' ? 4 : 9;

/** Centered, facing +Z. Use flat brush strokes for small print and a
 * relief for a shop's main hanging sign. */
export function caption(b: MeshBuilder, word: string, h: number, maxWidth: number,
  paint: Paint = { color: P.ivory }, raised = false): void {
  const run = [...word].reduce((n, c) => n + advance(c), -3);
  const sy = h / 9, sx = Math.min(sy, maxWidth / run);
  let x = -sx * run / 2;
  for (const c of word) {
    if (alphabet[c]) for (const path of alphabet[c].split(' ')) {
      for (let i = 0; i < path.length - 2; i += 2) {
        const ax = x + sx * Number(path[i]), ay = sy * (Number(path[i + 1]) - 4.5);
        const dx = x + sx * Number(path[i + 2]) - ax, dy = sy * (Number(path[i + 3]) - 4.5) - ay;
        const length = Math.hypot(dx, dy);
        if (!length) continue;
        const width = Math.min(sx * 1.831, sy * 1.523);
        b.push().translate(ax + dx / 2, ay + dy / 2, 0).rotateZ(Math.atan2(dy, dx));
        const l = length * 0.5 + width * 0.309, w = width * 0.5;
        if (raised) b.box(2 * l, 2 * w, width * 0.575, paint);
        else b.quad(V(-l, -w, 0), V(l, -w, 0), V(l, w, 0), V(-l, w, 0), paint);
        b.pop();
      }
    }
    x += sx * advance(c);
  }
}
