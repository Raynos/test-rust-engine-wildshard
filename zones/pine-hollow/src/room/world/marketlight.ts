import * as THREE from 'three';

// The market is lit by baked point lights. The terrain vertices are farther
// apart than a table leg, so store the low props' occlusion at 10 texels/m.
// Only the finished kit feeds this field. Posts stay dark right down to the
// foot, a counter casts a wider pool and the lantern wires never reach it.
export function marketLight(group: THREE.Object3D, floor: number): THREE.DataTexture {
  const side = 800, field = new Uint8Array(side * side);
  for (const obj of group.children) {
    if (!(obj instanceof THREE.Mesh) || !obj.castShadow) continue;
    const g = obj.geometry as THREE.BufferGeometry, p = g.attributes.position, ix = g.index;
    if (!ix) continue;
    for (let i = 0; i < ix.count; i += 3) {
      const a = ix.getX(i), b = ix.getX(i+1), c = ix.getX(i+2);
      const h = (p.getY(a) + p.getY(b) + p.getY(c)) / 3 - floor;
      if (h > 2.5 || h < -0.55) continue;
      const ax = p.getX(a), az = p.getZ(a), bx = p.getX(b), bz = p.getZ(b), cx = p.getX(c), cz = p.getZ(c);
      const span = Math.max(Math.abs(ax-bx), Math.abs(az-bz), Math.abs(ax-cx), Math.abs(az-cz), Math.abs(bx-cx), Math.abs(bz-cz));
      if (span > 6) continue;
      // Cover even thin vertical edges. Low triangles need closer samples.
      const r = 3.3 + Math.max(0,h)*5, strength = 241 / (1 + Math.max(0,h)*0.58);
      const steps = Math.max(1, Math.ceil(15 * span / r));
      for (let u=0; u<=steps; u++) for (let v=0; v<=steps-u; v++) {
        const x = (ax - 18 + (u*(bx-ax)+v*(cx-ax))/steps) * 10 - .5;
        const z = (az + 62 + (u*(bz-az)+v*(cz-az))/steps) * 10 - .5;
        for (let j=Math.max(0,Math.ceil(z-r)); j<=z+r && j<side; j++) {
          for (let k=Math.max(0,Math.ceil(x-r)); k<=x+r && k<side; k++) {
            const f = 1 - ((k-x)**2 + (j-z)**2)/(r*r);
            if (f > 0) field[j*side+k] = Math.max(field[j*side+k], strength*f*f);
          }
        }
      }
    }
  }
  const texture = new THREE.DataTexture(field, side, side, THREE.RedFormat);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
