/** A cambered vane with a darker short web on the trailing half,
 * two narrow edges, a raised shaft and an optional band near the tip. */
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { clamp, smoothstep } from '../../util/noise.ts';
import { feather, tint, V } from './form.ts';
import type { Point } from './form.ts';
import { wing } from './wing.ts';

export function plume(b:MeshBuilder,start:Point,knuckle:Point,tip:Point,r:number,
    base:number,edge:number,signal:number,up:Point,near:boolean,band=false){
  const side=V().subVectors(tip,start).normalize();
  const around=V().crossVectors(side,up).normalize();
  const top=V().crossVectors(around,side).normalize();
  const q=V(),p=V();
  // wet stone greys in the throat. Darken the vane under its neighbour.
  wing(b,1,near?9:5,near?8:5,feather,(t,a)=>{
    const cs=Math.cos(a),sn=Math.sin(a),m=1-t;
    const web=r*(.012+Math.pow(Math.sin(Math.PI*t),.633)*(.687+.578*t));
    const root=.11+.74*Math.pow(t,.762);
    const shaft=Math.pow(1-Math.abs(cs),5);
    q.copy(start).multiplyScalar(m*m).addScaledVector(knuckle,2*t*m).addScaledVector(tip,t*t);
    p.copy(q).addScaledVector(around,cs*web*(cs<0?1.094:.866))
      .addScaledVector(top,(sn*(.086+.123*shaft)-cs*cs*.155)*web);
    const pattern=band?smoothstep(.56,.71,t)*(1-smoothstep(.794,.863,t)):smoothstep(.78,.93,t);
    const strength=clamp(pattern*(band?.944:.741),0,1);
    const color=tint(tint(tint(base,edge,root),signal,strength),0xced8df,shaft*(near?.12:.027));
    return {x:p.x,y:p.y,z:p.z,color,light:(band?.437:.081)*strength,sss:.38,
      ao:clamp(.527+.447*Math.sqrt(t)-Math.max(0,-cs)*.081,.38,.992)};
  });
}
