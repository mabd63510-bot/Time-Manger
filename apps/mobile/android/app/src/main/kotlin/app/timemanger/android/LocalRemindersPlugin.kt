package app.timemanger.android

import android.Manifest
import android.app.AlarmManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/** Local reminder notifications: POST_NOTIFICATIONS runtime permission (API 33+) and exact-alarm opt-in. */
@CapacitorPlugin(
    name = "LocalReminders",
    permissions = [Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS])],
)
class LocalRemindersPlugin : Plugin() {
    private fun state(): JSObject {
        val am = context.getSystemService(AlarmManager::class.java)
        val notif = if (Build.VERSION.SDK_INT < 33) "granted" else getPermissionState("notifications").toString()
        return JSObject().put("notifications", notif)
            .put("exactAlarms", Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms())
            .put("pending", ReminderStore(context).all().size)
    }

    @PluginMethod fun getState(call: PluginCall) = call.resolve(state())

    @PluginMethod
    fun requestPermission(call: PluginCall) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) call.resolve(state())
        else requestPermissionForAlias("notifications", call, "permissionResult")
    }

    @PermissionCallback
    private fun permissionResult(call: PluginCall) = call.resolve(state())

    /** Opens the system screen where the user may allow exact alarms (never required). */
    @PluginMethod
    fun openExactAlarmSettings(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= 31) {
            activity.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}")))
        }
        call.resolve(state())
    }

    @PluginMethod
    fun schedule(call: PluginCall) {
        val store = ReminderStore(context)
        val r = ReminderRules.validate(
            call.getString("id"), call.getString("title"), call.getString("body"),
            call.getLong("atEpochMs"), System.currentTimeMillis(), store.all().size,
        )
        when (r) {
            is ReminderRules.Result.Rejected -> call.reject("rejected: ${r.reason}")
            is ReminderRules.Result.Ok -> {
                ReminderScheduler.ensureChannel(context)
                store.put(r)
                ReminderScheduler.schedule(context, r)
                call.resolve(state())
            }
        }
    }

    @PluginMethod
    fun cancel(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("id required")
        ReminderStore(context).remove(id)
        ReminderScheduler.cancel(context, id)
        call.resolve(state())
    }
}
