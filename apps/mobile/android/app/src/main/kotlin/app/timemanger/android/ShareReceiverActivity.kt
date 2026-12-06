package app.timemanger.android

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.widget.Toast
import java.net.URLEncoder
import kotlin.concurrent.thread

/**
 * Receives ACTION_SEND / ACTION_SEND_MULTIPLE and files the content in the AI Inbox through the same
 * import API the web app uses (/imports/text, /imports/files). No UI of its own and no permission
 * prompt: access to a shared content:// stream is a temporary grant from the sender. The content is
 * untrusted data; proposals wait for review in the AI Inbox and nothing is executed.
 */
class ShareReceiverActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val intent = intent
        val action = intent?.action
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) {
            finish(); return
        }
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)
        val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
        val streams: List<Uri> = when (action) {
            Intent.ACTION_SEND -> listOfNotNull(streamExtra(intent))
            else -> streamListExtra(intent)
        }
        val sender = referrer?.host
        val app = applicationContext
        thread(name = "tm-share") {
            var ok = 0
            var failed = 0
            try {
                if (!text.isNullOrBlank()) {
                    val r = PythonCore.importText(app, SharePolicy.title(subject, sender), SharePolicy.clipText(text))
                    Log.i("TM_SHARE", "text import status=" + r.optInt("status"))
                    if (r.optInt("status") in 200..299) ok++ else failed++
                }
                for (uri in streams) {
                    if (importStream(uri)) ok++ else failed++
                }
            } catch (e: Exception) {
                Log.w("TM_SHARE", "share import failed: ${e.javaClass.simpleName}")
                failed++
            }
            runOnUiThread {
                Toast.makeText(app, if (failed == 0 && ok > 0) getString(R.string.share_ok) else getString(R.string.share_failed), Toast.LENGTH_LONG).show()
                finish()
            }
        }
    }

    private fun importStream(uri: Uri): Boolean {
        if (uri.scheme != "content") return false          // never file:// (path traversal, other apps' files)
        val name = SharePolicy.safeFileName(uri.lastPathSegment)
        val bytes = contentResolver.openInputStream(uri)?.use { input ->
            val out = java.io.ByteArrayOutputStream()
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n < 0) break
                out.write(buf, 0, n)
                if (out.size() > SharePolicy.MAX_FILE_BYTES) return false
            }
            out.toByteArray()
        } ?: return false
        if (!SharePolicy.acceptFile(name, bytes.size.toLong())) return false
        val headers = mapOf(
            "content-type" to "application/octet-stream",
            "x-filename" to URLEncoder.encode(name, "UTF-8").replace("+", "%20"),
            "x-time-manger-client" to "web",
            "origin" to ApiGuard.APP_ORIGIN,
        )
        val r = PythonCore.request(applicationContext, "POST", "/api/v1/imports/files", headers, bytes)
        return r.optInt("status") in 200..299
    }

    @Suppress("DEPRECATION")
    private fun streamExtra(i: Intent): Uri? =
        if (android.os.Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else i.getParcelableExtra(Intent.EXTRA_STREAM)

    @Suppress("DEPRECATION")
    private fun streamListExtra(i: Intent): List<Uri> =
        (if (android.os.Build.VERSION.SDK_INT >= 33) i.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else i.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)) ?: emptyList()
}
