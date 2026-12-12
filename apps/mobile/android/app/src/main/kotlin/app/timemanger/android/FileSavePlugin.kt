package app.timemanger.android

import android.content.ContentValues
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

/**
 * Saves a file the web app made in memory (data export, memory export) to the phone's Downloads.
 * The Android WebView ignores `<a download>` on blob: URLs, so without this an export says it
 * downloaded but no file appears. Android 10+ uses MediaStore (no storage permission needed);
 * older versions use the app's own Downloads folder.
 */
@CapacitorPlugin(name = "FileSave")
class FileSavePlugin : Plugin() {
    @PluginMethod
    fun saveToDownloads(call: PluginCall) {
        val name = FileSaveRules.safeName(call.getString("filename"))
        val mime = FileSaveRules.safeMime(call.getString("mimeType"))
        val b64 = call.getString("base64")
        if (b64 == null || b64.length > FileSaveRules.MAX_BASE64_CHARS) return call.reject("rejected: missing or too large")
        val bytes = try {
            Base64.decode(b64, Base64.DEFAULT)
        } catch (e: IllegalArgumentException) {
            return call.reject("rejected: not base64")
        }
        try {
            val where = if (Build.VERSION.SDK_INT >= 29) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, name)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: return call.reject("failed: could not create the file")
                resolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return call.reject("failed: could not open the file")
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                uri.toString()
            } else {
                val dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir
                val file = File(dir, name)
                file.writeBytes(bytes)
                file.absolutePath
            }
            call.resolve(JSObject().put("name", name).put("uri", where).put("bytes", bytes.size))
        } catch (e: Exception) {
            call.reject("failed: ${e.javaClass.simpleName}")
        }
    }
}

/** Pure checks, unit-tested on the JVM. */
object FileSaveRules {
    /** About 60 MB of data; exports are far smaller. */
    const val MAX_BASE64_CHARS = 80_000_000

    private val allowedMime = Regex("^[a-z]+/[a-z0-9.+-]+$")

    /** A plain file name: no folders, no control or reserved characters, at most 120 characters. */
    fun safeName(raw: String?): String {
        val base = (raw ?: "").substringAfterLast('/').substringAfterLast('\\')
        val clean = base.replace(Regex("[\\u0000-\\u001f<>:\"|?*]"), "_").trim().trimStart('.')
        return clean.take(120).ifEmpty { "time-manger-export" }
    }

    fun safeMime(raw: String?): String {
        val m = (raw ?: "").substringBefore(';').trim().lowercase()
        return if (allowedMime.matches(m)) m else "application/octet-stream"
    }
}
