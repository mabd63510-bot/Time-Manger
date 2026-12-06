package app.timemanger.android

import android.content.Context

/** Persists the notification-capture opt-in. Defaults: off, empty allowlist. */
class CaptureStore(context: Context) {
    private val prefs = context.getSharedPreferences("tm_capture", Context.MODE_PRIVATE)
    var enabled: Boolean
        get() = prefs.getBoolean("enabled", false)
        set(v) { prefs.edit().putBoolean("enabled", v).apply() }
    var allowed: Set<String>
        get() = prefs.getStringSet("allowed", emptySet()) ?: emptySet()
        set(v) { prefs.edit().putStringSet("allowed", v).apply() }

    fun config(ownPackage: String) = NotificationPolicy.Config(enabled, allowed, ownPackage)
}
