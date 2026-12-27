//! What the zone loader tells the loading screen, `web/loading.js`, and what it hears from it.

/// A name for a group of shaders, from the first surface in its text.
pub fn group_name(code: &str) -> String {
    let mut names = code.split("fn surface_").skip(1).map(|rest| {
        let end = rest.find(|c: char| !c.is_ascii_alphanumeric() && c != '_');
        &rest[..end.unwrap_or(rest.len())]
    });
    let first = names.next().unwrap_or("sky").replace('_', " ");
    match names.count() {
        0 => first,
        more => format!("{first} and {more} more"),
    }
}

/// Whether the server has another file than before, from the length of the whole one then and now.
pub fn is_another(before: Option<u64>, now: Option<u64>) -> bool {
    before.zip(now).is_some_and(|(before, now)| before != now)
}

/// Where the part begins that an answer brings, and how long the whole file is if the server knows:
/// from the header `Content-Range`.
pub fn part_in(header: &str) -> Option<(u64, Option<u64>)> {
    let (part, all) = header.trim().strip_prefix("bytes ")?.split_once('/')?;
    let (from, to) = part.split_once('-')?;
    let from: u64 = from.trim().parse().ok()?;
    let to: u64 = to.trim().parse().ok()?;
    let all = match all.trim() {
        "*" => None,
        all => Some(all.parse::<u64>().ok()?),
    };
    let fits = from <= to && all.is_none_or(|all| to < all);
    fits.then_some((from, all))
}

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub use browser::{Steps, Watch, let_go, sleep, within};

#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod browser {
    use std::cell::{Cell, RefCell};
    use std::rc::Rc;

    use gpu::js::{get, obj};
    use js_sys::{Array, Function, Promise, Uint8Array};
    use wasm_bindgen::prelude::*;
    use wasm_bindgen_futures::JsFuture;
    use web_sys::{
        AbortController, AbortSignal, DedicatedWorkerGlobalScope, MessageEvent, MessagePort,
        ReadableStreamDefaultReader,
    };

    /// The way to the loading screen, if there is one.
    #[derive(Clone)]
    pub struct Steps {
        port: Option<MessagePort>,
        /// The number of the loader that says all this.
        loader: usize,
        /// The zone that all this is about, by its number in the world. None before the first.
        zone: Cell<Option<usize>>,
        /// All that wait for the player.
        asked: Rc<RefCell<Vec<Function>>>,
        /// How often the player has asked.
        times: Rc<Cell<u32>>,
        /// Once the player allows one more time the world's size.
        more: ToDo,
        /// Once the browser keeps things again.
        afresh: ToDo,
    }

    /// The button "Keep going" says this. Anything else but `AFRESH` means: ask again for what broke off.
    const MORE: &str = "more";
    /// The browser has deleted all that the page kept, and the player has touched the page since.
    const AFRESH: &str = "afresh";
    /// What a pause ends with that the player cut short.
    const AGAIN: &str = "again";

    type ToDo = Rc<RefCell<Option<Box<dyn Fn()>>>>;

    impl Steps {
        pub fn new(port: JsValue, loader: usize) -> Steps {
            let asked: Rc<RefCell<Vec<Function>>> = Rc::default();
            let times: Rc<Cell<u32>> = Rc::default();
            let (more, afresh) = (ToDo::default(), ToDo::default());
            let port: Option<MessagePort> = port.dyn_into().ok();
            if let Some(port) = &port {
                let (ask, count) = (asked.clone(), times.clone());
                let words = [(MORE, more.clone()), (AFRESH, afresh.clone())];
                let heard = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
                    if let Some((_, go)) = words.iter().find(|w| e.data() == w.0) {
                        return go.borrow().iter().for_each(|go| go());
                    }
                    count.set(count.get() + 1);
                    for go in ask.take() {
                        let _ = go.call1(&JsValue::NULL, &AGAIN.into());
                    }
                });
                port.set_onmessage(Some(heard.as_ref().unchecked_ref()));
                heard.forget(); // lives as long as the worker
            }
            Steps {
                port,
                loader,
                zone: Cell::default(),
                asked,
                times,
                more,
                afresh,
            }
        }

        pub fn when_more(&self, go: impl Fn() + 'static) {
            *self.more.borrow_mut() = Some(Box::new(go));
        }

        pub fn when_afresh(&self, go: impl Fn() + 'static) {
            *self.afresh.borrow_mut() = Some(Box::new(go));
        }

        /// What follows is about this zone.
        pub fn about(&self, zone: usize) {
            self.zone.set(Some(zone));
        }

        pub fn zone(&self) -> Option<usize> {
            self.zone.get()
        }

        pub fn tell(&self, step: &str, value: JsValue) {
            if let Some(port) = &self.port {
                let zone = self.zone.get().map(|z| z as f64);
                let all = [
                    ("step", step.into()),
                    ("value", value),
                    ("zone", zone.into()),
                ];
                let _ = port.post_message(&obj(&all));
            }
        }

        /// What the loader does from here on. If it stops there, a report names the place.
        pub fn at(&self, what: &str) {
            self.tell("at", format!("loader {}: {what}", self.loader).into());
        }

        /// Somebody is there who could press a button.
        pub fn watched(&self) -> bool {
            self.port.is_some()
        }

        /// Settles with `AGAIN` once the player wants the download to go on.
        fn again(&self) -> Promise {
            Promise::new(&mut |go, _| self.asked.borrow_mut().push(go))
        }

        /// Waits so many milliseconds, or less if the player asks. Says whether that was so.
        pub async fn pause(&self, ms: i32) -> bool {
            let first = race(&[self.again(), sleep(ms)]).await;
            first.is_ok_and(|said| said == AGAIN)
        }
    }

    /// How often a request is looked at, in milliseconds.
    const TICK_MS: i32 = 250;

    /// Ends a request that has brought nothing for too long, or once the player asks again.
    ///
    /// It isn't done with `race`: a promise that lives on holds everything that ever won a race
    /// against it, so the whole download would stay in memory.
    pub struct Watch {
        seen: Rc<Seen>,
    }

    struct Seen {
        stop: AbortController,
        reader: RefCell<Option<ReadableStreamDefaultReader>>,
        /// Looks since something came. A page that was asleep has only missed looks.
        looks: Cell<i32>,
        most: Cell<i32>,
        over: Cell<bool>,
        quiet: Cell<bool>,
        why: RefCell<Option<String>>,
    }

    /// Counts what comes with any of many requests, and how long all of them may bring nothing.
    pub type Others = (Rc<Cell<u32>>, i32);

    impl Watch {
        /// The answer has to begin within so many milliseconds. With `steps`, the player can end it.
        pub fn new(steps: Option<&Steps>, ms: i32) -> Result<Watch, JsValue> {
            Self::among(steps, ms, None)
        }

        /// One of many requests. It may have to wait while others bring something, but if none does,
        /// they are all lost, and that shows much sooner.
        pub fn among(
            steps: Option<&Steps>,
            ms: i32,
            others: Option<Others>,
        ) -> Result<Watch, JsValue> {
            let seen = Rc::new(Seen {
                stop: AbortController::new()?,
                reader: RefCell::default(),
                looks: Cell::new(0),
                most: Cell::new(ms / TICK_MS),
                over: Cell::new(false),
                quiet: Cell::new(false),
                why: RefCell::default(),
            });
            let (s, times) = (
                seen.clone(),
                steps.map(|s| s.times.clone()).unwrap_or_default(),
            );
            let asked = times.get();
            let (beats, all_quiet) = others.unwrap_or((Rc::default(), i32::MAX));
            let (mut beat, mut still) = (beats.get(), 0);
            wasm_bindgen_futures::spawn_local(async move {
                loop {
                    let _ = JsFuture::from(sleep(TICK_MS)).await;
                    if s.over.get() {
                        return;
                    }
                    s.looks.set(s.looks.get() + 1);
                    still = if beats.get() == beat { still + 1 } else { 0 };
                    beat = beats.get();
                    let why = if times.get() != asked {
                        "asked again".into()
                    } else if still >= all_quiet / TICK_MS {
                        s.quiet.set(true);
                        format!("nothing at all came for {} s", all_quiet / 1000)
                    } else if s.looks.get() >= s.most.get() {
                        s.quiet.set(true);
                        format!("nothing came for {} s", s.most.get() * TICK_MS / 1000)
                    } else {
                        continue;
                    };
                    *s.why.borrow_mut() = Some(why);
                    return s.end();
                }
            });
            Ok(Watch { seen })
        }

        pub fn signal(&self) -> AbortSignal {
            self.seen.stop.signal()
        }

        /// The answer has begun. From now on so many milliseconds may pass without a piece.
        pub fn reads(&self, reader: &ReadableStreamDefaultReader, ms: i32) {
            *self.seen.reader.borrow_mut() = Some(reader.clone());
            self.seen.most.set(ms / TICK_MS);
            self.heard();
        }

        pub fn heard(&self) {
            self.seen.looks.set(0);
        }

        /// It ended the request because nothing came, and not because the player asked.
        pub fn is_quiet(&self) -> bool {
            self.seen.quiet.get()
        }

        /// Why this ended the request, or None if it didn't. An answer that it ended may look like
        /// one that is complete.
        pub fn why(&self) -> Option<String> {
            self.seen.why.borrow().clone()
        }
    }

    impl Drop for Watch {
        /// Nobody waits for the rest any more, so its connection is free again.
        fn drop(&mut self) {
            self.seen.over.set(true);
            self.seen.end();
        }
    }

    impl Seen {
        fn end(&self) {
            self.stop.abort();
            // A read that takes no notice of that would wait for ever.
            if let Some(reader) = self.reader.take() {
                let done = reader.cancel();
                wasm_bindgen_futures::spawn_local(async move {
                    let _ = JsFuture::from(done).await;
                });
            }
        }
    }

    /// Gives the memory of a piece back at once. The browser doesn't know how much hangs on so small
    /// an object, and would let hundreds of MB pile up. Nobody may use the piece after that.
    pub fn let_go(bytes: &Uint8Array) {
        let buffer = bytes.buffer();
        if let Ok(transfer) = get(&buffer, "transfer").dyn_into::<Function>() {
            let _ = transfer.call1(&buffer, &0.into());
        }
    }

    /// What `late` settles with.
    const LATE: &str = "late";

    /// Settles after so many milliseconds.
    fn late(ms: i32) -> Promise {
        let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
        Promise::new(&mut |done, _| {
            let _ = scope.set_timeout_with_callback_and_timeout_and_arguments_1(
                &done,
                ms,
                &LATE.into(),
            );
        })
    }

    /// Whatever settles first.
    async fn race(all: &[Promise]) -> Result<JsValue, JsValue> {
        JsFuture::from(Promise::race(&all.iter().collect::<Array>())).await
    }

    /// None if it takes longer than that. Then it still goes on, and nobody waits for it.
    pub async fn within(what: &Promise, ms: i32) -> Result<Option<JsValue>, JsValue> {
        let first = race(&[what.clone(), late(ms)]).await?;
        Ok((first != LATE).then_some(first))
    }

    /// Settles after so many milliseconds.
    pub fn sleep(ms: i32) -> Promise {
        let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
        Promise::new(&mut |done, _| {
            let _ = scope.set_timeout_with_callback_and_timeout_and_arguments_0(&done, ms);
        })
    }

    /// Whether the browser had the file already. It writes that down a moment after the last byte.
    pub async fn cached(url: &str) -> bool {
        let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
        let clock = get(&scope, "performance");
        let list: Function = get(&clock, "getEntriesByName").unchecked_into();
        for _ in 0..5 {
            let found = list.call1(&clock, &url.into()).unwrap_or_default();
            if let Some(entry) = found.dyn_ref::<Array>().filter(|a| a.length() > 0) {
                let entry = entry.get(entry.length() - 1);
                let size = |name| get(&entry, name).as_f64().unwrap_or(0.0);
                // 300 is what an answer without a body counts for: the server said "not changed".
                return size("encodedBodySize") > 300.0 && size("transferSize") <= 300.0;
            }
            let _ = JsFuture::from(sleep(10)).await;
        }
        false
    }
}

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub use browser::cached;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_are_named_by_their_surfaces() {
        let code = "fn move_rock(v: A) {} fn surface_rock_wall(p: B) {} fn surface_sand(p: B) {}";
        assert_eq!(group_name(code), "rock wall and 1 more");
        assert_eq!(group_name("fn surface_water(p: B) {}"), "water");
        assert_eq!(group_name("fn nothing() {}"), "sky");
    }

    #[test]
    fn a_file_of_another_length_is_another_file() {
        assert!(is_another(Some(7), Some(8)));
        assert!(!is_another(Some(7), Some(7)));
        assert!(!is_another(Some(7), None) && !is_another(None, Some(7)));
    }

    #[test]
    fn a_part_says_where_it_begins() {
        assert_eq!(part_in("bytes 5-9/100"), Some((5, Some(100))));
        assert_eq!(part_in("bytes 0-9/*"), Some((0, None)));
        assert_eq!(part_in("bytes */100"), None);
        for bad in [
            "5-9/100",
            "bytes 9-5/100",
            "bytes 5-/100",
            "bytes 5-100/100",
            "bytes 5-9/x",
        ] {
            assert_eq!(part_in(bad), None, "{bad}");
        }
    }
}
