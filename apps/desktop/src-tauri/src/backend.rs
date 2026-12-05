//! Backend sidecar lifecycle: random free loopback port, start, readiness, session token, stop.
use std::io;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};
use tauri::Manager;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const STARTUP_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Clone)]
pub enum State {
    Starting,
    Ready,
    Failed,
}

pub struct Backend {
    pub port: u16,
    data_dir: PathBuf,
    /// Session token. Held in memory only; never logged, never passed to the web page.
    token: Mutex<Option<String>>,
    state: Mutex<State>,
    cv: Condvar,
    child: Mutex<Option<Child>>,
}

fn free_port() -> io::Result<u16> {
    // Bind to port 0 on loopback, read the port the OS chose, release it for the backend.
    let l = std::net::TcpListener::bind(("127.0.0.1", 0))?;
    Ok(l.local_addr()?.port())
}

fn data_dir() -> PathBuf {
    if let Some(d) = std::env::var_os("TM_DATA_DIR") {
        return PathBuf::from(d);
    }
    let base = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(|| {
        PathBuf::from(std::env::var_os("USERPROFILE").unwrap_or_default()).join("AppData").join("Local")
    });
    base.join("TimeManger")
}

impl Backend {
    pub fn start(app: &tauri::AppHandle) -> Result<Arc<Backend>, Box<dyn std::error::Error>> {
        let port = free_port()?;
        let data_dir = data_dir();

        let bundled = app
            .path()
            .resource_dir()
            .ok()
            .map(|d| d.join("sidecar").join("time-manger-api.exe"))
            .filter(|p| p.exists());
        let mut cmd = match bundled {
            Some(exe) => {
                let mut c = Command::new(&exe);
                c.current_dir(exe.parent().unwrap_or(&PathBuf::from(".")));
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
        cmd.env("TM_PORT", port.to_string())
            // The page's origin is tm.localhost; the Rust proxy announces it as the forwarded host.
            .env("TM_ALLOWED_ORIGINS", crate::ORIGIN)
            .env("TM_ALLOWED_FORWARDED_HOSTS", "tm.localhost")
            .env("PYTHONUNBUFFERED", "1")
            .stdin(Stdio::null())
            .stdout(Stdio::null()) // nothing from the backend is shown or stored by the shell
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW);
        let child = cmd.spawn()?;

        let b = Arc::new(Backend {
            port,
            data_dir,
            token: Mutex::new(None),
            state: Mutex::new(State::Starting),
            cv: Condvar::new(),
            child: Mutex::new(Some(child)),
        });
        let watcher = b.clone();
        std::thread::spawn(move || watcher.wait_until_ready());
        Ok(b)
    }

    fn set_state(&self, s: State) {
        *self.state.lock().unwrap() = s;
        self.cv.notify_all();
    }

    fn wait_until_ready(&self) {
        let deadline = Instant::now() + STARTUP_TIMEOUT;
        while Instant::now() < deadline {
            if let Some(c) = self.child.lock().unwrap().as_mut() {
                if matches!(c.try_wait(), Ok(Some(_))) {
                    break; // backend exited (for example it refused to start)
                }
            }
            if let Ok((200, _, _)) = crate::proxy::roundtrip(self.port, "GET", "/api/v1/health", &[], &[]) {
                // The token file is written during startup, before the server accepts requests.
                if self.reload_token() {
                    self.set_state(State::Ready);
                    return;
                }
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        self.set_state(State::Failed);
    }

    /// Re-read `<data dir>/session-token` (it changes at every backend start). Returns success.
    pub fn reload_token(&self) -> bool {
        let Ok(raw) = std::fs::read_to_string(self.data_dir.join("session-token")) else { return false };
        let t = raw.trim().to_string();
        // URL-safe base64 only: also prevents header injection through a tampered file.
        let ok = t.len() >= 32
            && t.len() <= 128
            && t.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_');
        if ok {
            *self.token.lock().unwrap() = Some(t);
        }
        ok
    }

    pub fn token(&self) -> Option<String> {
        self.token.lock().unwrap().clone()
    }

    /// Blocks until the backend answered its health check (or failed / timed out).
    pub fn wait_ready(&self, max: Duration) -> bool {
        let guard = self.state.lock().unwrap();
        let (guard, _) = self
            .cv
            .wait_timeout_while(guard, max, |s| matches!(s, State::Starting))
            .unwrap();
        matches!(*guard, State::Ready)
    }

    pub fn stop(&self) {
        if let Some(mut c) = self.child.lock().unwrap().take() {
            let pid = c.id();
            // Kill the whole tree (uv dev mode and the multiprocessing import workers).
            let _ = Command::new("taskkill")
                .args(["/PID", &pid.to_string(), "/T", "/F"])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .creation_flags(CREATE_NO_WINDOW)
                .status();
            let _ = c.kill();
            let _ = c.wait();
        }
    }
}
