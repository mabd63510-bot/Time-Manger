package app.timemanger.android

/**
 * Pure policy for requests the page sends to the in-process backend. Mirrors the desktop proxy
 * (apps/desktop/src-tauri/src/proxy.rs): only /api/v1, a method whitelist, a header whitelist,
 * a same-origin check and a body cap. The page never supplies Authorization or Host.
 */
object ApiGuard {
    const val APP_ORIGIN = "https://localhost"
    private const val BACKSLASH = 92.toChar()
    const val MAX_BODY_BYTES = 21 * 1024 * 1024
    private val METHODS = setOf("GET", "POST", "PATCH", "PUT", "DELETE")
    private val HEADERS = setOf(
        "content-type", "accept", "accept-language", "x-time-manger-client", "x-filename", "origin",
    )

    sealed class Verdict {
        data class Allowed(val method: String, val path: String, val headers: Map<String, String>) : Verdict()
        data class Denied(val reason: String) : Verdict()
    }

    fun check(method: String, path: String, headers: Map<String, String>, bodyBytes: Int): Verdict {
        val m = method.uppercase()
        if (m !in METHODS) return Verdict.Denied("method_not_allowed")
        if (!path.startsWith("/api/v1/")) return Verdict.Denied("path_outside_api")
        val pathOnly = path.substringBefore('?')
        val lowered = pathOnly.lowercase()
        if (pathOnly.contains("..") || pathOnly.contains("//") || pathOnly.contains(BACKSLASH) ||
            lowered.contains("%2e") || lowered.contains("%2f") || lowered.contains("%5c")
        ) return Verdict.Denied("path_not_normalised")
        if (path.any { it.code < 0x20 || it.code == 0x7f }) return Verdict.Denied("control_character")
        if (bodyBytes > MAX_BODY_BYTES) return Verdict.Denied("body_too_large")
        val kept = LinkedHashMap<String, String>()
        for ((k, v) in headers) {
            val key = k.lowercase()
            if (key !in HEADERS) continue
            if (v.any { it == '\r' || it == '\n' }) return Verdict.Denied("header_injection")
            kept[key] = v
        }
        val origin = kept["origin"]
        if (origin != null && origin != APP_ORIGIN) return Verdict.Denied("origin_not_allowed")
        return Verdict.Allowed(m, path, kept)
    }
}
