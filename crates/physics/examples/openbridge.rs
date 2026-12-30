//! Opens Sky Reach's barred bridges in the file of its solids, so that the ring road leads into each gate:
//! `openbridge OLD.solid NEW.solid [fence] [ramp] [wide]`
//!
//! `fence` takes out the bars across each bridge with their middle post and the banner's pole, 7.3 m out from its gate; what
//! is drawn there stays, and so do the two end posts. `ramp` adds a
//! way over the wall at the road's edge and down onto the deck, closed below and at its sides. `wide` makes the ramp a block as wide as the cutting, down to its floor: nobody
//! gets beside it or under the road, and whoever comes down beside the bridge slides onto its deck. All other pages stay as they are, byte for byte.

use format::coder::{self, solid::Triangles, write::Written};
use format::solid::{LAND, SLOT, Solid, SolidPage, hash8, write_tables};
use glam::Vec3;

const GATES: [&str; 4] = ["south", "west", "north", "east"];
/// From metres along, height and metres out to the zone's own, and back.
fn at(gate: usize, s: f32, y: f32, u: f32) -> Vec3 {
    [Vec3::new(s, y, u), Vec3::new(-u, y, s), Vec3::new(s, y, -u), Vec3::new(u, y, s)][gate]
}
fn of(gate: usize, p: Vec3) -> (f32, f32) {
    [(p.x, p.z), (p.z, -p.x), (p.x, -p.z), (p.z, p.x)][gate]
}

/// For each gate: how far out its fence stands, and the foot of the fence's posts.
const FENCES: [(f32, f32); 4] = [(253.25, -0.91), (254.5, -0.81), (257.25, -0.49), (257.75, -0.30)];
/// Boxes that hold the fence's triangles whole and no others: half the width, and from where to where over the posts' foot.
const BARS: [(f32, f32, f32); 3] = [(1.42, 0.58, 1.20), (0.10, -0.05, 2.15), (0.72, 1.94, 2.08)];

/// The bridge's deck so many metres out: it hangs from the gate's edge, 46 m long.
fn deck(gate: usize, u: f32) -> f32 {
    let (out, foot) = FENCES[gate];
    let t = (u - (out - 7.0)) / 46.0;
    foot + 0.85 - 3.0 * t - 9.6 * t * (1.0 - t)
}

/// The road's edge: the wall over the passage stands from `MOUTH` to `BACK`, `TOP` high.
const MOUTH: f32 = 272.6;
const BACK: f32 = 273.05;
const TOP: f32 = 0.42;
/// Half as wide as the ramp is at the road, and between the bridge's rails.
const WIDE: f32 = 1.5;
const DECK: f32 = 1.31;

fn pack(t: &Triangles) -> Vec<u8> {
    Written::solid(t).and_then(|w| w.pack_solid(coder::Tables::ours())).expect("packed")
}

/// Half the cutting's width and a little into its walls, half the way between the ropes, and below the cutting's floor.
const CUT: f32 = 3.15;
const FREE: f32 = 1.25;
const FLOOR: f32 = -9.5;

/// The wide ramp: in its middle the way down to the deck, at both sides a shelf as high as the wall at the road, and between
/// them a face too steep to stand on. Below, all of it is closed.
fn block(g: usize, end: f32, foot: f32) -> Vec<[Vec3; 3]> {
    let mut list = vec![];
    let mut face = |c: &[[f32; 3]], to: [f32; 3]| {
        let to = at(g, to[0], to[1], to[2]);
        let c: Vec<Vec3> = c.iter().map(|p| at(g, p[0], p[1], p[2])).collect();
        for k in 2..c.len() {
            let n = (c[k - 1] - c[0]).cross(c[k] - c[0]);
            assert!(n.dot(to).abs() > 1e-4);
            list.push(if n.dot(to) > 0.0 { [c[0], c[k - 1], c[k]] } else { [c[0], c[k], c[k - 1]] });
        }
    };
    let up = [0.0, 1.0, 0.0];
    let (road, low) = (BACK + 0.85, -0.3);
    face(&[[-FREE, foot, end], [FREE, foot, end], [FREE, TOP, MOUTH], [-FREE, TOP, MOUTH]], up);
    face(&[[-CUT, TOP, MOUTH], [CUT, TOP, MOUTH], [CUT, TOP, BACK], [-CUT, TOP, BACK]], up);
    face(&[[-CUT, TOP, BACK], [CUT, TOP, BACK], [CUT, -0.02, road], [-CUT, -0.02, road]], up);
    for k in [-1.0, 1.0] {
        let (f, c) = (k * FREE, k * CUT);
        face(&[[f, TOP, MOUTH], [f, foot, end], [c, TOP, end]], up);
        face(&[[f, TOP, MOUTH], [c, TOP, end], [c, TOP, MOUTH]], up);
        face(&[[0.0, FLOOR, end], [c, FLOOR, end], [c, TOP, end], [f, foot, end], [0.0, foot, end]], [0.0, 0.0, -1.0]);
        face(&[[c, FLOOR, end], [c, FLOOR, MOUTH], [c, TOP, MOUTH], [c, TOP, end]], [k, 0.0, 0.0]);
        face(&[[c, low, MOUTH], [c, low, road], [c, -0.02, road], [c, TOP, BACK], [c, TOP, MOUTH]], [k, 0.0, 0.0]);
    }
    face(&[[-CUT, FLOOR, end], [CUT, FLOOR, end], [CUT, FLOOR, MOUTH], [-CUT, FLOOR, MOUTH]], [0.0, -1.0, 0.0]);
    face(&[[-CUT, FLOOR, MOUTH], [CUT, FLOOR, MOUTH], [CUT, low, MOUTH], [-CUT, low, MOUTH]], [0.0, 0.0, 1.0]);
    face(&[[-CUT, low, MOUTH], [CUT, low, MOUTH], [CUT, low, road], [-CUT, low, road]], [0.0, -1.0, 0.0]);
    face(&[[-CUT, low, road], [CUT, low, road], [CUT, -0.02, road], [-CUT, -0.02, road]], [0.0, 0.0, 1.0]);
    list
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let has = |w: &str| args[2..].iter().any(|a| a == w);
    let file = std::fs::read(&args[0]).expect("the solids");
    let (len, rest) = file.strip_prefix(b"WSSOLID1").expect("solids").split_first_chunk::<8>().expect("a length");
    let (tables, raw) = rest.split_at(u64::from_le_bytes(*len) as usize);
    let words: Vec<u32> = tables.as_chunks::<4>().0.iter().map(|b| u32::from_le_bytes(*b)).collect();
    let old = Solid::parse(bytemuck::cast_slice(&words), raw.len() as u64).expect("good tables");
    let mut pages = old.pages.to_vec();
    let mut stored: Vec<Vec<u8>> = pages.iter().map(|p| raw[p.offset as usize..][..p.stored as usize].to_vec()).collect();
    let mut gone: [Vec<Vec3>; 4] = Default::default();
    let mut room = Box::new([0u32; SLOT]);
    for i in 0..pages.len() {
        let p = pages[i];
        let (min, max) = (Vec3::from(p.min), Vec3::from(p.max));
        let meets = (0..4).any(|g| {
            let (a, b) = (at(g, -2.3, 0.0, 245.0), at(g, 2.3, 0.0, 274.0));
            let (lo, hi) = (a.min(b), a.max(b));
            min.x < hi.x && max.x > lo.x && min.z < hi.z && max.z > lo.z
        });
        if p.kind != LAND || !meets {
            continue;
        }
        old.unpack(i, &stored[i], &mut room).expect("a page");
        let mut t = coder::solid::triangles(&room[..]).expect("triangles");
        let place = |q: [u16; 3]| Vec3::from(t.origin) + t.step * Vec3::from(q.map(f32::from));
        let mut out = vec![];
        for (n, c) in t.tris.iter().enumerate() {
            if c[0] == c[1] || c[1] == c[2] || c[2] == c[0] {
                continue;
            }
            let c = c.map(|k| place(t.points[k as usize]));
            for g in 0..4 {
                let q = c.map(|p| of(g, p));
                let y = c.map(|p| p.y);
                let (u, foot) = FENCES[g];
                let inside = |&(half, lo, hi): &(f32, f32, f32)| {
                    q.iter().all(|q| q.0.abs() < half && (q.1 - u).abs() < 0.09)
                        && y.iter().all(|y| (lo..hi).contains(&(y - foot)))
                };
                if BARS.iter().any(inside) {
                    out.push(n);
                    gone[g].extend(c);
                }
            }
        }
        if has("fence") && !out.is_empty() {
            for &n in &out {
                (t.tris[n], t.kinds[n]) = ([0; 3], 0);
            }
            stored[i] = pack(&t);
            println!("page {i}: {} triangles out", out.len());
        }
    }
    for g in 0..4 {
        let (mut lo, mut hi) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
        gone[g].iter().for_each(|p| (lo, hi) = (lo.min(*p), hi.max(*p)));
        println!("{}: fence of {} triangles, {lo:.2} to {hi:.2}", GATES[g], gone[g].len() / 3);
        if !has("ramp") {
            continue;
        }
        let height = |u: f32| deck(g, u);
        let slope = 30f32.to_radians().tan();
        let down = |u: f32| TOP - (MOUTH - u) * slope;
        let mut end = MOUTH;
        while down(end) > height(end) {
            end -= 0.02;
        }
        let narrow = MOUTH - (TOP + 0.5) / slope;
        println!("  ramp from 0 at {:.2} over {TOP} at {BACK} down to {:.2} at {end:.2}, deck there {:.2}", BACK + 0.85, down(end), height(end));
        // Its top, from inside outwards, with half its width there, and its underside.
        let shape = [
            (end, down(end), DECK, down(end) - 0.02),
            (narrow, down(narrow), DECK, height(narrow) - 0.1),
            (MOUTH, TOP, WIDE, height(MOUTH) - 0.1),
            (BACK, TOP, WIDE, -0.3),
            (BACK + 0.85, -0.02, WIDE, -0.3),
        ];
        let mut list: Vec<[Vec3; 3]> = vec![];
        if has("wide") {
            list.extend(block(g, end, down(end)));
        }
        let mut quad = |q: [Vec3; 4], to: Vec3| {
            for c in [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] {
                let n = (c[1] - c[0]).cross(c[2] - c[0]);
                if n.length() > 1e-4 {
                    list.push(if n.dot(to) > 0.0 { c } else { [c[0], c[2], c[1]] });
                }
            }
        };
        let side = at(g, 1.0, 0.0, 0.0);
        let outwards = at(g, 0.0, 0.0, 1.0);
        for w in shape.windows(2).filter(|_| !has("wide")) {
            let ((u, y, h, l), (v, z, i, m)) = (w[0], w[1]);
            quad([at(g, -h, y, u), at(g, h, y, u), at(g, i, z, v), at(g, -i, z, v)], Vec3::Y);
            quad([at(g, -h, l, u), at(g, h, l, u), at(g, i, m, v), at(g, -i, m, v)], -Vec3::Y);
            for k in [-1.0, 1.0] {
                quad([at(g, k * h, y, u), at(g, k * i, z, v), at(g, k * i, m, v), at(g, k * h, l, u)], side * k);
            }
        }
        for ((u, y, h, l), to) in [(shape[0], -outwards), (shape[4], outwards)].into_iter().filter(|_| !has("wide")) {
            quad([at(g, -h, y, u), at(g, h, y, u), at(g, h, l, u), at(g, -h, l, u)], to);
        }
        let (mut lo, mut hi) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
        list.iter().flatten().for_each(|p| (lo, hi) = (lo.min(*p), hi.max(*p)));
        let step = 1.0 / 512.0;
        let mut t = Triangles { kind: LAND, origin: lo.to_array(), step, ..Default::default() };
        for c in &list {
            t.tris.push(c.map(|p| {
                let q = ((p - lo) / step).to_array().map(|v| v.round() as u16);
                let k = t.points.iter().position(|o| *o == q).unwrap_or_else(|| {
                    t.points.push(q);
                    t.points.len() - 1
                });
                k as u16
            }));
            t.kinds.push(3);
        }
        t.tris.resize(t.tris.len().next_multiple_of(8), [0; 3]);
        t.kinds.resize(t.tris.len(), 0);
        println!("  {} triangles", list.len());
        pages.push(SolidPage { min: (lo - step).to_array(), max: (hi + step).to_array(), kind: LAND, ..Default::default() });
        stored.push(pack(&t));
    }
    let mut offset = 0;
    for (p, s) in pages.iter_mut().zip(&stored) {
        (p.offset, p.stored, p.hash) = (offset, s.len() as u32, hash8(s));
        offset += p.stored;
    }
    let tables = write_tables(old.head.error, &pages, old.shapes, old.needs);
    let words: Vec<u32> = tables.as_chunks::<4>().0.iter().map(|b| u32::from_le_bytes(*b)).collect();
    let new = Solid::parse(bytemuck::cast_slice(&words), offset as u64).expect("good tables");
    let mut same = 0;
    for (i, s) in stored.iter().enumerate() {
        new.unpack(i, s, &mut room).expect("a page that reads again");
        same += usize::from(i < old.pages.len() && old.pages[i].hash == new.pages[i].hash);
    }
    println!("{} pages, {same} of the {} old ones the same; tables {} bytes", pages.len(), old.pages.len(), tables.len());
    let mut file = b"WSSOLID1".to_vec();
    file.extend((tables.len() as u64).to_le_bytes());
    file.extend(tables);
    file.extend(stored.concat());
    std::fs::write(&args[1], file).expect("written");
}
