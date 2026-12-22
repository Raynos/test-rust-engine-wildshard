import { POI } from './zone.ts';

// Seat numbers run along the arc. Work in each sitter's own frame, with
// local +Z towards the Sleeper. The sixth seat has collapsed.
export function listenerSeat(i:number){
  const c=POI.listeners,t=POI.the_sleeper;
  const face=Math.atan2(t.x-c.x,t.z-c.z);
  const off=(i-3)*.33,d=15+Math.abs(i-3)*1.2;
  const x=c.x-Math.sin(face+off)*d+Math.sin(face)*6;
  const z=c.z-Math.cos(face+off)*d+Math.cos(face)*6;
  const h=9+(i%3)*1.6+(i===3?3:0);
  return {x,z,h,yaw:face+off*.5,fallen:i===5};
}

// The crown speaks down the face to a cup just beyond the hands.
export function listenerVoice(i:number,y:number){
  const seat=listenerSeat(i);
  const {x,z,h,yaw}=seat;
  const axis=(dy:number,dz:number)=>({x:x+Math.sin(yaw)*dz,y:y+dy,z:z+Math.cos(yaw)*dz});
  return {eye:axis(2.9+h*.55,1.146),cup:axis(2.3,2.56)};
}
