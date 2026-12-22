import { Rng } from '../core/util.ts';
import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { Raw } from './props.ts';

/** A broken-bond floor of dressed flags. The single structural slab beneath
 * carries the player. Narrow joints and individual edge bevels take the light. */
export function flagFloor(g: Geo, x0: number, x1: number, z0: number, z1: number, y: number, tone: number, gauge = 1.36) {
  const r = new Rng(14013 + z0), raw = new Raw(g);
  const borders = [x0+.64,x0+1.37,x1-1.37,x1-.64];
  const rows = Math.max(1, Math.round((z1-z0)/gauge)), span = gauge*(2.4/1.36);
  for (let row=0; row<rows; row++) {
    const near = z0+(z1-z0)*row/rows+.012, far = z0+(z1-z0)*(row+1)/rows-.012;
    let left = x0;
    while (left<x1-.001) {
      const length = left===x0 && row%2 ? span*.5 : span*r.range(.80,1.14);
      let right = x1-left < length+.60 ? x1 : left+length;
      for (const joint of borders) {
        if (joint > left+.001 && joint < right+.40) { right=joint; break; }
      }
      const x = left+.013, u = right-.013;
      const chip = r.range(.018,.092), relief = r.range(.020,.034);
      const corners = [[x+chip,near],[x,near+chip],[x,far-.04],[x+.04,far],[u-.03,far],[u,far-.03],[u,near+.05],[u-.05,near]];
      const top: number[] = [], edge: number[] = [];
      const offX = r.next(), offZ = r.next(), shade = r.range(.84,1.1);
      const fromEdge=Math.min((left+right)/2-x0,x1-(left+right)/2);
      const border=fromEdge<1.37 || row===0 || row===rows-1;
      raw.mat(border ? (fromEdge<.64 ? 0x918879 : 0x706e67) : tone,T.FREESTONE);
      for (const [px,pz] of corners) {
        const sx=Math.sign(px-(x+u)/2), sz=Math.sign(pz-(near+far)/2);
        const tx=px*.39+offX, tz=pz*.39+offZ;
        top.push(raw.v(px-sx*.009,y+relief,pz-sz*.009,0,1,0,tx,tz,shade));
        edge.push(raw.v(px,y+.002,pz,.3*sx,.87,.3*sz,tx,tz,.74*shade));
      }
      for (let k=1;k<top.length-1;k++) raw.tri(top[0],top[k],top[k+1]);
      for (let k=0;k<top.length;k++){
        const j=(k+1)%top.length;
        raw.quad(top[k],edge[k],edge[j],top[j]);
      }
      left=right;
    }
  }
}
