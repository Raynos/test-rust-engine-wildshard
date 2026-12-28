import type { MeshBuilder } from '../chars/build.ts';

// Used in the cold cell and again when the lineman drops the arm.
export function semaphore(m: MeshBuilder, clear: boolean): void {
  m.push().translate(0, 5.6, 0.12).rotate(0, 0, clear ? -0.75 : 0);
  m.box(0.8, 0, 0, 1.6, 0.26, 0.04, 0xb33426);
  m.box(1.25, 0, 0, 0.16, 0.265, 0.05, 0xf2e5c8);
  m.box(-0.3, 0, 0, 0.56, 0.27, 0.055, 0x262123, 0.3);
  m.blob(-0.4, 0, 0, 0.108, 0.108, 0.067, 8, 3, clear ? 0x541e19 : [6, 0.28, 0.1]);
  m.blob(-0.16, 0, 0, 0.108, 0.108, 0.067, 8, 3, clear ? [0.3, 5, 0.9] : 0x183b29);
  m.pop();
}

export function haltWindows(m: MeshBuilder, open: boolean): void {
  for (const x of [-3.16, 3.16]) {
    m.push().translate(x, 1.86, 0.12);
    if (open) {
      for (const dx of [-0.298, 0.298]) for (const dy of [-0.315, 0.315])
        m.box(dx, dy, 0, 0.548, 0.575, 0.025, [3.6, 1.72, 0.44]);
    } else {
      for (let i = -2; i <= 2; i++) {
        m.push().translate(0, i * 0.32, 0.04).rotate(0, 0, i * 0.022);
        m.box(0, 0, 0, 1.82 + i * 0.05, 0.298, 0.064, i % 2 ? 0x76553e : 0x967153);
        for (const side of [-1, 1]) m.box(side * 0.76, 0, 0.035, 0.04, 0.04, 0.02, 0x302922);
        m.pop();
      }
      m.push().rotate(0, 0, x < 0 ? -0.69 : 0.69);
      m.box(0, 0, 0.12, 2.05, 0.17, 0.06, 0x62452e);
      m.pop();
    }
    m.pop();
  }
}
