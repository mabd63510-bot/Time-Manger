//! Rust-side API proxy: the credential-injecting hop between the page and the backend.
//! Contract: backend/API.md "What the Vite dev proxy must do". The page never holds the token.
//!
//! Plain HTTP/1.1 over a loopback TcpStream with `Connection: close`; no extra crates.
use crate::backend::Backend;
use std::io::{self, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::time::Duration;
use tauri::http::{Request, Response, StatusCode};

const MAX_REQUEST_BODY: usize = 21 * 1024 * 1024; // backend caps uploads at 20 MB
const MAX_RESPONSE_BODY: usize = 256 * 1024 * 1024;
const READ_TIMEOUT: Duration = Duration::from_secs(150); // AI calls may take up to 120 s

type Headers = Vec<(String, String)>;

/// Request headers copied from the page. `Authorization` is deliberately absent (the shell sets
/// it); `X-Time-Manger-Client` comes from the web app's own code and is forwarded, not invented.
const FORWARD: &[&str] = &["content-type", "accept", "accept-language", "origin", "x-time-manger-client"];
/// Response headers returned to the page.
const RETURN: &[&str] = &["content-type", "content-disposition", "cache-control", "retry-after"];

fn json_error(status: u16, code: &str, message: &str) -> Response<Vec<u8>> {
    let body = format!(r#"{{"error":{{"code":"{code}","message":"{message}","details":null}}}}"#);
    Response::builder()
        .status(StatusCode::from_u16(status).unwrap_or(StatusCode::BAD_GATEWAY))
        .header("Content-Type", "application/json")
        .header("Cache-Control", "no-store")
        .body(body.into_bytes())
        .unwrap()
}

/// Same-origin guard (runs before anything is forwarded; never a confused deputy).
fn guard(req: &Request<Vec<u8>>) -> Result<(), &'static str> {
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
    let p = req.uri().path();
    if p != "/api/v1" && !p.starts_with("/api/v1/") {
        return Err("path");
    }
    if req.body().len() > MAX_REQUEST_BODY {
        return Err("too-large");
    }
    Ok(())
}

pub fn handle(backend: &Backend, req: Request<Vec<u8>>) -> Response<Vec<u8>> {
    if let Err(reason) = guard(&req) {
        return json_error(403, "proxy_forbidden", &format!("Request rejected by the desktop proxy ({reason})."));
    }
    if !backend.wait_ready(Duration::from_secs(60)) {
        return json_error(503, "backend_unreachable", "The Time Manger API is not running.");
    }
    let method = req.method().as_str().to_string();
    let target = req.uri().path_and_query().map(|p| p.as_str().to_string()).unwrap_or_default();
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
                let mut b = Response::builder().status(StatusCode::from_u16(status).unwrap_or(StatusCode::BAD_GATEWAY));
                for (k, v) in rh.iter().filter(|(k, _)| RETURN.contains(&k.as_str())) {
                    b = b.header(k.as_str(), v.as_str());
                }
                return b.body(body).unwrap_or_else(|_| json_error(502, "bad_gateway", "Invalid upstream response."));
            }
            Err(_) => return json_error(503, "backend_unreachable", "The Time Manger API is not running."),
        }
    }
    json_error(401, "unauthorized", "Missing or invalid session token.")
}

/// One HTTP/1.1 request to 127.0.0.1:port. Host is always 127.0.0.1:port (backend DNS-rebinding check).
pub fn roundtrip(port: u16, method: &str, target: &str, headers: &[(String, String)], body: &[u8]) -> io::Result<(u16, Headers, Vec<u8>)> {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_secs(2))?;
    s.set_read_timeout(Some(READ_TIMEOUT))?;
    s.set_write_timeout(Some(Duration::from_secs(30)))?;
    let mut head = format!("{method} {target} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n");
    for (k, v) in headers {
        if k.contains(['\r', '\n', ':']) || v.contains(['\r', '\n']) {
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

    let mut raw = Vec::new();
    s.take(MAX_RESPONSE_BODY as u64).read_to_end(&mut raw)?;
    parse_response(&raw)
}

fn parse_response(raw: &[u8]) -> io::Result<(u16, Headers, Vec<u8>)> {
    let bad = || io::Error::new(io::ErrorKind::InvalidData, "bad response");
    let split = raw.windows(4).position(|w| w == b"\r\n\r\n").ok_or_else(bad)?;
    let head = std::str::from_utf8(&raw[..split]).map_err(|_| bad())?;
    let mut lines = head.split("\r\n");
    let status: u16 = lines.next().ok_or_else(bad)?.split(' ').nth(1).and_then(|c| c.parse().ok()).ok_or_else(bad)?;
    let headers: Headers = lines
        .filter_map(|l| l.split_once(':'))
        .map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_string()))
        .collect();
    let rest = &raw[split + 4..];
    let chunked = headers.iter().any(|(k, v)| k == "transfer-encoding" && v.to_ascii_lowercase().contains("chunked"));
    let body = if chunked { dechunk(rest).ok_or_else(bad)? } else { rest.to_vec() };
    Ok((status, headers, body))
}

fn dechunk(mut d: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    loop {
        let eol = d.windows(2).position(|w| w == b"\r\n")?;
        let size = usize::from_str_radix(std::str::from_utf8(&d[..eol]).ok()?.split(';').next()?.trim(), 16).ok()?;
        d = &d[eol + 2..];
        if size == 0 {
            return Some(out);
        }
        if d.len() < size + 2 {
            return None;
        }
        out.extend_from_slice(&d[..size]);
        d = &d[size + 2..];
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_content_length_and_chunked() {
        let (s, h, b) = parse_response(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n{\"a\":1}").unwrap();
        assert_eq!((s, b.as_slice()), (200, &b"{\"a\":1}"[..]));
        assert!(h.iter().any(|(k, _)| k == "content-type"));
        let (_, _, b) = parse_response(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n2\r\nde\r\n0\r\n\r\n").unwrap();
        assert_eq!(b, b"abcde");
    }

    fn req(path: &str, origin: Option<&str>, site: Option<&str>) -> Request<Vec<u8>> {
        let mut b = Request::builder().uri(format!("http://tm.localhost{path}"));
        if let Some(o) = origin { b = b.header("origin", o); }
        if let Some(s) = site { b = b.header("sec-fetch-site", s); }
        b.body(Vec::new()).unwrap()
    }

    #[test]
    fn guard_rejects_foreign_origin_site_and_path() {
        assert!(guard(&req("/api/v1/tasks", Some("http://tm.localhost"), Some("same-origin"))).is_ok());
        assert!(guard(&req("/api/v1/tasks", None, None)).is_ok());
        assert!(guard(&req("/api/v1/tasks", Some("https://evil.example"), None)).is_err());
        assert!(guard(&req("/api/v1/tasks", None, Some("cross-site"))).is_err());
        assert!(guard(&req("/api/other", None, None)).is_err());
        assert!(guard(&req("/api/v1x", None, None)).is_err());
    }
}
