//! Whoever lives in a zone is unpacked by the worker that draws, and a browser never makes a worker's memory smaller again. So
//! what counts is the most that is held at once. And whatever is done about that, what comes out is the same to the bit.
//!
//! `LIVES=folder cargo test -p format --test life_room -- --nocapture` also takes every `.wslife` and `.wslite` in there.

mod before;

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::path::Path;

use format::life::lite::{Lite, own};
use format::life::{Body, CORNER, Life, Moves, Shown, tag};
use format::{ChunkEntry, Header, chunk_flags};

/// Counts what this thread holds, and the most it held. A list that grows is there twice, as it is in a browser.
struct Counting;
thread_local! {
    static HELD: Cell<[usize; 2]> = const { Cell::new([0; 2]) };
}
fn held(more: usize, less: usize) {
    let _ = HELD.try_with(|h| {
        let now = (h.get()[0] + more).saturating_sub(less);
        h.set([now, h.get()[1].max(now)]);
    });
}
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        held(l.size(), 0);
        unsafe { System.alloc(l) }
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        held(0, l.size());
        unsafe { System.dealloc(p, l) }
    }
}
#[global_allocator]
static COUNTING: Counting = Counting;
/// What `f` gives, and the most memory that it takes on top of what is held before it.
fn most<T>(f: impl FnOnce() -> T) -> (T, usize) {
    let before = HELD.get()[0];
    HELD.set([before; 2]);
    let out = f();
    (out, HELD.get()[1] - before)
}

/// No zone may take more at once, with its file. The largest took about 106 MB in release 52.
const MOST_AT_ONCE: usize = 64_000_000;

/// The most that unpacking needs: the triangles, and by corner its 32 bytes and three numbers of 8 for its normal. Or, if there
/// are many movements, what comes out. And what is small: the lists' heads and one movement's own numbers.
fn needs(raw: &[u8], body: &Body) -> usize {
    let [triangles, corners, seats, ..] = before::counts(raw).unwrap();
    let (indexes, longest) = (size_of_val(&body.indexes[..]), body.lists.iter().map(|l| l.many).max().unwrap_or(0));
    let shapes = corners * CORNER + indexes;
    let made = shapes + size_of_val(&body.moments[..]) + size_of_val(&body.turns[..]);
    let all = triangles * 12;
    let steps = [all + corners * (CORNER + 12) + seats * 4, all + corners * (CORNER + 24), all + shapes + longest as usize * 12, made];
    steps.into_iter().max().unwrap_or(0) + (64 << 10)
}

fn same(a: &Body, b: &Body) {
    let bits = |b: &Body| b.moments.iter().map(|v| v.to_bits()).collect::<Vec<_>>();
    assert!(a.corners == b.corners, "corners");
    assert!(a.indexes == b.indexes && a.lists == b.lists, "triangles");
    assert!(bits(a) == bits(b) && a.turns == b.turns, "movements");
    assert_eq!((a.low.map(f32::to_bits), a.bones), (b.low.map(f32::to_bits), b.bones));
}

/// As a page has it: the movements come one moment after another, from what is kept of the packed ones. Returns the most that
/// was held, with the packed ones.
fn one_by_one(raw: &[u8], moves: &[(u32, u32)], coarse: Option<u32>, was: &Body) -> usize {
    let own = raw.to_vec();
    let ((mut is, mut rest), took) = most(|| Body::open(own, moves, coarse).unwrap());
    assert!(is.moments.is_empty() && is.turns.is_empty());
    let words = rest.words();
    assert_eq!(words, was.moments.len() + was.turns.len());
    let mut all = Vec::new();
    while rest.moment(|w| all.push(w)) {}
    assert_eq!(all.len(), words);
    match coarse {
        Some(_) => is.turns = all,
        None => is.moments = all.into_iter().map(f32::from_bits).collect(),
    }
    same(&is, was);
    if coarse.is_none() {
        four_words(raw, moves, was);
    }
    // A file that says more movements than it has is refused at once, and not in the middle.
    let more: Vec<_> = moves.iter().map(|&(many, bones)| (many, bones + 1)).collect();
    assert!(Body::open(raw.to_vec(), &more, coarse).is_err());
    took + raw.len()
}

/// What a computer's card gets, read as bodies_tight.wgsl does, is the same to the bit.
fn four_words(raw: &[u8], moves: &[(u32, u32)], was: &Body) {
    let (_, mut rest) = Body::open(raw.to_vec(), moves, None).unwrap();
    let (words, mut all) = (rest.tight_words(), Vec::new());
    while rest.tight_moment(|w| all.push(w)) {}
    assert_eq!((all.len(), words * 3), (words, was.moments.len()));
    for (&[a, b, c, d], is) in all.as_chunks::<4>().0.iter().zip(was.moments.as_chunks::<12>().0) {
        let [x, y, z, w] = [a << 16, a, b << 16, b].map(|v| (v as i32 >> 16) as f32 / 8192.0);
        let s = [c << 11, (c >> 21 | d << 11) << 11, d << 1].map(|v| (v as i32 >> 11) as f32 / 4096.0);
        let (xx, yy, zz, ww) = (x * x, y * y, z * z, w * w);
        let rows = [
            [ww + xx - yy - zz, 2.0 * (x * y - w * z), 2.0 * (x * z + w * y), s[0]],
            [2.0 * (x * y + w * z), ww - xx + yy - zz, 2.0 * (y * z - w * x), s[1]],
            [2.0 * (x * z - w * y), 2.0 * (y * z + w * x), ww - xx - yy + zz, s[2]],
        ];
        assert!(rows.as_flattened().iter().zip(is).all(|(a, b)| a == b), "{rows:?} was {is:?}");
    }
}

/// Numbers that look like chance, and are the same each time.
struct Dice(u32);
impl Dice {
    fn below(&mut self, n: i32) -> i32 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        ((self.0 >> 8) % n as u32) as i32
    }
    fn about(&mut self, n: i32) -> i32 {
        self.below(2 * n + 1) - n
    }
}
/// The movements of what `made_up` makes: moments, and bones.
const MOVES: [(u32, u32); 2] = [(5, 3), (7, 4)];
/// Strips of triangles that share their edges, and then many more whose corners only have places of the first.
fn made_up() -> Vec<u8> {
    const STRIPS: usize = 200;
    const TRIANGLES: usize = 20_000;
    let mut d = Dice(7);
    let mut planes: [Vec<i32>; 19] = Default::default();
    let [counts, corner, place, x, y, z, bone, weight, uv, normal, red, green, blue, alpha, stuff, kind, runs, turn, shift] = &mut planes;
    let (mut corners, mut seats, mut is) = (0, 0, 0);
    for n in 0..TRIANGLES {
        // Within a strip a triangle begins with the last two corners of the one before.
        let shares = n < STRIPS && n % 20 > 0;
        if shares {
            corner.extend([2, 1]);
        }
        for k in if shares { 2..3 } else { 0..3 } {
            corner.push(0);
            if n < STRIPS {
                place.push(0);
                let first = seats == 0;
                [&mut *x, &mut *y, &mut *z].into_iter().for_each(|p| p.push(if first { 30_000 } else { d.about(3) }));
                // Bones 1, 2, 3 and 0, and later one of them goes to and fro.
                let to_and_fro = if seats % 2 == 1 { -1 } else { 1 };
                bone.extend(if first { [1, 2, 3, 0] } else { [to_and_fro, 0, 0, 0] });
                weight.extend(if first { [90, 40, 9] } else { [to_and_fro, 0, 0] });
                seats += 1;
            } else {
                place.push(1 + k + 3 * d.below(40));
            }
            // Every other kind has a place in the picture.
            let new = if corners == 0 { 2 } else if d.below(6) == 0 { 1 + d.below(4) } else { 0 };
            kind.push(new);
            is = if new > 0 { new - 1 } else { is };
            if is & 1 != 0 {
                uv.extend([d.about(4000), d.about(4000)]);
            }
            let step = match corners {
                0 => 120,
                c => c % 2 * 2 - 1,
            };
            [&mut *red, &mut *green, &mut *blue, &mut *alpha].into_iter().for_each(|p| p.push(step));
            stuff.extend([step; 3]);
            normal.extend([d.about(60), d.about(60)]);
            corners += 1;
        }
    }
    let many = TRIANGLES as i32;
    counts.extend([many, corners, seats, 3, MOVES.iter().map(|m| m.0 as i32).sum()]);
    // All of them; the second half; and two pieces, the first ten and ten after a gap of five.
    runs.extend([1, 0, many, 1, many / 2, many / 2, 2, 0, 10, 5, 10]);
    for (moments, bones) in MOVES {
        for n in 0..moments * bones {
            turn.extend([d.about(90), d.about(90), d.about(90), if n < bones { 8192 } else { d.about(90) }]);
            shift.extend([d.about(900), d.about(900), d.about(900)]);
        }
    }
    let mut out: Vec<u8> = [-1.5f32, 0.0, 2.25].iter().flat_map(|v| v.to_le_bytes()).collect();
    for p in &planes {
        out.extend((p.len() as u32).to_le_bytes());
        out.extend(4u32.to_le_bytes());
        (0..4).for_each(|k| out.extend(p.iter().map(|&v| (((v << 1) ^ (v >> 31)) as u32).to_le_bytes()[k])));
    }
    out
}

#[test]
fn bodies_come_out_as_they_always_did_and_take_little_room() {
    let raw = made_up();
    for coarse in [None, Some(4)] {
        let was = before::unpack(&raw, &MOVES, coarse).expect("it was made to be read");
        let (is, took) = most(|| Body::unpack(&raw, &MOVES, coarse).unwrap());
        same(&is, &was);
        let most = needs(&raw, &is);
        assert!(took <= most, "{took} bytes at once, and {most} are enough");
        one_by_one(&raw, &MOVES, coarse, &was);
    }
    let [_, corners, seats, ..] = before::counts(&raw).unwrap();
    assert!(corners > 50_000 && seats > 200, "that was no test");
}

/// A chunk of a file, unpacked.
fn chunk(file: &[u8], tag: [u8; 4]) -> Vec<u8> {
    let head: Header = bytemuck::pod_read_unaligned(&file[..size_of::<Header>()]);
    let table = &file[size_of::<Header>()..][..head.chunk_count as usize * size_of::<ChunkEntry>()];
    let mut all = table.as_chunks::<{ size_of::<ChunkEntry>() }>().0.iter().map(|c| bytemuck::pod_read_unaligned::<ChunkEntry>(c));
    let Some(c) = all.find(|c| c.tag == tag) else { return Vec::new() };
    let stored = &file[c.offset.get() as usize..][..c.len as usize];
    if c.flags & chunk_flags::PACKED == 0 {
        return stored.to_vec();
    }
    let mut out = vec![0; c.count as usize * c.stride as usize];
    let n = ruzstd::decoding::FrameDecoder::new().decode_all(stored, &mut out).unwrap();
    assert_eq!(n, out.len());
    out
}

/// What one worker opened and another put together is what one alone has.
fn between_workers(file: &[u8], life: &Life, shown: &Shown) {
    let (_, _, mut here) = Life::open(file).unwrap();
    let (raw, planes) = here.parted();
    let raw = raw.to_vec();
    let mut there = Moves::joined(raw.clone(), planes, &life.moments(), shown.body.bones).unwrap();
    assert_eq!(here.words(), there.words());
    loop {
        let [mut one, mut two] = [Vec::new(), Vec::new()];
        let more = [here.moment(|w| one.push(w)), there.moment(|w| two.push(w))];
        assert!(more[0] == more[1] && one == two);
        if !more[0] {
            break;
        }
    }
    let (small, rest) = Life::without_bodies(file).unwrap();
    assert!(small == *life && rest.code == shown.code && rest.picture == shown.picture);
    let short = Moves::joined(raw[..raw.len() - 1].to_vec(), planes, &life.moments(), shown.body.bones);
    assert!(short.is_err(), "a plane that ends early");
}

fn try_file(path: &Path) {
    let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let file = std::fs::read(path).unwrap();
    let raw = chunk(&file, tag::BODY);
    let ((life, shown, lite), took) = match name.ends_with("lite") {
        true => most(|| Lite::open(&file).map(|(a, b, c, _)| (a, b, Some(c))).unwrap()),
        false => most(|| Life::open(&file).map(|(a, b, _)| (a, b, None)).unwrap()),
    };
    let whole = match name.ends_with("lite") {
        true => Lite::read(&file).unwrap().1,
        false => Life::read(&file).unwrap().1,
    };
    assert!(shown.body.moments.is_empty() && shown.body.turns.is_empty());
    let moves: Vec<_> = life.moves.iter().map(|m| (m.moments, life.skeletons[m.skeleton as usize].bones)).collect();
    let coarse = lite.as_ref().map(|l| l.head.coarse);
    let (was, old) = most(|| before::unpack(&raw, &moves, coarse).unwrap());
    same(&whole.body, &was);
    drop(whole);
    let slow = one_by_one(&raw, &moves, coarse, &was);
    if coarse.is_none() {
        between_workers(&file, &life, &shown);
    }
    drop(was);
    let (is, new) = most(|| Body::unpack(&raw, &moves, coarse).unwrap());
    let enough = needs(&raw, &is);
    let mb = |n: usize| n as f64 / 1e6;
    println!("{name}: {:.1} MB at once with its file; bodies alone {:.1}, before {:.1}; as a page has them, with the packed ones {:.1}, now {:.1}", mb(took + file.len()), mb(new), mb(old), mb(new + raw.len()), mb(slow));
    assert!(new <= enough, "{name}: {new} bytes at once, and {enough} are enough");
    assert!(took + file.len() <= MOST_AT_ONCE, "{name}: {took} bytes at once");
    // And each of the finer shapes that a phone unpacks by itself.
    if let Some(lite) = lite {
        let fine = chunk(&file, own::FINE);
        for (n, s) in (0..).zip(&lite.shapes) {
            let mut raw = vec![0; s.whole as usize];
            ruzstd::decoding::FrameDecoder::new().decode_all(&fine[s.first as usize..][..s.bytes as usize], &mut raw).unwrap();
            same(&lite.shape(n).unwrap(), &before::shape(&raw, shown.body.bones).unwrap());
        }
    }
}

#[test]
fn so_do_those_of_real_zones() {
    let Ok(folder) = std::env::var("LIVES") else {
        println!("LIVES=folder names no files, so only what is made up here was tried");
        return;
    };
    let all = std::fs::read_dir(folder).unwrap().map(|f| f.unwrap().path());
    let mut all: Vec<_> = all.filter(|p| p.extension().is_some_and(|e| e == "wslife" || e == "wslite")).collect();
    all.sort();
    assert!(!all.is_empty(), "nobody lives in that folder");
    all.iter().for_each(|p| try_file(p));
}
