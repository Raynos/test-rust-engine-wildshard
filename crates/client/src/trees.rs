//! Pictures of far trees, a trial: `?trees=<file under data>`. `gpu::far_trees` draws them.

use crate::params::Params;
use crate::world::World;
use gpu::far_trees::{FarTrees, File};
use gpu::renderer::Renderer;
use std::cell::RefCell;
use std::rc::Rc;
use wasm_bindgen_futures::spawn_local;

type Inbox = Rc<RefCell<Option<Result<FarTrees, String>>>>;

#[derive(Default)]
pub struct TreesOnCard {
    comes: Option<Inbox>,
    asked: bool,
}

impl TreesOnCard {
    pub fn new_card(&mut self) {
        *self = Self::default();
    }

    /// Before a frame is drawn. Returns what went wrong, once.
    pub fn go(&mut self, r: &mut Renderer, params: &Params, world: Option<&World>) -> Option<String> {
        if let Some(inbox) = &self.comes {
            let news = inbox.borrow_mut().take()?;
            self.comes = None;
            match news {
                Ok(trees) => r.far_trees = Some(trees),
                Err(why) => return Some(format!("no far trees: {why}")),
            }
            if let Some(w) = world {
                w.wear_pictures(r);
            }
        }
        if let Some(why) = r.far_trees.as_ref().and_then(|t| t.refused.take()) {
            return Some(why);
        }
        let name = params.trees.as_ref().filter(|_| !self.asked)?;
        self.asked = true;
        let (url, at) = (format!("./data/{name}"), params.trees_at);
        let needs = FarTrees::needs(&r.gpu, &r.pools);
        let inbox = Inbox::default();
        let there = inbox.clone();
        spawn_local(async move {
            let file = crate::hero::fetch(&url, true).await.and_then(File::read);
            let made = match file {
                Ok(file) => FarTrees::new(needs, file, at).await,
                Err(e) => Err(e),
            };
            *there.borrow_mut() = Some(made);
        });
        self.comes = Some(inbox);
        None
    }
}
