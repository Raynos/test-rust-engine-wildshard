//! What heroes teach each other, such as swimming: `moves.wshero`, a small file that comes after the first hero
//! does. Each hero learns from it what they can't do yet. Without it they stay as they are.

use std::cell::RefCell;
use std::rc::Rc;

use hero::Hero;
use wasm_bindgen_futures::spawn_local;

use crate::ready;

const URL: &str = "./data/moves.wshero";
/// Times it is asked for, if the line breaks off.
const TRIES: u32 = 3;

#[derive(Default)]
enum State {
    #[default]
    Off,
    Coming,
    Here(Result<Vec<Hero>, String>),
    /// It has been read, or there is none.
    Done,
}

#[derive(Default)]
pub struct Moves {
    state: Rc<RefCell<State>>,
    tries: u32,
    teachers: Vec<Hero>,
}

impl Moves {
    /// Every frame, once somebody is here to learn. Returns what went wrong, once.
    pub fn load(&mut self) -> Option<String> {
        match &*self.state.borrow() {
            State::Off if self.tries < TRIES => {}
            State::Here(_) => {}
            _ => return None,
        }
        if let State::Here(read) = self.state.replace(State::Done) {
            return match read {
                Ok(all) => {
                    self.teachers = all;
                    None
                }
                Err(e) => Some(format!("no moves: {e}")),
            };
        }
        self.tries += 1;
        self.state.replace(State::Coming);
        let state = self.state.clone();
        spawn_local(async move {
            let got = match crate::hero::fetch(URL, false).await {
                Ok(file) => {
                    let read = move || Hero::read_all(&file).map_err(|e| e.to_string());
                    State::Here(ready::aside(read).await)
                }
                Err(e) if e.ends_with("status 404") => State::Done,
                Err(_) => State::Off,
            };
            state.replace(got);
        });
        None
    }

    /// It won't come any more, or it is here and nobody can learn from it.
    pub fn over(&self) -> bool {
        self.teachers.is_empty()
            && match &*self.state.borrow() {
                State::Off => self.tries >= TRIES,
                State::Done => true,
                _ => false,
            }
    }

    /// None until it is here.
    pub fn teachers(&self) -> Option<&[Hero]> {
        (!self.teachers.is_empty()).then_some(&self.teachers)
    }
}
