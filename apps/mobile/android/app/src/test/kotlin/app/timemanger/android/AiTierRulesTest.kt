package app.timemanger.android

import org.junit.Assert.assertEquals
import org.junit.Test

class AiTierRulesTest {
    private fun f(ram: Long = 12_000, free: Long = 100_000, sdk: Int = 37, b64: Boolean = true, aicore: Boolean = true, low: Boolean = false) =
        AiTierRules.Facts(sdk, ram, free, b64, aicore, low)

    @Test fun flip8ClassPhoneGetsGemmaE2b() = assertEquals("gemma-4-e2b", AiTierRules.onDeviceModel(f()))
    @Test fun sixGbPhoneGetsSmallModel() = assertEquals("gemma-3-1b", AiTierRules.onDeviceModel(f(ram = 5_800)))
    @Test fun lowStorageFallsBack() {
        assertEquals("gemma-3-1b", AiTierRules.onDeviceModel(f(free = 4_000)))
        assertEquals("none", AiTierRules.onDeviceModel(f(free = 1_500)))
    }
    @Test fun oldOrWeakPhonesGetNone() {
        assertEquals("none", AiTierRules.onDeviceModel(f(ram = 4_000)))
        assertEquals("none", AiTierRules.onDeviceModel(f(b64 = false)))
        assertEquals("none", AiTierRules.onDeviceModel(f(low = true)))
        assertEquals("none", AiTierRules.onDeviceModel(f(sdk = 29)))
    }
    @Test fun geminiNanoNeedsAicore() {
        assertEquals("gemini-nano", AiTierRules.systemModel(f()))
        assertEquals("none", AiTierRules.systemModel(f(aicore = false)))
        assertEquals("none", AiTierRules.systemModel(f(sdk = 33)))
    }
}
