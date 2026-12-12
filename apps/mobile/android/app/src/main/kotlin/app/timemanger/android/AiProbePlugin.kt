package app.timemanger.android

import android.app.ActivityManager
import android.content.pm.PackageManager
import android.os.Build
import android.os.Environment
import android.os.StatFs
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Reports what this phone can do for on-device ASTA, without downloading or loading anything.
 * Used to pick the AI path at run time (docs/phone/asta-on-phone-study.md):
 *   on-device Gemma (LiteRT-LM)  ·  Gemini Nano (Android AICore)  ·  the user's own computer  ·  AI off.
 * Reads only device facts (RAM, storage, chip, Android version, whether AICore is installed); no user data.
 */
@CapacitorPlugin(name = "AiProbe")
class AiProbePlugin : Plugin() {
    @PluginMethod
    fun getCapabilities(call: PluginCall) {
        val am = context.getSystemService(ActivityManager::class.java)
        val mem = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        val stat = StatFs(Environment.getDataDirectory().path)
        val aicore = try {
            context.packageManager.getPackageInfo(AiTierRules.AICORE_PACKAGE, 0)
            true
        } catch (e: PackageManager.NameNotFoundException) {
            false
        }
        val facts = AiTierRules.Facts(
            sdk = Build.VERSION.SDK_INT,
            totalRamMb = mem.totalMem / (1024 * 1024),
            freeStorageMb = stat.availableBytes / (1024 * 1024),
            is64Bit = Build.SUPPORTED_64_BIT_ABIS.isNotEmpty(),
            aicoreInstalled = aicore,
            lowRamDevice = am.isLowRamDevice,
        )
        val soc = if (Build.VERSION.SDK_INT >= 31) "${Build.SOC_MANUFACTURER} ${Build.SOC_MODEL}" else Build.HARDWARE
        val out = JSObject()
            .put("sdk", facts.sdk)
            .put("release", Build.VERSION.RELEASE)
            .put("device", "${Build.MANUFACTURER} ${Build.MODEL}")
            .put("soc", soc)
            .put("abis", Build.SUPPORTED_ABIS.joinToString(","))
            .put("totalRamMb", facts.totalRamMb)
            .put("availRamMb", mem.availMem / (1024 * 1024))
            .put("freeStorageMb", facts.freeStorageMb)
            .put("aicoreInstalled", facts.aicoreInstalled)
            .put("onDeviceModel", AiTierRules.onDeviceModel(facts))
            .put("systemModel", AiTierRules.systemModel(facts))
        call.resolve(out)
    }
}

/** Pure rules, unit-tested on the JVM. Thresholds come from the study's measurements and published model sizes. */
object AiTierRules {
    const val AICORE_PACKAGE = "com.google.android.aicore"

    data class Facts(
        val sdk: Int,
        val totalRamMb: Long,
        val freeStorageMb: Long,
        val is64Bit: Boolean,
        val aicoreInstalled: Boolean,
        val lowRamDevice: Boolean,
    )

    /**
     * Which downloadable model fits: Gemma 4 E2B (~2.6 GB file, ~3 GB RAM while running) needs a
     * 64-bit phone with 8 GB+ RAM; Gemma 3 1B (~1 GB) is the small fallback for 6 GB phones.
     * Free storage must hold the file twice (download + unpack) so the phone is never filled up.
     */
    fun onDeviceModel(f: Facts): String = when {
        !f.is64Bit || f.lowRamDevice || f.sdk < 31 -> "none"
        f.totalRamMb >= 7_000 && f.freeStorageMb >= 2 * 2_600 -> "gemma-4-e2b"
        f.totalRamMb >= 5_000 && f.freeStorageMb >= 2 * 1_000 -> "gemma-3-1b"
        else -> "none"
    }

    /** Gemini Nano runs inside Android's AICore service; it needs AICore and a recent Android. */
    fun systemModel(f: Facts): String = if (f.aicoreInstalled && f.sdk >= 34) "gemini-nano" else "none"
}
