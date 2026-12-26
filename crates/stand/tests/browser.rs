//! What the engine counts on in a browser, checked on the stand-in. None of this needs a graphics card.

use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::sync::Once;
use std::time::{Duration, Instant};

use stand::prelude::*;
use stand::*;

fn obj(fields: &[(&str, JsValue)]) -> JsValue {
    let o = Object::new();
    for (k, v) in fields {
        Reflect::set(&o, &(*k).into(), v).unwrap();
    }
    o.into()
}
fn get(v: &JsValue, name: &str) -> JsValue {
    Reflect::get(v, &name.into()).unwrap_or_default()
}

/// Runs this thread's loop until that is so, or fails.
fn until(is: impl Fn() -> bool) {
    let end = Instant::now() + Duration::from_secs(10);
    while !is() {
        assert!(Instant::now() < end, "it never came");
        stand::pump();
        std::thread::sleep(Duration::from_micros(200));
    }
}
/// What a future ends with.
fn wait<T: 'static>(f: impl Future<Output = T> + 'static) -> T {
    let out = Rc::new(RefCell::new(None));
    let to = out.clone();
    spawn_local(async move { *to.borrow_mut() = Some(f.await) });
    let o = out.clone();
    until(move || o.borrow().is_some());
    out.take().unwrap()
}
fn heard(set: impl FnOnce(&Function)) -> Rc<RefCell<Vec<JsValue>>> {
    let all: Rc<RefCell<Vec<JsValue>>> = Rc::default();
    let to = all.clone();
    let f = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        to.borrow_mut().push(e.data());
    });
    set(f.as_ref().unchecked_ref());
    all
}

#[test]
fn promises_settle_once_and_in_order() {
    let said = wait(async {
        let first = Promise::new(&mut |yes, no| {
            yes.call1(&JsValue::NULL, &1.into()).unwrap();
            yes.call1(&JsValue::NULL, &2.into()).unwrap();
            no.call1(&JsValue::NULL, &3.into()).unwrap();
        });
        let all = [first, Promise::resolve(&"b".into())];
        JsFuture::from(Promise::all(&all.iter().collect::<Array>())).await
    });
    let all: Array = said.unwrap().unchecked_into();
    assert_eq!((all.get(0), all.get(1)), (1.into(), "b".into()));

    let bad = wait(async {
        let all = [Promise::reject(&"no".into()), Promise::resolve(&1.into())];
        JsFuture::from(Promise::race(&all.iter().collect::<Array>())).await
    });
    assert_eq!(bad.unwrap_err(), "no");
    // A promise that settles with another does as that one.
    let through = wait(async {
        JsFuture::from(future_to_promise(async {
            Ok(Promise::resolve(&7.into()).into())
        }))
        .await
    });
    assert_eq!(through.unwrap(), 7.0);
}

#[test]
fn timers_come_in_their_order() {
    let scope: DedicatedWorkerGlobalScope = global().unchecked_into();
    let said = Rc::new(RefCell::new(Vec::new()));
    for ms in [30, 10, 20] {
        let to = said.clone();
        let f = Closure::<dyn FnMut()>::new(move || to.borrow_mut().push(ms));
        scope
            .set_timeout_with_callback_and_timeout_and_arguments_0(f.as_ref().unchecked_ref(), ms)
            .unwrap();
    }
    let s = said.clone();
    until(move || s.borrow().len() == 3);
    assert_eq!(*said.borrow(), [10, 20, 30]);
}

/// Sends back what it gets, and what its buffer weighs.
fn echo(first: JsValue) -> std::pin::Pin<Box<dyn Future<Output = ()>>> {
    Box::pin(async move {
        let scope: DedicatedWorkerGlobalScope = global().unchecked_into();
        scope.post_message(&first).unwrap();
        let own = scope.clone();
        let f = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
            if e.data() == "break" {
                panic!("as asked");
            }
            own.post_message(&e.data()).unwrap();
        });
        scope.set_onmessage(Some(f.as_ref().unchecked_ref()));
        f.forget();
    })
}

#[test]
fn messages_are_copied_and_transferred_ones_move() {
    let worker = spawn("echo", echo).unwrap();
    let back = heard(|f| worker.set_onmessage(Some(f)));
    let (kept, given) = (
        Uint8Array::from(&[1u8, 2, 3][..]),
        Uint8Array::from(&[4u8, 5, 6, 7][..]),
    );
    let message = obj(&[
        ("kept", (&kept).into()),
        ("given", given.subarray(1, 4).into()),
        ("text", "hello".into()),
        ("none", JsValue::NULL),
        ("list", Array::of2(&1.5.into(), &true.into()).into()),
    ]);
    let give = Array::of1(&given.buffer());
    worker.post_message_with_transfer(&message, &give).unwrap();
    // More that comes before the worker listens isn't lost.
    for i in 0..100 {
        worker.post_message(&i.into()).unwrap();
    }
    assert_eq!(
        (kept.length(), given.length()),
        (3, 0),
        "one was given away"
    );
    let b = back.clone();
    until(move || b.borrow().len() == 101);
    let back = back.borrow();
    let bytes = |name| get(&back[0], name).unchecked_into::<Uint8Array>().to_vec();
    assert_eq!(bytes("kept"), [1, 2, 3]);
    assert_eq!(bytes("given"), [5, 6, 7]);
    assert_eq!(get(&back[0], "text"), "hello");
    assert!(get(&back[0], "none").is_null());
    assert!((0..100).all(|i| back[i as usize + 1] == f64::from(i)));
    // A function can't be sent.
    let f = Closure::<dyn FnMut()>::new(|| {});
    assert!(worker.post_message(f.as_ref()).is_err());
}

#[test]
fn whoever_started_a_worker_hears_that_it_broke() {
    let worker = spawn("echo", echo).unwrap();
    let why = Rc::new(RefCell::new(None));
    let to = why.clone();
    let f = Closure::<dyn FnMut(JsValue)>::new(move |e: JsValue| {
        *to.borrow_mut() = get(&e, "message").as_string();
    });
    worker.set_onerror(Some(f.as_ref().unchecked_ref()));
    let _all = heard(|f| worker.set_onmessage(Some(f)));
    worker.post_message(&1.into()).unwrap();
    worker.post_message(&"break".into()).unwrap();
    let w = why.clone();
    until(move || w.borrow().is_some());
    assert_eq!(why.take().as_deref(), Some("as asked"));
}

/// Gets a port in its first message, and talks through that.
fn through_port(first: JsValue) -> std::pin::Pin<Box<dyn Future<Output = ()>>> {
    Box::pin(async move {
        let port: MessagePort = get(&first, "port").dyn_into().unwrap();
        let own = port.clone();
        let f = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
            let n = e.data().as_f64().unwrap();
            own.post_message(&(n * 2.0).into()).unwrap();
        });
        port.set_onmessage(Some(f.as_ref().unchecked_ref()));
        f.forget();
    })
}

#[test]
fn a_port_goes_to_another_thread_with_what_waits_in_it() {
    let both = MessageChannel::new().unwrap();
    both.port1().post_message(&1.into()).unwrap();
    both.port1().post_message(&2.into()).unwrap();
    let worker = spawn("port", through_port).unwrap();
    let port = both.port2();
    let message = obj(&[("port", (&port).into())]);
    assert!(worker.post_message(&message).is_err(), "it has to be given");
    worker
        .post_message_with_transfer(&message, &Array::of1(&port))
        .unwrap();
    both.port1().post_message(&3.into()).unwrap();
    let back = heard(|f| both.port1().set_onmessage(Some(f)));
    let b = back.clone();
    until(move || b.borrow().len() == 3);
    let back: Vec<_> = back.borrow().iter().map(|v| v.as_f64().unwrap()).collect();
    assert_eq!(back, [2.0, 4.0, 6.0]);
}

/// Gives a list of its own away for every number it is told.
fn gives(first: JsValue) -> std::pin::Pin<Box<dyn Future<Output = ()>>> {
    Box::pin(async move {
        let n = first.as_f64().unwrap() as u32;
        let me: DedicatedWorkerGlobalScope = global().unchecked_into();
        for n in 0..n {
            me.post_message(&Array::of2(&n.into(), &give(vec![n; 3])).into())
                .unwrap();
        }
    })
}

#[test]
fn a_gift_goes_between_threads_as_it_is_and_once() {
    let worker = spawn("gives", gives).unwrap();
    let all = heard(|f| worker.set_onmessage(Some(f)));
    worker.post_message(&20.into()).unwrap();
    let a = all.clone();
    until(move || a.borrow().len() == 20);
    for (n, v) in all.borrow().iter().enumerate() {
        let v: &Array = v.unchecked_ref();
        assert_eq!(v.get(0), JsValue::from(n as u32));
        assert_eq!(take::<String>(&v.get(1)), None, "it is something else");
        assert_eq!(take(&v.get(1)), Some(vec![n as u32; 3]));
        assert_eq!(take::<Vec<u32>>(&v.get(1)), None);
    }
}

#[test]
fn work_done_aside_holds_up_nobody() {
    let here = std::thread::current().id();
    let ticks = Rc::new(Cell::new(0));
    let done = Rc::new(Cell::new(false));
    let (t, d) = (ticks.clone(), done.clone());
    spawn_local(async move {
        while !d.get() {
            t.set(t.get() + 1);
            JsFuture::from(Promise::resolve(&JsValue::NULL))
                .await
                .unwrap();
            let soon = aside(|| std::thread::sleep(Duration::from_millis(1)));
            soon.await.unwrap();
        }
    });
    let there = wait(aside(|| {
        std::thread::sleep(Duration::from_millis(100));
        std::thread::current().id()
    }));
    done.set(true);
    assert_ne!(there.unwrap(), here);
    assert!(ticks.get() > 3, "{}", ticks.get());
    let broke = wait(aside(|| -> u32 { panic!("as asked") }));
    assert!(broke.is_err());
    assert_eq!(wait(aside(|| 5)).unwrap(), 5, "the others go on");
}

/// Adds 1 to a shared word whenever the one before it changes, a hundred times.
fn counts(first: JsValue) -> std::pin::Pin<Box<dyn Future<Output = ()>>> {
    Box::pin(async move {
        let words = Int32Array::new(&get(&first, "memory"));
        for n in 0..100 {
            while Atomics::load(&words, 0).unwrap() == n {
                let said = Atomics::wait_async(&words, 0, n).unwrap();
                if let Ok(until) = get(&said, "value").dyn_into::<Promise>() {
                    JsFuture::from(until).await.unwrap();
                }
            }
            Atomics::add(&words, 1, 1).unwrap();
            Atomics::notify(&words, 1).unwrap();
        }
    })
}

#[test]
fn threads_wake_each_other_through_shared_memory() {
    let memory = SharedArrayBuffer::new(16);
    let worker = spawn("counts", counts).unwrap();
    worker
        .post_message(&obj(&[("memory", (&memory).into())]))
        .unwrap();
    let words = Int32Array::new(&memory);
    let w = words.clone();
    wait(async move {
        for n in 0..100 {
            Atomics::add(&w, 0, 1).unwrap();
            Atomics::notify(&w, 0).unwrap();
            while Atomics::load(&w, 1).unwrap() == n {
                let said = Atomics::wait_async(&w, 1, n).unwrap();
                if let Ok(until) = get(&said, "value").dyn_into::<Promise>() {
                    JsFuture::from(until).await.unwrap();
                }
            }
        }
    });
    assert_eq!(Atomics::load(&words, 1), Ok(100));
    let floats = Float64Array::new(&memory);
    floats.set_index(1, 0.1);
    assert_eq!((floats.length(), floats.get_index(1)), (2, 0.1));
}

/// Both folders are the whole program's, so all tests share them.
fn folders() -> std::path::PathBuf {
    static ONCE: Once = Once::new();
    let here = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("stand");
    ONCE.call_once(|| {
        let _ = std::fs::remove_dir_all(&here);
        std::fs::create_dir_all(here.join("data")).unwrap();
        let bytes: Vec<u8> = (0..700_000u32).map(|i| (i % 251) as u8).collect();
        std::fs::write(here.join("data/some"), bytes).unwrap();
        std::fs::write(here.join("secret"), "x").unwrap();
        use_folders(here.join("data"), Some(here.join("store")));
    });
    here
}

/// Status, `content-range` and the bytes.
fn load(url: &'static str, headers: &[(&str, JsValue)]) -> (u16, Option<String>, Vec<u8>) {
    let ask = obj(&[("headers", obj(headers))]);
    wait(async move {
        let scope: DedicatedWorkerGlobalScope = global().unchecked_into();
        let r = JsFuture::from(scope.fetch_with_str_and_init(url, ask.unchecked_ref())).await;
        let r: Response = r.unwrap().unchecked_into();
        let mut all = Vec::new();
        if let Some(body) = r.body() {
            let reader: ReadableStreamDefaultReader = body.get_reader().unchecked_into();
            loop {
                let part = JsFuture::from(reader.read()).await.unwrap();
                let Ok(bytes) = get(&part, "value").dyn_into::<Uint8Array>() else {
                    assert!(get(&part, "done").is_truthy());
                    break;
                };
                all.extend(bytes.to_vec());
            }
        }
        let range = r.headers().get("Content-Range").unwrap();
        (r.status(), range, all)
    })
}

#[test]
fn files_come_whole_and_in_parts() {
    folders();
    let (status, range, all) = load("./data/some", &[]);
    assert_eq!((status, range, all.len()), (200, None, 700_000));
    let (status, range, part) = load("./data/some", &[("Range", "bytes=300-1299".into())]);
    assert_eq!(status, 206);
    assert_eq!(range.as_deref(), Some("bytes 300-1299/700000"));
    assert_eq!(part, all[300..1300]);
    let (_, _, rest) = load("./data/some", &[("Range", "bytes=699990-".into())]);
    assert_eq!(rest, all[699_990..]);
    // Another version comes whole.
    let old = [
        ("Range", "bytes=5-".into()),
        ("If-Range", "\"other\"".into()),
    ];
    assert_eq!(load("./data/some", &old).0, 200);
    let past = [("Range", "bytes=700000-".into())];
    let (status, range, _) = load("./data/some", &past);
    assert_eq!((status, range.as_deref()), (416, Some("bytes */700000")));
    assert_eq!(load("./data/nothing", &[]).0, 404);
    assert_eq!(load("./data/../secret", &[]).0, 404, "only what is inside");
}

#[test]
fn the_store_keeps_files_and_keeps_others_out() {
    folders();
    async fn open(mode: &str) -> Result<FileSystemSyncAccessHandle, JsValue> {
        let navigator = get(&global(), "navigator");
        let store: StorageManager = get(&navigator, "storage").dyn_into()?;
        let top: FileSystemDirectoryHandle = JsFuture::from(store.get_directory())
            .await?
            .unchecked_into();
        let how = FileSystemGetFileOptions::new();
        how.set_create(true);
        let file = JsFuture::from(top.get_file_handle_with_options("one", &how)).await?;
        let file: FileSystemFileHandle = file.unchecked_into();
        let how = obj(&[("mode", mode.into())]);
        let opened = file.create_sync_access_handle_with_options(how.unchecked_ref());
        Ok(JsFuture::from(opened).await?.unchecked_into())
    }
    wait(async {
        let one = open("readwrite").await.unwrap();
        assert!(open("readwrite").await.is_err(), "somebody has it");
        let how = FileSystemReadWriteOptions::new();
        how.set_at(1000.0);
        one.truncate_with_u32(0).unwrap();
        one.write_with_u8_array_and_options(b"abc", &how).unwrap();
        one.flush().unwrap();
        one.close();
        assert!(one.get_size().is_err(), "closed");
        let again = open("read-only").await.unwrap();
        assert_eq!(again.get_size().unwrap(), 1003.0);
        let mut out = [0; 5];
        how.set_at(999.0);
        let n = again.read_with_u8_array_and_options(&mut out, &how);
        assert_eq!((n.unwrap(), &out[..4]), (4.0, &b"\0abc"[..]));
    });
}

#[test]
fn a_frame_comes_once_for_each_time_it_is_asked_for() {
    let scope: DedicatedWorkerGlobalScope = global().unchecked_into();
    let times = Rc::new(Cell::new(0));
    let t = times.clone();
    let f = Closure::<dyn FnMut(f64)>::new(move |at: f64| {
        assert!(at > 0.0);
        t.set(t.get() + 1);
    });
    scope
        .request_animation_frame(f.as_ref().unchecked_ref())
        .unwrap();
    let t = times.clone();
    until(move || t.get() == 1);
    std::thread::sleep(Duration::from_millis(40));
    stand::pump();
    assert_eq!(times.get(), 1);
}
