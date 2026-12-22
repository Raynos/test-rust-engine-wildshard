import * as THREE from 'three';
import { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { worldMat } from '../gfx/material.ts';
import { TAU } from '../core/util.ts';

const iron=0x4b4d46, bronze=0xa3895d, copper=0xa16a49, enamel=0x697c72, porcelain=0xb6ada0;
const sleeve={color:iron,layer:T.METAL,col:'none'} as const;
const brass={color:bronze,layer:T.BRASS,col:'none'} as const;
const pivotX=.92, pivotY=7.22, pivotZ=-1.26;
export const SWITCH_REST=-1.22, SWITCH_LIVE=.71;

/** A floor-standing oil switch. The signal faces the centre aisle and the bands are read from either side. */
export function overloadSwitch(g:Geo) {
  g.cyl(2.78,3.2,.68,16,{at:[0,.34,0],color:0xa39783,layer:T.FREESTONE,uvScale:.46,col:true});
  g.cyl(2.72,2.85,.16,16,{at:[0,.76,0],color:0x817868,layer:T.FREESTONE,col:'none'});
  g.cyl(1.70,1.82,.28,12,{at:[0,.97,0],...sleeve});
  g.lathe([[1.36,1.10],[1.54,1.28],[1.57,1.48],[1.53,2.87],[1.43,3.20],[1.11,3.39]],20,{color:enamel,layer:T.METAL,uvScale:.41,col:'none'});
  g.colCyl(1.51,6.62,{at:[0,4.12,0]});
  for(const y of [1.34,2.83,3.16])g.cyl(1.575,1.575,.085,20,{at:[0,y,0],...sleeve});
  for(let i=0;i<10;i++){
    const a=i*TAU/10;
    g.cyl(.086,.10,.081,6,{at:[1.67*Math.sin(a),1.15,1.67*Math.cos(a)],...brass});
  }
  g.cyl(.61,.75,3.61,16,{at:[0,5.10,0],...sleeve});
  for(const x of [-.83,.83]){
    // The copper feed passes through the porcelain bushings and into both terminals.
    g.cyl(.14,.14,3.45,10,{at:[x,4.89,0],color:copper,layer:T.METAL,col:'none'});
    g.cyl(.43,.49,.22,12,{at:[x,3.44,0],...brass});
    for(let i=0;i<6;i++){
      const y=3.61+i*.40;
      g.lathe([[.21,y],[.34,y+.03],[.44,y+.11],[.45,y+.16],[.24,y+.23],[.19,y+.38]],12,
        {color:porcelain,layer:T.FLAT,col:'none'});
    }
    g.cyl(.30,.31,.26,10,{at:[x,6.12,0],...brass});
    g.tube([[x,6.18,0],[x,6.48,0],[x*.79,6.68,0],[x*.48,6.75,0]],.10,7,{color:copper,layer:T.METAL,col:'none'});
  }
  g.box(2.34,.42,1.9,{at:[0,6.94,0],...sleeve});
  g.box(.48,.58,.51,{at:[pivotX,pivotY,-.98],...sleeve});
  g.cyl(.24,.24,.54,12,{at:[pivotX,pivotY,-1.20],rot:[Math.PI/2,0,0],...brass});
  // The outwardly flared cap and the sill bear on the lantern's four glazing bars.
  g.cyl(.42,.68,1.53,12,{at:[0,7.88,0],...sleeve});
  g.cyl(1.0,.76,.19,12,{at:[0,8.70,0],...brass});
  for(let i=0;i<6;i++){
    const a=i*TAU/6;
    g.cyl(.059,.065,1.32,6,{at:[.88*Math.sin(a),9.40,.88*Math.cos(a)],...sleeve});
  }
  g.cyl(.45,1.06,.48,12,{at:[0,10.20,0],...sleeve});
  g.cyl(.22,.40,.20,10,{at:[0,10.53,0],...brass});
  // The low-level operating lever is reachable from the centre-facing side of the plinth.
  g.box(.72,.68,.23,{at:[0,2.14,-1.52],...sleeve});
  g.beam([0,1.98,-1.68],[0,2.49,-1.91],.094,.11,brass);
  g.cyl(.083,.083,.52,8,{at:[0,2.49,-1.91],rot:[0,0,Math.PI/2],color:0x6d5140,layer:T.TIMBER,col:'none'});
}

export function switchSignal(parent:THREE.Object3D,x:number,y:number,z:number,yaw:number){
  const root=new THREE.Group(); root.position.set(x,y,z);root.rotation.y=yaw;parent.add(root);
  const g=new Geo();
  g.extrude([[-.99,-.18],[.23,-.19],[2.91,-.27],[3.33,0],[2.91,.27],[.23,.19],[-.99,.18]],.14,
    {color:0xc09150,layer:T.METAL,col:'none'});
  for(const face of [-1,1]){
    for(const at of [2.18,2.53])g.box(.14,.40,.018,{at:[at,0,face*.078],rot:[0,0,-.20],color:0xd5c6a7,col:'none'});
  }
  g.cyl(.31,.31,.25,12,{at:[-.84,0,0],rot:[Math.PI/2,0,0],...sleeve});
  g.cyl(.16,.16,.24,12,{rot:[Math.PI/2,0,0],...brass});
  const signal=g.mesh(worldMat());signal.name='Overload semaphore';signal.position.set(pivotX,pivotY,pivotZ);
  signal.rotation.z=SWITCH_REST;root.add(signal);
  const glass=new THREE.Mesh(new THREE.CylinderGeometry(.81,.83,1.16,12),new THREE.MeshBasicMaterial({color:0x40524d}));
  glass.name='Overload lantern';glass.position.y=9.40;root.add(glass);
  return {signal,glass};
}
