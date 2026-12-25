//! The inhabitants of a page that has no server: `bots::life` for a worker of the page, in a small file of its own.
//! It comes after the player can fly, and without it the world is as empty as before.
//!
//! The worker brings all that this needs: the time, the zones, what is solid in them, and the player's messages.
#![cfg(target_arch = "wasm32")]

use bots::life::{Eyes, Life, Zone};
use bots::line::ROOM;
use client::camera::WorldPos;
use glam::Vec3;
use touch::Ask;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct Village {
    life: Life,
    names: Vec<String>,
    said: Vec<u8>,
}

/// A solid shape as two numbers: the zone, and 0 for its tables or the number of a page and 1.
fn ask(zone: u32, what: u32) -> Ask {
    match what.checked_sub(1) {
        None => Ask::Tables { zone },
        Some(page) => Ask::Page { zone, page },
    }
}

/// Records that may begin anywhere in memory.
fn records<T: bytemuck::AnyBitPattern>(bytes: &[u8]) -> Vec<T> {
    let all = bytes.chunks_exact(size_of::<T>());
    all.map(bytemuck::pod_read_unaligned).collect()
}

fn wrong(what: &str) -> JsError {
    JsError::new(what)
}

#[wasm_bindgen]
impl Village {
    /// `world`: the world file, plain or packed as it goes online. `began`: milliseconds since 1970 at the time 0 of all that follows. `seed`: any number.
    #[wasm_bindgen(constructor)]
    pub fn new(world: Vec<u8>, began: f64, seed: u32) -> Result<Village, JsError> {
        let (names, cells) = server::yards::plan(&world)
            .map_err(|e| wrong(&format!("the world file: {e}")))?;
        let names: Vec<String> = names
            .iter()
            .map(|n| n.trim_end_matches(".wshard").to_string())
            .collect();
        Ok(Village {
            life: Life::new(&names, cells, began, seed),
            names,
            said: vec![0; ROOM],
        })
    }

    /// A zone is loaded. `root`: the 16 first bytes of its file's `root_hash`. `movers` and `keys`: as in the file.
    /// `walk` and `ways`: its own `name.walk` and `name.wsways`. Gives the zone's number here, or -1 if nobody goes there.
    pub fn open(
        &mut self,
        name: &str,
        root: &[u8],
        walk: &str,
        movers: &[u8],
        keys: &[u8],
        ways: &[u8],
    ) -> Result<i32, JsError> {
        let Some(number) = self.names.iter().position(|n| n == name) else {
            return Ok(-1);
        };
        let texts = bots::data::texts_of(walk, name);
        let root = root.try_into().map_err(|_| wrong("16 bytes"))?;
        let (movers, keys) = (records(movers), records(keys));
        let is_open = self.life.open(&Zone {
            number,
            root,
            texts: texts.each_ref().map(String::as_str),
            movers: &movers,
            keys: &keys,
            ways,
        });
        Ok(if is_open { number as i32 } else { -1 })
    }

    /// The number of a zone that is forgotten now, since the player is far from it, or -1. `open` brings it back.
    pub fn close(&mut self) -> i32 {
        self.life.close().map_or(-1, |n| n as i32)
    }

    /// Nobody has a mount from now on.
    pub fn only_boards(&mut self) {
        self.life.only_boards();
    }
    pub fn should_be(&mut self, people: usize) {
        self.life.should_be(people);
    }
    pub fn people(&self) -> usize {
        self.life.people()
    }

    /// The player says something.
    pub fn hear(&mut self, word: &[u8]) {
        // It can only fail if this side had ended.
        let _ = self.life.hear(word);
    }
    /// The next message for the player.
    pub fn tell(&mut self) -> Option<Vec<u8>> {
        let len = self.life.tell(&mut self.said).ok()??;
        Some(self.said[..len].to_vec())
    }

    /// The next solid shape that is needed: its zone, and which one, as `ask` reads it.
    pub fn wants(&mut self) -> Option<Vec<u32>> {
        Some(match self.life.wants()? {
            Ask::Tables { zone } => vec![zone, 0],
            Ask::Page { zone, page } => vec![zone, page + 1],
        })
    }
    /// The answer to that. Without words: it can't be had.
    pub fn bring(&mut self, zone: u32, what: u32, words: Option<Vec<u32>>) {
        self.life.bring(ask(zone, what), words.as_deref());
    }

    /// One tick at `now` milliseconds. `eyes`: the cell of the camera, its place there, and where it looks.
    pub fn go(&mut self, now: f64, cell: &[i32], place: &[f32]) {
        let eyes = match (cell, place) {
            (&[x, z], &[a, b, c, d, e, f]) => Some(Eyes {
                at: WorldPos::new([x, z], Vec3::new(a, b, c)),
                ahead: Vec3::new(d, e, f),
            }),
            _ => None,
        };
        self.life.go(now, eyes);
    }

    /// What went wrong and doesn't matter much, without any names.
    pub fn notes(&mut self) -> Vec<String> {
        std::mem::take(&mut self.life.notes)
    }
}
