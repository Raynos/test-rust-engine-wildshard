import * as THREE from 'three';

/** A possible caster lies along a ray from the camera slice towards the sun.
 * The light's rectangular map includes large corners outside this volume.
 * Keep the original six planes, adding only supporting planes of the slice
 * that also contain every point swept towards the light. */
export class CasterHull {
  private planes = Array.from({ length: 18 }, () => new THREE.Plane());
  private count = 0;
  private readonly normal = new THREE.Vector3();
  private readonly edge = new THREE.Vector3();
  private readonly light = new THREE.Vector3();
  private readonly corner = new THREE.Vector3();
  private attached?: THREE.Frustum;

  clear() { this.count = 0; }

  fit(frustum: THREE.Frustum, corners: THREE.Vector3[], lightMatrix: THREE.Matrix4, pad: number) {
    if (frustum !== this.attached) {
      // Keep the addon's frustum identity. The chunk and character passes
      // distinguish the two cascades by reference.
      const sphere = frustum.intersectsSphere.bind(frustum), box = frustum.intersectsBox.bind(frustum);
      frustum.intersectsSphere = s => sphere(s) && this.containsPart(s.center, s.radius);
      frustum.intersectsBox = b => box(b) && this.containsBoxPart(b);
      this.attached = frustum;
    }
    this.clear();
    const sun = this.light.setFromMatrixColumn(lightMatrix, 2).normalize();
    // Silhouette edges swept parallel to the light, then the six faces.
    for (let a = 0; a < 8; a++) for (let bit = 1; bit <= 4; bit <<= 1) {
      if (a & bit) continue;
      this.support(corners, a, a | bit, sun, pad);
    }
    for (let a = 0; a <= 7; a += 7) for (let bit = 1; bit <= 4; bit <<= 1) {
      this.edge.subVectors(corners[a ^ (bit === 4 ? 1 : bit * 2)], corners[a]);
      this.support(corners, a, a ^ bit, this.edge, pad);
    }
  }

  private support(points: THREE.Vector3[], a: number, b: number, v: THREE.Vector3, pad: number) {
    const n = this.normal.subVectors(points[b], points[a]).cross(v).normalize();
    if (n.lengthSq() < .99) return;
    let low = Infinity, high = -Infinity;
    for (const point of points) {
      const d = n.dot(point);
      low = Math.min(low, d); high = Math.max(high, d);
    }
    const at = n.dot(points[a]);
    if (at > low + 1e-6) {
      if (at < high - 1e-6) return; // cuts through the slice
      n.negate(); low = -high;
    }
    if (n.dot(this.light) < -1e-10) return;
    this.planes[this.count++].set(n, pad - low);
  }

  private containsPart(center: THREE.Vector3, radius: number) {
    for (let i = 0; i < this.count; i++) if (this.planes[i].distanceToPoint(center) < -radius) return false;
    return true;
  }

  private containsBoxPart({ min, max }: THREE.Box3) {
    for (let i = 0; i < this.count; i++) {
      const p = this.planes[i], n = p.normal;
      this.corner.set(n.x > 0 ? max.x : min.x, n.y > 0 ? max.y : min.y, n.z > 0 ? max.z : min.z);
      if (p.distanceToPoint(this.corner) < 0) return false;
    }
    return true;
  }
}
