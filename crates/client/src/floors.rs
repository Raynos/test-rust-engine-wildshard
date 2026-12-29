//! The pictures of floors, `name.floor` beside the zones: [`format::coder::floor`]. Only the low graphics have them, where no
//! ground wears the zone's own shader. Those of the four zones nearest by are on the card: so many meet at a corner.

use std::cell::RefCell;
use std::io::Read;
use std::rc::Rc;

use format::coder::floor::{self, Row};
use format::coder::grain;
use gpu::rows::{FLOOR_LAYERS, MaterialRow};
use ruzstd::decoding::StreamingDecoder;

use crate::params::Params;
use crate::pieces::ZSTD;

/// Metres to a zone whose floor is fetched. The picture ends 220 m away: `FLOOR_ENDS` in floor.wgsl.
pub const NEAR: f32 = 300.0;
const LAYERS: usize = FLOOR_LAYERS as usize;
/// Bytes that are unpacked at once, and how many a file may have in all: a damaged one could go on for ever.
const PIECE: usize = 64 << 10;
const MOST: usize = 4 << 20;

/// What a kind of zone has of it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Worn {
    pub layer: u32,
    pub rows: Vec<Row>,
    /// Which materials have a tile for close by, and which.
    pub grain: Vec<(u32, u32)>,
}

impl Worn {
    /// `PlacedRow::bits` for a material: which layer its floor is in, or 0. A solid one has no use for its cutoff.
    pub fn bits(&self, material: usize) -> u32 {
        let has = self.rows.iter().any(|r| r.material as usize == material);
        if has { (self.layer + 1) << 16 } else { 0 }
    }

    /// Puts what floor.wgsl reads where the zone's own shader would find numbers. The first ones stay, for they are how
    /// rough a standard material is.
    pub fn wear(&self, materials: &mut [MaterialRow]) {
        for r in &self.rows {
            let Some(m) = materials.get_mut(r.material as usize) else { continue };
            let [[a, b], [c, d]] = [r.scale, r.from];
            m.params[5] = [a, b, c, d];
            let tile = self.grain.iter().find(|g| g.0 == r.material).map_or(0.0, |g| (g.1 + 1) as f32);
            m.params[6] = [r.low, r.glow, r.light, tile];
            m.params[7] = r.part;
        }
    }
}

/// A file that has come, and the kind that it takes the layer from.
pub struct Came {
    pub kind: u32,
    pub worn: Worn,
    pub file: Vec<u8>,
    pub left: Option<u32>,
}

/// A file of floors, or why it didn't come.
type Answer = Result<Vec<u8>, String>;

/// What the release has packed, `tools/pages/prepare.ts`, as it was before. Anything else stays as it is. Piece by piece with a `pause`
/// after each, because two megabytes at once would cost a phone a picture. None: it is damaged.
#[cfg_attr(not(any(test, target_arch = "wasm32")), allow(dead_code))]
async fn unpacked(file: Vec<u8>, pause: impl AsyncFn()) -> Option<Vec<u8>> {
    if !file.starts_with(&ZSTD) {
        return Some(file);
    }
    let mut from = StreamingDecoder::new(&file[..]).ok()?;
    let (mut all, mut piece) = (Vec::new(), vec![0; PIECE]);
    loop {
        match from.read(&mut piece).ok()? {
            0 => return Some(all),
            n => all.extend_from_slice(&piece[..n]),
        }
        if all.len() > MOST {
            return None;
        }
        pause().await;
    }
}

#[derive(Default)]
pub struct Floors {
    on: bool,
    /// For `Params::beside`.
    made: String,
    layers: [Option<u32>; LAYERS],
    /// The one that is on its way.
    asked: Option<u32>,
    got: Rc<RefCell<Option<Answer>>>,
    /// Those that have none.
    without: Vec<u32>,
    /// For the page's report.
    wrong: Option<String>,
    grain: Grain,
}

/// `world.grain`, one file for all zones.
#[derive(Default)]
enum Grain {
    /// Nobody wants it, or it isn't there.
    #[default]
    Without,
    Wanted,
    Asked,
    /// The file, and whether the card has it.
    Here(Vec<u8>, bool),
}

impl Floors {
    pub fn new(p: &Params) -> Floors {
        let grain = if p.floors && p.grain { Grain::Wanted } else { Grain::Without };
        Floors { on: p.floors, made: p.made.clone(), grain, ..Floors::default() }
    }

    pub fn is_on(&self) -> bool {
        self.on
    }

    /// Something has come that `step` will take.
    pub fn has_come(&self) -> bool {
        self.got.borrow().is_some()
    }

    /// Why the last one that came isn't shown, once.
    pub fn take_wrong(&mut self) -> Option<String> {
        self.wrong.take()
    }

    /// The card has lost them.
    pub fn forget(&mut self) {
        self.layers = Default::default();
        if let Grain::Here(_, is_on) = &mut self.grain {
            *is_on = false;
        }
    }

    /// `near`: the kinds of zone within `NEAR`, the nearest first. `about` gives the name of one and its file's `root_hash`.
    pub fn step(&mut self, near: &[u32], about: impl Fn(u32) -> (String, [u8; 32])) -> Option<Came> {
        let near = &near[..near.len().min(LAYERS)];
        // It is small, and a floor that is put on asks whether there is a tile for it: so it comes first.
        match self.grain {
            Grain::Wanted if !near.is_empty() => {
                self.grain = Grain::Asked;
                self.ask("world", "grain");
                return None;
            }
            Grain::Asked => {
                let got = self.got.borrow_mut().take()?;
                self.grain = got.ok().filter(|f| grain::read(f).is_some()).map_or(Grain::Without, |f| Grain::Here(f, false));
            }
            _ => {}
        }
        if let Some(kind) = self.asked {
            let got = self.got.borrow_mut().take()?;
            self.asked = None;
            return self.take(kind, got, near, about(kind));
        }
        let is_new = |k: &&u32| !self.layers.contains(&Some(**k)) && !self.without.contains(k);
        let &kind = near.iter().find(is_new)?;
        self.asked = Some(kind);
        self.ask(&about(kind).0, "floor");
        None
    }

    fn take(&mut self, kind: u32, got: Answer, near: &[u32], (name, zone): (String, [u8; 32])) -> Option<Came> {
        // A zone may do without.
        let Ok(file) = got else {
            self.without.push(kind);
            return None;
        };
        let rows = match floor::read(&file) {
            Some(f) if f.of == zone => Ok(f.rows),
            Some(_) => Err("was made for another file of this zone"),
            None => Err("can't be read"),
        };
        let rows = match rows {
            Ok(rows) => rows,
            Err(why) => {
                self.wrong = Some(format!("{name}.floor {why}, so its ground stays plain"));
                self.without.push(kind);
                return None;
            }
        };
        // Somebody has flown on meanwhile. The browser keeps the file.
        if !near.contains(&kind) {
            return None;
        }
        let is_free = |l: &Option<u32>| l.is_none_or(|k| !near.contains(&k));
        let layer = self.layers.iter().position(Option::is_none).or(self.layers.iter().position(is_free))?;
        let left = self.layers[layer].replace(kind);
        let grain = match &self.grain {
            Grain::Here(file, _) => grain::read(file).map_or(Vec::new(), |g| g.rows),
            _ => Vec::new(),
        };
        let grain = grain.iter().filter(|r| r.of == zone).map(|r| (r.material, r.tile)).collect();
        Some(Came { kind, worn: Worn { layer: layer as u32, rows, grain }, file, left })
    }

    /// The file with the tiles, if the card has yet to get them.
    pub fn take_grain(&mut self) -> Option<&[u8]> {
        let Grain::Here(file, is_on) = &mut self.grain else { return None };
        (!std::mem::replace(is_on, true)).then_some(file)
    }

    #[cfg(target_arch = "wasm32")]
    fn ask(&self, name: &str, ending: &str) {
        let p = Params { made: self.made.clone(), ..Params::default() };
        let (url, got) = (p.beside(name, ending), self.got.clone());
        wasm_bindgen_futures::spawn_local(async move {
            let mut file = crate::hero::fetch(&url, false).await;
            if let Ok(packed) = file {
                let pause = async || _ = wasm_bindgen_futures::JsFuture::from(crate::steps::sleep(0)).await;
                // An empty file can't be read, and that is what the report says then.
                file = Ok(unpacked(packed, pause).await.unwrap_or_default());
            }
            got.replace(Some(file));
        });
    }
    #[cfg(not(target_arch = "wasm32"))]
    fn ask(&self, _: &str, _: &str) {
        let _ = &self.made;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ZONE: [u8; 32] = [7; 32];

    fn about(kind: u32) -> (String, [u8; 32]) {
        (format!("zone{kind}"), ZONE)
    }
    fn file(material: u32) -> Vec<u8> {
        file_of(&ZONE, material)
    }
    fn file_of(zone: &[u8; 32], material: u32) -> Vec<u8> {
        let bytes = floor::mips().map(|m| m.1).sum();
        floor::write(zone, &[Row { material, ..Row::default() }], &vec![0; bytes])
    }

    /// Asks and gets an answer.
    fn bring(f: &mut Floors, near: &[u32], answer: Answer) -> Option<Came> {
        assert!(f.step(near, about).is_none());
        assert!(f.asked.is_some() && f.step(near, about).is_none(), "one at a time");
        f.got.replace(Some(answer));
        f.step(near, about)
    }

    #[test]
    fn the_nearest_four_have_a_layer() {
        let mut f = Floors { on: true, ..Floors::default() };
        for (n, kind) in [5, 6, 7, 8].into_iter().enumerate() {
            let came = bring(&mut f, &[5, 6, 7, 8], Ok(file(3))).unwrap();
            assert_eq!((came.kind, came.worn.layer, came.left), (kind, n as u32, None));
            assert_eq!([came.worn.bits(3), came.worn.bits(2)], [(n as u32 + 1) << 16, 0]);
        }
        assert!(f.step(&[5, 6, 7, 8, 9], about).is_none() && f.asked.is_none(), "no more than four");
        let came = bring(&mut f, &[9, 8, 6, 5], Ok(file(3))).unwrap();
        assert_eq!((came.kind, came.worn.layer, came.left), (9, 2, Some(7)));
        // One that is far away by now, one that isn't there, and one that is broken.
        f.asked = Some(4);
        f.got.replace(Some(Ok(file(0))));
        assert!(f.step(&[9, 8, 6, 5], about).is_none() && f.without.is_empty());
        assert!(bring(&mut f, &[1, 9], Err("404".into())).is_none() && f.take_wrong().is_none());
        assert!(bring(&mut f, &[2, 1, 9], Ok(vec![0; 99])).is_none());
        assert!(f.take_wrong().unwrap().starts_with("zone2.floor can't be read"));
        // The zone was cooked anew, and its floor wasn't.
        assert!(bring(&mut f, &[3, 2, 1, 9], Ok(file_of(&[8; 32], 3))).is_none());
        assert!(f.take_wrong().unwrap().starts_with("zone3.floor was made for another file") && f.take_wrong().is_none());
        assert_eq!(f.without, [1, 2, 3]);
        assert!(f.step(&[3, 2, 1, 9], about).is_none() && f.asked.is_none(), "nobody asks twice");
        f.forget();
        assert_eq!(bring(&mut f, &[9], Ok(file(3))).unwrap().left, None);
    }

    #[test]
    fn a_packed_floor_comes_out_as_it_went_in() {
        let plain: Vec<u8> = (0..300_000u32).map(|i| (i / 7 % 251) as u8).collect();
        let packed = ruzstd::encoding::compress_to_vec(&plain[..], ruzstd::encoding::CompressionLevel::Fastest);
        let pauses = std::cell::Cell::new(0);
        let out = |file: &[u8]| pollster::block_on(unpacked(file.to_vec(), async || pauses.set(pauses.get() + 1)));
        assert_eq!(out(&plain[1..]).as_deref(), Some(&plain[1..]), "as it is");
        assert_eq!(pauses.get(), 0);
        assert!(packed.len() < plain.len() && out(&packed) == Some(plain.clone()));
        assert!(pauses.get() >= plain.len() / PIECE, "never all at once");
        assert_ne!(out(&packed[..packed.len() / 2]), Some(plain));
        let long = ruzstd::encoding::compress_to_vec(&vec![0u8; MOST + PIECE][..], ruzstd::encoding::CompressionLevel::Fastest);
        assert_eq!(out(&long), None);
    }

    #[test]
    fn the_grain_comes_before_the_first_floor_and_once() {
        let mut f = Floors { on: true, grain: Grain::Wanted, ..Floors::default() };
        assert!(f.step(&[], about).is_none() && matches!(f.grain, Grain::Wanted), "nobody is near a zone");
        assert!(f.step(&[5], about).is_none() && f.asked.is_none(), "asks for the grain");
        assert!(f.step(&[5], about).is_none() && f.asked.is_none(), "waits for it");
        let rows = [grain::Row { of: ZONE, material: 3, tile: 0 }, grain::Row { of: [1; 32], material: 2, tile: 0 }];
        let tiles = grain::write(&rows, &[vec![9; grain::SIDE * grain::SIDE]]);
        f.got.replace(Some(Ok(tiles.clone())));
        assert!(f.step(&[5], about).is_none() && f.asked == Some(5), "then for the floor");
        assert_eq!(f.take_grain(), Some(&tiles[..]));
        assert_eq!(f.take_grain(), None);
        f.got.replace(Some(Ok(file(3))));
        assert_eq!(f.step(&[5], about).unwrap().worn.grain, [(3, 0)], "only what is this zone's");
        f.forget();
        assert!(f.take_grain().is_some(), "the card has lost it");
        // Without the file all goes on as before.
        let mut f = Floors { on: true, grain: Grain::Asked, ..Floors::default() };
        f.got.replace(Some(Err("404".into())));
        assert!(f.step(&[5], about).is_none() && f.asked == Some(5) && f.take_grain().is_none());
    }

    #[test]
    fn a_standard_material_stays_as_rough_as_it_was() {
        let row = MaterialRow { params: [[2.0; 4]; 8], textures: [0; 16] };
        let mut all = [row; 2];
        let r = Row { material: 1, low: 5.0, glow: 6.0, light: 7.0, scale: [1.0, 2.0], from: [3.0, 4.0], part: [8.0; 4] };
        Worn { layer: 0, rows: vec![r, Row { material: 9, ..r }], grain: vec![(1, 4), (0, 2)] }.wear(&mut all);
        assert_eq!((all[0], &all[1].params[..5]), (row, &row.params[..5]));
        assert_eq!(all[1].params[5..], [[1.0, 2.0, 3.0, 4.0], [5.0, 6.0, 7.0, 5.0], [8.0; 4]]);
    }
}
