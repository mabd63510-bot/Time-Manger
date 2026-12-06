package app.timemanger.android

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build

/** Fires a stored reminder; also reschedules everything after a reboot. */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val store = ReminderStore(context)
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            store.all().forEach { ReminderScheduler.schedule(context, it) }
            return
        }
        val id = intent.getStringExtra(ReminderScheduler.EXTRA_ID) ?: return
        val r = store.all().firstOrNull { it.id == id } ?: return
        store.remove(id)
        if (Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        ReminderScheduler.ensureChannel(context)
        val open = android.app.PendingIntent.getActivity(
            context, 0, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            android.app.PendingIntent.FLAG_IMMUTABLE,
        )
        val n = Notification.Builder(context, ReminderScheduler.CHANNEL)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(r.title).setContentText(r.body).setContentIntent(open).setAutoCancel(true).build()
        context.getSystemService(NotificationManager::class.java).notify(r.id.hashCode(), n)
    }
}
