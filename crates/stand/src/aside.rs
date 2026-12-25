//! Work that would hold up whoever asks for it, done on threads that do nothing else.

use std::any::Any;
use std::cell::RefCell;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::mpsc::{Sender, channel};
use std::sync::{Arc, LazyLock, Mutex, PoisonError};

use crate::promise::{JsFuture, Promise};
use crate::value::JsValue;

type Said = Result<JsValue, JsValue>;
type Work = Box<dyn FnOnce() + Send>;

/// So many things can be done at once. Reading a hero's picture takes one of them for a while.
const HANDS: usize = 3;

static WORK: LazyLock<Sender<Work>> = LazyLock::new(|| {
    let (to, from) = channel::<Work>();
    let from = Arc::new(Mutex::new(from));
    for i in 0..HANDS {
        let from = from.clone();
        let live = move || {
            loop {
                let next = from.lock().unwrap_or_else(PoisonError::into_inner).recv();
                match next {
                    Ok(work) => work(),
                    Err(_) => return,
                }
            }
        };
        let made = std::thread::Builder::new()
            .name(format!("aside {i}"))
            .stack_size(8 << 20)
            .spawn(live);
        made.expect("the system gives a program its threads");
    }
    to
});

/// A promise that settles once the work is done. `say` runs on this thread again, because values can't leave
/// theirs.
pub(crate) fn promise<T: Send + 'static>(
    work: impl FnOnce() -> T + Send + 'static,
    say: impl FnOnce(T) -> Said + Send + 'static,
) -> Promise {
    let (promise, teller) = Promise::from_elsewhere();
    let whole = move || {
        let made = catch_unwind(AssertUnwindSafe(work));
        teller.tell(move || match made {
            Ok(made) => say(made),
            Err(_) => Err("something broke on the way".into()),
        });
    };
    // Those threads never end, so somebody always hears it.
    let _ = WORK.send(Box::new(whole));
    promise
}

/// Has another thread do it, and waits without holding up this one. Fails only if the work panics.
pub async fn aside<T: Send + 'static>(
    work: impl FnOnce() -> T + Send + 'static,
) -> Result<T, JsValue> {
    let said = JsFuture::from(promise(work, |made| Ok(give(made)))).await?;
    take(&said).ok_or_else(|| "it was taken already".into())
}

/// Something of the program's own among the values, to go to another thread as it is.
pub(crate) struct Gift(pub RefCell<Option<Box<dyn Any + Send>>>);

/// Wraps it, so that it can go with a message without being packed. It goes once, whether the message says
/// that it is given or not.
pub fn give<T: Any + Send>(it: T) -> JsValue {
    JsValue::host(Gift(RefCell::new(Some(Box::new(it)))))
}
/// What was wrapped, if it is one of these and still there.
pub fn take<T: Any>(v: &JsValue) -> Option<T> {
    let gift = v.as_host::<Gift>()?;
    let it = gift.0.take()?;
    match it.downcast() {
        Ok(it) => Some(*it),
        Err(other) => {
            gift.0.replace(Some(other));
            None
        }
    }
}
