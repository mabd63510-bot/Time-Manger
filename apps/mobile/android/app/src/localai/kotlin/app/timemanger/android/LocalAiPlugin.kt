package app.timemanger.android

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Content
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.Message
import com.google.ai.edge.litertlm.MessageCallback
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * On-device ASTA prototype: runs Gemma 4 E2B with Google LiteRT-LM entirely on the phone
 * (docs/phone/asta-on-phone-study.md, owner-approved 2026-12-12). Nothing leaves the phone.
 *
 * The model file is not in the APK (2.6 GB). It is looked up in the app's own folders:
 *   <external files>/models/gemma-4-E2B-it.litertlm   (where download() puts it; no storage permission needed)
 *   <internal files>/models/gemma-4-E2B-it.litertlm   (developer copy: adb shell ... | run-as app.timemanger.android ...)
 * download() fetches it once with Android's DownloadManager (Wi-Fi only, notification shown), from a
 * pinned Hugging Face commit, and checks its SHA-256 before it is used.
 *
 * JS API (window.Capacitor.Plugins.LocalAi):
 *   status()                         -> { modelPresent, modelPath, modelBytes, loaded, backend, busy }
 *   load({ backend: auto|cpu|gpu })  -> { backend, loadSeconds }
 *   generate({ prompt, system?, maxTokens? }) -> { text, seconds, firstTokenSeconds, outputChars, decodeTokensPerSecond? }
 *       streams "partial" events { text } while it writes
 *   cancel(), unload()
 *   download() -> { state }   downloadStatus() -> { state: none|running|paused|verifying|done|failed, bytes, total, reason? }
 *   cancelDownload()
 */
@CapacitorPlugin(name = "LocalAi")
class LocalAiPlugin : Plugin() {
    private val worker: ExecutorService = Executors.newSingleThreadExecutor()

    @Volatile private var engine: Engine? = null
    @Volatile private var engineBackend: String? = null
    @Volatile private var running: Conversation? = null
    @Volatile private var busy = false
    private val verifier: ExecutorService = Executors.newSingleThreadExecutor()
    @Volatile private var verifying = false
    @Volatile private var verifyError: String? = null

    private fun modelCandidates(): List<File> = listOfNotNull(
        context.getExternalFilesDir(null)?.let { File(File(it, "models"), LocalAiRules.MODEL_FILE) },
        File(File(context.filesDir, "models"), LocalAiRules.MODEL_FILE),
    )

    private fun findModel(): File? {
        val files = modelCandidates()
        val picked = LocalAiRules.pickModel(files.map { it.absolutePath to (if (it.isFile) it.length() else -1L) })
        return picked?.let { File(it) }
    }

    @PluginMethod
    fun status(call: PluginCall) {
        val model = findModel()
        call.resolve(
            JSObject()
                .put("modelPresent", model != null)
                // When missing: the developer copy target (adb can write it through run-as; the shared app folder is hidden from adb copies).
                .put("modelPath", model?.absolutePath ?: modelCandidates().last().absolutePath)
                .put("modelBytes", model?.length() ?: 0L)
                .put("loaded", engine != null)
                .put("backend", engineBackend)
                .put("busy", busy),
        )
    }

    @PluginMethod
    fun load(call: PluginCall) {
        val model = findModel() ?: return call.reject("The model file is not on this phone yet.", "NO_MODEL")
        val requested = call.getString("backend", "auto") ?: "auto"
        worker.execute {
            engine?.let { return@execute call.resolve(JSObject().put("backend", engineBackend).put("loadSeconds", 0.0)) }
            val started = SystemClock.elapsedRealtime()
            var lastError: Throwable? = null
            for (choice in LocalAiRules.backendOrder(requested, isEmulator())) {
                try {
                    val backend = if (choice == "gpu") Backend.GPU() else Backend.CPU()
                    val e = Engine(
                        EngineConfig(
                            modelPath = model.absolutePath,
                            backend = backend,
                            maxNumTokens = LocalAiRules.CONTEXT_TOKENS,
                            cacheDir = context.cacheDir.path,
                        ),
                    )
                    e.initialize()
                    engine = e
                    engineBackend = choice
                    val seconds = (SystemClock.elapsedRealtime() - started) / 1000.0
                    return@execute call.resolve(JSObject().put("backend", choice).put("loadSeconds", seconds))
                } catch (t: Throwable) {
                    lastError = t
                }
            }
            call.reject("Could not start the on-device model: ${lastError?.message ?: "unknown error"}", "LOAD_FAILED")
        }
    }

    @PluginMethod
    fun generate(call: PluginCall) {
        val prompt = LocalAiRules.clip(call.getString("prompt", "") ?: "")
        if (prompt.isBlank()) return call.reject("Write a question first.", "EMPTY")
        val system = LocalAiRules.clip(call.getString("system", "") ?: "")
        val maxTokens = LocalAiRules.clampMaxTokens(call.getInt("maxTokens"))
        val e = engine ?: return call.reject("Load the on-device model first.", "NOT_LOADED")
        if (busy) return call.reject("ASTA is still answering the last question.", "BUSY")
        busy = true
        worker.execute {
            val started = SystemClock.elapsedRealtime()
            var firstAt = -1L
            val text = StringBuilder()
            var pieces = 0
            val conversation = try {
                e.createConversation(
                    ConversationConfig(
                        systemInstruction = if (system.isBlank()) null else Contents.of(system),
                        maxOutputToken = maxTokens,
                    ),
                )
            } catch (t: Throwable) {
                busy = false
                return@execute call.reject("Could not start a conversation: ${t.message}", "FAILED")
            }
            running = conversation
            val done = java.util.concurrent.CountDownLatch(1)
            var failure: Throwable? = null
            conversation.sendMessageAsync(
                prompt,
                object : MessageCallback {
                    override fun onMessage(message: Message) {
                        val piece = textOf(message)
                        if (piece.isEmpty()) return
                        if (firstAt < 0) firstAt = SystemClock.elapsedRealtime()
                        text.append(piece)
                        pieces++
                        notifyListeners("partial", JSObject().put("text", piece))
                    }

                    override fun onDone() = done.countDown()

                    override fun onError(throwable: Throwable) {
                        failure = throwable
                        done.countDown()
                    }
                },
            )
            done.await()
            val ended = SystemClock.elapsedRealtime()
            val seconds = (ended - started) / 1000.0
            val out = JSObject()
                .put("text", text.toString())
                .put("seconds", seconds)
                .put("firstTokenSeconds", if (firstAt < 0) null else (firstAt - started) / 1000.0)
                .put("outputChars", text.length)
                .put("backend", engineBackend)
                .put("decodeTokens", pieces)
            // The model streams about one token per piece, so pieces per second after the first is the writing speed.
            LocalAiRules.streamRate(pieces, firstAt, ended)?.let { out.put("decodeTokensPerSecond", it) }
            running = null
            try {
                conversation.close()
            } catch (_: Throwable) {
            }
            busy = false
            val err = failure
            if (err != null && text.isEmpty()) call.reject("The on-device model stopped: ${err.message}", "FAILED") else call.resolve(out)
        }
    }

    // ---- one-time model download -------------------------------------------------------------

    private val prefs get() = context.getSharedPreferences("local_ai", Context.MODE_PRIVATE)
    private fun downloadManager() = context.getSystemService(DownloadManager::class.java)
    private fun partFile(): File? = context.getExternalFilesDir(null)?.let { File(File(it, "models"), LocalAiRules.MODEL_FILE + ".download") }

    @PluginMethod
    fun download(call: PluginCall) {
        if (findModel() != null) return call.resolve(JSObject().put("state", "done"))
        val dir = context.getExternalFilesDir(null) ?: return call.reject("No app storage on this phone.", "NO_STORAGE")
        val existing = prefs.getLong("downloadId", -1L)
        if (existing >= 0 && LocalAiRules.downloadState(queryStatus(existing)?.first, verifying) in setOf("running", "paused")) {
            return call.resolve(JSObject().put("state", "running"))
        }
        if (dir.usableSpace < LocalAiRules.MODEL_BYTES + LocalAiRules.SPARE_BYTES) {
            return call.reject("Not enough free storage: the model needs 2.6 GB plus some room.", "NO_SPACE")
        }
        partFile()?.delete()
        verifyError = null
        val req = DownloadManager.Request(Uri.parse(LocalAiRules.MODEL_URL))
            .setTitle("ASTA model (Gemma 4 E2B)")
            .setDescription("2.6 GB, downloaded once")
            .setAllowedOverMetered(false)
            .setAllowedOverRoaming(false)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
            .setDestinationInExternalFilesDir(context, "models", LocalAiRules.MODEL_FILE + ".download")
        val id = downloadManager().enqueue(req)
        prefs.edit().putLong("downloadId", id).apply()
        call.resolve(JSObject().put("state", "running"))
    }

    /** (DownloadManager status, bytes so far, total bytes, reason) or null when the id is unknown. */
    private fun queryStatus(id: Long): Pair<Int, LongArray>? {
        downloadManager().query(DownloadManager.Query().setFilterById(id)).use { c ->
            if (!c.moveToFirst()) return null
            val status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
            val bytes = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
            val total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
            val reason = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON))
            return status to longArrayOf(bytes, total, reason)
        }
    }

    @PluginMethod
    fun downloadStatus(call: PluginCall) {
        if (findModel() != null) return call.resolve(JSObject().put("state", "done").put("bytes", LocalAiRules.MODEL_BYTES).put("total", LocalAiRules.MODEL_BYTES))
        verifyError?.let { return call.resolve(JSObject().put("state", "failed").put("reason", it)) }
        val id = prefs.getLong("downloadId", -1L)
        val q = if (id >= 0) queryStatus(id) else null
        val state = LocalAiRules.downloadState(q?.first, verifying)
        val out = JSObject().put("state", state).put("bytes", q?.second?.get(0) ?: 0L).put("total", q?.second?.get(1) ?: LocalAiRules.MODEL_BYTES)
        if (state == "failed") out.put("reason", "Download stopped (code ${q?.second?.get(2)}).")
        if (q?.first == DownloadManager.STATUS_SUCCESSFUL && !verifying) startVerify()
        call.resolve(out.put("state", if (q?.first == DownloadManager.STATUS_SUCCESSFUL) "verifying" else state))
    }

    /** Checks size and SHA-256 of the finished download, then renames it so findModel() sees it. */
    private fun startVerify() {
        val part = partFile() ?: return
        verifying = true
        verifier.execute {
            try {
                val ok = part.length() == LocalAiRules.MODEL_BYTES && sha256(part) == LocalAiRules.MODEL_SHA256
                if (ok) {
                    val target = File(part.parentFile, LocalAiRules.MODEL_FILE)
                    if (!part.renameTo(target)) verifyError = "The downloaded file could not be moved into place."
                } else {
                    part.delete()
                    verifyError = "The downloaded file was damaged and was deleted. Try again."
                }
                prefs.edit().remove("downloadId").apply()
            } catch (t: Throwable) {
                verifyError = "Could not check the downloaded file: ${t.message}"
            } finally {
                verifying = false
            }
        }
    }

    private fun sha256(file: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        file.inputStream().buffered(1 shl 20).use { input ->
            val buf = ByteArray(1 shl 20)
            while (true) {
                val n = input.read(buf)
                if (n < 0) break
                md.update(buf, 0, n)
            }
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    @PluginMethod
    fun cancelDownload(call: PluginCall) {
        val id = prefs.getLong("downloadId", -1L)
        if (id >= 0) downloadManager().remove(id)
        prefs.edit().remove("downloadId").apply()
        partFile()?.delete()
        verifyError = null
        call.resolve()
    }

    // ---- generation control ---------------------------------------------------------------------

    @PluginMethod
    fun cancel(call: PluginCall) {
        try {
            running?.cancelProcess()
        } catch (_: Throwable) {
        }
        call.resolve()
    }

    @PluginMethod
    fun unload(call: PluginCall) {
        worker.execute {
            try {
                engine?.close()
            } catch (_: Throwable) {
            }
            engine = null
            engineBackend = null
            call.resolve()
        }
    }

    override fun handleOnDestroy() {
        worker.execute {
            try {
                engine?.close()
            } catch (_: Throwable) {
            }
            engine = null
        }
        worker.shutdown()
        verifier.shutdown()
        super.handleOnDestroy()
    }

    private fun textOf(message: Message): String =
        message.contents.contents.filterIsInstance<Content.Text>().joinToString("") { it.text }

    private fun isEmulator(): Boolean =
        Build.HARDWARE == "ranchu" || Build.HARDWARE == "goldfish" || Build.FINGERPRINT.contains("generic")
}

/** Pure rules, unit-tested on the JVM. */
object LocalAiRules {
    const val MODEL_FILE = "gemma-4-E2B-it.litertlm"

    /** The real file is 2,588,147,712 bytes; anything far smaller is a broken or partial copy. */
    const val MIN_MODEL_BYTES = 2_000_000_000L
    const val MODEL_BYTES = 2_588_147_712L
    const val MODEL_SHA256 = "181938105e0eefd105961417e8da75903eacda102c4fce9ce90f50b97139a63c"

    /** Pinned to one Hugging Face commit so the file cannot change under us (Apache-2.0, not gated). */
    const val MODEL_URL =
        "https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/0cf3bf1bda4b23e529296ca85ea8ba97807e027c/gemma-4-E2B-it.litertlm"

    /** Room left after the download, so the phone does not run out of storage. */
    const val SPARE_BYTES = 1_000_000_000L

    /** Context window (prompt + answer). Small enough for the KV cache to fit next to the model on a 12 GB phone. */
    const val CONTEXT_TOKENS = 4096
    const val DEFAULT_MAX_TOKENS = 512
    const val MAX_PROMPT_CHARS = 8000

    /** First candidate (path, size; size < 0 = missing) that looks like the complete model. */
    fun pickModel(candidates: List<Pair<String, Long>>): String? =
        candidates.firstOrNull { (path, size) -> path.endsWith(".litertlm") && size >= MIN_MODEL_BYTES }?.first

    /** GPU first on real phones (faster, cooler); CPU only on the emulator, which has no OpenCL. CPU is always the fallback. */
    fun backendOrder(requested: String, emulator: Boolean): List<String> = when (requested.lowercase()) {
        "cpu" -> listOf("cpu")
        "gpu" -> listOf("gpu", "cpu")
        else -> if (emulator) listOf("cpu") else listOf("gpu", "cpu")
    }

    fun clampMaxTokens(requested: Int?): Int = (requested ?: DEFAULT_MAX_TOKENS).coerceIn(16, 2048)

    /** DownloadManager status (null = no download) to the card's state. Codes: 1 pending, 2 running, 4 paused, 8 done, 16 failed. */
    fun downloadState(status: Int?, verifying: Boolean): String = when {
        verifying -> "verifying"
        status == null -> "none"
        status == 1 || status == 2 -> "running"
        status == 4 -> "paused"
        status == 8 -> "verifying"
        status == 16 -> "failed"
        else -> "none"
    }

    /** Pieces per second after the first piece arrived; null when there is too little to measure. */
    fun streamRate(pieces: Int, firstAtMs: Long, endMs: Long): Double? {
        if (pieces < 2 || firstAtMs < 0 || endMs <= firstAtMs) return null
        return (pieces - 1) * 1000.0 / (endMs - firstAtMs)
    }

    fun clip(text: String): String = if (text.length <= MAX_PROMPT_CHARS) text else text.substring(0, MAX_PROMPT_CHARS)
}
