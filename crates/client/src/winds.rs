//! The winds and the water of all kinds of zone, `name.winds` and `name.water` beside `name.wsworld`: small files
//! that come when somebody first goes on foot or takes noclip off. The winds have the things in them that can be pushed
//! over. A world without these files has no winds, and nobody swims in it or pushes anything.

use std::cell::RefCell;
use std::rc::Rc;
use wasm_bindgen_futures::spawn_local;

use crate::feet::Feet;
use crate::params::Params;
use crate::ready;

/// Times it is asked for, if the line breaks off.
const TRIES: u32 = 3;

enum State<T> {
    Off,
    Coming,
    /// What was read of it.
    Here(Result<T, String>),
    /// The feet have it, or there is none.
    Done,
}

/// Gives the feet what was in a file, by the names of the kinds of zone.
pub type Give = Box<dyn FnOnce(&str, &mut Feet) -> Result<(), String> + Send>;

pub struct Coming<T> {
    ending: &'static str,
    /// Reads the text. That can take longer than a picture may.
    read: fn(&str) -> Result<T, String>,
    state: Rc<RefCell<State<T>>>,
    tries: u32,
}

impl Coming<Give> {
    pub fn winds() -> Self {
        Self::new("winds", |text| {
            let all = touch::Winds::read_all(text)?;
            let loose = touch::Loose::read_all(text);
            let loose = loose.map_err(|e| format!("nothing is loose: {e}"));
            Ok(Box::new(move |names, feet| {
                give(all, names, |kind, winds| feet.put_winds(kind, winds));
                give(loose?, names, |kind, loose| feet.put_loose(kind, loose));
                Ok(())
            }))
        })
    }
    pub fn water() -> Self {
        Self::new("water", |text| {
            let all = touch::Water::read_all(text)?;
            Ok(Box::new(move |names, feet| {
                give(all, names, |kind, water| feet.put_water(kind, water));
                Ok(())
            }))
        })
    }

    /// Call it in each frame in which the feet need solid things. `names` gives the kinds of zone, a line for each.
    /// Returns what to tell the console, if anything.
    pub fn step(
        &mut self,
        p: &Params,
        names: impl FnOnce() -> String,
        feet: &mut Feet,
    ) -> Option<String> {
        let given = self.come(p)?.and_then(|give| give(&names(), feet));
        given.err().map(|e| format!("no {}: {e}", self.ending))
    }
}

impl<T: Send + 'static> Coming<T> {
    pub fn new(ending: &'static str, read: fn(&str) -> Result<T, String>) -> Self {
        Self {
            ending,
            read,
            state: Rc::new(RefCell::new(State::Off)),
            tries: 0,
        }
    }

    /// Asks for the file when it is first called, and gives what is in it once it is there.
    pub fn come(&mut self, p: &Params) -> Option<Result<T, String>> {
        match &*self.state.borrow() {
            State::Off if self.tries < TRIES => {}
            State::Here(_) => {}
            _ => return None,
        }
        if let State::Here(read) = self.state.replace(State::Done) {
            return Some(read);
        }
        // A page of one zone alone takes that one's own list.
        let name = p.world.as_ref().or(match &p.zones[..] {
            [one] => Some(one),
            _ => None,
        })?;
        self.tries += 1;
        self.state.replace(State::Coming);
        let (url, state) = (format!("./data/{name}.{}", self.ending), self.state.clone());
        let read = self.read;
        spawn_local(async move {
            let got = match crate::hero::fetch(&url, false).await {
                Ok(bytes) => {
                    let read = move || read(&String::from_utf8_lossy(&bytes));
                    State::Here(ready::aside(read).await)
                }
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
