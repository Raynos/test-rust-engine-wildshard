/** From the first two spans of the east wharf the lower silk birds
 * form a shallow arc to starboard, away from the Eastgate ferry.
 * The three higher birds are a second row across the wind. */
import type { Vector3 } from 'three';
import { rangeMark } from './practiceBird.ts';
import { C } from '../kit.ts';
import type { Zone } from '../zone.ts';

export const PRACTICE_HEADING=.896;
export const PRACTICE_RISE=.321;

export function chalkMark(dock:Vector3){
  const p=dock.clone();
  p.x+=4.22;
  p.z+=.616;
  p.y-=.05;
  return p;
}

export function layOutKites(z:Zone){
  const mark=chalkMark(z.h.sites.pos('kitewick_dock')!);
  rangeMark(z.kit('kitewick').at(mark.x,mark.y,mark.z,PRACTICE_HEADING));
  const pins=[
    [1.227,18.2,6.87,C.red,0xffedc5],
    [.859,21.2,9.08,C.teal,0xffbd34],
    [.548,18.4,6.55,C.plum,0xffac93],
    [1.065,29.1,16.64,C.mustard,C.red],
    [.714,30.8,17.38,C.sky,0xfff0d8],
    [.412,28.2,13.61,C.rose,C.teal]
  ];
  for(const [a,r,h,cloth,trim] of pins){
    const p=mark.clone();
    p.x+=r*Math.sin(a);
    p.z+=r*Math.cos(a);
    p.y+=h;
    z.kiteTarget(p,cloth,trim,a+Math.PI);
  }
}
