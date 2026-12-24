//! Prints what a page of this release says first, and what it says when it only looks on, each as numbers with a
//! dash between: for `tools/people/try.ts`.

use net::{Hello, Mine, State};

fn main() {
    let looks_on = Mine {
        watches: true,
        heard: 0,
        time: 1,
        state: State::default(),
        goes: None,
        begun: 0,
    };
    let mut b = [0; Mine::MOST_BYTES];
    let len = looks_on.write(&mut b);
    for said in [&Hello::OURS.write()[..], &b[..len]] {
        let numbers: Vec<_> = said.iter().map(u8::to_string).collect();
        println!("{}", numbers.join("-"));
    }
}
