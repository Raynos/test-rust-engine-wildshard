//! For tests.

/// A folder for one test, gone when it ends, also when it fails.
pub struct Temp(pub std::path::PathBuf);

impl Temp {
    pub fn new(name: &str) -> Temp {
        let name = format!("wildshard-{name}-{}", std::process::id());
        Temp(std::env::temp_dir().join(name))
    }
}

impl Drop for Temp {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn it_is_gone_after_a_failure_too() {
    let name = "gone";
    let folder = Temp::new(name).0.clone();
    let failed = std::panic::catch_unwind(|| {
        let temp = Temp::new(name);
        std::fs::create_dir_all(temp.0.join("within")).unwrap();
        assert!(!temp.0.exists(), "on purpose");
    });
    assert!(failed.is_err() && !folder.exists());
}
