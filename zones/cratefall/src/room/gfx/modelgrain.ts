import * as THREE from 'three';

/** One tile of tangent slopes: wool twill in RG and planished iron in BA. Mipmaps
 * average the signed slopes back to a flat normal as a subject recedes. */
export function makeModelGrain() {
  const n = 96, tau = 2 * Math.PI;
  const yarn = new Float32Array(n * n), iron = new Float32Array(n * n);
  const pixels = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x * tau / n, v = y * tau / n;
    const warp = Math.cos(12 * u + .27 * Math.sin(2 * v));
    const weft = Math.cos(12 * v + .23 * Math.sin(3 * u));
    const twill = .5 + .5 * Math.cos(4 * (u - v));
    yarn[y*n+x] = warp*twill + weft*(1-twill);
    const hammer = Math.sin(3*u + 2*Math.sin(2*v)) * Math.cos(5*v+Math.sin(2*u));
    const score = Math.pow(.5+.5*Math.sin(9*v+2*u+Math.sin(3*u)), 8);
    iron[y*n+x] = .95*hammer - .32*score + .08*Math.sin(29*v+2*Math.cos(3*u));
  }
  const enc = (slope: number) => Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1,slope)));
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    const l=y*n+(x+n-1)%n, r=y*n+(x+1)%n, b=((y+n-1)%n)*n+x, t=((y+1)%n)*n+x;
    const i=(y*n+x)*4;
    pixels[i]=enc((yarn[l]-yarn[r])*.5);
    pixels[i+1]=enc((yarn[b]-yarn[t])*.5);
    pixels[i+2]=enc((iron[l]-iron[r])*.62);
    pixels[i+3]=enc((iron[b]-iron[t])*.62);
  }
  const tex = new THREE.DataTexture(pixels,n,n,THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
