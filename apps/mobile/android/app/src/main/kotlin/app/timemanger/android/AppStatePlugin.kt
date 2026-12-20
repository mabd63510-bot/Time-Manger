package app.timemanger.android

import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.getcapacitor.Plugin
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Tells the web app that Android restored it after killing it in the background (the activity came back with saved
 * state), so the app can reopen the screen the owner was on instead of Home (apps/web/src/lib/lastScreen.ts).
 * A fresh start (launcher after a swipe-away, first install) does not set the flag.
 */
@CapacitorPlugin(name = "AppState")
class AppStatePlugin : Plugin() {
    override fun load() {
        if (!restoredFromKill) return
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(bridge.webView, "window.__tmRestored=true;", setOf("*"))
        }
    }

    companion object {
        /** Set by MainActivity before plugins load. */
        @JvmStatic var restoredFromKill: Boolean = false
    }
}
