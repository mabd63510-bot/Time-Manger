package app.timemanger.android

/** Pure rules for content received through ACTION_SEND. Everything received is untrusted data. */
object SharePolicy {
    const val MAX_TEXT_CHARS = 500_000          // backend ImportTextIn limit
    const val MAX_FILE_BYTES = 20 * 1024 * 1024 // backend TM_MAX_UPLOAD_BYTES default
    private val FILE_EXTENSIONS = setOf("pdf", "docx", "pptx", "xlsx", "txt", "md", "ics", "csv", "zip")

    fun clipText(text: String): String = if (text.length > MAX_TEXT_CHARS) text.substring(0, MAX_TEXT_CHARS) else text

    fun title(subject: String?, sourcePackage: String?): String {
        val base = subject?.trim()?.takeIf { it.isNotEmpty() } ?: "Shared text"
        val suffix = sourcePackage?.let { " (from $it)" } ?: ""
        return (base + suffix).take(200)
    }

    /** Extension whitelist mirrors the backend adapters; the backend still re-checks by content. */
    fun acceptFile(name: String, size: Long): Boolean {
        if (size < 0 || size > MAX_FILE_BYTES) return false
        val ext = name.substringAfterLast('.', "").lowercase()
        return ext in FILE_EXTENSIONS
    }

    /** Display label only: never a path. */
    fun safeFileName(raw: String?): String {
        val last = (raw ?: "shared-file").substringAfterLast('/').substringAfterLast('\\')
        val cleaned = last.filter { it.code >= 0x20 && it != '"' }.take(200)
        return cleaned.ifBlank { "shared-file" }
    }
}
