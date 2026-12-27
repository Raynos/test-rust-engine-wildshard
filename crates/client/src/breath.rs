//! A sign of life between the steps of long work. A loader that opens a large zone on a slow phone hears no message
//! until it is done, so it couldn't answer whoever asks if it still lives, and was given up after half a minute.

use std::cell::Cell;

thread_local! {
    static TELL: Cell<Option<fn()>> = const { Cell::new(None) };
}

/// From now on `breathe` calls this. It has to see to it by itself that it doesn't say too much.
pub fn on_breath(tell: fn()) {
    TELL.set(Some(tell));
}

/// To be called often in work that can take seconds. Where nobody listens it does nothing.
pub fn breathe() {
    if let Some(tell) = TELL.get() {
        tell();
    }
}
