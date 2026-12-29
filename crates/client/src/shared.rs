//! Memory the page and its workers share, so neither waits for the other.

use js_sys::{Atomics, Float64Array, Int32Array, SharedArrayBuffer};
use net::{MOST_LETTERS, Name};
use wasm_bindgen::prelude::*;

use crate::camera::Input;
use crate::report::{Now, frame, job};

/// Places in the input array.
#[derive(Clone, Copy)]
pub enum In {
    Keys,
    LookX,
    LookY,
    /// Hundredths of a wheel step.
    Wheel,
    Width,
    Height,
    /// Goes up by one to ask for the autopilot.
    Autopilot,
    /// Goes up by one to start measuring again.
    Reset,
    /// Each goes up by one with a press of N, F and Space.
    Noclip,
    Walk,
    Jump,
    /// How fast the mouse turns the camera, in hundredths. 0 counts as 100.
    MouseSpeed,
    /// A thumb's push to the right and ahead, in thousandths.
    PushRight,
    PushAhead,
    /// And its button's up, or down below 0.
    PushUp,
    /// Whom to show on foot: 1 nobody, 2 the spirit, 3 Rook, 4 whom the zone says. 0: as the address says.
    Hero,
    /// Goes up by one with a press of B.
    Board,
    /// And of H.
    Horse,
    /// And of V.
    Wave,
    /// And of E, or a tap on the button that says what E does here.
    Use,
    /// Goes up by one when somebody has heard enough: Esc.
    Hush,
    /// Which answer was given, in the lowest four bits, and above them how many were given before.
    Answer,
    /// Goes up by one when one has a new name, whose letters are in `Name` and after it, each a number, 0 for none.
    Called,
    /// Hundredths of a real pixel to a point of the screen.
    Ratio,
    /// Goes up by one when a finger or the mouse goes down: a turn may be about to begin.
    Touched,
    /// On phones: goes up by one when the page is hidden, and by one when it is seen again. So while it is odd nothing goes to the
    /// card, and whoever finds it changed knows that the page was away, even if nobody ran meanwhile. See `gpu::device::is_hidden`.
    Hidden,
    /// 1 while a still picture lies over the canvas, on the way to another place, 2 while it only fades in: see [`UNDER_WAY`]. Then no hand moves the camera, and what is missing comes at full width.
    Unseen,
    Name,
    Count = In::Name as isize + MOST_LETTERS as isize,
}

/// `In::Unseen` while the still picture fades in. The camera is at the other place already and all that it needs is on its way,
/// but the canvas keeps the last picture of the old place, or one would see the other half made.
pub const UNDER_WAY: i32 = 2;

#[derive(Clone)]
pub struct Shared {
    pub input: Int32Array,
    pub now: Float64Array,
    pub frames: Float64Array,
    pub jobs: Float64Array,
}

fn floats(n: usize) -> Float64Array {
    Float64Array::new(&SharedArrayBuffer::new(n as u32 * 8))
}

impl Shared {
    /// With room for so many frames, of which the oldest go first.
    pub fn new(frames: usize) -> Shared {
        Shared {
            input: Int32Array::new(&SharedArrayBuffer::new(In::Count as u32 * 4)),
            now: floats(Now::Count as usize),
            frames: floats(frames * frame::COLUMNS),
            jobs: floats(job::ROWS * job::COLUMNS),
        }
    }

    pub fn to_js(&self) -> JsValue {
        js_sys::Array::of4(&self.input, &self.now, &self.frames, &self.jobs).into()
    }

    pub fn from_js(v: &JsValue) -> Shared {
        let a: &js_sys::Array = v.unchecked_ref();
        Shared {
            input: a.get(0).unchecked_into(),
            now: a.get(1).unchecked_into(),
            frames: a.get(2).unchecked_into(),
            jobs: a.get(3).unchecked_into(),
        }
    }

    /// How many frames there is room for.
    pub fn frames_kept(&self) -> usize {
        self.frames.length() as usize / frame::COLUMNS
    }

    pub fn get(&self, n: Now) -> f64 {
        self.now.get_index(n as u32)
    }

    pub fn put(&self, n: Now, v: f64) {
        self.now.set_index(n as u32, v);
    }

    // The atomic calls below only fail for a wrong type or place, and ours are fixed.

    pub fn add(&self, place: In, v: i32) {
        let _ = Atomics::add(&self.input, place as u32, v);
    }

    pub fn store(&self, place: In, v: i32) {
        let _ = Atomics::store(&self.input, place as u32, v);
    }

    pub fn load(&self, place: In) -> i32 {
        Atomics::load(&self.input, place as u32).unwrap_or(0)
    }

    /// The key of an answer: `Answer0` is the first of a page. False: it is another key.
    pub fn answers(&self, code: &str) -> bool {
        let Some(n) = code.strip_prefix("Answer").and_then(|n| n.parse::<i32>().ok()) else {
            return false;
        };
        self.store(In::Answer, ((self.load(In::Answer) >> 4) + 1) << 4 | n.clamp(0, 15));
        true
    }

    /// What one is called from now on.
    pub fn call(&self, name: &Name) {
        let mut letters = name.as_str().chars();
        for i in 0..MOST_LETTERS as u32 {
            let c = letters.next().map_or(0, |c| c as i32);
            let _ = Atomics::store(&self.input, In::Name as u32 + i, c);
        }
        self.add(In::Called, 1);
    }

    /// The name, if it is another than the one that `known` counts.
    pub fn called(&self, known: &mut i32) -> Option<Name> {
        let new = self.load(In::Called);
        if new == *known {
            return None;
        }
        let letter = |i| Atomics::load(&self.input, In::Name as u32 + i).unwrap_or(0);
        let letters = (0..MOST_LETTERS as u32).filter_map(|i| char::from_u32(letter(i) as u32));
        let name: String = letters.filter(|c| *c != '\0').collect();
        // Written over meanwhile: the next frame has it.
        if self.load(In::Called) != new {
            return None;
        }
        *known = new;
        Name::of(&name)
    }

    fn take(&self, place: In) -> i32 {
        Atomics::exchange(&self.input, place as u32, 0).unwrap_or(0)
    }

    /// Everything the player did since the last call.
    pub fn take_input(&self) -> Input {
        let speed = match self.load(In::MouseSpeed) {
            0 => 1.0,
            n => n as f32 / 100.0,
        };
        Input {
            keys: self.load(In::Keys),
            push: [In::PushRight, In::PushAhead].map(|i| self.load(i) as f32 / 1000.0),
            rise: self.load(In::PushUp) as f32 / 1000.0,
            look: [In::LookX, In::LookY].map(|i| self.take(i) as f32 * speed),
            wheel: self.take(In::Wheel) as f32 / 100.0,
        }
    }

    pub fn put_row(array: &Float64Array, row: usize, values: &[f64]) {
        let at = (row * values.len()) as u32;
        for (i, v) in values.iter().enumerate() {
            array.set_index(at + i as u32, *v);
        }
    }

    /// Rows `from..to`, or as many of the last ones as are still kept.
    pub fn rows<const N: usize>(
        array: &Float64Array,
        kept: usize,
        from: usize,
        to: usize,
    ) -> (usize, Vec<[f64; N]>) {
        // A little less than all, as the worker may be writing the oldest row now.
        let from = from.max(to.saturating_sub(kept - 64));
        let mut out = vec![[0.0; N]; to.saturating_sub(from)];
        let mut done = 0;
        while done < out.len() {
            let row = (from + done) % kept;
            let run = (kept - row).min(out.len() - done);
            let part = array.subarray((row * N) as u32, ((row + run) * N) as u32);
            part.copy_to(out[done..done + run].as_flattened_mut());
            done += run;
        }
        (from, out)
    }
}
