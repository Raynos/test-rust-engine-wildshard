//! What a visit has to know of a kind of zone: its pieces, as the page's own code cuts them, and where the eye really
//! needs them. Many kinds are made from a few files: turned, and each piece longer or shorter.

use crate::front::{Start, front_len};
use crate::order::Piece;
use crate::pieces::Pieces;
use format::zone::ZoneFile;
use format::zone::today::Of;

/// Metres within which near parts show.
const NEAR_METRES: f32 = 240.0;

#[derive(Clone)]
pub struct Kind {
    pub pieces: Vec<Piece>,
    /// By piece: the ball in which it is needed, and the metres by which the picture is wrong without it. 0: nobody
    /// can say (texture tiles and what is solid).
    pub truth: Vec<([f32; 4], f32)>,
    /// Bytes on the line: the front with its coarse look, and the tables as the host packs them.
    pub front: u64,
    pub tables: u64,
    pub size: u64,
}

fn ball_of(low: [f32; 3], high: [f32; 3]) -> [f32; 4] {
    let m = [0, 1, 2].map(|k| (low[k] + high[k]) / 2.0);
    let r = (0..3).map(|k| (high[k] - m[k]).powi(2)).sum::<f32>().sqrt();
    [m[0], m[1], m[2], r]
}

fn round_both(a: [f32; 4], b: [f32; 4]) -> [f32; 4] {
    let d = (0..3).map(|k| (b[k] - a[k]).powi(2)).sum::<f32>().sqrt();
    if d + b[3] <= a[3] {
        return a;
    }
    if d + a[3] <= b[3] {
        return b;
    }
    let r = (d + a[3] + b[3]) / 2.0;
    let t = (r - a[3]) / d;
    [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
        r,
    ]
}

/// Smaller pieces: neighbours of one step and one sort up to so many bytes, each inside one of the page's own pieces.
fn cut(
    list: &[Piece],
    packs: &[format::zone::today::Piece],
    shard: &format::Shard,
    most: u32,
) -> Vec<Piece> {
    let mut out: Vec<Piece> = Vec::new();
    let mut last = usize::MAX;
    for p in packs {
        let (at, len) = (p.entry.offset, p.entry.len);
        let i = list.partition_point(|l| l.at <= at) - 1;
        let group = match p.of {
            Of::Group(g) | Of::Near(g) => shard.tables.groups.get(g).filter(|g| g.model == 0),
            _ => None,
        };
        let (ball, error) = group.map_or((list[i].ball, list[i].error), |g| (g.sphere, g.error));
        match out.last_mut() {
            Some(o) if last == i && o.len + len <= most => {
                o.len += len;
                (o.ball, o.error) = (round_both(o.ball, ball), o.error.max(error));
            }
            _ => out.push(Piece {
                at,
                len,
                ball,
                error,
                first: list[i].first,
            }),
        }
        last = i;
    }
    out
}

struct Whole(Vec<u8>);
impl crate::zone::Body for Whole {
    fn size(&self) -> u64 {
        self.0.len() as u64
    }
    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
        let from = self.0.get(at as usize..).and_then(|b| b.get(..out.len()));
        out.copy_from_slice(from.ok_or("the file ends too early")?);
        Ok(())
    }
}

impl Kind {
    /// `tables`: bytes of its tables, packed. `most`: bytes of packs that become one piece; with 64 KB the page's own
    /// code cuts them.
    pub fn read(path: &str, tables: u64, most: u32) -> Result<Kind, String> {
        let bytes = std::fs::read(path).map_err(|e| format!("{path}: {e}"))?;
        let bad = |e: format::Error| format!("{path}: {e}");
        let front = front_len(&bytes).map_err(bad)?.ok_or("too short")? as u64;
        let mut words = vec![0u32; bytes.len().div_ceil(4)];
        bytemuck::cast_slice_mut(&mut words)[..bytes.len()].copy_from_slice(&bytes);
        let zone = ZoneFile::read(&bytemuck::cast_slice(&words)[..bytes.len()]).map_err(bad)?;
        let reaches = zone.reaches().map_err(bad)?.to_vec();
        let body = Whole(bytes.clone());
        let start = Start::read(&body)?;
        let mut list = Pieces::of(&start)?.list;
        let shard = start.shard()?;
        let today = start
            .today
            .as_ref()
            .ok_or("this tool reads zone files only")?;
        if most != 64 << 10 {
            list = cut(&list, today.pieces(), &shard, most);
        }
        let mut truth: Vec<Option<([f32; 4], f32)>> = vec![None; list.len()];
        for p in today.pieces() {
            let (group, near) = match p.of {
                Of::Group(g) => (g, false),
                Of::Near(g) => (g, true),
                _ => continue,
            };
            let g = shard.tables.groups.get(group).ok_or("no such group")?;
            let (ball, mut error) = match g.model {
                0 => (g.sphere, g.error),
                m => {
                    let r = &reaches[m as usize];
                    (ball_of(r.low, r.high), (g.error * r.big).min(r.error))
                }
            };
            if near {
                error = error.min(NEAR_METRES / 1000.0);
            }
            let i = list.partition_point(|l| l.at <= p.entry.offset) - 1;
            truth[i] =
                Some(truth[i].map_or((ball, error), |t| (round_both(t.0, ball), t.1.max(error))));
        }
        Ok(Kind {
            truth: truth
                .into_iter()
                .map(|t| t.unwrap_or(([0.0, 0.0, 0.0, 400.0], 0.0)))
                .collect(),
            pieces: list,
            front,
            tables,
            size: bytes.len() as u64,
        })
    }

    /// As the design has it: an opening is a first part with the light, the looks and the coarsest shape (step 8 and
    /// up). All else that is in today's opening comes with the finer pieces, and each piece is known by where the eye
    /// really needs it.
    pub fn in_small_parts(&self, light: u64, coarse: f32) -> Kind {
        let mut k = self.clone();
        for (p, t) in k.pieces.iter_mut().zip(&k.truth) {
            if t.1 > 0.0 {
                (p.ball, p.error) = *t;
            }
            p.first = p.first && p.error >= coarse;
        }
        let first: u64 = k
            .pieces
            .iter()
            .filter(|p| p.first)
            .map(|p| p.len as u64)
            .sum();
        let was: u64 = self
            .pieces
            .iter()
            .filter(|p| p.first)
            .map(|p| p.len as u64)
            .sum();
        let rest = (self.front + self.tables).saturating_sub(was + light);
        (k.front, k.tables) = (first + light, 0);
        // What is left of the front and the tables lies with the pieces that it is about.
        let fine: u64 = k
            .pieces
            .iter()
            .filter(|p| !p.first)
            .map(|p| p.len as u64)
            .sum();
        let more = 1.0 + rest as f64 / fine.max(1) as f64;
        let mut at = k.front;
        for p in &mut k.pieces {
            p.len = if p.first {
                p.len
            } else {
                (p.len as f64 * more) as u32
            };
            p.at = at;
            at += p.len as u64;
        }
        k.size = at;
        k
    }

    /// Another kind made of this one.
    pub fn varied(&self, seed: u64) -> Kind {
        let mut state = seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1;
        let mut draw = move || {
            state ^= state << 13;
            state ^= state >> 7;
            state ^= state << 17;
            (state >> 11) as f32 / (1u64 << 53) as f32
        };
        let (turns, flip, whole) = ((draw() * 4.0) as u32, draw() < 0.5, 0.8 + 0.4 * draw());
        let turn = |b: [f32; 4]| {
            let (mut x, mut z) = (if flip { -b[0] } else { b[0] }, b[2]);
            (0..turns).for_each(|_| (x, z) = (-z, x));
            [x, b[1], z, b[3]]
        };
        let mut k = self.clone();
        k.front = (self.front as f32 * whole) as u64;
        k.tables = (self.tables as f32 * whole) as u64;
        let mut at = 0;
        for (p, t) in k.pieces.iter_mut().zip(&mut k.truth) {
            p.len = ((p.len as f32 * whole * (0.8 + 0.4 * draw())) as u32).max(1);
            if p.first {
                p.at = p.at.min(k.front);
            }
            p.at = p.at.max(at);
            at = p.at + p.len as u64;
            (p.ball, t.0) = (turn(p.ball), turn(t.0));
        }
        k.size = at;
        k
    }
}
