//! The solid shapes of lifts, ferries and whatever else carries people, `name.carries` beside `name.wsworld`: a small
//! file that comes when somebody first goes on foot or takes noclip off. A world without one has none.

use crate::feet::Feet;
use crate::params::Params;
use crate::world::World;
use touch::Carries;

pub struct Coming {
    file: crate::winds::Coming<Vec<(String, Carries)>>,
    /// Those of zones that aren't open yet: what moves there isn't known before.
    waits: Vec<(String, Carries)>,
}

impl Default for Coming {
    fn default() -> Self {
        Self {
            file: crate::winds::Coming::new("carries", Carries::read_all),
            waits: Vec::new(),
        }
    }
}

impl Coming {
    /// Call it in each frame in which the feet need solid things. Returns what to tell the console, if anything.
    pub fn step(&mut self, p: &Params, world: &World, feet: &mut Feet) -> Option<String> {
        if let Some(read) = self.file.come(p) {
            match read {
                Ok(all) => self.waits = all,
                Err(e) => return Some(format!("nothing carries people: {e}")),
            }
        }
        let mut lost = Vec::new();
        self.waits.retain_mut(|(name, carries)| {
            let Some((kind, movers, keys)) = world.movers_of(name) else {
                return true;
            };
            lost.extend(carries.tie(movers, keys));
            feet.put_carries(kind, std::mem::take(carries));
            false
        });
        (!lost.is_empty()).then(|| format!("no mover for {}", lost.join(", ")))
    }
}
