//! `cook lite`: the `.wslite` for phones, from a finished `.wslife` alone. Shapes become coarser, movements get fewer moments
//! and the picture is half as large or less, until all of it fits what the graphics card may hold.

use crate::fewer::fewer;
use crate::life_pack::{Corner, bone, pack};
use crate::wspack::Result;
use bytemuck::Pod;
use format::coder::astc::{Careful, Texels};
use format::life::lite::{self, FINE, Head, Lite, MIDDLE, MOST_ON_CARD, SEATS, Shape, TRIANGLES, own};
use format::life::{BOX, LEVELS, Life, List, Move, Part, Shown, move_flags, tag};
use rayon::prelude::*;
use rustc_hash::FxHashMap;

/// Metres up to which a fine and a middle shape are wanted, of somebody so tall. Whoever is larger has them for longer.
const UNTIL: [f32; 2] = [4.0, 20.0];
const TALL: f32 = 1.75;
/// Metres that a bone's surface may be off between two moments, at first and at the most.
const OFF: [f64; 2] = [0.006, 0.02];
/// How large the picture is against that of the computers, at first and at the least.
const PICTURE: [f64; 2] = [0.5, 0.2];
/// Bent further than this is an edge to the eye, by level.
const CREASE: [f64; 3] = [0.7, 0.6, 0.4];
/// A list of the file with so much of the wanted triangles is taken as it is.
const NEARLY: f64 = 0.6;

type Triangles = (Vec<Corner>, Vec<[u32; 3]>);

/// How the finished file came out.
pub struct Made {
    pub file: Vec<u8>,
    pub said: String,
}

pub fn lite(file: &[u8]) -> Result<Made> {
    let (life, shown) = Life::read(file).map_err(|e| e.to_string())?;
    let corners = Corner::all(&shown.body.corners);

    // Forms with the same shapes share them here, too. Only whoever can be spoken to has one for a talk.
    let mut talks = vec![false; life.forms.len()];
    life.actors.iter().filter(|a| a.talk != format::NONE).for_each(|a| talks[a.form as usize] = true);
    let (mut kinds, mut number): (Vec<([u32; LEVELS], bool)>, FxHashMap<_, usize>) = (Vec::new(), FxHashMap::default());
    let kind_of: Vec<usize> = life
        .forms
        .iter()
        .zip(talks)
        .map(|(f, talks)| {
            *number.entry((f.levels, talks)).or_insert_with(|| {
                kinds.push((f.levels, talks));
                kinds.len() - 1
            })
        })
        .collect();
    let bodies: Vec<[Triangles; 3]> = kinds.par_iter().map(|(l, talks)| shapes(&corners, &shown, l, *talks)).collect();
    let mut packed: Vec<(Shape, Vec<u8>)> = bodies
        .par_iter()
        .flat_map_iter(|b| {
            [&b[0], &b[1]].into_iter().filter(|b| !b.1.is_empty()).map(|(c, all)| {
                let raw = pack(c, std::slice::from_ref(all), &[]);
                let kind = if all.len() > TRIANGLES[1] { FINE } else { MIDDLE } as u32;
                let whole = raw.len() as u32;
                (Shape { whole, corners: c.len() as u32, indexes: all.len() as u32 * 3, kind, ..Shape::default() }, zip(&raw))
            })
        })
        .collect();
    let mut fine = Vec::new();
    for (s, bytes) in &mut packed {
        (s.first, s.bytes) = (fine.len() as u32, bytes.len() as u32);
        fine.append(bytes);
    }
    let shapes: Vec<Shape> = packed.iter().map(|p| p.0).collect();
    let of = |kind: usize| shapes.iter().filter(move |s| s.kind == kind as u32);
    let room =
        [FINE, MIDDLE].map(|k| [of(k).map(|s| s.corners).max().unwrap_or(0), of(k).map(|s| s.indexes).max().unwrap_or(0)]);
    let seats = [FINE, MIDDLE].map(|k| (of(k).count().clamp(1, SEATS[k])) as u32);

    // Movements, and how far off they are with fewer moments.
    let acts: Vec<Act> =
        life.moves.iter().zip(&life.firsts).map(|(m, &first)| Act::new(&life, &shown, &corners, m, first)).collect();
    let offs: Vec<Vec<(usize, f64)>> = acts.par_iter().map(Act::offs).collect();
    let picture = Picture::read(&shown.picture)?;

    let farthest: Vec<&Triangles> = bodies.iter().map(|b| &b[2]).collect();
    let far = farthest.iter().map(|b| (b.0.len(), b.1.len() * 3)).fold((0, 0), |a, b| (a.0 + b.0, a.1 + b.1));
    // What doesn't change any more, whatever the movements and the picture become.
    let head = Head { of: lite::mark(file), room, seats, coarse: 1, ..Head::default() };
    let fixed = gpu::bodies::few_on_card(&life, &head, shown.body.bones, far);
    let ([mut off, worst], [mut large, least]) = (OFF, PICTURE);
    let (many, side) = loop {
        let many: Vec<usize> = offs.iter().map(|o| o.iter().find(|o| o.1 <= off).or(o.last()).map_or(1, |o| o.0)).collect();
        let turns: usize = many.iter().zip(&acts).map(|(m, a)| m * a.bones * 12).sum();
        let side = picture.side(large);
        let blocks: usize = lite::sizes(side.0, side.1).map(|s| s.1).sum();
        if fixed + turns + blocks <= MOST_ON_CARD {
            break (many, side);
        }
        if off < worst {
            off = (off * 1.2).min(worst);
        } else if large > least && !shown.picture.is_empty() {
            large = (large * 0.94).max(least);
        } else {
            return Err(format!(
                "they need {} bytes of a phone's graphics card, and may have {MOST_ON_CARD}: {} moments and {} bodies are too many",
                fixed + turns + blocks,
                many.iter().sum::<usize>(),
                bodies.len()
            ).into());
        }
    };
    let moves: Vec<Vec<Vec<[f64; 7]>>> = acts.par_iter().zip(&many).map(|(a, &m)| a.with(m)).collect();
    let furthest = moves.iter().flatten().flatten().flat_map(|b| b[4..].iter()).fold(0.0f64, |m, v| m.max(v.abs()));
    let coarse = [1, 2, 4, 8, 16, 32, 64]
        .into_iter()
        .find(|&c| furthest * 4096.0 < 32767.0 * f64::from(c))
        .ok_or("a bone goes further than 500 m")?;
    let whole = |b: &[f64; 7]| std::array::from_fn(|k| (b[k] * if k < 4 { 8192.0 } else { 4096.0 }).round() as i32);
    let moves: Vec<Vec<Vec<[i32; 7]>>> =
        moves.iter().map(|m| m.iter().map(|b| b.iter().map(whole).collect()).collect()).collect();

    let (mut all, mut lists) = (Vec::new(), Vec::new());
    for (c, own) in farthest {
        let base = all.len() as u32;
        all.extend(c);
        lists.push(own.iter().map(|t| t.map(|v| v + base)).collect());
    }
    let mut body: Vec<u8> = shown.body.low.iter().flat_map(|v| v.to_le_bytes()).collect();
    body.extend(pack(&all, &lists, &moves));

    // Which shape is each body's middle one: whoever has a finer one has it right before that.
    let middle: Vec<u32> = bodies
        .iter()
        .scan(0, |n, b| {
            *n += 1 + u32::from(!b[0].1.is_empty());
            Some(*n - 1)
        })
        .collect();
    let mut forms = life.forms.clone();
    for (f, &k) in forms.iter_mut().zip(&kind_of) {
        let m = middle[k];
        f.levels = [m - u32::from(!bodies[k][0].1.is_empty()), m, m, k as u32];
        let more = (f.tall / TALL).clamp(0.5, 3.0);
        f.until = [UNTIL[0] * more, UNTIL[1] * more, UNTIL[1] * more];
    }
    let mut thin = life.moves.clone();
    thin.iter_mut().zip(&many).for_each(|(m, &n)| m.moments = n as u32);
    let head = Head { coarse, picture: side.0, sizes: side.1, ..head };
    let text = |tag, s: &str| part(tag, s.as_bytes());
    let parts = [
        part(own::HEAD, &[head]),
        part(tag::SKEL, &life.skeletons),
        part(tag::BONE, &life.bones),
        part(tag::FORM, &forms),
        part(tag::LOOK, &life.looks),
        part(tag::MOVE, &thin),
        part(tag::SPOT, &life.spots),
        part(tag::WAYS, &life.ways),
        part(tag::WAYP, &life.points),
        part(tag::PLAN, &life.legs),
        part(tag::ACTR, &life.actors),
        part(tag::MANN, &life.manners),
        part(tag::TALK, &life.talks),
        part(tag::PAGE, &life.pages),
        part(tag::ANSW, &life.answers),
        part(tag::COND, &life.conditions),
        text(tag::WORD, &life.words),
        text(tag::THEM, &life.theme),
        text(tag::WGSL, &shown.code),
        part(own::SHAP, &shapes),
        Part { tag: own::FINE, count: fine.len() as u32, packed: false, bytes: fine },
        part(tag::BODY, &body),
        part(tag::PICT, &picture.blocks(side)),
    ];
    let out = lite::write(&parts).map_err(|e| e.to_string())?;
    let (small, few, lite) = Lite::read(&out).map_err(|e| e.to_string())?;
    for n in 0..lite.shapes.len() as u32 {
        lite.shape(n).map_err(|e| format!("shape {n}: {e}"))?;
    }
    let on_card = on_card(&small, &few, &lite);
    if on_card > MOST_ON_CARD {
        return Err(format!("{on_card} bytes on the card, and {MOST_ON_CARD} may be").into());
    }
    let most = |level: usize| bodies.iter().map(|b| b[level].1.len()).max().unwrap_or(0);
    let said = format!(
        "for phones: {:.2} MB on the card, {} bytes to load; {}, {} and {} triangles at most from near to far, {} and {} seats of {:?} \
         corners and indexes; {} of {} moments, {:.0} mm off at most; the picture is {} x {}",
        on_card as f64 / 1e6,
        out.len(),
        most(0),
        most(1),
        most(2),
        seats[0],
        seats[1],
        room,
        many.iter().sum::<usize>(),
        life.moves.iter().map(|m| m.moments).sum::<u32>(),
        offs.iter().zip(&many).filter_map(|(o, m)| o.iter().find(|o| o.0 == *m)).fold(0.0, |m, o| o.1.max(m)) * 1000.0,
        side.0[0],
        side.0[1],
    );
    Ok(Made { file: out, said })
}
/// Bytes that a phone's card holds of that file, whoever is near.
pub fn on_card(life: &Life, shown: &Shown, lite: &Lite) -> usize {
    let far = (shown.body.corners.len() / format::life::CORNER, shown.body.indexes.len());
    gpu::bodies::few_on_card(life, &lite.head, shown.body.bones, far) + shown.body.turns.len() * 4 + shown.picture.len()
}
/// Whether a file for phones was made from that one.
pub fn belongs(whole: &[u8], few: &[u8]) -> Result<()> {
    let (_, _, lite) = Lite::read(few).map_err(|e| e.to_string())?;
    if lite.head.of != lite::mark(whole) {
        return Err("it was made from another file: make it anew with `cook lite`".into());
    }
    Ok(())
}

fn zip(b: &[u8]) -> Vec<u8> {
    zstd::bulk::compress(b, 19).expect("memory is enough for that")
}
fn part<T: Pod>(tag: [u8; 4], list: &[T]) -> Part {
    Part { tag, count: list.len() as u32, packed: true, bytes: zip(bytemuck::cast_slice(list)) }
}

/// A body's shapes: for a talk, for near, and for far. The first is empty for whoever doesn't talk.
fn shapes(corners: &[Corner], shown: &Shown, levels: &[u32; LEVELS], talks: bool) -> [Triangles; 3] {
    let list = |l: List| -> Vec<[u32; 3]> {
        let own = &shown.body.indexes[l.first as usize..][..l.many as usize];
        own.as_chunks::<3>().0.iter().map(|t| t.map(|i| u32::from(i) + l.base)).collect()
    };
    let lists = levels.map(|l| list(shown.body.lists[l as usize]));
    std::array::from_fn(|k| {
        if k == 0 && !talks {
            return Triangles::default();
        }
        let most = TRIANGLES[k];
        // One that was made for this, or else the coarsest that has more than enough.
        let fits = lists.iter().filter(|l| l.len() <= most && l.len() as f64 >= most as f64 * NEARLY).max_by_key(|l| l.len());
        let more = lists.iter().filter(|l| l.len() > most).min_by_key(|l| l.len());
        fewer(corners, fits.or(more).unwrap_or(&lists[0]), most, CREASE[k])
    })
}

/// A movement in numbers that can be halved.
struct Act {
    loops: bool,
    bones: usize,
    moments: Vec<Vec<[f64; 7]>>,
    /// The corners of the box round what hangs on each bone, in metres.
    points: Vec<Vec<[f64; 3]>>,
}
impl Act {
    fn new(life: &Life, shown: &Shown, corners: &[Corner], m: &Move, first: u32) -> Self {
        let bones = life.skeletons[m.skeleton as usize].bones as usize;
        let mut boxes = vec![[[f64::MAX; 3], [f64::MIN; 3]]; bones];
        for f in life.forms.iter().filter(|f| f.skeleton == m.skeleton) {
            let l = shown.body.lists[f.levels[LEVELS - 1] as usize];
            for &i in &shown.body.indexes[l.first as usize..][..l.many as usize] {
                let c = &corners[(u32::from(i) + l.base) as usize];
                for (&b, _) in c.bones.iter().zip(&c.weights).filter(|w| *w.1 > 80) {
                    for k in 0..3 {
                        let v = f64::from(shown.body.low[k]) + f64::from(c.at[k]) / 65535.0 * f64::from(BOX);
                        let [low, high] = &mut boxes[b as usize];
                        (low[k], high[k]) = (low[k].min(v), high[k].max(v));
                    }
                }
            }
        }
        let points = boxes.iter().map(|[low, high]| {
            let all = (0..8).map(|n| std::array::from_fn(|k| if n >> k & 1 == 0 { low[k] } else { high[k] }));
            if low[0] > high[0] { Vec::new() } else { all.collect() }
        });
        let stride = shown.body.bones as usize * 12;
        let mut moments: Vec<Vec<[f64; 7]>> = (first..first + m.moments)
            .map(|n| {
                let own = &shown.body.moments[n as usize * stride..][..bones * 12];
                own.as_chunks::<12>().0.iter().map(|b| bone(b)).collect()
            })
            .collect();
        // Of the two turns that are the same, the one that is nearer to the last moment's.
        for n in 1..moments.len() {
            let (was, now) = moments.split_at_mut(n);
            for (w, b) in was[n - 1].iter().zip(&mut now[0]) {
                if (0..4).map(|k| w[k] * b[k]).sum::<f64>() < 0.0 {
                    b[..4].iter_mut().for_each(|v| *v = -*v);
                }
            }
        }
        Self { loops: m.flags & move_flags::LOOPS != 0, bones, moments, points: points.collect() }
    }
    /// Where moment `i` of `many` lies among all.
    fn place(&self, i: usize, many: usize) -> (usize, usize, f64) {
        let n = self.moments.len();
        let at =
            if self.loops { i as f64 * n as f64 / many as f64 } else { i as f64 * (n - 1) as f64 / (many - 1).max(1) as f64 };
        let one = (at as usize).min(n - 1);
        (one, if self.loops { (one + 1) % n } else { (one + 1).min(n - 1) }, at - one as f64)
    }
    /// So many moments, evenly spaced as the page wants them.
    fn with(&self, many: usize) -> Vec<Vec<[f64; 7]>> {
        (0..many)
            .map(|i| {
                let (one, two, part) = self.place(i, many);
                let both = self.moments[one].iter().zip(&self.moments[two]);
                both.map(|(a, b)| {
                    // From the last moment to the first, the turn may be the other one.
                    let sign = if (0..4).map(|k| a[k] * b[k]).sum::<f64>() < 0.0 { -1.0 } else { 1.0 };
                    std::array::from_fn(|k| a[k] + (b[k] * if k < 4 { sign } else { 1.0 } - a[k]) * part)
                })
                .collect()
            })
            .collect()
    }
    /// Where the points of all bones are at that moment.
    fn put(&self, moment: &[[f64; 7]]) -> Vec<glam::DVec3> {
        let one = |(b, own): (&[f64; 7], &Vec<[f64; 3]>)| {
            let q = glam::DQuat::from_xyzw(b[0], b[1], b[2], b[3]);
            let (size, shift) = (q.length_squared(), glam::DVec3::new(b[4], b[5], b[6]));
            let turn = if size > 1e-9 { q.normalize() } else { glam::DQuat::IDENTITY };
            own.iter().map(|p| turn * glam::DVec3::from(*p) * size + shift).collect::<Vec<_>>()
        };
        moment.iter().zip(&self.points).flat_map(one).collect()
    }
    /// The fewest moments first, each with the metres that it is off at worst.
    fn offs(&self) -> Vec<(usize, f64)> {
        let n = self.moments.len();
        let should: Vec<_> = self.moments.iter().map(|m| self.put(m)).collect();
        let mut out = Vec::new();
        let mut many = 1;
        while many < n {
            let is: Vec<_> = self.with(many).iter().map(|m| self.put(m)).collect();
            let mut off = 0.0f64;
            for (i, should) in should.iter().enumerate() {
                // As `actors::mix` has it.
                let last = if self.loops { many } else { many - 1 };
                let at = i as f64 / if self.loops { n } else { (n - 1).max(1) } as f64 * last as f64;
                let one = (at as usize).min(many - 1);
                let two = if self.loops { (one + 1) % many } else { (one + 1).min(many - 1) };
                for ((a, b), p) in is[one].iter().zip(&is[two]).zip(should) {
                    off = off.max(a.lerp(*b, at - one as f64).distance_squared(*p));
                }
            }
            out.push((many, off.sqrt()));
            many += (many / 6).max(1);
        }
        out.push((n, 0.0));
        out
    }
}

/// The one picture of all, in light that can be added up. Its fourth channel says where paint goes, and not how clear it is.
struct Picture {
    side: [usize; 2],
    texels: Vec<[f32; 4]>,
}
impl Picture {
    fn read(webp: &[u8]) -> Result<Self> {
        if webp.is_empty() {
            return Ok(Self { side: [0; 2], texels: Vec::new() });
        }
        let wrong = |e: image_webp::DecodingError| format!("the picture: {e}");
        let mut d = image_webp::WebPDecoder::new(std::io::Cursor::new(webp)).map_err(wrong)?;
        let (w, h) = d.dimensions();
        let mut bytes = vec![0; d.output_buffer_size().ok_or("the picture is too large")?];
        d.read_image(&mut bytes).map_err(wrong)?;
        let wide = if d.has_alpha() { 4 } else { 3 };
        let texels = bytes
            .chunks_exact(wide)
            .map(|t| std::array::from_fn(|k| if k < 3 { linear(t[k]) } else { f32::from(*t.get(3).unwrap_or(&255)) }));
        Ok(Self { side: [w as usize, h as usize], texels: texels.collect() })
    }
    /// Its width and height at that size, and how many sizes there are down to a block.
    fn side(&self, large: f64) -> ([u32; 2], u32) {
        if self.texels.is_empty() {
            return ([0; 2], 0);
        }
        let side = self.side.map(|s| ((s as f64 * large / 4.0).round().max(1.0) * 4.0) as u32);
        // As many as computers have, less the one that is left out.
        (side, (side[0].min(side[1]).ilog2() - 1).clamp(1, 7))
    }
    fn blocks(&self, (side, many): ([u32; 2], u32)) -> Vec<u8> {
        let coder = Careful::new();
        let sizes: Vec<_> = lite::sizes(side, many).collect();
        let one = |(side, _): ([u32; 2], usize)| {
            let [w, h] = side.map(|s| s as usize);
            let texels = self.at([w, h]);
            let blocks = |y: usize| {
                let (texels, coder) = (&texels, &coder);
                (0..w.div_ceil(4)).into_par_iter().flat_map_iter(move |x| {
                    let at = |c: usize, r: usize| texels[(y * 4 + r).min(h - 1) * w + (x * 4 + c).min(w - 1)];
                    let own: Texels = std::array::from_fn(|k| std::array::from_fn(|r| std::array::from_fn(|c| at(c, r)[k])));
                    coder.block(&own, [1.0; 4]).0
                })
            };
            (0..h.div_ceil(4)).into_par_iter().flat_map(blocks).collect::<Vec<u8>>()
        };
        sizes.into_iter().flat_map(one).collect()
    }
    /// The mean of all that a texel covers, as bytes would have it: 0 to 255.
    fn at(&self, [w, h]: [usize; 2]) -> Vec<[f32; 4]> {
        let spans = |from: usize, to: usize| -> Vec<Vec<(usize, f32)>> {
            let wide = from as f64 / to as f64;
            (0..to)
                .map(|i| {
                    let (a, b) = (i as f64 * wide, (i + 1) as f64 * wide);
                    let own = (a as usize)..(b.ceil() as usize).min(from);
                    own.map(|k| (k, ((b.min((k + 1) as f64) - a.max(k as f64)) / wide) as f32)).collect()
                })
                .collect()
        };
        let (across, down) = (spans(self.side[0], w), spans(self.side[1], h));
        let row = |y: usize| {
            let across = &across;
            let own = &down[y];
            (0..w).into_par_iter().map(move |x| {
                let mut sum = [0.0; 4];
                for &(r, much) in own {
                    for &(c, part) in &across[x] {
                        let t = &self.texels[r * self.side[0] + c];
                        (0..4).for_each(|k| sum[k] += t[k] * much * part);
                    }
                }
                std::array::from_fn(|k| if k < 3 { byte(sum[k]) } else { sum[k] })
            })
        };
        (0..h).into_par_iter().flat_map(row).collect()
    }
}
fn linear(v: u8) -> f32 {
    let v = f32::from(v) / 255.0;
    if v <= 0.04045 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) }
}
fn byte(v: f32) -> f32 {
    255.0 * if v <= 0.003_130_8 { v * 12.92 } else { 1.055 * v.powf(1.0 / 2.4) - 0.055 }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn act(loops: bool, n: usize) -> Act {
        let moment = |i: usize| {
            let a = (i as f64 / n as f64 * std::f64::consts::TAU).sin() * 0.4;
            vec![[0.0, 0.0, (a / 2.0).sin(), (a / 2.0).cos(), 0.0, a * 0.1, 0.0]]
        };
        Act { loops, bones: 1, moments: (0..n).map(moment).collect(), points: vec![vec![[0.0, 1.0, 0.0]]] }
    }
    #[test]
    fn fewer_moments_are_the_same_movement() {
        for loops in [true, false] {
            let a = act(loops, 60);
            let offs = a.offs();
            assert_eq!(offs.last(), Some(&(60, 0.0)));
            let few = offs.iter().find(|o| o.1 < 0.006).unwrap().0;
            assert!((8..30).contains(&few), "{few}");
            assert_eq!(a.with(60), a.moments);
            // It begins and ends where it did.
            assert_eq!(a.with(few)[0], a.moments[0]);
            assert!(loops || a.with(few)[few - 1] == a.moments[59]);
        }
        // Who stands still needs one moment.
        let mut still = act(true, 30);
        still.moments = vec![still.moments[7].clone(); 30];
        assert!(still.offs()[0].1 < 1e-9);
    }
    #[test]
    fn a_smaller_picture_has_the_same_light() {
        let p = Picture { side: [8, 6], texels: (0..48).map(|i| [(i % 2) as f32, 0.5, 1.0, 255.0 * (i % 2) as f32]).collect() };
        for side in [[4, 3], [2, 2], [1, 1]] {
            for t in p.at(side) {
                assert!(
                    (t[0] - byte(0.5)).abs() < 0.1 && (t[1] - byte(0.5)).abs() < 0.1 && (t[3] - 127.5).abs() < 0.1,
                    "{t:?}"
                );
            }
        }
        assert_eq!(p.side(0.5).0, [4, 4]);
    }
}
