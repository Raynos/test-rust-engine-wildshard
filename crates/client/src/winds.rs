//! The winds of all kinds of zone and the things in them that can be pushed over, `name.winds` beside `name.wsworld`: a small file that comes when somebody first
//! goes on foot or takes noclip off. A world without one has no winds.

use std::cell::RefCell;
use std::rc::Rc;
use wasm_bindgen_futures::spawn_local;

use crate::feet::Feet;
use crate::params::Params;

/// Times it is asked for, if the line breaks off.
const TRIES: u32 = 3;

#[derive(Default)]
enum State {
    #[default]
    Off,
    Coming,
    Here(String),
    /// The feet have it, or there is none.
    Done,
}

#[derive(Default)]
pub struct Coming {
    state: Rc<RefCell<State>>,
    tries: u32,
}

impl Coming {
    /// Call it in each frame in which the feet need solid things. `names` gives the kinds of zone, a line for each.
    /// Returns what to tell the console, if anything.
    pub fn step(
        &mut self,
        p: &Params,
        names: impl FnOnce() -> String,
        feet: &mut Feet,
    ) -> Option<String> {
        match &*self.state.borrow() {
            State::Off if self.tries < TRIES => {}
            State::Here(_) => {}
            _ => return None,
        }
        if let State::Here(text) = self.state.replace(State::Done) {
            return give(&text, &names(), feet).err();
        }
        // A page of one zone alone takes that one's own list.
        let name = p.world.as_ref().or(match &p.zones[..] {
            [one] => Some(one),
            _ => None,
        })?;
        self.tries += 1;
        self.state.replace(State::Coming);
        let (url, state) = (format!("./data/{name}.winds"), self.state.clone());
        spawn_local(async move {
            let got = match crate::hero::fetch(&url, false).await {
                Ok(bytes) => State::Here(String::from_utf8_lossy(&bytes).into_owned()),
                Err(e) if e.ends_with("status 404") => State::Done,
                Err(_) => State::Off,
            };
            state.replace(got);
        });
        None
    }
}

fn give(text: &str, names: &str, feet: &mut Feet) -> Result<(), String> {
    let all = touch::Winds::read_all(text).map_err(|e| format!("no winds: {e}"))?;
    for (name, winds) in all {
        let is_it = |n: &str| n == name || name.is_empty();
        if let Some(kind) = names.lines().position(is_it) {
            feet.put_winds(kind as u32, winds);
        }
    }
    let loose = touch::Loose::read_all(text).map_err(|e| format!("nothing is loose: {e}"))?;
    for (name, loose) in loose {
        let is_it = |n: &str| n == name || name.is_empty();
        if let Some(kind) = names.lines().position(is_it) {
            feet.put_loose(kind as u32, loose);
        }
    }
    Ok(())
}
