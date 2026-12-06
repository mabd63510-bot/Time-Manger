package app.timemanger.android

import android.util.Base64
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Capacitor bridge to the in-process Python backend (ADR-0011 option D). */
@CapacitorPlugin(name = "PythonCore")
class PythonCorePlugin : Plugin() {

    override fun load() {
        // Warm the interpreter off the UI thread so the first API call does not pay for it.
        kotlin.concurrent.thread(name = "tm-python-warmup") {
            try {
                PythonCore.ensureStarted(context)
                if ((context.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                    android.util.Log.i("TM_METRIC", "self_test " + PythonCore.selfTest(context))
                }
            } catch (e: Exception) {
                android.util.Log.w("TM_METRIC", "python warmup failed: ${e.javaClass.simpleName}: ${e.message}")
            }
        }
        // Plugins load before the first navigation, so the shim is present from the first document.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(
                bridge.webView, NativeFetchShim.SOURCE, setOf(ApiGuard.APP_ORIGIN),
            )
        }
    }

    @PluginMethod
    fun status(call: PluginCall) {
        call.resolve(JSObject(PythonCore.ensureStarted(context).toString()))
    }

    @PluginMethod
    fun selfTest(call: PluginCall) {
        call.resolve(JSObject(PythonCore.selfTest(context).toString()))
    }

    @PluginMethod
    fun request(call: PluginCall) {
        val method = call.getString("method") ?: return call.reject("method required")
        val path = call.getString("path") ?: return call.reject("path required")
        val body = Base64.decode(call.getString("bodyBase64") ?: "", Base64.DEFAULT)
        val headers = HashMap<String, String>()
        call.getObject("headers")?.let { o -> o.keys().forEach { k -> headers[k] = o.getString(k) ?: "" } }
        when (val v = ApiGuard.check(method, path, headers, body.size)) {
            is ApiGuard.Verdict.Denied -> {
                val err = """{"error":{"code":"proxy_forbidden","message":"Request rejected (${v.reason}).","details":null}}"""
                call.resolve(
                    JSObject().put("status", 403)
                        .put("headers", JSArray().put(JSArray().put("content-type").put("application/json")))
                        .put("bodyBase64", Base64.encodeToString(err.toByteArray(), Base64.NO_WRAP)),
                )
            }
            is ApiGuard.Verdict.Allowed -> {
                val r = PythonCore.request(context, v.method, v.path, v.headers, body)
                call.resolve(JSObject(r.toString()))
            }
        }
    }
}
