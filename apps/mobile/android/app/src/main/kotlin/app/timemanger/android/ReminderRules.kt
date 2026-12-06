package app.timemanger.android

/** Pure rules for local reminder notifications. */
object ReminderRules {
    const val MAX_PENDING = 64
    private const val MAX_AHEAD_MS = 5L * 366 * 24 * 3600 * 1000
    private val ID = Regex("^[A-Za-z0-9_-]{1,64}$")

    sealed class Result {
        data class Ok(val id: String, val title: String, val body: String, val atMs: Long) : Result()
        data class Rejected(val reason: String) : Result()
    }

    fun validate(id: String?, title: String?, body: String?, atMs: Long?, nowMs: Long, pending: Int): Result {
        if (id == null || !ID.matches(id)) return Result.Rejected("bad_id")
        if (atMs == null || atMs <= nowMs) return Result.Rejected("not_in_future")
        if (atMs - nowMs > MAX_AHEAD_MS) return Result.Rejected("too_far")
        if (pending >= MAX_PENDING) return Result.Rejected("too_many")
        val t = title?.trim().orEmpty()
        if (t.isEmpty()) return Result.Rejected("empty_title")
        return Result.Ok(id, t.take(120), body?.trim().orEmpty().take(300), atMs)
    }

    /** Past-due reminders after a reboot are shown once, soon, instead of being lost. */
    fun rescheduleTime(atMs: Long, nowMs: Long): Long = if (atMs <= nowMs) nowMs + 5_000 else atMs
}
