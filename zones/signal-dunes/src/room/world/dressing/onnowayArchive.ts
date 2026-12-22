import * as THREE from 'three';
import { G } from '../../core/g.ts';
import { mulberry32 } from '../../core/math.ts';
import { VOICE_COLOR } from '../../dungeon/signals.ts';
import { Batch, makePropMaterial, S } from './kit.ts';
import type { Area } from './kit.ts';
import { oilLantern } from './lastwaterFixtures.ts';
import { earthenware } from './lastwaterCeramics.ts';
import { loomPanel } from './shelter.ts';

const frame = { x: -17, z: -12.5, d: 6 };
const writing = { x: -13.9, z: -8.4 };
const recording = { x: -15.8, z: -7.58 };
const ash = { surf: S.WOOD, color: 0x625348, color2: 0x947d62, ground: null };
const teal = { surf: S.WOOD, color: 0x344e49, color2: 0x65817b, ground: null };
const bronze = { surf: S.METAL, color: 0x715c45, color2: 0xad9365, ground: null };
const cord = { surf: S.WOOD, color: 0xb59d77, color2: 0xcdb792, ground: null };
const clay = { surf: S.RAMMED, color: 0xbea689, color2: 0xd6c4a6, ground: null };
const stone = { surf: S.STONE, color: 0x81766b, color2: 0xa2917b, ground: null };
const paper = { surf: S.CLOTH, color: 0xcab58d, ground: null, double: true };
const charcoal = 0x524941;

type Point = [number, number, number];
type Line = readonly (readonly [number, number])[];

const glyphs: readonly (readonly Line[])[] = [
  [[[.16,.64],[.47,.2],[.78,.64],[.16,.64]],[[.31,.78],[.69,.78]],[[.47,.52],[.47,.86]]],
  [[[.16,.28],[.43,.47],[.49,.78],[.72,.5],[.83,.29]],[[.31,.33],[.49,.19],[.66,.36]],[[.31,.62],[.64,.62]]],
  [[[.49,.17],[.73,.42],[.53,.73],[.26,.5],[.49,.17]],[[.29,.76],[.48,.85],[.70,.72]],[[.46,.36],[.55,.55]]],
  [[[.14,.71],[.27,.53],[.4,.54],[.52,.33],[.65,.34],[.79,.17]],[[.28,.71],[.78,.71]],[[.62,.41],[.62,.67]]],
  [[[.21,.54],[.37,.28],[.61,.26],[.78,.49],[.61,.73],[.36,.73],[.21,.54]]],
];
const spires = ['spire_erg','spire_wormgrave','spire_glass','spire_redwall'] as const;
const hues = [VOICE_COLOR.erg, VOICE_COLOR.marrow, VOICE_COLOR.glass, VOICE_COLOR.high];

function drawMark(b: Batch, at: (u: number, v: number) => Point, id: number, weight: number, color: number) {
  for (const line of glyphs[id % glyphs.length]) for (let i = 1; i < line.length; i++) {
    const [x,y,z] = at(...line[i - 1]), [bx,by,bz] = at(...line[i]);
    b.beam(x,y,z,bx,by,bz,weight,{ surf: S.WOOD, color, ground: null, t2: weight * .88, close: true });
  }
}

/** A leaf curls at the free edge. Pigment uses the same surface as the sheet. */
function leaf(b: Batch, x: number, y: number, z: number, w: number, l: number, variant: number, shade: number, marks = true) {
  const j = variant * 1.339;
  const at = (u: number, v: number): Point => [
    x + w * (u - .5 + .033 * Math.cos(v * 8.6 + j)),
    y - l * v + .028 * Math.sin(u * 2.8 + j) * v + .046 * Math.max(0, v - .7) * Math.cos(u * 5.3 + j),
    z + .035 * Math.sin(Math.PI * v) + .063 * v ** 3 * (.23 + .73 * u ** 3),
  ];
  const sheet = loomPanel(4, 5, at);
  b.add(sheet, null, { ...paper, color: shade, shadowLevel: 1 });
  sheet.dispose();
  if (marks) drawMark(b, (u,v) => {
    const [x,y,z] = at(u,v);
    return [x,y,z+.005];
  }, variant, .0097, charcoal);
  b.cyl(x, y - .012, z + .012, .012, .017, .015, { ...bronze, seg: 5, rx: Math.PI / 2, close: true });
}

function bind(b: Batch, x: number, y: number, z: number, direction: number, dia: number) {
  for (let i = 0; i < 4; i++) {
    b.cyl(x, y + .023 * i, z, dia, dia, .013, { ...cord, seg: 6, rz: direction * .062, close: true });
  }
}

function archiveCanopy(A: Area, detail: Batch, y: number) {
  const oldSag = .16 + A.rng() * .1;
  const oldCount = 6 + Math.floor(A.rng() * 3);
  const at = (u: number, v: number): Point => [
    3.4 * (u - .5),
    2.51 - .44 * v - oldSag * Math.sin(Math.PI * v) * (.82 + .12 * Math.sin(u * Math.PI))
      + .057 * Math.sin(u * Math.PI * oldCount) * Math.sin(v * Math.PI),
    3.053 + 2.04 * v,
  ];
  const b = A.props;
  b.frame(frame.x, y, frame.z, 0, () => {
    b.add(loomPanel(12, 7, at), null, { ...paper, surf: S.FLY, color: 0x6d8c80, dye: 0xc3b28a, shadowLevel: 1 });
    const hem = loomPanel(12, 2, (u, v) => {
      const [x,y,z] = at(u,1);
      return [x,y - v * (.122 + .021 * Math.cos(u * 14.1)),z + v * .018];
    });
    b.add(hem, null, { ...paper, color: 0x596e61, sway: .08 });
    hem.dispose();
    b.beam(-1.77, 2.472, 3.033, 1.76, 2.49, 3.04, .053, { ...ash, round: true });
    b.beam(-1.78, 2.034, 5.063, 1.78, 2.046, 5.061, .05, { ...ash, round: true });
    for (const side of [-1,1]) {
      const x = side * 1.65, foot = A.h(frame.x + x, frame.z + 5.05) - y;
      b.beam(x, foot - .205, 5.063, x + .026 * side, 2.075, 5.086, .048,
        { ...ash, round: true, t2: .04 });
      b.beam(x, 1.465, 5.078, x * .77, 2.057, 5.101, .028, ash);
    }
    b.beam(1, 2.606, 2.984, 1.013, 2.649, 3.308, .034, { ...bronze, round: true });
    oilLantern(b, 1.013, 2.312, 3.312, .96, true);
  });
  detail.frame(frame.x, y, frame.z, 0, () => {
    for (const side of [-1,1]) bind(detail, side * 1.671, 1.987, 5.072, side, .064);
  });
}

function oldTablets(A: Area, near: Batch) {
  const r = mulberry32(0x71e4df);
  const b = A.props;
  for (let i = 0; i < 5; i++) {
    const x = -19.6 + i * .5, z = -8.9 + (i % 2) * .12;
    const y = A.h(x, z), h = .9 + A.rng() * .3;
    const crown = i === 2 ? -.151 : i === 4 ? -.073 : .019;
    const rim = [[-.202,0],[-.231,h*.129],[-.196+.028*Math.sin(i),h*.756],[-.168,h*.936+crown*.55],
      [-.061,h+crown],[.119,h-.085-crown*.478],[.193,h*.783],[.207,.095],[.129,-.024]];
    const n = rim.length, vertices: number[] = [], idx: number[] = [];
    for (const face of [0,1]) for (const [u,v] of rim) {
      vertices.push(u * (face ? 1 : .935), v - .077, .053 + (face ? .055 : -.085) - v * .177 + .014 * r());
    }
    for (let j = 1; j < n - 1; j++) idx.push(0,j,j+1,n,n+j+1,n+j);
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      idx.push(j,j+n,k,k,j+n,k+n);
    }
    const tablet = new THREE.BufferGeometry();
    tablet.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
    tablet.setIndex(idx);
    tablet.computeVertexNormals();
    const tilt = .051 * (r() - .5);
    b.frame(x,y,z,tilt, () => {
      b.add(tablet, null, {
        ...stone, color: [0x77756b,0x9d8b75,0x8b8175,0xa39881,0x8b7867][i],
        color2: [0xa29984,0xb7a187,0xa9a193,0xb4a98c,0xa28c76][i], ao:.17,tint:.1,
      });
      b.box(0, -.06, .027, .39, .12, .29, { ...clay, taper: .134 });
    });
    tablet.dispose();
    if (i < 4) near.frame(x,y,z,tilt, () => {
      drawMark(near, (u,v) => {
        const ly = h * (.15 + .66 * (1-v));
        return [(u-.5)*.326,ly-.077,.12-ly*.177];
      }, i, .017, i % 2 ? 0x574f45 : 0x524e47);
    });
  }
}

/** The bindings and open bays have their own thickness. The desk keeps
 * the original box collider and the clear strip in front of the door. */
function readingDesk(A: Area, detail: Batch, y: number) {
  const b = A.props;
  b.frame(writing.x,y,writing.z,0, () => {
    for (const x of [-.675,.675]) {
      b.box(x, -.092, -.017, .105, .82, .714, { ...ash, color: 0x695341, taper: .051 });
      b.box(x, -.119, .31, .149, .249, .142, { ...ash, color: 0x65503c, taper: .074 });
    }
    b.box(0, .221, 0, 1.329, .095, .669, { ...ash, color: 0x8c755c });
    b.box(0, .03, -.343, 1.401, .681, .085, { ...ash, color: 0x7b6550 });
    b.box(0, .641, .016, 1.476, .123, .743, { ...teal, taper: .046 });
    for (let i = 0; i < 5; i++) b.box(0, .753 + i * .009, -.313 + i * .153,
      1.501 - .012 * i, .067, .146, { ...ash, color: [0x78664e,0x8b7659,0x9d8568,0x8e775d,0x806b54][i], rx: .036, ry: .008 * Math.sin(i) });
  });
  detail.frame(writing.x,y,writing.z,0, () => {
    for (const [i,px] of [-.421,-.192,.174,.432].entries()) {
      detail.box(px, .323 + .018 * i, -.009 + .017 * (i % 2), .241 - .015 * i, .048, .464,
        { ...ash, color: i % 2 ? 0x6a5142 : 0x867263, ry: .087 - i * .037 });
      detail.box(px-.007, .358+.018*i, -.011+.017*(i%2), .204-.015*i, .052, .423,
        { ...paper, color: i%2 ? 0xaa9679 : 0xb9a88d, ry:.081-i*.037 });
    }
    const ledger = loomPanel(6, 5, (u,v) => [
      -.352 + u * .697 + .026 * Math.sin(v * 3.1),
      .852 + .015 * v + .022 * Math.exp(-Math.abs(u - .53) * 16) + .032 * Math.pow(Math.abs(u - .5)*2,8) * v,
      -.234 + v * .512,
    ], true);
    detail.add(ledger, null, { ...paper, color: 0xc1ab84, shadowLevel: 1 });
    ledger.dispose();
    for (const side of [-1,1]) {
      for (let row=0; row<6; row++) {
        const px = side * .177 - .11, pz = -.144 + row * .056;
        detail.beam(px,.874,pz,px+.119 + .012 * Math.cos(row*1.3),.872,pz+.005,
          .007, { ...ash, color: 0x776956, close: true });
      }
      detail.cyl(.371 * side, .678, .382, .027, .028, .021, { ...bronze, seg: 6, rx: Math.PI / 2 });
    }
    detail.beam(.443,.891,-.213,.383,.903,.114,.014,{ ...cord, round:true, t2:.006, close: true });
    detail.cyl(.59, .829, -.101, .036, .045, .091, { ...bronze, seg: 8, open: true });
    detail.cyl(.587, .904, -.101, .029, .029, .009, { color: 0x2d2926, surf: S.VOID, ground: null, seg: 7 });
  });
  A.solid(writing.x,y+.4,writing.z,.75,.4,.4);
}

/** Small storage pieces at the old loose stack. The clay supply belongs to
 * the archive court, and each of the four wares preserves its seven rolls. */
export function archiveInkStocks(A: Area) {
  for (const [kind, scale, x, z, yaw, color] of [
    [3, 1.071, -21.48, -8.44, .12, 0xa17f67],
    [1, .714, -21.0, -8.13, -.73, 0x9b7861],
    [0, .497, -20.73, -8.39, 1.48, 0xa0876e],
    [2, .392, -21.21, -7.81, .32, 0x927d62],
  ]) {
    for (let n = 0; n < 7; n++) A.rng();
    earthenware(A.props,x,A.h(x,z),z,{
      kind,scale,yaw,base:color,tilt:kind===2?.12:0,footing:A,detail:kind===3,finish:kind===3?'painted':'bare',
    });
  }
}

function drum(b: Batch, detail: Batch, y: number) {
  const radius = frame.d * .955 * .33;
  b.frame(frame.x, y, frame.z, 0, () => {
    for (let i = 0; i < 16; i++) {
      const start = i * Math.PI / 8, end = (i + 1) * Math.PI / 8 + .008;
      b.beam(radius * .92 * Math.cos(start), 3.847, radius * .92 * Math.sin(start),
        radius * .92 * Math.cos(end), 3.845, radius * .92 * Math.sin(end),
        .106, { ...clay, color: [0xb49b7b,0xbca384,0xbda689,0xab9378][i%4] });
    }
  });
  detail.frame(frame.x, y, frame.z, 0, () => {
    for (let i = 0; i < 9; i++) {
      const a = (i + .17) * Math.PI * 2 / 9;
      const ridge = loomPanel(2, 6, (u,v) => {
        const t = .08 + 1.42 * v, turn = a + .055*(u-.5)*(1-.77*v);
        return [radius * Math.cos(t) * Math.cos(turn),
          3.924 + radius * .92 * Math.sin(t), radius * Math.cos(t) * Math.sin(turn)];
      }, true);
      detail.add(ridge, null, { ...clay, color: 0xd3bc9b, double: true, shadowLevel: 1 });
      ridge.dispose();
    }
  });
}

function rubbedVoices(b: Batch, y: number, count: number, full: boolean, played: number, lit: number) {
  if (count < 4 && !lit && !full) return;
  b.frame(recording.x, y, recording.z, .26, () => {
    for (const s of [-1,1]) {
      b.beam(s*.583,-.084,-.138,s*.517,1.745,.001,.053,{ ...ash, round: true });
      b.beam(s*.551,.151,-.128,s*.555,.373,.351,.043,ash);
    }
    b.box(0,.493,-.048,1.221,1.223,.091,{ ...ash, color:0x7e6651, taper:.034 });
    b.box(0,1.683,.031,1.304,.079,.156,{ ...teal, taper:.043 });
    for (const [i, x] of [-.444,-.153,.153,.449].entries()) {
      const voice = !!(lit & (1<<i));
      const learned = voice || !!(played & (1 << i)) || full;
      leaf(b, x, 1.554 + .021 * Math.sin(i * 2.13), .036, .26, .565 - .032 * (i % 2),
        i, i % 2 ? 0xc0aa83 : 0xcdb995, learned);
      if (voice) b.cyl(x, .881, .051, .017, .024, .035,
        { ...bronze, color: hues[i], color2:hues[i], seg:6, rx:Math.PI/2 });
    }
    if (full) leaf(b, -.131, .877, .047, .681, .29, 8, 0xad9878);
  });
}

function newWall(b: Batch, y: number) {
  // The folio opens above the existing desk. The reached ground position
  // for the memory reader stays in front of the desk and its ledger.
  b.frame(writing.x - .075, y, writing.z - .238, -.12, () => {
    for (const s of [-1,1]) {
      b.beam(s*.614,.803,.063,s*.66,2.178,-.127,.068,{ ...ash, round: true });
      b.beam(s*.643,1.76,-.127,s*.65,.858,-.42,.046,ash);
    }
    b.box(0,1.103,-.018,1.389,1.029,.079,{ ...teal, taper:.024 });
    b.box(0,1.072,.032,1.462,.085,.123,{ ...ash, taper:.039 });
    b.box(0,2.079,.042,1.483,.064,.106,{ ...ash, rz:-.012 });
    const slots = [-.55,-.275,0,.275,.55];
    for (const [i,x] of slots.entries()) {
      const id = i < 2 ? i : i - 1;
      leaf(b,x,1.985-.032*Math.sin(i*2.25),.051,.236,.616-.038*(i%2),id,
        [0xc5aa80,0xb8a58a,0xb6a58c,0xd1b99a,0xc4ac90][i],i!==2);
    }
    drawMark(b, (u,v)=>[(u-.5)*.21,1.921-.51*v,.105+.02*v],4,.007,0x8a775f);
    // Two dashed footings and a low crown sketch record the fallen mountain
    // along the free bottom edge of the new leaves.
    const sketch = [[-.512,1.24],[-.271,1.245],[-.171,1.3],[.015,1.31],
      [.19,1.28],[.301,1.249],[.492,1.251]];
    for (let i=1;i<sketch.length;i++) {
      const [x0,y0]=sketch[i-1], [x1,y1]=sketch[i];
      b.beam(x0,y0,.063,x1,y1,.061,.013,{ ...bronze, color:0xbdae93, close: true });
    }
  });
}

function liveLeaves(A: Area, parent: THREE.Object3D, y: number) {
  const yStand = A.h(recording.x, recording.z);
  let mesh: THREE.Mesh | null = null;
  let key = '', refresh = 0;
  G.stage?.late.push((dt: number) => {
    const eye = G.camera.position;
    const near = (eye.x - recording.x) ** 2 + (eye.z - recording.z) ** 2 < (mesh?.visible ? 26 : 24) ** 2;
    if (mesh) mesh.visible = near;
    if (!near) return;
    refresh -= dt;
    if (refresh > 0) return;
    refresh = .25;
    const count = Number(G.story?.get('collect:tablet')) || 0;
    const full = !!G.quests?.isDone?.('side_rubbings');
    const ending = !!G.story?.has('game_complete');
    const lit = spires.reduce((v,s,i) => v | (G.story?.spireLit?.(s) ? 1<<i : 0),0);
    const fragments: { learned: boolean }[] = G.collectibles?.voices?.() ?? [];
    const played = fragments.reduce((v,n,i) => v | (n.learned ? 1<<i : 0),0);
    const next = `${count<4?0:1}/${full}/${ending}/${lit}/${played}`;
    if (next === key) return;
    key = next;
    if (mesh) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh = null;
    }
    if (count < 4 && !lit && !full && !ending) return;
    const b = new Batch(0x291fb7);
    rubbedVoices(b,yStand,count,full,played,lit);
    if (ending) newWall(b,y);
    mesh = b.build(makePropMaterial(A.dust), 'Onnoway’s recorded Voices and memories');
    mesh.castShadow = false;
    parent.add(mesh);
  });
}

export function dressArchive(A: Area, detail: Batch, parent: THREE.Object3D, y: number) {
  archiveCanopy(A,detail,y);
  oldTablets(A,detail);
  readingDesk(A,detail,y);
  drum(A.props,detail,y);
  liveLeaves(A,parent,y);
}
