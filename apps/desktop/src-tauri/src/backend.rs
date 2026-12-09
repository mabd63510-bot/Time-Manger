//! Backend sidecar lifecycle: random free loopback port, start, identity check, session token, stop.
use crate::winutil::{self, Job, CREATE_SUSPENDED};
use std::io;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tauri::Manager;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const STARTUP_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum State {
    Starting,
    Ready,
    Failed,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

pub struct Backend {
    pub port: u16,
    data_dir: PathBuf,
    /// Session token. Held in memory only; never logged, never passed to the web page.
    token: Mutex<Option<String>>,
    state: Mutex<State>,
    cv: Condvar,
    child: Mutex<Option<Child>>,
    /// Kill-on-close job holding the sidecar and its descendants.
    job: Mutex<Option<Job>>,
}

fn free_port() -> io::Result<u16> {
    // Bind to port 0 on loopback, read the port the OS chose, release it for the backend.
    // The race after release is closed by the listener-owner check in `wait_until_ready`.
    let l = std::net::TcpListener::bind(("127.0.0.1", 0))?;
    Ok(l.local_addr()?.port())
}

fn data_dir() -> PathBuf {
    // TM_DATA_DIR is the one supported override (tests, portable use); it is passed on explicitly.
    if let Some(d) = std::env::var_os("TM_DATA_DIR") {
        return PathBuf::from(d);
    }
    let base = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(|| {
        PathBuf::from(std::env::var_os("USERPROFILE").unwrap_or_default()).join("AppData").join("Local")
    });
    base.join("TimeManger")
}

/// Environment the sidecar must NOT inherit: every `TM_*` setting (they can switch security
/// features off, for example `TM_ENFORCE_ACL=false`) and Python search-path overrides.
pub fn inherited_vars_to_remove(vars: impl Iterator<Item = String>) -> Vec<String> {
    vars.filter(|k| {
        let u = k.to_ascii_uppercase();
        u.starts_with("TM_") || ["PYTHONPATH", "PYTHONHOME", "PYTHONSTARTUP", "PYTHONUSERBASE"].contains(&u.as_str())
    })
    .collect()
}

/// Variables the shell sets explicitly (the complete reviewed list).
pub fn sidecar_env(port: u16, data_dir: &Path) -> Vec<(&'static str, String)> {
    vec![
        ("TM_PORT", port.to_string()),
        ("TM_DATA_DIR", data_dir.to_string_lossy().into_owned()),
        ("TM_ENFORCE_ACL", "true".into()),
        // The page's origin is tm.localhost; the Rust proxy announces it as the forwarded host.
        ("TM_ALLOWED_ORIGINS", crate::ORIGIN.into()),
        ("TM_ALLOWED_FORWARDED_HOSTS", "tm.localhost".into()),
        // Local assistant: loopback-only Ollama and local whisper.cpp speech-to-text.
        ("TM_AI_PROVIDER", "ollama".into()),
        ("TM_STT_PROVIDER", "whisper_cpp".into()),
        ("PYTHONUNBUFFERED", "1".into()),
    ]
}

/// Deletes a stale token file so that only a token written by the new backend can be accepted.
pub fn remove_stale_token(path: &Path) -> io::Result<()> {
    match std::fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e),
    }
}

/// URL-safe base64 only; also prevents header injection through a tampered file.
pub fn valid_token(t: &str) -> bool {
    t.len() >= 32 && t.len() <= 128 && t.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
}

impl Backend {
    pub fn start(app: &tauri::AppHandle) -> Result<Arc<Backend>, Box<dyn std::error::Error>> {
        let port = free_port()?;
        let data_dir = data_dir();
        // A leftover token from an earlier run must never be accepted (fail closed if undeletable).
        remove_stale_token(&data_dir.join("session-token"))?;

        let bundled = app
            .path()
            .resource_dir()
            .ok()
            .map(|d| d.join("sidecar").join("time-manger-api.exe"))
            .filter(|p| p.exists());
        let mut cmd = match bundled {
            Some(exe) => {
                let mut c = Command::new(&exe);
                c.current_dir(exe.parent().unwrap_or(Path::new(".")));
                c
            }
            None if cfg!(debug_assertions) => {
                // Dev mode (no bundled sidecar): run the backend from the repo with uv.
                let dir = std::env::var_os("TM_DESKTOP_BACKEND_DIR")
                    .map(PathBuf::from)
                    .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../backend"));
                let mut c = Command::new("uv");
                c.args(["run", "--directory"]).arg(dir).args(["python", "run.py"]);
                c
            }
            None => return Err("backend sidecar is missing from the installation".into()),
        };
        for k in inherited_vars_to_remove(std::env::vars().map(|(k, _)| k)) {
            cmd.env_remove(k);
        }
        for (k, v) in sidecar_env(port, &data_dir) {
            cmd.env(k, v);
        }
        cmd.stdin(Stdio::null())
            .stdout(Stdio::null()) // nothing from the backend is shown or stored by the shell
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW | CREATE_SUSPENDED);

        // Suspended spawn, assign to a kill-on-close job, then resume: no window in which the
        // backend runs outside the job.
        let job = Job::new_kill_on_close()?;
        let mut child = cmd.spawn()?;
        job.adopt_and_resume(&mut child)?;

        let b = Arc::new(Backend {
            port,
            data_dir,
            token: Mutex::new(None),
            state: Mutex::new(State::Starting),
            cv: Condvar::new(),
            child: Mutex::new(Some(child)),
            job: Mutex::new(Some(job)),
        });
        let watcher = b.clone();
        std::thread::spawn(move || watcher.wait_until_ready());
        Ok(b)
    }

    fn set_state(&self, s: State) {
        *lock(&self.state) = s;
        self.cv.notify_all();
    }

    /// True when every IPv4 listener on our port belongs to the sidecar job (child or descendant).
    fn listener_is_ours(&self) -> bool {
        let pids = winutil::listener_pids(self.port);
        let job = lock(&self.job);
        match job.as_ref() {
            Some(j) => !pids.is_empty() && pids.iter().all(|p| j.contains_pid(*p)),
            None => false,
        }
    }

    fn wait_until_ready(&self) {
        let deadline = Instant::now() + STARTUP_TIMEOUT;
        while Instant::now() < deadline {
            if !self.is_alive() {
                break; // backend exited (for example it refused to start)
            }
            if let Ok((200, _, _)) = crate::proxy::roundtrip(self.port, "GET", "/api/v1/health", &[], &[]) {
                // Identity check before any token is read or sent: someone else may hold the port.
                if !self.listener_is_ours() {
                    self.stop(); // fail closed
                    break;
                }
                // The token file is written during startup, before the server accepts requests;
                // the stale one was deleted before spawn, so what is read now is the new one.
                if self.reload_token() {
                    self.set_state(State::Ready);
                    return;
                }
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        self.stop();
        self.set_state(State::Failed);
    }

    /// False once the sidecar process has exited or was stopped.
    pub fn is_alive(&self) -> bool {
        match lock(&self.child).as_mut() {
            Some(c) => matches!(c.try_wait(), Ok(None)),
            None => false,
        }
    }

    /// Re-read `<data dir>/session-token` (it changes at every backend start). Returns success.
    pub fn reload_token(&self) -> bool {
        let Ok(raw) = std::fs::read_to_string(self.data_dir.join("session-token")) else { return false };
        let t = raw.trim().to_string();
        if valid_token(&t) {
            *lock(&self.token) = Some(t);
            true
        } else {
            false
        }
    }

    pub fn token(&self) -> Option<String> {
        lock(&self.token).clone()
    }

    /// Blocks until the backend passed its checks (or failed / timed out).
    pub fn wait_ready(&self, max: Duration) -> bool {
        let guard = lock(&self.state);
        let (guard, _) = self
            .cv
            .wait_timeout_while(guard, max, |s| *s == State::Starting)
            .unwrap_or_else(|e| e.into_inner());
        *guard == State::Ready && self.is_alive()
    }

    /// Stops the sidecar tree: closing the job handle kills every process in it.
    pub fn stop(&self) {
        drop(lock(&self.job).take());
        if let Some(mut c) = lock(&self.child).take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
}

impl Drop for Backend {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inherited_tm_and_python_vars_are_removed() {
        let vars = ["TM_ENFORCE_ACL", "tm_secret_backend", "TM_WHISPER_BIN", "PYTHONPATH", "PATH", "TMP", "TEMP"]
            .map(String::from);
        let mut r = inherited_vars_to_remove(vars.into_iter());
        r.sort();
        assert_eq!(r, ["PYTHONPATH", "TM_ENFORCE_ACL", "TM_WHISPER_BIN", "tm_secret_backend"]);
    }

    #[test]
    fn sidecar_env_enforces_acl_and_exact_origin() {
        let e: std::collections::HashMap<_, _> = sidecar_env(5000, Path::new("C:\\d")).into_iter().collect();
        assert_eq!(e["TM_ENFORCE_ACL"], "true");
        assert_eq!(e["TM_ALLOWED_ORIGINS"], "http://tm.localhost");
        assert_eq!(e["TM_PORT"], "5000");
        assert!(e.keys().all(|k| k.starts_with("TM_") || *k == "PYTHONUNBUFFERED"));
    }

    #[test]
    fn stale_token_is_deleted_and_missing_is_fine() {
        let p = std::env::temp_dir().join(format!("tm-stale-{}", std::process::id()));
        std::fs::write(&p, "x".repeat(40)).unwrap();
        remove_stale_token(&p).unwrap();
        assert!(!p.exists());
        remove_stale_token(&p).unwrap(); // NotFound is not an error
    }

    #[test]
    fn token_shape_is_validated() {
        assert!(valid_token(&"a-_Z9".repeat(8)));
        assert!(!valid_token("short"));
        assert!(!valid_token(&format!("{}\r\nX: y", "a".repeat(40))));
        assert!(!valid_token(&"a".repeat(200)));
    }
}
