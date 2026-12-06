package app.timemanger.android

/**
 * Document-start script that routes same-origin /api/v1 fetch() calls through the PythonCore plugin
 * instead of the network. The web app is unchanged. Streaming responses are not supported (the whole
 * body is returned at once, like the desktop shell). XMLHttpRequest uploads are not covered: the
 * contracts client uses fetch for uploads when a fetch implementation is injected (see ADR-0016).
 */
object NativeFetchShim {
    val SOURCE = """
(function () {
  if (window.__tmNativeFetch) return;
  window.__tmNativeFetch = true;
  var orig = window.fetch.bind(window);
  function toB64(buf) {
    var bytes = new Uint8Array(buf), s = '', i = 0, step = 0x8000;
    for (; i < bytes.length; i += step) s += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    return btoa(s);
  }
  window.fetch = async function (input, init) {
    var req = new Request(input, init);
    var url = new URL(req.url, location.href);
    if (url.origin !== location.origin || url.pathname.indexOf('/api/v1/') !== 0) return orig(input, init);
    var buf = (req.method === 'GET' || req.method === 'HEAD') ? null : await req.arrayBuffer();
    var headers = {};
    req.headers.forEach(function (v, k) { headers[k] = v; });
    var r = await window.Capacitor.nativePromise('PythonCore', 'request', {
      method: req.method, path: url.pathname + url.search, headers: headers,
      bodyBase64: buf ? toB64(buf) : ''
    });
    var bin = atob(r.bodyBase64 || ''), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    var h = new Headers();
    (r.headers || []).forEach(function (p) { try { h.append(p[0], p[1]); } catch (e) {} });
    var nullBody = r.status === 204 || r.status === 205 || r.status === 304;
    return new Response(nullBody ? null : out, { status: r.status, headers: h });
  };
})();
""".trimIndent()
}
