package app.timemanger.android

import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Opt-in notification capture: state, allowlist, system "Notification access" permission flow. */
@CapacitorPlugin(name = "NotificationCapture")
class NotificationCapturePlugin : Plugin() {
    private val component get() = ComponentName(context, TmNotificationListener::class.java)

    private fun state(): JSObject {
        val store = CaptureStore(context)
        val granted = NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)
        return JSObject().put("enabled", store.enabled).put("systemAccessGranted", granted)
            .put("allowedPackages", JSArray(store.allowed.sorted()))
    }

    @PluginMethod fun getState(call: PluginCall) = call.resolve(state())

    @PluginMethod
    fun setAllowedPackages(call: PluginCall) {
        val arr = call.getArray("packages") ?: return call.reject("packages required")
        val list = (0 until arr.length()).map { arr.getString(it) }
        CaptureStore(context).allowed = NotificationPolicy.sanitizeAllowlist(list)
        call.resolve(state())
    }

    /** Turning on enables the service component, then sends the user to the system grant screen. */
    @PluginMethod
    fun enable(call: PluginCall) {
        CaptureStore(context).enabled = true
        context.packageManager.setComponentEnabledSetting(component, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
        activity.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        call.resolve(state())
    }

    @PluginMethod
    fun disable(call: PluginCall) {
        CaptureStore(context).enabled = false
        context.packageManager.setComponentEnabledSetting(component, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP)
        call.resolve(state())
    }
}
