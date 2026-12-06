package app.timemanger.android

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import kotlin.concurrent.thread

/**
 * Opt-in listener. Declared android:enabled="false" in the manifest; NotificationCapturePlugin
 * enables the component only after the user turns the feature on, and Android additionally requires
 * the user to grant "Notification access" in system settings.
 */
class TmNotificationListener : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val cfg = CaptureStore(this).config(packageName)
        val extras = sbn.notification.extras
        val captured = NotificationPolicy.Captured(
            packageName = sbn.packageName,
            title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString(),
            text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString(),
            ongoing = sbn.isOngoing,
            groupSummary = (sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0,
            secret = sbn.notification.visibility == Notification.VISIBILITY_SECRET,
        )
        val decision = NotificationPolicy.evaluate(captured, cfg)
        if (decision is NotificationPolicy.Decision.Import) {
            val app = applicationContext
            thread(name = "tm-notif-import") {
                try {
                    PythonCore.importText(app, decision.title, decision.text)
                } catch (e: Exception) {
                    Log.w("TM_NOTIF", "import failed: ${e.javaClass.simpleName}") // never log content
                }
            }
        }
    }
}
