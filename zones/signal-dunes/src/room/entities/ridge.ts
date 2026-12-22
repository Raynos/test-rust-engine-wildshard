// The mountain while Uzur sleeps. Coordinates in the same space as the kneeling
// skeleton. An interlocking set of fluted fins encases it. At wake the fins
// split on the same faults that were visible from the caravan.
import { clamp01, fbm2, lerp, noise2, ridged2, smoothstep } from '../core/math.ts';
import { PLAYER_START, SLEEPER } from '../world/zone.ts';
export const ridgeYaw = Math.atan2(SLEEPER.x-PLAYER_START.x,SLEEPER.z-PLAYER_START.z)+.5;

// West, front, crest, west and east falls, fore and aft falls, twist.
// Asymmetry along the long axis gives the two roads different profiles.
const strata = [
  [  0,   0,132,1.37,1.77,1.88,1.59, .15],
  [  6,  12,122,1.78,2.24,2.31,2.41,-.11],
  [ 35,  -3,105,2.48,1.28,2.17,2.62, .14],
  [ 24,  17,105,2.29,3.09,2.23,3.92,-.18],
  [  7,  36, 76,1.87,1.39,2.34,3.03,-.28],
  [ 47,  18, 81,2.48,1.28,3.28,2.62,-.21],
  [-18,   4,108,2.21,1.34,2.52,1.89, .27],
  [-37,  -5, 97,2.91,2.66,2.93,1.73,-.22],
  [-43,  10, 88,3.12,3.85,3.75,2.90, .04],
  [-16,  29, 92,2.62,2.94,2.99,3.06,-.36],
  [ 18,  29, 87,1.71,2.87,2.55,2.21, .42],
  [ 34,  16, 79,1.07,1.99,3.03,1.87, .44],
  [ 51,   4, 68,1.19,3.99,2.77,1.91, .54],
  [ 68,  -3, 54,1.34,3.91,2.53,1.71, .18],
  [ 76, -23, 58,1.43,3.31,1.79,1.92, .11],
  [ 96, -22, 28,1.23,3.87,2.72,1.75, .36],
  [ -1, -32, 93,1.96,2.30,1.87,1.96, .03],
  [-24, -44, 67,1.71,2.39,2.72,2.13, .14],
  [ 15, -37, 83,1.48,2.03,1.72,1.46,-.57],
  [ 11,  52, 41,2.41,2.77,2.38,2.43, .33],
  [-13,  52, 63,2.82,3.42,3.02,2.41,-.41],
  [-34,  39, 69,2.90,3.41,2.92,2.37,-.52],
];

export function ridgeHeight(x:number,z:number) {
  const u=x-3, v=z-14;
  const r=Math.sqrt(u*u+v*v);
  const bend=fbm2(x*.032,z*.044,3,17);
  const a=.872*u+.49*v + bend*3.6;
  const t=.49*u-.872*v + noise2(x*.062,z*.054,31)*2;
  let h=-140;
  for(const [w,f,y,l,d,b,k,twist] of strata) {
    const dx=a-w+twist*(t-f);
    const dz=t-f-twist*.6*(a-w);
    const i=dx*(dx<0?-d:l), j=dz*(dz<0?-k:b);
    const col=y-Math.max(i+.29*j,j+.31*i,.77*(i+j));
    h=Math.max(h,col);
  }
  // Fold back under the old ground before the village overlook and the
  // Listeners. The long west spur runs behind them toward the northern rim.
  const crown = clamp01((r-1.3)*.15);
  const nx=u/Math.max(12,r), nz=v/Math.max(12,r);
  const radial=ridged2(nx*6.91+v*.012,nz*6.33+u*.007,3,123);
  const cross=fbm2(a*.084,t*.061,3,24);
  h+=((radial-.49)*13+cross*8+9*bend+noise2(a*.24,t*.27,19)*1.34)*crown;
  const dip=.089*x+.057*z+2*noise2(x*.027,z*.027,46);
  const step=(h+dip)*.109;
  const slot=Math.floor(step);
  h=lerp(h,(slot+smoothstep(.38,.84,step-slot))/.109-dip,.61*smoothstep(-30,9,h));
  // A lee inlet in the south-west. Even the outermost sentinel is on sand.
  const rm = Math.hypot(x,z);
  const north = Math.sin(ridgeYaw)*x-Math.cos(ridgeYaw)*z;
  const west = -Math.cos(ridgeYaw)*x-Math.sin(ridgeYaw)*z;
  // The survey line crosses the NW shoulder just 52 m from the origin.
  // Leave an open shelf on both west approaches. The range behind the
  // sleeping summit belongs to the distant scenery outside the playable cube.
  const indent = smoothstep(4,31,north)*smoothstep(1,22,west);
  const radius = 60 - 13*indent - 9*smoothstep(24,42,west)*(1-indent) + 3.1*cross + 2.4*bend;
  const d = radius-rm;
  const recess = smoothstep(25,44,rm)*(1-smoothstep(50,67,rm));
  h+=recess*(10*bend + (radial-.63)*13 + 8*cross);
  return lerp(Math.min(-64,h),h,smoothstep(0,20,d));
}

export const CELL=1.48, X0=-122, Z0=-118, TOE=-57;
const nx=Math.round(244/CELL)+1,nz=Math.round(252/CELL)+1;
let heights: Float32Array | undefined;
export function ridgeSurvey() {
  if(!heights) {
    const h = new Float32Array(nx*nz);
    const reach=Math.ceil(65/CELL);
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++) {
      const x = X0+i*CELL, z=Z0+j*CELL;
      h[j*nx+i] = x*x+z*z>reach*reach*CELL*CELL ? -64 : ridgeHeight(x,z);
    }
    heights=h;
  }
  return {h:heights,nx,nz};
}

/** Interpolate the triangle, never the four corners as a bilinear patch. */
export function surveyHeight(x:number,z:number) {
  const u=(x-X0)/CELL,v=(z-Z0)/CELL;
  const ix=Math.floor(u),iz=Math.floor(v);
  if(ix<0||iz<0||ix>=nx-1||iz>=nz-1)return -Infinity;
  const {h}=ridgeSurvey();
  const i=iz*nx+ix;
  const a=Math.max(h[i],TOE-6),b=Math.max(h[i+1],TOE-6);
  const c=Math.max(h[i+nx],TOE-6),d=Math.max(h[i+nx+1],TOE-6);
  const s=u-ix,t=v-iz;
  return s+t<=1 ? a+(b-a)*s+(c-a)*t : d+(c-d)*(1-s)+(b-d)*(1-t);
}
