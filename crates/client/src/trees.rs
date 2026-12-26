//! Pictures of far trees, `name.trees` beside `name.wsworld`: they come once somebody can fly, and until then the trees
//! themselves are drawn at every distance. A world without that file has none. `gpu::far_trees` draws them.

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

    /// Before a frame is drawn. `begun`: the first view is there. It doesn't wait for a world at rest, which who flies on and on
    /// never sees. Returns what went wrong, once.
    pub fn go(&mut self, r: &mut Renderer, params: &Params, world: Option<&World>, begun: bool, dt: f32) -> Option<String> {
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
        if let Some(trees) = &mut r.far_trees {
            trees.show(dt);
        }
        if let Some(why) = r.far_trees.as_ref().and_then(|t| t.refused.take()) {
            return Some(why);
        }
        if self.asked || params.trees.as_deref() == Some("0") || !begun {
            return None;
        }
        // A page of one zone alone takes that one's own list.
        let name = params.world.as_ref().or(match &params.zones[..] {
            [one] => Some(one),
            _ => None,
        });
        let (url, chosen) = match &params.trees {
            Some(name) => (format!("./data/{name}.trees"), true),
            None => {
                let name = name?;
                (params.beside(name, "trees"), false)
            }
        };
        self.asked = true;
        let at = params.trees_at;
        let needs = FarTrees::needs(&r.gpu, &r.pools);
        let inbox = Inbox::default();
        let there = inbox.clone();
        spawn_local(async move {
            let made = match crate::hero::fetch(&url, false).await {
                Ok(file) => match File::read(file) {
                    Ok(file) => FarTrees::new(needs, file, at).await,
                    Err(e) => Err(e),
                },
                Err(_) if !chosen => return,   // this world has none
                Err(e) => Err(e),
            };
            *there.borrow_mut() = Some(made);
        });
        self.comes = Some(inbox);
        None
    }
}
