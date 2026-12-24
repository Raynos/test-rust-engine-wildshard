//! The winds and the water of all kinds of zone, `name.winds` and `name.water` beside `name.wsworld`: small files
//! that come when somebody first goes on foot or takes noclip off. The winds have the things in them that can be pushed
//! over. A world without these files has no winds, and nobody swims in it or pushes anything.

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

/// What to do with the text, and the names of the kinds of zone.
type Give = fn(&str, &str, &mut Feet) -> Result<(), String>;

pub struct Coming {
    ending: &'static str,
    give: Give,
    state: Rc<RefCell<State>>,
    tries: u32,
}

impl Coming {
    pub fn winds() -> Self {
        Self::new("winds", |text, names, feet| {
            let all = touch::Winds::read_all(text)?;
            give(all, names, |kind, winds| feet.put_winds(kind, winds));
            let loose = touch::Loose::read_all(text);
            let loose = loose.map_err(|e| format!("nothing is loose: {e}"))?;
            give(loose, names, |kind, loose| feet.put_loose(kind, loose));
            Ok(())
        })
    }
    pub fn water() -> Self {
        Self::new("water", |text, names, feet| {
            let all = touch::Water::read_all(text)?;
            give(all, names, |kind, water| feet.put_water(kind, water));
            Ok(())
        })
    }
    /// Only the text, by `come`.
    pub fn text(ending: &'static str) -> Self {
        Self::new(ending, |_, _, _| Ok(()))
    }
    fn new(ending: &'static str, give: Give) -> Self {
        Self {
            ending,
            give,
            state: Default::default(),
            tries: 0,
        }
    }

    /// Call it in each frame in which the feet need solid things. `names` gives the kinds of zone, a line for each.
    /// Returns what to tell the console, if anything.
    pub fn step(
        &mut self,
        p: &Params,
        names: impl FnOnce() -> String,
        feet: &mut Feet,
    ) -> Option<String> {
        let text = self.come(p)?;
        let given = (self.give)(&text, &names(), feet);
        given.err().map(|e| format!("no {}: {e}", self.ending))
    }

    /// Asks for the file when it is first called, and gives its text once it is there.
    pub fn come(&mut self, p: &Params) -> Option<String> {
        match &*self.state.borrow() {
            State::Off if self.tries < TRIES => {}
            State::Here(_) => {}
            _ => return None,
        }
        if let State::Here(text) = self.state.replace(State::Done) {
            return Some(text);
        }
        // A page of one zone alone takes that one's own list.
        let name = p.world.as_ref().or(match &p.zones[..] {
            [one] => Some(one),
            _ => None,
        })?;
        self.tries += 1;
        self.state.replace(State::Coming);
        let (url, state) = (format!("./data/{name}.{}", self.ending), self.state.clone());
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

/// To each kind of zone its own.
fn give<T>(all: Vec<(String, T)>, names: &str, mut put: impl FnMut(u32, T)) {
    for (name, one) in all {
        let is_it = |n: &str| n == name || name.is_empty();
        if let Some(kind) = names.lines().position(is_it) {
            put(kind as u32, one);
        }
    }
}
