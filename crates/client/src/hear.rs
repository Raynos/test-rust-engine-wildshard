//! Fetches what `texts` says of the zones round whoever is on foot, tells it to the feet, and lets it go.

use std::cell::RefCell;
use std::rc::Rc;

use gpu::js::now_ms;
use wasm_bindgen_futures::spawn_local;

use crate::feet::Feet;
use crate::naps::{STAYS, all_sit};
use crate::order::AROUND;
use crate::texts::{Heard, Now, Texts};
use crate::world::World;

/// A kind of zone and its text, or none if it is worth another try.
type Answer = (u32, Option<String>);

#[derive(Default)]
pub struct Coming {
    heard: Heard,
    inbox: Rc<RefCell<Vec<Answer>>>,
}

impl Coming {
    /// Call it in each frame before the feet get what is solid. `cell` is the camera's. Returns what to tell the
    /// console.
    pub fn step(&mut self, world: &World, feet: &mut Feet, cell: [i32; 2]) -> Vec<String> {
        let (now, mut faults) = (now_ms() / 1000.0, Vec::new());
        feet.hears = true;
        for (zone, text) in self.inbox.take() {
            let texts = text.map(|t| {
                let (texts, odd) = Texts::read(&t);
                let name = world.name_of(zone);
                faults.extend(odd.iter().map(|e| format!("{name}.walk: {e}")));
                texts
            });
            self.heard.came(zone, texts, now);
        }
        let round = |wide: i32| {
            let cells = (-wide..=wide).flat_map(move |x| (-wide..=wide).map(move |z| [x, z]));
            cells.filter_map(move |d| world.kind_at([cell[0] + d[0], cell[1] + d[1]]))
        };
        let near = round(AROUND).filter(|_| !feet.idle());
        for zone in feet.untold().chain(near) {
            match self.heard.wants(zone, now) {
                Now::Rest => {}
                Now::Ask => self.ask(zone, world.name_of(zone)),
                Now::GiveUp => faults.push(format!("{}.walk can't be had", world.name_of(zone))),
            }
        }
        self.heard.give(|zone, mut texts| {
            let movers = world.movers_of(zone);
            if !feet.has_room() || texts.carries.is_some() && movers.is_none() {
                return Some(texts); // what moves there isn't known before its file is open
            }
            if let (Some(carries), Some((movers, keys))) = (&mut texts.carries, movers) {
                let lost = carries.tie(movers, keys);
                if !lost.is_empty() {
                    faults.push(format!("no mover for {}", lost.join(", ")));
                }
            }
            feet.tell(zone, texts);
            None
        });
        if !all_sit(world.kinds())
            && let Some(zone) = self.heard.round()
            && round(STAYS as i32).all(|k| k != zone)
            && feet.lets_go(zone)
        {
            self.heard.left(zone);
        }
        faults
    }

    fn ask(&self, zone: u32, name: &str) {
        let (url, inbox) = (format!("./data/{name}.walk"), self.inbox.clone());
        spawn_local(async move {
            let got = match crate::hero::fetch(&url, true).await {
                Ok(bytes) => Some(String::from_utf8_lossy(&bytes).into_owned()),
                Err(e) if e.ends_with("status 404") => Some(String::new()),
                Err(_) => None,
            };
            inbox.borrow_mut().push((zone, got));
        });
    }
}
