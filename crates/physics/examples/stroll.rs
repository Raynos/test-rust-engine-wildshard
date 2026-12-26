//! Walks about in a cooked zone, 15 s at a time (or SECS=n), each from a random place on top of whatever
//! is there: `cargo run --release -p physics --example stroll -- zone.wshard [walks] [places]`
//!
//! A walk starts only where somebody can get to: under the open sky, or where a standing body
//! finds a way through the air to it. (A ball as wide as a body finds one through slits too.) Other starts, such as the space in the rock round a
//! hall, are told in a list of their own and not walked. A hall that is reached only by a closed
//! lift needs help: `places` is a file with a place in it on each line, `x y z`, at the feet.
//!
//! From each of those places it also goes everywhere on foot, up to 30 m off, a metre at a time
//! to eight sides, and tells each step that falls out of the world. So list what one can walk
//! on round every opening in the ground: a chance walk seldom tries just that edge.
//!
//! Every other walk never jumps. It counts falls out of the world, ending inside something, and
//! traps. Whoever hasn't got 0.7 m away in 3 s tries 16 ways from there for 5 s each: a trap
//! is where none leads out, first without a jump and then with jumps too.
//!
//! HOLDS=1 only asks at each of the `places` whether it holds somebody who is there or half a metre beside it, and how many
//! of these nine starts lie where nobody gets to. Each start is told: S where they come to stand, E where they end if held.
//! With GETSOUT=1 whoever is held then tries one side only, for 5 s, each of 16 without a jump and with one: OUT tells how
//! soon the first side that leads out does so, from where they stood and from where they hang, or FOR GOOD if none does.
//!
//! BENCH=1 only asks what the walker's steps cost round each of the `places`. PLUG=file with PLUGAT=x,y,z stands a shape
//! on trial there: triangles as numbers of 4 bytes, round their own middle.
//!
//! SEED=n walks from other starts, each with numbers of its own: the same try is the same walk in two versions of the
//! walker until they differ. TRACE=n,n tells each picture of those tries and walks no others.
//!
//! A start is thrown away, and told, if whoever is put down there slides off before they ever stood and falls where
//! there is no ground at all: nobody gets there. Whoever just hangs there is walked, and counts.
//!
//! WHO IS STUCK: at the end of every walk, and at every place where somebody comes to be inside something, they have 10 s
//! to get 3 m away on foot. They run to 8 sides one after the other, then to the same 8 with a jump, and nobody puts them
//! back between two tries. Whoever isn't 3 m away by then is stuck, and that has to be nobody. At all those places it also
//! tells whether noclip off with F frees them, as the page does it: free through everything while the eye is inside
//! something, then as a ball that slides along what is solid.
//!
//! Whoever hasn't left a square of 10 m in the second half of a walk is a suspect. From there it goes everywhere, a step
//! at a time to eight sides, walking, running and jumping, until one way leads 12 m off. If none does, that place is
//! closed: a pit, or a rock that one can only fall from. What is closed but wider than 12 m to every side isn't seen.
//!
//! BESIDE=file,file,... puts nine zones round, from the least x and z on and x first; the middle one is always the zone
//! itself. Without it the zone lies beside itself.
//!
//! FROM=x,y,z,x,y,z begins walks at those feet first. PEN=w puts a closed box round each of them, w metres wide: such a
//! walk has to come out as a trap or a closed place, else this program doesn't see what holds people.

use format::solid::{DOUBLE, LAND, SLOT, Solid, SolidPage, write_tables, write_triangles};
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, TALL, Touch, Walker, Wish};
use std::collections::{BinaryHeap, HashMap, HashSet};

#[allow(dead_code)]
mod zone;

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;

struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (self.0 >> 8) as f32 / (1 << 24) as f32
    }
}

/// A closed box as a small zone of its own, to be met like any other solid thing.
fn pen(half: Vec3) -> (Vec<u32>, Box<[u32; SLOT]>) {
    let p = |i: usize| half * Vec3::new([-1.0, 1.0][i & 1], [-1.0, 1.0][i >> 1 & 1], [-1.0, 1.0][i >> 2]);
    let quads = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
    let (mut points, mut tris) = (vec![], vec![]);
    let step = 1.0 / 128.0;
    for q in quads {
        for t in [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] {
            tris.push([0, 1, 2].map(|i| (points.len() + i) as u16));
            points.extend(t.map(|i| ((p(i) + 200.0) / step).to_array().map(|v| v.round() as u16)));
        }
    }
    tris.resize(tris.len().next_multiple_of(8), [0; 3]);
    let kinds = vec![DOUBLE | 2; tris.len()];
    let bytes = write_triangles(LAND, [-200.0; 3], step, &points, &tris, &kinds);
    let page = SolidPage { min: (-half).to_array(), max: half.to_array(), kind: LAND, ..Default::default() };
    let words = |b: &[u8]| -> Vec<u32> { b.as_chunks::<4>().0.iter().map(|b| u32::from_le_bytes(*b)).collect() };
    let tables = words(&write_tables(0.05, &[page], &[], &[]));
    let mut out = Box::new([0u32; SLOT]);
    bytemuck::cast_slice_mut::<u32, u8>(&mut out[..])[..bytes.len()].copy_from_slice(&bytes);
    let solid = Solid::parse(bytemuck::cast_slice(&tables), 0).expect("a box");
    solid.finish(0, bytes.len(), &mut out).expect("a box");
    (tables, out)
}

/// PLUG=file: triangles as numbers of 4 bytes, round their own middle, as a shape on trial. PLUGAT=x,y,z,... stands it there.
fn plug(file: &str) -> (Vec<u32>, Box<[u32; SLOT]>) {
    let raw: Vec<f32> =
        std::fs::read(file).expect("the plug").as_chunks::<4>().0.iter().map(|b| f32::from_le_bytes(*b)).collect();
    let step = 1.0 / 128.0;
    let (mut points, mut tris, mut known): (Vec<[u16; 3]>, Vec<[u16; 3]>, HashMap<[u16; 3], u16>) =
        (vec![], vec![], HashMap::new());
    let (mut min, mut max) = (Vec3::MAX, Vec3::MIN);
    for t in raw.as_chunks::<9>().0 {
        tris.push([0, 1, 2].map(|k| {
            let v = Vec3::from_slice(&t[k * 3..]);
            (min, max) = (min.min(v), max.max(v));
            let q = ((v + 200.0) / step).to_array().map(|v| v.round() as u16);
            *known.entry(q).or_insert_with(|| {
                points.push(q);
                points.len() as u16 - 1
            })
        }));
    }
    tris.resize(tris.len().next_multiple_of(8), [0; 3]);
    let kinds = vec![DOUBLE | 2; tris.len()];
    let bytes = write_triangles(LAND, [-200.0; 3], step, &points, &tris, &kinds);
    let page = SolidPage { min: min.to_array(), max: max.to_array(), kind: LAND, ..Default::default() };
    let words = |b: &[u8]| -> Vec<u32> { b.as_chunks::<4>().0.iter().map(|b| u32::from_le_bytes(*b)).collect() };
    let tables = words(&write_tables(0.05, &[page], &[], &[]));
    let mut out = Box::new([0u32; SLOT]);
    bytemuck::cast_slice_mut::<u32, u8>(&mut out[..])[..bytes.len()].copy_from_slice(&bytes);
    let solid = Solid::parse(bytemuck::cast_slice(&tables), 0).expect("a plug");
    solid.finish(0, bytes.len(), &mut out).expect("a plug");
    (tables, out)
}

/// Half metres round the zone, which meets itself on every side, and up.
type Spot = [i32; 3];
const STEP: f32 = 0.5;
const ROUND: i32 = (CELL / STEP) as i32;
/// So many spots are looked at from one start before it counts as closed.
const MOST: usize = 400_000;

/// The air that has been looked through. Most shapes stop a body from one side only, so a way
/// is always tried in the direction in which somebody would come.
#[derive(Default)]
struct Air {
    open: HashSet<Spot>,
    closed: HashSet<Spot>,
}

/// How far from a listed place it goes on foot.
const AROUND: f32 = 30.0;

/// Goes everywhere on foot from `from`, and gives the steps that fall: from where, and to which
/// of eight sides. `seen` holds where it has been, to half a metre and a metre of height.
fn around(
    touch: &mut Touch,
    near: &[Near],
    fetch: &mut Fetch,
    from: Vec3,
    seen: &mut HashSet<Spot>,
) -> Vec<(Vec3, u32)> {
    let key = |v: Vec3| [(v.x / STEP) as i32, v.y.round() as i32, (v.z / STEP) as i32];
    let (mut falls, mut next) = (Vec::new(), vec![from]);
    while let Some(at) = next.pop() {
        if !seen.insert(key(at)) || (at - from).with_y(0.0).length() > AROUND {
            continue;
        }
        fetch(touch, at, Vec3::ZERO, true);
        for side in 0..8 {
            let turn = side as f32 * std::f32::consts::FRAC_PI_4;
            let way = Vec3::new(turn.cos(), 0.0, turn.sin());
            let mut w = Walker::new(at + Vec3::Y * EYES, Vec3::ZERO);
            for k in 0..1200 {
                let going = k < 72 && (w.feet() - at).with_y(0.0).length() < 1.0;
                let wish = Wish {
                    way: if going { way } else { Vec3::ZERO },
                    run: false,
                    jump: false,
                    ..Default::default()
                };
                fetch(touch, w.feet(), w.velocity(), false);
                w.go(touch, near, wish, DT);
                if w.counts.rescued > 0 {
                    falls.push((at, side * 45));
                    break;
                }
                if !going && w.stands_on().is_some() {
                    next.push(w.feet());
                    break;
                }
            }
        }
    }
    falls
}

/// Metres to get away, and seconds for it.
const AWAY: f32 = 3.0;
const TRIES: f32 = 10.0;

/// For how long each of them walks.
fn secs() -> f32 {
    static SECS: std::sync::OnceLock<f32> = std::sync::OnceLock::new();
    *SECS.get_or_init(|| std::env::var("SECS").map_or(15.0, |s| s.parse().expect("SECS=seconds")))
}

/// After how many seconds somebody has got away on foot, if they do.
fn leaves(touch: &mut Touch, near: &[Near], fetch: &mut Fetch, w: Walker) -> Option<f32> {
    ends(touch, near, fetch, w).ok()
}

/// The same, and whoever doesn't get away, as they are in the end.
fn ends(touch: &mut Touch, near: &[Near], fetch: &mut Fetch, mut w: Walker) -> Result<f32, Walker> {
    let (mut from, steps) = (w.feet(), (TRIES / DT) as u32);
    let each = steps / 16;
    for k in 0..steps {
        let (n, first) = ((k / each).min(15), k % each == 0);
        let (s, c) = ((n % 8) as f32 * std::f32::consts::FRAC_PI_4).sin_cos();
        fetch(touch, w.feet(), w.velocity(), false);
        let back = w.counts.rescued + w.counts.freed;
        w.go(touch, near, Wish { way: Vec3::new(c, 0.0, s), run: true, jump: n >= 8 && first, ..Default::default() }, DT);
        // Put back, after a fall or out of a hole: that isn't getting away yet.
        if w.counts.rescued + w.counts.freed > back {
            from = w.feet();
        }
        if (w.feet() - from).with_y(0.0).length() > AWAY {
            return Ok(k as f32 * DT);
        }
    }
    Err(w)
}

/// The first of 16 sides, without a jump and then with one, to which somebody gets 3 m away within 5 s by holding that one side:
/// how many seconds it takes, and whether with a jump. Whoever is put back or freed by the engine hasn't got out by themselves.
fn out(touch: &mut Touch, near: &[Near], fetch: &mut Fetch, there: &Walker) -> Option<(f32, bool)> {
    for jumps in [false, true] {
        for n in 0..16 {
            let (s, c) = (n as f32 * std::f32::consts::FRAC_PI_8).sin_cos();
            let (mut w, from) = (*there, there.feet());
            fetch(touch, from, Vec3::ZERO, true);
            for k in 0..(5.0 / DT) as u32 {
                fetch(touch, w.feet(), w.velocity(), false);
                let back = w.counts.rescued + w.counts.freed;
                w.go(
                    touch,
                    near,
                    Wish { way: Vec3::new(c, 0.0, s), run: true, jump: jumps && k == 0, ..Default::default() },
                    DT,
                );
                if w.counts.rescued + w.counts.freed > back {
                    break;
                }
                if (w.feet() - from).with_y(0.0).length() > AWAY {
                    return Some((k as f32 * DT, jumps));
                }
            }
        }
    }
    None
}

/// Whether F gets somebody out: to how many of 18 sides the flying camera is 3 m away and outside of everything after 4 s.
fn flies(touch: &mut Touch, near: &[Near], fetch: &mut Fetch, eye: Vec3) -> usize {
    let mut ways = vec![Vec3::Y, Vec3::NEG_Y];
    for k in 0..8 {
        let (s, c) = (k as f32 * std::f32::consts::FRAC_PI_4).sin_cos();
        ways.extend([Vec3::new(c, 0.0, s), Vec3::new(c, 1.0, s).normalize()]);
    }
    let out = |way: &&Vec3| {
        let (mut at, mut free) = (eye, true);
        for _ in 0..(4.0 / DT) as u32 {
            fetch(touch, at - Vec3::Y * EYES, Vec3::ZERO, false);
            free = free && touch.inside(near, at);
            let by = **way * 10.0 * DT;
            at = if free { at + by } else { touch.slide(near, &Body::ball(0.5), at, by).to };
        }
        at.distance(eye) > AWAY && !touch.inside(near, at)
    };
    ways.iter().filter(out).count()
}

/// So many spots are looked at in one place.
const MANY: usize = 1500;
/// How far off somebody has to get to be out of a place.
const OFF: f32 = 12.0;

/// Whether anybody gets away from `from` on foot. Else how many spots they can stand on there, and how many steps from
/// those fall out of the world.
fn closed_in(touch: &mut Touch, near: &[Near], fetch: &mut Fetch, from: Vec3) -> Option<(usize, u32)> {
    let far = |v: Vec3| (v - from).with_y(0.0).length();
    let key = |v: Vec3| [(v.x / STEP).floor() as i32, v.y.round() as i32, (v.z / STEP).floor() as i32];
    let (mut seen, mut next, mut falls) = (HashSet::new(), vec![from], 0);
    // The farthest first: most places are left at once.
    while let Some(i) = (0..next.len()).max_by(|a, b| far(next[*a]).total_cmp(&far(next[*b]))) {
        let at = next.swap_remove(i);
        if !seen.insert(key(at)) {
            continue;
        }
        // A cave of many floors: told as closed, with this number, to be looked at by hand.
        if seen.len() > MANY {
            break;
        }
        fetch(touch, at, Vec3::ZERO, true);
        for kind in 0..24 {
            let turn = (kind % 8) as f32 * std::f32::consts::FRAC_PI_4;
            let way = Vec3::new(turn.cos(), 0.0, turn.sin());
            let (run, jumps) = (kind >= 8, kind >= 16);
            let mut w = Walker::new(at + Vec3::Y * EYES, Vec3::ZERO);
            for k in 0..480 {
                let going = k < 72 && (jumps || (w.feet() - at).with_y(0.0).length() < 1.0);
                let way = if going { way } else { Vec3::ZERO };
                fetch(touch, w.feet(), w.velocity(), false);
                w.go(touch, near, Wish { way, run, jump: jumps && k == 12, ..Default::default() }, DT);
                if w.counts.rescued > 0 {
                    falls += 1;
                    break;
                }
                if !going && w.stands_on().is_some() {
                    if far(w.feet()) > OFF {
                        return None;
                    }
                    next.push(w.feet());
                    break;
                }
            }
        }
    }
    Some((seen.len(), falls))
}

type Fetch<'a> = dyn FnMut(&mut Touch, Vec3, Vec3, bool) + 'a;

fn place(s: Spot) -> Vec3 {
    Vec3::from(s.map(|v| v as f32 * STEP))
}

fn wrap([x, y, z]: Spot) -> Spot {
    let half = ROUND / 2;
    let w = |v: i32| (v + half).rem_euclid(ROUND) - half;
    [w(x), y, w(z)]
}

/// The corners of the half metre a point is in, and the six neighbours of a spot.
fn corners(at: Vec3) -> impl Iterator<Item = Spot> {
    let a = (at / STEP).floor().as_ivec3();
    (0..8).map(move |i| [a.x + (i & 1), a.y + (i >> 1 & 1), a.z + (i >> 2)])
}
fn beside(s: Spot) -> impl Iterator<Item = Spot> {
    (0..6).map(move |i| {
        let mut t = s;
        t[i / 2] += i as i32 % 2 * 2 - 1;
        t
    })
}
fn clear(touch: &Touch, near: &[Near], from: Vec3, to: Vec3) -> bool {
    // (a little slimmer and shorter, so that whoever stands on the ground doesn't rub on it)
    let body = Body::capsule(0.28, TALL - 0.08);
    touch.sweep(near, &body, from, to - from).is_none()
}

impl Air {
    /// Marks the air somebody gets to from `from`, a body's middle.
    fn known(&mut self, touch: &mut Touch, near: &[Near], fetch: &mut Fetch, from: Vec3) {
        fetch(touch, from, Vec3::ZERO, true);
        let (mut here, mut looked) = (from, 0);
        let mut next: Vec<Spot> = corners(from)
            .filter(|&s| clear(touch, near, from, place(s)))
            .map(wrap)
            .collect();
        while let Some(s) = next.pop().filter(|_| looked < MOST) {
            if !self.open.insert(s) {
                continue;
            }
            looked += 1;
            let p = place(s);
            if p.distance(here) > 20.0 {
                here = p;
                fetch(touch, here, Vec3::ZERO, true);
            }
            next.extend(
                beside(s)
                    .filter(|&t| clear(touch, near, p, place(t)))
                    .map(wrap),
            );
        }
    }

    /// Whether somebody gets to `to`, a body's middle, from the open sky above `top` or from
    /// air that is known to be open.
    fn reaches(
        &mut self,
        touch: &mut Touch,
        near: &[Near],
        fetch: &mut Fetch,
        to: Vec3,
        top: f32,
    ) -> bool {
        // Straight down, a few metres at a time: a long way meets more pages than fit.
        let mut y = to.y;
        while y < top {
            let above = Vec3::new(to.x, y + 4.0, to.z);
            fetch(touch, above, Vec3::ZERO, true);
            if !clear(touch, near, above, Vec3::new(to.x, y, to.z)) {
                break;
            }
            y += 4.0;
        }
        if y >= top {
            return true;
        }
        fetch(touch, to, Vec3::ZERO, true);
        let mut here = to;
        // Back along the way they would have come, the highest first: the way out is up. With
        // each spot goes whether one could also go there from `to`, and where it leads.
        let mut from: HashMap<Spot, Option<Spot>> = HashMap::new();
        let mut next: BinaryHeap<(i32, bool, Spot, Option<Spot>)> = corners(to)
            .filter(|&s| clear(touch, near, place(s), to))
            .map(|s| (s[1], clear(touch, near, to, place(s)), wrap(s), None))
            .collect();
        while let Some((_, back, s, leads)) = next.pop() {
            if from.contains_key(&s) {
                continue;
            }
            from.insert(s, leads);
            let p = place(s);
            if p.y >= top || self.open.contains(&s) {
                let mut way = Some(s);
                while let Some(s) = way {
                    self.open.insert(s);
                    way = from[&s];
                }
                return true;
            }
            // Both ways to air that was closed: this is the same air.
            if from.len() == MOST || back && self.closed.contains(&s) {
                break;
            }
            if p.distance(here) > 20.0 {
                here = p;
                fetch(touch, here, Vec3::ZERO, true);
            }
            for t in beside(s) {
                if clear(touch, near, place(t), p) {
                    let back = back && clear(touch, near, p, place(t));
                    next.push((t[1], back, wrap(t), Some(s)));
                }
            }
        }
        self.closed.extend(from.into_keys());
        false
    }
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let count: u32 = args
        .next()
        .map_or(400, |n| n.parse().expect("a number of walks"));
    let places = args
        .next()
        .map(|p| std::fs::read_to_string(p).expect("the places"))
        .unwrap_or_default();
    let file = zone::Zone::open(&path);
    if file.pages.is_empty() {
        println!("{path}: no solid shapes");
        std::process::exit(1);
    }
    let solid = file.solid();
    println!("{path}: {} solid pages", solid.pages.len());
    // The zone with itself all round, so nobody comes to an end of the world, or with its real neighbours.
    let beside: Vec<String> = std::env::var("BESIDE").map_or(vec![], |b| b.split(',').map(String::from).collect());
    let mut kinds = vec![path.clone()];
    let mut near: Vec<Near> = vec![];
    for (i, [x, z]) in (-1..=1).flat_map(|z| (-1..=1).map(move |x| [x, z])).enumerate() {
        let kind = beside.get(i).filter(|_| [x, z] != [0, 0]).unwrap_or(&path);
        let zone = kinds.iter().position(|k| k == kind).unwrap_or_else(|| {
            kinds.push(kind.clone());
            kinds.len() - 1
        });
        near.push(Near { zone: zone as u32, at: Vec3::new(x as f32, 0.0, z as f32) * CELL });
    }
    let files: Vec<zone::Zone> = kinds.iter().map(|k| zone::Zone::open(k)).collect();
    let solids: Vec<Solid> = files.iter().map(|f| f.solid()).collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let numbers: Vec<f32> = std::env::var("FROM").map_or(vec![], |f| f.split(',').map(|n| n.trim().parse().expect("x,y,z")).collect());
    let mut first: Vec<Vec3> = numbers.as_chunks::<3>().0.iter().rev().map(|n| Vec3::from(*n)).collect();
    let wide: f32 = std::env::var("PEN").map_or(1.0, |w| w.parse().expect("metres"));
    let half = Vec3::new(wide * 0.5, 1.2, wide * 0.5);
    let (pen_tables, pen_page) = std::env::var("PLUG").map_or_else(|_| pen(half), |f| plug(&f));
    if std::env::var("PEN").is_ok() {
        near.extend(first.iter().map(|f| Near { zone: 1, at: *f + Vec3::Y * (half.y - 0.05) }));
    }
    if let Ok(at) = std::env::var("PLUGAT") {
        let v: Vec<f32> = at.split(',').map(|n| n.trim().parse().expect("x,y,z")).collect();
        near.extend(v.as_chunks::<3>().0.iter().map(|v| Near { zone: 1, at: Vec3::from_array(*v) }));
    }
    let mut touch = Touch::new();
    // Its water, if there is a file of it beside the zone: without that people sink where a player swims. Its winds say
    // how deep a fall may go.
    for (i, kind) in kinds.iter().enumerate() {
        let text = |end: &str| std::fs::read_to_string(std::path::Path::new(kind).with_extension(end)).ok();
        if let Some(text) = text("water") {
            touch.put_water(i as u32, physics::Water::read(&text).expect("its water"));
            println!("  with its water");
        }
        if let Some(text) = text("winds") {
            touch.put_winds(i as u32, physics::Winds::read(&text).expect("its winds"));
            println!("  with its winds");
        }
    }
    let mut page = Box::new([0u32; SLOT]);
    let mut fetch = |touch: &mut Touch, at: Vec3, velocity: Vec3, whole: bool| {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        let mut quiet = 0;
        while quiet < if whole { near.len() } else { 1 } {
            let n = touch.plan(&near, at, velocity, &mut asks);
            quiet = if n == 0 { quiet + 1 } else { 0 };
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone: 1 } if beside.is_empty() => touch.put_tables(1, bytemuck::cast_slice(&pen_tables)),
                    Ask::Page { zone: 1, page } if beside.is_empty() => touch.put_page(1, page, Some(&pen_page[..])),
                    Ask::Tables { zone } => touch.put_tables(zone, files[zone as usize].tables()),
                    Ask::Page { zone, page: p } => {
                        let stored = &files[zone as usize].pages[p as usize];
                        solids[zone as usize].unpack(p as usize, stored, &mut page).expect("a page");
                        touch.put_page(zone, p, Some(&page[..]));
                    }
                }
            }
        }
    };
    // Other walks with another SEED. With one, each try has numbers of its own, so that a walk that goes differently
    // changes none of those after it.
    let seed: Option<u32> = std::env::var("SEED").ok().map(|s| s.parse().expect("a number"));
    let mut rng = Rng(seed.unwrap_or(5));
    let (mut walks, mut tries, mut fell, mut sank, mut held, mut waited) = (0, 0, 0, 0, 0, 0);
    let (mut metres, mut spent, mut climbed) = (0.0f64, 0.0f64, 0.0f64);
    let (mut lost, mut freed, mut overlaps, mut deepest) = (0, 0, 0, 0.0f32);
    let mut through = 0;
    let (mut looked, mut stuck, mut known, mut slow, mut shut_in) = (0, 0, 0, 0.0f32, 0);
    let (mut suspects, mut pits, mut rocks, mut shut) = (0, 0, 0, 0);
    let mut times: Vec<f32> = Vec::new();
    let (top, low) = (solid.pages.iter()).fold((f32::MIN, f32::MAX), |(t, l), p| {
        (t.max(p.max[1]), l.min(p.min[1]))
    });
    let mut air = Air::default();
    let (mut closed, mut nowhere): (Vec<Vec3>, Vec<Vec3>) = (vec![], vec![]);
    let (mut trodden, mut by_edge): (HashSet<[i32; 3]>, u32) = (HashSet::new(), 0);
    let mut seen: HashSet<Spot> = HashSet::new();
    if std::env::var("BENCH").is_ok() {
        println!(
            "SOLIDS {} pages, {} bytes stored, {} once loaded",
            files[0].pages.len(),
            files[0].pages.iter().map(|p| p.len()).sum::<usize>() + files[0].tables().len(),
            files[0].pages.len() * SLOT * 4 + files[0].tables().len()
        );
    }
    for line in places.lines() {
        let v: Vec<f32> = (line.split_whitespace().take(3))
            .map(|n| n.parse().expect("x y z"))
            .collect();
        let feet = Vec3::from_slice(&v);
        if std::env::var("BENCH").is_ok() {
            // Runs, turns and jumps about there for 40 s, five times the same way. Of each step the quickest of the five counts,
            // so that what else the machine does falls out.
            let mut all: Vec<f64> = vec![];
            // From 24 places up to 3 m round it: one path says little, since in each version they part sooner or later.
            for n in 0..24 {
                let mut best = vec![f64::MAX; 2400];
                // From the first place above it that is in no version's stone, so that nobody begins inside of something.
                let (s, c) = (n as f32 * 2.4).sin_cos();
                let mut feet = feet + Vec3::new(c, 0.0, s) * (0.125 * (n + 1) as f32);
                for _ in 0..80 {
                    fetch(&mut touch, feet, Vec3::ZERO, true);
                    let clear = (0..6).all(|k| !touch.inside(&near, feet + Vec3::Y * (0.3 + 0.3 * k as f32)));
                    if clear && air.reaches(&mut touch, &near, &mut fetch, feet + Vec3::Y * 0.9, top + 2.0) {
                        break;
                    }
                    feet.y += 0.5;
                }
                for _ in 0..3 {
                    fetch(&mut touch, feet, Vec3::ZERO, true);
                    let mut w = Walker::new(feet + Vec3::Y * (EYES + 0.3), Vec3::ZERO);
                    for (k, b) in best.iter_mut().enumerate() {
                        if k % 240 == 0 {
                            w = Walker::new(feet + Vec3::Y * (EYES + 0.3), Vec3::ZERO);
                        }
                        let (s, c) = ((k / 240) as f32 * 0.7 + (k % 240) as f32 * 0.02).sin_cos();
                        fetch(&mut touch, w.feet(), w.velocity(), false);
                        let wish = Wish {
                            way: Vec3::new(c, 0.0, s),
                            run: k % 480 < 240,
                            jump: k % 80 == 0,
                            ..Default::default()
                        };
                        let from = std::time::Instant::now();
                        w.go(&touch, &near, wish, DT);
                        *b = b.min(from.elapsed().as_secs_f64() * 1e6);
                    }
                }
                all.extend(best);
            }
            all.sort_by(f64::total_cmp);
            let of = |n: usize| all[all.len() - 1 - all.len() / n];
            println!(
                "  STEP average {:.1} us, 1 of 100 over {:.0}, 1 of 1000 over {:.0}, the ten worst from {:.0} to {:.0}, at {line}",
                all.iter().sum::<f64>() / all.len() as f64,
                of(100),
                of(1000),
                all[all.len() - 10],
                all[all.len() - 1]
            );
            continue;
        }
        if std::env::var("HOLDS").is_ok() {
            // Whether somebody who is there, or half a metre beside it, gets away.
            let (mut held, mut shut) = (0, 0);
            for k in 0..9 {
                let (s, c) = (k as f32 * std::f32::consts::FRAC_PI_4).sin_cos();
                let at = feet + Vec3::new(c, 0.0, s) * if k == 8 { 0.0 } else { 0.5 };
                fetch(&mut touch, at, Vec3::ZERO, true);
                let mut w = Walker::new(at + Vec3::Y * (EYES + 0.05), Vec3::ZERO);
                (0..30).for_each(|_| w.go(&touch, &near, Wish::default(), DT));
                // Nobody gets there: it doesn't count.
                let rested = w.feet();
                if !air.reaches(&mut touch, &near, &mut fetch, rested + Vec3::Y * 0.9, top + 2.0) {
                    shut += 1;
                    continue;
                }
                fetch(&mut touch, rested, Vec3::ZERO, true);
                let end = ends(&mut touch, &near, &mut fetch, w);
                let stays = end.is_err();
                if let Some(hung) = end.err().filter(|_| std::env::var("GETSOUT").is_ok()) {
                    // One side only, for 5 s: from where they came to stand, and from where they hang.
                    let tell = |o: Option<(f32, bool)>| {
                        o.map_or("nowhere".into(), |(s, jump)| {
                            format!("{s:.1} s{}", if jump { " with a jump" } else { "" })
                        })
                    };
                    let (stood, hangs) =
                        (out(&mut touch, &near, &mut fetch, &w), out(&mut touch, &near, &mut fetch, &hung));
                    let at = hung.feet();
                    println!(
                        "    OUT stood: {}, hangs: {}, at {:.2} {:.2} {:.2}{}",
                        tell(stood),
                        tell(hangs),
                        at.x,
                        at.y,
                        at.z,
                        if hangs.is_none() { " FOR GOOD" } else { "" }
                    );
                }
                held += u32::from(stays);
                println!("    S {:.2} {:.2} {:.2} {}", rested.x, rested.y, rested.z, if stays { 'H' } else { '.' });
                if let Some(e) = end.err().map(|e| e.feet()) {
                    println!("    E {:.2} {:.2} {:.2}", e.x, e.y, e.z);
                }
            }
            println!("  HOLDS {held} of 9, nobody gets to {shut}, at {line}");
            continue;
        }
        air.known(&mut touch, &near, &mut fetch, feet + Vec3::Y * 0.9);
        let before = seen.len();
        let falls = around(&mut touch, &near, &mut fetch, feet, &mut seen);
        println!(
            "  on foot from {line}: {} spots, {} steps fall out of the world",
            seen.len() - before,
            falls.len()
        );
        for (at, side) in falls.iter().take(12) {
            println!(
                "    falls from {:.2} {:.2} {:.2}, {side} degrees from x to z",
                at.x, at.y, at.z
            );
        }
    }
    while walks < count && tries < count * 50 {
        tries += 1;
        if let Some(s) = seed {
            rng = Rng((s * 1_000_003 + tries).wrapping_mul(2_654_435_761));
            rng.next();
        }
        let mut feet = first.pop().unwrap_or(Vec3::NAN);
        let listed = !feet.is_nan();
        if !listed {
            let half = CELL * 0.5;
            let place = Vec3::new(rng.next() * CELL - half, 0.0, rng.next() * CELL - half);
            fetch(&mut touch, place, Vec3::ZERO, true);
            // From the top, or from below something that is on top.
            let from = place + Vec3::Y * (low + (top + 2.0 - low) * (1.0 - rng.next().powi(3)));
            let down = Vec3::Y * (low - from.y - 1.0);
            let Some(hit) = touch.sweep(&near, &Body::ball(0.3), from, down) else {
                continue;
            };
            feet = from + down * hit.part - Vec3::Y * 0.28;
            fetch(&mut touch, feet, Vec3::ZERO, true);
            if hit.normal.y < 0.75 || touch.inside(&near, feet + Vec3::Y * 0.9) {
                continue;
            }
            let middle = feet + Vec3::Y * 0.9;
            if !air.reaches(&mut touch, &near, &mut fetch, middle, top + 2.0) {
                closed.push(feet);
                continue;
            }
            fetch(&mut touch, feet, Vec3::ZERO, true);
            // Put down there, for as long as a fall off some slope takes.
            let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
            for _ in 0..(3.0 / DT) as u32 {
                fetch(&mut touch, w.feet(), w.velocity(), false);
                w.go(&touch, &near, Wish::default(), DT);
                if w.stands_on().is_some() || w.counts.rescued > 0 {
                    break;
                }
            }
            if w.counts.rescued > 0 {
                nowhere.push(feet);
                continue;
            }
        }
        fetch(&mut touch, feet, Vec3::ZERO, true);
        let jumps = walks % 2 == 0;
        walks += 1;
        if std::env::var("TRACE").is_ok() && !std::env::var("TRACE").is_ok_and(|t| t.split(',').any(|n| n == tries.to_string())) {
            continue;
        }
        let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
        let (mut turn, mut run, mut next, mut jump) = (0.0f32, false, 0.0f32, false);
        let (mut anchor, mut since, mut tried, mut told) = (feet, 0.0f32, 0.0f32, false);
        // Where it stood last before its first fall, counted from the zone's middle.
        let mut stood = feet;
        // Where it was last outside of everything, and when: looked at ten times a second.
        let mut outside = (feet, 0.0f32);
        let mut was_in = false;
        let mut behind: Vec<(f32, f32, Vec3, Vec3)> = vec![];
        // The square that the second half of the walk is in, and how far the zone's middle has been moved.
        let (mut least, mut most, mut moved) = (Vec3::MAX, Vec3::MIN, Vec3::ZERO);
        let mut edge = f32::MAX;
        let trace = std::env::var("TRACE").is_ok_and(|t| t.split(',').any(|n| n == tries.to_string()));
        for picture in 0..(secs() / DT) as u32 {
            fetch(&mut touch, w.feet(), w.velocity(), false);
            next -= DT;
            if next <= 0.0 {
                next = 1.0 + rng.next() * 4.0;
                turn = rng.next() * std::f32::consts::TAU;
                (run, jump) = (rng.next() < 0.5, jumps && rng.next() < 0.4);
            }
            let (before, counts) = (w.feet(), w.counts);
            let way = Vec3::new(turn.cos(), 0.0, turn.sin());
            let start = std::time::Instant::now();
            w.go(&touch, &near, Wish { way, run, jump, ..Default::default() }, DT);
            let ms = start.elapsed().as_secs_f64() * 1e3;
            spent += ms;
            times.push(ms as f32);
            jump = false;
            if trace {
                let inside = touch.inside(&near, w.feet() + Vec3::Y * 0.9);
                println!("TRACE {tries} {:.2} at {:.2} v {:.1} stands {} inside {inside} counts {:?}", picture as f32 * DT, w.feet(), w.velocity(), w.stands_on().is_some(), w.counts);
            }
            let last = picture + 1 == (secs() / DT) as u32;
            if picture % 6 == 0 || last {
                let inside = touch.inside(&near, w.feet() + Vec3::Y * 0.9);
                if inside && !was_in || last {
                    looked += 1;
                    let (what, at) = (if inside { "inside something" } else { "in the open" }, w.feet());
                    match leaves(&mut touch, &near, &mut fetch, w) {
                        Some(t) => slow = slow.max(t),
                        None => {
                            stuck += 1;
                            println!("    try {tries}: STUCK {what} at {at:.2} after {:.1} s, start {feet:.2}", picture as f32 * DT);
                        }
                    }
                    if inside || stuck > known {
                        known = stuck;
                        fetch(&mut touch, at, Vec3::ZERO, true);
                        let eye = at + Vec3::Y * EYES;
                        let (eye_in, sides) = (touch.inside(&near, eye), flies(&mut touch, &near, &mut fetch, eye));
                        shut_in += u32::from(sides == 0);
                        let word = if sides == 0 { "F FREES NOBODY" } else { "F frees" };
                        println!("    try {tries}: inside at {at:.2}, {word}: to {sides} of 18 sides, eye inside {eye_in}");
                    }
                    fetch(&mut touch, at, Vec3::ZERO, true);
                }
                if !inside {
                    outside = (w.feet(), picture as f32 * DT);
                }
                was_in = inside;
            }
            if picture as f32 * DT > 7.5 {
                (least, most) = (least.min(w.feet() + moved), most.max(w.feet() + moved));
            }
            // Most shapes stop people from one side only, so the way back finds what it came through from behind.
            let thin = Body::ball(0.02);
            for high in [0.3, 0.9, 1.5] {
                let (a, b) = (before + Vec3::Y * high, w.feet() + Vec3::Y * high);
                if let Some(h) = touch.sweep(&near, &thin, b, a - b) {
                    if behind.len() == 6 {
                        behind.remove(0);
                    }
                    behind.push((picture as f32 * DT, high, h.point, h.normal));
                }
            }
            if w.counts.freed > counts.freed {
                println!("    freed {tries} at {:.1} s from {:.1} to {:.1}", picture as f32 * DT, before, w.feet());
            }
            // With its middle through a surface from the side that stops people.
            let leg = w.feet() - before;
            if [counts.rescued, counts.freed] == [w.counts.rescued, w.counts.freed]
                && let Some(h) = touch.sweep(&near, &thin, before + Vec3::Y * 0.9, leg)
            {
                through += 1;
                if through <= 12 {
                    let on = if w.stands_on().is_some() { "on foot" } else if w.is_carried() { "in a wind" } else { "in the air" };
                    println!("    through something at {:.2}, facing {:.2}, {on}, {:.1} m/s", h.point, h.normal, leg.length() / DT);
                }
            }
            let person = Body::capsule(0.3, physics::TALL);
            let out = touch
                .out_of(&near, &person, w.feet() + Vec3::Y * 0.9)
                .length();
            if out > 0.01 {
                overlaps += 1;
                deepest = deepest.max(out);
            }
            if w.counts.rescued == 0 && w.stands_on().is_some() {
                stood = w.feet();
            }
            let leg = w.feet() - before;
            metres += leg.length() as f64;
            climbed += if w.stands_on().is_some() {
                leg.y.max(0.0) as f64
            } else {
                0.0
            };
            (since, tried) = (since + DT, tried + DT);
            if w.feet().distance(anchor) > 0.7 {
                (anchor, since, tried, told) = (w.feet(), 0.0, 0.0, false);
            } else if tried > 0.8 {
                (tried, next) = (0.0, 1.0);
                turn += 1.8 + rng.next() * 2.7;
                jump = jumps && rng.next() < 0.5;
            }
            if since > 3.0 && !told {
                told = true;
                let out = |jumps: bool| {
                    let far = |k: &u32| {
                        let a = *k as f32 * std::f32::consts::TAU / 16.0;
                        let way = Vec3::new(a.cos(), 0.0, a.sin());
                        let (mut w, from) = (w, w.feet());
                        (0..300).any(|i| {
                            let jump = jumps && i % 40 == 30;
                            w.go(
                                &touch,
                                &near,
                                Wish {
                                    way,
                                    run: false,
                                    jump,
                                    ..Default::default()
                                },
                                DT,
                            );
                            w.feet().distance(from) > 1.8
                        })
                    };
                    (0..16).filter(far).count()
                };
                let ways = [out(false), out(true)];
                if ways[0] == 0 {
                    held += 1;
                    lost += u32::from(ways[1] == 0);
                    if held <= 60 {
                        let f = w.feet();
                        println!(
                            "    try {tries}: trap {:.3} {:.3} {:.3}, ways out with jumps {}, start {feet:.2}",
                            f.x, f.y, f.z, ways[1]
                        );
                    }
                }
            }
            edge = edge.min(CELL * 0.5 - w.feet().with_y(0.0).abs().max_element());
            if w.stands_on().is_some() {
                trodden.insert(w.feet().round().as_ivec3().to_array());
            }
            for i in [0, 2] {
                let by = (w.feet()[i] / CELL).round() * CELL;
                if by != 0.0 && beside.is_empty() {
                    let mut v = Vec3::ZERO;
                    v[i] = by;
                    w.shift(v);
                    moved += v;
                    anchor -= v;
                }
            }
        }
        by_edge += u32::from(edge < 15.0);
        if (most - least).with_y(0.0).max_element() < 10.0 {
            suspects += 1;
            if let Some((spots, falls)) = closed_in(&mut touch, &near, &mut fetch, w.feet()) {
                let what = if falls > 0 { "a rock that one can only fall from" } else { "a closed place" };
                (pits, rocks) = (pits + u32::from(falls == 0), rocks + u32::from(falls > 0));
                println!("    try {tries}: {what} at {:.2}: {spots} spots to stand on, {falls} steps fall, start {feet:.2}", w.feet());
                let sides = flies(&mut touch, &near, &mut fetch, w.feet() + Vec3::Y * EYES);
                println!("      F leads to {sides} of 18 sides from there");
            }
        }
        fell += w.counts.rescued;
        if w.counts.rescued > 0 {
            println!(
                "    try {tries}: fell {} times, start {:.2} {:.2} {:.2}, first from {:.2} {:.2} {:.2}",
                w.counts.rescued, feet.x, feet.y, feet.z, stood.x, stood.y, stood.z
            );
        }
        waited += w.counts.held;
        freed += w.counts.freed;
        if w.counts.hopped > 0 {
            println!("    try {tries}: jumped by itself {} times, ends at {:.1}", w.counts.hopped, w.feet());
        }
        if touch.inside(&near, w.feet() + Vec3::Y * 0.9) {
            sank += 1;
            println!(
                "    try {tries}: ended inside something at {:.2}, last outside at {:.1} s of 15 at {:.2}, start {feet:.2}",
                w.feet(), outside.1, outside.0
            );
            for (t, high, at, n) in &behind {
                println!("      at {t:.2} s, {high} m over its feet, from behind through a surface at {at:.2} that faces {n:.2}");
            }
            // Whoever goes on from there, to all sides.
            match closed_in(&mut touch, &near, &mut fetch, w.feet()) {
                None => println!("      a way leads out of there"),
                Some((spots, falls)) => {
                    shut += 1;
                    println!("      NO WAY leads out of there: {spots} spots to stand on, {falls} steps fall");
                }
            }
        }
    }
    println!("  STUCK {stuck} of {looked} (ends of walks and places inside something), the slowest got away after {slow:.1} s; F frees nobody at {shut_in}");
    println!("  the old number: ended inside something {sank} of {walks}, never left again {lost}");
    println!("  {sank} walks ended inside something, and from {shut} of those places no way leads out");
    println!("  {by_edge} walks came within 15 m of the zone's edge, beside {} other kinds of zone", kinds.len() - 1);
    println!("  {suspects} walks stayed within 10 m for their second half: {pits} of them in a closed place, {rocks} on a rock that one can only fall from");
    println!("  {} starts thrown away: whoever is put down there falls where there is no ground at all", nowhere.len());
    for c in &nowhere {
        println!("    nowhere {:.2} {:.2} {:.2}", c.x, c.y, c.z);
    }
    if !closed.is_empty() {
        println!(
            "  {} starts in closed space, not walked and not counted, and in {} of them somebody stood on a walk:",
            closed.len(),
            closed.iter().filter(|c| trodden.iter().any(|t| (Vec3::from(t.map(|v| v as f32)) - **c).abs().max_element() < 1.5)).count()
        );
        for c in &closed {
            println!("    closed {:.2} {:.2} {:.2}", c.x, c.y, c.z);
        }
    }
    times.sort_by(f32::total_cmp);
    let at = |p: f64| times[((times.len() - 1) as f64 * p) as usize];
    println!(
        "  {walks} walks of {} s, {:.1} km, {:.0} m climbed: fell out of the world {fell}, ended \
         inside {sank}, traps {held}, of them for good \
         {lost}, put back out of a hole {freed}, \
         over 1 cm in something in {overlaps} pictures, {deepest:.3} m at most, through something {through} times, waited for ground {waited} steps; ms a picture: \
         mean {:.3}, median {:.3}, 99% {:.3}, 99.9% {:.3}",
        secs(),
        metres / 1000.0,
        climbed,
        spent / times.len().max(1) as f64,
        at(0.5),
        at(0.99),
        at(0.999),
    );
}
