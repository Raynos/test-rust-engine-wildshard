// Project a pitted relief map onto each disc. R/G are the small-scale slope, B retains the
// dark basin floors and bright rays around large impacts. The moving sun lights this relief.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';

export function lunarRelief(n = 256) {
  const rand = mulberry32(71498);
  const pixels = new Uint8Array(n * n * 4);
  const floor = new Float32Array(n * n);
  const dye = new Float32Array(n * n).fill(.71);
  const clampByte = (x: number) => Math.min(255, Math.max(0, Math.round(x * 255)));
  function pit(x: number, y: number, r: number, sea = false) {
    const span = Math.ceil(1.9*r);
    const spin = rand() * 6.28;
    const brightness = .025 + .11 * rand();
    for (let j = Math.max(0,y-span); j <= Math.min(n-1,y+span); j++) {
      for (let i = Math.max(0,x-span); i <= Math.min(n-1,x+span); i++) {
        const dx = i-x, dy = j-y;
        const a = Math.atan2(dy,dx) + spin;
        const f = 1 + Math.sin(a * 5) * .045 + Math.cos(a * 8) * .026;
        const d = Math.sqrt(dx*dx + dy*dy) * f / r;
        if (d > 1.8) continue;
        const at = j * n + i;
        if (sea) {
          dye[at] -= .28 * Math.min(1, Math.max(0, 1.15 - d));
          continue;
        }
        const rim = Math.max(0., 1.-Math.abs(d-.94)*5.);
        const bowl = Math.min(0,d*d-0.85);
        const rays = Math.pow(Math.max(0,Math.sin(21*a)*Math.sin(7*a)),3) * Math.max(0,1.7-d);
        floor[at] += (.48*rim + bowl + .09 * rays) * Math.sqrt(r) * .35;
        dye[at] += (rim + bowl*1.45 + rays*1.65) * brightness;
      }
    }
  }
  for (let i = 0; i < 14; i++) pit(Math.floor(rand()*n), Math.floor(rand()*n), (.044+rand()*.17)*n,true);
  for (let i = 0; i < 1350; i++) {
    const r = i < 14 ? 6 + rand()*15 : .8 + 6.5 * Math.pow(rand(),6);
    pit(Math.floor(rand()*n), Math.floor(rand()*n), r);
  }
  for (let i = 0; i < floor.length; i++) {
    pixels[i*4] = clampByte(.5 + (floor[i] - (floor[i+1] ?? 0)) * .62);
    pixels[i*4+1] = clampByte(.5 + (floor[i] - (floor[i+n] ?? 0)) * .62);
    pixels[i*4+2] = clampByte(dye[i] + .13*(rand()-.5));
    pixels[i*4+3] = 255;
  }
  const tex = new THREE.DataTexture(pixels,n,n,THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
