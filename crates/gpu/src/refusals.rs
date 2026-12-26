//! Pipelines that the browser didn't make. Whoever asked for one goes on without it: a zone's shader stays as baked, the trees stay
//! trees. So nobody sees that something is missing, and whoever measures measures the wrong thing. All that make pipelines after the
//! start tell it here, and the client asks once a frame: see its `refused.rs`. What the engine can't start without ends the start itself.

use std::cell::RefCell;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Refusal {
    pub name: String,
    /// In the browser's own words.
    pub why: String,
    /// The shader or what it is given is wrong, and stays so. Otherwise the browser says "internal": then the card may just have gone away.
    pub wrong: bool,
}

thread_local! {
    static ALL: RefCell<Vec<Refusal>> = const { RefCell::new(Vec::new()) };
}

/// `reason`: what `GPUPipelineError.reason` says, if the browser gives one.
pub fn tell(name: impl Into<String>, reason: Option<&str>, why: impl Into<String>) {
    let new = Refusal { name: name.into(), why: why.into(), wrong: reason != Some("internal") };
    ALL.with_borrow_mut(|all| all.push(new));
}

/// All since the last time.
pub fn take() -> Vec<Refusal> {
    ALL.with_borrow_mut(std::mem::take)
}

/// A group of a zone's shaders by the names of its functions, since it has no other.
pub fn group_name(code: &str) -> String {
    let parts = code.split("fn surface_").skip(1);
    let names: Vec<&str> = parts.filter_map(|p| p.split_once('(')).map(|(name, _)| name).collect();
    match &names[..] {
        [] => "the engine's own look".into(),
        names => format!("shaders {}", names.join(", ")),
    }
}

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) fn tell_error(name: impl Into<String>, e: &wasm_bindgen::JsValue) {
    let reason = crate::js::get(e, "reason").as_string();
    tell(name, reason.as_deref(), crate::js::message(e));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_refusal_is_told_once_and_a_card_that_went_away_is_another_thing() {
        tell("far trees", Some("validation"), "not in the binding visibility");
        tell("hero", Some("internal"), "the instance no longer exists");
        tell("names", None, "no reason given");
        let all = take();
        assert_eq!(all.iter().map(|r| r.wrong).collect::<Vec<_>>(), [true, false, true]);
        assert_eq!((&all[0].name[..], &all[0].why[..]), ("far trees", "not in the binding visibility"));
        assert!(take().is_empty());
    }

    #[test]
    fn a_group_is_called_by_its_functions() {
        assert_eq!(group_name("fn surface_leaf(p: PixelIn) {}\nfn surface_bark(p: PixelIn) {}"), "shaders leaf, bark");
        assert_eq!(group_name("fn fs() {}"), "the engine's own look");
    }
}
