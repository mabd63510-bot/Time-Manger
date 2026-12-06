package app.timemanger.android

import android.content.Context
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import com.chaquo.python.Python
import com.chaquo.python.PyObject
import com.chaquo.python.android.AndroidPlatform
import org.json.JSONObject

/** Owns the in-process Python interpreter (Chaquopy). No sockets: calls go straight to tm_bridge.py. */
object PythonCore {
    private const val TAG = "TM_METRIC"
    @Volatile private var bridge: PyObject? = null
    @Volatile var lastStatus: JSONObject = JSONObject().put("ready", false)
        private set

    @Synchronized
    fun ensureStarted(context: Context): JSONObject {
        bridge?.let { return lastStatus }
        val t0 = SystemClock.elapsedRealtime()
        val app = context.applicationContext
        if (!Python.isStarted()) Python.start(AndroidPlatform(app))
        val t1 = SystemClock.elapsedRealtime()
        val module = Python.getInstance().getModule("tm_bridge")
        val dataDir = java.io.File(app.filesDir, "tm-data").absolutePath
        val status = JSONObject(module.callAttr("start", dataDir).toString())
        bridge = module
        status.put("interpreter_ms", t1 - t0).put("total_ms", SystemClock.elapsedRealtime() - t0)
        lastStatus = status
        Log.i(TAG, "python_core_started $status")
        return status
    }

    /** Runs one API call in-process. [ApiGuard] must have been applied by the caller. */
    fun request(context: Context, method: String, path: String, headers: Map<String, String>, body: ByteArray): JSONObject {
        ensureStarted(context)
        val h = JSONObject(headers).toString()
        val raw = bridge!!.callAttr("request", method, path, h, Base64.encodeToString(body, Base64.NO_WRAP))
        return JSONObject(raw.toString())
    }

    fun importText(context: Context, title: String, text: String): JSONObject {
        ensureStarted(context)
        return JSONObject(bridge!!.callAttr("import_text", text, title).toString())
    }

    fun selfTest(context: Context): JSONObject {
        ensureStarted(context)
        return JSONObject(bridge!!.callAttr("self_test").toString())
    }
}
