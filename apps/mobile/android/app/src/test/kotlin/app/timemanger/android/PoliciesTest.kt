package app.timemanger.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ApiGuardTest {
    private fun check(m: String = "GET", p: String = "/api/v1/tasks", h: Map<String, String> = emptyMap(), n: Int = 0) =
        ApiGuard.check(m, p, h, n)

    @Test fun allowsApiPaths() = assertTrue(check() is ApiGuard.Verdict.Allowed)
    @Test fun rejectsOtherPaths() = assertEquals(ApiGuard.Verdict.Denied("path_outside_api"), check(p = "/index.html"))
    @Test fun rejectsTraversal() {
        assertTrue(check(p = "/api/v1/../x") is ApiGuard.Verdict.Denied)
        assertTrue(check(p = "/api/v1/%2e%2e/x") is ApiGuard.Verdict.Denied)
        assertTrue(check(p = "/api/v1//x") is ApiGuard.Verdict.Denied)
    }
    @Test fun rejectsMethods() = assertEquals(ApiGuard.Verdict.Denied("method_not_allowed"), check(m = "TRACE"))
    @Test fun stripsAuthorizationAndHost() {
        val v = check(h = mapOf("Authorization" to "Bearer x", "Host" to "evil", "Content-Type" to "application/json")) as ApiGuard.Verdict.Allowed
        assertEquals(setOf("content-type"), v.headers.keys)
    }
    @Test fun rejectsForeignOrigin() = assertEquals(ApiGuard.Verdict.Denied("origin_not_allowed"), check(h = mapOf("Origin" to "https://evil.example")))
    @Test fun acceptsOwnOrigin() = assertTrue(check(h = mapOf("Origin" to ApiGuard.APP_ORIGIN)) is ApiGuard.Verdict.Allowed)
    @Test fun capsBody() = assertEquals(ApiGuard.Verdict.Denied("body_too_large"), check(m = "POST", n = ApiGuard.MAX_BODY_BYTES + 1))
    @Test fun rejectsHeaderInjection() = assertEquals(ApiGuard.Verdict.Denied("header_injection"), check(h = mapOf("x-filename" to "a\r\nX: y")))
}

class SharePolicyTest {
    @Test fun clipsText() = assertEquals(SharePolicy.MAX_TEXT_CHARS, SharePolicy.clipText("a".repeat(SharePolicy.MAX_TEXT_CHARS + 10)).length)
    @Test fun titleDefaultsAndCaps() {
        assertEquals("Shared text (from com.x)", SharePolicy.title("  ", "com.x"))
        assertEquals(200, SharePolicy.title("t".repeat(500), null).length)
    }
    @Test fun acceptsKnownTypesOnly() {
        assertTrue(SharePolicy.acceptFile("Syllabus.PDF", 100))
        assertFalse(SharePolicy.acceptFile("run.exe", 100))
        assertFalse(SharePolicy.acceptFile("big.pdf", SharePolicy.MAX_FILE_BYTES + 1L))
    }
    @Test fun fileNameIsNeverAPath() {
        assertEquals("passwd", SharePolicy.safeFileName("../../etc/passwd"))
        assertEquals("shared-file", SharePolicy.safeFileName(null))
    }
}

class NotificationPolicyTest {
    private val cfg = NotificationPolicy.Config(true, setOf("com.chat"), "app.timemanger.android")
    private fun n(pkg: String = "com.chat", text: String? = "Exam moved to Monday", ongoing: Boolean = false, secret: Boolean = false) =
        NotificationPolicy.Captured(pkg, "Group", text, ongoing, false, secret)

    @Test fun offByDefault() =
        assertEquals(NotificationPolicy.Decision.Skip("disabled"), NotificationPolicy.evaluate(n(), cfg.copy(enabled = false)))
    @Test fun emptyAllowlistCapturesNothing() =
        assertEquals(NotificationPolicy.Decision.Skip("package_not_allowed"), NotificationPolicy.evaluate(n(), cfg.copy(allowedPackages = emptySet())))
    @Test fun importsAllowedPackage() = assertTrue(NotificationPolicy.evaluate(n(), cfg) is NotificationPolicy.Decision.Import)
    @Test fun skipsOwnOngoingSecretAndEmpty() {
        assertEquals(NotificationPolicy.Decision.Skip("own_app"), NotificationPolicy.evaluate(n("app.timemanger.android"), cfg.copy(allowedPackages = setOf("app.timemanger.android"))))
        assertEquals(NotificationPolicy.Decision.Skip("ongoing"), NotificationPolicy.evaluate(n(ongoing = true), cfg))
        assertEquals(NotificationPolicy.Decision.Skip("secret_visibility"), NotificationPolicy.evaluate(n(secret = true), cfg))
        assertEquals(NotificationPolicy.Decision.Skip("empty"), NotificationPolicy.evaluate(n(text = " "), cfg))
    }
    @Test fun capsText() {
        val d = NotificationPolicy.evaluate(n(text = "x".repeat(10_000)), cfg) as NotificationPolicy.Decision.Import
        assertEquals(NotificationPolicy.MAX_TEXT_CHARS, d.text.length)
    }
    @Test fun allowlistAcceptsPackageNamesOnly() =
        assertEquals(setOf("com.a.b"), NotificationPolicy.sanitizeAllowlist(listOf("com.a.b", "rm -rf", "x", " ", "..evil")))
}

class ReminderRulesTest {
    private val now = 1_000_000L
    @Test fun acceptsFuture() = assertTrue(ReminderRules.validate("task-1", "Study", null, now + 1000, now, 0) is ReminderRules.Result.Ok)
    @Test fun rejectsPast() = assertEquals(ReminderRules.Result.Rejected("not_in_future"), ReminderRules.validate("a", "t", null, now, now, 0))
    @Test fun rejectsBadId() = assertEquals(ReminderRules.Result.Rejected("bad_id"), ReminderRules.validate("../x", "t", null, now + 1, now, 0))
    @Test fun rejectsEmptyTitleAndOverflow() {
        assertEquals(ReminderRules.Result.Rejected("empty_title"), ReminderRules.validate("a", " ", null, now + 1, now, 0))
        assertEquals(ReminderRules.Result.Rejected("too_many"), ReminderRules.validate("a", "t", null, now + 1, now, ReminderRules.MAX_PENDING))
    }
    @Test fun pastDueAfterRebootFiresSoon() = assertEquals(now + 5_000, ReminderRules.rescheduleTime(now - 10, now))
}
