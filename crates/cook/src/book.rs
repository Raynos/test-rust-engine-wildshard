//! The book of light: what the last cook of a zone found out about sun and sky at each place it looked at, and what stood
//! in the zone then. A look into the light only depends on what is in its way. So where none of a place's looks goes
//! through the box of anything that has come, gone, moved or changed since, its light is what it was, to the bit; and only
//! the rest is looked at again. One changed mesh makes light anew for what stands in its shade, and for nothing else.

use crate::bvh::Bvh;
use crate::light::{Caster, Stand};
use crate::store::{Asks, Key, store};
use glam::{Affine3A, Vec3};
use rayon::prelude::*;
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

/// 96 bits that say what was asked, and the answer.
type Line = [u32; 5];
/// A thing that throws shade: its shape (4), where it stands (12), its box (6), its space and whether it stops the sun.
type Thing = [u32; 24];
const DRAWERS: usize = 256;
/// With less than one new line in so many the old book does for the next cook, too.
const WORTH: usize = 50;

pub struct Book {
    pub read_only: bool,
    name: Key,
    shapes: Vec<Key>,
    things: Vec<Thing>,
    /// The lines of the last cook, sorted, and where each beginning of 16 bits starts.
    lines: Vec<Line>,
    starts: Vec<u32>,
    /// By space, what isn't as it was then.
    news: Vec<Stand>,
    now: Vec<Mutex<Vec<Line>>>,
    fresh: AtomicUsize,
}

fn told(c: &Caster, space: usize, shapes: &[Key]) -> Thing {
    let mut t = [0; 24];
    t[..4].copy_from_slice(&std::array::from_fn::<u32, 4, _>(|i| u32::from_le_bytes(std::array::from_fn(|k| shapes[c.mesh][i * 4 + k]))));
    t[4..16].copy_from_slice(&c.to_zone.to_cols_array().map(f32::to_bits));
    t[16..19].copy_from_slice(&c.min.to_array().map(f32::to_bits));
    t[19..22].copy_from_slice(&c.max.to_array().map(f32::to_bits));
    (t[22], t[23]) = (space as u32, u32::from(c.casts));
    t
}

/// What only one of two sorted lists has.
fn differ(a: &[Thing], b: &[Thing]) -> Vec<Thing> {
    let (mut i, mut k, mut out) = (0, 0, vec![]);
    while i < a.len() || k < b.len() {
        match (a.get(i), b.get(k)) {
            (Some(x), Some(y)) if x == y => (i, k) = (i + 1, k + 1),
            (Some(x), y) if y.is_none_or(|y| x < y) => {
                out.push(*x);
                i += 1;
            }
            (_, y) => {
                out.extend(y);
                k += 1;
            }
        }
    }
    out
}

impl Book {
    /// None without a store.
    pub fn open(zone: &str, meshes: &[Bvh], casters: &[Vec<Caster>]) -> Option<Self> {
        let store = store().filter(|s| s.lasts())?;
        let shapes: Vec<Key> = meshes.par_iter().map(|m| Asks::new("shape", "1").list(bytemuck::cast_slice::<[Vec3; 3], [f32; 9]>(m.triangles())).key()).collect();
        let mut things: Vec<Thing> = casters.iter().enumerate().flat_map(|(s, l)| l.iter().map(move |c| (s, c))).map(|(s, c)| told(c, s, &shapes)).collect();
        things.par_sort_unstable();
        let name = Asks::new("light", env!("COOK_CODE_LIGHT")).text(zone).key();
        let (was, mut lines) = store.get(&name).and_then(|b| Self::read(&b)).unwrap_or_default();
        let other = differ(&was, &things);
        // Most things are others: that book is about another zone.
        if other.len() > (was.len() + things.len()) / 2 {
            lines.clear();
        }
        let f = f32::from_bits;
        let news = (0..casters.len())
            .map(|s| {
                let of = other.iter().filter(|t| t[22] == s as u32 && !lines.is_empty());
                let box_of = |t: &Thing| Caster {
                    mesh: 0,
                    to_zone: Affine3A::IDENTITY,
                    casts: t[23] != 0,
                    min: Vec3::new(f(t[16]), f(t[17]), f(t[18])),
                    max: Vec3::new(f(t[19]), f(t[20]), f(t[21])),
                };
                Stand::new(&of.map(box_of).collect::<Vec<_>>())
            })
            .collect();
        let starts = (0..=1u32 << 16).map(|b| lines.partition_point(|l| l[0] >> 16 < b) as u32).collect();
        let now = (0..DRAWERS).map(|_| Mutex::default()).collect();
        Some(Self { read_only: false, name, shapes, things, lines, starts, news, now, fresh: AtomicUsize::new(0) })
    }

    fn read(bytes: &[u8]) -> Option<(Vec<Thing>, Vec<Line>)> {
        let (n, rest) = bytes.split_first_chunk::<4>()?;
        let n = u32::from_le_bytes(*n) as usize * size_of::<Thing>();
        (n <= rest.len()).then(|| (bytemuck::pod_collect_to_vec(&rest[..n]), bytemuck::pod_collect_to_vec(&rest[n..])))
    }

    /// All that a look at the light depends on, but for what stands in the space.
    pub fn key(&self, space: usize, spots: &[Vec3], normal: Vec3, sun: Option<Vec3>, offset: [f32; 2], but: impl Iterator<Item = (usize, Affine3A, bool)>) -> [u32; 3] {
        let mut h = blake3::Hasher::new();
        let mut head = [0f32; 9];
        head[..3].copy_from_slice(&normal.to_array());
        head[3..6].copy_from_slice(&sun.unwrap_or(Vec3::ZERO).to_array());
        head[6..8].copy_from_slice(&offset);
        head[8] = f32::from_bits((space as u32) << 9 | (spots.len() as u32) << 1 | u32::from(sun.is_some()));
        h.update(bytemuck::cast_slice(&head));
        h.update(bytemuck::cast_slice(spots));
        for (mesh, to, casts) in but {
            h.update(&self.shapes[mesh]);
            h.update(bytemuck::cast_slice(&to.to_cols_array()));
            h.update(&[u8::from(casts)]);
        }
        let mut out = [0; 12];
        h.finalize_xof().fill(&mut out);
        bytemuck::cast(out)
    }

    pub fn had(&self, key: [u32; 3]) -> Option<[f32; 2]> {
        let at = (key[0] >> 16) as usize;
        let list = &self.lines[self.starts[at] as usize..self.starts[at + 1] as usize];
        let l = &list[list.binary_search_by(|l| l[..3].cmp(&key)).ok()?];
        Some([f32::from_bits(l[3]), f32::from_bits(l[4])])
    }

    pub fn news(&self, space: usize) -> Option<&Stand> {
        self.news.get(space)
    }

    pub fn note(&self, key: [u32; 3], light: [f32; 2], known: bool) {
        if !known {
            self.fresh.fetch_add(1, Ordering::Relaxed);
        }
        if let Ok(mut d) = self.now[key[0] as usize >> 24].lock() {
            d.push([key[0], key[1], key[2], light[0].to_bits(), light[1].to_bits()]);
        }
    }

    pub fn keep(&self) {
        let Some(store) = store() else { return };
        let mut lines: Vec<Vec<Line>> = self.now.par_iter().map(|d| d.lock().map(|mut d| std::mem::take(&mut *d)).unwrap_or_default()).collect();
        let asked: usize = lines.iter().map(Vec::len).sum();
        let fresh = self.fresh.load(Ordering::Relaxed);
        eprintln!("cook: light: {fresh} of {asked} looks were new");
        if self.read_only || fresh * WORTH <= asked {
            return;
        }
        lines.par_iter_mut().for_each(|l| {
            l.sort_unstable();
            l.dedup();
        });
        let mut out = (self.things.len() as u32).to_le_bytes().to_vec();
        out.extend_from_slice(bytemuck::cast_slice(&self.things));
        lines.iter().for_each(|l| out.extend_from_slice(bytemuck::cast_slice(l)));
        store.put(self.name, &out);
    }
}
