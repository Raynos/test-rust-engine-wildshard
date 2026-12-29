import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Game } from '../../cuts/types.ts';
import { TOWN } from './layout.ts';
import { CASTER } from './chunks.ts';
import { batchRigidCasters } from '../../cuts/batches.ts';

const TAU = Math.PI * 2;
type Profile = Array<[number, number]>;

function lathe(profile: Profile) {
  return new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 72);
}

/** A one-piece annular gear. The aperture lets the sky and inner scales show through. */
function annulus(teeth: number, bore: number, root: number, tip: number) {
  const outline = new THREE.Shape();
  for (let tooth = 0; tooth < teeth; tooth++) {
    for (const [offset, r] of [[0, root], [0.18, root], [0.32, tip], [0.65, tip], [0.79, root]]) {
      const a = TAU * (tooth + offset) / teeth;
      if (tooth === 0 && offset === 0) outline.moveTo(r, 0);
      else outline.lineTo(r * Math.cos(a), r * Math.sin(a));
    }
  }
  outline.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, bore, 0, TAU, true);
  outline.holes.push(hole);
  return new THREE.ExtrudeGeometry(outline, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.028, bevelSize: 0.026, bevelSegments: 2, curveSegments: 36 });
}

function surface(color: number, metalness: number, roughness: number) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness });
}

/** Engraving on the instrument's rotating celestial globe, drawn once at boot. */
function celestialChart() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ebdcba';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#88724e';
  ctx.lineWidth = 1.2;
  for (let x = 0; x < 512; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
  }
  for (let y = 32; y < 256; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
  }
  const paths = [[[14,69],[32,85],[51,82],[64,98],[80,91]],
    [[103,141],[128,122],[145,135],[171,101]], [[203,94],[216,71],[239,74],[254,55]],
    [[274,181],[297,155],[312,163],[326,144]], [[358,102],[374,91],[388,107],[410,116]],
    [[427,156],[447,163],[459,147],[491,138]]];
  ctx.strokeStyle = '#665943'; ctx.fillStyle = '#64543b';
  for (const stars of paths) {
    ctx.beginPath();
    stars.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.stroke();
    for (const [x,y] of stars) {
      ctx.beginPath(); ctx.arc(x,y,2.3,0,TAU); ctx.fill();
    }
  }
  const chart = new THREE.CanvasTexture(canvas);
  chart.colorSpace = THREE.SRGBColorSpace;
  return chart;
}

export function startMainspring(game: Game) {
  const root = new THREE.Group();
  root.name = 'Mainspring';
  root.position.set(TOWN.plazaX, 0, TOWN.plazaZ);
  game.scene.add(root);
  const brass = surface(0xbc954e, 0.76, 0.33);
  const highlight = surface(0xd6b077, 0.7, 0.26);
  const bronze = surface(0x515046, 0.65, 0.46);
  const iron = surface(0x4e5658, 0.65, 0.44);
  const water = surface(0x60827e, 0.32, 0.18);
  const flow = surface(0xa7c0b9, 0.34, 0.20);
  const waterClock = { value: 0 };
  flow.transparent = true;
  flow.depthWrite = false;
  flow.onBeforeCompile = shader => {
    shader.uniforms.uFountainTime = waterClock;
    shader.vertexShader = shader.vertexShader.replace('#include <common>',
      '#include <common>\nvarying vec3 vJet;').replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvJet = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec3 vJet; uniform float uFountainTime;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lace = sin(vJet.y*33.0 + uFountainTime*14.0 + sin(dot(vJet.xz,vec2(19.0,27.0))));
        float edge = pow(1.0-abs(dot(normalize(vNormal),normalize(vViewPosition))),1.7);
        diffuseColor.a *= 0.25 + 0.42*edge + 0.24*smoothstep(0.18,0.94,lace);
        diffuseColor.rgb += 0.20*edge + 0.12*smoothstep(0.70,0.94,lace);`);
  };
  // A casting oxidises in mottled patches between polished high points.
  for(const metal of [brass,highlight,bronze]){
    metal.onBeforeCompile = shader => {
      shader.vertexShader=shader.vertexShader.replace('#include <common>',
        '#include <common>\nvarying vec3 vCasting;').replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvCasting = position;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
        '#include <common>\nvarying vec3 vCasting;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 p=vCasting*11.0;
          float spots=sin(p.x+1.5*sin(p.y))*sin(p.y*0.87+sin(p.z))*cos(p.z*0.63+0.8*p.x);
          float grain=sin(31.0*p.y+2.0*sin(p.x*8.0))*cos(17.0*p.x+8.0*p.z);
          float tarnish=smoothstep(0.02,0.73,spots);
          diffuseColor.rgb *= mix(vec3(1.0),vec3(0.44,0.62,0.53),tarnish*0.76);
          diffuseColor.rgb *= 0.96+0.05*grain;`)
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor+0.22*tarnish,0.0,1.0);');
    };
  }
  water.onBeforeCompile = shader => {
    shader.uniforms.uFountainTime = waterClock;
    shader.vertexShader = shader.vertexShader.replace('#include <common>',
      '#include <common>\nvarying vec2 vPool;').replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvPool = position.xz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec2 vPool; uniform float uFountainTime;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      float radius = length(vPool);
      vec2 outward = vPool / max(radius, 0.01);
      // Fold the six falls into one angular sector and find the closest impact.
      float sector = mod(atan(vPool.y, vPool.x) + 0.523599, 1.047198) - 0.523599;
      vec2 relative = vec2(radius*cos(sector)-3.48, radius*sin(sector));
      float dist = length(relative);
      float wave = cos(dist*26.0-uFountainTime*7.0)*exp(-dist*2.3)*0.09;
      float swell = sin(radius*7.0-uFountainTime*2.6)*0.018;
      normal = normalize(normal + mat3(viewMatrix)*vec3(outward.x*(wave+swell),0.0,outward.y*(wave+swell)));`);
  };
  const casters: THREE.Mesh[] = [];
  function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material) {
    const piece = new THREE.Mesh(geo, mat);
    piece.castShadow = mat !== flow && mat !== water;
    piece.receiveShadow = true;
    if (piece.castShadow) casters.push(piece);
    parent.add(piece);
    return piece;
  }
  // The basin, dressed plinth and instrument bearings are native town
  // geometry. Both water surfaces and the moving instrument share this datum.
  mesh(root, lathe([[0.01,1.63],[1.58,1.63],[2.33,1.95],[2.45,2.08],[2.44,2.15],[2.31,2.16],[2.2,2.04],[1.3,1.85]]), bronze);
  mesh(root, lathe([[0.01,0.68],[4.78,0.68],[4.78,0.71],[0.01,0.71]]), water);
  mesh(root, lathe([[0.01,2.07],[2.30,2.07],[2.30,2.09],[0.01,2.09]]), water);
  const dial = new THREE.Group();
  dial.position.y = 6.25;
  dial.rotation.set(0.08, 1.22, -0.14);
  root.add(dial);
  mesh(dial, annulus(23, 2.26, 2.55, 2.83), brass);
  function hoop(parent: THREE.Object3D, r: number, tube: number, mat: THREE.Material) {
    return mesh(parent, new THREE.TorusGeometry(r, tube, 8, 96), mat);
  }
  hoop(dial, 2.32, 0.063, highlight).position.z = 0.18;
  const ticks: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 120; i++) {
    const major = i % 5 === 0, a = TAU * i / 120;
    const r = major ? 2.435 : 2.405;
    ticks.push(new THREE.BoxGeometry(major ? 0.035 : 0.018, major ? 0.18 : 0.095, 0.019)
      .rotateZ(-a).translate(r * Math.sin(a), r * Math.cos(a), 0.213));
  }
  mesh(dial, mergeGeometries(ticks), bronze);
  ticks.forEach(g => g.dispose());
  const axis = mesh(dial, new THREE.CylinderGeometry(0.075, 0.075, 4.75, 12), iron);
  axis.rotation.z = 0.32;
  const orbit = new THREE.Group();
  dial.add(orbit);
  hoop(orbit, 1.99, 0.115, highlight);
  const equator = hoop(orbit, 1.74, 0.078, bronze);
  equator.rotation.x = 1.08;
  const brassMap = brass.clone();
  brassMap.color.setHex(0xc6cbca);
  brassMap.roughness = 0.27;
  brassMap.map = celestialChart();
  const globe = mesh(orbit, new THREE.SphereGeometry(0.91, 40, 24), brassMap);
  globe.rotation.z = 0.32;
  for (const latitude of [-0.52, 0, 0.52]) {
    const line = hoop(globe, Math.sqrt(0.91 ** 2 - latitude ** 2), 0.015, bronze);
    line.rotation.x = Math.PI / 2;
    line.position.y = latitude;
  }
  hoop(globe, 0.915, 0.022, highlight);
  const planet = mesh(orbit, new THREE.SphereGeometry(0.22, 20, 12), iron);
  planet.position.set(1.99, 0, 0);
  const scrolls: THREE.BufferGeometry[] = [];
  const streams: THREE.BufferGeometry[] = [];
  const lips: THREE.BufferGeometry[] = [];
  const impact = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.018, 5, 32), flow, 12);
  root.add(impact);
  const dummy = new THREE.Object3D();
  dummy.rotation.x = -Math.PI / 2;
  for (let i = 0; i < 6; i++) {
    const a = TAU * i / 6;
    const pos = (r: number, y: number) => new THREE.Vector3(r*Math.cos(a), y, r*Math.sin(a));
    const spout = new THREE.CatmullRomCurve3([pos(0.56,3.15), pos(1.05,3.45), pos(1.37,4.16), pos(1.78,4.34), pos(2.03,4.10)]);
    scrolls.push(new THREE.TubeGeometry(spout, 20, 0.15, 9, false));
    const stay = new THREE.CatmullRomCurve3([pos(1.46,1.77),pos(1.10,2.28),pos(1.16,3.27),pos(1.47,4.06)]);
    scrolls.push(new THREE.TubeGeometry(stay, 16, 0.095, 8, false));
    // The outside sheet breaks into fine strands on either side of the main jet.
    for (let n = -1; n <= 1; n++) {
      const tangent = new THREE.Vector3(-Math.sin(a)*n*0.075, 0, Math.cos(a)*n*0.075);
      const arc = new THREE.QuadraticBezierCurve3(pos(2.03,4.10).add(tangent),
        pos(2.82,3.94).add(tangent),pos(3.48,0.73).addScaledVector(tangent,2.3));
      streams.push(new THREE.TubeGeometry(arc, 22, n === 0 ? 0.068 : 0.022, 6, false));
    }
    lips.push(new THREE.SphereGeometry(0.19,16,9).scale(1.30,0.84,1).translate(...pos(1.99,4.11).toArray()));
  }
  mesh(root, mergeGeometries(scrolls), bronze);
  mesh(root, mergeGeometries(streams), flow);
  mesh(root, mergeGeometries(lips), brass);
  [...scrolls, ...streams, ...lips].forEach(g => g.dispose());
  const shadows = batchRigidCasters(casters, () => CASTER.frusta);
  if (shadows) root.add(shadows);
  game.addSystem({ update() {
    const cam = game.camera.position;
    root.visible = !game.interior && Math.hypot(cam.x-root.position.x,cam.z-root.position.z)<130;
    if (!root.visible) return;
    waterClock.value = game.time;
    orbit.rotation.set(0.39, game.time * 0.14, 0.38);
    globe.rotation.y = -game.time * 0.22;
    for (let i = 0; i < 12; i++) {
      const a = TAU * Math.floor(i / 2) / 6;
      const t = (game.time * 0.85 + (i % 2) * 0.5 + i * 0.037) % 1;
      dummy.position.set(3.48*Math.cos(a), 0.722, 3.48*Math.sin(a));
      dummy.scale.setScalar(0.07 + 0.37 * t);
      dummy.updateMatrix();
      impact.setMatrixAt(i, dummy.matrix);
    }
    impact.instanceMatrix.needsUpdate = true;
  } });
}
