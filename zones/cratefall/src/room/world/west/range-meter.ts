import * as THREE from 'three';
import type { Game } from '../../../cuts/types.ts';

/** The damage board keeps the two readouts either side of the practice
 * dummy. Its head and moving arms cross the middle even at normal zoom. */
export function rangeMeter(game: Game, x: number, y: number, z: number) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const ctx = cv.getContext('2d')!;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const width = 4.6, height = 2.3, corner = new THREE.Vector3();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  face.position.set(x, y, z); face.rotation.y = Math.PI;
  game.scene.add(face);

  const hits: Array<{ t: number; d: number }> = [];
  let sum = 0, last = 0, best = 0, total = 0, crits = 0, n = 0;
  let dirty = false, sinceDraw = 0;
  const ink = '#0c1619', ivory = '#fff0d0', brass = '#e4af64', mint = '#78f4dc';
  function line(text: string, x: number, y: number, size: number, w: number, color: string) {
    ctx.fillStyle = color;
    ctx.font = '800 ' + size + 'px system-ui, sans-serif';
    ctx.fillText(text, x, y, w);
  }
  function draw() {
    ctx.fillStyle = '#163138'; ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#c99b59'; ctx.lineWidth = 3; ctx.strokeRect(2, 2, 508, 252);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    for (const x of [107, 405]) {
      ctx.fillStyle = ink; ctx.fillRect(x-90, 50, 180, 92);
      ctx.fillStyle = '#223338'; ctx.fillRect(x-90, 50, 180, 45);
      ctx.fillStyle = '#080d10'; ctx.fillRect(x-90, 95, 180, 3);
    }
    line('DPS · 5 SEC', 107, 28, 29, 175, mint);
    line('LAST HIT', 405, 28, 29, 175, brass);
    line(String(Math.round(sum / 5)), 107, 94, 85, 168, sum ? mint : '#97b7b8');
    line(String(last), 405, 94, 85, 168, last ? ivory : '#97b7b8');
    line('PRACTICE', 256, 40, 22, 114, ivory);
    ctx.strokeStyle = brass; ctx.lineWidth = 7;
    for (const top of [66, 89]) {
      ctx.beginPath(); ctx.moveTo(224, top); ctx.lineTo(256, top + 15); ctx.lineTo(288, top); ctx.stroke();
    }
    line('HITS ' + n, 104, 172, 30, 170, ivory);
    line('TOTAL ' + total, 89, 207, 28, 140, '#c2d3cc');
    line('BEST ' + best, 408, 172, 30, 170, ivory);
    line('CRIT ' + (n ? Math.round(crits * 100 / n) : 0) + '%', 423, 207, 28, 140, brass);
    tex.needsUpdate = true;
    sinceDraw = 0; dirty = false;
  }
  draw();

  return {
    record(d: number, crit: boolean) {
      hits.push({ t: game.time, d });
      sum += d; total += d; last = d; best = Math.max(best, d);
      n++; if (crit) crits++;
      dirty = true;
    },
    update(dt: number) {
      while (hits.length && game.time - hits[0].t > 5) {
        sum -= hits.shift()!.d; dirty = true;
      }
      // Refresh during a continuous burst, including every hit in the
      // count. An idle meter needs no texture uploads between expiries.
      sinceDraw += dt;
      if (dirty && sinceDraw >= .05) draw();
    },
    reserve() {
      if (game.camera.position.z >= z) return;
      const hud = game.hud, w = hud.viewWidth, h = game.renderer.height || hud.viewHeight;
      let l=w, r=0, t=h, b=0;
      for (let i=0; i<4; i++) {
        corner.set(x+(i&1 ? .5 : -.5)*width, y+(i&2 ? .5 : -.5)*height, z)
          .applyMatrix4(game.camera.matrixWorldInverse);
        if (corner.z > -.3) return;
        corner.applyMatrix4(game.camera.projectionMatrix);
        const px=(corner.x+1)*.5*w, py=(1-corner.y)*.5*h;
        l=Math.min(l,px); r=Math.max(r,px); t=Math.min(t,py); b=Math.max(b,py);
      }
      if (r<=0 || b<=0 || l>=w || t>=h) return;
      hud.reserveReadout((l+r)/2,b+3,r-l+6,b-t+6);
    },
    behind(p: THREE.Vector3) {
      // Only replace the floating Practice plate when the meter sits
      // directly behind it. Approaching from the back still needs a name.
      const eye = game.camera.position;
      if (eye.z >= p.z || p.z >= z) return false;
      const t = (z - p.z) / (p.z - eye.z);
      return Math.abs(p.x + t * (p.x - eye.x) - x) <= 3.5;
    },
  };
}
