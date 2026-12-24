//! Promises, and Rust futures that wait for them on the same thread.

use std::cell::RefCell;
use std::pin::Pin;
use std::rc::Rc;
use std::sync::Arc;
use std::task::{Context, Poll, Waker};

use crate::thread::{self, Inbox, Mail};
use crate::value::{Array, Function, JsValue, Object, sort};

type Said = Result<JsValue, JsValue>;
type Then = Box<dyn FnOnce(Said)>;

enum State {
    /// What waits for it.
    Open(Vec<Then>),
    Settled(Said),
}
struct Cell(RefCell<State>);

sort!(Promise: Object, |v| v.as_host::<Cell>().is_some());

pub(crate) fn field(v: &JsValue, name: &str) -> Option<JsValue> {
    v.as_host::<Cell>()?;
    (name == "then").then(|| {
        JsValue::call(|this, with| {
            let on = |i: usize| with.get(i).filter(|f| f.is_function()).cloned();
            let this = Promise::from(this.clone());
            Ok(this.then_either(on(0), on(1)).into())
        })
    })
}

impl Promise {
    fn open() -> Promise {
        JsValue::host(Cell(RefCell::new(State::Open(Vec::new())))).into()
    }
    fn cell(&self) -> &Cell {
        crate::value::inner(self).as_host().expect("a promise")
    }

    /// Settles it once. With another promise, it does as that one does.
    fn settle(&self, said: Said) {
        if let Ok(v) = &said
            && v.as_host::<Cell>().is_some()
        {
            let to = self.clone();
            return Promise::from(v.clone()).when(move |said| to.settle(said));
        }
        let mut state = self.cell().0.borrow_mut();
        let State::Open(waiting) = &mut *state else {
            return;
        };
        let waiting = std::mem::take(waiting);
        *state = State::Settled(said.clone());
        drop(state);
        for then in waiting {
            let said = said.clone();
            thread::soon(move || then(said));
        }
    }

    /// Calls this soon after it is settled, never at once.
    pub(crate) fn when(&self, then: impl FnOnce(Said) + 'static) {
        match &mut *self.cell().0.borrow_mut() {
            State::Open(waiting) => waiting.push(Box::new(then)),
            State::Settled(said) => {
                let said = said.clone();
                thread::soon(move || then(said));
            }
        }
    }

    fn then_either(&self, good: Option<JsValue>, bad: Option<JsValue>) -> Promise {
        let next = Promise::open();
        let to = next.clone();
        self.when(move |said| {
            let (f, with) = match &said {
                Ok(v) => (good, v),
                Err(e) => (bad, e),
            };
            to.settle(match f {
                Some(f) => Function::from(f).call1(&JsValue::UNDEFINED, with),
                None => said,
            });
        });
        next
    }

    pub fn new(f: &mut dyn FnMut(Function, Function)) -> Promise {
        let new = Promise::open();
        let (yes, no) = (new.clone(), new.clone());
        let first = |with: &[JsValue]| with.first().cloned().unwrap_or_default();
        f(
            JsValue::call(move |_, with| {
                yes.settle(Ok(first(with)));
                Ok(JsValue::UNDEFINED)
            })
            .into(),
            JsValue::call(move |_, with| {
                no.settle(Err(first(with)));
                Ok(JsValue::UNDEFINED)
            })
            .into(),
        );
        new
    }

    pub(crate) fn done(said: Said) -> Promise {
        JsValue::host(Cell(RefCell::new(State::Settled(said)))).into()
    }
    pub fn resolve(v: &JsValue) -> Promise {
        Promise::done(Ok(v.clone()))
    }
    pub fn reject(e: &JsValue) -> Promise {
        Promise::done(Err(e.clone()))
    }

    /// One that another thread settles.
    pub(crate) fn from_elsewhere() -> (Promise, Teller) {
        let new = Promise::open();
        let to = new.clone();
        let ticket = thread::await_from_elsewhere(move |said| to.settle(said));
        let inbox = thread::inbox();
        (new, Teller { ticket, inbox })
    }

    fn as_promise(v: JsValue) -> Promise {
        match v.as_host::<Cell>() {
            Some(_) => v.into(),
            None => Promise::done(Ok(v)),
        }
    }
    /// A list of what all settle with, or what the first failed with.
    pub fn all(list: &JsValue) -> Promise {
        let all: Vec<JsValue> = Array::from(list.clone()).to_vec();
        let new = Promise::open();
        if all.is_empty() {
            return Promise::done(Ok(Array::new().into()));
        }
        let said = Rc::new(RefCell::new((
            vec![JsValue::UNDEFINED; all.len()],
            all.len(),
        )));
        for (i, v) in all.into_iter().enumerate() {
            let (to, all) = (new.clone(), said.clone());
            Self::as_promise(v).when(move |said| match said {
                Err(e) => to.settle(Err(e)),
                Ok(v) => {
                    let mut all = all.borrow_mut();
                    all.0[i] = v;
                    all.1 -= 1;
                    if all.1 == 0 {
                        let list: Array = all.0.iter().collect();
                        to.settle(Ok(list.into()));
                    }
                }
            });
        }
        new
    }
    /// As the first that settles.
    pub fn race(list: &JsValue) -> Promise {
        let new = Promise::open();
        for v in Array::from(list.clone()).iter() {
            let to = new.clone();
            Self::as_promise(v).when(move |said| to.settle(said));
        }
        new
    }
}

/// Settles a promise of another thread, from wherever it is.
pub(crate) struct Teller {
    ticket: u64,
    inbox: Arc<Inbox>,
}
impl Teller {
    /// `make` runs on the promise's own thread, because values can't leave theirs.
    pub fn tell(self, make: impl FnOnce() -> Said + Send + 'static) {
        self.inbox.put(Mail::Settle(self.ticket, Box::new(make)));
    }
}

type Heard = Rc<RefCell<(Option<Said>, Option<Waker>)>>;

/// Waits for a promise.
pub struct JsFuture(Heard);

impl From<Promise> for JsFuture {
    fn from(p: Promise) -> JsFuture {
        let heard: Heard = Rc::default();
        let to = heard.clone();
        p.when(move |said| {
            let mut to = to.borrow_mut();
            to.0 = Some(said);
            if let Some(w) = to.1.take() {
                w.wake();
            }
        });
        JsFuture(heard)
    }
}
impl Future for JsFuture {
    type Output = Said;
    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Said> {
        let mut heard = self.0.borrow_mut();
        match heard.0.take() {
            Some(said) => Poll::Ready(said),
            None => {
                heard.1 = Some(cx.waker().clone());
                Poll::Pending
            }
        }
    }
}

/// Runs it on this thread, beside everything else.
pub fn spawn_local(f: impl Future<Output = ()> + 'static) {
    thread::run(Box::pin(f));
}

pub fn future_to_promise(f: impl Future<Output = Said> + 'static) -> Promise {
    let new = Promise::open();
    let to = new.clone();
    spawn_local(async move { to.settle(f.await) });
    new
}
