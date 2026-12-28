//! Pictures: mips for baking, and ASTC tiles for the file.

use crate::wspack::{Pack, Result, Wrap};
use glam::{Vec2, Vec4};
use format::types::{Placed, Texture, TextureMip, TileBox, codec_id};
use format::write::{PackedSegment, ShardParts};
use format::zone::texture_form;
use rayon::prelude::*;

pub struct Mip {
    pub w: usize,
    pub h: usize,
    /// Linear, layer after layer.
    pub texels: Vec<Vec4>,
}

pub struct Picture {
    pub mips: Vec<Mip>,
    pub repeat: bool,
    pub srgb: bool,
    pub layers: usize,
    /// Numbers in one channel, stored without loss: `texture_form::EXACT8`.
    pub exact: bool,
    /// Exact, and always whole on the card: `texture_form::WHOLE8`. It has no smaller sizes.
    pub whole: bool,
    /// Read by place, if it is. Then it has its full size alone: a smaller one would mix what belongs to places far apart.
    pub placed: Option<ByPlace>,
}

/// See `wspack::PlacedBy`.
pub struct ByPlace {
    pub reach: f32,
    pub missing: [u8; 4],
    pub squares: Vec<[f32; 10]>,
}

pub struct Pictures(pub Vec<Picture>);

pub fn from_srgb(v: f32) -> f32 {
    if v <= 0.04045 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) }
}
pub fn to_srgb(v: f32) -> f32 {
    if v <= 0.003_130_8 { v * 12.92 } else { 1.055 * v.powf(1.0 / 2.4) - 0.055 }
}

impl Pictures {
    pub fn new(pack: &Pack) -> Result<Self> {
        let table: Vec<f32> = (0..256).map(|i| from_srgb(i as f32 / 255.0)).collect();
        pack.json
            .textures
            .par_iter()
            .map(|t| {
                let raw = pack.texels(t.rgba, &t.name)?;
                let one = |b: u8| if t.srgb { table[b as usize] } else { b as f32 / 255.0 };
                let texels = raw
                    .iter()
                    .map(|p| Vec4::new(one(p[0]), one(p[1]), one(p[2]), p[3] as f32 / 255.0))
                    .collect();
                let mut mips = vec![Mip { w: t.w as usize, h: t.h as usize, texels }];
                while !t.whole
                    && let Some(m) = mips.last()
                    && (m.w > 1 || m.h > 1)
                    && t.placed.is_none()
                {
                    mips.push(halve(m, t.layers as usize));
                }
                let placed = match &t.placed {
                    None => None,
                    Some(p) => {
                        let mut sums = [0u64; 4];
                        raw.iter().for_each(|t| (0..4).for_each(|k| sums[k] += u64::from(t[k])));
                        let average = sums.map(|s| (s / raw.len() as u64) as u8);
                        Some(ByPlace { reach: p.reach, missing: p.missing.unwrap_or(average), squares: pack.squares(p, &t.name)? })
                    }
                };
                Ok(Picture {
                    placed,
                    mips,
                    repeat: t.wrap == Wrap::Repeat,
                    srgb: t.srgb,
                    layers: t.layers as usize,
                    exact: t.exact,
                    whole: t.whole,
                })
            })
            .collect::<Result<Vec<_>>>()
            .map(Self)
    }

    /// Colour at `uv`, averaged over about `uv_size`.
    pub fn sample(&self, texture: usize, layer: usize, uv: Vec2, uv_size: f32) -> Vec4 {
        let p = &self.0[texture];
        let texels = uv_size * p.mips[0].w.max(p.mips[0].h) as f32;
        let mip = texels.max(1.0).log2().round() as usize;
        p.bilinear(mip.min(p.mips.len() - 1), layer.min(p.layers - 1), uv)
    }
}

impl Picture {
    pub fn texel(&self, mip: usize, layer: usize, x: i64, y: i64) -> Vec4 {
        let m = &self.mips[mip];
        let wrap = |v: i64, n: usize| {
            if self.repeat {
                v.rem_euclid(n as i64) as usize
            } else {
                v.clamp(0, n as i64 - 1) as usize
            }
        };
        m.texels[(layer * m.h + wrap(y, m.h)) * m.w + wrap(x, m.w)]
    }
    pub fn bilinear(&self, mip: usize, layer: usize, uv: Vec2) -> Vec4 {
        let m = &self.mips[mip];
        let p = uv * Vec2::new(m.w as f32, m.h as f32) - 0.5;
        let (f, i) = (p - p.floor(), p.floor().as_i64vec2());
        let t = |dx, dy| self.texel(mip, layer, i.x + dx, i.y + dy);
        t(0, 0).lerp(t(1, 0), f.x).lerp(t(0, 1).lerp(t(1, 1), f.x), f.y)
    }
    pub fn average(&self) -> Vec4 {
        let last = &self.mips[self.mips.len() - 1].texels;
        last.iter().sum::<Vec4>() / last.len() as f32
    }
}

/// Half the size, colour weighted by opacity so that cut-out edges don't go dark.
fn halve(m: &Mip, layers: usize) -> Mip {
    let (w, h) = ((m.w / 2).max(1), (m.h / 2).max(1));
    let mut texels = Vec::with_capacity(w * h * layers);
    for l in 0..layers {
        for y in 0..h {
            for x in 0..w {
                let (mut c, mut a, mut n) = (Vec4::ZERO, 0.0, 0.0);
                let mut plain = Vec4::ZERO;
                // For odd sizes the last texel takes three instead of two.
                let x1 = if x + 1 == w { m.w } else { x * 2 + 2 };
                let y1 = if y + 1 == h { m.h } else { y * 2 + 2 };
                for yy in y * 2..y1 {
                    for xx in x * 2..x1 {
                        let t = m.texels[(l * m.h + yy) * m.w + xx];
                        c += t * t.w;
                        plain += t;
                        a += t.w;
                        n += 1.0;
                    }
                }
                let color = if a > 0.0 { c / a } else { plain / n };
                texels.push(color.truncate().extend(a / n));
            }
        }
    }
    Mip { w, h, texels }
}

pub const TILE: usize = 128;
/// Texels around the useful part of a tile, so that filtering never needs a neighbour.
pub const GUTTER: usize = 4;
pub const USEFUL: usize = TILE - 2 * GUTTER;

/// One tile: which mips it shows, and where.
#[derive(Clone, Debug)]
struct Sheet {
    texture: usize,
    /// Mip, layer, where its first texel goes, and which texel that is.
    parts: Vec<(usize, usize, [usize; 2], [usize; 2])>,
    /// Tails first, then the size of the mip, small to large.
    order: (bool, usize),
}

impl Picture {
    /// A tile's texels, and which of them belong to a picture. The others are zeros and never show.
    fn texels(&self, sheet: &Sheet) -> (Vec<[u8; 4]>, Vec<bool>) {
        let mut rgba = vec![[0u8; 4]; TILE * TILE];
        let mut used = vec![false; TILE * TILE];
        for &(mip, layer, at, first) in &sheet.parts {
            let m = &self.mips[mip];
            let size = [(m.w - first[0]).min(USEFUL), (m.h - first[1]).min(USEFUL)];
            for y in 0..size[1] + 2 * GUTTER {
                for x in 0..size[0] + 2 * GUTTER {
                    let from = |k: usize, v: usize| (first[k] + v) as i64 - GUTTER as i64;
                    let t = self.texel(mip, layer, from(0, x), from(1, y));
                    let c = |v: f32| if self.srgb { to_srgb(v) } else { v };
                    let to = (at[1] - GUTTER + y) * TILE + at[0] - GUTTER + x;
                    used[to] = true;
                    rgba[to] = [c(t.x), c(t.y), c(t.z), t.w]
                        .map(|v| (v.clamp(0.0, 1.0) * 255.0).round() as u8);
                }
            }
        }
        (rgba, used)
    }
    fn tile(&self, sheet: &Sheet) -> Vec<u8> {
        let texels = self.texels(sheet).0;
        if self.exact { numbers(&texels) } else { cooked(&texels) }
    }
}

impl ByPlace {
    /// For each tile of the full size, row after row, the part of the zone where it is read.
    fn boxes(&self, tiles: [usize; 2]) -> Vec<TileBox> {
        let mut boxes = vec![TileBox::NOWHERE; tiles[0] * tiles[1]];
        for s in &self.squares {
            // A lookup reads the tile that its place falls in, and the gutter gives it the neighbour's texels. So a square that
            // ends on the line between two tiles doesn't need the next one.
            let [across, down] = [0, 1].map(|k| {
                let last = tiles[k] - 1;
                let tile = |v: f32| ((v / USEFUL as f32).max(0.0) as usize).min(last);
                tile(s[k] + 0.01)..=tile(s[k] + s[k + 2] - 0.01)
            });
            for y in down {
                for b in &mut boxes[y * tiles[0]..][across.clone()] {
                    for k in 0..3 {
                        b.low[k] = b.low[k].min(s[k + 4].floor() as i16);
                        b.high[k] = b.high[k].max(s[k + 7].ceil() as i16);
                    }
                }
            }
        }
        boxes
    }
}

/// Cuts every texture into tiles, and says in `out` where they are. In the order of the file.
fn cut(pictures: &Pictures, pack: &Pack, out: &mut ShardParts) -> Vec<Sheet> {
    let mut sheets: Vec<Sheet> = Vec::new();
    // For each mip record, its first sheet and where it is on it.
    let mut places: Vec<(usize, [usize; 2])> = Vec::new();
    for (n, (p, t)) in pictures.0.iter().zip(&pack.json.textures).enumerate() {
        let first_mip = out.texture_mips.len() as u32;
        let mut first_tail = p.mips.len();
        for layer in 0..p.layers {
            // Small mips go side by side on one tile, in rows.
            let mut tail: Option<usize> = None;
            let (mut x, mut y, mut row) = (0, 0, 0);
            for (k, m) in p.mips.iter().enumerate() {
                let boxed = [m.w, m.h].map(|v| (v + 2 * GUTTER).next_multiple_of(4));
                let small = boxed.iter().all(|&v| v <= TILE / 2);
                let (first, at, tiles) = if small {
                    first_tail = first_tail.min(k);
                    if x + boxed[0] > TILE {
                        (x, y, row) = (0, y + row, 0);
                    }
                    if y + boxed[1] > TILE {
                        (x, y, row, tail) = (0, 0, 0, None);
                    }
                    let s = *tail.get_or_insert_with(|| {
                        sheets.push(Sheet { texture: n, parts: vec![], order: (false, 0) });
                        sheets.len() - 1
                    });
                    let at = [x + GUTTER, y + GUTTER];
                    sheets[s].parts.push((k, layer, at, [0; 2]));
                    (x, row) = (x + boxed[0], row.max(boxed[1]));
                    (s, at, [1, 1])
                } else {
                    let tiles = [m.w.div_ceil(USEFUL), m.h.div_ceil(USEFUL)];
                    let first = sheets.len();
                    for ty in 0..tiles[1] {
                        for tx in 0..tiles[0] {
                            sheets.push(Sheet {
                                texture: n,
                                parts: vec![(k, layer, [GUTTER; 2], [tx * USEFUL, ty * USEFUL])],
                                order: (true, m.w * m.h),
                            });
                        }
                    }
                    (first, [GUTTER; 2], tiles)
                };
                places.push((first, tiles));
                out.texture_mips.push(TextureMip {
                    first_tile: 0,
                    tiles_x: tiles[0] as u16,
                    tiles_y: tiles[1] as u16,
                    x: at[0] as u16,
                    y: at[1] as u16,
                    width: m.w as u16,
                    height: m.h as u16,
                });
            }
        }
        if let Some(by) = &p.placed {
            // A small picture has a tile to itself or shares one with none, since it has no other sizes.
            let tiles = [p.mips[0].w, p.mips[0].h].map(|v| v.div_ceil(USEFUL));
            out.placed.push(Placed {
                texture: n as u32,
                reach: by.reach,
                first_box: out.tile_boxes.len() as u32,
                missing: (0..4).map(|k| ((u32::from(by.missing[k]) * 127 + 127) / 255) << (7 * k)).sum(),
            });
            out.tile_boxes.extend(by.boxes(tiles));
        }
        out.textures.push(Texture {
            name: format::name_hash(&t.name),
            width: t.w as u16,
            height: t.h as u16,
            layers: t.layers as u16,
            mips: p.mips.len() as u16,
            flags: p.srgb as u32 | (p.repeat as u32) << 1,
            first_mip,
            average: p.average().to_array(),
            first_tail_mip: first_tail as u32,
            form: if p.whole { texture_form::WHOLE8 } else if p.exact { texture_form::EXACT8 } else { texture_form::ASTC4 },
            ..Default::default()
        });
    }
    let mut order: Vec<usize> = (0..sheets.len()).collect();
    order.sort_by_key(|&i| (sheets[i].order, i));
    let mut number = vec![0u32; sheets.len()];
    for (i, &s) in order.iter().enumerate() {
        number[s] = i as u32;
    }
    for (m, (first, _)) in out.texture_mips.iter_mut().zip(&places) {
        // A mip's tiles were made together, and stay together since they sort alike.
        m.first_tile = number[*first];
    }
    order.iter().map(|&i| sheets[i].clone()).collect()
}

/// The blocks that a tile gets here, row after row.
fn blocks(texels: &[[u8; 4]]) -> impl Iterator<Item = [u8; 16]> {
    let at = |b: usize, i: usize| (b / (TILE / 4) * 4 + i / 4) * TILE + b % (TILE / 4) * 4 + i % 4;
    (0..TILE * TILE / 16).map(move |b| crate::astc::encode(&std::array::from_fn(|i| texels[at(b, i)])))
}
/// A whole tile as the cook writes it.
pub fn cooked(texels: &[[u8; 4]]) -> Vec<u8> {
    blocks(texels).flatten().collect()
}
/// The same for a picture of numbers: its one channel.
pub fn numbers(texels: &[[u8; 4]]) -> Vec<u8> {
    texels.iter().map(|t| t[0]).collect()
}
/// Was this tile made from these texels?
pub fn is_tile(texels: &[[u8; 4]], tile: &[u8]) -> bool {
    blocks(texels).flatten().eq(tile.iter().copied())
}
/// [`sources`] of a pack's bytes.
pub fn sources_of(pack: &[u8]) -> Result<Vec<crate::picture::Texels>> {
    let pack = Pack::read(pack)?;
    Ok(sources(&Pictures::new(&pack)?, &pack))
}
/// The texels of every tile of a zone, in the order of its file.
pub fn sources(pictures: &Pictures, pack: &Pack) -> Vec<crate::picture::Texels> {
    let sheets = cut(pictures, pack, &mut ShardParts::default());
    let one = |s: &Sheet| {
        let p = &pictures.0[s.texture];
        let (source, used) = p.texels(s);
        crate::picture::Texels { source, used, opacity: p.srgb, exact: p.exact }
    };
    sheets.par_iter().map(one).collect()
}

/// Which texture each of those tiles is from.
pub fn textures_of(pictures: &Pictures, pack: &Pack) -> Vec<usize> {
    cut(pictures, pack, &mut ShardParts::default()).iter().map(|s| s.texture).collect()
}

/// Cuts every texture into tiles and packs them.
pub fn tiles(pictures: &Pictures, pack: &Pack, out: &mut ShardParts) {
    let sheets = cut(pictures, pack, out);
    if sheets.is_empty() {
        return;
    }
    out.tile_segments = sheets
        .par_chunks(format::SEGMENT_PAGES)
        .map(|run| {
            let raw: Vec<u8> = run
                .iter()
                .flat_map(|s| pictures.0[s.texture].tile(s))
                .collect();
            let packed = crate::store::packed(&raw, 17);
            let small = packed.len() < raw.len();
            PackedSegment {
                stored: if small { packed } else { raw },
                codec: if small { codec_id::ZSTD } else { codec_id::RAW },
                page_count: run.len() as u16,
                tier: 0,
            }
        })
        .collect();
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Looks every texel of every mip up the way a shader does, in the finished tiles.
    #[test]
    fn tiles_hold_every_texel() {
        let mut b = crate::wspack::PackBuilder::new("tiles", [0.0; 6]);
        let (w, h) = (300usize, 130usize);
        let rgba: Vec<[u8; 4]> = (0..w * h)
            .map(|i| {
                let (x, y) = (i % w, i / w);
                // Up and down again, so that it doesn't jump where it wraps.
                let wave = |v: usize, n: usize| 255 - (2 * v + 1).abs_diff(n) * 255 / n;
                // One mix of two colours, since a block can only hold colours on one line.
                let v = ((wave(x, w) + wave(y, h)) / 2) as u8;
                [v, 60 + v / 2, 255 - v, 255]
            })
            .collect();
        b.texture("ramp", w as u32, h as u32, &rgba);
        let bytes = b.finish();
        let pack = Pack::read(&bytes).expect("pack");
        let pictures = Pictures::new(&pack).expect("pictures");
        let mut out = ShardParts::default();
        tiles(&pictures, &pack, &mut out);
        let mut raw = Vec::new();
        for s in &out.tile_segments {
            let size = s.page_count as usize * format::PAGE_SIZE;
            raw.extend(match s.codec {
                codec_id::RAW => s.stored.clone(),
                _ => zstd::bulk::decompress(&s.stored, size).expect("tiles"),
            });
        }
        let t = &out.textures[0];
        assert_eq!(t.mips, 9);
        for k in 0..t.mips as usize {
            let m = out.texture_mips[t.first_mip as usize + k];
            let mip = &pictures.0[0].mips[k];
            let (mut blocks, mut worst) = (0, 0f32);
            for tile in 0..m.tiles_x as usize * m.tiles_y as usize {
                let first = [tile % m.tiles_x as usize, tile / m.tiles_x as usize];
                let first = first.map(|v| v * USEFUL);
                let size = [(mip.w - first[0]).min(USEFUL), (mip.h - first[1]).min(USEFUL)];
                let size = size.map(|v| v + 2 * GUTTER);
                // Whole blocks, gutter included: it must continue the picture.
                for (by, bx) in (0..size[1] / 4).flat_map(|y| (0..size[0] / 4).map(move |x| (y, x))) {
                    let want: [[u8; 4]; 16] = std::array::from_fn(|i| {
                        let x = (first[0] + bx * 4 + i % 4) as i64 - GUTTER as i64;
                        let y = (first[1] + by * 4 + i / 4) as i64 - GUTTER as i64;
                        let t = pictures.0[0].texel(k, 0, x, y);
                        let c = [to_srgb(t.x), to_srgb(t.y), to_srgb(t.z), t.w];
                        c.map(|v| (v.clamp(0.0, 1.0) * 255.0).round() as u8)
                    });
                    let (px, py) = (m.x as usize - GUTTER + bx * 4, m.y as usize - GUTTER + by * 4);
                    let at = (m.first_tile as usize + tile) * format::PAGE_SIZE
                        + (py / 4 * 32 + px / 4) * 16;
                    let block: [u8; 16] = raw[at..at + 16].try_into().expect("16 bytes");
                    assert!(block == crate::astc::encode(&want), "mip {k}: block {bx}, {by} is another's");
                    blocks += 1;
                    // Smaller mips change too fast from texel to texel.
                    if k < 3 {
                        let four = astc_decode::Footprint::new(4, 4);
                        astc_decode::astc_decode_block(&block, four, |x, y, c| {
                            let want = want[(y * 4 + x) as usize];
                            for (a, b) in c.iter().zip(want) {
                                worst = worst.max(a.abs_diff(b) as f32);
                            }
                        });
                    }
                }
            }
            println!("mip {k}: {blocks} blocks where they belong, off by at most {worst}");
            assert!(worst <= 8.0, "mip {k}: off by {worst}");
        }
    }
}
