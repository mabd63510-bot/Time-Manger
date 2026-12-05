//! Small Win32 helpers: kill-on-close Job Object, single-instance mutex, TCP listener owner lookup.
//! Uses `windows-sys` 0.61.2, which `tauri` already pulls in (same version, no new crate).
use std::io;
use std::os::windows::io::AsRawHandle;
use std::process::Child;
use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE};
use windows_sys::Win32::NetworkManagement::IpHelper::{
    GetExtendedTcpTable, MIB_TCPROW_OWNER_PID, TCP_TABLE_OWNER_PID_LISTENER,
};
use windows_sys::Win32::Networking::WinSock::AF_INET;
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, IsProcessInJob, JobObjectExtendedLimitInformation,
    SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};
use windows_sys::Win32::System::Threading::{CreateMutexW, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};

#[link(name = "ntdll")]
extern "system" {
    fn NtResumeProcess(process: HANDLE) -> i32;
}

/// Process creation flag: the child's threads start suspended.
pub const CREATE_SUSPENDED: u32 = 0x0000_0004;

/// A Job Object that kills every process in it when its last handle closes (the shell exiting,
/// crashing or being killed closes the handle). Children of job members join the job automatically.
pub struct Job(HANDLE);
// SAFETY: a job handle may be used from any thread.
unsafe impl Send for Job {}
unsafe impl Sync for Job {}

impl Job {
    pub fn new_kill_on_close() -> io::Result<Job> {
        // SAFETY: plain Win32 calls with valid, initialised arguments.
        unsafe {
            let h = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if h.is_null() {
                return Err(io::Error::last_os_error());
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok = SetInformationJobObject(
                h,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const _,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            if ok == 0 {
                let e = io::Error::last_os_error();
                CloseHandle(h);
                return Err(e);
            }
            Ok(Job(h))
        }
    }

    /// Put a child that was spawned with `CREATE_SUSPENDED` into the job, then let it run.
    /// On any failure the child is killed and the error returned (fail closed).
    pub fn adopt_and_resume(&self, child: &mut Child) -> io::Result<()> {
        let h = child.as_raw_handle() as HANDLE;
        // SAFETY: `h` is the live process handle owned by `child`.
        unsafe {
            if AssignProcessToJobObject(self.0, h) == 0 {
                let e = io::Error::last_os_error();
                let _ = child.kill();
                return Err(e);
            }
            if NtResumeProcess(h) < 0 {
                let _ = child.kill();
                return Err(io::Error::other("could not resume the backend process"));
            }
        }
        Ok(())
    }

    /// True if process `pid` is in this job (the sidecar or a descendant of it).
    pub fn contains_pid(&self, pid: u32) -> bool {
        // SAFETY: the process handle is opened, used and closed locally.
        unsafe {
            let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if p.is_null() {
                return false;
            }
            let mut inside = 0;
            let ok = IsProcessInJob(p, self.0, &mut inside);
            CloseHandle(p);
            ok != 0 && inside != 0
        }
    }
}

impl Drop for Job {
    fn drop(&mut self) {
        // SAFETY: closing the handle we own; KILL_ON_JOB_CLOSE ends every process in the job.
        unsafe { CloseHandle(self.0) };
    }
}

/// Creates the named mutex. Returns `None` if another instance already holds it. The handle is
/// intentionally kept open for the life of the process.
pub fn acquire_named_mutex(name: &str) -> Option<HANDLE> {
    let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
    // SAFETY: `wide` is NUL terminated and outlives the call.
    unsafe {
        let h = CreateMutexW(std::ptr::null(), 0, wide.as_ptr());
        if h.is_null() {
            return None;
        }
        if GetLastError() == ERROR_ALREADY_EXISTS {
            CloseHandle(h);
            return None;
        }
        Some(h)
    }
}

/// Owner PIDs of every IPv4 listener on `port` bound to 127.0.0.1 or 0.0.0.0.
/// Empty when nobody listens or the table cannot be read.
pub fn listener_pids(port: u16) -> Vec<u32> {
    let mut size: u32 = 0;
    let mut buf: Vec<u8> = Vec::new();
    for _ in 0..4 {
        // SAFETY: `buf` has `size` bytes; the API reports the needed size when too small.
        let rc = unsafe {
            GetExtendedTcpTable(
                if buf.is_empty() { std::ptr::null_mut() } else { buf.as_mut_ptr() as *mut _ },
                &mut size,
                0,
                AF_INET as u32,
                TCP_TABLE_OWNER_PID_LISTENER,
                0,
            )
        };
        match rc {
            0 => return owners_in_table(&buf, port),
            122 => buf = vec![0u8; size as usize + 4096], // ERROR_INSUFFICIENT_BUFFER
            _ => return Vec::new(),
        }
    }
    Vec::new()
}

/// Parses a `MIB_TCPTABLE_OWNER_PID` buffer (u32 count, then rows).
pub fn owners_in_table(buf: &[u8], port: u16) -> Vec<u32> {
    const ROW: usize = std::mem::size_of::<MIB_TCPROW_OWNER_PID>();
    let Some(n) = buf.get(..4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as usize) else {
        return Vec::new();
    };
    let loopback = u32::from_le_bytes([127, 0, 0, 1]);
    let mut out = Vec::new();
    for i in 0..n {
        let Some(start) = i.checked_mul(ROW).and_then(|o| o.checked_add(4)) else { break };
        let Some(r) = start.checked_add(ROW).and_then(|end| buf.get(start..end)) else { break };
        let rd = |o: usize| u32::from_le_bytes([r[o], r[o + 1], r[o + 2], r[o + 3]]);
        // Row layout: state, local addr, local port (network order, low 16 bits), remote addr, remote port, pid.
        let local_addr = rd(4);
        let local_port = u16::from_be((rd(8) & 0xFFFF) as u16);
        if local_port == port && (local_addr == loopback || local_addr == 0) {
            out.push(rd(20));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    #[test]
    fn listener_lookup_finds_this_process() {
        let l = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = l.local_addr().unwrap().port();
        assert_eq!(listener_pids(port), vec![std::process::id()]);
        drop(l);
        assert!(listener_pids(port).is_empty());
    }

    #[test]
    fn table_parser_is_bounds_checked() {
        assert!(owners_in_table(&[], 80).is_empty());
        let mut huge = vec![0xFFu8; 8]; // claims billions of rows, has none
        huge[..4].copy_from_slice(&u32::MAX.to_le_bytes());
        assert!(owners_in_table(&huge, 80).is_empty());
    }

    #[test]
    fn single_instance_mutex_refuses_a_second_holder() {
        let name = format!("Local\\TimeMangerTest{}", std::process::id());
        let first = acquire_named_mutex(&name);
        assert!(first.is_some());
        assert!(acquire_named_mutex(&name).is_none());
    }

    #[test]
    fn job_kills_members_on_close_and_reports_membership() {
        let job = Job::new_kill_on_close().unwrap();
        let mut c = Command::new("ping")
            .args(["-n", "60", "127.0.0.1"])
            .stdout(Stdio::null())
            .creation_flags(CREATE_SUSPENDED | 0x0800_0000)
            .spawn()
            .unwrap();
        job.adopt_and_resume(&mut c).unwrap();
        assert!(job.contains_pid(c.id()));
        assert!(!job.contains_pid(std::process::id()));
        assert!(c.try_wait().unwrap().is_none());
        drop(job);
        let t = Instant::now();
        while c.try_wait().unwrap().is_none() {
            assert!(t.elapsed() < Duration::from_secs(10), "child survived job close");
            std::thread::sleep(Duration::from_millis(50));
        }
    }
}
