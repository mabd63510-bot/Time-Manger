//! Time Manger Windows shell.
//!
//! - Serves the built web app through the custom scheme `tm` (`http://tm.localhost/` on Windows).
//! - Starts the backend in a kill-on-close Job Object on a random 127.0.0.1 port and checks that the
//!   listener really belongs to it.
//! - `/api/v1/*` requests from the page are proxied here in Rust. The Rust side holds the session
//!   token and injects `Authorization`; the page never sees it (mirrors backend/API.md, "What the
//!   Vite dev proxy must do"). No Tauri command, plugin, shell or file-system access is exposed.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backend;
mod proxy;
mod winutil;

use std::sync::Arc;
use tauri::http::{header, HeaderValue, Response, StatusCode};
use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

pub const ORIGIN: &str = "http://tm.localhost";
const FALLBACK_CSP: &str = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const SINGLE_INSTANCE_MUTEX: &str = "Local\\TimeManger.Desktop.SingleInstance";

/// Exact origin only: `http://tm.localhost/` with no port. `https://tm.localhost` or
/// `http://tm.localhost:<port>` (a local listener) are refused.
pub fn allowed_navigation(u: &tauri::Url) -> bool {
    u.scheme() == "http" && u.host_str() == Some("tm.localhost") && u.port().is_none()
        && u.username().is_empty() && u.password().is_none()
}

fn with_headers(mut r: Response<Vec<u8>>, status: StatusCode, pairs: &[(&'static str, String)]) -> Response<Vec<u8>> {
    *r.status_mut() = status;
    for (k, v) in pairs {
        if let Ok(val) = HeaderValue::from_str(v) {
            r.headers_mut().insert(*k, val);
        }
    }
    r
}

fn static_response(app: &tauri::AppHandle, path: &str) -> Response<Vec<u8>> {
    let resolver = app.asset_resolver();
    let clean = path.split(['?', '#']).next().unwrap_or("/");
    let key = if clean == "/" { "/index.html" } else { clean };
    // Single-page app: unknown paths without a file extension get index.html.
    let asset = resolver.get(key.to_string()).or_else(|| {
        let last = key.rsplit('/').next().unwrap_or("");
        if last.contains('.') { None } else { resolver.get("/index.html".to_string()) }
    });
    match asset {
        Some(a) => with_headers(
            Response::new(a.bytes.to_vec()),
            StatusCode::OK,
            &[
                (header::CONTENT_TYPE.as_str(), a.mime_type),
                ("content-security-policy", a.csp_header.unwrap_or_else(|| FALLBACK_CSP.into())),
                ("x-content-type-options", "nosniff".into()),
                ("referrer-policy", "no-referrer".into()),
                ("cache-control", "no-store".into()),
            ],
        ),
        None => with_headers(Response::new(Vec::new()), StatusCode::NOT_FOUND, &[("x-content-type-options", "nosniff".into())]),
    }
}

fn main() {
    // One instance per user: a second backend on the same database would overwrite the token file.
    if winutil::acquire_named_mutex(SINGLE_INSTANCE_MUTEX).is_none() {
        return;
    }
    let built = tauri::Builder::default()
        .register_asynchronous_uri_scheme_protocol("tm", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            std::thread::spawn(move || {
                let path = request.uri().path().to_string();
                let resp = if path == "/api" || path.starts_with("/api/") {
                    match app.try_state::<Arc<backend::Backend>>() {
                        Some(b) => proxy::handle(&b, request),
                        None => with_headers(Response::new(Vec::new()), StatusCode::SERVICE_UNAVAILABLE, &[]),
                    }
                } else {
                    static_response(&app, request.uri().path_and_query().map(|p| p.as_str()).unwrap_or("/"))
                };
                responder.respond(resp);
            });
        })
        .setup(|app| {
            let backend = backend::Backend::start(app.handle())?;
            app.manage(backend.clone());
            let url: tauri::Url = format!("{ORIGIN}/").parse()?;
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::CustomProtocol(url))
                .title("Time Manger")
                .inner_size(1440.0, 900.0)
                .min_inner_size(900.0, 600.0)
                // Pages may only navigate inside the app; links to other sites do nothing.
                .on_navigation(allowed_navigation)
                // Windows: the native file-drop handler swallows HTML5 drag and drop (task board,
                // calendar). Turn it off; file uploads use the page's own inputs.
                .disable_drag_drop_handler()
                .build();
            if let Err(e) = window {
                backend.stop(); // do not leave the sidecar running when the shell cannot start
                return Err(e.into());
            }
            Ok(())
        })
        .build(tauri::generate_context!());

    let app = match built {
        Ok(a) => a,
        Err(_) => std::process::exit(1),
    };
    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            if let Some(b) = handle.try_state::<Arc<backend::Backend>>() {
                b.stop();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn navigation_requires_the_exact_origin() {
        let ok = |s: &str| allowed_navigation(&tauri::Url::parse(s).unwrap());
        assert!(ok("http://tm.localhost/"));
        assert!(ok("http://tm.localhost/calendar?x=1"));
        assert!(!ok("https://tm.localhost/"));
        assert!(!ok("http://tm.localhost:8080/"));
        assert!(!ok("http://tm.localhost.evil.example/"));
        assert!(!ok("http://user@tm.localhost/"));
        assert!(!ok("http://127.0.0.1:5173/"));
        assert!(!ok("tm://localhost/"));
    }
}
