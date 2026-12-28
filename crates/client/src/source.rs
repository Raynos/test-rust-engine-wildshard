//! The worker that supplies shader text. Today it makes the text up; later it will be the
//! one that downloads and unpacks. Either way the drawing worker only ever receives
//! finished text.

use gpu::js::{get, obj};
use gpu::wgsl::{self, Alpha};
use js_sys::Array;
use wasm_bindgen::prelude::*;
use web_sys::{DedicatedWorkerGlobalScope, MessageEvent};

use crate::shadergen;

/// What a source worker is asked to make.
pub struct Recipe {
    pub shaders: u32,
    pub ops: u32,
}

impl Recipe {
    pub fn to_js(&self) -> JsValue {
        [self.shaders, self.ops].into_iter().map(JsValue::from).collect::<Array>().into()
    }

    fn from_js(v: &JsValue) -> Recipe {
        let a: &Array = v.unchecked_ref();
        let n = |i| a.get(i).as_f64().unwrap_or(0.0) as u32;
        Recipe {
            shaders: n(0),
            ops: n(1),
        }
    }

    fn group(&self, index: u32) -> String {
        let seed = 1000u32.wrapping_add(index.wrapping_mul(7919));
        let shaders = shadergen::group(seed, self.shaders as usize, self.ops as usize);
        wgsl::group(&shaders, Alpha::Solid)
    }
}

/// Answers each message, a number of groups to make, with that many
/// `[index, hash high, hash low, text]` messages.
pub fn start(data: &JsValue) {
    let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
    let recipe = Recipe::from_js(&get(data, "recipe"));
    let mut next = 0;
    let out = scope.clone();
    let on_message = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        for _ in 0..e.data().as_f64().unwrap_or(0.0) as u32 {
            let code = recipe.group(next);
            let hash = wgsl::content_hash(&code);
            let message = Array::of4(
                &next.into(),
                &((hash >> 32) as u32).into(),
                &(hash as u32).into(),
                &code.into(),
            );
            let _ = out.post_message(&message);
            next += 1;
        }
    });
    scope.set_onmessage(Some(on_message.as_ref().unchecked_ref()));
    on_message.forget(); // lives as long as the worker
    let _ = scope.post_message(&obj(&[("ready", true.into())]));
}
