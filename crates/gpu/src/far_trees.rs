//! Trees far away as pictures: `cook::fars` takes them, `place` in `cut_copies.wgsl` says which copies wear one, and all
//! are one draw. Their number and size are fixed, whatever stands in the zone.

use crate::rows::{ModelRow, PartShape};
use crate::wgsl::{Alpha, group};

/// Copies that may wear a picture at once.
pub const ROOM: u32 = 8192;
/// Bytes before the rows: `FarTrees` in far_trees.wgsl.
pub const HEAD: u32 = 32 + KINDS as u32 * 16;
/// In `ModelRow::tree`, from bit 8 on: 1 + the kind whose picture a model carries, or this for a model that stays away
/// while its tree wears one.
pub const AWAY: u32 = 255;

pub fn code() -> String {
    format!("const FAR_SIDES = 8.0;\n{}{}", group(&[], Alpha::Solid), include_str!("wgsl/far_trees.wgsl"))
}

/// What a model is known by: its own ball, and the ball and error of each of its groups, the coarsest first. Another cook of
/// the zone gives a model another number, but the same key only if it is the same model.
pub fn key(ball: [f32; 4], groups: impl Iterator<Item = ([f32; 4], f32)>) -> u64 {
    let mut last = None;
    let own = groups.filter(|g| last.replace(*g) != Some(*g)).flat_map(|(b, e)| [b[0], b[1], b[2], b[3], e]);
    ball.into_iter().chain(own).flat_map(|v| v.to_bits().to_le_bytes()).fold(0xcbf2_9ce4_8422_2325, |h, b| (h ^ b as u64).wrapping_mul(0x0000_0100_0000_01b3))
}

/// Words of a zone's part before its kinds, and of each kind: three sizes, how many models, the colour of its wood, a
/// spare one, and the keys.
pub const FIRST: usize = 14;
pub const EACH: usize = 32;
pub const MODELS: usize = 13;
/// Kinds of tree in a whole world, as far_trees.wgsl has room for.
pub const KINDS: usize = 32;
/// The three pictures of a kind, colours, shapes and glow, and which level is the finest one that each has.
pub const MAPS: [u32; 3] = [0, 0, 1];

/// The trees of one kind of zone.
pub struct Zone {
    pub name: String,
    /// The number of its first kind among all.
    pub first: usize,
    /// The keys of each kind's models. The first carries the picture, and the others stay away while the tree wears it.
    pub models: Vec<Vec<u64>>,
}

/// `name.trees`: pictures of far trees, as `cook trees` writes them. A world's file is its zones' files one after the other.
/// Its layout stands in docs/format.md.
pub struct File {
    pub tile: [u32; 2],
    pub sides: u32,
    pub levels: u32,
    pub above: f32,
    pub zones: Vec<Zone>,
    /// Of each kind the middle's height, half the width, half the height.
    pub sizes: Vec<[f32; 3]>,
    /// The colour of its wood: roots, a byte each.
    pub wood: Vec<u32>,
    /// For each of the three pictures and each of its levels, where in `bytes` each kind's blocks begin.
    at: [Vec<Vec<usize>>; 3],
    pub bytes: Vec<u8>,
}

impl File {
    pub fn read(bytes: Vec<u8>) -> Result<Self, String> {
        let mut out = Self { tile: [0; 2], sides: 0, levels: 0, above: 0.0, zones: vec![], sizes: vec![], wood: vec![], at: Default::default(), bytes: vec![] };
        let mut from = 0;
        while from < bytes.len() || out.zones.is_empty() {
            from += out.zone(&bytes[from..], from)?;
        }
        out.bytes = bytes;
        Ok(out)
    }

    /// Reads one zone's part, which begins at `from` in the file. Gives how long it is.
    fn zone(&mut self, bytes: &[u8], from: usize) -> Result<usize, String> {
        if bytes.len() < 4 + FIRST * 4 || &bytes[..4] != b"PIC3" {
            return Err("no file of pictures".into());
        }
        let word = |i: usize| u32::from_le_bytes(std::array::from_fn(|k| bytes[4 + i * 4 + k]));
        let number = |i: usize| f32::from_bits(word(i));
        let many = word(0) as usize;
        let first = self.sizes.len();
        let kind = |k: usize| FIRST + k * EACH;
        if many == 0 || many + first > KINDS || bytes.len() < 4 + kind(many) * 4 {
            return Err("a file of pictures with too many kinds, or one that ends too soon".into());
        }
        let own = ([word(1), word(2)], word(3), word(4), number(5));
        if first == 0 {
            (self.tile, self.sides, self.levels, self.above) = own;
            let whole = |v: u32| v.is_power_of_two() && v <= 1024;
            let least = 4 << (self.levels.clamp(1, 9) - 1);
            if !whole(self.tile[0]) || !whole(self.tile[1]) || self.sides != 8 || self.levels < 2 || self.tile[0] * self.sides < least || self.tile[1] < least {
                return Err("pictures of a size that the card can't have".into());
            }
            self.at = MAPS.map(|top| vec![vec![]; (self.levels - top) as usize]);
        } else if own != (self.tile, self.sides, self.levels, self.above) {
            return Err("the pictures of two zones have different sizes".into());
        }
        let long = |i: usize| word(i) as u64 | (word(i + 1) as u64) << 32;
        self.sizes.extend((0..many).map(|k| -> [f32; 3] { std::array::from_fn(|i| number(kind(k) + i)) }));
        self.wood.extend((0..many).map(|k| word(kind(k) + 4)));
        self.zones.push(Zone {
            name: String::from_utf8_lossy(&bytes[28..60]).trim_end_matches('\0').to_string(),
            first,
            models: (0..many).map(|k| (0..(word(kind(k) + 3) as usize).min(MODELS)).map(|i| long(kind(k) + 6 + i * 2)).collect()).collect(),
        });
        let mut at = 4 + kind(many) * 4;
        for (map, top) in MAPS.into_iter().enumerate() {
            for level in top..self.levels {
                let [w, h] = self.blocks(level);
                let each = (w * h * 16) as usize;
                self.at[map][(level - top) as usize].extend((0..many).map(|k| from + at + k * each));
                at += each * many;
            }
        }
        if bytes.len() < at {
            return Err("a file of pictures that ends too soon".into());
        }
        Ok(at)
    }

    /// How many blocks of 4 x 4 pixels a kind's row of sides has at a level.
    pub fn blocks(&self, level: u32) -> [u32; 2] {
        [((self.tile[0] * self.sides) >> level) / 4, (self.tile[1] >> level) / 4]
    }

    /// The blocks of one kind in one of its three pictures, at a level of all that a tree has.
    pub fn of(&self, map: usize, level: u32, kind: usize) -> &[u8] {
        let [w, h] = self.blocks(level);
        &self.bytes[self.at[map][(level - MAPS[map]) as usize][kind]..][..(w * h * 16) as usize]
    }

    /// What `ModelRow::tree` gets on top for each model of a zone. An error if a single one that its pictures were taken of
    /// isn't there, or is there twice: then they are of another cook, and a tree would wear the picture of another.
    pub fn marks(&self, zone: &Zone, models: &[ModelRow], parts: &[PartShape]) -> Result<Vec<u32>, String> {
        let groups = |m: &ModelRow| parts.iter().skip(m.first_part as usize).take(m.parts as usize).map(|p| (p.sphere, p.error));
        zone.marks_of(&models.iter().map(|m| key(m.sphere, groups(m))).collect::<Vec<_>>())
    }
}

impl Zone {
    pub fn marks_of(&self, keys: &[u64]) -> Result<Vec<u32>, String> {
        let mut out = vec![0; keys.len()];
        for (k, list) in self.models.iter().enumerate() {
            for (i, own) in list.iter().enumerate() {
                let mut found = (0..keys.len()).filter(|&m| keys[m] == *own);
                let (Some(m), None) = (found.next(), found.next()) else {
                    return Err(format!("the pictures of {}'s trees are of another file: model {i} of kind {k} isn't there just once", self.name));
                };
                if out[m] != 0 {
                    return Err(format!("the pictures of {}'s trees have a model in two kinds", self.name));
                }
                out[m] = if i == 0 { (self.first + k) as u32 + 1 } else { AWAY } << 8;
            }
        }
        Ok(out)
    }
}

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub use card::FarTrees;

#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod card {
    use super::*;
    use crate::device::Gpu;
    use crate::gently::Order;
    use crate::hero::{FRAGMENT, Maker, VERTEX, one_by_one, whole};
    use crate::js::{FrameQueue, list, message, obj};
    use crate::pipelines::depth_state;
    use crate::pools::Pools;
    use js_sys::{Array, Object, Uint8Array};
    use wasm_bindgen::prelude::*;
    use web_sys::{GpuBindGroup, GpuBuffer, GpuRenderPassEncoder, GpuRenderPipeline};

    pub struct Needs(Maker, web_sys::GpuQueue, GpuBuffer, web_sys::GpuBindGroupLayout);

    pub struct FarTrees {
        pipeline: GpuRenderPipeline,
        own: GpuBindGroup,
        list: GpuBuffer,
        pub file: File,
        /// Why the zone that is here doesn't wear them.
        pub refused: std::cell::Cell<Option<String>>,
        queue: web_sys::GpuQueue,
        shown: f32,
    }

    impl FarTrees {
        /// `whole_at`: from so many metres on a tree is nothing but its picture.
        pub async fn new(needs: Needs, file: File, whole_at: f32) -> Result<Self, String> {
            let Needs(make, queue, list_of, world) = needs;
            let t = &make;
            let many = file.sizes.len() as u32;
            let texture = |map: usize| -> Result<JsValue, String> {
                let top = MAPS[map];
                let [w, h] = file.blocks(top);
                let d = obj(&[
                    ("label", "far trees".into()),
                    ("size", Array::of3(&(w * 4).into(), &(h * 4).into(), &many.into()).into()),
                    ("format", "astc-4x4-unorm".into()),
                    ("mipLevelCount", (file.levels - top).into()),
                    ("usage", (0x2 | 0x4).into()), // COPY_DST | TEXTURE_BINDING
                ]);
                let made = t.device.create_texture(d.unchecked_ref()).map_err(|e| message(&e))?;
                for (level, kind) in (top..file.levels).flat_map(|l| (0..many).map(move |k| (l, k))) {
                    let [w, h] = file.blocks(level);
                    let to = obj(&[("texture", (&made).into()), ("mipLevel", (level - top).into()), ("origin", Array::of3(&0.into(), &0.into(), &kind.into()).into())]);
                    let lies = obj(&[("bytesPerRow", (w * 16).into()), ("rowsPerImage", h.into())]);
                    let size: Object = Array::of3(&(w * 4).into(), &(h * 4).into(), &1.into()).unchecked_into();
                    let blocks = Uint8Array::from(file.of(map, level, kind as usize));
                    queue.unchecked_ref::<FrameQueue>().write_texture(&to, &blocks, &lies, &size).map_err(|e| message(&e))?;
                }
                let d = obj(&[("dimension", "2d-array".into())]);
                Ok(made.create_view_with_descriptor(d.unchecked_ref()).map_err(|e| message(&e))?.into())
            };
            let views = [texture(0)?, texture(1)?, texture(2)?];
            // They begin with nothing of them there: `show`.
            let mut head = vec![4u32, 0, 0, 0, whole_at.to_bits(), ROOM, file.above.to_bits(), 0];
            for (s, wood) in file.sizes.iter().zip(&file.wood) {
                head.extend([s[0].to_bits(), s[1].to_bits(), s[2].to_bits(), *wood]);
            }
            queue.write_buffer_with_f64_and_u8_slice(&list_of, 0.0, bytemuck::cast_slice(&head)).map_err(|e| message(&e))?;
            let picture = || obj(&[("viewDimension", "2d-array".into())]);
            let own = t.layout(&[
                (VERTEX, "buffer", obj(&[("type", "read-only-storage".into())])),
                (FRAGMENT, "texture", picture()),
                (FRAGMENT, "texture", picture()),
                (FRAGMENT, "texture", picture()),
                (FRAGMENT, "sampler", Object::new()),
            ])?;
            let smooth = t.sampler(&[("mipmapFilter", "linear".into())]);
            let [a, b, c] = views;
            let bound = t.bind(&own, &[whole(&list_of), a, b, c, smooth]);
            let order = Order::new("far trees", || {
                let m = t.module(&code());
                let d = obj(&[
                    ("layout", t.layouts(&[&world, &own])),
                    ("vertex", obj(&[("module", (&m).into()), ("entryPoint", "vs_far_tree".into())]).into()),
                    ("fragment", obj(&[("module", (&m).into()), ("entryPoint", "fs_far_tree".into()), ("targets", list(&[&obj(&[("format", t.light.into())])]))]).into()),
                    ("primitive", obj(&[("topology", "triangle-strip".into())]).into()),
                    ("depthStencil", depth_state(true, "greater").into()),
                    ("multisample", obj(&[("count", t.samples.into())]).into()),
                ]);
                t.start(&d, m)
            });
            let mut done = one_by_one(vec![order]).await?;
            // On the card they are, so only what tells the trees apart is kept.
            let file = File { bytes: vec![], ..file };
            Ok(Self { pipeline: done.pop().expect_throw("a pipeline").unchecked_into(), own: bound, list: list_of, queue, shown: 0.0, file, refused: Default::default() })
        }

        /// What the file needs of the renderer, so that nothing of that is borrowed while it waits.
        pub fn needs(gpu: &Gpu, pools: &Pools) -> Needs {
            Needs(Maker::new(gpu), gpu.queue.clone(), pools.far_trees.clone(), pools.world_layout.clone())
        }

        /// When they arrive, trees stand there already. So the pictures come in within so many seconds, tuft by tuft like from afar.
        pub fn show(&mut self, dt: f32) {
            const COMES: f32 = 2.0;
            if self.shown < 1.0 {
                self.shown = (self.shown + dt / COMES).min(1.0);
                let _ = self.queue.write_buffer_with_f64_and_u8_slice(&self.list, 28.0, &self.shown.to_le_bytes());
            }
        }

        /// In the world's pass, with the world's own group in place.
        pub fn draw(&self, main: &GpuRenderPassEncoder) {
            main.set_pipeline(&self.pipeline);
            main.set_bind_group(1, Some(&self.own));
            main.draw_indirect_with_u32(&self.list, 0);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn a_zone(first: usize, models: Vec<Vec<u64>>) -> Zone {
        Zone { name: "a-wood".into(), first, models }
    }

    #[test]
    fn pictures_go_by_what_a_model_is_and_never_by_its_number() {
        let f = a_zone(0, vec![vec![11, 12], vec![21, 22, 23]]);
        let [away, first, second] = [AWAY << 8, 1 << 8, 2 << 8];
        assert_eq!(f.marks_of(&[0, 11, 12, 21, 22, 23]).unwrap(), [0, first, away, second, away, away]);
        assert_eq!(f.marks_of(&[23, 5, 22, 21, 6, 12, 11]).unwrap(), [away, 0, away, second, 0, away, first], "another order");
        assert!(f.marks_of(&[0, 11, 12, 21, 22]).is_err(), "one is missing");
        assert!(f.marks_of(&[0, 11, 12, 21, 22, 23, 11]).is_err(), "one is there twice");
        assert!(a_zone(0, vec![vec![11], vec![11]]).marks_of(&[11]).is_err(), "two kinds want one");
    }

    /// A zone's part whose every block holds its own number, counted from `n`.
    fn a_part(name: &str, kinds: u32, wide: u32, n: u8) -> Vec<u8> {
        let mut out = b"PIC3".to_vec();
        [kinds, wide, 32, 8, 3, 0.1f32.to_bits()].iter().for_each(|v| out.extend(v.to_le_bytes()));
        out.extend(name.bytes().chain(std::iter::repeat(0)).take(32));
        for k in 0..kinds {
            let mut words = vec![0u32; EACH];
            words[0] = (n as f32 + k as f32).to_bits();
            words[3] = 1;
            words[6] = n as u32 * 100 + k;
            words.iter().for_each(|v| out.extend(v.to_le_bytes()));
        }
        let mut next = n;
        for top in MAPS {
            for level in top..3 {
                for _ in 0..kinds {
                    out.extend(vec![next; ((wide * 8 >> level) / 4 * ((32 >> level) / 4) * 16) as usize]);
                    next += 1;
                }
            }
        }
        out
    }

    #[test]
    fn the_files_of_two_zones_are_one_file() {
        let both = [a_part("a-wood", 2, 16, 0), a_part("a-park", 1, 16, 100)].concat();
        let f = File::read(both.clone()).unwrap();
        assert_eq!(f.zones.iter().map(|z| (z.name.as_str(), z.first)).collect::<Vec<_>>(), [("a-wood", 0), ("a-park", 2)]);
        assert_eq!(f.sizes.iter().map(|s| s[0]).collect::<Vec<_>>(), [0.0, 1.0, 100.0]);
        assert_eq!(f.zones[1].marks_of(&[7, 10_000]).unwrap(), [0, 3 << 8], "the third kind of all");
        let of = |map, level, kind| {
            let b = f.of(map, level, kind);
            assert!(b.iter().all(|v| *v == b[0]));
            (b[0], b.len())
        };
        assert_eq!([of(0, 0, 0), of(0, 0, 1), of(0, 1, 0), of(1, 0, 1), of(2, 1, 0), of(2, 2, 1)], [(0, 4096), (1, 4096), (2, 1024), (7, 4096), (12, 1024), (15, 256)]);
        assert_eq!([of(0, 0, 2), of(0, 1, 2), of(2, 2, 2)], [(100, 4096), (101, 1024), (107, 256)]);
        assert!(File::read(both[..both.len() - 1].to_vec()).is_err(), "one that ends too soon");
        assert!(File::read(vec![]).is_err());
        assert!(File::read([a_part("a-wood", 2, 16, 0), a_part("a-park", 1, 32, 100)].concat()).is_err(), "two sizes");
    }

    #[test]
    fn a_key_sees_the_groups_but_not_their_pages() {
        let (ball, a, b) = ([0.0, 1.0, 0.0, 2.0], ([1.0; 4], 0.5), ([2.0; 4], 0.1));
        let of = |g: &[([f32; 4], f32)]| key(ball, g.iter().copied());
        assert_eq!(of(&[a, a, b]), of(&[a, b]), "a group of two pages is one group");
        assert_ne!(of(&[a, b]), of(&[a]));
        assert_ne!(of(&[a, b]), of(&[b, a]));
        assert_ne!(of(&[a]), key([0.0, 1.0, 0.0, 2.1], [a].into_iter()));
    }
}
