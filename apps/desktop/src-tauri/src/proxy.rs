//! Rust-side API proxy: the credential-injecting hop between the page and the backend.
//! Contract: backend/API.md "What the Vite dev proxy must do". The page never holds the token.
//!
//! Plain HTTP/1.1 over a loopback TcpStream with `Connection: close`; no extra crates.
//! No `unwrap`/`expect` and no unchecked arithmetic on the request path (`panic = "abort"`).
use crate::backend::Backend;
use std::io::{self, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;
use tauri::http::header::{HeaderName, HeaderValue};
use tauri::http::{Request, Response, StatusCode};

const MAX_REQUEST_BODY: usize = 21 * 1024 * 1024; // backend caps uploads at 20 MB
const MAX_RESPONSE_BODY: usize = 256 * 1024 * 1024;
const MAX_RESPONSE_HEAD: usize = 64 * 1024;
const MAX_INFLIGHT: usize = 32;
const READ_TIMEOUT: Duration = Duration::from_secs(150); // AI calls may take up to 120 s

static INFLIGHT: AtomicUsize = AtomicUsize::new(0);

type Headers = Vec<(String, String)>;

/// Request headers copied from the page. `Authorization` is deliberately absent (the shell sets
/// it); `X-Time-Manger-Client` comes from the web app's own code and is forwarded, not invented.
/// `x-filename` carries the percent-encoded name of an uploaded file (POST /imports/files).
const FORWARD: &[&str] =
    &["content-type", "accept", "accept-language", "origin", "x-time-manger-client", "x-filename"];
/// Response headers returned to the page.
const RETURN: &[&str] = &["content-type", "content-disposition", "cache-control", "retry-after"];
const METHODS: &[&str] = &["GET", "POST", "PUT", "PATCH", "DELETE"];

/// Defensive headers on every proxied response (JSON is never to be sniffed, framed or cached
/// unless the backend says so).
fn finish(mut r: Response<Vec<u8>>, status: u16, extra: &Headers) -> Response<Vec<u8>> {
    *r.status_mut() = StatusCode::from_u16(status).unwrap_or(StatusCode::BAD_GATEWAY);
    let h = r.headers_mut();
    for (k, v) in extra {
        if let (Ok(n), Ok(val)) = (HeaderName::from_bytes(k.as_bytes()), HeaderValue::from_str(v)) {
            h.insert(n, val);
        }
    }
    h.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    h.insert("content-security-policy", HeaderValue::from_static("default-src 'none'; sandbox"));
    if !h.contains_key("cache-control") {
        h.insert("cache-control", HeaderValue::from_static("no-store"));
    }
    r
}

fn json_error(status: u16, code: &str, message: &str) -> Response<Vec<u8>> {
    let body = format!(r#"{{"error":{{"code":"{code}","message":"{message}","details":null}}}}"#);
    finish(Response::new(body.into_bytes()), status, &vec![("content-type".into(), "application/json".into())])
}

/// Same-origin guard (runs before anything is forwarded; never a confused deputy).
pub fn guard(req: &Request<Vec<u8>>) -> Result<(), &'static str> {
    let h = req.headers();
    if let Some(o) = h.get("origin") {
        if o.to_str().map_or(true, |v| v != crate::ORIGIN) {
            return Err("origin");
        }
    }
    if let Some(s) = h.get("sec-fetch-site") {
        if s.to_str().map_or(true, |v| v != "same-origin") {
            return Err("sec-fetch-site");
        }
    }
    if !METHODS.contains(&req.method().as_str()) {
        return Err("method");
    }
    let p = req.uri().path();
    if p != "/api/v1" && !p.starts_with("/api/v1/") {
        return Err("path");
    }
    if req.body().len() > MAX_REQUEST_BODY {
        return Err("too-large");
    }
    Ok(())
}

/// Counts requests being served; refuses more than `MAX_INFLIGHT` at once.
struct Slot;
impl Slot {
    fn take() -> Option<Slot> {
        if INFLIGHT.fetch_add(1, Ordering::SeqCst) >= MAX_INFLIGHT {
            INFLIGHT.fetch_sub(1, Ordering::SeqCst);
            return None;
        }
        Some(Slot)
    }
}
impl Drop for Slot {
    fn drop(&mut self) {
        INFLIGHT.fetch_sub(1, Ordering::SeqCst);
    }
}

pub fn handle(backend: &Backend, req: Request<Vec<u8>>) -> Response<Vec<u8>> {
    if let Err(reason) = guard(&req) {
        return json_error(403, "proxy_forbidden", &format!("Request rejected by the desktop proxy ({reason})."));
    }
    let Some(_slot) = Slot::take() else {
        return json_error(429, "proxy_busy", "Too many requests are in flight.");
    };
    if !backend.wait_ready(Duration::from_secs(60)) {
        return json_error(503, "backend_unreachable", "The Time Manger API is not running.");
    }
    let method = req.method().as_str().to_string();
    let target = req.uri().path_and_query().map(|p| p.as_str().to_string()).unwrap_or_default();
    if target.bytes().any(|c| c <= b' ' || c == 0x7f) {
        return json_error(403, "proxy_forbidden", "Request rejected by the desktop proxy (path).");
    }
    let mut headers: Headers = req
        .headers()
        .iter()
        .filter(|(k, _)| FORWARD.contains(&k.as_str()))
        .filter_map(|(k, v)| Some((k.as_str().to_string(), v.to_str().ok()?.to_string())))
        .collect();
    // Announce the page host so the backend's X-Forwarded-Host allow-list check passes.
    headers.push(("x-forwarded-host".into(), "tm.localhost".into()));

    for attempt in 0..2 {
        let Some(token) = backend.token() else {
            return json_error(503, "backend_unreachable", "The Time Manger API is not running.");
        };
        let mut h = headers.clone();
        h.push(("authorization".into(), format!("Bearer {token}")));
        match roundtrip(backend.port, &method, &target, &h, req.body()) {
            Ok((401, _, _)) if attempt == 0 && backend.reload_token() => continue, // token rotated
            Ok((status, rh, body)) => {
                let keep: Headers = rh.into_iter().filter(|(k, _)| RETURN.contains(&k.as_str())).collect();
                return finish(Response::new(body), status, &keep);
            }
            Err(e) if e.kind() == io::ErrorKind::InvalidData => {
                return json_error(502, "bad_gateway", "The backend response was incomplete or invalid.");
            }
            Err(_) => return json_error(503, "backend_unreachable", "The Time Manger API is not running."),
        }
    }
    json_error(401, "unauthorized", "Missing or invalid session token.")
}

fn bad(msg: &'static str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, msg)
}

/// One HTTP/1.1 request to 127.0.0.1:port. Host is always 127.0.0.1:port (backend DNS-rebinding check).
pub fn roundtrip(port: u16, method: &str, target: &str, headers: &[(String, String)], body: &[u8]) -> io::Result<(u16, Headers, Vec<u8>)> {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_secs(2))?;
    s.set_read_timeout(Some(READ_TIMEOUT))?;
    s.set_write_timeout(Some(Duration::from_secs(30)))?;
    let mut head = format!("{method} {target} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n");
    for (k, v) in headers {
        let ctl = |s: &str| s.bytes().any(|c| c == b'\r' || c == b'\n' || c == 0);
        if ctl(k) || ctl(v) || k.contains(':') || k.is_empty() {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "bad header"));
        }
        head.push_str(&format!("{k}: {v}\r\n"));
    }
    if !body.is_empty() || matches!(method, "POST" | "PUT" | "PATCH") {
        head.push_str(&format!("Content-Length: {}\r\n", body.len()));
    }
    head.push_str("\r\n");
    s.write_all(head.as_bytes())?;
    s.write_all(body)?;

    // Read one byte past the cap so an oversized response is detected, not silently cut.
    let cap = (MAX_RESPONSE_BODY + MAX_RESPONSE_HEAD) as u64;
    let mut raw = Vec::new();
    s.take(cap + 1).read_to_end(&mut raw)?;
    if raw.len() as u64 > cap {
        return Err(bad("response too large"));
    }
    parse_response(&raw)
}

/// Parses a complete `Connection: close` response and verifies its framing: the body must match
/// `Content-Length` exactly, or be a well-formed chunked body ending in the zero chunk.
pub fn parse_response(raw: &[u8]) -> io::Result<(u16, Headers, Vec<u8>)> {
    let split = raw.windows(4).position(|w| w == b"\r\n\r\n").ok_or_else(|| bad("no header end"))?;
    if split > MAX_RESPONSE_HEAD {
        return Err(bad("header too large"));
    }
    let head = std::str::from_utf8(&raw[..split]).map_err(|_| bad("header encoding"))?;
    let mut lines = head.split("\r\n");
    let status_line = lines.next().ok_or_else(|| bad("status line"))?;
    let status: u16 = status_line
        .strip_prefix("HTTP/1.")
        .and_then(|r| r.split(' ').nth(1))
        .and_then(|c| c.parse().ok())
        .filter(|c| (100..600).contains(c))
        .ok_or_else(|| bad("status"))?;
    let mut headers: Headers = Vec::new();
    for l in lines {
        let (k, v) = l.split_once(':').ok_or_else(|| bad("header line"))?;
        headers.push((k.trim().to_ascii_lowercase(), v.trim().to_string()));
    }
    let rest = raw.get(split + 4..).unwrap_or(&[]);
    let te: Vec<&String> = headers.iter().filter(|(k, _)| k == "transfer-encoding").map(|(_, v)| v).collect();
    let cls: Vec<&String> = headers.iter().filter(|(k, _)| k == "content-length").map(|(_, v)| v).collect();
    if cls.len() > 1 {
        return Err(bad("duplicate content-length"));
    }
    let body = if !te.is_empty() {
        if !cls.is_empty() || te.len() > 1 || !te[0].eq_ignore_ascii_case("chunked") {
            return Err(bad("unsupported transfer-encoding"));
        }
        dechunk(rest).ok_or_else(|| bad("malformed chunked body"))?
    } else if let Some(c) = cls.first() {
        let n: usize = c.parse().map_err(|_| bad("content-length"))?;
        if rest.len() != n {
            return Err(bad("body length differs from content-length"));
        }
        rest.to_vec()
    } else if (100..200).contains(&status) || status == 204 || status == 304 {
        Vec::new()
    } else {
        rest.to_vec() // length-less close-delimited body
    };
    Ok((status, headers, body))
}

/// Strict chunked decoder: hex sizes, `\r\n` after every chunk, terminated by `0\r\n\r\n` and
/// nothing after it. Returns `None` on any irregularity (including truncation).
pub fn dechunk(mut d: &[u8]) -> Option<Vec<u8>> {
    let mut out: Vec<u8> = Vec::new();
    loop {
        let eol = d.windows(2).position(|w| w == b"\r\n")?;
        let line = std::str::from_utf8(d.get(..eol)?).ok()?;
        let hex = line.split(';').next()?.trim();
        if hex.is_empty() || hex.len() > 8 {
            return None;
        }
        let size = usize::from_str_radix(hex, 16).ok()?;
        d = d.get(eol.checked_add(2)?..)?;
        if size == 0 {
            return if d == b"\r\n" { Some(out) } else { None };
        }
        let end = size.checked_add(2)?;
        if out.len().checked_add(size)? > MAX_RESPONSE_BODY || d.len() < end {
            return None;
        }
        if d.get(size..end)? != b"\r\n" {
            return None;
        }
        out.extend_from_slice(d.get(..size)?);
        d = d.get(end..)?;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ok(raw: &[u8]) -> Vec<u8> {
        parse_response(raw).unwrap().2
    }

    #[test]
    fn parses_content_length_and_chunked() {
        assert_eq!(ok(b"HTTP/1.1 200 OK\r\nContent-Length: 7\r\n\r\n{\"a\":1}"), b"{\"a\":1}");
        assert_eq!(ok(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n2\r\nde\r\n0\r\n\r\n"), b"abcde");
        assert_eq!(ok(b"HTTP/1.1 200 OK\r\nContent-Type: x\r\n\r\nclose-delimited"), b"close-delimited");
    }

    #[test]
    fn truncated_or_overlong_content_length_is_rejected() {
        assert!(parse_response(b"HTTP/1.1 200 OK\r\nContent-Length: 10\r\n\r\nabc").is_err());
        assert!(parse_response(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nabc").is_err());
        assert!(parse_response(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nContent-Length: 2\r\n\r\nab").is_err());
        assert!(parse_response(b"HTTP/1.1 200 OK\r\nContent-Length: -1\r\n\r\n").is_err());
    }

    #[test]
    fn malformed_chunked_input_never_panics() {
        for bad in [
            &b"3\r\nabc\r\n"[..],                     // no terminator (truncated)
            b"3\r\nabcXY0\r\n\r\n",                   // missing CRLF after chunk data
            b"ffffffff\r\nabc\r\n0\r\n\r\n",          // size larger than data
            b"fffffffffffffffff\r\n",                 // size line too long
            b"7ffffffffffffffe\r\n",                  // overflow range
            b"zz\r\nab\r\n0\r\n\r\n",                 // not hex
            b"0\r\n\r\nextra",                        // data after the terminator
            b"",
            b"3\r\n",
        ] {
            assert!(dechunk(bad).is_none(), "{:?}", String::from_utf8_lossy(bad));
        }
        assert!(parse_response(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nContent-Length: 3\r\n\r\n0\r\n\r\n").is_err());
        assert!(parse_response(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: gzip\r\n\r\n").is_err());
    }

    fn req(method: &str, path: &str, origin: Option<&str>, site: Option<&str>) -> Request<Vec<u8>> {
        let mut b = Request::builder().method(method).uri(format!("http://tm.localhost{path}"));
        if let Some(o) = origin {
            b = b.header("origin", o);
        }
        if let Some(s) = site {
            b = b.header("sec-fetch-site", s);
        }
        b.body(Vec::new()).unwrap()
    }

    #[test]
    fn guard_rejects_foreign_origin_site_method_and_path() {
        assert!(guard(&req("GET", "/api/v1/tasks", Some("http://tm.localhost"), Some("same-origin"))).is_ok());
        assert!(guard(&req("POST", "/api/v1/tasks", None, None)).is_ok());
        assert!(guard(&req("GET", "/api/v1/tasks", Some("https://evil.example"), None)).is_err());
        assert!(guard(&req("GET", "/api/v1/tasks", Some("http://tm.localhost:8080"), None)).is_err());
        assert!(guard(&req("GET", "/api/v1/tasks", None, Some("cross-site"))).is_err());
        assert!(guard(&req("GET", "/api/other", None, None)).is_err());
        assert!(guard(&req("GET", "/api/v1x", None, None)).is_err());
        assert!(guard(&req("HEAD", "/api/v1/tasks", None, None)).is_err());
        let mut big = req("POST", "/api/v1/imports/files", None, None);
        *big.body_mut() = vec![0; MAX_REQUEST_BODY + 1];
        assert!(guard(&big).is_err());
    }

    #[test]
    fn x_filename_is_forwarded_and_authorization_is_not() {
        assert!(FORWARD.contains(&"x-filename"));
        assert!(!FORWARD.contains(&"authorization"));
        assert!(!FORWARD.contains(&"x-forwarded-host"));
    }

    #[test]
    fn responses_get_defensive_headers() {
        let r = json_error(502, "bad_gateway", "x");
        let h = r.headers();
        assert_eq!(h["x-content-type-options"], "nosniff");
        assert_eq!(h["content-security-policy"], "default-src 'none'; sandbox");
        assert_eq!(h["cache-control"], "no-store");
        // an upstream Cache-Control is kept
        let r = finish(Response::new(vec![]), 200, &vec![("cache-control".into(), "max-age=5".into())]);
        assert_eq!(r.headers()["cache-control"], "max-age=5");
        // invalid header values are dropped, not panicked on
        let r = finish(Response::new(vec![]), 200, &vec![("content-type".into(), "a\r\nb".into())]);
        assert!(r.headers().get("content-type").is_none());
    }

    #[test]
    fn inflight_requests_are_capped() {
        let slots: Vec<Slot> = (0..MAX_INFLIGHT).map(|_| Slot::take().unwrap()).collect();
        assert!(Slot::take().is_none());
        drop(slots);
        assert!(Slot::take().is_some());
    }

    #[test]
    fn roundtrip_forwards_upload_headers_and_detects_truncation() {
        use std::net::TcpListener;
        // A fake backend that echoes the request head, and one that lies about Content-Length.
        let l = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = l.local_addr().unwrap().port();
        let t = std::thread::spawn(move || {
            for i in 0..2 {
                let (mut c, _) = l.accept().unwrap();
                // Read the whole request (head and body) so closing never resets the connection.
                let mut got = Vec::new();
                let mut buf = [0u8; 4096];
                while !(got.windows(4).any(|w| w == b"\r\n\r\n") &&(i == 1 || got.ends_with(b"abc"))) {
                    let n = c.read(&mut buf).unwrap();
                    if n == 0 { break; }
                    got.extend_from_slice(&buf[..n]);
                }
                if i == 0 {
                    let head = String::from_utf8_lossy(&got).to_string();
                    let ok = head.contains("x-filename: a%20b.txt\r\n") && head.contains("Content-Length: 3\r\n");
                    let body = if ok { "yes" } else { "no" };
                    let _ = write!(c, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n{body}", body.len());
                } else {
                    let _ = c.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\npartial");
                }
            }
        });
        let h = vec![("x-filename".to_string(), "a%20b.txt".to_string())];
        let (s, _, b) = roundtrip(port, "POST", "/api/v1/imports/files", &h, b"abc").unwrap();
        assert_eq!((s, b.as_slice()), (200, &b"yes"[..]));
        let e = roundtrip(port, "GET", "/api/v1/data/export", &[], &[]).unwrap_err();
        assert_eq!(e.kind(), io::ErrorKind::InvalidData);
        t.join().unwrap();
        assert!(roundtrip(port, "GET", "/", &[("a\r\nb".into(), "c".into())], &[]).is_err());
    }
}
