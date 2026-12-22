// The light the pieces are drawn in when looked at alone. In the world the squares beside them give theirs.
import type { Zone } from '@engine2/sdk';
export const SOURCE = 'shard-showcase@65485a9eae81d17b8ed151f5bb06dcb715a9dc3e';
export function air(zone: Zone): void {
  zone.sun({ azimuth: 128, elevation: 42, colour: '#fff3e0', intensity: 5 });
  zone.ambient('#a4d3ff', '#9c9c74', 1.1);
  zone.sky({ zenith: '#437cd0', horizon: '#a0ceff', ground: '#bbd6f8' });
  zone.fog({ colour: '#bfd8f1', density: 0.00023, start: 60 });
}
