// What stands in the room's world but is built by its game, not by its world, so buildWorld never made it: the ram's apple tree
// (fx/appleTree.ts), the belfry's two bells on their booms (world/belfry/lures.ts), and the swallow vanes at both ends of the wind
// roads (fx/airwayView.ts), and Tam's tools on the bench (world/kitewick/launchActing.ts). The numbers are the room's own; what falls, rings or swings when somebody plays is left out.
// tools/missing.ts lists what the running room holds and this zone doesn't.
import { InstancedMesh, Mesh, Object3D, Vector3 } from 'three';
import type { BufferGeometry, Group } from 'three';
import { LAYER_SHADOW } from './cuts/engine.ts';
import { growLeaves } from './room/render/canopy.ts';
import { propMaterialDouble } from './room/render/materials.ts';
import { hexRgb, KIND, MeshBuilder, type Paint } from './room/util/meshBuilder.ts';
import { smoothstep } from './room/util/noise.ts';
import { Rng } from './room/util/rng.ts';
import { detail } from './room/world/artDistance.ts';
import { bronze, gold, sky, soot, SPAN, teal, TOWER_TURN } from './room/world/belfry/tower.ts';
import { broadTree } from './room/world/crownGrowth.ts';
import { beam, brass, hemp, P, PI, redwood, SIDES, TAU } from './room/world/kitewick/craft.ts';
import { isMillstoneRoad } from './room/world/millstoneRoutes.ts';
import type { Zone } from './room/world/zone.ts';

const v = (x = 0, y = 0, z = 0): Vector3 => new Vector3(x, y, z), { sin, cos } = Math;
const mix = (a: number, b: number, t: number): number => { const k = Math.min(1, Math.max(0, t)), c = (s: number): number => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k); return (c(16) << 16) | (c(8) << 8) | c(0); };

/** One apple: a closed surface of 12 x 8, its stem and one leaf. */
function apple(): BufferGeometry {
  const b = new MeshBuilder(), rows = [[0, -.084], [.047, -.106], [.086, -.088], [.117, -.039], [.13, .034], [.113, .084], [.076, .112], [.033, .098], [0, .064]] as const, W = 12, H = rows.length - 1;
  const at = (i: number, j: number): Vector3 => { const a = TAU * i / W, lobe = cos(a * 5), [r, y] = rows[j]!, d = r * (1 + .034 * lobe); return v(d * sin(a), y + .044 * r * lobe, d * cos(a)); };
  const X = v(), Y = v(), N = v(), base = b.vertexCount;
  for (let j = 0; j <= H; j++) for (let i = 0; i < W; i++) {
    const a = TAU * i / W, t = j / H, p = at(i, j), warm = (.44 + .42 * cos(a + 1.9) + .08 * sin(a * 4) + .06 * sin(a * 5)) * t ** .57;
    X.subVectors(at((i + 1) % W, j), at((i + W - 1) % W, j)); Y.subVectors(at(i, Math.min(H, j + 1)), at(i, Math.max(0, j - 1))); N.crossVectors(X, Y);
    if (N.lengthSq() < 1e-23) N.set(0, j === 0 ? -1 : 1, 0); N.normalize();
    const c = hexRgb(mix(mix(0x830d27, 0xfd2920, smoothstep(0, .52, t)), 0xffcb3a, warm));
    b.rawVertex(p.x, p.y, p.z, N.x, N.y, N.z, c[0], c[1], c[2], j === 8 ? .5 : .97, KIND.plain, 0, 0, .17, undefined, 21);
    if (j < H) { const q = base + j * W + i, n = base + j * W + (i + 1) % W; b.rawTri(q, n, q + W); b.rawTri(n, n + W, q + W); }
  }
  b.pole(v(0, .074, 0), v(-.033, .183, .022), .012, 5, { color: 0x572727 }, .008);
  b.tri(v(-.026, .147, .018), v(.036, .185, .089), v(.11, .195, .055), { color: 0x7caa36, sss: .59 });
  b.tri(v(-.026, .147, .018), v(.11, .195, .055), v(.053, .167, .009), { color: 0xadc437, sss: .63 });
  return b.build();
}

/** The old tree at the mouth of the Orchard, with its hundred apples still on it. */
function appleTree(zone: Zone): void {
  const site = zone.h.sites.pos('westgate_apple'); if (!site) throw new Error('the room has no place for its apple tree any more');
  const root = new Object3D() as Group, b = new MeshBuilder(), r = new Rng(7464), seats: { seat: Vector3; yaw: number; tilt: number; scale: number }[] = [];
  root.name = 'Orchard • the ram’s tree'; root.position.copy(site); zone.h.scene.add(root); root.updateMatrixWorld(true);
  broadTree(b, 0, 0, 0, 1.28, 5.52, v(-.89, 5.52, .86), 2.72, { lo: 0x294630, hi: 0xcade43 }, { lo: 0x47252b, hi: 0xa0673d }, 'round', (fork, top, radius, index) => {
    const n = index < 4 ? 17 : 16;
    for (let i = 0; i < n; i++) {
      const row = i % 5, theta = row * 2.39996 + index * .83;
      const q = top.clone().add(v(cos(theta) * radius * .72, -radius * (.37 + .21 * sin(theta * 1.8)), sin(theta) * radius * .72));
      const seat = q.clone().add(v(r.range(-.29, .24), r.range(-.61, -.21), r.range(-.31, .29)));
      if (i < 5) b.pole(fork, q, .027, 5, { color: 0x765334 }, .011);
      const scale = r.range(.83, 1.39), yaw = r.range(0, PI * 2);
      b.pole(q, v(seat.x - .02, seat.y + .148 * scale, seat.z), .0083, 4, { color: 0x743828 }, .005);
      // The room draws two more numbers for how an apple falls: they stay, or every one after them would hang elsewhere.
      r.next(); r.range(5, 12);
      seats.push({ seat, yaw, tilt: r.range(-.23, .23), scale });
    }
  });
  for (let i = 0; i < 3; i++) { b.push().translate(-.09, 1.27 + i * .078, .15).rotateZ(.14).rotateX(.14); b.ring(.373, .046, 6, 19, { color: i === 1 ? 0xffcc46 : 0xb72922 }); b.pop(); }
  const stem = new Mesh(b.build(), propMaterialDouble()); stem.name = 'Orchard • the ram’s tree • wood'; stem.layers.enable(LAYER_SHADOW); root.add(stem);
  growLeaves(b, root, zone.h.world, true);
  const fruit = new InstancedMesh(apple(), propMaterialDouble(), seats.length), pose = new Object3D(); fruit.name = 'Orchard • the hundred apples'; fruit.layers.enable(LAYER_SHADOW);
  seats.forEach((f, i) => { pose.position.copy(f.seat); pose.rotation.set(f.tilt, f.yaw, 0); pose.scale.setScalar(f.scale); pose.updateMatrix(); fruit.setMatrixAt(i, pose.matrix); });
  // The room stops drawing them at 67 m, all at once. Here they shrink away behind that.
  fruit.userData.close = true; fruit.userData.until = { gone: 120, thin: 80, rounder: 8 }; root.add(fruit);
}

function casting(b: MeshBuilder, blue: boolean): void {
  const glaze = blue ? teal : bronze;
  b.lathe([[.031, -.275], [.28, -.358], [.388, -.633], [.632, -1.233], [.746, -1.317], [.734, -1.248], [.606, -1.153], [.52, -.943], [.408, -.446], [.296, -.224], [.097, -.185], [.031, -.275]], 24, glaze);
  b.ring(.705, .048, 6, 27, gold, 0, -1.277); b.ring(.558, .036, 6, 22, sky, 0, -1.032); b.ring(.413, .035, 5, 22, gold, 0, -.444); b.torus(.162, .051, 6, 14, bronze, 0, -.088);
  const close = detail(b, 'near');
  for (let i = 0; i < 12; i++) {
    b.push().rotateY(i * TAU / 12); b.beam(v(0, -.43, .398), v(0, -1.013, .559), .029, gold);
    b.push().rotateY(TAU / 24); b.quad(v(0, -.496, .437), v(-.089, -.733, .492), v(0, -.968, .558), v(.089, -.733, .492), gold, true); b.blob(.046, .109, .045, 0, blue ? bronze : teal, 0, -.733, .501);
    b.pop().pop();
  }
  close();
}

/** The two bells of the sunken belfry, at rest. */
function lureBells(z: Zone): void {
  const c = z.pt('sunken_belfry', 0, 0);
  for (const sign of SIDES) {
    const it = z.h.sites.interactable(sign < 0 ? 'belfry_lure_bell_1' : 'belfry_lure_bell_2'); if (!it) throw new Error('the room has no place for a bell of its belfry any more');
    const high = sign < 0 ? 3.91 : 4.314, pos = it.pos, a = TOWER_TURN + PI * .25, x = c.x + sin(a) * SPAN * Math.SQRT2 * sign - pos.x, zz = c.z + cos(a) * SPAN * Math.SQRT2 * sign - pos.z;
    const frame = z.piece(({ b }) => {
      const above = c.y + 6.061 - pos.y, head = v(0, high + .54, 0), tie = v(x, above, zz), brace = v(x, above - 2.5, zz), wood = { color: 0x663439, grain: true } as const;
      b.beam(tie, head, .29, wood, .283); b.beam(brace, head.clone().lerp(tie, .26), .203, wood); b.pole(v(x, above + 2.018, zz), head, .042, 7, hemp);
      b.cyl(.173, .173, .573, 8, bronze, 0, high + .036); b.pole(v(-.359, high, 0), v(.359, high, 0), .073, 8, soot);
      for (const s of SIDES) { b.box(.103, .422, .187, gold, s * .189, high + .063, 0); b.pole(v(s * .27, high, 0), v(s * .356, high, 0), .109, 8, gold); }
      b.torus(.274, .038, 5, 18, bronze, 0, high + .904); b.blob(.128, .196, .13, 1, sky, 0, high + .915);
    });
    frame.name = `${it.name} • boom`; frame.position.copy(pos);
    const hood = z.piece(({ b }) => casting(b, sign < 0)), tongue = z.piece(({ b }) => {
      b.cyl(.046, .064, 1.292, 8, soot, 0, -1.292); b.sphere(.178, 12, 7, bronze, 0, -1.191); b.ring(.171, .022, 5, 12, gold, 0, -1.19); b.cyl(.034, .035, .6, 7, hemp, 0, -1.862); b.torus(.099, .029, 5, 12, gold, 0, -1.906);
    });
    hood.name = it.name; hood.position.y = high; frame.add(hood); hood.add(tongue);
  }
}

const oak: Paint = { color: 0x6b3a2a, grain: true }, gilt: Paint = { color: 0xefaf53, kind: KIND.metal }, scarlet: Paint = { color: 0xc53027, finish: 16, sss: .51 }, ivory: Paint = { color: 0xffefbe, finish: 16, sss: .55 }, windglass: Paint = { color: 0x4ddfeb, emissive: 1.9, kind: KIND.glow };
function weathervane(b: MeshBuilder, at: Vector3, toward: Vector3, arrival: boolean, ground: (x: number, z: number) => number | null): void {
  const yaw = Math.atan2(toward.x - at.x, toward.z - at.z);
  b.push().translate(at.x, at.y, at.z).rotateY(yaw);
  for (const sign of SIDES) {
    b.push().translate(sign * 2.85, -1.55, 0);
    const foot = ground(at.x + sign * 2.85 * cos(yaw), at.z - sign * 2.85 * sin(yaw)), offset = Math.min(0, (foot ?? at.y - 3.5) - at.y + 1.36);
    b.cyl(.11, .19, 5.43 - offset, 10, oak, 0, offset);
    for (const y of [1.2, 1.39, 3.55, 4.45, 4.89, 5.12]) b.cyl(.175, .191, .098, 10, gilt, 0, y);
    b.cone(.24, .65, 8, windglass, 0, 5.52); b.pole(v(0, 3.42, 0), v(-sign * .79, 4.42, 0), .065, 6, oak); b.pole(v(.28 * sign, 4.45, 0), v(-sign * 1.3, 4.45, 0), .071, 7, gilt);
    b.push().translate(-sign * .61, 4.44, .05); b.tri(v(-.58, 0, 0), v(.58, 0, 0), v(0, -1.86, .38), { ...scarlet, sway: .14 }, true); b.quad(v(-.32, -.63, .152), v(0, -.31, .087), v(.32, -.63, .152), v(0, -1.21, .273), arrival ? windglass : ivory, true); b.pop();
    b.pop();
  }
  b.pop();
}
/** A pair of masts with red cloth at both ends of every wind road that isn't the mill's own. */
function swallowVanes(zone: Zone): void {
  const b = new MeshBuilder();
  for (const def of zone.windRoads.definitions.values()) {
    if (isMillstoneRoad(def.id)) continue;
    const way = def.lanes[0]!.points;
    weathervane(b, def.start, way[1]!, false, (x, z) => zone.isl(def.from).topY(x, z)); weathervane(b, def.end, way[way.length - 2]!, true, (x, z) => zone.isl(def.to).topY(x, z));
  }
  if (b.isEmpty()) return;
  const mesh = new Mesh(b.build(), propMaterialDouble()); mesh.name = 'Wind roads • paired swallow vanes'; mesh.layers.enable(LAYER_SHADOW); zone.h.scene.add(mesh);
}

/** Tam's clutch for the village's bridle and the copper mallet, laid down beside the stock. */
function tamsTools(z: Zone): void {
  const deck = z.kitewick; if (!deck) throw new Error('the room has no Kitewick any more');
  const rivet: Paint = { color: 0x53363d, kind: KIND.metal }, bright: Paint = { color: 0xffca62, kind: KIND.metal }, paint: Paint = { color: P.red, finish: 16 }, knob = v(-15.316, 1.286, -5.835);
  const foot = z.piece(({ b }) => {
    b.box(.37, .029, .254, redwood, 0, -.094, 0); b.box(.171, .126, .173, beam, -.091, -.063, -.169); b.box(.202, .014, .192, brass, -.091, -.008, -.169); b.box(.162, .016, .158, redwood, -.091, -.007, -.163);
    b.box(.348, .051, .248, brass, 0, -.057, 0); b.cyl(.088, .111, .048, 11, rivet, 0, -.04, 0); b.cyl(.091, .094, .011, 11, bright, 0, -.011, 0);
    for (const s of SIDES) { b.beam(v(.161 * s, -.09, .079), v(.14 * s, -.321, .713), .039, brass); b.box(.039, .053, .12, beam, .147 * s, -.021, 0); b.blob(.011, .012, .015, 0, brass, s * .147, 0, .052); }
    b.box(.394, .371, .087, beam, 0, -.324, .743); b.cyl(.012, .012, .18, 6, rivet, 0, -.25, .706);
    for (let j = 0; j < 2; j++) b.pole(v(-.13, -.61, .766), v(-.13, -1.07, .95 + j * .05), .023, 6, hemp);
  });
  foot.name = 'Tam • bridle clutch'; foot.position.copy(knob).add(v(-.346, -.124, 0)); deck.node.add(foot);
  const gear = z.piece(({ b }) => {
    b.torus(.143, .016, 5, 18, brass); b.torus(.127, .007, 5, 18, redwood);
    for (let i = 0; i < 12; i++) { b.push().rotateZ(i * PI / 6); if (i % 2 === 0) b.box(.021, .136, .024, brass, 0, .065, 0); b.box(.042, .053, .04, redwood, 0, .158, 0); b.box(.043, .023, .041, bright, 0, .177, 0); b.pop(); }
    b.torus(.054, .017, 5, 12, redwood); b.blob(.048, .048, .041, 1, bright, 0, 0, .017); b.blob(.025, .025, .014, 1, rivet, 0, 0, .052);
    for (const s of SIDES) b.box(.022, .02, .058, paint, .031 * s, .121, 0);
  });
  gear.name = 'Tam • ratchet'; gear.position.set(0, -.326, .83); foot.add(gear);
  const hammer = z.piece(({ b }) => {
    b.pole(v(.088, 0, 0), v(-.406, 0, 0), .029, 11, redwood); b.pole(v(.088, 0, 0), v(.117, 0, 0), .038, 10, brass); b.pole(v(-.101, 0, 0), v(-.083, 0, 0), .033, 10, bright);
    for (let j = 0; j < 7; j++) b.pole(v(-.079 + .021 * j, 0, 0), v(-.058 + .021 * j, 0, 0), .032, 10, j % 2 ? paint : beam);
    b.push().translate(-.346, 0, 0); b.cyl(.082, .077, .144, 12, rivet, 0, -.077, 0);
    for (const s of SIDES) { b.cyl(.082, .081, .036, 14, brass, 0, -.021 + .079 * s, 0); b.cyl(.071, .072, .026, 14, beam, 0, s * .111 - .013, 0); b.blob(.041, .042, .011, 1, bright, 0, 0, .079 * s); b.blob(.027, .029, .012, 1, paint, 0, 0, .087 * s); }
    b.pop();
  });
  hammer.name = 'Tam • copper mallet'; hammer.position.copy(knob).add(v(-.091, 0, -.163)); deck.node.add(hammer);
}

export function standing(zone: Zone): void { appleTree(zone); lureBells(zone); swallowVanes(zone); tamsTools(zone); }
