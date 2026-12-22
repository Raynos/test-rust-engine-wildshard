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

/// What to ask for to go on in the middle of the same version of a file, from the headers its
/// first part came with. A weak tag doesn't promise the same bytes.
pub fn version(tag: Option<String>, changed: Option<String>) -> Option<String> {
    tag.filter(|t| !t.starts_with("W/")).or(changed)
}

#[cfg(target_arch = "wasm32")]
pub use browser::{LATE, Steps, late, race, within};

#[cfg(target_arch = "wasm32")]
mod browser {
    use std::cell::{Cell, RefCell};
    use std::rc::Rc;

    use gpu::js::{get, obj};
    use js_sys::{Array, Function, Promise};
    use wasm_bindgen::prelude::*;
    use wasm_bindgen_futures::JsFuture;
    use web_sys::{DedicatedWorkerGlobalScope, MessageEvent, MessagePort};

    /// The way to the loading screen, if there is one.
    pub struct Steps {
        port: Option<MessagePort>,
        /// The number of the loader that says all this.
        loader: usize,
        /// The zone that all this is about, by its number in the world. None before the first.
        zone: Cell<Option<usize>>,
        asked: Rc<RefCell<Option<Function>>>,
    }

    impl Steps {
        pub fn new(port: JsValue, loader: usize) -> Steps {
            let asked: Rc<RefCell<Option<Function>>> = Rc::default();
            let port: Option<MessagePort> = port.dyn_into().ok();
            if let Some(port) = &port {
                let ask = asked.clone();
                let heard = Closure::<dyn FnMut(MessageEvent)>::new(move |_| {
                    if let Some(go) = ask.borrow_mut().take() {
                        let _ = go.call1(&JsValue::NULL, &"again".into());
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
            }
        }

        /// What follows is about this zone.
        pub fn about(&self, zone: usize) {
            self.zone.set(Some(zone));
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

        /// Settles with "again" once the player wants the download to go on.
        pub fn again(&self) -> Promise {
            Promise::new(&mut |go, _| drop(self.asked.borrow_mut().replace(go)))
        }

        /// Waits so many milliseconds, or less if the player asks. 0 waits for the player.
        pub async fn pause(&self, ms: i32) {
            let mut either = vec![self.again()];
            if ms > 0 {
                either.push(sleep(ms));
            }
            let _ = race(&either).await;
        }
    }

    /// What `late` settles with.
    pub const LATE: &str = "late";

    /// Settles after so many milliseconds.
    pub fn late(ms: i32) -> Promise {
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
    pub async fn race(all: &[Promise]) -> Result<JsValue, JsValue> {
        JsFuture::from(Promise::race(&all.iter().collect::<Array>())).await
    }

    /// None if it takes longer than that. Then it still goes on, and nobody waits for it.
    pub async fn within(what: &Promise, ms: i32) -> Result<Option<JsValue>, JsValue> {
        let first = race(&[what.clone(), late(ms)]).await?;
        Ok((first != LATE).then_some(first))
    }

    fn sleep(ms: i32) -> Promise {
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

#[cfg(target_arch = "wasm32")]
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
    fn only_a_sure_version_lets_a_file_go_on() {
        let s = |t: &str| Some(t.to_string());
        assert_eq!(version(s("\"a1\""), s("Tue")), s("\"a1\""));
        assert_eq!(version(s("W/\"a1\""), s("Tue")), s("Tue"));
        assert_eq!(version(s("W/\"a1\""), None), None);
    }
}
