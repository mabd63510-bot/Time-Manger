package app.timemanger.android

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Small private store so reminders survive a reboot (the AlarmManager forgets them). */
class ReminderStore(context: Context) {
    private val prefs = context.getSharedPreferences("tm_reminders", Context.MODE_PRIVATE)

    fun all(): List<ReminderRules.Result.Ok> {
        val arr = JSONArray(prefs.getString("items", "[]"))
        return (0 until arr.length()).map {
            val o = arr.getJSONObject(it)
            ReminderRules.Result.Ok(o.getString("id"), o.getString("title"), o.getString("body"), o.getLong("at"))
        }
    }

    private fun save(items: List<ReminderRules.Result.Ok>) {
        val arr = JSONArray()
        items.forEach { arr.put(JSONObject().put("id", it.id).put("title", it.title).put("body", it.body).put("at", it.atMs)) }
        prefs.edit().putString("items", arr.toString()).apply()
    }

    fun put(r: ReminderRules.Result.Ok) = save(all().filter { it.id != r.id } + r)
    fun remove(id: String) = save(all().filter { it.id != id })
}
