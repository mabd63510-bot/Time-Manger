package app.timemanger.android

/**
 * Pure policy for the opt-in notification listener. Default is to capture nothing: the listener
 * component ships disabled, the in-app switch is off, and the package allowlist is empty.
 * Captured text is untrusted data and goes to the AI Inbox only; it is never run as instructions.
 */
object NotificationPolicy {
    const val MAX_TEXT_CHARS = 4_000

    data class Captured(
        val packageName: String,
        val title: String?,
        val text: String?,
        val ongoing: Boolean,
        val groupSummary: Boolean,
        val secret: Boolean,
    )

    data class Config(val enabled: Boolean, val allowedPackages: Set<String>, val ownPackage: String)

    sealed class Decision {
        data class Import(val title: String, val text: String) : Decision()
        data class Skip(val reason: String) : Decision()
    }

    fun evaluate(n: Captured, cfg: Config): Decision {
        if (!cfg.enabled) return Decision.Skip("disabled")
        if (n.packageName == cfg.ownPackage) return Decision.Skip("own_app")
        if (n.packageName !in cfg.allowedPackages) return Decision.Skip("package_not_allowed")
        if (n.ongoing) return Decision.Skip("ongoing")
        if (n.groupSummary) return Decision.Skip("group_summary")
        if (n.secret) return Decision.Skip("secret_visibility")
        val body = n.text?.trim().orEmpty()
        if (body.isEmpty()) return Decision.Skip("empty")
        val title = ("Notification from " + n.packageName + (n.title?.trim()?.takeIf { it.isNotEmpty() }?.let { ": $it" } ?: ""))
            .take(200)
        return Decision.Import(title, body.take(MAX_TEXT_CHARS))
    }

    /** Package names only: anything else is dropped so a bad allowlist can not smuggle text. */
    fun sanitizeAllowlist(input: List<String>): Set<String> =
        input.map { it.trim() }.filter { Regex("^[A-Za-z][A-Za-z0-9_]*([.][A-Za-z][A-Za-z0-9_]*)+$").matches(it) }
            .take(50).toSet()
}
