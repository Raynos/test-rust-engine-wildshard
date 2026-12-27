//! Makes what `format::coder::picture` knows beforehand, out of the packs that zones are cooked from, and says
//! how small their tiles get with it:
//!   cargo run --release -p cook --example pictures -- <zone.wspack>... [--out crates/format/src/coder/picture.bin]
//!       [--ours]       measure what is there, and learn nothing
//!       [--learn <n>]  learn from every nth tile (11)
//!       [--test <n>]   measure every nth tile (33); the ones learnt from are others
//!       [--packs <file>]  write the measured packs of the second rule, for `format`'s example `alike`
//! It prints the line for `HASH`. What is new needs a new number in `format::zone::packing` once files are online.

use cook::picture::{Limit, Axes, Coder, Costs, Rounder, Tile};
use cook::texture::{Pictures, sources};
use cook::wspack::Pack;
use format::coder::picture::*;
use format::zone::Blocks;
use format::coder::write::Written;
use format::coder::{
    FAMILIES, OF_PICTURES, SCALE, Shares, TABLES_FILE, TOKENS, Tables, first,
};
use rayon::prelude::*;

const FROM: usize = first(OF_PICTURES.start);
const CONTEXTS: usize = first(OF_PICTURES.end);
type Matrix = [[f64; 4]; 4];
type Squares1 = Vec<[[f64; AROUND + 1]; AROUND]>;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let after = |name: &str| {
        args.iter()
            .position(|a| a == name)
            .and_then(|i| args.get(i + 1))
    };
    let nth = |name: &str, n: usize| after(name).map_or(n, |v| v.parse().expect("a number"));
    let (learn_nth, test_nth) = (nth("--learn", 11), nth("--test", 33));
    let ours = args.iter().any(|a| a == "--ours");
    let (mut learn, mut test, mut count) = (vec![], vec![], 0);
    for file in args.iter().filter(|a| a.ends_with(".wspack")) {
        let pack = Pack::read(&std::fs::read(file).expect("reads the pack")).expect("a pack");
        let all = sources(&Pictures::new(&pack).expect("pictures"), &pack);
        for (i, s) in all.iter().enumerate().map(|(i, t)| (count + i, t)) {
            if i % test_nth == test_nth / 2 {
                test.push(Tile::new(s));
            } else if !ours && i % learn_nth == 0 {
                learn.push(Tile::new(s));
            }
        }
        count += all.len();
    }
    println!(
        "{count} tiles, {} to learn from, {} to measure",
        learn.len(),
        test.len()
    );
    let file = if ours { FILE.to_vec() } else { teach(&learn) };
    if !ours {
        let hash = format::hash16(&file).map(|b| format!("{b:02x}")).concat();
        println!("{} bytes; in picture.rs: HASH = \"{hash}\"", file.len());
        if let Some(out) = after("--out") {
            std::fs::write(out, &file).expect("writes the file");
        }
    }
    measure(&file, &test, count, after("--packs"));
}

fn tables(o: &Opener) -> Tables {
    Tables::parse(TABLES_FILE, o.shares()).expect("tables")
}

fn measure(file: &[u8], test: &[Tile], count: usize, packs: Option<&String>) {
    let o = Opener::parse(file).expect("just made");
    let t = tables(&o);
    let c = Coder {
        tables: &t,
        learnt: o.learnt(),
        maker: o.maker(),
        mean: Costs::new(&t, None),
    };
    let db = |e: f32| 10.0 * (65025.0 / e.max(1e-3)).log10();
    // As the cook makes them now; and with the quick maker, from the source.
    let before: Vec<Vec<u8>> = test.par_iter().map(cooks).collect();
    let today: Vec<f32> = test.iter().zip(&before).map(|(t, b)| t.error(b)).collect();
    let quick: Vec<f32> = test
        .par_iter()
        .map(|t| t.error(&makers(t, o.maker())))
        .collect();
    let mean = |l: &[f32]| l.iter().map(|e| db(*e)).sum::<f32>() / l.len() as f32;
    for alpha in [false, true] {
        let of = |l: &[f32]| -> Vec<f32> {
            l.iter()
                .zip(test)
                .filter(|t| t.1.alpha == alpha)
                .map(|t| *t.0)
                .collect()
        };
        println!(
            "{} channels: cook {:.1} dB, quick maker {:.1} dB",
            3 + alpha as u8,
            mean(&of(&today)),
            mean(&of(&quick))
        );
    }
    println!("rule                               MB for all     dB  can't  ms to make a tile");
    for (name, worse, enough) in [("the cook's: 1 dB, or 42 dB", 1.0, 42.0), ("3 dB worse, or 38 dB", 3.0, 38.0)] {
        let start = std::time::Instant::now();
        let r: Vec<_> = test
            .par_iter()
            .zip(&before)
            .map(|(t, b)| c.fit(t, &Limit::new(t, b, worse, enough)))
            .collect();
        let good: Vec<_> = r.iter().flatten().collect();
        // One that can't stays as it is: about 7 kB with zstd.
        let bytes =
            good.iter().map(|c| c.pack.len()).sum::<usize>() + (r.len() - good.len()) * 7000;
        let loud = mean(&good.iter().map(|c| c.error).collect::<Vec<_>>());
        let ms = start.elapsed().as_secs_f64() * 1e3 / test.len() as f64;
        println!(
            "{name:<32} {:>10.1} {loud:>8.1} {:>4} {ms:>8.0}",
            bytes as f64 / test.len() as f64 * count as f64 / 1e6,
            r.len() - good.len()
        );
        if let Some(file) = packs.filter(|_| enough == 42.0) {
            let mut list = vec![];
            for c in &good {
                list.extend(3u32.to_le_bytes());
                list.extend((c.pack.len() as u32).to_le_bytes());
                list.extend(&c.pack);
                list.resize(list.len().next_multiple_of(4), 0);
            }
            std::fs::write(file, list).expect("writes the packs");
        }
        for c in good.iter().step_by(17) {
            let mut back = vec![];
            o.open(&t, &c.pack, Blocks::Astc, &mut back).expect("reads back");
            assert!(back == c.blocks, "a tile reads back differently");
        }
    }
}
fn each_block(t: &Tile, mut f: impl FnMut(&[usize; 16]) -> [u8; 16]) -> Vec<u8> {
    let _ = t;
    (0..1024)
        .flat_map(|b| {
            f(&std::array::from_fn(|i| {
                (b / 32 * 4 + i / 4) * SIDE + b % 32 * 4 + i % 4
            }))
        })
        .collect()
}
fn cooks(t: &Tile) -> Vec<u8> {
    each_block(t, |at| cook::astc::encode(&at.map(|i| t.source[i])))
}
fn makers(t: &Tile, m: &format::coder::astc::Maker) -> Vec<u8> {
    each_block(t, |at| {
        let texels = std::array::from_fn(|k| {
            std::array::from_fn(|y| std::array::from_fn(|x| t.source[at[y * 4 + x]][k] as f32))
        });
        m.block(&texels, t.edges())
    })
}

/// One tile with one size and step.
struct Lesson<'a> {
    tile: &'a Tile,
    size: u8,
    step: u8,
    axes: u8,
    cosines: Vec<f32>,
    picture: Picture,
    levels: Vec<u8>,
}

fn teach(tiles: &[Tile]) -> Vec<u8> {
    let mut learnt = Learnt {
        axes: [[[0.0; 4]; 4]; 32],
        weights: [[[[8; AROUND]; RINGS]; 2]; 3],
        nearer: [[0; LEVELS]; 2],
    };
    for alpha in [false, true] {
        let all: Vec<Matrix> = tiles
            .iter()
            .filter(|t| t.alpha == alpha)
            .map(Tile::spread)
            .collect();
        for (i, a) in axes(&all).iter().enumerate() {
            learnt.axes[alpha as usize * 16 + i] = a.map(|r| r.map(|v| v as f32));
        }
    }
    let mut lessons: Vec<Lesson> = tiles
        .par_iter()
        .enumerate()
        .flat_map_iter(|(i, tile)| {
            let axes = tile.axes(&learnt);
            let on: Axes = learnt.axes[tile.alpha as usize * 16 + axes as usize];
            (0..3u8).map(move |size| Lesson {
                tile,
                size,
                step: [12, 16, 20, 24, 28, 32][(i * 5 + size as usize * 2) % 6],
                axes,
                cosines: tile.cosines(&on, size as usize),
                picture: Picture::default(),
                levels: vec![],
            })
        })
        .collect();
    // At first every number is as likely as its size says.
    let plain: Shares = {
        let mut s: Shares = [1; TOKENS];
        let mut left = SCALE as u16 - TOKENS as u16;
        for v in &mut s[..12] {
            let n = left / 2;
            *v += n;
            left -= n;
        }
        s[0] += left;
        s
    };
    let mut shares = vec![plain; SETS * (CONTEXTS - FROM)];
    for pass in 0..5 {
        let t = Tables::parse(TABLES_FILE, &shares).expect("tables");
        let costs = Costs::new(&t, None);
        let written: Vec<Written> = lessons
            .par_iter_mut()
            .map(|l| {
                let head = Picture {
                    size: l.size,
                    alpha: l.tile.alpha,
                    edges: l.tile.edges() as u8,
                    axes: l.axes,
                    step: l.step,
                    numbers: vec![],
                };
                let r = Rounder::new(
                    &l.cosines,
                    head,
                    &costs,
                    if pass == 0 { 0.03 } else { 0.12 },
                );
                let (w, p, levels) = Written::picture(r, &learnt).expect("a tile");
                (l.picture, l.levels) = (p, levels);
                w
            })
            .collect();
        println!(
            "pass {pass}: {:.0} bytes a tile",
            written
                .par_iter()
                .map(|w| w.clone().pack_picture(&t).expect("a tile").len())
                .sum::<usize>() as f64
                / written.len() as f64
        );
        if pass < 3 {
            learnt.weights = weights(&lessons, &learnt);
            let again: Vec<Written> = lessons
                .par_iter_mut()
                .map(|l| {
                    let (w, _, levels) = Written::picture(&l.picture, &learnt).expect("a tile");
                    l.levels = levels;
                    w
                })
                .collect();
            shares = learn(&again);
        } else {
            shares = learn(&written);
        }
        learnt.nearer = nearer(&lessons);
    }
    let raw: Vec<u8> = shares
        .iter()
        .flatten()
        .flat_map(|v| v.to_le_bytes())
        .collect();
    let mut file = vec![VERSION, 0, 0, 0];
    file.extend(learnt.write());
    file.extend(zstd::bulk::compress(&raw, 19).expect("zstd into memory"));
    file
}

/// Looks at everything around each number while the numbers go by.
struct Watch<'a> {
    p: &'a Picture,
    axes: usize,
    sums: Vec<Squares1>,
}
impl Source for Watch<'_> {
    fn head(&self) -> u32 {
        self.p.head()
    }
    fn mean(&mut self, at: usize, guess: i32) -> i32 {
        (&mut &*self.p).mean(at, guess)
    }
    fn square(&mut self, at: usize, near: &Near, large: &mut [u8]) -> (&[i16], usize) {
        let q = near.squares;
        let n = q.side * q.side;
        let list = &self.p.numbers[at * n..][..n];
        let last = q
            .scan
            .iter()
            .rposition(|k| *k > 0 && list[*k as usize] != 0)
            .unwrap_or(0);
        let sums = &mut self.sums[(at * n >= self.axes) as usize];
        for k in q.scan[..last + 1].iter().skip(1).map(|k| *k as usize) {
            let v = near.around(large, k);
            let size = list[k].unsigned_abs().min(255);
            large[near.place(k)] = size as u8;
            // Small numbers matter as much as large ones.
            let w = 1.0 / (0.1 + v.iter().sum::<u32>() as f64 / 10.0).powi(2);
            let s = &mut sums[q.ring[k] as usize];
            for i in (0..AROUND).filter(|i| v[*i] > 0) {
                for j in 0..AROUND {
                    s[i][j] += w * (v[i] * v[j]) as f64;
                }
                s[i][AROUND] += w * v[i] as f64 * size.min(30) as f64;
            }
        }
        (list, last)
    }
}
/// How much each number around counts: least squares, none below 0.
fn weights(lessons: &[Lesson], learnt: &Learnt) -> [[[[u8; AROUND]; RINGS]; 2]; 3] {
    let none = || vec![vec![vec![[[0f64; AROUND + 1]; AROUND]; RINGS]; 2]; 3];
    let add = |a: &mut Vec<Vec<Squares1>>, b: &Vec<Vec<Squares1>>| {
        for (a, b) in a
            .iter_mut()
            .flatten()
            .flatten()
            .zip(b.iter().flatten().flatten())
        {
            a.as_flattened_mut()
                .iter_mut()
                .zip(b.as_flattened())
                .for_each(|(a, b)| *a += b);
        }
    };
    let sums = lessons
        .par_iter()
        .fold(none, |mut all, l| {
            let w = Watch {
                p: &l.picture,
                axes: SIDE * SIDE,
                sums: std::mem::take(&mut all[l.size as usize]),
            };
            let mut w = Some(w);
            // The walk takes the source, so it is lent.
            let mut lent = Lent(w.as_mut().expect("here"));
            picture(&mut format::coder::Echo::default(), &mut lent, learnt).expect("a tile");
            all[l.size as usize] = w.expect("here").sums;
            all
        })
        .reduce(none, |mut a, b| {
            add(&mut a, &b);
            a
        });
    std::array::from_fn(|s| {
        std::array::from_fn(|c| {
            std::array::from_fn(|r| {
                let m = &sums[s][c][r];
                let mut w = [0f64; AROUND];
                for _ in 0..300 {
                    for i in 0..AROUND {
                        let off: f64 = (0..AROUND)
                            .filter(|j| *j != i)
                            .map(|j| m[i][j] * w[j])
                            .sum();
                        w[i] = ((m[i][AROUND] - off) / (m[i][i] + 1e-3)).max(0.0);
                    }
                }
                w.map(|v| (v * 64.0).round().min(255.0) as u8)
            })
        })
    })
}
struct Lent<'a, 'b>(&'a mut Watch<'b>);
impl Source for &mut Lent<'_, '_> {
    fn head(&self) -> u32 {
        self.0.head()
    }
    fn mean(&mut self, at: usize, guess: i32) -> i32 {
        self.0.mean(at, guess)
    }
    fn square(&mut self, at: usize, near: &Near, large: &mut [u8]) -> (&[i16], usize) {
        self.0.square(at, near, large)
    }
}

fn nearer(lessons: &[Lesson]) -> [[u8; LEVELS]; 2] {
    let mut sums = [[(0f64, 0f64); LEVELS]; 2];
    for l in lessons {
        let n = SIZES[l.size as usize].pow(2);
        for (i, ((v, c), level)) in l
            .picture
            .numbers
            .iter()
            .zip(&l.cosines)
            .zip(&l.levels)
            .enumerate()
        {
            if *v != 0 && i % n > 0 {
                let s = &mut sums[(v.unsigned_abs() > 1) as usize][*level as usize];
                s.0 += v.unsigned_abs() as f64 - (*c / step(l.step)).abs() as f64;
                s.1 += 1.0;
            }
        }
    }
    sums.map(|s| s.map(|s| (s.0 / (s.1 + 50.0) * 256.0).round().clamp(0.0, 255.0) as u8))
}

/// 16 sets of axes, each from the tiles that it suits best.
fn axes(all: &[Matrix]) -> Vec<Matrix> {
    let bits = |s: &Matrix, m: &Matrix| -> f64 {
        m.iter()
            .map(|r| {
                (0..4)
                    .map(|i| (0..4).map(|j| r[i] * s[i][j] * r[j]).sum::<f64>())
                    .sum::<f64>()
            })
            .map(|v| (v / 4.0).max(1.0).log2())
            .sum()
    };
    if all.is_empty() {
        return vec![std::array::from_fn(|i| std::array::from_fn(|k| (i == k) as u8 as f64)); 16];
    }
    let mut sets: Vec<Matrix> = (0..16)
        .map(|i| eigen(all[(i * 7919 + 13) % all.len()]))
        .collect();
    for _ in 0..25 {
        let mut sums = vec![[[0f64; 4]; 4]; 16];
        for s in all {
            let best = (0..16)
                .min_by(|a, b| bits(s, &sets[*a]).total_cmp(&bits(s, &sets[*b])))
                .expect("16");
            let size = (0..4).map(|k| s[k][k]).sum::<f64>() + 1.0;
            for a in 0..4 {
                for b in 0..4 {
                    sums[best][a][b] += s[a][b] / size;
                }
            }
        }
        for (s, set) in sums
            .iter()
            .zip(&mut sets)
            .filter(|s| s.0.iter().flatten().any(|v| *v != 0.0))
        {
            *set = eigen(*s);
        }
    }
    sets
}
/// The axes of a symmetric matrix as rows, the longest first.
fn eigen(mut a: Matrix) -> Matrix {
    let mut v: Matrix = std::array::from_fn(|i| std::array::from_fn(|j| (i == j) as u8 as f64));
    for _ in 0..60 {
        let pairs = (0..4).flat_map(|i| (i + 1..4).map(move |j| (i, j)));
        let (p, q) = pairs
            .max_by(|x, y| a[x.0][x.1].abs().total_cmp(&a[y.0][y.1].abs()))
            .expect("six");
        if a[p][q].abs() < 1e-12 {
            break;
        }
        let (s, c) = (0.5 * (2.0 * a[p][q]).atan2(a[q][q] - a[p][p])).sin_cos();
        for row in &mut a {
            (row[p], row[q]) = (c * row[p] - s * row[q], s * row[p] + c * row[q]);
        }
        for m in [&mut a, &mut v] {
            for k in 0..4 {
                (m[p][k], m[q][k]) = (c * m[p][k] - s * m[q][k], s * m[p][k] + c * m[q][k]);
            }
        }
    }
    let mut order = [0, 1, 2, 3];
    order.sort_by(|i, j| a[*j][*j].total_cmp(&a[*i][*i]));
    order.map(|i| v[i])
}

/// Tiles go to the set of tables that suits them, the sets are made anew from their tiles, and so on.
fn learn(from: &[Written]) -> Vec<Shares> {
    const HERE: usize = CONTEXTS - FROM;
    let families = OF_PICTURES.len();
    let mut family = [0; CONTEXTS];
    OF_PICTURES.for_each(|f| family[first(f)..][..FAMILIES[f]].fill(f - OF_PICTURES.start));
    let mut sets: Vec<Vec<u8>> = (0..from.len())
        .map(|i| {
            (0..families)
                .map(|f| ((i * 31 + f * 7) % 97 % SETS) as u8)
                .collect()
        })
        .collect();
    let mut shares = vec![];
    for _ in 0..12 {
        let none = || vec![[0f32; TOKENS]; SETS * HERE];
        let count = from.par_iter().zip(&sets).fold(none, |mut n, (w, sets)| {
            for &(c, v) in &w.tokens {
                n[sets[family[c as usize]] as usize * HERE + c as usize - FROM][v as usize] += 1.0;
            }
            n
        });
        let count = count.reduce(none, |mut a, b| {
            a.as_flattened_mut()
                .iter_mut()
                .zip(b.as_flattened())
                .for_each(|(a, b)| *a += b);
            a
        });
        shares = count.iter().map(share).collect();
        let t = Tables::parse(TABLES_FILE, &shares).expect("shares add up");
        sets = from
            .par_iter()
            .map(|w| {
                w.choose(&t, OF_PICTURES)
                    .into_iter()
                    .map(|s| s % SETS as u8)
                    .collect()
            })
            .collect();
    }
    shares
}
/// Shares of `SCALE`, none of them 0: a token that never came may come in another zone.
fn share(count: &[f32; TOKENS]) -> Shares {
    let sum: f32 = count.iter().sum::<f32>().max(1.0);
    let mut s = count.map(|n| ((n / sum * (SCALE - TOKENS as u32) as f32).round() as i32).max(1));
    loop {
        let off = SCALE as i32 - s.iter().sum::<i32>();
        if off == 0 {
            return s.map(|v| v as u16);
        }
        let largest = (0..TOKENS).max_by_key(|i| s[*i]).expect("tokens");
        s[largest] += off.max(-s[largest] / 2);
    }
}
