//! Where the top of something solid lies in the air above all that is drawn under it, and somebody can stand there:
//! `cargo run --release -p cook --example tops -- zone.wshard [zone.carries]`
//!
//! It takes the finished file, so what players have. In a grid of 15 cm it looks at every solid face that a walker stands on
//! (steeper than 50 degrees they slide), with 1.8 m of room above, and at the finest drawn shapes of the same place. A place counts
//! if nothing is drawn within 20 cm of the solid top, whether above or below, over at least 30 x 30 cm in one piece. What carries
//! people is looked at in its own metres, at rest, with what hangs on it. One line of JSON for each place.
//! `drop`: metres down to the nearest drawn thing, the largest of the place, and where; `none`: the part of it with nothing
//! drawn below at all. `in`: the part that has something drawn over it within a person's height, so whoever stands
//! there stands in it. `foot`: it holds only whoever is on foot, which is how zones write unseen kerbs. `from`: how one gets
//! there from solid ground beside it: walk (50 cm up at most), jump (1.2 m), or drop (from above), else nothing.
use format::solid::{COPIES, DOUBLE, ON_FOOT, SHAPES, SLOT, Solid, SolidView};
use format::{ClipKey, Mover, NONE, Page, Shard, page_kind};
use glam::{Affine3A, Quat, Vec3};
use rayon::prelude::*;
use std::collections::{BTreeMap, HashMap};

const GRID: f32 = 0.15;
const SIDE: usize = 256;
const AWAY: f32 = 0.2;
const TALL: f32 = 1.8;
/// 0.643 = the cosine of 50 degrees.
const FLAT: f32 = 0.643;
type Tri = [Vec3; 3];

struct Hard { t: Tri, kind: u8 }
/// Something drawn, its box, and the numbers of its triangles.
struct Drawn { low: Vec3, high: Vec3, to: Affine3A, model: usize }
#[derive(Clone, Copy)]
struct Fault { y: f32, drop: f32, inside: bool, kind: u8 }

fn pose(movers: &[Mover], keys: &[ClipKey], index: usize) -> Affine3A {
    let (mut out, mut at) = (Affine3A::IDENTITY, index as i32);
    for _ in 0..8 {
        let Some(m) = usize::try_from(at).ok().and_then(|i| movers.get(i)) else { break };
        let k = &keys[m.first_key as usize..][..m.key_count as usize];
        if !k.is_empty() {
            let t = if m.kind == 0 && m.period > 0.0 { m.phase.rem_euclid(1.0) } else { 0.0 };
            let next = k.partition_point(|k| k.time <= t).max(1);
            let (a, b) = (&k[next - 1], &k[next.min(k.len() - 1)]);
            let mut f = if b.time > a.time { (t - a.time) / (b.time - a.time) } else { 0.0 };
            if m.ease == 1 { f = f * f * (3.0 - 2.0 * f); }
            let turn = Quat::from_array(a.rot).slerp(Quat::from_array(b.rot), f);
            out = Affine3A::from_rotation_translation(turn, Vec3::from(a.pos).lerp(b.pos.into(), f)) * out;
        }
        at = m.parent;
    }
    out
}

/// Every point of the grid that a triangle covers, seen from above, and its height there.
fn over(t: &Tri, tile: (i32, i32), mut each: impl FnMut(usize, f32)) {
    let [a, b, c] = *t;
    let (u, v) = (b - a, c - a);
    let up = u.z * v.x - u.x * v.z;
    if up.abs() < 1e-9 { return; }
    let first = [tile.0 * SIDE as i32, tile.1 * SIDE as i32];
    let (low, high) = (a.min(b).min(c) / GRID, a.max(b).max(c) / GRID);
    let from = [(low.x.ceil() as i32).max(first[0]), (low.z.ceil() as i32).max(first[1])];
    let to = [(high.x.floor() as i32).min(first[0] + SIDE as i32 - 1), (high.z.floor() as i32).min(first[1] + SIDE as i32 - 1)];
    for x in from[0]..=to[0] {
        for z in from[1]..=to[1] {
            let (px, pz) = (x as f32 * GRID - a.x, z as f32 * GRID - a.z);
            let (s, t) = ((pz * v.x - px * v.z) / up, (px * u.z - pz * u.x) / up);
            if s >= -1e-4 && t >= -1e-4 && s + t <= 1.0001 {
                each((x - first[0]) as usize * SIDE + (z - first[1]) as usize, a.y + s * u.y + t * v.y);
            }
        }
    }
}

fn ends<'a>(p: impl Iterator<Item = &'a Vec3>) -> (Vec3, Vec3) {
    p.fold((Vec3::INFINITY, Vec3::NEG_INFINITY), |(l, h), p| (l.min(*p), h.max(*p)))
}

/// One frame: the zone, or a mover. All that is solid in it, and all that is drawn.
fn look(who: &str, hard: &[Hard], drawn: &[Drawn], shapes: &[Vec<(Vec3, Vec3, Vec<Tri>)>], say: &str) {
    let wide = SIDE as f32 * GRID;
    let mut tiles: BTreeMap<(i32, i32), Vec<u32>> = BTreeMap::new();
    for (i, h) in hard.iter().enumerate() {
        let (low, high) = ends(h.t.iter());
        for x in (low.x / wide).floor() as i32..=(high.x / wide).floor() as i32 {
            for z in (low.z / wide).floor() as i32..=(high.z / wide).floor() as i32 {
                tiles.entry((x, z)).or_default().push(i as u32);
            }
        }
    }
    // By cell of the whole grid: the faults there, and the solid tops that are none.
    type Found = Vec<((i32, i32), Vec<Fault>, Vec<f32>)>;
    let found: Vec<Found> = tiles.par_iter().map(|(&tile, list)| {
        let mut solid: Vec<Vec<(f32, bool, u8)>> = vec![vec![]; SIDE * SIDE];
        for &i in list {
            let h = &hard[i as usize];
            let n = (h.t[1] - h.t[0]).cross(h.t[2] - h.t[0]);
            let up = n.y / n.length().max(1e-12);
            let top = up > FLAT || (h.kind & DOUBLE != 0 && up < -FLAT);
            over(&h.t, tile, |at, y| solid[at].push((y, top, h.kind)));
        }
        // What somebody can stand on: nothing solid from a step above the feet up to the head.
        let mut stand: Vec<Vec<(f32, u8)>> = vec![vec![]; SIDE * SIDE];
        for (all, to) in solid.iter_mut().zip(&mut stand) {
            all.sort_by(|a, b| a.0.total_cmp(&b.0));
            for (i, &(y, top, kind)) in all.iter().enumerate() {
                if top && !all[i + 1..].iter().any(|o| o.0 > y + 0.02 && o.0 < y + TALL) && to.last().is_none_or(|l: &(f32, u8)| y - l.0 > 0.02) { to.push((y, kind)); }
            }
        }
        drop(solid);
        let low = Vec3::new(tile.0 as f32 * wide, f32::NEG_INFINITY, tile.1 as f32 * wide);
        let high = Vec3::new(low.x + wide, f32::INFINITY, low.z + wide);
        let meets = |l: Vec3, h: Vec3| l.x <= high.x && h.x >= low.x && l.z <= high.z && h.z >= low.z;
        // For each of them: is something drawn right there, the next below, the next above.
        let mut near: Vec<Vec<(bool, f32, f32)>> = stand.iter().map(|s| vec![(false, f32::NEG_INFINITY, f32::INFINITY); s.len()]).collect();
        for d in drawn.iter().filter(|d| meets(d.low, d.high)) {
            for (l, h, tris) in &shapes[d.model] {
                let corners = [0, 1, 2, 3, 4, 5, 6, 7].map(|i| d.to.transform_point3(Vec3::new(if i & 1 == 0 { l.x } else { h.x }, if i & 2 == 0 { l.y } else { h.y }, if i & 4 == 0 { l.z } else { h.z })));
                let (l, h) = ends(corners.iter());
                if !meets(l, h) { continue; }
                for t in tris {
                    over(&t.map(|p| d.to.transform_point3(p)), tile, |at, y| {
                        for ((s, _), n) in stand[at].iter().zip(&mut near[at]) {
                            if (y - s).abs() <= AWAY { n.0 = true; } else if y < *s { n.1 = n.1.max(y); } else { n.2 = n.2.min(y); }
                        }
                    });
                }
            }
        }
        let mut out = vec![];
        for at in 0..SIDE * SIDE {
            if stand[at].is_empty() { continue; }
            let cell = (tile.0 * SIDE as i32 + (at / SIDE) as i32, tile.1 * SIDE as i32 + (at % SIDE) as i32);
            let (mut bad, mut good) = (vec![], vec![]);
            for (&(y, kind), n) in stand[at].iter().zip(&near[at]) {
                if n.0 { good.push(y) } else { bad.push(Fault { y, drop: y - n.1, inside: n.2 < y + TALL, kind }) }
            }
            out.push((cell, bad, good));
        }
        out
    }).collect();
    let mut bad: HashMap<(i32, i32), Vec<(Fault, bool)>> = HashMap::new();
    let mut good: HashMap<(i32, i32), Vec<f32>> = HashMap::new();
    for (cell, b, g) in found.into_iter().flatten() {
        if !b.is_empty() { bad.insert(cell, b.into_iter().map(|f| (f, false)).collect()); }
        if !g.is_empty() { good.insert(cell, g); }
    }
    let mut cells: Vec<(i32, i32)> = bad.keys().copied().collect();
    cells.sort_unstable();
    let (mut small, mut places) = (0, 0);
    for start in cells {
        for i in 0..bad[&start].len() {
            if bad[&start][i].1 { continue; }
            bad.get_mut(&start).unwrap()[i].1 = true;
            let (mut todo, mut piece) = (vec![(start, bad[&start][i].0)], vec![]);
            while let Some((c, f)) = todo.pop() {
                piece.push((c, f));
                for (x, z) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                    let n = (c.0 + x, c.1 + z);
                    for o in bad.get_mut(&n).into_iter().flatten() {
                        if !o.1 && (o.0.y - f.y).abs() < 0.2 { o.1 = true; todo.push((n, o.0)); }
                    }
                }
            }
            // Three points each way are 30 cm.
            let has: HashMap<(i32, i32), f32> = piece.iter().map(|(c, f)| (*c, f.y)).collect();
            let room = |c: &(i32, i32)| (0..3).all(|x| (0..3).all(|z| has.contains_key(&(c.0 + x, c.1 + z))));
            if !has.keys().any(room) { small += 1; continue; }
            places += 1;
            let mut from = 0;
            for (c, y) in &has {
                for x in -3..=3 { for z in -3..=3 {
                    for g in good.get(&(c.0 + x, c.1 + z)).into_iter().flatten() {
                        let up = y - g;
                        from = from.max(if up.abs() <= 0.5 { 3 } else if up > 0.0 && up <= 1.2 { 2 } else if (-6.0..0.0).contains(&up) { 1 } else { 0 });
                    }
                } }
            }
            let finite = piece.iter().filter(|p| p.1.drop.is_finite());
            let worst = finite.max_by(|a, b| a.1.drop.total_cmp(&b.1.drop)).unwrap_or(&piece[piece.len() / 2]);
            let part = |f: &dyn Fn(&Fault) -> bool| piece.iter().filter(|p| f(&p.1)).count() as f32 / piece.len() as f32;
            let mut drops: Vec<f32> = piece.iter().map(|p| p.1.drop).collect();
            drops.sort_by(f32::total_cmp);
            let number = |v: f32| if v.is_finite() { format!("{v:.2}") } else { "null".into() };
            println!("{{\"zone\":\"{say}\",\"who\":\"{who}\",\"m2\":{:.2},\"drop\":{},\"middle\":{},\"at\":[{:.2},{:.2},{:.2}],\"none\":{:.2},\"in\":{:.2},\"foot\":{:.2},\"kind\":\"{}\",\"from\":\"{}\"}}",
                piece.len() as f32 * GRID * GRID, number(worst.1.drop), number(drops[drops.len() / 2]), worst.0.0 as f32 * GRID, worst.1.y, worst.0.1 as f32 * GRID,
                part(&|f| !f.drop.is_finite()), part(&|f| f.inside), part(&|f| f.kind & ON_FOOT != 0), format::solid::KINDS.get((worst.1.kind & 15) as usize).unwrap_or(&"?"), ["nothing", "drop", "jump", "walk"][from]);
        }
    }
    let stands: usize = good.values().map(Vec::len).sum::<usize>() + bad.values().map(Vec::len).sum::<usize>();
    eprintln!("{say} {who}: {} solid triangles, {} drawn things, {:.0} m2 to stand on, {places} places in the air, {small} smaller than 30 cm", hard.len(), drawn.len(), stands as f32 * GRID * GRID);
}

fn aligned(b: &[u8]) -> Vec<u128> {
    let mut w = vec![0u128; b.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut w)[..b.len()].copy_from_slice(b);
    w
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a zone file");
    let name = path.rsplit('/').next().unwrap().split('.').next().unwrap().to_string();
    let file = std::fs::read(&path).expect("the file");
    // A finished file is unpacked first. A plain one is taken as it is.
    let words = aligned(&file);
    let file = if Shard::parse(&bytemuck::cast_slice(&words)[..file.len()]).is_ok() { file } else { cook::back::back(&file).expect("a finished file") };
    let words = aligned(&file);
    let bytes = &bytemuck::cast_slice::<u128, u8>(&words)[..file.len()];
    let s = Shard::parse(bytes).expect("a shard");
    // The finest shape of every model.
    let mut shapes: Vec<Vec<(Vec3, Vec3, Vec<Tri>)>> = (0..s.tables.models.len()).map(|_| vec![]).collect();
    for l in cook::levels::read(bytes).expect("its steps").0 {
        if l.from == 0.0 { let (a, b) = ends(l.tris.iter().flatten()); shapes[l.model as usize].push((a, b, l.tris)); }
    }
    let round: Vec<(Vec3, Vec3)> = shapes.iter().map(|m| m.iter().fold((Vec3::INFINITY, Vec3::NEG_INFINITY), |a, b| (a.0.min(b.0), a.1.max(b.1)))).collect();
    // Where they stand, by what moves them (-1: nothing).
    let pages = s.decode_all_pages().expect("its pages");
    let pages = aligned(&pages);
    let pages: &[u8] = bytemuck::cast_slice(&pages);
    let put = |to: Affine3A, model: usize| {
        let (l, h) = round[model];
        let c = [0, 1, 2, 3, 4, 5, 6, 7].map(|i| to.transform_point3(Vec3::new(if i & 1 == 0 { l.x } else { h.x }, if i & 2 == 0 { l.y } else { h.y }, if i & 4 == 0 { l.z } else { h.z })));
        let (low, high) = ends(c.iter());
        Drawn { low, high, to, model }
    };
    let mut drawn: BTreeMap<i32, Vec<Drawn>> = BTreeMap::from([(-1, vec![put(Affine3A::IDENTITY, 0)])]);
    for (i, _) in s.tables.pages.iter().enumerate().filter(|(_, e)| e.kind == page_kind::INSTANCES) {
        let mover = Page::header(&pages[i * format::PAGE_SIZE..][..format::PAGE_SIZE]).expect("its head").mover;
        let (runs, list) = Page::parse_instances(&pages[i * format::PAGE_SIZE..][..format::PAGE_SIZE]).expect("a page of copies");
        for r in runs {
            for c in &list[r.first as usize..][..r.count as usize] {
                let [x, y, z, _] = cook::cook::ball_of_copy(c, [0.0; 4]);
                let q = c.rot.map(|v| v as f32 / 32767.0);
                let q = Quat::from_xyzw(q[0], q[1], q[2], (1.0 - q.iter().map(|v| v * v).sum::<f32>()).max(0.0).sqrt()).normalize();
                // The size along each axis, out of the ball's own reckoning, which gives the place of a point.
                let size = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]].map(|a: [f64; 3]| {
                    let p = cook::cook::ball_of_copy(c, [a[0], a[1], a[2], 0.0]);
                    let way = Vec3::new((p[0] - x) as f32, (p[1] - y) as f32, (p[2] - z) as f32);
                    (q.inverse() * way).dot(Vec3::new(a[0] as f32, a[1] as f32, a[2] as f32))
                });
                let to = Affine3A::from_scale_rotation_translation(Vec3::from(size), q, Vec3::new(x as f32, y as f32, z as f32));
                if !shapes[r.model as usize].is_empty() { drawn.entry(mover).or_default().push(put(to, r.model as usize)); }
            }
        }
    }
    // What is solid and stands still.
    if !s.solid.is_empty() {
        let solid = Solid::parse(s.solid, s.solid_pages.len() as u64).expect("its solid shapes");
        let mut page = Box::new([0u32; SLOT]);
        let open: Vec<Vec<u32>> = solid.pages.iter().enumerate().map(|(i, p)| {
            solid.unpack(i, &s.solid_pages[p.offset as usize..][..p.stored as usize], &mut page).expect("a solid page");
            page.to_vec()
        }).collect();
        let mut hard = vec![];
        let tris = |v: &SolidView<'_>, from: usize, many: usize, to: Option<Affine3A>, out: &mut Vec<Hard>| {
            for (t, k) in v.tris[from..from + many].iter().zip(&v.kinds[from..]) {
                let mut t = t.map(|c| Vec3::from(v.at(v.points[c as usize])));
                if let Some(to) = to {
                    t = t.map(|p| to.transform_point3(p));
                    if to.matrix3.determinant() < 0.0 { t.swap(1, 2); }
                }
                out.push(Hard { t, kind: *k });
            }
        };
        for p in &open {
            let v = SolidView::new(p);
            if v.head.kind == COPIES {
                for c in v.copies {
                    let sh = &solid.shapes[c.shape as usize];
                    let m = c.m;
                    let to = Affine3A::from_cols_array(&[m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10], m[3], m[7], m[11]]);
                    tris(&SolidView::new(&open[sh.page as usize]), sh.first_leaf as usize * format::solid::LEAF, sh.leaves as usize * format::solid::LEAF, Some(to), &mut hard);
                }
            } else if v.head.kind != SHAPES {
                tris(&v, 0, v.tris.len(), None, &mut hard);
            }
        }
        look("land", &hard, &drawn[&-1], &shapes, &name);
    }
    // What carries people, each in its own metres.
    let Some(text) = args.next().map(|p| std::fs::read_to_string(p).expect("the carries")) else { return };
    let (mut who, mut mover, mut points, mut hard): (String, Option<usize>, Vec<Vec3>, Vec<Hard>) = (String::new(), None, vec![], vec![]);
    let done = |who: &str, mover: Option<usize>, hard: &[Hard]| {
        if who.is_empty() { return; }
        let Some(m) = mover else { eprintln!("ERROR {name} {who}: no mover in the file is this one"); return };
        // With what hangs on it, as it stands at the clock's zero.
        let home = pose(s.movers, s.clip_keys, m).inverse();
        let mut all = vec![];
        for (&k, list) in &drawn {
            let (mut at, mut deep) = (k, 0);
            while at >= 0 && at as usize != m && deep < 8 { at = s.movers[at as usize].parent; deep += 1; }
            if at < 0 || at as usize != m { continue; }
            let to = if k as usize == m { Affine3A::IDENTITY } else { home * pose(s.movers, s.clip_keys, k as usize) };
            all.extend(list.iter().map(|d| put(to * d.to, d.model)));
        }
        look(who, hard, &all, &shapes, &name);
    };
    for line in text.lines().skip(1) {
        let (what, rest) = line.split_once(' ').unwrap_or((line, ""));
        let words: Vec<&str> = rest.split_ascii_whitespace().collect();
        match what {
            "mover" => {
                done(&who, mover, &hard);
                hard.clear();
                who = words[0].to_string();
                let n: Vec<f32> = words[1..].iter().map(|w| w.parse().expect("a number")).collect();
                let at = Vec3::new(n[1], n[2], n[3]);
                mover = (0..s.movers.len()).find(|&i| (s.movers[i].period - n[0]).abs() < 0.01 && Vec3::from(pose(s.movers, s.clip_keys, i).translation).distance(at) < 0.1);
            }
            "points" => points = words.chunks(3).map(|p| Vec3::from([0, 1, 2].map(|i| p[i].parse::<f32>().expect("a number") * 0.01))).collect(),
            "faces" => {
                let both = if words[1] == "2" { DOUBLE } else { 0 };
                let kind = format::solid::KINDS.iter().position(|k| *k == words[0]).unwrap_or(0) as u8 | both;
                hard.extend(words[2..].chunks(3).map(|f| Hard { t: [0, 1, 2].map(|i| points[f[i].parse::<usize>().expect("a number")]), kind }));
            }
            _ => {}
        }
    }
    done(&who, mover, &hard);
    let _ = NONE;
}
