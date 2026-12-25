//! Fetches what `texts` says of the zones round whoever is on foot, tells it to the feet, and lets it go.

use std::cell::RefCell;
use std::rc::Rc;

use wasm_bindgen_futures::spawn_local;

use crate::feet::Feet;
use crate::naps::{STAYS, all_sit};
use crate::order::AROUND;
use crate::params::Params;
use crate::texts::{Heard, Texts};
use crate::world::World;

/// A kind of zone and its text, or why there is none.
type Answer = (u32, Result<String, String>);

#[derive(Default)]
pub struct Coming {
    heard: Heard,
    inbox: Rc<RefCell<Vec<Answer>>>,
}

impl Coming {
    /// Call it in each frame before the feet get what is solid. `cell` is the camera's. Returns what to tell the
    /// console.
    pub fn step(
        &mut self,
        p: &Params,
        world: &World,
        feet: &mut Feet,
        cell: [i32; 2],
    ) -> Vec<String> {
        let mut faults = Vec::new();
        feet.hears = true;
        for (zone, text) in self.inbox.take() {
            let text = text.unwrap_or_else(|e| {
                faults.push(e);
                String::new()
            });
            let (texts, odd) = Texts::read(&text);
            let name = world.name_of(zone);
            faults.extend(odd.iter().map(|e| format!("{name}.walk: {e}")));
            self.heard.came(zone, texts);
        }
        let round = |wide: i32| {
            let cells = (-wide..=wide).flat_map(move |x| (-wide..=wide).map(move |z| [x, z]));
            cells.filter_map(move |d| world.kind_at([cell[0] + d[0], cell[1] + d[1]]))
        };
        let near = round(AROUND).filter(|_| !feet.idle());
        for zone in feet.untold().chain(near) {
            if self.heard.wants(zone) {
                self.ask(p, zone, world.name_of(zone));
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

    fn ask(&self, p: &Params, zone: u32, name: &str) {
        let (url, inbox) = (p.beside(name, "walk"), self.inbox.clone());
        spawn_local(async move {
            let got = crate::hero::fetch(&url, true).await;
            let got = got.map(|bytes| String::from_utf8_lossy(&bytes).into_owned());
            inbox.borrow_mut().push((zone, got));
        });
    }
}
