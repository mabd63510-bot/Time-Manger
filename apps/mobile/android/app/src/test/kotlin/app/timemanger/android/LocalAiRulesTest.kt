package app.timemanger.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LocalAiRulesTest {
    private val full = 2_588_147_712L

    @Test
    fun picksTheFirstCompleteModel() {
        val picked = LocalAiRules.pickModel(
            listOf(
                "/ext/models/gemma-4-E2B-it.litertlm" to -1L,
                "/int/models/gemma-4-E2B-it.litertlm" to full,
            ),
        )
        assertEquals("/int/models/gemma-4-E2B-it.litertlm", picked)
    }

    @Test
    fun ignoresAPartialCopy() {
        assertNull(LocalAiRules.pickModel(listOf("/ext/models/gemma-4-E2B-it.litertlm" to 900_000_000L)))
    }

    @Test
    fun ignoresOtherFileTypes() {
        assertNull(LocalAiRules.pickModel(listOf("/ext/models/gemma.bin" to full)))
    }

    @Test
    fun backendOrderPrefersGpuOnPhonesAndCpuOnTheEmulator() {
        assertEquals(listOf("gpu", "cpu"), LocalAiRules.backendOrder("auto", emulator = false))
        assertEquals(listOf("cpu"), LocalAiRules.backendOrder("auto", emulator = true))
        assertEquals(listOf("cpu"), LocalAiRules.backendOrder("CPU", emulator = false))
        assertEquals(listOf("gpu", "cpu"), LocalAiRules.backendOrder("gpu", emulator = true))
    }

    @Test
    fun answerLengthIsClamped() {
        assertEquals(512, LocalAiRules.clampMaxTokens(null))
        assertEquals(16, LocalAiRules.clampMaxTokens(1))
        assertEquals(2048, LocalAiRules.clampMaxTokens(100_000))
    }

    @Test
    fun writingSpeedCountsPiecesAfterTheFirst() {
        assertEquals(10.0, LocalAiRules.streamRate(21, 1_000, 3_000)!!, 0.001)
        assertNull(LocalAiRules.streamRate(1, 1_000, 3_000))
        assertNull(LocalAiRules.streamRate(5, -1, 3_000))
    }

    @Test
    fun downloadStatesMapFromDownloadManager() {
        assertEquals("none", LocalAiRules.downloadState(null, verifying = false))
        assertEquals("running", LocalAiRules.downloadState(1, verifying = false))
        assertEquals("running", LocalAiRules.downloadState(2, verifying = false))
        assertEquals("paused", LocalAiRules.downloadState(4, verifying = false))
        assertEquals("verifying", LocalAiRules.downloadState(8, verifying = false))
        assertEquals("failed", LocalAiRules.downloadState(16, verifying = false))
        assertEquals("verifying", LocalAiRules.downloadState(null, verifying = true))
    }

    @Test
    fun downloadIsPinnedToOneCommitOverHttps() {
        assertEquals(true, LocalAiRules.MODEL_URL.startsWith("https://huggingface.co/litert-community/"))
        assertEquals(true, LocalAiRules.MODEL_URL.contains("/resolve/0cf3bf1b"))
        assertEquals(64, LocalAiRules.MODEL_SHA256.length)
        assertEquals(true, LocalAiRules.MODEL_BYTES >= LocalAiRules.MIN_MODEL_BYTES)
    }

    @Test
    fun longPromptsAreCut() {
        assertEquals(LocalAiRules.MAX_PROMPT_CHARS, LocalAiRules.clip("x".repeat(20_000)).length)
        assertEquals("hi", LocalAiRules.clip("hi"))
    }
}
