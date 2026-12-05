//! Time Manger Windows shell.
//!
//! - Serves the built web app through the custom scheme `tm` (`http://tm.localhost/` on Windows).
//! - Starts the backend as a child process on 127.0.0.1 with a random free port.
//! - `/api/v1/*` requests from the page are proxied here in Rust. The Rust side holds the session
//!   token and injects `Authorization`; the page never sees it (mirrors backend/API.md, "What the
//!   Vite dev proxy must do"). No Tauri command, plugin, shell or file-system access is exposed.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backend;
mod proxy;

use std::sync::Arc;
use tauri::http::{header, Response, StatusCode};
use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

pub const ORIGIN: &str = "http://tm.localhost";
const FALLBACK_CSP: &str = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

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
        Some(a) => Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, a.mime_type)
            .header("Content-Security-Policy", a.csp_header.unwrap_or_else(|| FALLBACK_CSP.into()))
            .header("X-Content-Type-Options", "nosniff")
            .header("Referrer-Policy", "no-referrer")
            .header("Cache-Control", "no-store")
            .body(a.bytes.to_vec())
            .unwrap(),
        None => Response::builder().status(StatusCode::NOT_FOUND).body(Vec::new()).unwrap(),
    }
}

fn main() {
    let app = tauri::Builder::default()
        .register_asynchronous_uri_scheme_protocol("tm", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            std::thread::spawn(move || {
                let path = request.uri().path().to_string();
                let resp = if path == "/api" || path.starts_with("/api/") {
                    let backend = app.state::<Arc<backend::Backend>>().inner().clone();
                    proxy::handle(&backend, request)
                } else {
                    static_response(&app, request.uri().path_and_query().map(|p| p.as_str()).unwrap_or("/"))
                };
                responder.respond(resp);
            });
        })
        .setup(|app| {
            let backend = backend::Backend::start(app.handle())?;
            app.manage(backend);
            let url: tauri::Url = format!("{ORIGIN}/").parse().expect("static url");
            WebviewWindowBuilder::new(app, "main", WebviewUrl::CustomProtocol(url))
                .title("Time Manger")
                .inner_size(1440.0, 900.0)
                .min_inner_size(900.0, 600.0)
                // Pages may only navigate inside the app; links to other sites do nothing.
                .on_navigation(|u| u.scheme() == "tm" || u.host_str() == Some("tm.localhost"))
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to build the Time Manger shell");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            if let Some(b) = handle.try_state::<Arc<backend::Backend>>() {
                b.stop();
            }
        }
    });
}
